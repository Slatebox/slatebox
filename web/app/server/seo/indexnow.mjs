// IndexNow (https://www.indexnow.org): tell Bing, Yandex, Seznam, Naver and the other IndexNow engines the moment a
// library page is published, changes or is taken down, instead of waiting for them to crawl (crawlable library,
// 2026-12-11).
//
// - On: Slatebox Cloud's production server (settings.public.env 'prod') unless settings.seo.indexNow.enabled is false;
//   anywhere else (a self-hosted server, test, dev) only when it is true. Off, nothing is sent and no key file is served.
// - The key: settings.seo.indexNow.key when set; else one made at startup and kept in the systemSettings row
//   'indexnow' (the first server to start makes it; every other server reads the same one). It is served as plain text
//   at /<key>.txt, which is how an engine checks a ping came from this site. It is not a secret.
// - What is sent: each crawlable item's page (library-crawl.mjs isCrawlable) that is new or changed since the last
//   ping, and each that stopped being crawlable (unpublished, hidden, taken off the index), so the engine reads it again
//   and drops it. A draft, a team or private item, a link-only one is never sent: it is never crawlable.
// - How: one server at a time (a lease on the same row) compares the crawlable items with what it last sent, every few
//   minutes and soon after a publish (nudge), and POSTs the changed addresses to api.indexnow.org. Fire and forget: a
//   failure is logged and tried again on the next round; nothing waits on it.
//
// MIT, runs without Meteor (scripts/crawlable-library.test.mjs); server/seo/meteor.js is its Meteor side.

export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow'
export const INDEXNOW_ROW = 'indexnow'
export const INDEXNOW_KEY = /^[A-Za-z0-9-]{8,128}$/
const MAX_URLS = 10_000

/** Whether this server sends IndexNow pings. */
export function indexNowOn(settings = {}) {
  const flag = settings?.seo?.indexNow?.enabled
  if (flag === false) return false
  if (flag === true) return true
  return settings?.public?.env === 'prod'
}

/** The key set in settings, when it is a valid one. */
export const configuredKey = (settings = {}) => {
  const key = settings?.seo?.indexNow?.key
  return typeof key === 'string' && INDEXNOW_KEY.test(key) ? key : null
}

/** A new key: 32 hexadecimal characters. */
export function newIndexNowKey(randomBytes) {
  return Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/**
 * The key this server uses: settings' own, else the stored one, else a new one stored first (an upsert that only sets it
 * when the row has none, then read back: two servers starting together end with the same key).
 * rows: a MongoDB driver collection (findOne, updateOne).
 */
export async function ensureIndexNowKey({ rows, settings, randomBytes }) {
  const set = configuredKey(settings)
  if (set) return set
  const stored = await rows.findOne({ _id: INDEXNOW_ROW })
  if (stored?.key && INDEXNOW_KEY.test(stored.key)) return stored.key
  await rows.updateOne({ _id: INDEXNOW_ROW, key: { $exists: false } }, { $set: { key: newIndexNowKey(randomBytes) } }, { upsert: true })
    .catch((error) => { if (error?.code !== 11000) throw error })
  const after = await rows.findOne({ _id: INDEXNOW_ROW })
  if (!after?.key) throw new Error('IndexNow: no key was stored')
  return after.key
}

/** The key file's path for `key`: /<key>.txt. */
export const keyFilePath = (key) => `/${key}.txt`

/**
 * The IndexNow sender.
 *   fetch       global fetch (or a stand-in)
 *   rows        the systemSettings collection (MongoDB driver API): the 'indexnow' row keeps the lease and what was sent
 *   entries()   the crawlable entries now ({ url, stamp }), library-crawl.mjs crawlEntries
 *   key()       the key; origin() this server's address
 *   holder      this server's name (the lease's)
 * → { run(), nudge(), start(), stop() }. run() answers what it did (for tests and logs).
 */
export function createIndexNow({ fetch, rows, entries, key, origin, holder = 'server', now = Date.now, leaseMs = 2 * 60_000, everyMs = 5 * 60_000, nudgeMs = 30_000, log = () => {}, endpoint = INDEXNOW_ENDPOINT }) {
  if (!fetch || !rows || !entries || !key || !origin) throw new Error('createIndexNow needs fetch, rows, entries, key and origin')
  let timer = null
  let soon = null

  // The row matches only when its lease is free, expired or ours; otherwise the upsert's insert meets the taken _id.
  async function claim() {
    const at = now()
    try {
      await rows.updateOne(
        { _id: INDEXNOW_ROW, $or: [{ leaseUntil: { $exists: false } }, { leaseUntil: { $lt: at } }, { leaseHolder: holder }] },
        { $set: { leaseUntil: at + leaseMs, leaseHolder: holder } },
        { upsert: true },
      )
      return true
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
  }
  const release = () => rows.updateOne({ _id: INDEXNOW_ROW, leaseHolder: holder }, { $set: { leaseUntil: 0 } }).catch(() => {})

  async function run() {
    const base = String(origin() || '').replace(/\/+$/, '')
    let host
    try { host = new URL(base).host } catch { return { sent: 0, skipped: 'no_origin' } }
    if (!(await claim())) return { sent: 0, skipped: 'lease' }
    try {
      const row = await rows.findOne({ _id: INDEXNOW_ROW })
      const before = new Map((Array.isArray(row?.sent) ? row.sent : []).map((entry) => [entry.u, entry.s]))
      // only pages whose canonical page is here (a page that names the marketing site's copy is that site's to send)
      const current = (await entries()).filter((entry) => {
        if (entry.canonical && entry.canonical !== entry.url) return false
        try { return new URL(entry.url).host === host } catch { return false }
      })
      const after = new Map(current.map((entry) => [entry.url, entry.stamp]))
      const changed = current.filter((entry) => before.get(entry.url) !== entry.stamp).map((entry) => entry.url)
      const gone = [...before.keys()].filter((url) => !after.has(url))
      const urls = [...changed, ...gone]
      if (!urls.length) return { sent: 0, urls: [] }
      // the library's own page lists them: it changed too
      const list = [...new Set([`${base}/library`, ...urls])].slice(0, MAX_URLS)
      const k = await key()
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify({ host, key: k, keyLocation: `${base}${keyFilePath(k)}`, urlList: list }),
      })
      // 200 or 202: received (202 while the engine checks the key). Anything else: tried again on the next round.
      if (!response || (response.status !== 200 && response.status !== 202)) {
        log('[indexnow] not accepted', response?.status, list.length)
        return { sent: 0, urls: list, status: response?.status ?? null }
      }
      await rows.updateOne({ _id: INDEXNOW_ROW }, { $set: { sent: [...after].map(([u, s]) => ({ u, s })), sentAt: new Date(now()), lastCount: list.length } })
      log('[indexnow] sent', list.length)
      return { sent: list.length, urls: list, status: response.status }
    } finally {
      await release()
    }
  }

  const safeRun = () => run().catch((error) => { log('[indexnow] failed', error?.message); return { sent: 0, error: error?.message } })

  return {
    run,
    /** After a publish or an unpublish: a round soon (one per nudgeMs however many publishes), never waited on. */
    nudge() {
      if (soon) return
      soon = setTimeout(() => { soon = null; safeRun() }, nudgeMs)
      soon.unref?.()
    },
    start() {
      if (timer) return
      timer = setInterval(safeRun, everyMs) // per-pod: the timer only; run() takes the indexnow lease first
      timer.unref?.()
      const first = setTimeout(safeRun, Math.min(everyMs, 60_000))
      first.unref?.()
    },
    stop() {
      clearInterval(timer)
      clearTimeout(soon)
      timer = null
      soon = null
    },
  }
}

/** Express: GET /<key>.txt answers the key (plain text); any other .txt name goes on. */
export function mountIndexNowKey(app, { key }) {
  app.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next()
    const match = /^\/([A-Za-z0-9-]{8,128})\.txt$/.exec(req.path)
    if (!match) return next()
    let k
    try { k = await key() } catch { return next() }
    if (!k || match[1] !== k) return next()
    res.setHeader('Cache-Control', 'public, max-age=3600')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    return res.status(200).type('text/plain; charset=utf-8').send(k)
  })
}

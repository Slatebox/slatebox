// The open picture search: public domain and CC0 pictures, found with no key at the sources in
// sources.mjs. It replaces Google's Custom Search, which Google ends on 2027-01-01 (choice.mjs). Runs without Meteor:
// `deps` carries every way out (scripts/picture-search.test.mjs).
//
//   What leaves this server   the search words, and nothing about who searched. The browser never asks a source for
//                             anything: the small pictures are fetched here and sent as data, and a picked picture is
//                             copied into this server's own file store.
//   Kind to the sources       a source's answer is kept for an hour, so "More pictures" and a second search for the same words
//                             ask nothing, and two people searching at once ask once. Every request counts against its
//                             source's share of a minute, on this process and, where `deps.share` is given, on all of them.
//                             A source that is down, too slow or says slow down is left alone for a minute, one that turns
//                             this server away for ten; the rest still answer. One broken file says nothing about its
//                             museum: it is left out and nothing rests.
//   Never a long wait         one time limit for the whole search, small pictures included: what has come by then is the
//                             answer, and what comes later is kept for the next one.
//   What is shown             only records whose own words say what was searched for, and only what safety.mjs lets through.
import { OPENVERSE_NOTICE, SOURCES } from './sources.mjs'
import { ANY_KIND, askedKinds, mayShow, unsafeSearch } from './safety.mjs'
import { plainText, relevance, searchWords } from './words.mjs'

export const PICTURE_SEARCH_LIMITS = Object.freeze({
  keepMs: 60 * 60 * 1000,
  searches: 100,
  thumbs: 400,
  restMs: 60 * 1000,
  refusedRestMs: 10 * 60 * 1000,
  records: 2000,
  // Requests in a minute, whatever they are for. Per source for this process (the Art Institute allows 60 for one address,
  // The Met turned a test away at about 80), and for its host of pictures; `share` is the same for all processes together.
  perMinute: 30,
  picturesPerMinute: 120,
  share: Object.freeze({ aic: 50, cma: 60, met: 50, openverse: 50 }),
  // The time limits: one request, one source, a whole search, and one picture picked.
  requestMs: 3500,
  sourceMs: 4500,
  searchMs: 8000,
  takeMs: 20000,
  // Where nobody chooses, one collection's good answer is enough: the others get this much longer.
  graceMs: 250,
  thumbsAtOnce: 3,
  thumbSide: 240,
  thumbBytes: 3 * 1024 * 1024,
  imageBytes: 8 * 1024 * 1024,
})

export class PicturesUnavailable extends Error {}
export class PictureRefused extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const UNAVAILABLE = 'The picture collections did not answer just now. Try again in a moment, or upload a picture.'
export const NOT_OFFERED = 'Pictures for those words are not offered here. Try other words.'
export const NO_COPY = 'That picture is too large to copy, or could not be read. Pick another one.'
export const GONE = 'That picture is no longer offered by its collection. Pick another one.'

// How much of a search a picture's own words must say: both of two words, two of three. Less shows things nobody asked for
// ("team meeting" is not The Meeting of Abraham and Melchizedek); an empty answer that suggests a plainer word is better.
const MOST = 0.6

// A small store that forgets: the oldest entry past `max`, any entry past `keepMs`.
function shortMemory(max, keepMs, now) {
  const kept = new Map()
  return {
    get(key) {
      const entry = kept.get(key)
      if (!entry) return undefined
      if (now() - entry.at > keepMs) { kept.delete(key); return undefined }
      kept.delete(key)
      kept.set(key, entry)
      return entry.value
    },
    set(key, value) {
      kept.set(key, { at: now(), value })
      while (kept.size > max) kept.delete(kept.keys().next().value)
    },
  }
}

// This server asked enough, or is leaving a source alone: no fault of the source, so it starts no rest.
class Busy extends Error {}

const TURNED_AWAY = [403, 429]
// Whether an error says that a host is not answering: no connection, no answer in time, or a fault of its own. An empty, unreadable,
// too large or missing file is that file's trouble and no more.
const hostIsDown = (error) => (error?.status ? error.status >= 500 : Boolean(error?.code) || /took too long/i.test(error?.message ?? ''))

// The answer, or an error once `ms` have passed. The work goes on; its own end is for whoever keeps it.
function within(work, ms, message) {
  let timer
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms) })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** The credit kept with a picture: who made it, whose collection it is from, its license, and the page it came from. */
export function creditOf(record) {
  return {
    id: record.id, title: record.title, ...(record.by && { by: record.by }), ...(record.date && { date: record.date }),
    source: record.source, page: record.page, license: record.license.name, licenseUrl: record.license.url,
  }
}

/**
 * deps:
 *   fetch(url, { key, hosts, bearer, maxBytes, timeoutMs, accept }) → { bytes, contentType }  (common/safe-fetch.mjs)
 *   shrink(bytes, side, { who, withinMs }) → a data: URL of the small picture
 *   clean(bytes, credit) → { bytes, width, height, type, ext }                            (common/photo-clean.mjs)
 *   share(key, count) → whether this source may be asked once more this minute, all processes counted (optional)
 *   openverse() → { clientId, clientSecret } | null      openverseToken({ clientId, clientSecret }) → { token, expiresIn }
 *   now(), log(message)
 */
export function createPictureSearch(deps, given = PICTURE_SEARCH_LIMITS) {
  const limits = { ...PICTURE_SEARCH_LIMITS, ...given }
  const now = deps.now ?? Date.now
  const log = deps.log ?? (() => {})
  // what each source answered, and what it is being asked now
  const answers = shortMemory(limits.searches * Object.keys(SOURCES).length, limits.keepMs, now)
  const asking = new Map()
  const thumbs = shortMemory(limits.thumbs, limits.keepMs, now)
  // the records shown in the last hour, so picking one asks its source for the picture only
  const seen = shortMemory(limits.records, limits.keepMs, now)
  const resting = new Map()
  // host of pictures → the different small pictures it did not give in a row, over as many searches as that took
  const unanswered = new Map()
  const asked = new Map()
  let token = null

  async function openverseToken() {
    const keys = deps.openverse?.()
    if (!keys) throw new Error('Openverse is not set up.')
    if (token && token.clientId === keys.clientId && token.until > now()) return token.value
    await count('openverse', limits.perMinute, limits.share.openverse)
    const answer = await deps.openverseToken(keys)
    token = { value: answer.token, clientId: keys.clientId, until: now() + Math.max(60, (Number(answer.expiresIn) || 600) - 60) * 1000 }
    return token.value
  }

  // One request more to a source, or its pictures' host: counted before it is made, refused when the minute's share is used.
  async function count(key, most, shared) {
    const recent = (asked.get(key) ?? []).filter((at) => now() - at < 60_000)
    asked.set(key, recent)
    if (recent.length >= most) throw new Busy('asked enough this minute')
    recent.push(now())
    if (shared && deps.share && !(await deps.share(key, shared))) throw new Busy('asked enough this minute, all servers together')
  }

  // refused: only a source that turned this server away; one that was slow may still be asked for the one picture a person picked
  const rests = (key, { refused = false } = {}) => { const rest = resting.get(key); return Boolean(rest) && rest.until > now() && (!refused || rest.refused) }
  // Every way of not answering is a reason to leave a source alone, except our own limit and a thing that is not there.
  function restFor(key, error) {
    if (error instanceof Busy || [400, 404].includes(error?.status)) return
    resting.set(key, { until: now() + (error?.status === 403 ? limits.refusedRestMs : limits.restMs), refused: TURNED_AWAY.includes(error?.status) })
  }

  const ctxOf = (source) => ({
    openverseToken,
    async json(url, hosts, { bearer } = {}) {
      await count(source.key, limits.perMinute, limits.share[source.key])
      const { bytes } = await deps.fetch(url, { key: source.key, hosts, bearer, maxBytes: 4 * 1024 * 1024, timeoutMs: limits.requestMs, accept: 'application/json' })
      return JSON.parse(Buffer.from(bytes).toString('utf8'))
    },
  })

  const sources = ({ careful = false } = {}) => Object.values(SOURCES).filter((source) => (source.key !== 'openverse' || deps.openverse?.()) && (!careful || source.labeled))

  async function ask(source, work) {
    if (rests(source.key)) throw new Busy('resting')
    try {
      const answer = await within(Promise.resolve().then(work), limits.sourceMs, 'took too long')
      if (answer?.partial) restFor(source.key, answer.partial)
      return answer
    } catch (error) {
      restFor(source.key, error)
      if (error?.status === 401 && source.key === 'openverse') token = null
      log(`Picture search: ${source.key} did not answer (${error?.status || plainText(error?.message, 120)})`)
      throw error
    }
  }

  // One source's records for the words: kept for an hour, asked once however many people wait for it.
  function recordsFrom(source, query, words) {
    const key = `${source.key}|${words.join(' ')}`
    const had = answers.get(key)
    if (had) return Promise.resolve(had)
    if (!asking.has(key)) {
      const work = ask(source, () => source.search(query, ctxOf(source))).then((found) => {
        const records = found.filter(Boolean)
        // half an answer is asked for again next time
        if (!found.partial) answers.set(key, records)
        return found.partial ? Object.assign(records, { partial: true }) : records
      }).finally(() => asking.delete(key))
      // nobody may be waiting for it any more
      work.catch(() => {})
      asking.set(key, work)
    }
    return asking.get(key)
  }

  // Every record for the words, best first, the sources taking turns so no one collection fills the page.
  async function gather(query, { strict, careful, enough, until }) {
    const words = searchWords(query)
    const lanes = new Map()
    // the sources that gave a whole answer: one that failed, or was out of its minute's requests, has not said "nothing"
    let whole = 0
    const list = sources({ careful })
    const asked = careful ? undefined : askedKinds(query)
    const good = (records) => records.filter((record) => mayShow(record, { careful, asked }))
      .map((record) => ({ record, ...relevance(words, record) }))
      .filter(({ all }) => (strict ? all === 1 : all >= MOST))
      .sort((a, b) => b.all - a.all || b.title - a.title)
    let first
    const oneIsEnough = new Promise((resolve) => { first = resolve })
    const all = Promise.all(list.map((source) => recordsFrom(source, query, words).then((records) => {
      const lane = good(records)
      lanes.set(source.key, lane)
      if (!records.partial) whole += 1
      if (strict && lane.length >= enough) setTimeout(first, limits.graceMs)
    }, () => {})))
    await within(Promise.race([all, oneIsEnough]), Math.max(0, until - Date.now()), 'took too long').catch(() => {})
    if (!lanes.size) throw new PicturesUnavailable(UNAVAILABLE)
    const complete = whole === list.length
    const turns = list.map((source) => lanes.get(source.key) ?? [])
    const records = []
    for (let i = 0; turns.some((lane) => i < lane.length); i += 1) for (const lane of turns) if (lane[i]) records.push(lane[i])
    // whole answers before half ones; the turns are kept inside each (the sort is stable)
    records.sort((a, b) => (b.all === 1) - (a.all === 1))
    for (const { record } of records) seen.set(record.id, record)
    return { records: records.map(({ record }) => record), complete }
  }

  // picked: a person pressed this one, so a host that was slow a moment ago is tried again
  async function picture(record, { url, hosts, bearer, picked = false, ...options }) {
    const key = `${record.id.split(':')[0]} pictures`
    if (rests(key, { refused: picked })) throw new Busy('resting')
    await count(key, limits.picturesPerMinute)
    return deps.fetch(url, { key: record.id.split(':')[0], hosts, ...(bearer && { bearer: await openverseToken() }), accept: 'image/*', ...options })
  }

  async function thumbOf(record, { who, until }) {
    const had = thumbs.get(record.id)
    if (had) return had
    const { bytes } = await picture(record, { url: record.thumb, hosts: record.fallbackHosts ?? record.hosts, bearer: record.bearer, maxBytes: limits.thumbBytes, timeoutMs: limits.requestMs })
    const small = await deps.shrink(bytes, limits.thumbSide, { who, withinMs: Math.max(1, until - Date.now()) })
    thumbs.set(record.id, small)
    return small
  }

  // The page's small pictures: a few at a time from each host, the hosts side by side. One that fails, or has not come in
  // time, is left out. A host that turns us away, or that answers none of several, is left alone for a minute. One picture alone
  // never says that much, on a page of one either: it is counted with those of the searches before, until one comes.
  async function withThumbs(records, until, who) {
    const hosts = new Map()
    for (const record of records) {
      const host = record.id.split(':')[0]
      hosts.set(host, [...(hosts.get(host) ?? []), record])
    }
    const small = new Map()
    await within(Promise.all([...hosts].map(async ([host, own]) => {
      const queue = [...own]
      const workers = Math.min(limits.thumbsAtOnce, own.length)
      let came = 0
      const failed = new Map([...(unanswered.get(host) ?? [])].filter(([, at]) => now() - at < limits.restMs))
      unanswered.set(host, failed)
      const work = async () => {
        for (let record = queue.shift(); record && Date.now() < until; record = queue.shift()) {
          try {
            small.set(record.id, await thumbOf(record, { who, until }))
            came += 1
            failed.clear()
            // it answers after all
            if (!rests(`${host} pictures`, { refused: true })) resting.delete(`${host} pictures`)
          } catch (error) {
            log(`Picture search: no small picture for ${record.id} (${error?.status || plainText(error?.message, 60) || 'failed'})`)
            if (error instanceof Busy) return
            if (TURNED_AWAY.includes(error?.status)) { restFor(`${host} pictures`, error); return }
            if (hostIsDown(error)) {
              if (!came) failed.set(record.id, now())
              if (!came && failed.size >= Math.max(2, workers)) restFor(`${host} pictures`, error)
              // the others go on: they may well come
              return
            }
          }
        }
      }
      await Promise.all(Array.from({ length: workers }, work))
    })), Math.max(0, until - Date.now()), 'took too long').catch(() => {})
    return records.filter((record) => small.has(record.id)).map((record) => ({ ...record, small: small.get(record.id) }))
  }

  return {
    /** Whether a photo source with this server's own key is on (its notice is shown with the results). */
    notice: () => (deps.openverse?.() ? OPENVERSE_NOTICE : null),

    /**
     * → { records, more }: records as sources.mjs gives them, with `small` (a data: URL) when thumbnails are asked for.
     * strict: only pictures whose words say all of the search (for a picture nobody looks at first).
     * careful: only pictures their collection's labels vouch for (safety.mjs): a student is asking, or nobody looks first.
     * withinMs: the most this search may take. who: the person it is for (people take turns: common/picture-turns.mjs).
     */
    async search({ query, page = 0, limit = 9, strict = false, careful = false, thumbnails = true, withinMs = limits.searchMs, who }) {
      if (unsafeSearch(query)) throw new PictureRefused('invalid', NOT_OFFERED)
      const until = Date.now() + Math.min(withinMs, limits.searchMs)
      const from = page * limit
      const { records: all, complete } = await gather(query, { strict, careful, enough: from + 1, until: thumbnails ? Math.min(until, Date.now() + limits.sourceMs) : until })
      const shown = all.slice(from, from + limit)
      const records = thumbnails ? await withThumbs(shown, until, who) : shown
      if (shown.length && !records.length) throw new PicturesUnavailable(UNAVAILABLE)
      // nothing found while a collection had not answered is not "nothing"
      if (!all.length && !complete) throw new PicturesUnavailable(UNAVAILABLE)
      return { records, more: all.length > from + limit }
    },

    /**
     * The picture an id names, its license as its source gave it in the last hour (else read there again), cleaned:
     * { bytes, width, height, type, ext, credit }. The credit is also written into the file itself. careful: as in search.
     */
    async take(id, { careful = false, withinMs = limits.takeMs, who } = {}) {
      const until = Date.now() + Math.min(withinMs, limits.takeMs)
      const [, key, own] = /^([a-z]{2,12}):(.{1,64})$/.exec(String(id ?? '')) ?? []
      const source = sources({ careful }).find((s) => s.key === key)
      if (!source?.valid(own)) throw new PictureRefused('invalid', GONE)
      let record = seen.get(String(id))
      if (!record) try {
        record = await ask(source, () => source.get(own, ctxOf(source)))
      } catch (error) {
        if (error?.status === 404) throw new PictureRefused('invalid', GONE)
        throw new PicturesUnavailable(UNAVAILABLE)
      }
      // a person picks from what their search showed: sculpture was asked for there, or it was not on the page
      if (!record || !mayShow(record, { careful, asked: ANY_KIND })) throw new PictureRefused('invalid', GONE)
      const credit = creditOf(record)
      let unusable = false
      for (const { url, hosts, bearer } of [{ url: record.image, hosts: record.hosts }, { url: record.fallback, hosts: record.fallbackHosts ?? record.hosts, bearer: record.bearer }].filter(({ url: at }) => at)) {
        const timeoutMs = until - Date.now()
        if (timeoutMs <= 0) break
        try {
          const { bytes } = await picture(record, { url, hosts, bearer, picked: true, maxBytes: limits.imageBytes, timeoutMs: Math.min(timeoutMs, 15000) })
          return { ...(await deps.clean(bytes, credit, { who })), credit }
        } catch (error) {
          // asking again will not make it smaller
          unusable = unusable || [404, 410, 413, 415].includes(error?.status) || /too large|allowed file type/i.test(error?.message ?? '')
          log(`Picture search: ${id} could not be copied (${error?.status || plainText(error?.message, 120)})`)
        }
      }
      if (unusable) throw new PictureRefused('invalid', NO_COPY)
      throw new PicturesUnavailable(UNAVAILABLE)
    },
  }
}

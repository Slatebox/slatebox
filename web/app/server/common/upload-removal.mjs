// Removing a person's stored files once nothing uses them any more: the editor's image uploads and
// the phone app's photos (<YYYY>/<MM>/<DD>/u_<userId>_<id>.<ext>, upload-keys.mjs), the pictures
// the agent made for them (<YYYY>/<MM>/<DD>/ai_<userId>_<id>.<ext>, methods/stabilityai.js) and the
// pictures a presentation copied in from a link (<YYYY>/<MM>/presentation_<userId>_<id>.<ext>, UTC
// month, methods/presentations.js).
//
// Two things release files:
//   - an account is removed (users.delete, an admin removing a
//     member): every upload of that person's is listed in the file store and removed straight away,
//     except one another slate still shows (a copy someone made, a team slate that stays): that one
//     is checked again after the grace period, and kept while anything still uses it;
//   - a note is deleted, or its picture replaced (any save through the save core): the upload keys the
//     slate used before and no longer uses are queued, and removed after the grace period (GRACE_MS)
//     only when no stored document still names them. Undo, a duplicated slate, a copy, a snapshot (kept
//     3 days), a library item or an open suggestion that still names the file keeps it;
//   - a slate is deleted for good: its files are looked at after three days (GONE_MS), as nothing brings that
//     slate back. What anything still names is looked at again after the grace period, and a file that
//     waits for another reason (a note deleted elsewhere, a suggestion on another slate) keeps that wait;
//   - an agent suggests a photo (server/agents/suggestions.mjs): its file is queued as the suggestion
//     is made, due a day after the suggestion expires, and again when a person discards it. Kept, it
//     is a note on the slate, which keeps it; discarded, withdrawn or left to expire, nothing names it
//     by then and it is removed. That wait is the slate's (a row of its own, suggestedOn): when the slate
//     is deleted for good its suggestions go with it, and the file is due after the same three days as the
//     slate's other pictures, or on its own date when that comes first. In the trash nothing changes.
//
// The preview picture of a published presentation (<YYYY>/<MM>/<DD>/present_<its id>_<generation>.png) names the
// presentation, not the person, so nothing above finds it: whatever takes a presentation away, or draws its picture anew,
// queues it (previews), and createPreviewLook counts those without a presentation.
//
// The orphan sweep (createOrphanSweep) finds photos stored before the suggestion path queued them:
// it lists the stored photos, keeps every one a document names, and only reports the rest unless
// asked to apply, when it queues them (the grace period and the reference check still run first).
//
// A file removed from a bucket behind a CDN is dropped from the CDN too (deps.cdn,
// cdn-invalidation.mjs), so it stops being served at once rather than when its cached copy expires.
//
// Nothing here ever blocks the account removal or the save that released the files: the work is
// queued, run in the background, and a failure is logged (the error's name and status only, never a
// key, URL or credential) and retried with a backoff by the sweep.
//
// MIT, runs without Meteor (scripts/upload-removal.test.mjs). The Meteor glue is upload-removal.js.

/** How long a released file waits before it may be removed: past the 3-day snapshot window and any undo. */
export const GRACE_MS = 7 * 24 * 60 * 60 * 1000
/**
 * How long the files of a slate deleted for good wait: as long as a slate's versions are kept, so that somebody who was
 * offline over a weekend can still save a copy of what they wrote there, with its pictures.
 */
export const GONE_MS = 3 * 24 * 60 * 60 * 1000
/** How long after a suggestion expires its photo is checked: the database drops expired suggestions within minutes. */
export const EXPIRY_SLACK_MS = 24 * 60 * 60 * 1000
/** How long one server holds a claimed queue item before another may take it. */
export const LEASE_MS = 15 * 60 * 1000
/** The first retry after a failure; doubled for each further failure, up to MAX_RETRY_MS. */
export const RETRY_MS = 15 * 60 * 1000
export const MAX_RETRY_MS = 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// The names of a person's files: the person's id and a Random.id() (17 letters and digits each).
const ID = '[A-Za-z0-9]{17}'
const DAY_FILE = `\\d{4}/\\d{2}/\\d{2}/(?:u|ai)_(${ID})_${ID}\\.(?:png|jpg|gif|webp|pdf|txt)`
const MONTH_FILE = `\\d{4}/\\d{2}/presentation_(${ID})_${ID}\\.(?:png|jpg|gif|webp|img)`
// A person's file key anywhere in a text: an absolute URL, a /files/ path, a key on its own. The
// same names are released, looked for as references and listed for a removed account, so a file
// is never removed for a way of naming it the reference check does not read.
const UPLOAD_KEY_TEXT = new RegExp(`${DAY_FILE}|${MONTH_FILE}`, 'g')
const ACCOUNT_FILE = new RegExp(`^(?:${DAY_FILE}|${MONTH_FILE})$`)

/** The key when it names one of that person's files (an upload, an agent's picture, a presentation's copied picture), else null. */
export function accountFileKeyFor(key, userId) {
  if (typeof key !== 'string' || !userId) return null
  const m = ACCOUNT_FILE.exec(key)
  return m && (m[1] ?? m[2]) === userId ? key : null
}

// A Random.id() presentation's preview, and what stands behind its id: a generation, or (long ago) a time.
const PREVIEW_FILE = new RegExp(`^\\d{4}/\\d{2}/\\d{2}/present_(${ID})(?:_[A-Za-z0-9]{1,40})?\\.png$`)
/** The id of the presentation whose preview picture the key names, else null. */
export const previewOf = (key) => (typeof key === 'string' ? PREVIEW_FILE.exec(key)?.[1] ?? null : null)

function textOf(value) {
  if (value === undefined || value === null) return ''
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    // A value JSON cannot write (a cycle) names nothing this can read; the caller keeps its files.
    return String(value)
  }
}

/**
 * Every upload key a value names, wherever it is in the value. A URL written with escaped
 * slashes (%2F, \/, escaped again inside a JSON string) is read too, so a reference is never missed for the way it was written.
 */
export function uploadKeysIn(value) {
  const text = textOf(value)
  const keys = new Set()
  if (!text.includes('_')) return keys
  const plain = text.replace(/%2F/gi, '/').replace(/(?<!\\)\\+\//g, '/')
  for (const match of plain.matchAll(UPLOAD_KEY_TEXT)) keys.add(match[0])
  return keys
}

// What a slate about to be removed is read with (releaseUploadsOfSlates). Everything except two fields
// that never name a file: recentTouches (revision numbers and note ids, slate-save-core compactTouch)
// and options.searchText (a lowercased copy of the notes' text, made from nodes, which are read). The
// rest is read whole: a file may be named anywhere in a slate (a note's photo, a deck, a snapshot
// kept as text), and a key not read here is never released.
export const SLATE_FILES_PROJECTION = Object.freeze({ recentTouches: 0, emptySaves: 0, 'options.searchText': 0 })
export const SLATE_FILES_BATCH = 50
const TRASH_FILES_BATCH = 10

/**
 * The upload keys named by the slates matching selector, and by the agent suggestions on them, read
 * SLATE_FILES_BATCH slates at a time (one slate's text in memory at once, not every slate's).
 * slates and suggestions are raw MongoDB collections (or the same find() shape).
 */
export async function uploadKeysOfSlates({ slates, suggestions }, selector) {
  const keys = new Set()
  const ids = []
  const add = (value) => uploadKeysIn(value).forEach((key) => keys.add(key))
  const cursor = slates.find(selector, { projection: SLATE_FILES_PROJECTION, batchSize: SLATE_FILES_BATCH })
  for await (const slate of cursor) {
    ids.push(slate._id)
    add(slate)
  }
  if (ids.length) {
    const rows = suggestions.find({ slateId: { $in: ids } }, { projection: { items: 1 }, batchSize: SLATE_FILES_BATCH })
    for await (const action of rows) add(action.items)
  }
  return { keys: [...keys], slateIds: ids }
}

/**
 * The upload keys named by the slates in these rows of the trash ({ _id, fileKeys? }), a few slates read at a time. A row
 * that carries fileKeys (the reference check's stamp, file-keys.mjs) names every file of its slate there, so its slate is
 * not read. trash: the raw collection; breathe: called between slates, so a large one never holds up the server.
 */
export async function uploadKeysOfTrash(trash, rows, { breathe = () => new Promise((resolve) => { setImmediate(resolve) }) } = {}) {
  const keys = new Set()
  const unread = []
  for (const row of rows) {
    if (Array.isArray(row.fileKeys)) row.fileKeys.forEach((key) => keys.add(key))
    else unread.push(row._id)
  }
  if (unread.length) {
    const cursor = trash.find({ _id: { $in: unread } }, { projection: { 'slate.recentTouches': 0, 'slate.emptySaves': 0, 'slate.options.searchText': 0 }, batchSize: TRASH_FILES_BATCH })
    for await (const row of cursor) {
      uploadKeysIn(row.slate).forEach((key) => keys.add(key))
      await breathe()
    }
  }
  return [...keys]
}

const readPath = (doc, path) => path.split('.').reduce((value, part) => (value == null ? undefined : value[part]), doc)
const IGNORED_PATHS = new Set(['lastSaved', 'revision', 'recentTouches', 'solidGone', 'roomTime', 'emptySaves'])

/**
 * The upload keys a save stops using: named by the stored slate at a path the save's $set writes,
 * and named nowhere in what the save writes. A key that moves from one note to another (or to
 * another path in the same save) is not released.
 */
export function releasedUploadKeys(current, set) {
  if (!current || !set) return []
  const paths = Object.keys(set).filter((path) => !IGNORED_PATHS.has(path))
  const before = new Set()
  for (const path of paths) for (const key of uploadKeysIn(readPath(current, path))) before.add(key)
  if (!before.size) return []
  const after = new Set()
  for (const path of paths) for (const key of uploadKeysIn(set[path])) after.add(key)
  return [...before].filter((key) => !after.has(key))
}

/** The date folders (dateFolder of upload-keys.mjs) from a day before `since` to a day after `until`. */
export function dayFoldersBetween(since, until, dateFolder) {
  const start = new Date(new Date(since).getTime() - DAY_MS)
  start.setHours(12, 0, 0, 0)
  const endDay = new Date(new Date(until).getTime() + DAY_MS)
  endDay.setHours(23, 59, 59, 999)
  const end = endDay.getTime()
  const folders = []
  for (let at = start; at.getTime() <= end; at = new Date(at.getTime() + DAY_MS)) {
    const folder = dateFolder(at)
    if (folders[folders.length - 1] !== folder) folders.push(folder)
  }
  return folders
}

/** The UTC month folders (2026/11) from a day before `since` to a day after `until`. */
export function monthFoldersBetween(since, until) {
  const start = new Date(new Date(since).getTime() - DAY_MS)
  const end = new Date(new Date(until).getTime() + DAY_MS)
  const last = end.getUTCFullYear() * 12 + end.getUTCMonth()
  const folders = []
  for (let month = start.getUTCFullYear() * 12 + start.getUTCMonth(); month <= last; month += 1) {
    folders.push(`${Math.floor(month / 12)}/${String((month % 12) + 1).padStart(2, '0')}`)
  }
  return folders
}

/**
 * Every key a paged listing gives (S3 ListObjectsV2: Contents, IsTruncated, NextContinuationToken).
 * @param page (continuationToken | undefined) -> one page
 */
export async function pagedKeys(page) {
  const keys = []
  let token
  do {
    const result = await page(token)
    for (const item of result?.Contents || []) if (typeof item?.Key === 'string') keys.push(item.Key)
    token = result?.IsTruncated ? result.NextContinuationToken : undefined
  } while (token)
  return keys
}

/** The bucket prefixes a person's files are under, from the day before `since` to the day after `until`. */
export function accountPrefixes({ userId, since, until, dateFolder }) {
  const prefixes = []
  for (const folder of dayFoldersBetween(since, until, dateFolder)) prefixes.push(`${folder}/u_${userId}_`, `${folder}/ai_${userId}_`)
  for (const month of monthFoldersBetween(since, until)) prefixes.push(`${month}/presentation_${userId}_`)
  return prefixes
}

/**
 * A person's files in a bucket: their uploads and the agent's pictures by day folder
 * (<day>/u_<userId>_, <day>/ai_<userId>_), a presentation's copied pictures by UTC month
 * (<month>/presentation_<userId>_), from the day before the account was made to the day after
 * `until`. Only keys that are that person's (accountFileKeyFor) are returned.
 */
export async function bucketUploadsOf({ userId, since, until, listPrefix, dateFolder }) {
  const keys = new Set()
  for (const prefix of accountPrefixes({ userId, since, until, dateFolder })) {
    for (const key of await listPrefix(prefix)) if (accountFileKeyFor(key, userId)) keys.add(key)
  }
  return [...keys]
}

/** What a failure is logged as: its name, code and HTTP status. Never its message (it may name a key or bucket). */
export function failureOf(error) {
  return {
    name: typeof error?.name === 'string' ? error.name.slice(0, 60) : 'Error',
    ...(typeof error?.code === 'string' && { code: error.code.slice(0, 60) }),
    ...(Number.isInteger(error?.$metadata?.httpStatusCode) && { status: error.$metadata.httpStatusCode }),
  }
}

export const retryDelay = (attempts) => Math.min(RETRY_MS * 2 ** Math.max(0, attempts - 1), MAX_RETRY_MS)

/**
 * Given the documents of every collection that may name a file, the keys of `keys` any of them
 * names. Stops reading once every key is found.
 * @param {AsyncIterable<object>|Iterable<object>} documents
 * @param {Set<string>} keys
 */
export async function referencedKeys(documents, keys) {
  const found = new Set()
  if (!keys.size) return found
  for await (const doc of documents) {
    for (const key of uploadKeysIn(doc)) if (keys.has(key)) found.add(key)
    if (found.size === keys.size) break
  }
  return found
}

/**
 * @param {object} deps
 * @param deps.queue   { put(item), putFiles(items)?, claim({ at, limit, leaseMs }) -> items, done(item), later(item, { dueAt, attempts, failure }),
 *                     waiting(keys) -> Set of those released() queued that are still on the queue,
 *                     suggested(keys) -> Set of those still on it because they were suggested on some slate,
 *                     sooner(slateIds, dueAt): what was suggested on these slates is due then, or earlier as it was }
 *                     An item: { _id, kind: 'file' | 'account', gone?, suggestedOn?, key?, userId?, since?, dueAt, attempts }.
 *                     put of a file already queued keeps the later of the two waits, so a release
 *                     never brings a check before a suggestion that names the file has expired.
 *                     putFiles: put for many files at once, in one write.
 *                     done and later change the row only while it is still the claimed one (same
 *                     _id and dueAt): a file released again during a run keeps its new wait.
 * @param deps.files   { listUploadsOf(userId, since) -> keys, remove(key) }: the file store. remove
 *                     answers false when the key named no stored file: nothing was removed, so the
 *                     CDN is not asked to drop it.
 * @param deps.isUsed  (Set of keys) -> Set of the keys a stored document still names. Called once per sweep.
 * @param deps.ready   () -> whether isUsed can answer (file-keys.mjs: the reference index is backfilled). While
 *                     false, a sweep claims nothing.
 * @param deps.cdn     optional { invalidate(keys) }: told the keys each run removed, so a CDN in front
 *                     of the file store stops serving them (cdn-invalidation.mjs). Never blocks a run.
 * @param deps.now     the clock
 * @param deps.log     (message, details) for what was done and what failed; details never hold a key.
 */
export function createUploadRemoval({ queue, files, isUsed, ready = async () => true, cdn = null, now = Date.now, log = () => {}, graceMs = GRACE_MS }) {
  /**
   * Files a save, a deleted slate or a suggestion stopped using (or will): removed after the grace
   * period, and not before notBefore (a suggestion's expiry), if nothing names them then.
   * suggestedOn: the slate they were suggested on, when that is the reason. A row of its own, so that wait can end with
   * the slate (gone) and no other wait does.
   */
  async function released(keys, { notBefore = 0, suggestedOn = null } = {}) {
    const at = now()
    const dueAt = Math.max(at + graceMs, Number.isFinite(notBefore) ? notBefore : 0)
    // Released again: the grace period starts again (the queue keeps the later wait).
    await putAll([...new Set(keys)].map((key) => ({ ...(suggestedOn ? { _id: `suggested:${suggestedOn}:${key}`, suggestedOn } : { _id: `file:${key}` }), kind: 'file', key, dueAt, attempts: 0 })))
  }

  async function putAll(items) {
    if (queue.putFiles && items.length > 1) await queue.putFiles(items)
    else await Promise.all(items.map((item) => queue.put(item)))
  }

  /**
   * The files of slates deleted for good: removed after GONE_MS, if nothing names them then and they wait for nothing else.
   * slateIds: those slates, when their suggestions go now too: what was suggested there waits no longer than that.
   */
  async function gone(keys, slateIds = []) {
    const dueAt = now() + GONE_MS
    // (a row of their own, so the wait of a file released for another reason is neither shortened nor started again)
    await putAll([...new Set(keys)].map((key) => ({ _id: `gone:${key}`, kind: 'file', gone: true, key, dueAt, attempts: 0 })))
    if (slateIds.length) await queue.sooner(slateIds, dueAt)
  }

  /**
   * Preview pictures whose presentation goes or is drawn anew: removed on the next run, or on the first one after waitMs,
   * unless a published presentation shows them then (isUsed).
   */
  async function previews(keys, { waitMs = 0 } = {}) {
    const dueAt = now() + waitMs
    await putAll([...new Set(keys)].map((key) => ({ _id: `preview:${key}`, kind: 'file', key, dueAt, attempts: 0 })))
  }

  /** An account was removed: its uploads are removed on the next run (run it at once with sweep()). */
  async function accountRemoved({ userId, createdAt }) {
    if (typeof userId !== 'string' || !userId) return
    const since = Number.isFinite(new Date(createdAt).getTime()) ? new Date(createdAt).getTime() : null
    await queue.put({ _id: `account:${userId}`, kind: 'account', userId, since, dueAt: now(), attempts: 0 })
  }

  // The CDN drops its copies of what was removed. A failure there never fails the removal.
  async function uncache(keys) {
    if (!cdn || !keys.length) return
    try {
      await cdn.invalidate(keys)
    } catch (error) {
      log('CDN invalidation failed', failureOf(error))
    }
  }

  async function failed(item, error) {
    const attempts = (item.attempts || 0) + 1
    const failure = failureOf(error)
    log('upload removal failed; it will be retried', { kind: item.kind, attempts, ...failure })
    await queue.later(item, { dueAt: now() + retryDelay(attempts), attempts, failure })
  }

  // Remove the account's keys nothing names (used: the sweep's one answer). Kept keys are checked again later.
  async function runAccount(item, keys, used) {
    const removed = []
    try {
      for (const key of keys) {
        if (used.has(key)) continue
        if ((await files.remove(key)) !== false) removed.push(key)
      }
    } finally {
      // Also when a removal failed part way: what is gone already is dropped from the CDN now.
      await uncache(removed)
    }
    const kept = [...used].filter((key) => keys.has(key))
    // Kept: another slate shows it (a copy, a team slate that stays). Checked again after the grace
    // period, when the snapshots that named it have gone, and kept for as long as anything uses it.
    if (kept.length) await released(kept)
    await queue.done(item)
    log('account uploads removed', { removed: removed.length, kept: kept.length })
  }

  // waiting: the files that were released for another reason too, and wait for that. suggested: those that wait for a
  // suggestion (one of those is the last to go: it waits for a release, never for another suggestion).
  async function runFiles(items, used, waiting, suggested) {
    const removed = []
    for (const item of items) {
      try {
        const keeps = used.has(item.key) || ((item.gone || item.suggestedOn) && waiting.has(item.key)) || (item.gone && suggested.has(item.key))
        if (!keeps && (await files.remove(item.key)) !== false) removed.push(item.key)
        // Still named somewhere: kept. A later save or deletion that releases it queues it again. After a slate deleted
        // for good it may be another slate's version alone, which no save releases: looked at once more, as before.
        if (item.gone && used.has(item.key)) await released([item.key])
        await queue.done(item)
      } catch (error) {
        await failed(item, error)
      }
    }
    await uncache(removed)
    if (items.length) log('released uploads checked', { removed: removed.length, kept: items.length - removed.length })
  }

  /**
   * One run of the queue: the items due now, claimed so another server does not run them too. Every claimed
   * account's files and every claimed file are checked with ONE isUsed call (speed P1-2): the check reads the
   * database once per sweep (twice for what nobody names), never once per account. Nothing is claimed while ready() says the reference index is
   * not there yet (file-keys.mjs): the queue waits as it is.
   */
  async function sweep({ limit = 200 } = {}) {
    if (!(await ready())) return { claimed: 0, waiting: true }
    const items = await queue.claim({ at: now(), limit, leaseMs: LEASE_MS })
    const accounts = []
    const fileItems = []
    for (const item of items) {
      if (item.kind === 'account') {
        // its files listed first: a file store that fails fails this account only
        try {
          accounts.push({ item, keys: new Set(await files.listUploadsOf(item.userId, item.since)) })
        } catch (error) {
          await failed(item, error)
        }
      } else if (item.kind === 'file' && typeof item.key === 'string') {
        fileItems.push(item)
      } else {
        await queue.done(item)
      }
    }
    const asked = new Set(fileItems.map((item) => item.key))
    for (const { keys } of accounts) keys.forEach((key) => asked.add(key))
    let used
    let waiting = new Set()
    let suggested = new Set()
    try {
      used = asked.size ? await isUsed(asked) : new Set()
      // (asked after the check: a save that takes a file off a slate queues it right after its write)
      const goneKeys = fileItems.filter((item) => item.gone).map((item) => item.key)
      const otherKeys = fileItems.filter((item) => item.gone || item.suggestedOn).map((item) => item.key)
      if (otherKeys.length) waiting = await queue.waiting(otherKeys)
      if (goneKeys.length) suggested = await queue.suggested(goneKeys)
    } catch (error) {
      // The reference check itself failed: every item waits and is tried again.
      for (const { item } of accounts) await failed(item, error)
      for (const item of fileItems) await failed(item, error)
      return { claimed: items.length }
    }
    for (const { item, keys } of accounts) {
      try {
        await runAccount(item, keys, used)
      } catch (error) {
        await failed(item, error)
      }
    }
    if (fileItems.length) {
      try {
        await runFiles(fileItems, used, waiting, suggested)
      } catch (error) {
        for (const item of fileItems) await failed(item, error)
      }
    }
    return { claimed: items.length }
  }

  /**
   * Take these files away now, without the grace period, when nothing but what `except` names uses them (a slate an
   * administrator removed). also: keys the reference check cannot read, which the caller checked itself. take(key): how
   * (slate-reports/files.mjs sets them aside), → false when there is no such file; without it they are deleted. A failure is
   * thrown after what went is dropped from the CDN; run again, it goes on. → { removed, kept, waiting }: how many went,
   * how many something else still names, and whether the reference index is not there yet (then nothing was done).
   */
  async function removeNow(keys, { except = null, also = [], take = files.remove } = {}) {
    if (!(await ready())) return { removed: 0, kept: 0, waiting: true }
    const asked = new Set(keys)
    const used = asked.size ? await isUsed(asked, { except }) : new Set()
    const removed = []
    try {
      for (const key of new Set([...asked].filter((one) => !used.has(one)).concat(also))) if ((await take(key)) !== false) removed.push(key)
    } finally {
      await uncache(removed)
    }
    log('files of a removed slate', { removed: removed.length, kept: used.size })
    return { removed: removed.length, kept: used.size, waiting: false }
  }

  return { released, gone, previews, accountRemoved, sweep, removeNow, uncache }
}

// ---- the orphan sweep ------------------------------------------------------------------------

/** How old a stored photo must be before the orphan sweep reads it: past the grace period, and past a new upload's first save. */
export const ORPHAN_MIN_AGE_MS = GRACE_MS + DAY_MS
// A person's photo (the phone app's, as slates.addPhoto stores it, and the editor's JPEG and PNG
// uploads, which share its name): <day>/u_<userId>_<id>.jpg or .png.
const PHOTO_FILE = new RegExp(`^\\d{4}/\\d{2}/\\d{2}/u_${ID}_${ID}\\.(?:jpg|png)$`)

/** The key when it names a stored photo the orphan sweep may read, else null. */
export const photoFileKey = (key) => (typeof key === 'string' && PHOTO_FILE.test(key) ? key : null)

/**
 * Photos in the file store that nothing names: left by photo suggestions that were discarded or
 * expired before their files were queued. Reports counts only (never a key). Dry run unless
 * apply: then the orphans are queued (released), so the grace period and the reference check run
 * again before anything is removed. A photo any document names (a slate, a snapshot, a suggestion,
 * a library item...) is never queued.
 * @param deps.listFolder (dayFolder) -> the keys of that day's uploads (<day>/u_...)
 * @param deps.isUsed     (Set of keys) -> Set of the keys a stored document names
 * @param deps.release    (keys) -> queued for removal (createUploadRemoval released)
 * @param deps.queued     (keys) -> Set of those already waiting on the removal queue: a run after
 *                        one that hit the limit queues the next ones, not the same ones again
 * @param deps.dateFolder the day folder of a time (upload-keys.mjs)
 */
export function createOrphanSweep({ listFolder, isUsed, release, queued = async () => new Set(), dateFolder, now = Date.now, log = () => {}, minAgeMs = ORPHAN_MIN_AGE_MS }) {
  async function run({ apply = false, since, limit = 5000 } = {}) {
    const until = now() - minAgeMs
    const start = Number.isFinite(new Date(since).getTime()) ? new Date(since).getTime() : until
    const report = { mode: apply ? 'apply' : 'dry-run', folders: 0, photos: 0, referenced: 0, orphans: 0, waiting: 0, queued: 0 }
    // The day of `since` to the day before the day of `until` (dayFoldersBetween adds a day each
    // side): every photo in them is at least minAgeMs old.
    const folders = dayFoldersBetween(start + DAY_MS, until - 2 * DAY_MS, dateFolder)
    // One folder after another: a bucket listed thousands of folders at once would throttle.
    const keys = new Set()
    await folders.reduce(async (previous, folder) => {
      await previous
      const listed = await listFolder(folder)
      listed.filter(photoFileKey).forEach((key) => keys.add(key))
    }, Promise.resolve())
    const used = keys.size ? await isUsed(keys) : new Set()
    const orphans = [...keys].filter((key) => !used.has(key))
    Object.assign(report, { folders: folders.length, photos: keys.size, referenced: keys.size - orphans.length, orphans: orphans.length })
    // Orphans already on the queue (an earlier run's) wait there: counted, never queued again.
    const waiting = orphans.length ? await queued(orphans) : new Set()
    report.waiting = orphans.filter((key) => waiting.has(key)).length
    if (apply && orphans.length > report.waiting) {
      const batch = orphans.filter((key) => !waiting.has(key)).slice(0, Math.max(0, limit))
      await release(batch)
      report.queued = batch.length
    }
    log('orphan photo sweep', report)
    return report
  }
  return { run }
}

// ---- the look for previews without a presentation ----------------------------------------------

/** How old a preview must be before it is counted: past any that is being drawn or taken down now. */
export const PREVIEW_MIN_AGE_MS = 2 * DAY_MS

/**
 * Preview pictures without a presentation. Writes numbers only,
 * never a key, and removes nothing unless `remove` says so.
 * @param deps.listPreviews () -> the keys of the stored previews
 * @param deps.existing     (ids) -> Set of those a presentation still has
 * @param deps.queue        (keys) -> queued for removal (createUploadRemoval previews)
 * @param deps.remove       () -> whether they are to be removed: off unless whoever runs the server turned it on
 */
export function createPreviewLook({ listPreviews, existing, queue, remove = () => false, now = Date.now, log = () => {}, limit = 5000, page = 1000 }) {
  return async function look() {
    const before = now() - PREVIEW_MIN_AGE_MS
    // (the day folder is the server's own day: PREVIEW_MIN_AGE_MS is far more than the hours between two)
    const old = (await listPreviews()).filter((key) => previewOf(key) && Date.parse(`${key.slice(0, 10).replace(/\//g, '-')}T00:00:00Z`) < before)
    const ids = [...new Set(old.map(previewOf))]
    const there = new Set()
    // eslint-disable-next-line no-await-in-loop -- one page after another keeps each query small
    for (let i = 0; i < ids.length; i += page) for (const id of await existing(ids.slice(i, i + page))) there.add(id)
    const left = old.filter((key) => !there.has(previewOf(key)))
    const report = { previews: old.length, withoutPresentation: left.length, queued: 0 }
    if (remove() === true && left.length) {
      const batch = left.slice(0, limit)
      await queue(batch)
      report.queued = batch.length
    }
    log('previews without a presentation', report)
    return report
  }
}

// Where a server finds library items it does not hold: Slatebox Cloud's public catalog (live, on demand) and the
// snapshot of it the self-hosted image carries (self-host/library-snapshot/, made at release by
// scripts/library-snapshot-build.mjs). MIT core: every install may use it; nothing in enterprise/ is needed.
//
//   - One switch for everything the library fetches (librarySyncState): settings.library.sync (default on), the
//     operator's SLATEBOX_LIBRARY_SYNC=off, and Admin › Library's "Get more from the Slatebox library". Off, nothing
//     is fetched, ever: the snapshot alone answers.
//   - Fetched only when someone opens the list or copies an item: there is no timer.
//   - GET only, to one origin, with no cookies, no install id and no identifying header: the fetch sends only its
//     User-Agent (Slatebox) and the kind, q and cursor of the query.
//   - The last list for each query is kept and answered when Cloud can't be reached, for at most 7 days; past that, or
//     with nothing kept, the snapshot answers. Kept in memory for the last CLOUD_SOURCE_LIMITS.memoryLists queries (least
//     recently used first out); only a plain browse (a kind, no search, a page within the first CLOUD_SOURCE_LIMITS.
//     keptPages) is also kept in the database, so the rows it keeps are bounded whatever people search for.
//   - A course Slatebox did not make (a person's public course) carries the answers to its checks, so Cloud gives its
//     package only to a signed-in account: the server's Slatebox Cloud account (credential(), an API token an
//     administrator added), sent only for such a course, after Cloud asked for it. Without one: "Sign in to Slatebox
//     Cloud to copy this course."
//   - Cloud not answering is remembered for a minute: an install with no way out (air-gapped, sync left on) answers from
//     what it has at once, instead of making every list and copy wait out the fetch's timeout.
// No Meteor here: tested over fakes in scripts/library-cloud-source.test.mjs.
import { libraryError } from '../../imports/api/common/library-model.mjs'
import { matchesSearch } from '../../imports/api/common/library-search-words.mjs'

export const CLOUD_LIBRARY_ORIGIN = 'https://app.slatebox.com'
export const CLOUD_SOURCE_LIMITS = Object.freeze({ listBytes: 2 * 1024 * 1024, packageBytes: 8 * 1024 * 1024, timeoutMs: 15000, maxAgeMs: 7 * 24 * 3600 * 1000, retryAfterMs: 60 * 1000, memoryLists: 64, keptPages: 40 })
/** What a Slatebox Cloud API token looks like. */
export const TOKEN_SHAPE = /^sb[xo]_[A-Za-z0-9_-]{8,200}$/
/**
 * The operator's token (SLATEBOX_LIBRARY_TOKEN) → { token } or { token: null, problem }. Anything else than a token is never
 * sent, and the sentence about it doesn't repeat the value.
 */
export function operatorToken(env = {}) {
  const value = String(env.SLATEBOX_LIBRARY_TOKEN ?? '').trim()
  if (!value) return { token: null }
  return TOKEN_SHAPE.test(value) ? { token: value } : { token: null, problem: 'SLATEBOX_LIBRARY_TOKEN is not a Slatebox Cloud API token and is not used.' }
}
export const CLOUD_SIGN_IN_WORDS = 'Sign in to Slatebox Cloud to copy this course.'
const BROWSE_KINDS = new Set(['component', 'slate', 'presentation', 'infographic', 'course'])
export const SYNC_SETTING_ID = 'library-sync'
const ITEM_ID = /^[A-Za-z0-9_-]{1,120}$/
const LIST_KEYS = ['kind', 'q', 'cursor']

/**
 * Whether this server fetches from the Slatebox library: { on, locked, by }. The operator's environment wins
 * (SLATEBOX_LIBRARY_SYNC=off: locked off; =on: locked on), then settings.library.sync, then Admin › Library's stored
 * choice, then on.
 */
export function librarySyncState({ env = {}, settings = {}, stored = null } = {}) {
  const fromEnv = String(env.SLATEBOX_LIBRARY_SYNC ?? '').trim().toLowerCase()
  if (['off', 'false', '0', 'no'].includes(fromEnv)) return { on: false, locked: true, by: 'env' }
  if (['on', 'true', '1', 'yes'].includes(fromEnv)) return { on: true, locked: true, by: 'env' }
  if (settings?.library?.sync === false) return { on: false, locked: true, by: 'settings' }
  if (typeof stored?.on === 'boolean') return { on: stored.on, locked: false, by: 'admin' }
  return { on: true, locked: false, by: 'default' }
}

/** The query a list request sends: kind, q and cursor only, each checked. */
export function listQuery(input = {}) {
  const query = {}
  for (const key of LIST_KEYS) {
    const value = input[key]
    if (value === undefined || value === null || value === '') continue
    const text = String(value).slice(0, key === 'q' ? 100 : 20)
    if (key === 'cursor' && !/^[0-9]{1,9}$/.test(text)) continue
    if (key === 'kind' && !/^[a-z]{1,20}$/.test(text)) continue
    query[key] = text
  }
  return query
}

const cacheKey = (query) => `list:${LIST_KEYS.map((key) => query[key] ?? '').join('|')}`
// A plain browse, kept in the database too: one of the kinds (or all), no search, a page boundary within keptPages.
const lasting = (query) => !query.q && (!query.kind || BROWSE_KINDS.has(query.kind))
  && (!query.cursor || (Number(query.cursor) % 50 === 0 && Number(query.cursor) < 50 * CLOUD_SOURCE_LIMITS.keptPages))

/** The snapshot's list for a query, as the catalog answers it (its own paging: 50 at a time). */
export function snapshotList(index, query = {}) {
  const items = Array.isArray(index?.items) ? index.items : []
  // a kanban, a postmortem, an org chart, an OKR: the words of the item meant too (library-search-words.mjs)
  const kept = items.filter((entry) => (!query.kind || entry.kind === query.kind) && matchesSearch(query.q, [entry.title, entry.summary, entry.synonyms]))
  const start = Number(query.cursor || 0)
  const page = kept.slice(start, start + 50)
  return { items: page, ...(start + 50 < kept.length && { next: String(start + 50) }) }
}

/**
 * fetchJson(url, { maxBytes }) → the parsed body (throws on any failure); store: { get(key), put(key, doc) };
 * snapshot: { index() → { builtAt, items } | null, package(itemId) → package | null }; sync() → librarySyncState;
 * credential() → this server's Slatebox Cloud account (an API token) | null, sent only for a package Cloud gives to an
 * account alone (fetchJson(url, { maxBytes, bearer })).
 */
export function createCloudSource({ fetchJson, store, snapshot, sync, credential = async () => null, origin = CLOUD_LIBRARY_ORIGIN, now = Date.now, log = () => {} }) {
  const base = String(origin).replace(/\/+$/, '')
  let downUntil = 0
  // the last lists, least recently used first out
  const memory = new Map()
  const remember = (key, page) => {
    memory.delete(key)
    memory.set(key, page)
    while (memory.size > CLOUD_SOURCE_LIMITS.memoryLists) memory.delete(memory.keys().next().value)
  }
  const keep = async (query, page) => {
    const key = cacheKey(query)
    remember(key, page)
    if (lasting(query)) await store?.put?.(key, page)
  }
  const lastList = async (query) => {
    const key = cacheKey(query)
    if (memory.has(key)) return memory.get(key)
    return lasting(query) ? store?.get?.(key) : null
  }
  const unreachable = () => now() < downUntil
  const wentDown = () => { downUntil = now() + CLOUD_SOURCE_LIMITS.retryAfterMs }

  async function fromSnapshot(query, reason) {
    const index = await snapshot?.index?.()
    return { ...snapshotList(index, query), source: 'snapshot', ...(index?.builtAt && { builtAt: index.builtAt }), ...(reason && { reason }) }
  }

  /** A page of the catalog: { items, next?, source: cloud | cache | snapshot, fetchedAt?, reason? }. */
  async function list(input = {}) {
    const query = listQuery(input)
    const state = await sync()
    if (!state.on) return { ...(await fromSnapshot(query, 'sync_off')), sync: state }
    const url = new URL('/api/v1/library/catalog', base)
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value)
    try {
      if (unreachable()) throw new Error('not answering a moment ago')
      const body = await fetchJson(url.href, { maxBytes: CLOUD_SOURCE_LIMITS.listBytes })
      const items = Array.isArray(body?.items) ? body.items.filter((entry) => entry && ITEM_ID.test(String(entry.id || ''))) : []
      const page = { items, ...(typeof body?.next === 'string' && /^[0-9]{1,9}$/.test(body.next) && { next: body.next }) }
      const fetchedAt = new Date(now()).toISOString()
      downUntil = 0
      await keep(query, { ...page, fetchedAt })
      return { ...page, source: 'cloud', fetchedAt, sync: state }
    } catch (error) {
      if (!unreachable()) {
        wentDown()
        log(`[library] the Slatebox library could not be reached: ${error?.message || error}`)
      }
      const last = await lastList(query)
      if (last && now() - Date.parse(last.fetchedAt) <= CLOUD_SOURCE_LIMITS.maxAgeMs) return { items: last.items || [], ...(last.next && { next: last.next }), source: 'cache', fetchedAt: last.fetchedAt, sync: state }
      return { ...(await fromSnapshot(query, 'unreachable')), sync: state }
    }
  }

  /** One package: from Cloud while sync is on (the snapshot's when Cloud can't be reached), else the snapshot's. */
  async function packageOf(itemId, { version } = {}) {
    if (!ITEM_ID.test(String(itemId || ''))) throw libraryError(400, 'invalid_request', 'Name the library item (itemId).', { field: 'itemId' })
    const state = await sync()
    if (state.on && !unreachable()) {
      const url = new URL(`/api/v1/library/package/${encodeURIComponent(itemId)}`, base)
      if (Number.isInteger(version)) url.searchParams.set('version', String(version))
      try {
        return { pkg: await fetchJson(url.href, { maxBytes: CLOUD_SOURCE_LIMITS.packageBytes }), source: 'cloud' }
      } catch (error) {
        if (error?.status === 410) throw libraryError(410, 'withdrawn', 'This item was taken out of the Slatebox library at its source.')
        // a course Slatebox did not make: Cloud gives it to a signed-in account only (this server's, when it has one)
        if (error?.status === 401 || error?.status === 403) return { pkg: await withAccount(url), source: 'cloud' }
        if (!error?.status) wentDown()
        log(`[library] a package could not be fetched: ${error?.message || error}`)
      }
    }
    const kept = await snapshot?.package?.(itemId)
    if (kept) return { pkg: kept, source: 'snapshot' }
    throw libraryError(503, 'library_unreachable', state.on
      ? 'The Slatebox library can’t be reached just now, and this item is not in the copy this server carries. Try again later.'
      : 'Getting more from the Slatebox library is off on this server, and this item is not in the copy it carries.')
  }

  // The same package again, as this server's Slatebox Cloud account. Never from the snapshot: it holds Slatebox's own
  // courses alone, never one that needs an account.
  async function withAccount(url) {
    const bearer = await credential()
    if (!bearer) throw libraryError(403, 'cloud_sign_in', CLOUD_SIGN_IN_WORDS)
    try {
      return await fetchJson(url.href, { maxBytes: CLOUD_SOURCE_LIMITS.packageBytes, bearer })
    } catch (error) {
      if (error?.status === 401 || error?.status === 403) {
        throw libraryError(403, 'cloud_sign_in', 'Slatebox Cloud did not accept this server’s sign-in. Ask an administrator to sign in to Slatebox Cloud again in Admin › Library.')
      }
      if (error?.status === 429) throw libraryError(429, 'library_limit', 'This server’s Slatebox Cloud account has copied as many courses as it may today. Try again tomorrow.')
      if (error?.status === 410) throw libraryError(410, 'withdrawn', 'This item was taken out of the Slatebox library at its source.')
      log(`[library] a package could not be fetched: ${error?.message || error}`)
      throw libraryError(503, 'library_unreachable', 'The Slatebox library can’t be reached just now. Try again later.')
    }
  }

  return { list, package: packageOf, origin: base }
}

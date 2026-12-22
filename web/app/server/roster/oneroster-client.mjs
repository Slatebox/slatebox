// A OneRoster REST reader (1.2 at /ims/oneroster/rostering/v1p2, 1.1 at /ims/oneroster/v1p1, found
// by probing) for a district's own feed: PowerSchool, Infinite Campus, Skyward, Aeries, Ed-Fi, and
// ClassLink Roster Server. Pure apart from the injected fetch.
//
// Auth: OAuth 2 client credentials asking for the roster-core.readonly scope only (never roster or
// demographics), or OAuth 1.0a HMAC-SHA256 for Aeries and older servers. Asks for pages of 100 (limit and
// offset) and reads on until the server's list ends, whatever page size it gives; deltas with filter=dateLastModified>'...', back-off on 429 (Retry-After), and a cap on
// what one run reads. The fetch passed in is the SSRF-safe one (common/public-fetch.mjs): https
// only, public addresses only, no redirects followed.
import { createHmac, randomBytes } from 'node:crypto'
import { RosterError, ROSTER_LIMITS } from './model.mjs'
import { canonicalFromOneRoster } from './oneroster.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

export const PATHS = Object.freeze({ '1.2': '/ims/oneroster/rostering/v1p2', '1.1': '/ims/oneroster/v1p1' })
// The only scopes ever asked for: the roster core, read-only.
export const SCOPES = Object.freeze({
  '1.2': 'https://purl.imsglobal.org/spec/or/v1p2/scope/roster-core.readonly',
  '1.1': 'https://purl.imsglobal.org/spec/or/v1p1/scope/roster-core.readonly',
})
export const COLLECTIONS = Object.freeze(['orgs', 'academicSessions', 'courses', 'classes', 'users', 'enrollments'])
export const PAGE_SIZE = 100
const MAX_RETRIES = 5

const fail = (code, message, status = 502) => new RosterError(status, code, message)

// RFC 3986 percent-encoding, as OAuth 1.0a signs.
const enc = (value) => encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/**
 * The OAuth 1.0a Authorization header for a request (two-legged: no token), signed with
 * HMAC-SHA256 (or HMAC-SHA1 when a server knows only that).
 */
export function oauth1Header({ method, url, consumerKey, consumerSecret, nonce = randomBytes(16).toString('hex'), timestamp = Math.floor(Date.now() / 1000), algorithm = 'HMAC-SHA256' }) {
  const parsed = new URL(url)
  const oauth = {
    oauth_consumer_key: consumerKey,
    oauth_nonce: nonce,
    oauth_signature_method: algorithm,
    oauth_timestamp: String(timestamp),
    oauth_version: '1.0',
  }
  const params = [...parsed.searchParams.entries(), ...Object.entries(oauth)].map(([k, v]) => [enc(k), enc(v)])
  params.sort(([ak, av], [bk, bv]) => (ak === bk ? (av < bv ? -1 : av > bv ? 1 : 0) : ak < bk ? -1 : 1))
  const base = [String(method).toUpperCase(), enc(`${parsed.protocol}//${parsed.host}${parsed.pathname}`), enc(params.map(([k, v]) => `${k}=${v}`).join('&'))].join('&')
  const hash = algorithm === 'HMAC-SHA1' ? 'sha1' : 'sha256'
  const signature = createHmac(hash, `${enc(consumerSecret)}&`).update(base).digest('base64')
  return `OAuth ${Object.entries({ ...oauth, oauth_signature: signature }).map(([k, v]) => `${enc(k)}="${enc(v)}"`).join(', ')}`
}

/** The base address and version a pasted address names: an address that already ends in a OneRoster path keeps it. */
export function splitBase(raw) {
  let url
  try {
    url = new URL(String(raw || '').trim())
  } catch {
    throw fail('roster_address', 'Paste the full https address of your OneRoster server.', 400)
  }
  if (url.protocol !== 'https:') throw fail('roster_address', 'The OneRoster address must start with https://.', 400)
  url.hash = ''
  url.search = ''
  const path = withoutTrailingSlashes(url.pathname)
  for (const [version, suffix] of Object.entries(PATHS)) {
    const at = path.indexOf(suffix)
    if (at >= 0) return { origin: url.origin, prefix: path.slice(0, at), version }
  }
  return { origin: url.origin, prefix: path, version: null }
}

/** The delta filter for records changed since a time (OneRoster's filter syntax). */
export const deltaFilter = (since) => `dateLastModified>'${new Date(since).toISOString()}'`

/**
 * deps:
 *   baseUrl, clientId, clientSecret   what the district admin pasted
 *   auth        'oauth2' (default) or 'oauth1'
 *   tokenUrl    OAuth 2 token address (default: <origin><prefix>/token, then <origin>/oauth/token)
 *   fetch       the SSRF-safe fetch
 *   sleep(ms), now()
 *   maxRecords  the cap for one run
 */
export function createOneRosterClient({ baseUrl, clientId, clientSecret, auth = 'oauth2', tokenUrl = null, fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now(), maxRecords = ROSTER_LIMITS.recordsPerRun, oauth1 = {} }) {
  if (!clientId || !clientSecret) throw fail('roster_credentials', 'Enter the client ID and secret your OneRoster server gave you.', 400)
  const base = splitBase(baseUrl)
  let version = base.version
  let token = null

  async function accessToken() {
    if (token && token.expiresAt > now() + 30000) return token.value
    const candidates = tokenUrl ? [tokenUrl] : [`${base.origin}${base.prefix}/token`, `${base.origin}/oauth/token`]
    const body = new URLSearchParams({ grant_type: 'client_credentials', scope: SCOPES[version || '1.2'] }).toString()
    let last = null
    for (const url of candidates) {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json', authorization: `Basic ${Buffer.from(`${enc(clientId)}:${enc(clientSecret)}`).toString('base64')}` },
        body,
      })
      if (res.status === 404 && !tokenUrl) {
        last = res
        continue
      }
      if (res.status === 401 || res.status === 400) throw fail('roster_credentials', 'The OneRoster server refused the client ID and secret.', 400)
      if (!res.ok) throw fail('roster_unreachable', `The OneRoster server answered ${res.status} when asked for a token.`)
      const json = await res.json()
      if (typeof json?.access_token !== 'string') throw fail('roster_unreachable', 'The OneRoster server gave no access token.')
      token = { value: json.access_token, expiresAt: now() + (Number(json.expires_in) || 3600) * 1000 }
      return token.value
    }
    throw fail('roster_unreachable', `Could not find the OneRoster token address (${last?.status || 'no answer'}). Enter it as well.`, 400)
  }

  async function headersFor(method, url) {
    if (auth === 'oauth1') return { accept: 'application/json', authorization: oauth1Header({ method, url, consumerKey: clientId, consumerSecret: clientSecret, ...oauth1 }) }
    return { accept: 'application/json', authorization: `Bearer ${await accessToken()}` }
  }

  async function get(url) {
    for (let attempt = 0; ; attempt += 1) {
      const res = await fetch(url, { method: 'GET', headers: await headersFor('GET', url) })
      if (res.status === 429 || res.status === 503) {
        if (attempt >= MAX_RETRIES) throw fail('roster_busy', 'The OneRoster server is busy. The next sync tries again.')
        const after = Number(res.headers?.get?.('retry-after'))
        await sleep(Number.isFinite(after) && after > 0 ? Math.min(after, 120) * 1000 : 1000 * 2 ** attempt)
        continue
      }
      if (res.status === 401 && auth === 'oauth2' && attempt === 0) {
        token = null
        continue
      }
      return res
    }
  }

  /** Which version the server speaks: the one its address names, else 1.2 then 1.1, by asking for one org. */
  async function probe() {
    if (version) return version
    let refused = false
    for (const candidate of ['1.2', '1.1']) {
      version = candidate
      // a 1.1 server may refuse the 1.2 scope: each version asks for its own token
      token = null
      try {
        const res = await get(`${base.origin}${base.prefix}${PATHS[candidate]}/orgs?limit=1`)
        if (res.ok) return candidate
        if (res.status === 401 || res.status === 403) refused = true
      } catch (error) {
        if (!(error instanceof RosterError)) throw error
        if (error.code === 'roster_credentials') refused = true
        else if (error.code !== 'roster_unreachable') throw error
      }
    }
    version = null
    if (refused) throw fail('roster_credentials', 'The OneRoster server refused the client ID and secret.', 400)
    throw fail('roster_unreachable', 'No OneRoster 1.1 or 1.2 server answered at that address.', 400)
  }

  /** The address the server's Link header gives for the next page: { said (there is a Link header), next }. */
  function linkOf(res, url) {
    const header = res.headers?.get?.('link')
    if (!header) return { said: false, next: null }
    const found = /<([^>]*)>\s*;[^,]*\brel="?next"?/i.exec(header)
    if (!found) return { said: true, next: null }
    try {
      const next = new URL(found[1], url)
      const here = new URL(url)
      // the district's token goes to the same list on the same server, nowhere else
      if (next.origin === here.origin && next.pathname === here.pathname && next.href !== here.href) return { said: true, next: next.href }
    } catch {
      // not an address
    }
    return { said: true, next: null, lost: true }
  }

  /**
   * A collection to its end, by what the server says: its total (x-total-count), its Link header, or else an empty page.
   * The next page starts after the records received, however many were asked for. complete is false when the end was
   * never reached: no such list (404), fewer records than the total, a page seen before, a next page that cannot be asked for.
   * → { rows, complete }
   */
  async function list(collection, { since = null, budget = { left: maxRecords } } = {}) {
    if (!COLLECTIONS.includes(collection)) throw new Error(`unknown collection ${collection}`)
    const address = (offset) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset) })
      if (since) params.set('filter', deltaFilter(since))
      return `${base.origin}${base.prefix}${PATHS[version]}/${collection}?${params}`
    }
    const rows = []
    const seen = new Set()
    const done = (complete) => ({ rows, complete })
    for (let url = address(0), received = 0; ;) {
      const res = await get(url)
      if (res.status === 404) return done(false)
      if (!res.ok) throw fail('roster_unreachable', `The OneRoster server answered ${res.status} for ${collection}.`)
      const page = (await res.json().catch(() => null))?.[collection]
      if (!Array.isArray(page)) throw fail('roster_unreachable', `The OneRoster server gave no list of ${collection}.`)
      budget.left -= page.length
      if (budget.left < 0) throw fail('roster_too_large', `The roster holds more than ${maxRecords} records. Ask Slatebox to raise the limit for your district.`, 413)
      const fresh = page.filter((row) => !row?.sourcedId || !seen.has(String(row.sourcedId)))
      for (const row of fresh) if (row?.sourcedId) seen.add(String(row.sourcedId))
      rows.push(...fresh)
      received += page.length
      const said = res.headers?.get?.('x-total-count')
      const total = typeof said === 'string' && /^\d+$/.test(said.trim()) ? Number(said) : null
      const { said: linked, next, lost } = linkOf(res, url)
      // a total smaller than what came is no total
      const counted = total !== null && total >= rows.length
      if (counted && rows.length === total) return done(true)
      if (!page.length) return done(!counted && !next && !lost)
      if (!fresh.length || lost) return done(false)
      if (linked && !next && !counted) return done(true)
      url = next || address(received)
    }
  }

  /** Every record of a collection, changed since `since` when given. */
  const all = async (collection, options) => (await list(collection, options)).rows

  /** The whole roster (or what changed since `since`), canonical. skipped: how many of its lists did not come whole. */
  async function read({ since = null } = {}) {
    await probe()
    const budget = { left: maxRecords }
    const raw = {}
    let skipped = 0
    for (const collection of COLLECTIONS) {
      const { rows, complete } = await list(collection, { since, budget })
      raw[collection] = rows
      if (!complete) skipped += 1
    }
    return { ...canonicalFromOneRoster(raw, { source: 'oneroster', version, mode: since ? 'delta' : 'bulk' }), skipped }
  }

  return { probe, read, all, version: () => version, scope: () => SCOPES[version || '1.2'] }
}

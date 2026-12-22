// Reading the website a person named on the start page (server/start/interview-core.mjs, slate mode),
// so the agent's questions and plan are about the real thing ("explanation for k12 architecture" →
// k12.io). Only hosts the person wrote themselves are read (siteHostsFromTurns reads their turns, never
// the agent's or anything the browser claims), only over safeFetch (https, public addresses, the host
// and its www. only, bytes and time capped), only where robots.txt lets Slatebox read, and only a few
// pages: the homepage, up to three of its own about/product/docs links, and /llms.txt. The text is cut
// to 8,000 characters and goes to the model as outside data (<data name="site">), never as
// instructions, and never to the drawing model. Reads are cached per host and capped per person and
// per address a day (settings.start.siteReader), so a guest cannot turn Slatebox into a crawler.
// No Meteor and no new dependency: the tests run it against TLS servers on 127.0.0.1.
import { FetchRefused, safeFetch } from './safe-fetch.mjs'
import { GUESS_LIMITS, guessHosts, nameLabel, probeSummary } from './site-guess.mjs'

export const SITE_READER_DEFAULTS = Object.freeze({
  enabled: true,
  hostsPerTalk: 2,
  newReadsPerDay: Object.freeze({ guest: 3, member: 20 }),
  perAddressPerDay: 10,
})
export const SITE_LIMITS = Object.freeze({
  text: 8000,
  pageBytes: 1.5 * 1024 * 1024,
  pageMs: 7000,
  siteMs: 15000,
  links: 3,
  cacheEntries: 200,
  cacheMs: 6 * 60 * 60 * 1000,
  // a site that did not answer is not asked again for a while: every turn of a talk names it again, and each
  // read would hold that turn up to siteMs and spend a read of the person's day
  failMs: 10 * 60 * 1000,
  // guessing a named brand's site (guess): each likely homepage in 5 s, every guess of a turn in 8 s
  probeMs: 5000,
  guessMs: 8000,
})
export const SITE_USER_AGENT = 'Slatebox site reader (+https://slatebox.com/agents)'
const TEXT_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown']

// Names that look like a domain but are a file, a version or a code name: never read.
const FILE_LIKE = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'md', 'json', 'yml', 'yaml', 'txt', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp',
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'html', 'htm', 'css', 'scss', 'py', 'rb', 'go', 'rs', 'java', 'sh', 'zip', 'gz', 'tar',
  'exe', 'dmg', 'mp3', 'mp4', 'mov', 'wav', 'log', 'lock', 'env', 'ini', 'toml', 'xml', 'sql', 'db', 'local', 'internal', 'localhost'])
// A top-level domain: letters only, 2 to 24 of them (a public suffix in shape; the fetch itself checks the address is public).
const TLD = /^[a-z]{2,24}$/
const LABEL = /^(?!-)[a-z0-9-]{1,63}(?<!-)$/

/** A host as Slatebox may read it ("k12.io"), or null: lowercased, no www., letters, digits and hyphens, a real-looking TLD. */
export function cleanHost(raw) {
  let host = String(raw ?? '').trim().toLowerCase().replace(/\.$/, '')
  if (host.startsWith('www.')) host = host.slice(4)
  if (!host || host.length > 253 || /^[\d.]+$/.test(host) || host.includes(':')) return null
  const labels = host.split('.')
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return null
  const tld = labels.at(-1)
  if (!TLD.test(tld) || FILE_LIKE.has(tld)) return null
  if (labels.some((label) => label === 'localhost')) return null
  return host
}

/**
 * The hosts a person's words name, in order, at most `max`: an https link's host, or a bare domain
 * ("k12.io"). Never an http link, an IP address, an email address, a file name (app.js), a version
 * (v1.2) or a local name.
 */
export function siteHostsFromText(text, max = SITE_READER_DEFAULTS.hostsPerTalk) {
  const words = String(text ?? '')
  const found = []
  const add = (host) => { if (host && !found.includes(host) && found.length < max) found.push(host) }
  // links first: https only; an http link is skipped as a whole (its host is not read bare either)
  const links = /\b(https?):\/\/([^\s/?#<>"')]+)/gi
  let rest = words
  for (const match of words.matchAll(links)) {
    rest = rest.replace(match[0], ' ')
    if (match[1].toLowerCase() !== 'https') continue
    const authority = match[2]
    if (authority.includes('@')) continue
    add(cleanHost(authority))
  }
  // bare domains: not part of an email address, a path or a longer dotted word
  const bare = /(^|[\s(,;:'"“‘])((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24})(?=$|[\s),;:!?'"”’]|\.(?:\s|$))/gi
  for (const match of rest.matchAll(bare)) {
    const before = rest.slice(Math.max(0, match.index + match[1].length - 1), match.index + match[1].length)
    if (before === '@') continue
    add(cleanHost(match[2]))
  }
  return found
}

/** The hosts a talk names: the person's own turns only (a chip they tapped is their own words), at most `max`. */
export function siteHostsFromTurns(turns, max = SITE_READER_DEFAULTS.hostsPerTalk) {
  const found = []
  for (const turn of Array.isArray(turns) ? turns : []) {
    if (turn?.role !== 'user' || typeof turn.content !== 'string') continue
    for (const host of siteHostsFromText(turn.content, max)) if (!found.includes(host) && found.length < max) found.push(host)
  }
  return found
}

// --- robots.txt --------------------------------------------------------------------------------

/** Whether a robots.txt rule covers `path`. A star stands for any text, a $ at the end for the end of the address. */
export function ruleMatches(rule, path) {
  const whole = rule.endsWith('$')
  const parts = (whole ? rule.slice(0, -1) : rule).split('*')
  if (parts.length === 1) return whole ? path === parts[0] : path.startsWith(parts[0])
  if (!path.startsWith(parts[0])) return false
  let at = parts[0].length
  const last = parts.pop()
  for (const part of parts.slice(1)) {
    const found = path.indexOf(part, at)
    if (found < 0) return false
    at = found + part.length
  }
  return whole ? path.length - last.length >= at && path.endsWith(last) : path.indexOf(last, at) >= 0
}

/** Whether robots.txt lets Slatebox read `path`: the rules for "Slatebox" if any, else for "*". Longest match wins; Allow wins a tie. */
export function robotsAllow(robots, path = '/') {
  const groups = []
  let current = null
  let lastWasAgent = false
  for (const raw of String(robots ?? '').split(/\r?\n/)) {
    const line = raw.split('#', 1)[0].trim()
    const at = line.indexOf(':')
    if (at < 0) continue
    const key = line.slice(0, at).trim().toLowerCase()
    const value = line.slice(at + 1).trim()
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) { current = { agents: [], rules: [] }; groups.push(current) }
      current.agents.push(value.toLowerCase())
      lastWasAgent = true
    } else {
      lastWasAgent = false
      if (!current) continue
      if (key === 'allow' || key === 'disallow') current.rules.push({ allow: key === 'allow', path: value })
    }
  }
  const mine = groups.filter((group) => group.agents.some((agent) => agent.split('/', 1)[0].trim() === 'slatebox'))
  const chosen = mine.length ? mine : groups.filter((group) => group.agents.includes('*'))
  let best = null
  for (const rule of chosen.flatMap((group) => group.rules)) {
    if (!rule.path) continue // "Disallow:" with nothing allows everything
    if (!ruleMatches(rule.path, path)) continue
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) best = rule
  }
  return best ? best.allow : true
}

// --- text from HTML ----------------------------------------------------------------------------

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', copy: '©', reg: '®', trade: '™', middot: '·', bull: '•' }
export function decodeEntities(text) {
  return String(text ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
    if (name[0] === '#') {
      const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : ''
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}
const squash = (text) => decodeEntities(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const attr = (tag, name) => {
  const match = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag)
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : null
}

/** The charset a page's bytes are in: its <meta charset> (or http-equiv), else UTF-8. Only labels Node decodes. */
export function charsetOf(bytes) {
  const head = Buffer.from(bytes).subarray(0, 2048).toString('latin1')
  const match = /<meta[^>]+charset\s*=\s*["']?\s*([a-z0-9_-]+)/i.exec(head)
  const label = (match?.[1] || 'utf-8').toLowerCase()
  try { new TextDecoder(label); return label } catch { return 'utf-8' }
}
export const decodePage = (bytes) => new TextDecoder(charsetOf(bytes)).decode(bytes)

/** A page's links in its navigation (and header), as { href, text }, before nav is dropped from the text. */
export function navLinks(html) {
  const out = []
  const zones = [...String(html).matchAll(/<(nav|header)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => m[2])
  for (const zone of zones.length ? zones : [String(html)]) {
    for (const m of zone.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
      const href = attr(m[1], 'href')
      if (href) out.push({ href, text: squash(m[2]).slice(0, 80) })
    }
  }
  return out
}

/**
 * A page's readable text: its title, meta description, og: title and description, then its headings,
 * paragraphs and list items, in order. Scripts, styles, noscript, svg, templates, nav and footers go.
 * → { title, text }
 */
export function extractText(html) {
  const page = String(html ?? '')
  const title = squash(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(page)?.[1] ?? '')
  const metas = []
  for (const m of page.matchAll(/<meta\b[^>]*>/gi)) {
    const name = (attr(m[0], 'name') || attr(m[0], 'property') || '').toLowerCase()
    if (name === 'description' || name === 'og:title' || name === 'og:description' || name === 'og:site_name') {
      const content = attr(m[0], 'content')
      if (content) metas.push(content.replace(/\s+/g, ' ').trim())
    }
  }
  const body = page
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|nav|footer|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ')
  const parts = []
  for (const m of body.matchAll(/<(h[1-3]|p|li|dt|dd|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const words = squash(m[2])
    if (words.length < 2) continue
    parts.push(/^h/i.test(m[1]) ? '# ' + words : words)
  }
  const lines = [...new Set([title && 'Title: ' + title, ...metas, ...parts].filter(Boolean))]
  return { title, text: lines.join('\n') }
}

const LINK_WORDS = /\b(?:about|product|products|platform|docs|documentation|pricing|architecture|how[- ]it[- ]works|how|features|solutions|overview)\b/i

/** Up to `max` same-host pages from the homepage's navigation that say what the thing is. */
export function pickLinks(links, base, host, max = SITE_LIMITS.links) {
  const out = []
  for (const { href, text } of links) {
    let url
    try { url = new URL(href, base) } catch { continue }
    if (url.protocol !== 'https:' || url.href.length > 2048) continue
    const name = url.hostname.toLowerCase().replace(/^www\./, '')
    if (name !== host) continue
    url.hash = ''
    if (url.pathname === '/' || out.some((item) => item.url === url.href)) continue
    if (!LINK_WORDS.test(url.pathname.replace(/[/_-]+/g, ' ')) && !LINK_WORDS.test(text)) continue
    out.push({ url: url.href, name: (text || url.pathname.split('/').filter(Boolean).at(-1) || 'Page').slice(0, 40) })
    if (out.length >= max) break
  }
  return out
}

// --- the reader ----------------------------------------------------------------------------------

/** The reader's settings, read from settings.start.siteReader over the defaults (bounded). */
export function siteReaderSettings(raw) {
  const value = raw && typeof raw === 'object' ? raw : {}
  const count = (n, fallback, max) => (Number.isInteger(n) && n >= 0 && n <= max ? n : fallback)
  return {
    enabled: value.enabled !== false,
    hostsPerTalk: count(value.hostsPerTalk, SITE_READER_DEFAULTS.hostsPerTalk, 4),
    newReadsPerDay: {
      guest: count(value.newReadsPerDay?.guest, SITE_READER_DEFAULTS.newReadsPerDay.guest, 100),
      member: count(value.newReadsPerDay?.member, SITE_READER_DEFAULTS.newReadsPerDay.member, 1000),
    },
    perAddressPerDay: count(value.perAddressPerDay, SITE_READER_DEFAULTS.perAddressPerDay, 10000),
  }
}

const reasonOf = (error) => {
  const message = String(error?.message || '')
  if (/not public|not one this fetch|https addresses|credentials|web address/i.test(message)) return 'notPublic'
  if (/too long/i.test(message)) return 'timeout'
  return 'refused'
}

/**
 * deps: {
 *   fetch?(url, opts) → { bytes, contentType }    safeFetch by default (tests add their lookup and ca)
 *   settings?() → settings.start.siteReader        read on each call, so an admin's change applies at once
 *   now?() → ms
 *   counter?: { take(key, cap) → boolean, give(key) }   the day's reads, shared by every app server (meteor.js keeps
 *                                                  them in Mongo); in memory when left out (one server, the tests)
 * }
 * read(host, actor) → { ok, host, pages: [names], text, reason?, cached? }
 * guess(names, actor, words) → { sites: [{ host, title, description }], capped }   the sites a name may mean (site-guess.mjs):
 *   name.com/.io/.ai/.app/.dev probed for a real homepage (robots allowing), its title and description; parked pages
 *   dropped. A name probed over the network counts as one read toward the same caps; a cached probe counts nothing.
 *   actor: { userId, guest, address }              whose read it counts toward (a cache hit counts toward nothing)
 *   reason: off | notPublic | robots | timeout | refused | capped | empty
 */
export function createSiteReader(deps = {}) {
  const fetchPage = deps.fetch || safeFetch
  const now = deps.now || Date.now
  const cache = new Map() // host → { at, digest }
  const probes = new Map() // host → { at, ttl, site: { host, title, description } | null }
  const counter = deps.counter || memoryCounter()

  const dayKey = () => new Date(now()).toISOString().slice(0, 10)
  // one more read of the person's and the address's day, or false (and nothing counted) when either is used up
  async function take(actor, settings) {
    const who = actor.userId ? String(actor.userId) : null
    const perPerson = actor.guest ? settings.newReadsPerDay.guest : settings.newReadsPerDay.member
    const person = who ? `${dayKey()}|person|${who}` : null
    const address = actor.address ? `${dayKey()}|address|${actor.address}` : null
    if (person && !(await counter.take(person, perPerson))) return false
    if (address && !(await counter.take(address, settings.perAddressPerDay))) {
      if (person) await counter.give(person)
      return false
    }
    return true
  }

  function cached(host) {
    const hit = cache.get(host)
    if (!hit) return null
    if (now() - hit.at > (hit.ttl ?? SITE_LIMITS.cacheMs)) { cache.delete(host); return null }
    // most recently used last
    cache.delete(host)
    cache.set(host, hit)
    return hit.digest
  }
  function keep(host, digest, ttl) {
    cache.set(host, { at: now(), digest, ...(ttl && { ttl }) })
    while (cache.size > SITE_LIMITS.cacheEntries) cache.delete(cache.keys().next().value)
  }

  async function read(rawHost, actor = {}) {
    const settings = siteReaderSettings(deps.settings?.())
    const host = cleanHost(rawHost)
    if (!host) return { ok: false, host: String(rawHost ?? '').slice(0, 80), pages: [], text: '', reason: 'notPublic' }
    if (!settings.enabled) return { ok: false, host, pages: [], text: '', reason: 'off' }
    const hit = cached(host)
    if (hit) return { ...hit, cached: true }
    if (!(await take(actor, settings))) return { ok: false, host, pages: [], text: '', reason: 'capped' }

    const deadline = now() + SITE_LIMITS.siteMs
    const allowHosts = [host, 'www.' + host]
    const get = (url, contentTypes = TEXT_TYPES) => {
      const left = deadline - now()
      if (left <= 0) return Promise.reject(new FetchRefused('The address took too long to answer.'))
      return fetchPage(url, { allowHosts, userAgent: SITE_USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1', maxBytes: SITE_LIMITS.pageBytes, timeoutMs: Math.min(SITE_LIMITS.pageMs, left), contentTypes })
    }
    const done = (digest) => { keep(host, digest); return digest }

    // robots.txt first: a missing one (or one that will not answer) lets Slatebox read; a Disallow does not
    let robots = ''
    try { robots = decodePage((await get(`https://${host}/robots.txt`, ['text/plain', 'text/html'])).bytes) } catch { robots = '' }
    if (!robotsAllow(robots, '/')) return done({ ok: false, host, pages: [], text: '', reason: 'robots' })

    let home
    try {
      home = await get(`https://${host}/`)
    } catch (error) {
      // a failure is kept only briefly (SITE_LIMITS.failMs): the rest of this talk does not wait on it again, a later talk may read it
      const digest = { ok: false, host, pages: [], text: '', reason: reasonOf(error) }
      keep(host, digest, SITE_LIMITS.failMs)
      return digest
    }
    const html = decodePage(home.bytes)
    const first = home.contentType === 'text/html' || home.contentType === 'application/xhtml+xml' ? extractText(html) : { title: '', text: html.replace(/\s+/g, ' ').trim() }
    const pages = [{ name: 'Home', text: first.text }]
    const links = home.contentType === 'text/plain' || home.contentType === 'text/markdown' ? [] : pickLinks(navLinks(html), `https://${host}/`, host)
    const more = links.filter((link) => robotsAllow(robots, new URL(link.url).pathname))
    const llms = robotsAllow(robots, '/llms.txt') ? [{ url: `https://${host}/llms.txt`, name: 'llms.txt', plain: true }] : []
    const settled = await Promise.allSettled([...more, ...llms].map(async (link) => {
      const page = await get(link.url, link.plain ? ['text/plain', 'text/markdown'] : TEXT_TYPES)
      const body = decodePage(page.bytes)
      const text = page.contentType === 'text/html' || page.contentType === 'application/xhtml+xml' ? extractText(body).text : body.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
      return { name: link.name, text }
    }))
    for (const result of settled) if (result.status === 'fulfilled' && result.value.text) pages.push(result.value)

    // one text for every page, capped: each page under its name
    let text = ''
    const named = []
    for (const page of pages) {
      if (!page.text) continue
      const block = `## ${page.name}\n${page.text}\n\n`
      if (text.length >= SITE_LIMITS.text) break
      text += block.slice(0, SITE_LIMITS.text - text.length)
      named.push(page.name)
    }
    text = text.trim()
    if (!text) return done({ ok: false, host, pages: [], text: '', reason: 'empty' })
    return done({ ok: true, host, pages: named, title: first.title || '', text })
  }

  function probed(host) {
    const hit = probes.get(host)
    if (!hit) return undefined
    if (now() - hit.at > hit.ttl) { probes.delete(host); return undefined }
    return hit.site
  }
  function keepProbe(host, site, ttl) {
    probes.set(host, { at: now(), ttl, site })
    while (probes.size > SITE_LIMITS.cacheEntries * 2) probes.delete(probes.keys().next().value)
  }

  // One likely site: robots.txt lets Slatebox read its homepage, the homepage answers in time on the host (or its
  // www.) with HTML, and it says what it is (a title or description that is not a parked or for-sale page).
  async function probe(host, deadline) {
    const allowHosts = [host, 'www.' + host]
    const get = (url, contentTypes, maxBytes) => {
      const left = deadline - now()
      if (left <= 0) return Promise.reject(new FetchRefused('The address took too long to answer.'))
      return fetchPage(url, { allowHosts, userAgent: SITE_USER_AGENT, accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1', maxBytes, timeoutMs: Math.min(SITE_LIMITS.probeMs, left), contentTypes })
    }
    let robots = ''
    try { robots = decodePage((await get(`https://${host}/robots.txt`, ['text/plain', 'text/html'], 256 * 1024)).bytes) } catch { robots = '' }
    if (!robotsAllow(robots, '/')) return { site: null, ttl: SITE_LIMITS.cacheMs }
    try {
      const home = await get(`https://${host}/`, ['text/html', 'application/xhtml+xml'], SITE_LIMITS.pageBytes)
      const summary = probeSummary(decodePage(home.bytes))
      return { site: summary ? { host, ...summary } : null, ttl: SITE_LIMITS.cacheMs }
    } catch {
      return { site: null, ttl: SITE_LIMITS.failMs }
    }
  }

  async function guess(rawNames, actor = {}, words = '') {
    const settings = siteReaderSettings(deps.settings?.())
    const names = (Array.isArray(rawNames) ? rawNames : []).map(nameLabel).filter(Boolean).slice(0, GUESS_LIMITS.names)
    if (!settings.enabled || !names.length) return { sites: [], capped: false }
    const deadline = now() + SITE_LIMITS.guessMs
    let capped = false
    const perName = await Promise.all(names.map(async (name) => {
      const hosts = guessHosts(name, words)
      const known = hosts.map((host) => probed(host))
      const missing = hosts.filter((host, i) => known[i] === undefined)
      if (missing.length && !(await take(actor, settings))) {
        capped = true
        return known.filter(Boolean)
      }
      const fresh = new Map(await Promise.all(missing.map(async (host) => {
        const result = await probe(host, deadline)
        keepProbe(host, result.site, result.ttl)
        return [host, result.site]
      })))
      return hosts.map((host, i) => (known[i] !== undefined ? known[i] : fresh.get(host))).filter(Boolean)
    }))
    // first each name's best site, then the rest, two in all
    const sites = []
    for (let round = 0; sites.length < GUESS_LIMITS.sites && perName.some((list) => list[round]); round++) {
      for (const list of perName) if (list[round] && sites.length < GUESS_LIMITS.sites) sites.push(list[round])
    }
    return { sites, capped }
  }

  return { read, guess, settings: () => siteReaderSettings(deps.settings?.()) }
}

/** The day's read counts in this server's memory: the tests, and a single app server without the shared store. */
export function memoryCounter() {
  const counts = new Map()
  return {
    take(key, cap) {
      const n = counts.get(key) || 0
      if (n >= cap) return false
      counts.set(key, n + 1)
      // only today's counts are kept
      if (counts.size > 5000) { const day = key.slice(0, 10); for (const name of counts.keys()) if (!name.startsWith(day)) counts.delete(name) }
      return true
    },
    give(key) {
      const n = counts.get(key) || 0
      if (n > 0) counts.set(key, n - 1)
    },
  }
}

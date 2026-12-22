// A web page as text: what the site reader (site-reader.mjs), the course reader (learn/resource-text.mjs) and the
// infographic's pages read from HTML and robots.txt. Each is read in one pass (imports/api/common/mermaid/text-scan.mjs).
// Pure: no Meteor, no network. The page worker (page-worker.mjs) runs it apart from the app's own thread.
import { elementsOf, matchInTag, tagsOf, withoutComments, withoutElements, withoutTags } from '../../imports/api/common/mermaid/text-scan.mjs'

// --- robots.txt --------------------------------------------------------------------------------

// How much of robots.txt is read (RFC 9309 asks for 500 KiB at least), and how far its * rules may look along one path:
// 2,500 of them for a path of 2,000 characters. One that asks for more cannot be read, and neither can its page.
export const ROBOTS_LIMITS = Object.freeze({ bytes: 500 * 1024, steps: 5_000_000 })

/** Whether a robots.txt rule covers `path`. A star stands for any text, a $ at the end for the end of the address. */
export function ruleMatches(rule, path) {
  const whole = rule.endsWith('$')
  const parts = (whole ? rule.slice(0, -1) : rule).split('*')
  if (!path.startsWith(parts[0])) return false
  let at = parts[0].length
  if (parts.length === 1) return !whole || at === path.length
  const last = whole ? parts.pop() : null
  for (let i = 1; i < parts.length; i++) {
    if (!parts[i]) continue
    const found = path.indexOf(parts[i], at)
    if (found < 0) return false
    at = found + parts[i].length
  }
  return last === null || (path.length - last.length >= at && path.endsWith(last))
}

/**
 * Whether robots.txt lets Slatebox read `path`: the rules for "Slatebox" if any, else for "*". Longest match wins; Allow
 * wins a tie. Throws when it holds more rules than Slatebox works through (ROBOTS_LIMITS).
 */
export function robotsAllow(robots, path = '/') {
  const groups = []
  let current = null
  let lastWasAgent = false
  for (const raw of String(robots ?? '').split(/\r?\n/)) {
    const note = raw.indexOf('#')
    const line = (note < 0 ? raw : raw.slice(0, note)).trim()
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
  let steps = 0
  for (const { rules } of chosen) {
    for (const rule of rules) {
      if (!rule.path) continue // "Disallow:" with nothing allows everything
      if (best && (rule.path.length < best.path.length || (rule.path.length === best.path.length && !rule.allow))) continue
      if (rule.path.includes('*') && (steps += path.length) > ROBOTS_LIMITS.steps) throw new Error('robots.txt holds too many rules')
      if (ruleMatches(rule.path, path)) best = rule
    }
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
/** Markup as one line of words. */
export function squash(text) {
  const words = withoutTags(String(text ?? ''))
  return (words.includes('&') ? decodeEntities(words) : words).replace(/\s+/g, ' ').trim()
}
const attrPatterns = new Map()
/** An attribute of one tag, or null. */
export function attr(tag, name) {
  if (!attrPatterns.has(name)) attrPatterns.set(name, new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i'))
  const match = attrPatterns.get(name).exec(tag)
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : null
}

/** The charset a page's bytes are in: its <meta charset> (or http-equiv), else UTF-8. Only labels Node decodes. */
export function charsetOf(bytes) {
  const head = Buffer.from(bytes.subarray ? bytes.subarray(0, 2048) : bytes).subarray(0, 2048).toString('latin1')
  const match = matchInTag(head, 'meta', /charset\s*=\s*(?:["']\s*)?([a-z0-9_-]+)/gi)
  const label = (match?.[1] || 'utf-8').toLowerCase()
  try { new TextDecoder(label); return label } catch { return 'utf-8' }
}
export const decodePage = (bytes) => new TextDecoder(charsetOf(bytes)).decode(bytes)

/** A page's links in its navigation (and header), as { href, text }, before nav is dropped from the text. */
export function navLinks(html) {
  const out = []
  const page = String(html)
  const zones = elementsOf(page, 'nav|header').map((zone) => zone.inner)
  for (const zone of zones.length ? zones : [page]) {
    for (const link of elementsOf(zone, 'a')) {
      const href = attr(link.attrs, 'href')
      if (href) out.push({ href, text: squash(link.inner).slice(0, 80) })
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
  const title = squash(elementsOf(page, 'title', { limit: 1 })[0]?.inner ?? '')
  const metas = []
  for (const tag of tagsOf(page, 'meta')) {
    const name = (attr(tag, 'name') || attr(tag, 'property') || '').toLowerCase()
    if (name === 'description' || name === 'og:title' || name === 'og:description' || name === 'og:site_name') {
      const content = attr(tag, 'content')
      if (content) metas.push(content.replace(/\s+/g, ' ').trim())
    }
  }
  const body = withoutElements(withoutComments(page), 'script|style|noscript|svg|template|nav|footer|iframe|head')
  const parts = []
  for (const part of elementsOf(body, 'h[1-3]|p|li|dt|dd|blockquote')) {
    const words = squash(part.inner)
    if (words.length < 2) continue
    parts.push(part.name[0] === 'h' ? '# ' + words : words)
  }
  const lines = [...new Set([title && 'Title: ' + title, ...metas, ...parts].filter(Boolean))]
  return { title, text: lines.join('\n') }
}

const LINK_WORDS = /\b(?:about|product|products|platform|docs|documentation|pricing|architecture|how[- ]it[- ]works|how|features|solutions|overview)\b/i

/** Up to `max` same-host pages from the homepage's navigation that say what the thing is. */
export function pickLinks(links, base, host, max = 3) {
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

// Courses from the person's own resources (owner 2026-12-05: "turn my post into a course", in conversation with
// Slatebox): reading what they share. A link to their post or doc page, text they paste, a text or captions file they
// attach, or one of their slates. Each becomes one stored resource the course is drafted from and cites
// (public-builder.mjs, mode 'resources'); the web research only supports it.
//
// Reading a link goes through safe-fetch.mjs only (https, public addresses only, every redirect checked, bytes and
// time capped), to that page's own site (allowHosts: the host, with and without www, and the same site's own
// subdomains or parent, as slatebox.com/blog moving to blog.slatebox.com; never a sibling on a shared host such as
// one blog to another on the same platform), and only when each host's robots.txt lets Slatebox read that path. A page behind a paywall or a login is never read: the person pastes or
// attaches the text instead (and says it is theirs to use). Nothing here calls a model.
//
// Pure apart from the injected fetch; tested against local TLS servers (scripts/learn-course-resources.test.mjs).
//   createResourceReader({ fetch, ca? }) → { readUrl(url), fromText({ text, title }), fromUpload({ name, contentType, base64 }), fromSlate({ title, nodes }) }
//   each → { ok: true, resource } | { ok: false, reason, message }
import { notePos } from 'slateboxjs/operations'
import { createHash } from 'node:crypto'
import { FetchRefused, checkUrl, safeFetch } from '../common/safe-fetch.mjs'
import { decodeEntities, decodePage, robotsAllow } from '../common/site-reader.mjs'
import { normalizeByline } from './resource-course.mjs'
import { withoutNoteAddresses } from './slate-source.mjs'

export { urlsIn } from '../../imports/api/common/learn/course-builder-ui.mjs'

export const RESOURCE_KINDS = Object.freeze(['url', 'text', 'upload', 'slate'])
export const RESOURCE_LIMITS = Object.freeze({
  // one page or one file, and how long a page may take
  pageBytes: 2 * 1024 * 1024, uploadBytes: 2 * 1024 * 1024, pageMs: 10_000,
  // what one resource keeps (longer text is cut, with a note), and the least an article holds to be a course's spine
  textChars: 60_000, pasteChars: 200_000, minWords: 300, titleChars: 200,
})
export const RESOURCE_USER_AGENT = 'Slatebox course reader (+https://slatebox.com/agents)'
// the files a person may attach in v1 (PDF, Word and PowerPoint wait for their readers)
export const UPLOAD_EXTENSIONS = Object.freeze(['.txt', '.md', '.markdown', '.html', '.htm', '.vtt', '.srt'])
const VIDEO_HOSTS = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com)$/i

/** Why a resource could not be read, in one plain sentence each (nothing is charged for any of them). */
export const RESOURCE_WORDS = Object.freeze({
  invalid: 'Give the address of a web page, starting with https://.',
  private_address: 'That address is not a public web page, so Slatebox could not read it.',
  off_site: 'That link sends readers on to another site, so Slatebox did not follow it. Share the address of the page itself.',
  robots: 'That site asks automated readers not to read this page, so Slatebox did not. If you wrote it, paste the text or attach it.',
  paywalled: 'That page is behind a paywall, so Slatebox will not read it. If you wrote it, paste the text or attach it.',
  blocked: 'That site would not let Slatebox read the page. If you wrote it, paste the text or attach it.',
  login: 'That page needs a sign-in, so Slatebox will not read it. If you wrote it, paste the text or attach it.',
  too_short: 'That has too little text to build a course from (it needs about 300 words). Add more, or share a longer post.',
  not_text: 'That is not a page of text Slatebox can read. Share a web page, or paste the text.',
  unreadable: 'Slatebox could not read that page just now. Try again, or paste the text.',
  too_large: 'That is larger than Slatebox reads (2 MB). Paste the part you want the course to cover.',
  file_type: 'Attach a .txt, .md, .html, .vtt or .srt file, or paste the text. PDF, Word and PowerPoint files are coming.',
  video: 'Slatebox does not read videos yet. Paste the video\'s transcript or attach its captions file (.vtt or .srt), and share the post that goes with it.',
  empty: 'There is no text in that. Paste the text, or share a link to the page.',
})
const refused = (reason) => ({ ok: false, reason, message: RESOURCE_WORDS[reason] || RESOURCE_WORDS.unreadable })

// ---- text helpers (pure) -------------------------------------------------------------------------------------------

const squash = (text) => decodeEntities(String(text ?? '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
const attr = (tag, name) => {
  const match = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag)
  return match ? decodeEntities(match[1] ?? match[2] ?? match[3] ?? '') : null
}
export const wordsIn = (text) => (String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length
export const sha256 = (text) => createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')
const clip = (text, max) => {
  const value = String(text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').trim() // eslint-disable-line no-control-regex
  if (value.length <= max) return { text: value, truncated: false }
  return { text: value.slice(0, max).replace(/\s+\S*$/, ''), truncated: true }
}

/**
 * The article's own words, in reading order: the page's <article> (the longest, if several), else its <main>, else its
 * body; headings marked "# ", paragraphs, list items, quotes and code lines. Scripts, styles, navigation, headers,
 * footers, asides and forms go. A page whose prose sits outside paragraph tags (tables, <font>, <br><br>) is read by
 * its runs of text instead. → string
 */
export function articleText(html) {
  const page = String(html ?? '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|noscript|svg|template|iframe|head|form)\b[\s\S]*?<\/\1>/gi, ' ')
  const longest = (tag) => [...page.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi'))].map((m) => m[1]).sort((a, b) => b.length - a.length)[0]
  const zone = (longest('article') || longest('main') || /<body\b[^>]*>([\s\S]*)<\/body>/i.exec(page)?.[1] || page)
    .replace(/<(nav|header|footer|aside)\b[\s\S]*?<\/\1>/gi, ' ')
  const parts = []
  for (const m of zone.matchAll(/<(h[1-4]|p|li|blockquote|pre|dt|dd|figcaption)\b[^>]*>([\s\S]*?)<\/\1>/gi)) {
    const words = squash(m[2])
    if (words.length < 2) continue
    parts.push(/^h/i.test(m[1]) ? `# ${words}` : words)
  }
  const once = (lines) => { const seen = new Set(); return lines.filter((line) => (seen.has(line) ? false : seen.add(line))).join('\n') }
  // a page laid out the old way (tables and <font>, paragraphs split by <br><br>, as paulgraham.com): its prose sits
  // outside any paragraph tag, so the tagged blocks hold a stray quote at most. When the page's long runs of text
  // outweigh the tagged blocks twice over, the runs are the article. A page of bare text is read the same way.
  const loose = looseLines(zone)
  const blockWords = wordsIn(parts.join(' '))
  const runWords = loose.reduce((sum, line) => { const n = wordsIn(line); return n >= 20 ? sum + n : sum }, 0)
  if (!parts.length || runWords > 2 * blockWords) return loose.length ? once(loose) : squash(zone)
  return once(parts)
}

// a page's text as lines: blocks, table cells and <br><br> end a line, a single <br> is a space, headings keep "# "
const BLOCK_TAG = /<\/?(?:p|div|td|th|tr|table|tbody|thead|li|ul|ol|dl|dt|dd|blockquote|pre|center|section|figure|figcaption|hr)\b[^>]*>/gi
const HEADING_MARK = '\u0001'
function looseLines(zone) {
  return String(zone ?? '').replace(/\s+/g, ' ')
    .replace(/<h[1-4]\b[^>]*>/gi, `\n${HEADING_MARK}`).replace(/<\/h[1-4]\s*>/gi, '\n')
    .replace(/(?:<br\s*\/?>\s*){2,}/gi, '\n').replace(BLOCK_TAG, '\n').replace(/<br\s*\/?>/gi, ' ')
    .split('\n')
    .map((line) => {
      const words = squash(line.split(HEADING_MARK).join(' '))
      return line.includes(HEADING_MARK) && words ? `# ${words}` : words
    })
    .filter((line) => line.replace(/^# /, '').length >= 2)
}

const ldBlocks = (html) => [...String(html ?? '').matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => {
  try {
    const value = JSON.parse(m[1])
    const all = Array.isArray(value) ? value : Array.isArray(value?.['@graph']) ? value['@graph'] : [value]
    return all.filter((v) => v && typeof v === 'object')
  } catch { return [] }
})
const metaOf = (html) => {
  const out = new Map()
  for (const m of String(html ?? '').matchAll(/<meta\b[^>]*>/gi)) {
    const name = (attr(m[0], 'name') || attr(m[0], 'property') || '').toLowerCase()
    const content = attr(m[0], 'content')
    if (name && content && !out.has(name)) out.set(name, content.replace(/\s+/g, ' ').trim())
  }
  return out
}
const hostOf = (url) => { try { return new URL(url).hostname.toLowerCase().replace(/^www\./, '') } catch { return '' } }
// the last two labels (three for a two-label public suffix such as co.uk): enough to keep a canonical link on its own site
export const siteOf = (host) => {
  const labels = String(host || '').split('.').filter(Boolean)
  const two = labels.slice(-2).join('.')
  return labels.length > 2 && /^(co|com|org|net|ac|gov|edu)\.[a-z]{2}$/.test(two) ? labels.slice(-3).join('.') : two
}

// "The post — Its Site" as "The post": the site is credited on its own
const escapeRe = (text) => String(text).replace(/[.*+?^$()|[\]\\{}]/g, '\\$&')
const withoutSite = (title, site) => {
  const name = String(site || '').trim()
  if (!name || name.length >= title.length) return title
  const cut = title.replace(new RegExp(`\\s+[|\u2014\u2013\u00b7:-]\\s+${escapeRe(name)}\\s*$`, 'i'), '').trim()
  return cut.length >= 3 ? cut : title
}

/**
 * Whether a host is the shared page's own site: the same host with or without www, or its own subdomain or parent on
 * the same registrable site (slatebox.com and blog.slatebox.com). Two siblings on one shared host (one blog and another
 * on the same platform) are not the same site.
 */
export function sameSite(name, bare) {
  const a = String(name || '').toLowerCase().replace(/^www\./, '')
  const b = String(bare || '').toLowerCase().replace(/^www\./, '')
  if (!a || !b) return false
  if (a === b) return true
  if (siteOf(a) !== siteOf(b)) return false
  return a.endsWith(`.${b}`) || b.endsWith(`.${a}`)
}

/**
 * Who to credit, from the page itself (prefilled for the person to edit): title, author, site, canonical address (https
 * and on the same site, else the address read), date (YYYY-MM-DD) and a license link when the page names one.
 */
export function creditOf(html, url) {
  const meta = metaOf(html)
  const ld = ldBlocks(html)
  const article = ld.find((v) => /Article|BlogPosting|NewsArticle|TechArticle|Report/i.test(String(v['@type'] || ''))) || ld[0] || {}
  const ldAuthor = Array.isArray(article.author) ? article.author[0] : article.author
  const linkTag = (rel) => [...String(html ?? '').matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).find((tag) => (attr(tag, 'rel') || '').toLowerCase().split(/\s+/).includes(rel))
  const site = squash(meta.get('og:site_name') || (typeof article.publisher === 'object' ? article.publisher?.name : '') || hostOf(url)).slice(0, 120)
  const title = withoutSite(squash(meta.get('og:title') || article.headline || /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(String(html ?? ''))?.[1] || ''), site).slice(0, RESOURCE_LIMITS.titleChars)
  // the byline when the page names no author in its metadata: a rel="author" link, else a link to an author page
  const byline = [...String(html ?? '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)]
    .filter((m) => /\brel\s*=\s*["']?[^"'>]*\bauthor\b/i.test(m[1]) || /\bhref\s*=\s*["'][^"']*\/(?:authors?|people|profile)\/[^"'/]+\/?["']/i.test(m[1]))
    .map((m) => squash(m[2])).find((name) => wordsIn(name) >= 1 && wordsIn(name) <= 6)
  const bylineName = byline || ''
  const named = (value) => (typeof value === 'string' && !/^https?:\/\//i.test(value.trim()) ? value : '')
  // one name, spaced as a name: a handle or a domain a page split with a stray space ("swyx .ai") is whole again
  const author = normalizeByline(squash(named(meta.get('author')) || named(meta.get('article:author')) || (typeof ldAuthor === 'string' ? named(ldAuthor) : ldAuthor?.name) || bylineName || ''), 120)
  let canonicalUrl = url
  const canonical = linkTag('canonical') ? attr(linkTag('canonical'), 'href') : null
  if (canonical) {
    try {
      const resolved = new URL(canonical, url)
      if (resolved.protocol === 'https:' && siteOf(hostOf(resolved.href)) === siteOf(hostOf(url))) canonicalUrl = resolved.href.replace(/#.*$/, '')
    } catch { /* the address read stands */ }
  }
  const rawDate = String(meta.get('article:published_time') || article.datePublished || meta.get('date') || /<time\b[^>]*\sdatetime\s*=\s*["']([^"']+)["']/i.exec(String(html ?? ''))?.[1] || '')
  const date = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : /^\d{4}/.test(rawDate) ? rawDate.slice(0, 4) : ''
  const licenseHref = linkTag('license') ? attr(linkTag('license'), 'href') : null
  let license = ''
  if (licenseHref) { try { license = new URL(licenseHref, url).href } catch { license = '' } }
  return { title, author, site, canonicalUrl, date, license }
}

const PAYWALL_MARKERS = [
  /class\s*=\s*["'][^"']*\bpaywall\b/i, /data-testid\s*=\s*["']paywall/i, /id\s*=\s*["']paywall/i,
  /<meta\b[^>]*(?:name|property)\s*=\s*["']article:content_tier["'][^>]*content\s*=\s*["'](?:locked|metered)["']/i,
  /<meta\b[^>]*content\s*=\s*["'](?:locked|metered)["'][^>]*(?:name|property)\s*=\s*["']article:content_tier["']/i,
]
const SUBSCRIBE = /\b(subscribe|become a (paid )?member|upgrade to paid) to (continue|keep) reading\b|\bthis (post|article|story) is for (paid )?subscribers\b|\bkeep reading with a .{0,20}subscription\b/i

/** Whether a page keeps its article behind a paywall (it is then never read, whatever text it shows). */
export function paywalled(html, text) {
  const page = String(html ?? '')
  if (ldBlocks(page).some((v) => v.isAccessibleForFree === false || String(v.isAccessibleForFree).toLowerCase() === 'false')) return true
  if (/"isAccessibleForFree"\s*:\s*"?false"?/i.test(page)) return true
  if (PAYWALL_MARKERS.some((re) => re.test(page))) return true
  return SUBSCRIBE.test(String(text ?? '')) && wordsIn(text) < 1200
}

/** Whether the page asked for a sign-in instead of showing an article (a login page, or a form with a password). */
export function loginWalled(html, text, finalUrl) {
  let path = ''
  try { path = new URL(finalUrl).pathname } catch { path = '' }
  if (/\/(log-?in|sign-?in|signin|auth|sso|account\/login)\b/i.test(path)) return true
  return /<input\b[^>]*type\s*=\s*["']?password/i.test(String(html ?? '')) && wordsIn(text) < RESOURCE_LIMITS.minWords
}

/** A captions file (.vtt or .srt) as its spoken words: the header, cue numbers, timings and tags go. */
export function captionsText(raw) {
  const lines = String(raw ?? '').replace(/\r/g, '').split('\n')
  const out = []
  for (const line of lines) {
    const t = line.trim()
    if (!t || /^WEBVTT\b/.test(t) || /^\d+$/.test(t) || /-->/.test(t) || /^(NOTE|STYLE|REGION)\b/.test(t)) continue
    const words = t.replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, '').trim()
    if (words && out[out.length - 1] !== words) out.push(words)
  }
  return out.join(' ').replace(/\s+/g, ' ').trim()
}

/** Markdown as plain reading text: headings kept as "# ", links as their words, images, code fences and emphasis marks dropped. */
export function markdownText(raw) {
  return String(raw ?? '').replace(/\r/g, '')
    .replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/^```.*$/gm, '').trim())
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '# ')
    .replace(/(\*\*|__|\*|_|`)/g, '')
    .split('\n').map((l) => l.trim()).filter(Boolean).join('\n')
}

/**
 * The check phrase a provided source carries: one whole sentence of its own words (8 to 30 words, no address in it),
 * from the first quarter when it can, so publish can confirm the page still says it (source-verify.mjs) and a
 * learner sees where a fact came from. → string ('' when none fits)
 */
export function checkPhraseOf(text) {
  // sentences inside one line (one paragraph of the page): a phrase never runs across two of its blocks, which the
  // page's own text would not hold together
  const sentences = String(text ?? '').split('\n').filter((line) => !line.startsWith('# '))
    .flatMap((line) => line.replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/))
  const fits = (s) => { const n = wordsIn(s); return n >= 8 && n <= 30 && !/https?:\/\/|www\./i.test(s) && /[.!?]$/.test(s.trim()) }
  const found = sentences.find(fits) || sentences.find((s) => wordsIn(s) >= 6) || ''
  return found.trim().slice(0, 300)
}

/** The first heading or line, as a title. */
const titleFrom = (text, fallback) => (String(text ?? '').split('\n').map((l) => l.replace(/^#\s*/, '').trim()).find((l) => l.length >= 3) || fallback).slice(0, RESOURCE_LIMITS.titleChars)

/** A slate's notes as reading text, top to bottom and left to right (a row is notes within 40 px of each other). */
export function slateText(nodes) {
  const notes = (Array.isArray(nodes) ? nodes : [])
    .map((n) => ({ text: String(n?.options?.text ?? n?.text ?? '').replace(/\s+/g, ' ').trim(), ...notePos({ ...n, ...n?.options }, 0) }))
    .filter((n) => n.text)
  notes.sort((a, b) => (Math.abs(a.y - b.y) > 40 ? a.y - b.y : a.x - b.x))
  return notes.map((n) => n.text).join('\n')
}

function finish(kind, base, raw, { minWords = RESOURCE_LIMITS.minWords, maxChars = RESOURCE_LIMITS.textChars } = {}) {
  const { text, truncated } = clip(raw, maxChars)
  if (!text) return refused('empty')
  // a slate's source text (slate-source.mjs) starts each note with its address: words and the check phrase are its
  // own words only, as its source page shows them
  const plainText = base.notes ? withoutNoteAddresses(text) : text
  const words = wordsIn(plainText)
  if (words < minWords) return refused('too_short')
  return {
    ok: true,
    resource: {
      kind, title: base.title || titleFrom(text, 'Your resource'), author: base.author || '', site: base.site || '', canonicalUrl: base.canonicalUrl || '',
      date: base.date || '', license: base.license || '', text, words, sha256: sha256(text), check: checkPhraseOf(plainText), truncated,
      ...(base.sourceUrl && { sourceUrl: base.sourceUrl }), ...(base.slateId && { slateId: base.slateId }),
      ...(base.notes && { shareId: base.shareId, notes: base.notes, modules: base.modules, children: base.children }),
    },
  }
}

// ---- the reader ----------------------------------------------------------------------------------------------------

export function createResourceReader({ fetch: fetchPage = safeFetch, ca = undefined } = {}) {
  const get = (url, { allowHosts, contentTypes, maxBytes = RESOURCE_LIMITS.pageBytes, timeoutMs = RESOURCE_LIMITS.pageMs }) => fetchPage(url, {
    allowHosts, userAgent: RESOURCE_USER_AGENT, accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.1', maxBytes, timeoutMs, contentTypes, ...(ca && { ca }),
  })
  const reasonOf = (error) => {
    const status = Number(error?.status)
    if (status === 401 || status === 407) return 'login'
    if (status === 402) return 'paywalled'
    if (status === 403 || status === 429) return 'blocked'
    const message = String(error?.message || '')
    if (/not public|credentials|not a web address|Only https/i.test(message)) return 'private_address'
    if (/too large/i.test(message)) return 'too_large'
    if (/file type/i.test(message)) return 'not_text'
    if (/not one this fetch may reach/i.test(message)) return 'off_site'
    return 'unreadable'
  }

  /** A web page the person shared: that page only, on its own site, when robots.txt allows it. */
  async function readUrl(raw) {
    let url
    try { url = checkUrl(String(raw ?? '').trim()) } catch (error) { return refused(/not a web address|Only https/i.test(String(error?.message)) ? 'invalid' : 'private_address') }
    url.hash = ''
    const host = url.hostname.toLowerCase()
    if (VIDEO_HOSTS.test(host)) return refused('video')
    const bare = host.replace(/^www\./, '')
    const allowHosts = (name) => sameSite(name, bare)
    // robots.txt for this exact path: a missing one (or one that will not answer) lets Slatebox read; a Disallow does not
    const robotsLet = async (onHost, path) => {
      let robots = ''
      try { robots = decodePage((await get(`https://${onHost}/robots.txt`, { allowHosts: [onHost], contentTypes: ['text/plain', 'text/html'], maxBytes: 256 * 1024 })).bytes) } catch { robots = '' }
      return robotsAllow(robots, path)
    }
    if (!await robotsLet(host, `${url.pathname}${url.search}`)) return refused('robots')
    let page
    try {
      page = await get(url.href, { allowHosts, contentTypes: ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown'] })
    } catch (error) {
      return refused(error instanceof FetchRefused || error?.status ? reasonOf(error) : 'unreadable')
    }
    // moved to another host of the same site: that host's robots.txt is asked too
    try {
      const landed = new URL(page.url || url.href)
      if (landed.hostname.toLowerCase() !== host && !await robotsLet(landed.hostname.toLowerCase(), `${landed.pathname}${landed.search}`)) return refused('robots')
    } catch { return refused('unreadable') }
    const body = decodePage(page.bytes)
    if (page.contentType === 'text/plain' || page.contentType === 'text/markdown') {
      return finish('url', { canonicalUrl: page.url || url.href, sourceUrl: page.url || url.href, site: bare, title: '' }, page.contentType === 'text/markdown' ? markdownText(body) : body)
    }
    const text = articleText(body)
    if (loginWalled(body, text, page.url || url.href)) return refused('login')
    if (paywalled(body, text)) return refused('paywalled')
    const credit = creditOf(body, page.url || url.href)
    return finish('url', { ...credit, sourceUrl: page.url || url.href }, text)
  }

  /** Text the person pasted (a title optional: else its first line). */
  function fromText({ text = '', title = '' } = {}) {
    const raw = String(text ?? '')
    if (raw.length > RESOURCE_LIMITS.pasteChars) return refused('too_large')
    return finish('text', { title: String(title || '').replace(/\s+/g, ' ').trim().slice(0, RESOURCE_LIMITS.titleChars) }, markdownText(raw))
  }

  /** A file the person attached: text, Markdown, HTML or a captions file (.vtt, .srt), 2 MB at most. */
  function fromUpload({ name = '', base64 = '' } = {}) {
    const ext = (/\.[a-z0-9]+$/i.exec(String(name || ''))?.[0] || '').toLowerCase()
    if (!UPLOAD_EXTENSIONS.includes(ext)) return refused('file_type')
    const b64 = String(base64 || '')
    if (!/^[A-Za-z0-9+/=\s]*$/.test(b64)) return refused('unreadable')
    if (Math.floor(b64.replace(/\s+/g, '').length * 3 / 4) > RESOURCE_LIMITS.uploadBytes) return refused('too_large')
    const bytes = Buffer.from(b64, 'base64')
    if (bytes.length > RESOURCE_LIMITS.uploadBytes) return refused('too_large')
    const raw = decodePage(bytes)
    const base = { title: String(name).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, RESOURCE_LIMITS.titleChars) }
    if (ext === '.vtt' || ext === '.srt') return finish('upload', base, captionsText(raw))
    if (ext === '.html' || ext === '.htm') { const credit = creditOf(raw, 'https://upload.invalid/'); return finish('upload', { ...base, title: credit.title || base.title, author: credit.author }, articleText(raw)) }
    if (ext === '.md' || ext === '.markdown') return finish('upload', base, markdownText(raw))
    return finish('upload', base, raw)
  }

  /**
   * One of the person's slates (the caller checked they may read it): its notes in reading order; or, with source
   * (slate-source.mjs slateCourseSource), its modules, notes with their addresses, lines and linked child slates. The
   * source keeps each note's id, address and module, so a course's facts can point back at the real notes.
   */
  function fromSlate({ slateId = '', title = '', nodes = [], author = '', source = null } = {}) {
    const base = { title: String(title || '').trim().slice(0, RESOURCE_LIMITS.titleChars), author, slateId }
    if (source?.ok && source.text) {
      const notes = source.notes.map(({ id, shareId, module }) => ({ id, shareId, module }))
      return finish('slate', { ...base, shareId: source.shareId, notes, modules: source.modules.map(({ title: t, shareId, noteIds }) => ({ title: t, shareId, noteIds })), children: source.children }, source.text, { minWords: 120 })
    }
    return finish('slate', base, slateText(nodes), { minWords: 120 })
  }

  return Object.freeze({ readUrl, fromText, fromUpload, fromSlate })
}

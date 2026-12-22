// Courses from the person's own resources: a page, a file or pasted text as the resource a course is drafted from
// (resource-reader.mjs fetches the page). Everything here only reads the text it is given: no Meteor, no network and
// no slate engine, so the page worker (server/common/page-worker.mjs) runs it apart from the app's own thread.
import { createHash } from 'node:crypto'
import { elementsOf, lowerOf, matchInTag, nextMatch, nextOf, replaceTags, tagHolds, tagsOf, withoutBetween, withoutComments, withoutElements, withoutLastWord, withoutLinks } from '../../imports/api/common/mermaid/text-scan.mjs'
import { attr, decodePage, squash } from '../common/page-text.mjs'
import { normalizeByline } from './byline.mjs'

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
export const refused = (reason) => ({ ok: false, reason, message: RESOURCE_WORDS[reason] || RESOURCE_WORDS.unreadable })

// ---- text helpers (pure) -------------------------------------------------------------------------------------------

export const wordsIn = (text) => (String(text ?? '').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length
export const sha256 = (text) => createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex')
const clip = (text, max) => {
  const value = String(text ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, ' ').trim() // eslint-disable-line no-control-regex
  if (value.length <= max) return { text: value, truncated: false }
  return { text: withoutLastWord(value.slice(0, max)), truncated: true }
}

/**
 * The article's own words, in reading order: the page's <article> (the longest, if several), else its <main>, else its
 * body; headings marked "# ", paragraphs, list items, quotes and code lines. Scripts, styles, navigation, headers,
 * footers, asides and forms go. A page whose prose sits outside paragraph tags (tables, <font>, <br><br>) is read by
 * its runs of text instead. → string
 */
export function articleText(html) {
  const page = withoutElements(withoutComments(String(html ?? '')), 'script|style|noscript|svg|template|iframe|head|form')
  const longest = (tag) => elementsOf(page, tag).reduce((best, { inner }) => (best === undefined || inner.length > best.length ? inner : best), undefined)
  const zone = withoutElements(longest('article') || longest('main') || bodyOf(page) || page, 'nav|header|footer|aside')
  const parts = []
  for (const part of elementsOf(zone, 'h[1-4]|p|li|blockquote|pre|dt|dd|figcaption')) {
    const words = squash(part.inner)
    if (words.length < 2) continue
    parts.push(part.name[0] === 'h' ? `# ${words}` : words)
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

// what stands between the first <body> and the last </body>
function bodyOf(page) {
  const open = /<body\b/i.exec(page)
  const start = open ? page.indexOf('>', open.index) + 1 : 0
  const end = start ? lowerOf(page).lastIndexOf('</body>') : -1
  return end >= start && start ? page.slice(start, end) : ''
}

// a page's text as lines: blocks, table cells and <br><br> end a line, a single <br> is a space, headings keep "# "
const BLOCK_TAGS = 'p|div|td|th|tr|table|tbody|thead|li|ul|ol|dl|dt|dd|blockquote|pre|center|section|figure|figcaption|hr'
const HEADING_MARK = '\u0001'
function looseLines(zone) {
  const headed = replaceTags(String(zone ?? '').replace(/\s+/g, ' '), 'h[1-4]', `\n${HEADING_MARK}`).replace(/<\/h[1-4]\s*>/gi, '\n')
  return replaceTags(headed.replace(/(?:<br\s*\/?>\s*){2,}/gi, '\n'), BLOCK_TAGS, '\n', { closing: true }).replace(/<br\s*\/?>/gi, ' ')
    .split('\n')
    // (a line of one character is no line: what a run of empty tags leaves is not looked at again)
    .flatMap((line) => {
      if (line.length < 2) return []
      const heading = line.includes(HEADING_MARK)
      const own = heading ? line.replaceAll(HEADING_MARK, ' ') : line
      const words = /[<&]|  /.test(own) ? squash(own) : own.trim()
      return words.length < 2 ? [] : [heading ? `# ${words}` : words]
    })
}

const ldBlocks = (html) => elementsOf(String(html ?? ''), 'script', { having: /type\s*=\s*["']application\/ld\+json["']/gi }).flatMap((script) => {
  try {
    const value = JSON.parse(script.inner)
    const all = Array.isArray(value) ? value : Array.isArray(value?.['@graph']) ? value['@graph'] : [value]
    return all.filter((v) => v && typeof v === 'object')
  } catch { return [] }
})
const metaOf = (html) => {
  const out = new Map()
  for (const tag of tagsOf(String(html ?? ''), 'meta')) {
    const name = (attr(tag, 'name') || attr(tag, 'property') || '').toLowerCase()
    const content = attr(tag, 'content')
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

// a link's rel that names the author: \brel\s*=\s*["']?[^"'>]*\bauthor\b
function relAuthor(attrs) {
  const author = nextMatch(attrs, /\bauthor\b/gi)
  const stop = nextMatch(attrs, /["'>]/g)
  for (const rel of attrs.matchAll(/\brel\s*=\s*["']?/gi)) {
    const from = rel.index + rel[0].length
    const named = author(from)
    if (!named) return false
    const end = stop(from)
    if (!end || named.index < end.index) return true
  }
  return false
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
  const page = String(html ?? '')
  const meta = metaOf(page)
  const ld = ldBlocks(page)
  const article = ld.find((v) => /Article|BlogPosting|NewsArticle|TechArticle|Report/i.test(String(v['@type'] || ''))) || ld[0] || {}
  const ldAuthor = Array.isArray(article.author) ? article.author[0] : article.author
  const links = tagsOf(page, 'link')
  const linkTag = (rel) => links.find((tag) => (attr(tag, 'rel') || '').toLowerCase().split(/\s+/).includes(rel))
  const site = squash(meta.get('og:site_name') || (typeof article.publisher === 'object' ? article.publisher?.name : '') || hostOf(url)).slice(0, 120)
  const title = withoutSite(squash(meta.get('og:title') || article.headline || elementsOf(page, 'title', { limit: 1 })[0]?.inner || '').slice(0, 2000), site).slice(0, RESOURCE_LIMITS.titleChars)
  // the byline when the page names no author in its metadata: a rel="author" link, else a link to an author page
  const byline = elementsOf(page, 'a')
    .filter((link) => relAuthor(link.attrs) || /\bhref\s*=\s*["'][^"']*\/(?:authors?|people|profile)\/[^"'/]+\/?["']/i.test(link.attrs))
    .map((link) => squash(link.inner)).find((name) => wordsIn(name) >= 1 && wordsIn(name) <= 6)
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
  const rawDate = String(meta.get('article:published_time') || article.datePublished || meta.get('date') || matchInTag(page, 'time', /\sdatetime\s*=\s*["']([^"']+)["']/gi)?.[1] || '')
  const date = /^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : /^\d{4}/.test(rawDate) ? rawDate.slice(0, 4) : ''
  const licenseHref = linkTag('license') ? attr(linkTag('license'), 'href') : null
  let license = ''
  if (licenseHref) { try { license = new URL(licenseHref, url).href } catch { license = '' } }
  return { title, author, site, canonicalUrl, date, license }
}

const PAYWALL_MARKERS = [/class\s*=\s*["'][^"']*\bpaywall\b/i, /data-testid\s*=\s*["']paywall/i, /id\s*=\s*["']paywall/i]
const TIER_NAMED = /(?:name|property)\s*=\s*["']article:content_tier["']/gi
const TIER_CLOSED = /content\s*=\s*["'](?:locked|metered)["']/gi
const SUBSCRIBE = /\b(subscribe|become a (paid )?member|upgrade to paid) to (continue|keep) reading\b|\bthis (post|article|story) is for (paid )?subscribers\b|\bkeep reading with a .{0,20}subscription\b/i

/** Whether a page keeps its article behind a paywall (it is then never read, whatever text it shows). */
export function paywalled(html, text) {
  const page = String(html ?? '')
  if (ldBlocks(page).some((v) => v.isAccessibleForFree === false || String(v.isAccessibleForFree).toLowerCase() === 'false')) return true
  if (/"isAccessibleForFree"\s*:\s*"?false"?/i.test(page)) return true
  if (PAYWALL_MARKERS.some((re) => re.test(page)) || tagHolds(page, 'meta', TIER_NAMED, TIER_CLOSED)) return true
  return SUBSCRIBE.test(String(text ?? '')) && wordsIn(text) < 1200
}

/** Whether the page asked for a sign-in instead of showing an article (a login page, or a form with a password). */
export function loginWalled(html, text, finalUrl) {
  let path = ''
  try { path = new URL(finalUrl).pathname } catch { path = '' }
  if (/\/(log-?in|sign-?in|signin|auth|sso|account\/login)\b/i.test(path)) return true
  return tagHolds(String(html ?? ''), 'input', /type\s*=\s*["']?password/gi) && wordsIn(text) < RESOURCE_LIMITS.minWords
}

/** A captions file (.vtt or .srt) as its spoken words: the header, cue numbers, timings and tags go. */
export function captionsText(raw) {
  const lines = String(raw ?? '').replace(/\r/g, '').split('\n')
  const out = []
  for (const line of lines) {
    const t = line.trim()
    if (!t || /^WEBVTT\b/.test(t) || /^\d+$/.test(t) || /-->/.test(t) || /^(NOTE|STYLE|REGION)\b/.test(t)) continue
    const words = withoutBetween(withoutBetween(t, '<', '>', '', 1), '{', '}').trim()
    if (words && out[out.length - 1] !== words) out.push(words)
  }
  return out.join(' ').replace(/\s+/g, ' ').trim()
}

/** Markdown as plain reading text: headings kept as "# ", links as their words, images, code fences and emphasis marks dropped. */
export function markdownText(raw) {
  const plain = String(raw ?? '').replace(/\r/g, '')
    .replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/^```.*$/gm, '').trim())
  return withoutLinks(withoutLinks(plain, '![', 0, () => ''), '[', 1, (words) => words)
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

/** What was read as one stored resource, or why it is none. plainOf: a slate's words without its notes' addresses. */
export function finish(kind, base, raw, { minWords = RESOURCE_LIMITS.minWords, maxChars = RESOURCE_LIMITS.textChars, plainOf = null } = {}) {
  const { text, truncated } = clip(raw, maxChars)
  if (!text) return refused('empty')
  // a slate's source text (slate-source.mjs) starts each note with its address: words and the check phrase are its
  // own words only, as its source page shows them
  const plainText = plainOf ? plainOf(text) : text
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

/** A page fetched from `url` as a resource, unless it asks for a sign-in or a payment. */
export function pageResource({ bytes, contentType, url, site }) {
  const body = decodePage(bytes)
  if (contentType === 'text/plain' || contentType === 'text/markdown') {
    return finish('url', { canonicalUrl: url, sourceUrl: url, site, title: '' }, contentType === 'text/markdown' ? markdownText(body) : body)
  }
  const text = articleText(body)
  if (loginWalled(body, text, url)) return refused('login')
  if (paywalled(body, text)) return refused('paywalled')
  return finish('url', { ...creditOf(body, url), sourceUrl: url }, text)
}

/** An attached file's bytes as a resource. ext: one of UPLOAD_EXTENSIONS. */
export function fileResource({ bytes, ext, title }) {
  const raw = decodePage(bytes)
  if (ext === '.vtt' || ext === '.srt') return finish('upload', { title }, captionsText(raw))
  if (ext === '.html' || ext === '.htm') {
    const credit = creditOf(raw, 'https://upload.invalid/')
    return finish('upload', { title: credit.title || title, author: credit.author }, articleText(raw))
  }
  return finish('upload', { title }, ext === '.md' || ext === '.markdown' ? markdownText(raw) : raw)
}

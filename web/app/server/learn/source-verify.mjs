// The one source checker for courses. Every fact, artifact, quote and video a course cites is fetched again and confirmed
// by its own page before it may reach a course: the library's courses through scripts/learn-course-sources.mjs, and the
// public course builder's research candidates (server/learn/public-builder.mjs) through verifySources.
//
//   page      fetched over safeFetch (https, public addresses only, 2 MB, 15 s), up to 3 tries when it answers a bot
//             check (anything but a 200 with real text), its words normalized (tags, scripts, entities, curly quotes)
//   fact      { source, check }: the page holds `check`
//   artifact  { url, check, ... }: the page answers 200 and holds `check`
//   quote     { text, source, check? }: 25 words or fewer, and the source page holds the text verbatim (and `check`)
//   video     { url, title, publisher }: YouTube or Vimeo; the provider's oEmbed answers with the same title and
//             publisher, the watch page answers 200, and the publisher is an organization a confirmed artifact of the
//             same course names, or one on the allowlist (COURSE_VIDEO_PUBLISHERS, settings.learn.courseVideoPublishers)
//
// Confirmed items are stamped { status: 'verified', verifiedAt }, and a confirmed artifact keeps its page's words around
// the check phrase (excerpt, excerptAround) for the builder to draft from; anything not confirmed is dropped with its reason, so
// nothing unconfirmed reaches a draft. The builder's candidates come from a model that read pages anyone can write, so
// verifySources holds them to more than the hand-written library (BUILDER_RULES): a check phrase or quote long enough
// to say something (a one-word check matches any page), an artifact's org named on its own page before that org may
// vouch for a video's publisher, no redirect to another site (a link shortener could be pointed at spam later), and a
// cap on how many candidates one call checks (each one is up to three fetches). No Meteor: the fetch is injected (tests pass a fake, the server and the CLI use
// safeFetch).
import { matchInTag, nextMatch, nextOf, tagsOf, withoutBetween, withoutElements } from '../../imports/api/common/mermaid/text-scan.mjs'
import { parseMediaUrl } from 'slateboxjs/operations'
import { FetchRefused, safeFetch } from '../common/safe-fetch.mjs'

export const SOURCE_LIMITS = Object.freeze({ pageBytes: 2 * 1024 * 1024, pageMs: 15_000, tries: 3, retryMs: 1500, minText: 600, quoteWords: 25, candidates: 60 })
// For the builder's candidates only (verifySources). checkWords/checkChars: a check phrase has at least 3 words and 12
// characters; quoteMinWords: a quote at least 3 words. redirectHosts: the only hosts whose links may land on another site
// (a DOI resolves to its publisher's page).
export const BUILDER_RULES = Object.freeze({ checkWords: 3, checkChars: 12, quoteMinWords: 3, redirectHosts: Object.freeze(['doi.org', 'dx.doi.org']) })
// A page that answered one of these is gone or refused for good: it is not fetched again.
const FINAL_STATUSES = new Set([400, 401, 404, 405, 410, 451])
// The browser's own words: a few publishers answer anything else with a bot check. The same as the CLI always sent.
export const SOURCE_USER_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36'
const PAGE_TYPES = ['text/html', 'application/xhtml+xml', 'text/plain', 'text/markdown', 'application/xml', 'text/xml']
const OEMBED = Object.freeze({
  youtube: { host: 'www.youtube.com', at: (url) => `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}` },
  vimeo: { host: 'vimeo.com', at: (url) => `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(url)}` },
})

// Official channels that publish talks and lectures about many subjects, so a course may embed them even when no
// artifact names them. Add more in settings.learn.courseVideoPublishers (a list of channel names, exactly as oEmbed
// gives them).
export const COURSE_VIDEO_PUBLISHERS = Object.freeze(['TED', 'TED-Ed', 'TEDx Talks', 'Nobel Prize', 'Royal Institution', 'Smithsonian', 'NASA', 'Khan Academy', 'MIT OpenCourseWare', 'Stanford', 'Harvard University', 'Computer History Museum'])

/** The allowlist: the defaults and the settings' own (settings.learn.courseVideoPublishers), each once. */
export function videoPublishersFrom(settings) {
  const extra = settings?.learn?.courseVideoPublishers
  return [...new Set([...COURSE_VIDEO_PUBLISHERS, ...(Array.isArray(extra) ? extra.filter((name) => typeof name === 'string' && name.trim()).map((name) => name.trim()) : [])])]
}

// The text without its footnote marks: <sup ... class="reference ...>, to the </sup> after it.
function withoutNoteMarks(text) {
  const open = /<sup/gi
  const gt = nextOf(text, '>')
  const mark = nextMatch(text, /class="reference/gi)
  const close = nextMatch(text, /<\/sup>/gi)
  let out = ''
  let kept = 0
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const held = mark(open.lastIndex)
    const end = held && close(held.index + held[0].length)
    if (!end) break
    const tag = gt(open.lastIndex)
    if (tag >= 0 && held.index >= tag) continue
    out += text.slice(kept, m.index)
    kept = open.lastIndex = end.index + end[0].length
  }
  return kept ? out + text.slice(kept) : text
}
/** A page's words as a reader sees them: no tags, scripts, styles or footnote marks; entities and curly quotes made plain. */
export const pageWords = (html) => withoutBetween(withoutNoteMarks(withoutElements(withoutElements(String(html ?? ''), 'script', ' ', { prefix: true }), 'style', ' ', { prefix: true })), '<', '>', ' ', 1)
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&#8217;|&rsquo;|’/g, "'").replace(/&quot;|&#8220;|&#8221;|“|”/g, '"')
  .replace(/&#8211;|&ndash;|–/g, '-').replace(/\s+/g, ' ')
/** A phrase written by hand, made plain the same way (curly quotes, runs of spaces). */
export const plainPhrase = (text) => String(text ?? '').replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim()
const wordsIn = (text) => (String(text ?? '').match(/\S+/g) || []).length

/**
 * Where a page holds a phrase: its own words exactly, or (loose) the same words in the same order with only case,
 * punctuation and spacing different ("Earth's surface" and "earth’s surface", "move about 3 cm" and "move about 3
 * cm,"). Never a different or missing word: a paraphrase the page does not hold word for word is not found. Quotes
 * are held to the exact words (loose false). text: pageWords output. → { at, length } in text | null
 */
export function findPhrase(text, phrase, { loose = true } = {}) {
  const page = String(text ?? '')
  const wanted = plainPhrase(phrase)
  if (!wanted) return null
  const exact = page.indexOf(wanted)
  if (exact >= 0) return { at: exact, length: wanted.length }
  if (!loose) return null
  // both sides as lower-case words joined by one space; map each kept character back to the page
  const fold = (value) => {
    const chars = []
    const at = []
    let gap = false
    for (let i = 0; i < value.length; i += 1) {
      const c = value[i].toLowerCase()
      if (/[\p{L}\p{N}]/u.test(c)) {
        if (gap && chars.length) { chars.push(' '); at.push(i) }
        chars.push(c)
        at.push(i)
        gap = false
      } else gap = true
    }
    return { text: chars.join(''), at }
  }
  const want = fold(wanted).text
  if (!want) return null
  const folded = fold(page)
  let from = 0
  while (from <= folded.text.length) {
    const hit = folded.text.indexOf(want, from)
    if (hit < 0) return null
    const end = hit + want.length
    // whole words only: "plate" never matches inside "plates"
    const before = hit === 0 || folded.text[hit - 1] === ' '
    const after = end === folded.text.length || folded.text[end] === ' '
    if (before && after) return { at: folded.at[hit], length: folded.at[end - 1] + 1 - folded.at[hit] }
    from = hit + 1
  }
  return null
}

/**
 * The date a page gives itself, from its own markup: published or modified dates in meta tags (article:published_time,
 * datePublished, DC.date...), JSON-LD, or a <time datetime>. A research answer often leaves a page's date out when the
 * page shows none in its text; this is the page's own word for it, never a guess. html: the page as fetched.
 * → 'YYYY-MM-DD' | 'YYYY-MM' | null (the first one found, published before modified)
 */
export function pageDate(html) {
  const raw = String(html ?? '').slice(0, 400_000)
  const iso = (value) => {
    const m = String(value ?? '').match(/\b((?:19|20)\d{2})-(\d{2})(?:-(\d{2}))?/)
    if (!m) return null
    const month = Number(m[2])
    const day = m[3] ? Number(m[3]) : null
    if (month < 1 || month > 12 || (day !== null && (day < 1 || day > 31))) return null
    return day ? `${m[1]}-${m[2]}-${m[3]}` : `${m[1]}-${m[2]}`
  }
  const metas = tagsOf(raw, 'meta', { prefix: true })
  const metaContent = (names) => {
    for (const name of names) {
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const named = new RegExp(`^<meta[^>]+(?:property|name|itemprop)\\s*=\\s*["']${esc}["']`, 'i')
      const tag = metas.find((one) => named.test(one))
      const content = tag && /content\s*=\s*["']([^"']+)["']/i.exec(tag)
      const found = content && iso(content[1])
      if (found) return found
    }
    return null
  }
  const published = ['article:published_time', 'datePublished', 'date', 'dc.date', 'dcterms.date', 'dc.date.issued', 'dcterms.created', 'citation_publication_date', 'citation_date', 'pubdate', 'publish-date', 'og:published_time']
  const modified = ['article:modified_time', 'dateModified', 'dcterms.modified', 'og:updated_time', 'last-modified']
  const jsonLd = (key) => iso(new RegExp(`"${key}"\\s*:\\s*"([^"]+)"`).exec(raw)?.[1])
  const timeTag = iso(matchInTag(raw, 'time', /datetime\s*=\s*["']([^"']+)["']/gi)?.[1])
  return metaContent(published) || jsonLd('datePublished') || metaContent(modified) || jsonLd('dateModified') || timeTag || null
}

/** How much of a confirmed page the builder keeps around its check phrase (before and after it, in characters). */
export const EXCERPT_LIMITS = Object.freeze({ before: 1200, after: 2800 })
/**
 * The page's own words around a phrase it holds, cut at sentence ends where it can: what the course builder drafts
 * from beside the check phrase, so a course can teach the facts the page states next to it, not the phrase alone.
 * Page text is outside data like the rest of a source. text: pageWords output. → string ('' when the phrase is absent)
 */
export function excerptAround(text, phrase, { before = EXCERPT_LIMITS.before, after = EXCERPT_LIMITS.after } = {}) {
  const page = String(text ?? '')
  const found = findPhrase(page, phrase)
  if (!found) return ''
  const { at } = found
  const wanted = { length: found.length }
  let start = Math.max(0, at - before)
  let end = Math.min(page.length, at + wanted.length + after)
  // begin after the first sentence end in the lead, stop at the last sentence end in the tail
  if (start > 0) {
    const cut = page.slice(start, at).search(/[.!?]\s+[A-Z0-9"(]/)
    if (cut >= 0) start += cut + 2
  }
  if (end < page.length) {
    const stops = [...page.slice(at + wanted.length, end).matchAll(/[.!?](?=\s)/g)]
    if (stops.length) end = at + wanted.length + stops[stops.length - 1].index + 1
  }
  return page.slice(start, end).replace(/\s+/g, ' ').trim()
}

const STOP = new Set(['the', 'inc', 'ltd', 'llc', 'official', 'channel'])
const SUFFIX = new Set(['research', 'ai', 'labs', 'lab', 'news', 'team', 'blog', 'tv', 'videos', 'live'])
const tokens = (name) => plainPhrase(name).toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((word) => word && !STOP.has(word))
/** The organizations an artifact's `org` names ("EMBL-EBI and Google DeepMind" names two). */
export const orgNames = (org) => String(org ?? '').split(/(?:(?<!\s)\s+)?(?:,|;|&|\band\b|\bwith\b)\s*/i).map((name) => name.trim()).filter(Boolean)
/**
 * The same organization: the same words, or one is the other plus words like Research, AI or Labs ("IBM" and "IBM
 * Research"). Never a looser contains: "IBM Research Fans" is not IBM.
 */
export function sameOrganization(a, b) {
  const x = tokens(a)
  const y = tokens(b)
  if (!x.length || !y.length) return false
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  return short.every((word, i) => long[i] === word) && long.slice(short.length).every((word) => SUFFIX.has(word))
}

/**
 * The fetch the checker uses unless one is injected: safeFetch, answering { status, text, contentType } or
 * { status, error } (never throwing). A body over the byte cap still says the status it answered.
 */
export function safeFetchUrl({ userAgent = SOURCE_USER_AGENT, lookup, ca } = {}) {
  return async (url, { accept, allowHosts, contentTypes, maxBytes = SOURCE_LIMITS.pageBytes, timeoutMs = SOURCE_LIMITS.pageMs } = {}) => {
    try {
      const got = await safeFetch(url, { accept, allowHosts, contentTypes, maxBytes, timeoutMs, userAgent, ...(lookup && { lookup }), ...(ca && { ca }) })
      return { status: got.status || 200, text: got.bytes.toString('utf8'), contentType: got.contentType, ...(got.url && { url: got.url }) }
    } catch (error) {
      return { status: error instanceof FetchRefused && error.status ? error.status : 0, text: '', error: error.message }
    }
  }
}

/**
 * A checker. fetchUrl(url, { accept, allowHosts, contentTypes, maxBytes, timeoutMs }) answers { status, text, url?, error? }
 * (url: the address that answered, after redirects);
 * pages are cached for the checker's life, so a page many facts cite is fetched once.
 */
export function createSourceVerifier({ fetchUrl = safeFetchUrl(), sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), now = () => new Date(), videoPublishers = COURSE_VIDEO_PUBLISHERS } = {}) {
  const pages = new Map()
  const fetchPage = async (url) => {
    let got = { status: 0, text: '' }
    for (let i = 0; i < SOURCE_LIMITS.tries; i += 1) {
      const raw = await fetchUrl(url, { accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.5', contentTypes: PAGE_TYPES })
      got = { status: raw?.status || 0, text: pageWords(raw?.text), url: typeof raw?.url === 'string' ? raw.url : url, ...(raw?.error && { error: raw.error }) }
      // the date the page's own markup gives it (pageDate): used only for an artifact the research gave no date
      const dated = got.status === 200 ? pageDate(raw?.text) : null
      if (dated) got.date = dated
      // a page behind a bot check now and then answers with a challenge: it is fetched again
      if (got.status === 200 && got.text.length > SOURCE_LIMITS.minText) return got
      if (FINAL_STATUSES.has(got.status)) return got
      if (i < SOURCE_LIMITS.tries - 1) await sleep(SOURCE_LIMITS.retryMs)
    }
    return got
  }
  const page = (url) => {
    if (!pages.has(url)) pages.set(url, fetchPage(url))
    return pages.get(url)
  }
  // a check phrase may differ from the page in case, punctuation and spacing only (findPhrase); a quote is word for word
  const holds = (got, phrase) => Boolean(findPhrase(got.text, phrase))
  const holdsExactly = (got, phrase) => Boolean(findPhrase(got.text, phrase, { loose: false }))

  /** A fact: its source page holds its check phrase. */
  async function checkFact(fact) {
    const got = await page(fact.source)
    const confirmed = holds(got, fact.check)
    return { status: got.status, confirmed, ...(!confirmed && { reason: got.status === 200 ? 'check_missing' : 'page_unavailable' }) }
  }

  /** An artifact: its page answers 200 and holds its check phrase. */
  async function checkArtifact(artifact) {
    const got = await page(artifact.url)
    const confirmed = got.status === 200 && holds(got, artifact.check)
    return { status: got.status, confirmed, ...(!confirmed && { reason: got.status === 200 ? 'check_missing' : 'page_unavailable' }) }
  }

  /** A quote: 25 words or fewer, found verbatim on its source page (and its check phrase too, when it has one). */
  async function checkQuote(quote) {
    if (wordsIn(quote.text) > SOURCE_LIMITS.quoteWords) return { status: 0, confirmed: false, reason: 'quote_long' }
    const got = await page(quote.source)
    const confirmed = holdsExactly(got, quote.text) && (quote.check === undefined || holds(got, quote.check))
    return { status: got.status, confirmed, ...(!confirmed && { reason: got.status === 200 ? 'quote_missing' : 'page_unavailable' }) }
  }

  /**
   * A video: the provider's oEmbed answers with the same title and publisher, its watch page answers 200, and the
   * publisher is one of `citedOrgs` (organizations confirmed artifacts of the same course name) or on the allowlist.
   */
  async function checkVideo(media, { citedOrgs = [] } = {}) {
    const parsed = parseMediaUrl(media?.url)
    const provider = OEMBED[parsed?.provider]
    if (!provider) return { status: 0, title: null, publisher: null, confirmed: false, reason: 'video_provider' }
    const answer = await fetchUrl(provider.at(media.url), { accept: 'application/json', allowHosts: [provider.host], maxBytes: 64 * 1024 })
    let said = null
    try { said = answer?.status === 200 ? JSON.parse(answer.text) : null } catch { said = null }
    const watch = (await fetchUrl(media.url, { accept: 'text/html' }))?.status || 0
    const title = typeof said?.title === 'string' ? said.title : null
    const publisher = typeof said?.author_name === 'string' ? said.author_name : null
    const same = Boolean(title && publisher) && plainPhrase(title) === plainPhrase(media.title) && publisher === media.publisher
    const known = Boolean(publisher) && [...citedOrgs.flatMap(orgNames), ...videoPublishers].some((name) => sameOrganization(name, publisher))
    const reason = !said ? 'oembed_missing' : !same ? 'oembed_mismatch' : watch !== 200 ? 'watch_unavailable' : !known ? 'publisher_unknown' : null
    return { status: watch, title, publisher, confirmed: !reason, ...(reason && { reason }) }
  }

  const stamp = (item) => ({ ...item, status: 'verified', verifiedAt: now().toISOString() })
  const hostOf = (address) => { try { return new URL(address).hostname.toLowerCase().replace(/^www\./, '') } catch { return '' } }
  /** The page stayed on the site it was cited on (or was cited through a DOI). */
  const staysOnSite = async (address) => {
    const from = hostOf(address)
    if (BUILDER_RULES.redirectHosts.includes(from)) return true
    const got = await page(address)
    return hostOf(got.url || address) === from
  }
  const saysEnough = (phrase) => wordsIn(phrase) >= BUILDER_RULES.checkWords && plainPhrase(phrase).length >= BUILDER_RULES.checkChars

  /**
   * The builder's research, checked: candidates are { kind: 'artifact', artifact, quote? } or { kind: 'video', media }
   * (a quote's source defaults to its artifact's address). Artifacts first, so a video's publisher can match an
   * organization they name. Answers { artifacts, quotes, videos } (confirmed and stamped) and dropped [{ candidate, reason }].
   */
  async function verifySources(candidates = []) {
    const artifacts = []
    const quotes = []
    const videos = []
    const dropped = []
    const all = Array.isArray(candidates) ? candidates : []
    // each candidate costs up to three fetches: one call checks SOURCE_LIMITS.candidates at most, the rest are dropped
    const list = all.slice(0, SOURCE_LIMITS.candidates)
    for (const candidate of all.slice(SOURCE_LIMITS.candidates)) dropped.push({ candidate, reason: 'too_many' })
    const citedOrgs = []
    for (const candidate of list.filter((c) => c?.kind === 'artifact')) {
      const artifact = candidate.artifact
      if (!artifact?.url || !artifact?.check) { dropped.push({ candidate, reason: 'artifact_incomplete' }); continue }
      const seen = await checkArtifact(artifact)
      if (!seen.confirmed) { dropped.push({ candidate, reason: seen.reason }); continue }
      if (!saysEnough(artifact.check)) { dropped.push({ candidate, reason: 'check_short' }); continue }
      if (!(await staysOnSite(artifact.url))) { dropped.push({ candidate, reason: 'redirected_off_site' }); continue }
      const got = await page(artifact.url)
      // the page's words around its check phrase: what the draft may teach from this source (excerptAround)
      const excerpt = excerptAround(got.text, artifact.check)
      // no date from the research: the page's own (pageDate), marked as read from the page
      const undated = !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(artifact.date || ''))
      const dated = undated && got.date ? { date: got.date, dateFrom: 'page' } : {}
      artifacts.push(stamp({ ...artifact, ...dated, ...(excerpt && { excerpt }) }))
      // an org vouches for a video's publisher only when the artifact's own page names it
      citedOrgs.push(...orgNames(artifact.org).filter((name) => holds(got, name)))
      if (candidate.quote) {
        const quote = { ...candidate.quote, source: candidate.quote.source || artifact.url }
        const heard = wordsIn(quote.text) < BUILDER_RULES.quoteMinWords ? { confirmed: false, reason: 'quote_short' } : await checkQuote(quote)
        const onSite = heard.confirmed && (await staysOnSite(quote.source))
        if (heard.confirmed && onSite) quotes.push(stamp({ ...quote, artifactUrl: artifact.url }))
        else dropped.push({ candidate: { kind: 'quote', quote }, reason: heard.confirmed ? 'redirected_off_site' : heard.reason })
      }
    }
    for (const candidate of list.filter((c) => c?.kind === 'video')) {
      const media = candidate.media
      if (!media?.url || !media?.title || !media?.publisher) { dropped.push({ candidate, reason: 'video_incomplete' }); continue }
      const seen = await checkVideo(media, { citedOrgs })
      if (seen.confirmed) videos.push(stamp(media))
      else dropped.push({ candidate, reason: seen.reason })
    }
    for (const candidate of list.filter((c) => c?.kind !== 'artifact' && c?.kind !== 'video')) dropped.push({ candidate, reason: 'unknown_kind' })
    return { artifacts, quotes, videos, dropped }
  }

  /**
   * A code card (a course script exhibit's code): its file, fetched as published, answers 200 and holds every line on
   * the card character for character, from the card's first line number on. Read raw (never page words: indentation and
   * symbols are the point). → { status, confirmed, line? (the first line that differs) }
   */
  async function checkCode(code) {
    const raw = await fetchUrl(code?.url, { accept: 'text/plain,*/*;q=0.5', contentTypes: PAGE_TYPES })
    const status = raw?.status || 0
    if (status !== 200 || typeof raw?.text !== 'string' || !Array.isArray(code?.lines)) return { status, confirmed: false, reason: 'page_unavailable' }
    const lines = raw.text.split('\n').map((line) => line.replace(/\r$/, ''))
    const off = code.lines.findIndex((line, i) => lines[code.from - 1 + i] !== line)
    return { status, confirmed: off < 0, ...(off >= 0 && { reason: 'code_differs', line: code.from + off }) }
  }

  return { page, checkFact, checkArtifact, checkQuote, checkVideo, checkCode, verifySources }
}

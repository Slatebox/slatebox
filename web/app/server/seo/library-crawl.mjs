// The public library, readable without JavaScript (crawlable library, 2026-12-11): search engines and agents that read
// a page's HTML and never run its script saw an empty <div id="react-target"> on every /library/<slug>. Now:
//
//   /library/<slug>      a <main id="sb-ssr"> in the served HTML: the item's title, description, outline (a course's
//                        stops, a deck's step titles, a slate's notes, a component's lanes and cards), author, kind,
//                        updated date and its actions (itemActions: a deck's Play, a course's quick run, Open a
//                        copy, as the app draws them). It is what a person reads while the app loads (over the
//                        boot splash) and is hidden by CSS once the app has drawn the page itself (html.sb-drawn,
//                        imports/api/client/page-drawn.mjs), so a person never sees it twice. With
//                        scripts off, the splash steps aside and it reads as a page.
//   /library             the same, listing the items (links), so a crawler finds each one.
//   /courses             the public courses (links), read while the course catalog loads (not indexed: noindex).
//   /sitemap.xml         /library, this server's other listed pages and every crawlable item, with its updated date.
//   /robots.txt          lets crawlers in (not /api, /mcp, /oauth) and names the sitemap.
//   /library/index.json  the crawlable items as JSON, for an agent.
//   /llms.txt            gains a Library section (mcp/agent-discovery.mjs llmsText's `library`).
//
// Crawlable = what search engines may index already (item-meta.mjs's rule): published, a listed kind, and indexed
// (library-model.mjs isIndexedItem; a course: public-catalog.mjs isIndexable). Never a draft, a team or private item,
// a link-only one, one in review, or one hidden while reports are checked.
//
// MIT, runs without Meteor (scripts/crawlable-library.test.mjs); server/seo/meteor.js wires the collections.
import { LISTED_KINDS, clippedText, isIndexedItem, servedVersion } from '../../imports/api/common/library-model.mjs'
import { OWN_DESIGN_URL, isOwnDesign } from '../../imports/api/common/own-design.mjs'
import { courseAuthor, isIndexable, isOpenCourse } from '../../imports/api/common/learn/public-catalog.mjs'
import { PAGE_LINE as COURSES_LINE, PAGE_TITLE as COURSES_TITLE } from '../../imports/ui/components/learn/catalog/catalogCopy.mjs'
import { READER_FIELDS } from '../library/content-for-reader.mjs'
import { QUICK_WORDS, offersQuick, quickRunPath } from '../../imports/api/common/learn/course-quick.mjs'
import { relatedFor } from '../../imports/api/common/learn/library-courses/related.mjs'
import { presentationNext } from '../../imports/api/common/library-decks/listing.mjs'
import { changedByHand } from '../../imports/api/common/kept-steps.mjs'
import { actionLabel, libraryLead, playPath } from '../../imports/ui/components/library/gallery/galleryCopy.mjs'
import { NEXT_WORDS, moreLikeThis, nextStepsFor } from '../../imports/ui/components/library/nextSteps.mjs'

export const CRAWL_PATHS = Object.freeze({ robots: '/robots.txt', sitemap: '/sitemap.xml', index: '/library/index.json' })
export const OUTLINE_LIMITS = Object.freeze({ entries: 80, text: 200, groups: 24, llms: 100, page: 300 })

const clean = (origin) => String(origin || '').trim().replace(/\/+$/, '')
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const clip = clippedText
const iso = (value) => {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

const KIND_WORDS = Object.freeze({ component: 'Smart component', slate: 'Slate', presentation: 'Presentation', course: 'Free course', infographic: 'Infographic' })
const isInfographic = (item) => item?.format === 'infographic' || item?.kind === 'infographic'
/** The kind as a person reads it: Smart component, Slate, Presentation, Free course or Infographic. */
export const kindWords = (item) => (isInfographic(item) ? KIND_WORDS.infographic : KIND_WORDS[item?.kind] || 'Library item')
/** Who made it: Slatebox for its own, the course's credit line for a course, else the author's name. */
export const authorOf = (item) => (item?.kind === 'course' ? courseAuthor(item) : item?.origin === 'builtin' ? 'Slatebox' : item?.authorName || 'A Slatebox user')

/** Whether an item's page is served with its <main> at all: anyone with the link may open it (link only too). */
export function isReadable(item) {
  if (!item || item.status !== 'published' || !item.title) return false
  if (item.kind === 'course') return isOpenCourse(item)
  return LISTED_KINDS.includes(item.kind)
}

/** Whether search engines and agents are pointed at it (sitemap, index.json, llms.txt, IndexNow). */
export function isCrawlable(item) {
  if (!isReadable(item)) return false
  if (item.kind === 'course') return isIndexable(item)
  if (item.listing && ['link_only', 'in_review'].includes(item.listing.catalog)) return false
  return isIndexedItem(item)
}

/** The MongoDB selector for the items that may be crawlable (isCrawlable decides each). */
export const crawlCandidates = () => ({ status: 'published', kind: { $in: [...LISTED_KINDS] } })
/** The fields isCrawlable and the entries read. */
export const CRAWL_FIELDS = Object.freeze({
  _id: 1, slug: 1, kind: 1, format: 1, origin: 1, status: 1, title: 1, summary: 1, description: 1, authorName: 1, category: 1,
  publishedAt: 1, updatedAt: 1, publishedVersion: 1, pinnedVersion: 1, listing: 1, course: 1, 'preview.plays': 1,
})

/**
 * The page's actions, first one first, the same as the app draws them (crawler and pre-hydrate actions match the app,
 * 2026-12-13: agents, link unfurls and anyone who tapped during "Opening Slatebox…" got the heavier path):
 *   presentation  Play (/library/<slug>/play: it plays right there, no copy, no sign-in), then Open a copy
 *   course        with a quick run (`quick`: course-quick.mjs offersQuick) and settings.public.learn.quickFirst on
 *                 (`quickFirst`), "Quick run, about 10 minutes" then Full course; with a quick run and it off, Full
 *                 course then the quick run (coursePageModel.mjs courseActions); without one, Start course
 *   component     Add to a slate, then Play where its board plays (library-model.mjs playsAsBoard); a slate or infographic, Open a copy (galleryCopy.mjs's ?copy=1)
 * → [{ label, href }]
 */
export function itemActions(item, appOrigin, { quick = false, quickFirst = false } = {}) {
  const app = clean(appOrigin)
  const copy = { label: actionLabel(item.kind), href: `${app}/library/${item.slug}?copy=1` }
  if (item.kind === 'presentation') return [{ label: 'Play', href: `${app}${playPath(item)}` }, copy]
  if (item.kind === 'component' && item.preview?.plays === true) return [copy, { label: 'Play', href: `${app}${playPath(item)}` }]
  if (item.kind !== 'course') return [copy]
  const full = `${app}${playPath(item)}`
  if (!quick) return [{ label: actionLabel('course'), href: full }]
  const run = { label: QUICK_WORDS.offer, href: `${app}${quickRunPath(item.slug)}` }
  const course = { label: QUICK_WORDS.full, href: full }
  return quickFirst === true ? [run, course] : [course, run]
}
/** Where the page's first action goes (itemActions). */
export const openUrl = (item, appOrigin, options) => itemActions(item, appOrigin, options)[0].href

/**
 * The page search engines should list for an item: its page here, except where the marketing site has its own copy
 * (Slatebox's own items and courses on Cloud; never a person's item). `siteOrigin` is null on a self-hosted server.
 * A course's copy is the site's /courses/<slug>/. Anything else has a copy only when the site has built its gallery
 * page: `siteSlugs` is the Set of slugs in the site's published manifest (site-gallery.mjs). A slug missing from it,
 * or no manifest at all (null: it could not be read), is canonical here, so a canonical never names a page that
 * answers 404 (agent reach 2026-12-13: 12 templates published after the site's last build pointed at 404s).
 * item-meta.mjs names the same page in each item page's <link rel="canonical">.
 */
export function canonicalUrl(item, { appOrigin, siteOrigin = null, siteSlugs = null }) {
  const page = `${clean(appOrigin)}/library/${item.slug}`
  const site = siteOrigin && item.origin !== 'user' ? clean(siteOrigin) : null
  if (!site) return page
  if (item.kind === 'course') return `${site}/courses/${item.slug}/`
  return siteSlugs instanceof Set && siteSlugs.has(item.slug) ? `${site}/gallery/${item.slug}/` : page
}
/** Whether an entry's canonical page is this server's own (what this server's sitemap and IndexNow may list). */
export const canonicalHere = (entry) => !entry?.canonical || entry.canonical === entry.url

/** One crawlable item as the sitemap, index.json and llms.txt list it. */
export function crawlEntry(item, { appOrigin, siteOrigin = null, siteSlugs = null }) {
  const app = clean(appOrigin)
  return {
    slug: item.slug,
    kind: item.kind,
    ...(isInfographic(item) && { format: 'infographic' }),
    type: kindWords(item),
    ...(item.category && { category: item.category }),
    title: clip(item.title, 200),
    summary: clip(item.summary || item.description || '', 400),
    author: authorOf(item),
    url: `${app}/library/${item.slug}`,
    canonical: canonicalUrl(item, { appOrigin: app, siteOrigin, siteSlugs }),
    open: openUrl(item, app),
    updatedAt: iso(item.updatedAt) || iso(item.publishedAt),
    // what IndexNow compares: a new version, new words or a new place in the index is news to a search engine
    stamp: [servedVersion(item) ?? '', iso(item.updatedAt) || iso(item.publishedAt) || ''].join('@'),
  }
}

/** The crawlable items among `items`, as entries, newest first. */
export function crawlEntries(items, { appOrigin, siteOrigin = null, siteSlugs = null }) {
  return (items || []).filter(isCrawlable).map((item) => crawlEntry(item, { appOrigin, siteOrigin, siteSlugs }))
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')) || a.slug.localeCompare(b.slug))
}

/**
 * The items an item's page leads to (search indexing 2026-12-21: a page linked to /library and nothing else): the same
 * ones the app's page offers under "Keep going". A course's and an infographic's own list, a deck's list then other
 * decks (its category's first), and for a component or a slate others of its kind and category. Only among
 * `entries` (crawlEntries), so a draft, a team's, an unlisted or a not indexed item is never named. → entries
 */
export const RELATED_MAX = 4
export function relatedEntries(item, entries) {
  const list = entries || []
  const named = item.kind === 'course' ? relatedFor(item.slug) : item.kind === 'presentation' ? presentationNext(item.slug) : nextStepsFor(item).map((step) => ({ slug: step.to ? step.key : null }))
  const out = named.map(({ slug }) => slug && list.find((entry) => entry.slug === slug)).filter(Boolean)
  if (item.kind === 'presentation') {
    const decks = list.filter((entry) => entry.kind === 'presentation')
    out.push(...decks.filter((entry) => item.category && entry.category === item.category), ...decks)
  }
  out.push(...moreLikeThis(item, list))
  return [...new Set(out)].filter((entry) => entry.slug !== item.slug).slice(0, item.kind === 'presentation' ? 3 : RELATED_MAX)
}

// ---- the outline ---------------------------------------------------------------------------------------------------

const nodeText = (node) => clip(node?.options?.text ?? '', OUTLINE_LIMITS.text)
const firstSentence = (text) => {
  const s = clip(text, 400)
  const cut = s.search(/[.!?](\s|$)/)
  return cut > 0 ? s.slice(0, cut + 1) : s
}

function deckSteps(deck) {
  if (changedByHand(deck) && deck.viewpoints?.length) return deck.viewpoints
  if (Array.isArray(deck?.direction?.steps) && deck.direction.steps.length) return deck.direction.steps
  if (Array.isArray(deck?.deck?.steps) && deck.deck.steps.length) return deck.deck.steps
  if (Array.isArray(deck?.viewpoints) && deck.viewpoints.length) return deck.viewpoints
  return []
}

function stepTitle(step, nodesById, { narrative = true } = {}) {
  for (const field of ['headline', 'title', 'kicker', 'caption']) {
    const text = typeof step?.[field] === 'string' ? clip(step[field], OUTLINE_LIMITS.text) : ''
    if (text) return text
  }
  const told = narrative ? firstSentence(step?.narrative ?? '') : ''
  if (told) return clip(told, OUTLINE_LIMITS.text)
  for (const id of Array.isArray(step?.nodeIds) ? step.nodeIds.slice(0, OUTLINE_LIMITS.entries) : []) {
    const text = nodeText(nodesById.get(String(id)))
    if (text) return text
  }
  return ''
}

/**
 * A deck's step titles, as its outline lists them (never its speaker notes). `nodes`: its slate's notes. `narrative`:
 * whether a step's first sentence may name it (false: its audience is not shown it).
 */
export const deckStepTitles = (deck, nodes = [], { narrative = true } = {}) => {
  const byId = new Map(nodes.map((node) => [String(node?.options?.id ?? node?.id ?? ''), node]))
  return deckSteps(deck).slice(0, OUTLINE_LIMITS.entries).map((step) => stepTitle(step, byId, { narrative }))
}

function limitGroups(groups) {
  let left = OUTLINE_LIMITS.entries
  const out = []
  for (const group of groups.slice(0, OUTLINE_LIMITS.groups)) {
    if (left <= 0) break
    const entries = group.entries.filter(Boolean).slice(0, left)
    left -= entries.length
    if (entries.length || group.title) out.push({ title: group.title || null, entries })
  }
  return out
}

/**
 * What an item holds, in plain words: → { label, groups: [{ title, entries: [text] }], quick? }, or null when there is
 * nothing to say. `content` is its served version's content.
 *   course        its stops (script steps' titles), under each section (era) title; quick: true when it offers a
 *                 quick run (its page's actions, itemActions)
 *   presentation  its step titles (the headline, title or kicker, else the first sentence it tells, else its note)
 *   component     its lanes, each with its cards
 *   slate         its notes' text (an infographic's too), each once
 */
export function itemOutline(item, content) {
  if (!item || !content) return null
  let out = null
  if (item.kind === 'course') {
    const script = content.script && Array.isArray(content.script.steps) ? content.script : null
    if (script) {
      const steps = script.steps.filter((step) => step && typeof step.title === 'string' && step.title.trim())
      const eras = Array.isArray(script.eras) ? script.eras : []
      const known = new Set(eras.map((era) => era?.id))
      const groups = eras.map((era) => ({ title: clip(era?.title ?? '', OUTLINE_LIMITS.text), entries: steps.filter((s) => s.era === era?.id).map((s) => clip(s.title, OUTLINE_LIMITS.text)) }))
        .filter((group) => group.entries.length)
      const loose = steps.filter((s) => !known.has(s.era)).map((s) => clip(s.title, OUTLINE_LIMITS.text))
      if (loose.length) groups.push({ title: null, entries: loose })
      // a course that offers a quick run (course-quick.mjs): its page leads with it as the app does (itemActions)
      out = { label: 'Course stops', groups, ...(offersQuick(script) && { quick: true }) }
    } else if (Array.isArray(content.course?.path)) {
      out = { label: 'Course stops', groups: [{ title: null, entries: content.course.path.map((s) => clip(s?.title ?? '', OUTLINE_LIMITS.text)) }] }
    }
  } else if (item.kind === 'presentation') {
    const nodes = content.slate?.nodes || content.deck?.slateJSON?.nodes || []
    out = { label: 'Steps', groups: [{ title: null, entries: deckStepTitles(content.deck, nodes) }] }
  } else if (item.kind === 'component') {
    const board = content.workshop || {}
    const cards = Array.isArray(board.cards) ? board.cards : []
    const groups = (Array.isArray(board.lanes) ? board.lanes : []).map((lane) => ({
      title: clip(lane?.label ?? '', OUTLINE_LIMITS.text),
      entries: cards.filter((card) => card?.laneId === lane?.id).map((card) => clip(card?.label ?? '', OUTLINE_LIMITS.text)),
    }))
    out = { label: 'Lanes and cards', groups }
  } else {
    const seen = new Set()
    const entries = []
    for (const node of content.slate?.nodes || []) {
      const text = nodeText(node)
      if (!text || seen.has(text)) continue
      seen.add(text)
      entries.push(text)
    }
    out = { label: 'Notes', groups: [{ title: null, entries }] }
  }
  if (!out) return null
  const groups = limitGroups(out.groups)
  return groups.some((group) => group.entries.length || group.title) ? { label: out.label, groups, ...(out.quick && { quick: true }) } : null
}

/** The fields of a version's content itemOutline reads (a version is up to 240 KB; this is far less). */
export const OUTLINE_FIELDS = Object.freeze({
  'content.kind': 1, 'content.script.eras': 1, 'content.script.steps.title': 1, 'content.script.steps.era': 1, 'content.script.v': 1,
  'content.script.steps.quick': 1, 'content.script.steps.kind': 1,
  'content.course.path.title': 1, ...READER_FIELDS, // (a note's id and text, and what says whether it waits)
  'content.deck.direction.steps': 1, 'content.deck.deck.steps': 1, 'content.deck.viewpoints': 1, 'content.deck.viewpointsManuallyChanged': 1, 'content.workshop.lanes': 1,
  'content.workshop.cards.id': 1, 'content.workshop.cards.label': 1, 'content.workshop.cards.laneId': 1,
})

// ---- the pages' HTML -----------------------------------------------------------------------------------------------

// The page a person reads while the app loads (public pages first paint, 2026-12-11): over the boot splash, it is the
// first thing drawn (a slow phone read a splash for 9 s before; Lighthouse's LCP was the app's late hero art), and it
// stays until the app has drawn this page itself (imports/api/client/page-drawn.mjs puts sb-drawn on <html>), so the
// app's shell or a loading skeleton never replaces words already on screen. Its title is set as large as the app's own
// (heroTitleLook's top size, never narrower), so the app drawing the same title is no new largest paint. With scripts
// off the splash steps aside and it reads as an ordinary page.
/** The lead's size (the item's summary): a fifth larger than the app's own 16 px line of it (see SSR_STYLE). */
export const SSR_LEAD_PX = 20
// Its words never wrap again once painted (library lead CLS, 2026-12-14). They were set in Manrope from fonts.css
// (font-display: swap), so they painted first in the fallback face and wrapped again when Manrope came: at the 20 px
// lead, Lighthouse mobile read CLS 0.025 on /library/roadmap-bets (layout shift cause "Web font loaded", the column
// under the lead moving down a line), and a 360 px phone read 0.024 on dora-four-keys at the old 18 px too. Now the page
// is set in a face of its own over the same file (SSR_FONT, the one /new's question and a slate's shell use), asked
// for from the <head> (ssrHead) and font-display: optional: Chrome holds the first paint a moment for a preloaded
// optional face, so the words paint once, in Manrope when it is in time and in the fallback face when it is not, and
// never swap afterwards. The fallback is system-ui, never the app's Manrope family: that one is font-display: swap,
// so falling back to it would swap later all the same. It costs no bytes: the app asks for the same file (fonts.css)
// anyway, only later.
export const SSR_FONT = '/fonts/manrope/manrope-latin-wght-normal.woff2'
export const SSR_FACE = 'sb-ssr-text'
const SSR_LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD'
/** For the <head> of every page with #sb-ssr: its face, asked for at once (a font preload must be crossorigin). */
export const ssrHead = () => `<link rel="preload" href="${SSR_FONT}" as="font" type="font/woff2" crossorigin>`
export const SSR_STYLE = `<style>#sb-ssr{position:fixed;inset:0;z-index:2;overflow:auto;box-sizing:border-box;padding:32px 24px 64px;background:#f8f7ef;font:16px/1.55 ${SSR_FACE},system-ui,sans-serif;color:#1d2b24}`
  + `@font-face{font-family:${SSR_FACE};font-style:normal;font-weight:200 800;font-display:optional;src:url(${SSR_FONT}) format("woff2");unicode-range:${SSR_LATIN}}`
  + '#sb-ssr.sb-dark{background:#17251f;color:#e7efe7}#sb-ssr .sb-ssr-col{max-width:46rem;margin:0 auto}'
  + '#sb-ssr h1{font-size:clamp(32px,6vw,58px);font-weight:800;line-height:1.02;letter-spacing:-.025em;margin:.2em 0 .45em}'
  + '#sb-ssr .sb-ssr-kind{text-transform:uppercase;letter-spacing:.06em;font-size:.8rem;color:#53685b}#sb-ssr.sb-dark .sb-ssr-kind{color:#bdcdbd}'
  // the lead is the item's summary, which the app's page sets again in a 16 px line (LibraryItem.jsx, body1): set at
  // SSR_LEAD_PX it stays the larger paint of the same words, in any face (PROD /library/reorg-sandbox, 2026-12-14: at
  // 18 px in the fallback face the app's two Manrope lines, 15732 px², came out larger and became the LCP, 5.59 s on PROD)
  + `#sb-ssr .sb-ssr-lead{font-size:${SSR_LEAD_PX}px}#sb-ssr a{color:inherit}`
  + '#sb-ssr a.sb-ssr-open{display:inline-block;margin:12px 0;padding:10px 18px;border-radius:8px;background:#223e32;color:#fff;text-decoration:none}'
  + '#sb-ssr a.sb-ssr-more{display:inline-block;margin:12px 0 12px 8px;padding:8px 16px;border-radius:8px;border:2px solid #223e32;text-decoration:none}'
  + '#sb-ssr.sb-dark a.sb-ssr-more{border-color:#bdcdbd}'
  // the card of a page that broke (client/main.html) stays away while this page is there to read, its links working
  + 'html:not(.sb-drawn) #sb-stopped{display:none}'
  + 'html.sb-drawn #sb-ssr{display:none}</style>'
  + '<noscript><style>#sb-boot{display:none}#sb-ssr{position:static;overflow:visible}</style></noscript>'

/** The dark colors for someone who chose dark mode (the boot splash's own rule), run as the page is parsed. */
export const SSR_SCRIPT = '<script>(function(){try{var el=document.getElementById("sb-ssr");'
  + 'if(el&&localStorage.getItem("mui-mode")==="dark")el.className="sb-dark"}catch(e){}})()</script>'

/**
 * The <main> of an item's page. → '' for anything not readable. `outline` is itemOutline's answer (or null); its
 * `quick` (a course that offers a quick run) and `quickFirst` (settings.public.learn.quickFirst) choose the course's
 * actions (itemActions). `phrases` is what a component's board takes in chat, as the app's page lists it ([{ text,
 * words }]); `related` the entries it leads to (relatedEntries).
 */
export function itemMainHtml(item, { appOrigin, outline = null, quickFirst = false, phrases = [], related = [] }) {
  if (!isReadable(item)) return ''
  const app = clean(appOrigin)
  const summary = clip(item.summary || '', 600)
  const description = item.description && item.description !== item.summary ? clip(item.description, 2000) : ''
  const updated = iso(item.updatedAt) || iso(item.publishedAt)
  const parts = [
    `<p class="sb-ssr-kind">${esc(kindWords(item))} · Slatebox library</p>`,
    `<h1>${esc(clip(item.title, 200))}</h1>`,
    summary ? `<p class="sb-ssr-lead">${esc(summary)}</p>` : '',
    description ? `<p>${esc(description)}</p>` : '',
    `<p>By ${esc(authorOf(item))}${updated ? ` · Updated <time datetime="${updated}">${updated.slice(0, 10)}</time>` : ''} · Free to use and change</p>`,
    `<p>${itemActions(item, app, { quick: outline?.quick === true, quickFirst }).map((action, i) =>
      `<a class="${i ? 'sb-ssr-more' : 'sb-ssr-open'}" href="${esc(action.href)}">${esc(action.label)}</a>`).join(' ')}</p>`,
  ]
  if (outline?.groups?.length) {
    parts.push(`<section aria-label="${esc(outline.label)}"><h2>${esc(outline.label)}</h2>`)
    for (const group of outline.groups) {
      if (group.title) parts.push(`<h3>${esc(group.title)}</h3>`)
      if (group.entries.length) parts.push(`<ol>${group.entries.map((entry) => `<li>${esc(entry)}</li>`).join('')}</ol>`)
    }
    parts.push('</section>')
  }
  if (phrases.length) {
    parts.push('<section><h2>Say it like this</h2><p>Once it is on your slate, ask Slatebox in chat:</p>'
      + `<ul>${phrases.map(({ text, words }) => `<li>“${esc(text)}”${words ? ` ${esc(words)}` : ''}</li>`).join('')}</ul></section>`)
  }
  if (related.length) {
    parts.push(`<section><h2>${esc(NEXT_WORDS.heading)}</h2><ul>${related.map((entry) =>
      `<li><a href="${esc(entry.url)}">${esc(entry.title)}</a>${entry.summary ? ` · ${esc(entry.summary)}` : ''}</li>`).join('')}</ul></section>`)
  }
  parts.push(`<p><a href="${esc(app)}/library">More in the Slatebox library</a></p>`)
  return `${SSR_STYLE}<main id="sb-ssr"><div class="sb-ssr-col">${parts.filter(Boolean).join('')}</div></main>`
}

/**
 * The <main> of /library: the crawlable items as links, by kind. Its lead is the line the app sets under its title
 * (galleryCopy.mjs libraryLead; `recipes`: recipes run here, as library.stats says), at SSR_LEAD_PX. Without it the
 * app's line, five 16 px lines on a phone drawn once the list is in, was the largest paint: Lighthouse mobile LCP 5.4 s
 * on TEST and PROD (2026-12-15). Set a fifth larger, the server's lead stays the larger paint of the same words.
 */
export function libraryIndexMainHtml(entries, { appOrigin, recipes = false }) {
  const app = clean(appOrigin)
  const shown = (entries || []).slice(0, OUTLINE_LIMITS.page)
  const byType = new Map()
  for (const entry of shown) {
    if (!byType.has(entry.type)) byType.set(entry.type, [])
    byType.get(entry.type).push(entry)
  }
  const sections = [...byType].map(([type, list]) => `<section><h2>${esc(type)}</h2><ul>${list.map((entry) =>
    `<li><a href="${esc(entry.url)}">${esc(entry.title)}</a>${entry.summary ? ` · ${esc(entry.summary)}` : ''}</li>`).join('')}</ul></section>`)
  return `${SSR_STYLE}<main id="sb-ssr"><div class="sb-ssr-col"><p class="sb-ssr-kind">Slatebox library</p><h1>The Slatebox library</h1>`
    + `<p class="sb-ssr-lead">${esc(libraryLead({ recipes }))}</p>`
    + '<p>Free slates, smart components, presentations, infographics and courses. Copy any slate, component, presentation or infographic and make it yours.</p>'
    + sections.join('')
    + `<p><a href="${esc(app)}${CRAWL_PATHS.index}">Every item as JSON</a></p></div></main>`
}

/**
 * The <main> of /courses: the catalog's own title and line (catalogCopy.mjs, the words the app draws), then the public
 * courses among the crawlable entries, each a link to its page. Shown while the catalog loads; '' with no course.
 */
export function coursesMainHtml(entries) {
  const courses = (entries || []).filter((entry) => entry.kind === 'course').slice(0, 60)
  if (!courses.length) return ''
  return `${SSR_STYLE}<main id="sb-ssr"><div class="sb-ssr-col"><p class="sb-ssr-kind">Slatebox Learn</p><h1>${esc(COURSES_TITLE)}</h1>`
    + `<p class="sb-ssr-lead">${esc(COURSES_LINE)}</p><ul>`
    + courses.map((entry) => `<li><a href="${esc(entry.url)}">${esc(entry.title)}</a>${entry.summary ? ` · ${esc(entry.summary)}` : ''}</li>`).join('')
    + '</ul></div></main>'
}

// ---- JSON-LD -------------------------------------------------------------------------------------------------------

/**
 * The JSON-LD of a slate, smart component or presentation page (a course's is courseJsonLd, an infographic's
 * item-meta.mjs infographicHead): PresentationDigitalDocument for a presentation, CreativeWork for the rest. Only an
 * indexed item's page carries it (as with a course and an infographic).
 */
export function itemJsonLd(item, { appOrigin, canonical = null, outline = null }) {
  const app = clean(appOrigin)
  const [first] = itemActions(item, app)
  const page = `${app}/library/${item.slug}`
  const builtin = item.origin === 'builtin'
  const parts = (outline?.groups || []).flatMap((group) => group.entries).slice(0, 40)
  return {
    '@context': 'https://schema.org',
    '@type': item.kind === 'presentation' ? 'PresentationDigitalDocument' : 'CreativeWork',
    ...(item.kind !== 'presentation' && { genre: item.kind === 'component' ? 'Smart component' : 'Slate' }),
    name: clip(item.title, 200),
    ...(item.summary && { description: clip(item.summary, 600) }),
    url: canonical || page,
    mainEntityOfPage: page,
    inLanguage: 'en',
    isAccessibleForFree: true,
    license: isOwnDesign(item) ? OWN_DESIGN_URL : item.license === 'CC-BY-SA-4.0' ? 'https://creativecommons.org/licenses/by-sa/4.0/' : item.license === 'CC0-1.0' ? 'https://creativecommons.org/publicdomain/zero/1.0/' : 'https://creativecommons.org/licenses/by/4.0/',
    author: builtin ? { '@type': 'Organization', name: 'Slatebox', url: 'https://slatebox.com' } : { '@type': 'Person', name: authorOf(item) },
    publisher: { '@type': 'Organization', name: 'Slatebox' },
    ...(iso(item.publishedAt) && { datePublished: iso(item.publishedAt) }),
    ...(iso(item.updatedAt) && { dateModified: iso(item.updatedAt) }),
    ...(parts.length && { hasPart: parts.map((name, i) => ({ '@type': 'CreativeWork', position: i + 1, name })) }),
    potentialAction: { '@type': 'UseAction', name: first.label, target: first.href },
  }
}

// ---- sitemap, robots, index.json, llms.txt -------------------------------------------------------------------------

/**
 * /sitemap.xml: /library and each crawlable item's page whose canonical page is here (a sitemap lists canonical pages
 * only; the marketing site's sitemap lists its own copies). `pages`: this server's other listed pages (Cloud: /new and
 * /schools). People's public slates and presentations may be found by a link to them, but are never listed here: their
 * owners made them open to anyone, not put them in a catalog.
 */
export function sitemapXml(all, { appOrigin, pages = [] }) {
  const app = clean(appOrigin)
  const entries = (all || []).filter(canonicalHere)
  const newest = entries.reduce((max, entry) => (entry.updatedAt && entry.updatedAt > max ? entry.updatedAt : max), '')
  const url = (loc, lastmod) => `  <url><loc>${esc(loc)}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...elsewhereNotes(all),
    url(`${app}/library`, newest || null),
    ...pages.map((path) => url(app + path)),
    ...entries.map((entry) => url(entry.url, entry.updatedAt)),
    '</urlset>',
    '',
  ].join('\n')
}

/**
 * One XML comment per other site whose pages are some items' canonical pages (the marketing site, on Cloud): how many,
 * and the sitemap that lists them. A reader counting this sitemap's URLs (a scorecard read "1 URL" on 2026-12-13 as
 * nothing indexed, while all 113 items were in slatebox.com's sitemap) is told where they are. Never a URL entry.
 */
function elsewhereNotes(all) {
  const counts = new Map()
  for (const entry of all || []) {
    if (canonicalHere(entry)) continue
    let origin = ''
    try { origin = new URL(entry.canonical).origin } catch { continue }
    if (/^https?:\/\/[A-Za-z0-9.:-]+$/.test(origin)) counts.set(origin, (counts.get(origin) || 0) + 1)
  }
  return [...counts].map(([origin, n]) => `  <!-- ${n} more library item${n === 1 ? '' : 's'} ha${n === 1 ? 's its' : 've their'} canonical page on ${origin}, listed in ${origin}/sitemap.xml -->`)
}

// A crawler that reads its own group ignores the * group (RFC 9309 2.2.1), so a named one gets the same rules again.
// meta-webindexer finds the pages Meta's assistant cites and links to; Meta asks sites to allow it by name
// (developers.facebook.com/documentation/sharing/webmasters/web-crawlers, read 2026-12-21).
const CRAWL_RULES = ['Allow: /', 'Disallow: /api/', 'Disallow: /mcp', 'Disallow: /oauth/', '']

/** /robots.txt: crawlers welcome everywhere but the API, MCP and sign-in addresses; the sitemap named. */
export function robotsText({ appOrigin }) {
  return ['User-agent: *', ...CRAWL_RULES, 'User-agent: meta-webindexer', ...CRAWL_RULES, `Sitemap: ${clean(appOrigin)}${CRAWL_PATHS.sitemap}`, ''].join('\n')
}

/** /library/index.json: the crawlable items (no stamps: those are IndexNow's). */
export function libraryIndexJson(entries, { appOrigin }) {
  const items = (entries || []).map(({ stamp, ...entry }) => entry)
  return { library: `${clean(appOrigin)}/library`, total: items.length, items }
}

// A person's words in a Markdown line: no link, address or Markdown of theirs.
const plainLine = (value) => clip(String(value ?? '').replace(/\b(?:https?:\/\/|www\.)\S+/gi, '').replace(/[[\]()<>`*_#|\\]/g, ''), 240)

/** /llms.txt's Library section: the newest crawlable items (at most 100), and where the rest are. */
export function llmsLibrarySection(entries, { appOrigin }) {
  const app = clean(appOrigin)
  const list = (entries || []).slice(0, OUTLINE_LIMITS.llms)
  return [
    '## Library',
    '',
    `Free slates, smart components, presentations, infographics and courses anyone can open; all but courses can be copied. Each page reads without JavaScript. All of them: ${app}${CRAWL_PATHS.index} (JSON) and ${app}${CRAWL_PATHS.sitemap}.`,
    '',
    ...list.map((entry) => `- [${plainLine(entry.title) || 'An item'}](${entry.url}): ${plainLine(entry.summary) || plainLine(entry.title)} (${entry.type})`),
    '',
  ].join('\n')
}

/**
 * Mount /robots.txt, /sitemap.xml and /library/index.json. `entries()` answers the crawlable entries (cached by the
 * caller); `origin()` this server's address. A failed read answers 503, never an empty sitemap a crawler would trust.
 */
export function mountLibraryCrawl(app, { origin, entries, pages = [] }) {
  const get = (path, send) => app.get(path, async (_req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    let list = null
    if (path !== CRAWL_PATHS.robots) {
      try { list = await entries() } catch {
        res.setHeader('Cache-Control', 'no-store')
        return res.status(503).type('text/plain; charset=utf-8').send('The library could not be read. Try again soon.')
      }
    }
    res.setHeader('Cache-Control', 'public, max-age=600')
    return send(res, clean(origin()), list)
  })
  get(CRAWL_PATHS.robots, (res, at) => res.status(200).type('text/plain; charset=utf-8').send(robotsText({ appOrigin: at })))
  get(CRAWL_PATHS.sitemap, (res, at, list) => res.status(200).type('application/xml; charset=utf-8').send(sitemapXml(list, { appOrigin: at, pages })))
  get(CRAWL_PATHS.index, (res, at, list) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    return res.status(200).json(libraryIndexJson(list, { appOrigin: at }))
  })
}

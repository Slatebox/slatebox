// The heads of the app's public pages that are not library items (search indexing 2026-12-21). Search Console listed
// app.slatebox.com/new as "duplicate without user-selected canonical", and every public page but an item's carried the
// app's one generic title and description. Now each page a search engine may list has its own title, its own words and one
// canonical address, whatever the query:
//
//   /new                 the start page. /, /start and every /new?... name it.
//   /library             the library. Its filters (?kind=course), /infographics and /learn are views of it and name it.
//   /schools             approval and the sites to allow, for a school's IT.
//   /canvas/<id>         a public slate somebody named: its name, its words, CreativeWork.
//   /present/<id>        a deck published as public on a public slate: its name, its steps in words, and
//                        PresentationDigitalDocument.
//
// Which of them may be listed at all is seo/noindex-routes.mjs's answer, by the two rules here (listedSlate, listedDeck):
// anything private, unlisted or unnamed is noindex and gets none of this.
//
// MIT, runs without Meteor (scripts/public-page-heads.test.mjs); server/startup.js appends them.
import { presentationMeta } from '../common/presentationMeta.mjs'
import { publicSlate, slateShareText } from '../common/share-image.mjs'
import { CANVAS_SHELL_WORDS, plainShellTitle } from '../first-load/canvas-shell.mjs'
import { plainText } from '../../imports/api/common/library-model.mjs'
import { allowlistFor } from '../../imports/api/common/education.mjs'
import { jsonLdText } from '../../imports/api/common/learn/public-catalog.mjs'
import { LIBRARY_DOC_TITLE } from '../../imports/ui/components/library/gallery/galleryCopy.mjs'

const clean = (origin) => String(origin || '').trim().replace(/\/+$/, '')
const esc = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const clip = (value, n) => {
  const s = plainText(String(value ?? '')).replace(/\s+/g, ' ').trim()
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s
}
const iso = (value) => {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}
const link = (href) => `<link rel="canonical" href="${esc(href)}">`

/** The fixed pages: each one's address, title and words. The page and its views share them. */
export const PUBLIC_PAGES = Object.freeze({
  new: Object.freeze({
    path: '/new', title: 'New slate, no account needed | Slatebox',
    description: 'Say what you need or pick a job: a launch plan, a team board, a retro, a budget, a presentation. Slatebox makes the slate, and you change it with your team.',
  }),
  library: Object.freeze({
    path: '/library', title: LIBRARY_DOC_TITLE,
    description: 'Free slates, smart components, presentations, infographics and courses. Open any of them, make a copy and change it.',
  }),
  schools: Object.freeze({
    path: '/schools', title: 'Slatebox for schools: approval and sites to allow',
    description: 'For a school’s IT team: how to approve Slatebox for Google and Microsoft school accounts, and the sites a school network must allow.',
  }),
})
// the addresses that show one of those pages, or a view of it
const PAGE_OF = Object.freeze({ '': 'new', '/': 'new', '/new': 'new', '/start': 'new', '/library': 'library', '/infographics': 'library', '/learn': 'library', '/schools': 'schools' })

/** The fixed page an address (no query, no trailing slash) shows, or null. */
export const publicPageOf = (pathname) => (Object.hasOwn(PAGE_OF, pathname) ? PUBLIC_PAGES[PAGE_OF[pathname]] : null)

/** The title for an address's tab, or null: a view of another page, and My slates (/), keep the app's own. */
export const publicPageTitle = (pathname) => (['/new', '/start', '/library', '/schools'].includes(pathname) ? publicPageOf(pathname).title : null)

/** The head of a fixed page: its words and its canonical address. `items`: how many the library holds (its JSON-LD). */
export function publicPageHead(pathname, { appOrigin, items = null }) {
  const page = publicPageOf(pathname)
  if (!page) return ''
  const url = clean(appOrigin) + page.path
  const ld = page === PUBLIC_PAGES.library && items ? {
    '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'The Slatebox library', description: page.description, url,
    inLanguage: 'en', isAccessibleForFree: true, mainEntity: { '@type': 'ItemList', numberOfItems: items },
  } : null
  return [
    presentationMeta({ description: page.description }, 'name'),
    presentationMeta({ 'og:title': page.title, 'og:description': page.description, 'og:type': 'website', 'og:url': url, 'og:site_name': 'Slatebox' }),
    link(url),
    ...(ld ? [`<script type="application/ld+json">${jsonLdText(ld)}</script>`] : []),
  ].join('\n')
}

/** /schools in words, for a reader that runs no script: the sites to allow (the app draws the same list). */
export function schoolsWordsHtml({ origin, wsUrl = '', videoUrl = '' }) {
  return `<noscript><main><h1>Slatebox for schools</h1><p>${esc(PUBLIC_PAGES.schools.description)}</p><h2>Sites to allow</h2><ul>`
    + allowlistFor({ origin, wsUrl, videoUrl }).map((row) => `<li>${esc(row.host)}: ${esc(row.why)}</li>`).join('') + '</ul></main></noscript>'
}

// ---- a public slate ------------------------------------------------------------------------------------------------

/** Whether search engines may list a slate's page: public (never private or unlisted) and named by somebody. */
export const listedSlate = (slate) => publicSlate(slate) && Boolean(slateShareText(slate))

/** The title of a listed slate's page, or null. */
export const slatePageTitle = (slate) => (listedSlate(slate) ? `${slateShareText(slate).title} | Slatebox` : null)

/** The title of a page listed under a name alone (a Living architecture slate), or null when nobody named it. */
export function namedSlateTitle(name) {
  const plain = plainShellTitle(name)
  return plain === CANVAS_SHELL_WORDS.kind ? null : `${plain} | Slatebox`
}

/**
 * A listed slate's head: its words (its own description, else its first notes: `words`, texts already on its public
 * page), its one address (never the link to a note or the embed) and CreativeWork. '' for any other slate.
 */
export function slatePageHead(slate, { appOrigin, shareId, words = [] }) {
  return listedSlate(slate) ? namedSlateHead(slateShareText(slate), { appOrigin, shareId, words }) : ''
}

/**
 * The same head from a slate's name: a Living architecture slate its owner let search engines list (architectureViewOf's
 * indexable), whatever the slate's own sharing.
 */
export function namedSlateHead({ title, description = '' }, { appOrigin, shareId, words = [] }) {
  if (!title || !shareId) return ''
  const url = `${clean(appOrigin)}/canvas/${encodeURIComponent(shareId)}`
  const notes = words.map((text) => clip(text, 60)).filter((text) => text && text !== title).slice(0, 5).join(', ')
  const said = clip(description || (notes ? `${title}, a slate on Slatebox: ${notes}` : `${title}, a slate on Slatebox.`), 200)
  return [
    presentationMeta({ description: said }, 'name'),
    link(url),
    `<script type="application/ld+json">${jsonLdText({
      '@context': 'https://schema.org', '@type': 'CreativeWork', name: title, description: said, url, isAccessibleForFree: true,
    })}</script>`,
  ].join('\n')
}

// ---- a public presentation -----------------------------------------------------------------------------------------

/**
 * Whether search engines may list /present/<id>: the deck its link plays was published as public ("Leave off for an
 * unlisted link") and its slate is public too. A published deck on an unlisted or private slate stays a link.
 */
export const listedDeck = (slate, deck) => Boolean(deck?.isPublished && deck.isPublic === true && clip(deck.name, 120) && publicSlate(slate))

/** The title of a listed deck's page, or null. */
export const deckPageTitle = (slate, deck) => (listedDeck(slate, deck) ? `${clip(deck.name, 120)} · Presentation | Slatebox` : null)

/** A listed deck's head: its words, its one address and PresentationDigitalDocument. '' for any other deck. */
export function deckPageHead(slate, deck, { appOrigin, shareId }) {
  if (!listedDeck(slate, deck) || !shareId) return ''
  const name = clip(deck.name, 120)
  const said = clip(deck.description, 200) || `${name}, a presentation on Slatebox.`
  const url = `${clean(appOrigin)}/present/${encodeURIComponent(shareId)}`
  return [
    presentationMeta({ description: said }, 'name'),
    link(url),
    `<script type="application/ld+json">${jsonLdText({
      '@context': 'https://schema.org', '@type': 'PresentationDigitalDocument', name, description: said, url, isAccessibleForFree: true,
      ...(iso(deck.updated) && { dateModified: iso(deck.updated) }),
    })}</script>`,
  ].join('\n')
}

/** A listed deck in words for a reader that runs no script: its name and each step's title. Never speaker notes. */
export function deckWordsHtml(slate, deck, steps = []) {
  if (!listedDeck(slate, deck)) return ''
  const said = clip(deck.description, 600)
  const list = steps.filter(Boolean).slice(0, 80)
  return `<noscript><main><h1>${esc(clip(deck.name, 120))}</h1>${said ? `<p>${esc(said)}</p>` : ''}`
    + (list.length ? `<h2>Steps</h2><ol>${list.map((step) => `<li>${esc(step)}</li>`).join('')}</ol>` : '') + '</main></noscript>'
}

// ---- one description -----------------------------------------------------------------------------------------------

const DESCRIPTION = /<meta\s+name="description"\s+content="[^"]+"\s*\/?>/i
/**
 * The static head (client/main.html) without its generic description when the page has words of its own (`added`, what
 * server-render appends): two description tags left a search engine to choose. The head as it was otherwise.
 */
export function withOneDescription(head, added) {
  if (typeof head !== 'string' || typeof added !== 'string' || !DESCRIPTION.test(added)) return head
  return head.replace(DESCRIPTION, '')
}

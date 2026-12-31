// The head of /library/<slug> for a share preview and a search engine (library spec §7.1): the published item's
// title, summary and author as og:* tags, beside presentationMeta's /present ones. The canonical URL is the
// marketing site's copy (https://slatebox.com/gallery/<slug>/), the one search engines index, when the site has built
// that page (its published manifest lists the slug: seo/site-gallery.mjs, passed in as siteSlugs); otherwise, and on a
// self-hosted install (no marketing site), the item's own page here. Anything not published is noindex and says
// nothing about itself.
//
// A course (public courses, 2026-12-03) has its own canonical page: slatebox.com/courses/<slug>/ on Slatebox Cloud (the
// site renders it from the app's courses.page), the app's own /library/<slug> on a self-hosted server. Its share picture
// is /library/<slug>/og.png. It is noindex unless it is indexable (public-catalog.mjs isIndexable: reviewed by Slatebox,
// or passing the automatic rule), and only then carries its Course JSON-LD. A course hidden while reports are checked is
// noindex and says nothing about itself.
import { presentationMeta } from '../common/presentationMeta.mjs'
import { courseAuthor, courseCanonical, isIndexable, isOpenCourse, jsonLdText } from '../../imports/api/common/learn/public-catalog.mjs'
import { canonicalUrl, isCrawlable, itemJsonLd } from '../seo/library-crawl.mjs'
import { itemDocTitle } from '../../imports/ui/components/library/gallery/galleryCopy.mjs'
import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

// A person's item (origin user) has no page on the marketing site (the site keeps pages for Slatebox's own items only),
// so its canonical is the app's own /library/<slug>; Slatebox's own items keep the site's page (owner 2026-12-06).
const sitePageFor = (item, siteOrigin) => (siteOrigin && item?.origin !== 'user' ? siteOrigin : null)
// A presentation or infographic published at once is noindex, nofollow until an administrator indexes it.
const NOT_INDEXED = '<meta name="robots" content="noindex, nofollow">'
// the kinds whose page carries itemJsonLd (a course and an infographic have their own; a recipe or an integration none)
const LD_KINDS = new Set(['slate', 'component', 'presentation'])

export const LIBRARY_PATH = /^\/library\/([^/]+)$/

/** The slug a request path names, or null (/library, /library/mine and anything deeper are not an item page). */
export function librarySlugOf(pathname) {
  const match = LIBRARY_PATH.exec(withoutTrailingSlashes(String(pathname ?? '').split('?')[0]))
  if (!match) return null
  let slug
  try { slug = decodeURIComponent(match[1]) } catch { return null }
  return slug === 'mine' || !/^[a-z0-9-]{1,120}$/.test(slug) ? null : slug
}

/**
 * An item page's title, the one its document <title> and its og:title both carry (search results and an agent's citation
 * name the item, never the app's generic title): "<title> · <Kind> · Slatebox library" for a slate, component or
 * presentation, "<title> · Infographic · Slatebox" and "<title> · Free course · Slatebox" for the kinds with their own
 * head. Null for anything not published (an open course only): the page keeps the app's own title.
 */
export function libraryItemTitle(item) {
  if (!item || item.status !== 'published' || !item.title) return null
  if (item.kind === 'course' && !isOpenCourse(item)) return null
  return headTitle(item)
}
// the title each head below names in og:title (the published check is libraryItemTitle's), and the app's page keeps
const headTitle = itemDocTitle

const TITLE_TAG = /<title\b[^>]*>[\s\S]*?<\/title>/i
const titleText = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

/**
 * The page's static head (client/main.html's, with its generic <title>) with its <title> rewritten to `title`; the head
 * as it was when there is no title or no <title> in it. A head with no <title> gets none added (only the first counts).
 */
export function withPageTitle(head, title) {
  if (typeof head !== 'string' || !title || !TITLE_TAG.test(head)) return head
  return head.replace(TITLE_TAG, () => `<title>${titleText(title)}</title>`)
}

/**
 * The tags for an item page. `item` is the published row or null; `appOrigin` the app's address; `siteOrigin` the
 * marketing site's (null on a self-hosted install).
 */
export function libraryItemHead(item, { appOrigin, siteOrigin, siteSlugs = null, infographicsOn = false, coursePage = null, sources = [], outline = null }) {
  if (!item || item.status !== 'published') return '<meta name="robots" content="noindex">'
  if (item.kind === 'course') return courseHead(item, { appOrigin, siteOrigin, coursePage })
  // An infographic is a slate in the infographic format (§12): its own head (share picture, sources), whatever the
  // generation switch says (it never hides a slate). infographicsOn is no longer read.
  void infographicsOn
  if (item.format === 'infographic' || item.kind === 'infographic') return infographicHead(item, { appOrigin, siteOrigin, siteSlugs, sources })
  // one rule with the sitemap (isCrawlable): a link-only item, and a recipe or an integration (no page of words here;
  // the site has the recipes' pages), stay out of search too
  const held = isCrawlable(item) ? [] : [NOT_INDEXED]
  const app = String(appOrigin || '').replace(/\/$/, '')
  const author = item.origin === 'builtin' ? 'Slatebox' : item.authorName || 'A Slatebox user'
  const title = headTitle(item)
  const description = item.summary || ''
  // the site's gallery page only when the site has built it (seo/library-crawl.mjs canonicalUrl: never a 404)
  const canonical = canonicalUrl(item, { appOrigin: app, siteOrigin: sitePageFor(item, siteOrigin), siteSlugs })
  // its share picture: a presentation's (presentation-og.mjs: its first step as it plays, with its title), a slate's, a design's
  // or a smart component's (slate-og.mjs: the part of it whose words can be read, or a design's page)
  const pictured = { presentation: 'a presentation', slate: item.category === 'make' ? 'a design' : 'a slate', component: 'a smart component' }[item.kind]
  const image = pictured ? `${app}/library/${item.slug}/og.png${item.publishedVersion ? `?v=${item.publishedVersion}` : ''}` : null
  return [
    ...held,
    presentationMeta({ description, author, ...(image && { 'twitter:card': 'summary_large_image', 'twitter:image': image, 'twitter:title': item.title }) }, 'name'),
    presentationMeta({
      'og:title': title, 'og:description': description, 'og:type': 'article', 'og:url': `${app}/library/${item.slug}`,
      'og:site_name': 'Slatebox', 'og:locale': 'en_US',
      ...(image && { 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630', 'og:image:alt': `${item.title}, ${pictured} on Slatebox` }),
      ...(item.publishedAt && { 'article:published_time': new Date(item.publishedAt).toISOString() }),
    }),
    `<link rel="canonical" href="${canonical.replaceAll('"', '&quot;')}">`,
    // an indexed slate, component or presentation names itself to search engines and agents as a course and an
    // infographic do: PresentationDigitalDocument or CreativeWork (seo/library-crawl.mjs itemJsonLd), its parts the outline's
    ...(held.length || !LD_KINDS.has(item.kind) ? [] : [`<script type="application/ld+json">${jsonLdText(itemJsonLd(item, { appOrigin: app, canonical, outline }))}</script>`]),
  ].join('\n')
}

const NOINDEX = '<meta name="robots" content="noindex">'

/**
 * The head of an item's player (/library/<slug>/play: a deck, an infographic, a slate played as a presentation): the
 * item page's own title, words and share picture (libraryItemHead), so the link people copy from the address bar while
 * it plays previews as the item. Its canonical is the item page's, and it carries no JSON-LD of its own: the item page
 * is the one to index. A course's player has its own head (first-load/course-shell.mjs); anything not published or a
 * course here says nothing about itself.
 */
export function libraryPlayHead(item, { appOrigin, siteOrigin = null, siteSlugs = null } = {}) {
  if (!item || item.status !== 'published' || item.kind === 'course') return NOINDEX
  return libraryItemHead(item, { appOrigin, siteOrigin, siteSlugs })
    .split('\n').filter((line) => !line.startsWith('<script type="application/ld+json">')).join('\n')
}

const LICENSE_URLS = Object.freeze({
  'CC-BY-4.0': 'https://creativecommons.org/licenses/by/4.0/',
  'CC-BY-SA-4.0': 'https://creativecommons.org/licenses/by-sa/4.0/',
  'CC0-1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
})

/**
 * An infographic's head (owner 2026-12-06: /infographics, public and searchable): its share picture
 * (/library/<slug>/og.png, drawn from the published version) for chats, posts and search, and CreativeWork JSON-LD
 * naming its author, license and the sources its facts cite (public-sources.mjs: web addresses and document titles).
 * Canonical: its own page here until the site has built a gallery page for it (siteSlugs).
 */
export function infographicHead(item, { appOrigin, siteOrigin, siteSlugs = null, sources = [] }) {
  const app = String(appOrigin || '').replace(/\/$/, '')
  const slug = item.slug
  const author = item.origin === 'builtin' ? 'Slatebox' : item.authorName || 'A Slatebox user'
  const description = item.summary || ''
  const page = `${app}/library/${slug}`
  const image = `${app}/library/${slug}/og.png${item.publishedVersion ? `?v=${item.publishedVersion}` : ''}`
  // its own page here until the site has built a gallery page for it (seo/library-crawl.mjs canonicalUrl)
  const canonical = canonicalUrl(item, { appOrigin: app, siteOrigin: sitePageFor(item, siteOrigin), siteSlugs })
  const indexed = isCrawlable(item)
  const license = LICENSE_URLS[item.license?.id || item.license] || LICENSE_URLS['CC-BY-4.0']
  const cited = (Array.isArray(sources) ? sources : []).slice(0, 20)
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CreativeWork',
    additionalType: 'https://schema.org/ImageObject',
    genre: 'Infographic',
    name: item.title,
    ...(description && { description }),
    url: canonical,
    mainEntityOfPage: page,
    image,
    license,
    isAccessibleForFree: true,
    author: item.origin === 'builtin' ? { '@type': 'Organization', name: 'Slatebox', url: 'https://slatebox.com' } : { '@type': 'Person', name: author },
    publisher: { '@type': 'Organization', name: 'Slatebox' },
    ...(item.publishedAt && { datePublished: new Date(item.publishedAt).toISOString() }),
    ...(cited.length && { citation: cited.map((source) => (source.url ? { '@type': 'CreativeWork', name: source.title, url: source.url } : source.title)) }),
  }
  return [
    ...(indexed ? [] : [NOT_INDEXED]),
    presentationMeta({ description, author, 'twitter:card': 'summary_large_image', 'twitter:image': image, 'twitter:title': item.title }, 'name'),
    presentationMeta({
      'og:title': headTitle(item), 'og:description': description, 'og:type': 'article', 'og:url': page,
      'og:site_name': 'Slatebox', 'og:locale': 'en_US', 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630',
      'og:image:alt': `${item.title}, an infographic on Slatebox`,
      ...(item.publishedAt && { 'article:published_time': new Date(item.publishedAt).toISOString() }),
    }),
    `<link rel="canonical" href="${attr(canonical)}">`,
    ...(indexed ? [`<script type="application/ld+json">${jsonLdText(jsonLd)}</script>`] : []),
  ].join('\n')
}

/**
 * /infographics (the library's Infographics tab): a title and words for a share preview. The app sends the address on to
 * /library?format=infographic, one view of the library, so the library is the page to index (search indexing 2026-12-21:
 * it named itself, while the page a crawler ended on named nothing).
 */
export function infographicsIndexHead({ appOrigin }) {
  const app = String(appOrigin || '').replace(/\/$/, '')
  const description = 'Free infographics you can copy and edit: every number with its source, on a real Slatebox slate. Search by topic, open one, make it yours.'
  const canonical = `${app}/library`
  return [
    presentationMeta({ description }, 'name'),
    presentationMeta({ 'og:title': 'Infographics · Slatebox library', 'og:description': description, 'og:type': 'website', 'og:url': `${app}/infographics`, 'og:site_name': 'Slatebox' }),
    `<link rel="canonical" href="${attr(canonical)}">`,
  ].join('\n')
}
const attr = (value) => String(value ?? '').replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')

/**
 * A course's head: its canonical page, its share picture, and Course JSON-LD when it is indexable. coursePage is what
 * courses.page answered for it (server/learn/public-catalog.mjs), or null when that could not be read.
 */
export function courseHead(item, { appOrigin, siteOrigin, coursePage = null }) {
  if (!isOpenCourse(item)) return NOINDEX
  const app = String(appOrigin || '').replace(/\/$/, '')
  const slug = item.slug
  const indexable = isIndexable(item)
  const author = courseAuthor(item)
  const description = item.summary || ''
  const image = `${app}/library/${slug}/og.png${item.publishedVersion ? `?v=${item.publishedVersion}` : ''}`
  const minutes = coursePage?.course?.minutes
  const out = [
    ...(indexable ? [] : [NOINDEX]),
    presentationMeta({ description, author, 'twitter:card': 'summary_large_image', 'twitter:image': image, 'twitter:title': item.title }, 'name'),
    presentationMeta({
      'og:title': headTitle(item), 'og:description': description, 'og:type': 'website', 'og:url': `${app}/library/${slug}`,
      'og:site_name': 'Slatebox', 'og:locale': 'en_US', 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630',
      'og:image:alt': `${item.title}${minutes ? `, a ${minutes}-minute course` : ', a course'} on Slatebox`,
    }),
    `<link rel="canonical" href="${attr(courseCanonical(slug, { appOrigin: app, siteOrigin: indexable ? sitePageFor(item, siteOrigin) : null }))}">`,
  ]
  if (indexable && coursePage?.jsonLd) out.push(`<script type="application/ld+json">${jsonLdText(coursePage.jsonLd)}</script>`)
  return out.join('\n')
}

/** The app's own catalog pages (/courses, /courses/new and anything under them) are never indexed: the site's are. */
export function coursesAppHead(pathname) {
  const path = withoutTrailingSlashes(String(pathname ?? '').split('?')[0])
  return path === '/courses' || path.startsWith('/courses/') ? NOINDEX : ''
}

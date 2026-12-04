// The head of /library/<slug> for a share preview and a search engine (library spec §7.1): the published item's
// title, summary and author as og:* tags, beside presentationMeta's /present ones. The canonical URL is the
// marketing site's copy (https://slatebox.com/gallery/<slug>/), the one search engines index; a self-hosted
// install has no marketing site and names none. Anything not published is noindex and says nothing about itself.
//
// A course (public courses, 2026-12-03) has its own canonical page: slatebox.com/courses/<slug>/ on Slatebox Cloud (the
// site renders it from the app's courses.page), the app's own /library/<slug> on a self-hosted server. Its share picture
// is /library/<slug>/og.png. It is noindex unless it is indexable (public-catalog.mjs isIndexable: reviewed by Slatebox,
// or passing the automatic rule), and only then carries its Course JSON-LD. A course hidden while reports are checked is
// noindex and says nothing about itself.
import { presentationMeta } from '../common/presentationMeta.mjs'
import { courseAuthor, courseCanonical, isIndexable, isOpenCourse, jsonLdText } from '../../imports/api/common/learn/public-catalog.mjs'

export const LIBRARY_PATH = /^\/library\/([^/]+)$/

/** The slug a request path names, or null (/library, /library/mine and anything deeper are not an item page). */
export function librarySlugOf(pathname) {
  const match = LIBRARY_PATH.exec(String(pathname ?? '').split('?')[0].replace(/\/+$/, ''))
  if (!match) return null
  let slug
  try { slug = decodeURIComponent(match[1]) } catch { return null }
  return slug === 'mine' || !/^[a-z0-9-]{1,120}$/.test(slug) ? null : slug
}

const KIND_NAME = { component: 'Smart component', slate: 'Slate', presentation: 'Presentation', infographic: 'Infographic' }
// Kinds the marketing site has no copy of yet (its gallery is built from library.export's default kinds): their own page is canonical.
const APP_CANONICAL = new Set(['infographic'])

/**
 * The tags for an item page. `item` is the published row or null; `appOrigin` the app's address; `siteOrigin` the
 * marketing site's (null on a self-hosted install).
 */
export function libraryItemHead(item, { appOrigin, siteOrigin, infographicsOn = false, coursePage = null }) {
  if (!item || item.status !== 'published') return '<meta name="robots" content="noindex">'
  if (item.kind === 'course') return courseHead(item, { appOrigin, siteOrigin, coursePage })
  // Where infographics are off, an infographic item is not there at all.
  if (item.kind === 'infographic' && !infographicsOn) return '<meta name="robots" content="noindex">'
  const app = String(appOrigin || '').replace(/\/$/, '')
  const author = item.origin === 'builtin' ? 'Slatebox' : item.authorName || 'A Slatebox user'
  const title = `${item.title} · ${KIND_NAME[item.kind] ?? 'Library'} · Slatebox library`
  const description = item.summary || ''
  // (a public course not yet indexable has no gallery page on the site: its own page is the canonical one)
  const canonical = siteOrigin && !APP_CANONICAL.has(item.kind) ? `${String(siteOrigin).replace(/\/$/, '')}/gallery/${item.slug}/` : `${app}/library/${item.slug}`
  return [
    presentationMeta({ description, author }, 'name'),
    presentationMeta({
      'og:title': title, 'og:description': description, 'og:type': 'article', 'og:url': `${app}/library/${item.slug}`,
      'og:site_name': 'Slatebox', 'og:locale': 'en_US',
      ...(item.publishedAt && { 'article:published_time': new Date(item.publishedAt).toISOString() }),
    }),
    `<link rel="canonical" href="${canonical.replaceAll('"', '&quot;')}">`,
  ].join('\n')
}

const NOINDEX = '<meta name="robots" content="noindex">'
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
      'og:title': `${item.title} · Free course · Slatebox`, 'og:description': description, 'og:type': 'website', 'og:url': `${app}/library/${slug}`,
      'og:site_name': 'Slatebox', 'og:locale': 'en_US', 'og:image': image, 'og:image:width': '1200', 'og:image:height': '630',
      'og:image:alt': `${item.title}${minutes ? `, a ${minutes}-minute course` : ', a course'} on Slatebox`,
    }),
    `<link rel="canonical" href="${attr(courseCanonical(slug, { appOrigin: app, siteOrigin: indexable ? siteOrigin : null }))}">`,
  ]
  if (indexable && coursePage?.jsonLd) out.push(`<script type="application/ld+json">${jsonLdText(coursePage.jsonLd)}</script>`)
  return out.join('\n')
}

/** The app's own catalog pages (/courses, /courses/new and anything under them) are never indexed: the site's are. */
export function coursesAppHead(pathname) {
  const path = String(pathname ?? '').split('?')[0].replace(/\/+$/, '')
  return path === '/courses' || path.startsWith('/courses/') ? NOINDEX : ''
}

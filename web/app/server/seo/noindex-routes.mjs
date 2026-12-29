// Which app pages search engines and agents may list (agent surface audit 2026-12-14, C3 and E4).
//
// The app answered every page with one generic title and nothing that said "do not list this": a recipe's install
// page, a private slate's link and the profile page took slots in the agent search index for slatebox.com, and an
// address the app has no page for (/llms/courses.txt, /definitely-not-a-page) answered 200 with the app's page, a soft
// 404. Now:
//   - an app page that is not content (a slate that is not public, a recipe's install page, the profile, settings and
//     the drafts and personal lists) carries X-Robots-Tag: noindex, a header, so a crawler that runs no script sees it;
//   - an address no client route serves answers 404 with the same page (it still says "This page isn't here") and
//     <meta name="robots" content="noindex">;
//   - /new, /library and its items, a course's /library/<slug>/play and /courses keep what they had (/courses keeps
//     its own noindex: slatebox.com/courses/ is the page search engines list, server/library/item-meta.mjs).
//
// Search indexing 2026-12-21: /present/<id> answered every address, a private slate's and an unlisted one's included, with
// nothing that kept it out of search. It is listed now only when its deck was published as public on a public slate
// (page-heads.mjs listedDeck). And the addresses that only send a visitor on (/pro, /business, /workshops), that make a
// slate when opened (/new/<kind>) or that show nothing without an account (/classroom, a course's results) are noindex.
//
// KNOWN_ROUTES is the client router's paths (web/app/client/main.jsx and web/app/imports/ui/SBRoutes.jsx), in its
// own pattern syntax; scripts/noindex-routes.test.mjs reads both files and fails when a route is missing here, so a
// new page can never answer 404.
//
// MIT, runs without Meteor (scripts/noindex-routes.test.mjs); server/seo/noindex-meteor.js applies it to the app's page.

import { withoutTrailingSlashes } from '../../imports/api/common/trailing-slashes.mjs'

/** The client router's paths, from client/main.jsx and imports/ui/SBRoutes.jsx (catch-alls left out). */
export const KNOWN_ROUTES = Object.freeze([
  '/account-review',
  // client/main.jsx
  '/workshops', '/present/:slateShareId', '/s/:linkId/present', '/s/:linkId/copy', '/library/:slug/play', '/start', '/canvas/new', '/new/:creativeKind', '/new', '/draw',
  '/tips/:link', '/login/:email?', '/oauth/consent', '/device', '/team-move/join', '/team-move/results', '/sso/done', '/lti/done', '/lti/rejoin', '/lti/pick/:launchId',
  '/lti/class/:classId', '/c/*', '/c', '/classes/signed-in', '/schools/sign-in',
  // imports/ui/SBRoutes.jsx
  '/', '/team/invitation/:key', '/admin', '/admin/ai', '/admin/audit', '/admin/cloud-connect', '/admin/education', '/admin/email', '/admin/feedback',
  '/admin/growth', '/admin/installs', '/admin/library', '/admin/library/review/:itemId', '/admin/messages', '/admin/phones',
  '/admin/registration', '/admin/sign-in', '/admin/updates', '/ai/:prompt?', '/business',
  '/canvas/:id?/:nodeId?/:asEmbed?', '/classes', '/classroom', '/courses', '/courses/mine', '/courses/new', '/credits',
  '/education/verify', '/enroll-account/:token', '/i/:slug', '/infographics', '/integrations',
  '/integrations/slack/installed', '/integrations/zoom/installed', '/learn', '/library', '/library/:slug',
  '/library/:slug/results', '/library/:slug/slate', '/library/mine', '/library/more', '/link/:key', '/checking/:key',
  '/login-link/:token', '/map/:owner/:repo/copy', '/p/:accessKey', '/presentations', '/pro', '/profile', '/projects', '/projects/:projectId/:folderId?',
  '/recipes/install/:key', '/recipes/new', '/recover/:email?', '/reset-password/:token', '/schools', '/shared-links', '/signup',
  '/teach', '/team', '/team/audit',
  '/team/branding', // the old /team/branding redirects to Team settings > Branding (SBRoutes BrandingRedirect)
  '/team/settings', '/team/slates',
  '/trash', '/verify-email/:token', '/zoom/panel',
])

/**
 * Pages the app serves that no client route names: /plans stays the app's page for the engine's end-to-end specs
 * (server/seo/marketing-redirects.mjs NOINDEX_CANONICAL), and a marketing address is a 301 on Cloud before it gets here.
 */
export const SERVED_PAGES = Object.freeze(['/plans'])

// One route pattern as a regular expression: ':name' is one segment, ':name?' an optional one, '*' the rest.
const patternOf = (route) => {
  if (route === '/') return /^\/$/
  let source = ''
  for (const part of route.split('/').slice(1)) {
    if (part === '*') source += '(?:/.*)?'
    else if (part.startsWith(':')) source += part.endsWith('?') ? '(?:/[^/]+)?' : '/[^/]+'
    else source += '/' + part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(`^${source}$`)
}
const PATTERNS = [...KNOWN_ROUTES, ...SERVED_PAGES].map(patternOf)

/** The path without its query, hash or trailing slashes ('/' stays '/'). */
export function normalPath(path) {
  const bare = String(path ?? '').split(/[?#]/)[0]
  const trimmed = withoutTrailingSlashes(bare)
  return trimmed || '/'
}

/** Whether a client route (or a page the server serves) answers this path. */
export const isKnownAppPath = (path) => {
  const bare = normalPath(path)
  return PATTERNS.some((pattern) => pattern.test(bare))
}

/** Pages that are never content: personal, settings, drafts and sign-in steps (each path and everything under it). */
export const NOINDEX_PREFIXES = Object.freeze([
  '/recipes/install', '/recipes/new', '/profile', '/settings', '/teach', '/courses/new', '/courses/mine', '/library/mine',
  '/admin', '/team', '/trash', '/projects', '/credits', '/link', '/checking', '/login-link', '/reset-password', '/verify-email', '/account-review',
  '/tips', '/enroll-account', '/canvas/new',
  // a diagram carried in its link: the page has no content of its own
  '/draw',
  // sign-in and consent steps, invite and access-key links (a class code, a project's key), a person's own pages and
  // install callbacks, and /ai/<prompt> (a person's prompt in the address)
  '/oauth', '/device', '/sso', '/lti', '/recover', '/team-move', '/c', '/p', '/classes', '/education/verify',
  '/schools/sign-in', '/integrations', '/zoom', '/ai',
  // nothing to read: a payment or a sign-in, a new slate, a page that is empty without an account
  '/pro', '/business', '/workshops', '/classroom', '/library/more',
  // a link somebody shared is for whoever has it, and the list of them is a person's own
  '/s', '/shared-links',
])
// under a page that is listed: /new/<kind> makes a slate, /library/<slug>/results is one course's own learners
const NOINDEX_PATHS = Object.freeze([/^\/new\/./, /^\/library\/[^/]+\/results$/])

const underPrefix = (path, prefix) => path === prefix || path.startsWith(prefix + '/')

/** The slate id of a /canvas/<id>[/…] page, or null. */
export function canvasSlateId(path) {
  const parts = normalPath(path).split('/')
  if (parts[1] !== 'canvas' || !parts[2] || parts[2] === 'new') return null
  return /^[A-Za-z0-9_-]{1,80}$/.test(parts[2]) ? parts[2] : null
}

/** The slate id of a /present/<id> page, or null. */
export function presentSlateId(path) {
  const parts = normalPath(path).split('/')
  return parts[1] === 'present' && parts.length === 3 && /^[A-Za-z0-9_-]{1,80}$/.test(parts[2]) ? parts[2] : null
}

/**
 * What the app's page at this path tells search engines: { status, header, meta }. status is 404 for an address
 * no route serves (else null: the page's own); header is the X-Robots-Tag value or null; meta is a tag for the head
 * or ''. indexableSlate(id) answers whether a slate's page may be listed (a public slate, or a Living architecture
 * slate its owner let search engines list); it is asked only for a /canvas/<id> page. indexableDeck(id) answers the same
 * for /present/<id>. Either one failing, or not saying, keeps the page out.
 */
export async function pageRobots(path, { indexableSlate = async () => false, indexableDeck = async () => false } = {}) {
  const bare = normalPath(path)
  if (!isKnownAppPath(bare)) return { status: 404, header: 'noindex', meta: '<meta name="robots" content="noindex">' }
  if (NOINDEX_PREFIXES.some((prefix) => underPrefix(bare, prefix)) || NOINDEX_PATHS.some((pattern) => pattern.test(bare))) return { status: null, header: 'noindex', meta: '' }
  const slateId = canvasSlateId(bare)
  if (slateId) {
    const listed = await Promise.resolve(indexableSlate(slateId)).catch(() => false)
    return { status: null, header: listed ? null : 'noindex', meta: '' }
  }
  if (underPrefix(bare, '/present')) {
    const deckId = presentSlateId(bare)
    const listed = deckId ? await Promise.resolve().then(() => indexableDeck(deckId)).catch(() => false) : false
    return { status: null, header: listed === true ? null : 'noindex', meta: '' }
  }
  if (underPrefix(bare, '/canvas')) return { status: null, header: 'noindex', meta: '' }
  return { status: null, header: null, meta: '' }
}

// server-render 0.4.4 gives the path as sink.request.path (sink.request.url is only { query }).
const sinkPath = (sink) => {
  const { url } = sink.request || {}
  return sink.request?.path || (typeof url === 'string' ? url : url?.path || url?.pathname || '')
}

/** server-render's onPageLoad callback: the page's status, X-Robots-Tag and head tag from pageRobots. */
export const robotsOnPageLoad = ({ indexableSlate, indexableDeck, log = console.error } = {}) => async (sink) => {
  try {
    const robots = await pageRobots(sinkPath(sink), { indexableSlate, indexableDeck })
    if (robots.status) sink.setStatusCode(robots.status)
    if (robots.header) sink.setHeader('X-Robots-Tag', robots.header)
    if (robots.meta) sink.appendToHead(robots.meta)
  } catch (error) {
    log('[noindex]', error?.message)
  }
}

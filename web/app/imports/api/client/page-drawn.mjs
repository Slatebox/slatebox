// The hand-off from the server-rendered page to the app (public pages first paint, 2026-12-11). /library,
// /library/<slug> and /courses arrive with their words in the HTML, and a course's player (/library/<slug>/play) with its
// first stop (server/first-load/course-shell.mjs, 2026-12-13) (server/seo/library-crawl.mjs SSR_STYLE): that page
// is what a person reads while the app downloads, and it stays on screen until the app has drawn the same page itself,
// never only its shell or a loading skeleton. The page says so with markPageDrawn (sb-drawn on <html>, and CSS hides
// the server's page). The enterprise chunk waits for it too on these pages (first-load.mjs afterFirstSlate), so the
// page's own chunk never shares a slow link with it.
//
// A page that never says so (it failed, or the person went elsewhere) still hands off: handOffAfter marks it after
// `wait` ms, and leaving the first address marks it at once.
//
// MIT, no Meteor, no React (scripts/first-load.test.mjs).

export const DRAWN_CLASS = 'sb-drawn'
/** The app's own document title, as client/main.html has it (scripts/public-page-heads.test.mjs keeps them equal). */
export const APP_TITLE = 'Slatebox | The free, open-source team canvas with agents'
/** Its own description, the same way. */
export const APP_DESCRIPTION = 'Slatebox is a free, open-source team canvas. Map, plan and present together, and bring any agent in over MCP.'
/**
 * The person went elsewhere in the app: the first page's canonical address and description go with it, so a phone's
 * Share menu or a bookmark takes the page that is open.
 */
export function leaveServerHead(doc = globalThis.document) {
  for (const link of doc?.querySelectorAll?.('link[rel="canonical"]') ?? []) link.remove()
  doc?.querySelector?.('meta[name="description"]')?.setAttribute('content', APP_DESCRIPTION)
}
/**
 * The person went elsewhere in the app from a page the server titled (/new, /schools, a public slate): the tab gets
 * the app's title, unless the page they went to has named itself.
 */
export function leaveServerTitle(arrival, doc = globalThis.document) {
  if (doc && arrival && doc.title === arrival) doc.title = APP_TITLE
}
/** The course shell's id (server/first-load/course-shell.mjs: a course's first stop in the HTML of /library/<slug>/play). */
export const COURSE_SHELL_ID = 'sb-course'
/** Whether this page arrived with a course's first stop in it (the course player marks it drawn once its own stop is). */
export const hasCourseShell = (doc = globalThis.document) => Boolean(doc?.getElementById?.(COURSE_SHELL_ID))
/**
 * Whether this page arrived with the server's own page in it (#sb-ssr: /library, an item's page, /courses; #sb-course: a
 * course's player).
 */
export const hasServerPage = (doc = globalThis.document) => Boolean(doc?.getElementById?.('sb-ssr')) || hasCourseShell(doc)

const rootOf = (doc) => doc?.documentElement ?? null
/** Whether the app has drawn this page (or handed off another way). */
export const pageDrawn = (doc = globalThis.document) => Boolean(rootOf(doc)?.classList?.contains(DRAWN_CLASS))

/** The app has drawn its page: the server's page goes (CSS), and whatever waited for it may run. Idempotent. */
export function markPageDrawn(doc = globalThis.document) {
  const root = rootOf(doc)
  if (!root?.classList || root.classList.contains(DRAWN_CLASS)) return
  root.classList.add(DRAWN_CLASS)
}

/**
 * How long the safety net waits: 12 s, or on a course's player 30 s. A course slate is a large drawing (a phone at 4x took
 * 18 s to draw the whole of one, 2026-12-13): taking the first stop away at 12 s left the Slatebox mark in its place.
 */
export const HAND_OFF_MS = Object.freeze({ page: 12000, course: 30000 })

/**
 * The safety net: marks the page drawn after `wait` ms whatever happens. Returns a cancel.
 * @param {{ setTimeout: Function, clearTimeout: Function, document?: Document }} win
 */
export function handOffAfter(win, wait = hasCourseShell(win?.document) ? HAND_OFF_MS.course : HAND_OFF_MS.page) {
  const timer = win.setTimeout(() => markPageDrawn(win.document), wait)
  return () => win.clearTimeout(timer)
}


/**
 * The item's title as the server's page of /library/<slug> shows it (#sb-ssr h1), for the app's page to set in its
 * place while the item loads, or null: no server page, or one for another address (library item CLS, 2026-12-14). A
 * placeholder one line high under a title that wraps would move the page down when the item came.
 */
export function serverItemTitle(slug, doc = globalThis.document) {
  const page = doc?.getElementById?.('sb-ssr')
  const open = page?.querySelector?.('a.sb-ssr-open')?.getAttribute?.('href')
  if (!page || !open || !slug) return null
  let path = ''
  try { path = new URL(open, 'http://x').pathname } catch { return null }
  // its first action: Open a copy (/library/<slug>?copy=1), or a deck's Play or a course's run (/library/<slug>/play)
  const item = path.replace(/\/play$/, '')
  if (item !== `/library/${encodeURIComponent(slug)}` && item !== `/library/${slug}`) return null
  const title = page.querySelector?.('h1')?.textContent?.replace(/\s+/g, ' ').trim()
  return title || null
}

// The "Made with Slatebox" mark on what people share (owner, 2026-11-27; the loop, 2026-12-11): a small chip in a
// corner of every shared or public surface, never on the canvas someone edits. It reads "Made with Slatebox · Make your
// own" and opens /new?ref=made-with&from=<surface>, so a viewer who presses it lands on a new slate of their own and the
// growth funnel counts them under source 'made-with', campaign <surface> (growth.mjs sourceFromLocation). Pure: no Meteor.
//
// Where it shows (MADE_WITH_SURFACES, the `from` of its link):
// - share: a slate opened by someone outside the slate's team (a public or shared link);
// - embed: a slate or presentation drawn inside another site (always, whoever looks; the link opens the whole tab);
// - present: a published presentation (/present/:shareId, a library deck's /play);
// - follow: following someone else's live presentation;
// - library: a published library item (/library/:slug and its full view), a public page: shown to whoever opens it;
// - course: a library course played (/library/:slug/play), for everyone but its author;
// - certificate: a course certificate's public page (/verify/<id>), server-drawn;
// - room: Join by phone (/j), server-drawn.
//
// Slatebox Cloud always shows it. A self-hosted server shows it until its administrator hides it (Admin › Overview;
// owner decision 2026-12-11: as shipped 2026-11-27, so no install loses the mark silently). Its link goes to Slatebox Cloud's /new (MADE_WITH_CLOUD_ORIGIN): a self-hosted server's own /new is behind
// its sign-in, a dead end for someone outside that company. Never on a PDF or a print (no export policy
// puts it there: the chip is display: none in print, and the exports draw the slate alone).

export const MADE_WITH_TEXT = 'Made with Slatebox · Make your own'
export const MADE_WITH_LABEL = 'Made with Slatebox. Make your own slate.'
/** Where the chip leads: a new slate (the start page takes ref and from like any tagged link). */
export const MADE_WITH_PATH = '/new'
/** Where a self-hosted server's chip leads: Slatebox Cloud, where anyone can make their own. */
export const MADE_WITH_CLOUD_ORIGIN = 'https://app.slatebox.com'
export const MADE_WITH_REF = 'made-with'
export const MADE_WITH_SURFACES = Object.freeze(['share', 'embed', 'present', 'follow', 'library', 'course', 'certificate', 'room'])
// The systemSettings row a self-hosted server keeps the administrator's choice in ({ hidden: true } once hidden).
export const MADE_WITH_ROW = 'madeWithMark'

// What the admin card says (self-host only: no price, plan or payment words).
export const MADE_WITH_ADMIN = Object.freeze({
  title: 'Made with Slatebox mark',
  detail: 'A small "Made with Slatebox · Make your own" link in a corner of shared slates, embeds, presentations, library items, courses, certificates and Join by phone. It opens a new slate on Slatebox Cloud. It is never on a slate someone edits.',
  on: 'Shown on shared slates',
  off: 'Hidden on shared slates',
})

/** A surface as kept in the link and the funnel: a known one, else null. */
export const madeWithSurface = (value) => (typeof value === 'string' && MADE_WITH_SURFACES.includes(value) ? value : null)

/**
 * The chip's link, with where it was seen: /new?ref=made-with&from=<surface> (an unknown surface: 'share'). cloud: this
 * server is Slatebox Cloud (a path on it); else Slatebox Cloud's whole address (a self-hosted server's /new is private).
 */
export function madeWithHref(surface, { cloud = true } = {}) {
  const params = new URLSearchParams({ ref: MADE_WITH_REF, from: madeWithSurface(surface) || 'share' })
  return `${cloud ? '' : MADE_WITH_CLOUD_ORIGIN}${MADE_WITH_PATH}?${params.toString()}`
}

/** Whether this page is drawn inside another page's frame (an embed). A frame that hides its top counts as one. */
export function inFrame(win = globalThis.window) {
  if (!win) return false
  try {
    return win.self !== win.top
  } catch {
    return true
  }
}

/** Where the link opens: the whole tab from inside a frame (the frame is small and not ours), else a new tab. */
export const madeWithTarget = (framed) => (framed ? '_top' : '_blank')

/**
 * A link that leaves Slatebox's page for another of its pages (a presentation's "Create your own" end link): inside
 * another site's frame (slatebox.com's /enterprise/ embeds /library/self-host/play) it opens in the whole tab, never in
 * the small frame (posture 2026-12-11, edges B14); elsewhere it stays an ordinary link.
 */
export const frameLinkProps = (framed) => (framed ? { target: '_top', rel: 'noopener' } : {})

/**
 * Whether this server shows the mark at all. Cloud: always. A self-hosted server: unless its administrator hid it
 * (hidden === true). → { enabled, canHide }
 */
export function madeWithPolicy({ cloud = false, hidden = false } = {}) {
  if (cloud) return { enabled: true, canHide: false }
  return { enabled: hidden !== true, canHide: true }
}

/**
 * Whether one surface shows the mark to the person looking at it.
 * - enabled: this server's policy (madeWithPolicy);
 * - embedded: drawn inside another site (shown whoever looks);
 * - isOwner: the person made it (the slate's owner, the item's author, the presenter);
 * - sameTeam: the person is in the team the slate belongs to (their own team's canvas);
 * - inProject: the person is in the project the slate is in (slates.open inProject), whatever their team;
 * - editing: the person can change it here (an edit link, a joined workshop): never while they work on it;
 * - loading: who is looking is not known yet (signed in, their account not here): wait rather than flash it.
 * A shared or public surface shows it to everyone else who only views it, guests and other teams alike.
 */
export function showMadeWith({ enabled = true, surface, embedded = false, isOwner = false, sameTeam = false, inProject = false, editing = false, loading = false } = {}) {
  if (!enabled || editing || loading || !MADE_WITH_SURFACES.includes(surface)) return false
  if (embedded || surface === 'embed') return true
  return !isOwner && !sameTeam && !inProject
}

/** The surface a slate page is: an embed, or a slate opened from a share link. */
export const canvasSurface = ({ embedded = false } = {}) => (embedded ? 'embed' : 'share')

const escapeHtml = (value) => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

// A server-drawn embed (a self-hosted server's /embed/<shareId>): the mark in a slim strip of its own under
// the picture, so it covers none of it. Plain HTML and inline style (the page's CSP allows only those).
export const MADE_WITH_STRIP_PX = 28
export const MADE_WITH_STRIP_STYLE = `.sb-made-with{position:fixed;left:0;right:0;bottom:0;height:${MADE_WITH_STRIP_PX}px;display:flex;align-items:center;padding:0 10px;` +
  'box-sizing:border-box;font:500 12px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;background:#fffef8;border-top:1px solid rgba(25,60,47,.14)}' +
  '.sb-made-with a{color:#193c2f;text-decoration:none}.sb-made-with a:hover,.sb-made-with a:focus-visible{text-decoration:underline}' +
  '@media (prefers-color-scheme:dark){.sb-made-with{background:#121212;border-top-color:rgba(255,255,255,.16)}.sb-made-with a{color:#f4f1e8}}'

/**
 * The mark as a plain link for a server-drawn page (the embed strip, a certificate, Join by phone): this server's /new,
 * with the mark's words and accessible name. target: '_top' where the page is framed (an embed), else '_blank'. cloud:
 * as madeWithHref.
 */
export function madeWithLinkHtml(surface, { target = '_blank', cloud = true } = {}) {
  const from = madeWithSurface(surface) || 'share'
  return `<a href="${escapeHtml(madeWithHref(from, { cloud }))}" target="${target === '_top' ? '_top' : '_blank'}" rel="noopener" ` +
    `aria-label="${escapeHtml(MADE_WITH_LABEL)}" data-made-with="${escapeHtml(from)}">${escapeHtml(MADE_WITH_TEXT)}</a>`
}

/** The strip's HTML (a self-hosted server's /embed page, drawn in another site's frame): the link opens the whole tab, on Slatebox Cloud. */
export function madeWithStripHtml(surface) {
  return `<div class="sb-made-with">${madeWithLinkHtml(surface, { target: '_top', cloud: false })}</div>`
}

/**
 * The small Report at the strip's right end (server/slate-reports, off until its setting is on). It opens the
 * presentation in a tab of its own with the form up: nothing is typed inside another site's page. alone: with no mark
 * beside it, the strip is this one's.
 */
export function reportStripHtml(shareId, { alone = false } = {}) {
  return `<div class="sb-made-with" style="${alone ? 'justify-content:flex-end' : 'left:auto'}"><a href="/present/${encodeURIComponent(shareId)}?report=1" target="_blank" rel="noopener" aria-label="Report this slate">Report</a></div>`
}

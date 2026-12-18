// Living architecture, open to anyone with the link (owner 2026-12-02): the GitHub pages its
// Diagrams as code keeps link each view to its slate, and the architecture of a public repository
// opens read-only for anyone, signed in or not. The words and addresses both sides share: the
// server (enterprise/server/recipes/public-view.mjs, the companion pages), the canvas's viewer bar
// (imports/ui/components/ArchitectureViewerBar.jsx) and the growth funnel. Pure, browser-safe.
import { cleanLabel } from './growth.mjs'

/** The ref an architecture link carries, so the growth funnel counts who came from GitHub. */
export const ARCH_REF = 'github-arch'

/**
 * Who may open the architecture's slates by their link (the recipe's publicView setting):
 *   public-repos  anyone, for a repository GitHub says is public; a private one stays with the team (default)
 *   all           anyone, private repositories too (the owner's explicit choice)
 *   none          only the people the project is shared with
 */
export const PUBLIC_VIEW_MODES = Object.freeze(['public-repos', 'all', 'none'])
export const DEFAULT_PUBLIC_VIEW = 'public-repos'

/** The slates of one repository's architecture (by output role); the status, What changed and the service map never open this way. */
export const PUBLIC_ROLES = Object.freeze(['arch-context', 'arch-containers', 'arch-components', 'arch-data', 'arch-modules', 'api'])
/**
 * Living architecture: infrastructure's slates of one repository, which open the same way under the same
 * setting (owner 2026-12-06: match the code recipe): its overview, each cluster and How it ships. Its
 * status slate, the runtime map across repositories and the Drift board never open this way.
 */
export const INFRA_PUBLIC_ROLES = Object.freeze(['infra-overview', 'infra-cluster', 'infra-deploys'])

/** The setting as stored, or the default. */
export function publicViewMode(config) {
  const mode = config?.publicView
  return PUBLIC_VIEW_MODES.includes(mode) ? mode : DEFAULT_PUBLIC_VIEW
}

/**
 * Whether a repository's architecture opens for anyone with its link.
 *   mode        publicViewMode(config)
 *   isPrivate   what GitHub said at the last run: true, false, or null (not known yet: never open)
 */
export function repoOpensByLink(mode, isPrivate) {
  if (mode === 'none') return false
  if (mode === 'all') return isPrivate === true || isPrivate === false
  return isPrivate === false
}

/** A repository as a growth campaign label (owner.name, lower case), or null. */
export function campaignOfRepo(repo) {
  if (typeof repo !== 'string' || !/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(repo)) return null
  return cleanLabel(repo.replace('/', '.'))
}

/**
 * The address a GitHub page links a view's slate at: its own address, with ref=github-arch, and the
 * repository as the campaign when the repository is public (a private one's name never leaves the team).
 */
export function architectureSlateUrl(origin, shareId, { repo = null, isPublic = false } = {}) {
  if (typeof origin !== 'string' || !origin || typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return null
  const url = new URL(`/canvas/${shareId}`, origin)
  url.searchParams.set('ref', ARCH_REF)
  const campaign = isPublic ? campaignOfRepo(repo) : null
  if (campaign) url.searchParams.set('utm_campaign', campaign)
  return url.href
}

/** The words of the link on a GitHub page. */
export const OPEN_IN_SLATEBOX = 'Open in Slatebox ›'

// Where the viewer bar sits, from the window's foot, at every width (the server's bar, arch-bar-shell.mjs, and the app's,
// ArchitectureViewerBar.jsx). The canvas's corner row (Made with Slatebox, the presence pill, the zoom control) sits up to
// CORNER_ROW_TOP px over the foot on a first visit, when the cookie notice (56 px) is under it: measured on PROD
// /canvas/4a3f28d306 at 360-412 px wide, the presence pill's top at 106 px. At 72 px on a phone the bar covered "Made
// with Slatebox" and the pill (r20 walk, 2026-12-15); at 16 px on a 600-1000 px window its three rows reached them too.
// It is placed from the first paint, so nothing moves later (layout shift 0).
export const CORNER_ROW_TOP = 106
export const ARCH_BAR_BOTTOM = CORNER_ROW_TOP + 14
// From 600 px up the corner row stands higher: the cookie notice's room is 80 px there (main.css --sb-cookie-room), and
// the zoom pill (21 px over the canvas's foot, 34 px tall) and the presence pill reach 138 px over the window's foot
// (review 2026-12-17, local /canvas/4a3f28d306 at 1280 and 1550). The one-row bar (BalancedCard) is wider than the old
// wrapped one, and at 1280 its right end lay over the zoom pill's Fit and zoom-out buttons. It sits above that row.
export const CORNER_ROW_TOP_WIDE = 138
export const ARCH_BAR_BOTTOM_WIDE = CORNER_ROW_TOP_WIDE + 8
// The bar waits for the cookie notice (owner 2026-12-17: the notice first, the bar once it is answered; bottom-popups.mjs),
// and an answered notice gives its room back (main.css --sb-cookie-room goes to 0), so the corner row drops by that room.
// The bar keeps the same gap over the row either way: its lift over the window's foot with no notice, plus the notice's
// room while one is on the page (archBarBottom). With the notice, the same 120 / 146 px as above.
export const ARCH_BAR_LIFT = ARCH_BAR_BOTTOM - 56
export const ARCH_BAR_LIFT_WIDE = ARCH_BAR_BOTTOM_WIDE - 80
/** The bar's CSS bottom for a lift of `lift` px: over the corner row, with or without a cookie notice under it. */
export const archBarBottom = (lift) => `calc(${lift}px + var(--sb-cookie-room, 0px))`
// On a phone the zoom control is a column at the canvas's right edge (40 px wide, 12 px in), reaching up past the bar:
// the bar starts at the corner row's left edge and stops this far from the window's right, never over the column's
// zoom in and zoom out (review 2026-12-17: at 390 px the 366 px bar covered them), 12 px from it as from the left edge.
export const ARCH_BAR_PHONE_LEFT = 12
export const ARCH_BAR_PHONE_RIGHT = 64
// And it is compact there (owner 2026-12-17: one line plus an action, about 64 px at most): the repository's name (two
// short lines at most), "Make yours free" and the X in one row. "kept live by Slatebox" and "Try Slatebox free" are
// for wider windows (the header has Sign in on a phone).
export const ARCH_BAR_PHONE_MAX_HEIGHT = 64
// On a tablet (600 px up to the width the whole bar fits: its widest words, "Architecture of <repo>, kept live by
// Slatebox", "Make one for your repo (free)" and "Try Slatebox free", are about 790 px) the bar wrapped onto two lines
// (2026-12-18: 86 px at 768). There it is one row too: "kept live by Slatebox" goes, the name keeps one line (a long one
// ends in an ellipsis) and the buttons never wrap, so the row, the X and the padding stay balanced.
export const ARCH_BAR_TABLET_QUERY = '(min-width:600px) and (max-width:959.95px)'
/**
 * Where a signed-in person's bar sits (the app's alone: the server paints the bar only for someone signed out): above
 * the corner dock and Undo/Redo too (--sb-corner-reserve, CanvasCornerDock.jsx), which stand higher for an editor (a
 * phone's Undo/Redo column, the toolbar under the canvas, Listen to a call): at 390 px the bar lay under them.
 * `least`: a CSS length (archBarBottom).
 */
export const archBarEditorBottom = (least) => `max(${least}, calc(var(--sb-canvas-bottom, 0px) + var(--sb-corner-reserve, 67px) + 8px))`

/** The Markdown line a GitHub page shows its slate with. */
export function openInSlateboxLine(url) {
  if (typeof url !== 'string' || !/^https?:\/\/[^\s()]+$/.test(url)) return ''
  return `**[${OPEN_IN_SLATEBOX}](${url})** to click through the live diagram, drill in and present it.`
}

const SITE = 'https://slatebox.com'

/** The small footer every GitHub page ends with. */
export function pageFooter({ site = SITE } = {}) {
  const url = new URL('/', site)
  url.searchParams.set('ref', ARCH_REF)
  return `<sub>Diagrams kept by [Slatebox](${url.href}) Living architecture.</sub>`
}

/**
 * The viewer bar's words on a slate opened this way. Someone signed out never sees the team's name nor an
 * offer to join it (review 2026-12-06: the chip named the owning team to anyone with the link): only make
 * your own, or try Slatebox.
 */
export function viewerBarWords({ repo, teamName = null, signedOut = false }) {
  const head = `Architecture of ${repo || 'this repository'}`
  const tail = ', kept live by Slatebox'
  return {
    lead: head + tail,
    // the compact phone bar: the lead without its tail, and the short make
    head, tail,
    make: 'Make one for your repo (free)',
    makeShort: 'Make yours free',
    join: teamName && !signedOut ? `Request to join ${teamName}` : null,
    try: signedOut ? 'Try Slatebox free' : null,
  }
}

/**
 * What the bar says after this person pressed "Request to join" (never before: owner 2026-12-17, a standing "You are in
 * another team" on a slate the viewer only opened), by the request's answer: 'sent', or the refusal's code
 * (joinRequests.request: server/join-requests/core.mjs). → { kind, text, next?: { label, to } }: plain words and the
 * next step.
 */
export function joinRefusalWords(code, teamName = null) {
  const team = teamName || 'this team'
  switch (code) {
    case 'sent': return { kind: 'sent', text: `Request sent. ${teamName ? `${teamName}’s` : 'The team’s'} admins will answer it.` }
    case 'other-team': return { kind: 'other-team', text: `You’re already in a team. To join ${team}, leave yours first.`, next: { label: 'Open your team', to: '/team' } }
    case 'sso': return { kind: 'sso', text: `${teamName || 'This team'} signs in with its company single sign-on. Sign in that way to join.`, next: { label: 'Sign in', to: '/login' } }
    case 'denied': return { kind: 'denied', text: `${teamName || 'This team'} said no recently. You can ask again in a few days.` }
    case 'closed': return { kind: 'closed', text: `${teamName || 'This team'} doesn’t take requests. Ask someone on it to invite you.` }
    case 'member': return { kind: 'member', text: `You’re already in ${team}.` }
    case 'sign-in': return { kind: 'sign-in', text: 'Sign in to ask to join.', next: { label: 'Sign in', to: '/login' } }
    case 'limit': return { kind: 'limit', text: 'You’ve asked to join several teams today. Try again tomorrow.' }
    case 'busy': return { kind: 'busy', text: `${teamName || 'This team'} has many requests waiting. Try again later.` }
    default: return { kind: 'failed', text: 'Your request wasn’t sent. Try again in a moment.' }
  }
}

/**
 * architecturePublic.view's answer: the repository, its team and whether this person may ask to join it.
 * Signed out or a guest: no team, no join (the team's name never reaches someone without an account).
 *   org   { id, name } of the slate's team, or null
 *   user  { orgId, isAnonymous } or null
 *   join  joinRequests.state for a signed-in account, or null
 */
export function viewerBarAnswer({ repo, org = null, user = null, join = null }) {
  if (!user || user.isAnonymous) return { repo, team: null, join: null, member: false }
  return {
    repo,
    team: org && join && join !== 'closed' ? { id: org.id, name: org.name } : null,
    join,
    // the team's own people and the project's see the bar too, without the asks
    member: Boolean(user.orgId && org && user.orgId === org.id),
  }
}

/** The steps the growth funnel counts for these pages (side steps: growth.mjs ARCH_STEPS). */
export const ARCH_EVENTS = Object.freeze({ view: 'arch-view', make: 'arch-make', join: 'arch-join', requested: 'arch-join-requested' })

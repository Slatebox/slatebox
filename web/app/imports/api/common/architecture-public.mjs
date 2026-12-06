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

/** The viewer bar's words on a slate opened this way. */
export function viewerBarWords({ repo, teamName = null }) {
  return {
    lead: `Architecture of ${repo || 'this repository'}, kept live by Slatebox`,
    make: 'Make one for your repo (free)',
    join: teamName ? `Request to join ${teamName}` : null,
  }
}

/** The steps the growth funnel counts for these pages (side steps: growth.mjs ARCH_STEPS). */
export const ARCH_EVENTS = Object.freeze({ view: 'arch-view', make: 'arch-make', join: 'arch-join', requested: 'arch-join-requested' })

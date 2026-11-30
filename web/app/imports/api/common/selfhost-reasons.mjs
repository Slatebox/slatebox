// The header's Do more sheet on a self-hosted install (owner, 2026-11-30): the reasons a team lead
// has to do more with Slatebox, shown as two paths. MIT, read the same way by the browser and the
// tests (scripts/selfhost-reasons.test.mjs), without Meteor.
//
// Path 1, stay on this server: what this install can switch on today, in place. Every card here is
// true on a self-hosted server right now, with nothing from Slatebox Cloud: diagrams from code on
// every pull request, signed-off versions with public check pages, Slatebox Live on the server's own
// speech and model keys, recipes on schedules and webhooks, single sign-on, SCIM and the activity log,
// the MCP server, a one-click private GitHub App. (Nothing a self-hosted server could add by
// connecting to Slatebox Cloud's services exists yet, so the sheet offers none.)
// Path 2, move to Slatebox Cloud: everything in path 1, plus only what is true on Cloud today and is
// not on this server (no speech or model keys, Slatebox's registered vendor apps, calls with no Daily
// account, nothing to run). The move itself is MoveToCloudPanel.
//
// OFF BY DEFAULT (2026-11-30). The sheet and its hints show only where settings.public.selfhostDoMore
// is true. The owner has not decided on them: "upgrade" means adding enterprise features to this
// install in place, which is not built yet, and the slatebox.com page the sheet links to
// (SITE_URL) is not live. With the flag off (every install today) the header is Move to Cloud as it
// was (selfhost-options.mjs cloudMoveOffer, MoveToCloudPanel) and nothing links to SITE_URL.
//
// Self-host copy never names a price or a payment (owner rules): what anything costs on Cloud is on
// slatebox.com, linked from the sheet. Who sees the sheet is who sees Move to Cloud (cloudMoveOffer):
// this server's administrator only, never on Cloud.
import { cloudMoveOffer, MOVED_LABEL, moveLabel } from './selfhost-options.mjs'

/** The header button's name on a self-hosted install, before a move. */
export const DO_MORE_LABEL = 'Do more'
/** Its name for screen readers (and on a phone, where it is an icon). */
export const DO_MORE_ARIA = 'Do more with Slatebox'

/** The header button's name for this status: On Slatebox Cloud once the team has moved. */
export const headerLabel = (status) => (status?.movedSaved || status?.move?.state === 'moved' ? MOVED_LABEL : DO_MORE_LABEL)
/** Once the team has moved, the header opens the move panel itself (its banner switch), not the sheet. */
export const headerOpens = (status) => (headerLabel(status) === MOVED_LABEL ? 'move' : 'sheet')

/** The switch for the sheet and its hints: settings.public.selfhostDoMore, off unless exactly true. */
export const doMoreOn = (settings) => settings?.public?.selfhostDoMore === true

/**
 * Who sees the sheet and its hints: with the switch on, this server's administrator, never on Cloud
 * (the same rule as Move to Cloud). With it off, nobody.
 */
export const reasonsOffer = (who) => doMoreOn(who?.settings) && cloudMoveOffer(who).show === 'move'

/**
 * What the header's button is for this install and status (who sees it at all is cloudMoveOffer):
 *   switch off: Move to Cloud (On Slatebox Cloud after a move), opening the move panel, as before the sheet;
 *   switch on:  Do more, opening the sheet (On Slatebox Cloud after a move, opening the move panel).
 * @returns {{ label: string, aria: string, icon: 'upload'|'rocket'|'cloud-done', opens: 'panel'|'sheet'|'move' }}
 */
export function headerEntry({ settings, status }) {
  if (!doMoreOn(settings)) {
    const label = moveLabel(status)
    return { label, aria: label, icon: 'upload', opens: 'panel' }
  }
  const label = headerLabel(status)
  const moved = headerOpens(status) === 'move'
  return { label, aria: moved ? label : DO_MORE_ARIA, icon: moved ? 'cloud-done' : 'rocket', opens: moved ? 'move' : 'sheet' }
}

export const SHEET_TITLE = 'Make Slatebox work for the whole team'
export const SHEET_LEAD = 'Two ways forward. Stay on this server and switch these on today, or move your team to Slatebox Cloud and get all of it with nothing to run.'

// Where "See it" links go on slatebox.com (each is a page there today).
const SITE = 'https://slatebox.com'
/** The page for self-hosted teams on slatebox.com: both paths side by side, and the link to what Cloud costs. */
export const SITE_URL = `${SITE}/enterprise/more/`
export const SITE_LABEL = 'See both side by side on slatebox.com'

export const PATH_HERE = Object.freeze({
  id: 'here',
  title: 'Stay on this server',
  lead: 'Switch these on today. They run here, on your own server and keys.',
})

export const PATH_CLOUD = Object.freeze({
  id: 'cloud',
  title: 'Move to Slatebox Cloud',
  lead: 'Everything above, plus what only Slatebox Cloud can do for you.',
  action: 'Move your team',
})

// The three reasons the owner picked (2026-11-30), first and large. Each: icon (a name the sheet maps
// to an icon), title, proof (two short lines), see (where it is: an app path or a slatebox.com page),
// and cloud (the one thing Slatebox Cloud adds to it, said once under the card).
export const LEAD_REASONS = Object.freeze([
  Object.freeze({
    id: 'audit',
    icon: 'verified',
    title: 'Audit-ready architecture, on autopilot',
    proof: 'Diagrams built from your code, redrawn on every pull request by the Slatebox GitHub Action. Signed-off versions get a public page anyone can check.',
    see: Object.freeze({ label: 'See it', href: `${SITE}/recipes/architecture-diagram-from-code/` }),
  }),
  Object.freeze({
    id: 'meetings',
    icon: 'meeting',
    title: 'Every meeting becomes a living plan',
    proof: 'Slatebox Live listens to a call and turns decisions and actions into notes on a slate. Recipes send them on to Linear and Slack once you add those apps.',
    see: Object.freeze({ label: 'Set it up', to: '/admin#live' }),
    cloud: 'On a Slatebox Cloud plan, Live needs no speech or model keys.',
  }),
  Object.freeze({
    id: 'workforce',
    icon: 'agents',
    title: 'Your own agent workforce',
    proof: 'Recipes your team builds run on schedules and webhooks for everyone, within budgets you set. Single sign-on, SCIM and the activity log keep them governed.',
    see: Object.freeze({ label: 'Switch it on', to: '/admin#recipes' }),
  }),
])

// Every other reason that is true on this server today, ranked by what a team lead cares about most.
export const MORE_HERE = Object.freeze([
  Object.freeze({
    id: 'sso',
    icon: 'lock',
    title: 'Single sign-on, SCIM and an activity log',
    proof: 'Entra ID, Okta, Google Workspace or any SAML or OpenID Connect provider. Keycloak comes built in for LDAP and Active Directory.',
    see: Object.freeze({ label: 'See it', href: 'https://docs.slatebox.com/installation/single-sign-on/' }),
  }),
  Object.freeze({
    id: 'agents',
    icon: 'hub',
    title: 'Your agents on the canvas',
    proof: 'Claude, ChatGPT and Cursor read and edit slates through this server\'s MCP server, CLI and API.',
    see: Object.freeze({ label: 'See it', href: 'https://docs.slatebox.com/developers/slateboxapi/mcp/' }),
  }),
  Object.freeze({
    id: 'github',
    icon: 'code',
    title: 'GitHub in one click',
    proof: 'Make this server\'s own private GitHub App from one page, then let recipes keep diagrams in step with your repos.',
    see: Object.freeze({ label: 'Set it up', to: '/admin/ai' }),
  }),
  Object.freeze({
    id: 'integrations',
    icon: 'apps',
    title: 'Integrations and any MCP server',
    proof: 'The same gallery as Slatebox Cloud: Linear, Notion, Jira, Sentry and more, plus any MCP server your team uses.',
    see: Object.freeze({ label: 'See it', to: '/integrations' }),
  }),
])

// What Slatebox Cloud adds on top, ranked. Only what is true on Cloud today and is not on this server.
// Live, the agent and calls come with a Slatebox Cloud plan there (enterprise/server/live/entitlement.mjs
// liveAccess, server/metering), so their cards say "on a Slatebox Cloud plan" and name no price: what
// each plan includes is on slatebox.com. The tests tie each card to the code that makes it true.
export const CLOUD_ADDS = Object.freeze([
  Object.freeze({
    id: 'nokeys',
    icon: 'key',
    title: 'Live and the agent with no keys',
    proof: 'On a Slatebox Cloud plan, Slatebox supplies the speech and models for Live and the agent. No keys to store or rotate.',
    plan: true,
  }),
  Object.freeze({
    id: 'apps',
    icon: 'apps',
    title: 'Slatebox\'s registered apps',
    proof: 'Slatebox registers the apps that Slack, Google and other services require, so people connect in one click. Here, you register each one yourself.',
  }),
  Object.freeze({
    id: 'calls',
    icon: 'call',
    title: 'Calls with no Daily account',
    proof: 'Voice and video huddles on any slate on a Slatebox Cloud plan, with no Daily account of your own.',
    plan: true,
  }),
  Object.freeze({
    id: 'noops',
    icon: 'cloud',
    title: 'Nothing to run, update or back up',
    proof: 'We keep it running, patched and backed up. Same slates, same people.',
  }),
])

/** How many "more" cards show before Show all. */
export const MORE_SHOWN = 2
export const SHOW_ALL = 'Show all'

/** The honest footnote: what this server already has, free. */
export const ALREADY_FREE = 'Already yours here, free: every canvas feature, integrations, single sign-on, the MCP server, the CLI and the API. What each Slatebox Cloud option includes is on slatebox.com.'

// ------------------------------------------------------------------ the hints where a reason comes up

// One line where a lead reason naturally comes up and says something new there (beside signed-off
// versions and Admin › Listening to calls; none on Admin › Recipes, which already shows it), for this
// server's administrator. Each opens the
// sheet on its reason; each can be dismissed, and stays dismissed for that administrator.
export const HINTS = Object.freeze({
  audit: Object.freeze({ text: 'Signed-off versions are one part of audit-ready architecture: diagrams from your code can redraw on every pull request too.', action: 'See how' }),
  meetings: Object.freeze({ text: 'Live runs here on this server\'s own speech and model keys. On a Slatebox Cloud plan it needs none.', action: 'See both ways' }),
})

/** The storage key that remembers one administrator's dismissal of one hint. */
export const hintKey = (userId, reason) => `slatebox.selfhost-hint.${reason}.${userId}`

/**
 * Whether a hint shows: for this server's administrator only, a known reason, and not dismissed.
 * @param {{ settings: object, signedIn: boolean, serverAdmin: boolean|null, userId: string|null, reason: string, storage: { getItem(key: string): string|null } }} who
 */
export function hintShows({ settings, signedIn, serverAdmin, userId, reason, storage }) {
  if (!HINTS[reason] || !userId) return false
  if (!reasonsOffer({ settings, signedIn, serverAdmin })) return false
  try {
    return storage?.getItem(hintKey(userId, reason)) !== 'dismissed'
  } catch {
    return true
  }
}

/** Remembers that this administrator dismissed this hint (private browsing may refuse: shown again next visit). */
export function dismissHint({ userId, reason, storage }) {
  try { storage?.setItem(hintKey(userId, reason), 'dismissed') } catch { /* shown again next visit */ }
}

/** Every reason the sheet can open on (a hint's focus). */
export const REASON_IDS = Object.freeze([...LEAD_REASONS, ...MORE_HERE, ...CLOUD_ADDS].map((r) => r.id))

/** Every string a person reads in the sheet and its hints (for the copy rules in the tests). */
export function shownWords() {
  const cards = [...LEAD_REASONS, ...MORE_HERE, ...CLOUD_ADDS].flatMap((r) => [r.title, r.proof, r.see?.label, r.cloud].filter(Boolean))
  return [DO_MORE_LABEL, DO_MORE_ARIA, SHEET_TITLE, SHEET_LEAD, SITE_LABEL, PATH_HERE.title, PATH_HERE.lead, PATH_CLOUD.title, PATH_CLOUD.lead, PATH_CLOUD.action, SHOW_ALL, ALREADY_FREE, ...cards, ...Object.values(HINTS).flatMap((h) => [h.text, h.action])]
}

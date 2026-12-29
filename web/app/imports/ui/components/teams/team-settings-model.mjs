// Team settings (/team/settings): which sections a person sees, the rule for a team name and what
// deleting the team does, as plain data. Pure, so the page and scripts/team-settings.test.mjs run
// the same code. Every section is backed by something real: a server method, a collection field
// or a page. Nothing here invents a setting.

import { signInAfterWords } from '../../../api/common/sign-in-after.mjs'

// The sections, in the order the left list shows them.
export const SECTIONS = Object.freeze([
  { id: 'general', label: 'General' },
  { id: 'members', label: 'Members & roles' },
  { id: 'security', label: 'Sign-in & security' },
  { id: 'billing', label: 'Plan & billing' },
  { id: 'ai', label: 'Agents & AI' },
  { id: 'branding', label: 'Branding' },
  { id: 'data', label: 'Data' },
  { id: 'activity', label: 'Activity log' },
  { id: 'danger', label: 'Danger zone' },
])

/**
 * The sections this person sees.
 *   inTeam     the person belongs to a team (users.orgId)
 *   admin      the team admin claim (permissions: claimId admin)
 *   owner      users.isOrgOwner
 *   billing    Slatebox Business is sold here (payments.cloud) or the server has a meter (team balance)
 * Members read General, Members & roles, Plan & billing and Branding (the brand kit, read-only: as
 * on the old /team/branding page, everyone in the team sees it and only admins change it); admins
 * change them and also see Sign-in & security (single sign-on and SCIM, teamSso.* and teamScim.*),
 * Agents & AI, Data (team.export is admin-only) and the Activity log (audit.list is for the owner
 * and admins). The danger
 * zone is for admins: only the owner can delete, and an admin who is not is told who can.
 */
export function teamSettingsSections({ inTeam, admin, owner, billing }) {
  if (!inTeam) return []
  const show = {
    general: true,
    members: true,
    security: Boolean(admin),
    billing: Boolean(billing),
    ai: Boolean(admin),
    branding: true,
    data: Boolean(admin),
    activity: Boolean(admin || owner),
    danger: Boolean(admin || owner),
  }
  return SECTIONS.filter((s) => show[s.id])
}

// The brand kit's place (Team settings > Branding) and where /team/branding sends a link: branding-path.mjs, which the
// app's routes read in the first load without the rest of this model (perf/eager-headroom-1218).
export { BRANDING_SECTION_PATH, brandingRedirectPath } from './branding-path.mjs'

/** The section to open: the one asked for when this person sees it, else the first. */
export function pickSection(sections, asked) {
  return sections.find((s) => s.id === asked)?.id ?? sections[0]?.id ?? null
}

// The same characters the page always accepted (letters, digits, underscores, inner spaces and
// dashes), and the 120-character cap organizations.create uses.
const NAME_CHARS = /^[_A-Za-z0-9]*((-|\s)*[_A-Za-z0-9])*$/
export const TEAM_NAME_MAX = 120

/** null when the name can be saved, else what to fix. */
export function teamNameProblem(name, noun = 'team') {
  const value = name ?? ''
  if (!value.trim()) return `Give the ${noun} a name.`
  if (value.length > TEAM_NAME_MAX) return `Keep the name under ${TEAM_NAME_MAX} characters.`
  if (value !== value.trim()) return 'The name cannot start or end with a space.'
  if (!NAME_CHARS.test(value)) return 'Use letters, numbers, spaces, dashes and underscores only.'
  return null
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

/**
 * What the danger zone says and allows, from organizations.getCancellationImplications and who
 * is asking. organizations.delete removes the team only when no other member is left, and with it
 * the owner's slates in the team; the team's balance is refunded and Business ends first, and if
 * either fails nothing is removed. The owner's account always stays (server/methods/organizations.js
 * deleteTeamOnly): it goes only by Delete account in Profile, once they are in no team.
 * implications.ends says which of those apply (the server runs the delete's own checks), so the
 * dialog never claims a balance or Business the team does not have.
 *   → { state: 'loading' | 'failed' | 'not-owner' | 'members-left' | 'deleting' | 'ready', lines, ... }
 */
// A teacher's own classes nobody else runs end with their account (server/roster/service.mjs teacherGone)
export const CLASSES_END = 'Your classes end too: your students\' class accounts and their names are deleted 30 days after they leave the class. A slate a student owns is deleted for everyone then, also the notes classmates added and the presentations made from it.'

export function deleteTeamState({ implications, failed = false, owner, teamName, noun = 'team', people = 'members' }) {
  if (!implications) return failed ? { state: 'failed', lines: [] } : { state: 'loading', lines: [] }
  if (!owner) {
    const who = implications.orgOwner
    const named = who ? `${who.name || 'the owner'}${who.email ? ` (${who.email})` : ''}` : 'the person who made it'
    return { state: 'not-owner', lines: [`Only the ${noun}'s owner, ${named}, can delete ${teamName}.`] }
  }
  if (implications.otherUsers > 0 || implications.otherSlates > 0) {
    const slates = implications.otherSlates > 0 ? `, with ${count(implications.otherSlates, 'slate', 'slates')} between them` : ''
    return {
      state: 'members-left',
      lines: [
        `${teamName} still has ${count(implications.otherUsers, `other ${people.replace(/s$/, '')}`, `other ${people}`)}${slates}.`,
        `Remove them on the ${noun} page first. Then you can delete the ${noun} here.`,
        ...(implications.openClasses > 0 ? ['Students of your classes count too. They leave when you end their class, on the Classes page.'] : []),
      ],
      classes: implications.openClasses > 0,
    }
  }
  // an earlier press is still at it: nothing to press, the page asks again until the team is gone
  if (implications.deletion === 'running') return { state: 'deleting', lines: [`Deleting ${teamName}…`] }
  const mine = implications.mySlates ?? 0
  const outside = implications.myOtherSlates ?? 0
  const teams = implications.otherTeams ?? 0
  const ends = implications.ends ?? {}
  const first = []
  if (ends.balance) first.push(`Money left in the ${noun} balance goes back to the card it was paid with.`)
  if (ends.business) first.push(`Slatebox Business for the ${noun} ends at once, with no refund for the current period.`)
  const keptSlates = outside > 0 ? `, with your ${count(outside, 'slate', 'slates')} outside the ${noun}` : ''
  return {
    state: 'ready',
    removed: [`The ${noun} ${teamName}.`, mine > 0 ? `Your ${count(mine, 'slate', 'slates')} in it, private ones too, with the presentations made from ${mine === 1 ? 'it' : 'them'}.` : 'None of your slates: you have none in it.'],
    kept: teams > 0
      ? `Your account and your ${count(teams, `other ${noun}`, `other ${noun}s`)} stay as they are${keptSlates}.`
      : `Your account stays${keptSlates}, and you are in no ${noun} afterwards.`,
    // where the account goes too, if they want that: Profile's Delete account, which works once they are in no team
    account: teams > 0
      ? `To delete your account too, leave or delete your other ${teams === 1 ? noun : `${noun}s`} first, then choose Delete account in Profile.`
      : 'To delete your account too, choose Delete account in Profile afterwards.',
    // the team's own single sign-on ends with it: the one way left that works for everybody is a link to their address
    signIn: implications.signOn ? `You sign in with the ${noun}'s single sign-on, which ends with it. ${signInAfterWords(implications.signInAfter)}` : null,
    first,
    lines: implications.deletion === 'unfinished'
      ? [`Deleting ${teamName} was not finished, and part of it may be gone already. Delete it again to finish.`]
      : [`No other ${people} or their slates are left, so you can delete the ${noun}. This cannot be undone.`],
    // (after one that stopped part way, something may be gone already: no such promise)
    safety: first.length && implications.deletion !== 'unfinished' ? 'If any of this fails, nothing is removed.' : null,
  }
}

/** The intro under the page title, naming only the sections this person sees. */
export function settingsIntro(sections, teamName) {
  const words = { general: 'its name', members: 'people', security: 'sign-in', billing: 'plan', ai: 'agents and models', branding: 'brand kit', data: 'data', activity: 'activity log' }
  const parts = sections.map((s) => words[s.id]).filter(Boolean)
  if (!teamName || parts.length === 0) return null
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
  return `Everything about ${teamName} in one place: ${list}.`
}

/** The typed confirmation: the exact team name, ignoring spaces around it. */
export const confirmsName = (typed, teamName) => Boolean(teamName) && (typed ?? '').trim() === teamName.trim()

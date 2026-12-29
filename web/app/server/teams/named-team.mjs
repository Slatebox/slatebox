// An action for "the team" names that team. A person can be in several teams and change the current one in another
// tab, so what moves a team's money, gives someone a right or makes a key is asked for one team by id: the one the
// page shows, or the one a token was made in. It goes ahead only while that is still the person's current team.
// Naming no team is refused too. A person in no team is named as null.
//
// scripts/named-team.table.mjs lists every method that acts on the current team, and whether it names it.
import { problem } from '../actions/errors.mjs'

export const TEAM_SWITCHED = 'You switched to another team. Close this and open the team page again.'
// the same, on a page that is not the team's (the profile, a sign-in someone approves)
export const TEAM_SWITCHED_HERE = 'You switched to another team. Load this page again.'
export const TEAM_NOT_NAMED = 'Slatebox was updated while this page was open. Load the page again, then try once more.'
export const TOKEN_OTHER_TEAM = 'This token was not made in the team you are in now. Make a new token in this team (Profile → Developer), then try again.'

/**
 * What a token made while its person was in no team is told where an action is for the team they are in now. app: an
 * outside app's connection, which Profile → Developer can allow for that team; connected: another one that signed in.
 * team: its name, said to nobody but somebody in it. why: the rule of the team that keeps it from being allowed.
 */
export function noTeamYet({ app = false, connected = app, team = null, why = null } = {}) {
  const [what, name] = [connected ? 'connection' : 'token', team || 'your team']
  const next = why || (app ? `Allow it for ${name} in Profile → Developer.`
    : connected ? 'Connect it again to use it there.' : 'Make a new token in this team (Profile → Developer).')
  return `This ${what} was made before you joined ${name}, so it can't do this there. ${next}`
}

/**
 * What a token is told while its person has another team open. It never says that another one is: the team's admins may
 * read what its agents were told.
 */
export function waitsForTeam({ connected = false, team = null } = {}) {
  const name = team || 'the team it was made in'
  return `This ${connected ? 'connection' : 'token'} works in ${name}. Open ${team || 'that team'} in Slatebox, then ask again.`
}

/**
 * current: the person's current team (users.orgId) as the caller has just read it: the action goes on with that same
 * read. named: the team the caller named; undefined when it named none. → the team, or null for a person in no team.
 * Throws refuse(code, message) otherwise. here: the page is not the team's.
 */
export function namedTeam(current, named, { refuse = (code, message) => problem(409, code, message), here = false } = {}) {
  if (named === undefined) throw refuse('team_not_named', TEAM_NOT_NAMED)
  if ((named || null) !== (current || null)) throw refuse('team_switched', here ? TEAM_SWITCHED_HERE : TEAM_SWITCHED)
  return current || null
}

/**
 * The same for a registry action (server/actions). The page names the team beside the input ({ teamId }, ctx.teamId);
 * Ask Slatebox and the drawing pane run theirs as the page's session, which says it (exec/conversation.mjs
 * sessionPrincipal); a token names the team it was made in (principal.teamId), so nobody sends it one.
 */
export function namedTeamOf(principal, ctx, current, { here = false } = {}) {
  if (!principal?.tokenId) return namedTeam(current, ctx?.teamId, { here })
  if (String(principal.tokenId).startsWith('session:')) return namedTeam(current, principal.teamId, { here })
  if (principal.teamId === undefined || (principal.teamId || null) !== (current || null)) {
    if (principal.teamId || !current) throw problem(409, 'team_switched', TOKEN_OTHER_TEAM)
    const kind = { app: Boolean(principal.updateAccess), connected: principal.oauth === true }
    // (the registry says it with the team's name and rule: actions/registry.mjs)
    throw Object.assign(problem(409, 'team_switched', noTeamYet(kind)), { inTeam: { orgId: current, say: (team) => noTeamYet({ ...kind, ...team }) } })
  }
  return current || null
}

// Said to someone who is in the team they named, whose token is another team's.
export const TOKEN_NOT_THIS_TEAM = 'This token was not made in that team. Make a new token there (Profile → Developer), then try again.'

/**
 * Whether a caller may use the person's rights in the team orgId, for what names its team in the input and reads the
 * person's rights there (a team's learning): a token does only in the team it was made in, whichever others its person is
 * an admin of. The page, and what Slatebox runs itself for the person (its ids have a kind: 'session:…', 'chat:…'), do.
 */
export const actsForTeam = (principal, orgId) => !principal?.tokenId || String(principal.tokenId).includes(':') || Boolean(orgId && principal.teamId === orgId)

/**
 * For a service that reads the person itself: the check it runs on that read (its inTeam), so what it changes is the
 * team the check saw. everyTeam: the check of a call that names nothing to change (a read, a test of the service alone).
 */
export const inTeamOf = (principal, ctx, options) => (current) => namedTeamOf(principal, ctx, current, options)
export const everyTeam = (current) => current || null

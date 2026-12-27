/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax */
// "Turn on" in Admin, for a turned-off account of a self-hosted server without a company directory. Pure over the store
// given (scripts/turn-on-account.test.mjs); the rule and the words are imports/api/common/turned-off-account.mjs.
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { shownName } from '../../imports/api/common/person-name.mjs'
import { WHY_NOT, turnOnRule, turnOnWords, turnedOffBy } from '../../imports/api/common/turned-off-account.mjs'
import { enableModifier } from '../scim/deprovision.mjs'
import { activeMemberships } from './memberships.mjs'

const facts = (user) => ({
  off: user?.isDisabled === true,
  student: isStudentAccount(user),
  person: Boolean(user) && user.isAnonymous !== true && !user.handedOverTo && !user.rosterHolder,
})
const teamsOf = (user) => activeMemberships(user).map((m) => m.orgId)
// whose directory turned it off: the team it is linked to, or the one it is still in (nobody in another team is turned off)
const directoryTeamOf = (user) => user.scim?.orgId || (teamsOf(user).length === 1 ? teamsOf(user)[0] : null)

/**
 * store: { user(id), userByEmail(address), turnedOff(limit) → users, directoryTeams() → ids of the teams with a directory
 * connected, teamNames(ids) → { id: name }, handedOver(ids) → Set of the ids some of whose slates went to somebody
 * else, turnOn(id, modifier, session) → boolean (the account was still turned off), rejoining(userId, orgId), intoTeam(orgId,
 * write) → write(session)'s answer, or null while that team is being deleted (teams/store.js),
 * membersChanged(orgId), record(entry) }.
 * refuse(code, words) makes the error to throw; isAdmin(userId): this server's administrator.
 */
export function createTurnOnAccount({ store, isAdmin, selfHosted, refuse }) {
  /** For the people an administrator looks at: Map id → { canTurnOn, why, words }, turned-off ones only. */
  async function shown(users) {
    const off = selfHosted() ? users.filter((user) => user?.isDisabled === true) : []
    if (!off.length) return new Map()
    const directories = await store.directoryTeams()
    const names = await store.teamNames([...new Set(off.flatMap((user) => [...teamsOf(user), directoryTeamOf(user)]).filter(Boolean))])
    const handedOver = await store.handedOver(off.map((user) => user._id))
    return new Map(off.map((user) => {
      const { canTurnOn, why } = turnOnRule(facts(user), { selfHosted: true, directoryConnected: directories.length > 0 })
      if (canTurnOn) {
        // (one that is gone by now is not a team they are back in)
        const teams = teamsOf(user).filter((id) => id in names).map((id) => names[id] || 'their team')
        return [user._id, { canTurnOn, why, words: turnOnWords(teams, { handedOver: handedOver.has(user._id) }) }]
      }
      // named only while that team's own directory is there to turn it on again
      const team = why === 'directory' && directories.includes(directoryTeamOf(user)) ? names[directoryTeamOf(user)] : null
      return [user._id, { canTurnOn, why, words: team ? `${turnedOffBy(team)} Turn it on again there.` : WHY_NOT[why] }]
    }))
  }

  /** Turned-off accounts for an administrator: { accounts: [{ userId, name, email, canTurnOn, words }] }. */
  async function list(by, { limit = 100 } = {}) {
    if (!by || !(await isAdmin(by))) throw refuse('forbidden', 'Only an administrator of this server can see turned-off accounts.')
    const users = selfHosted() ? await store.turnedOff(limit) : []
    const about = await shown(users)
    return {
      accounts: users.filter((user) => about.has(user._id)).map((user) => ({
        userId: user._id,
        name: shownName(user),
        email: user.emails?.[0]?.address || '',
        canTurnOn: about.get(user._id).canTurnOn,
        words: about.get(user._id).words,
      })),
    }
  }

  /** Turns the account on. Everything is read again here, whatever a page showed. */
  async function turnOn(by, { userId, email } = {}) {
    if (!by || !(await isAdmin(by))) throw refuse('forbidden', 'Only an administrator of this server can turn an account on.')
    if (!selfHosted()) throw refuse('not_available', 'Accounts are turned on here on a self-hosted server only.')
    if (Boolean(userId) === Boolean(email)) throw refuse('invalid_request', 'Name the account by userId or by email, one of the two.')
    const user = userId ? await store.user(userId) : await store.userByEmail(email)
    if (!user) throw refuse('not_found', 'There is no such account.')
    if (user.isDisabled !== true) throw refuse('not_off', 'This account is not turned off.')
    const now = (await shown([user])).get(user._id)
    if (!now?.canTurnOn) throw refuse('not_allowed', now?.words || 'This account cannot be turned on here.')
    const names = await store.teamNames(teamsOf(user))
    const teams = teamsOf(user).filter((id) => id in names)
    // nobody comes back into a team that is being deleted: asked before anything changes, and once more by the write itself
    // (an account that is off is in one team at most; were it in more, that one's write asks)
    const deleting = (orgId) => refuse('team_deleting', `${names[orgId] || 'Their team'} is being deleted right now, so nobody can come back into it. Try again in a few minutes.`)
    for (const orgId of teams) if ((await store.intoTeam(orgId, () => true)) === null) throw deleting(orgId)
    // taken out of the directory while still in the team: names on its slates from then do not come back
    if (user.scimRemovedAt) for (const orgId of teams) await store.rejoining(user._id, orgId)
    const write = (session) => store.turnOn(user._id, enableModifier(), session)
    const on = teams.length ? await store.intoTeam(teams[0], write) : await write()
    if (on === null) throw deleting(teams[0])
    if (!on) throw refuse('not_off', 'This account changed meanwhile. Search again.')
    await store.record({ action: 'account.turnedOn', target: { type: 'person', id: user._id }, ...(teams[0] ? { orgId: teams[0] } : { scope: 'server' }) })
    for (const orgId of teams) await store.membersChanged(orgId)
    return { userId: user._id, on: true, teams: teams.length }
  }

  return { shown, list, turnOn }
}

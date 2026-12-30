/* eslint-disable no-underscore-dangle */
// Being in more than one team (server/teams/teams-core.mjs): the person's teams and invitations,
// switching the current team, accepting or declining an invitation, leaving a team. Every call is
// the caller's own: the account is always this.userId, never one the request names. MIT core.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Organizations, SlateApiTokens, Slates, SystemSettings } from '../../imports/api/common/models'
import { teamsCore, teamInvitations } from './store'
import { TeamError } from './teams-core.mjs'
import { formerTeamOf } from './leave-traces.mjs'
import { TEAM_MEMBERSHIPS_001, addTeamMemberships } from '../migrations/team-memberships-001.mjs'
import { TOKEN_TEAMS_001, giveTokensTheirTeam } from '../migrations/token-teams-001.mjs'

const names = CONSTANTS.methods.teams

const run = (fn) => async function call(...args) {
  if (!this.userId) throw new Meteor.Error('not-signed-in', 'Sign in first.')
  try {
    return await fn.call(this, ...args)
  } catch (error) {
    if (error instanceof TeamError) throw new Meteor.Error(error.code, error.message)
    throw error
  }
}

Meteor.methods({
  [names.mine]: run(function mine() {
    return teamsCore.mine(this.userId)
  }),
  [names.switch]: run(function switchTeam(orgId) {
    check(orgId, String)
    return teamsCore.switchTo(this.userId, orgId, { connectionId: this.connection?.id })
  }),
  // the link in the mail: signed out too (the page then asks to sign in, and comes back)
  async [names.invitation](key) {
    check(key, String)
    return teamsCore.view(this.userId || null, key)
  },
  // key: from the mail's link, on the invitation's own page
  [names.accept]: run(function accept(invitationId, key = null) {
    check(invitationId, String)
    check(key, Match.OneOf(null, String))
    return teamsCore.accept(this.userId, invitationId, { key })
  }),
  [names.decline]: run(function decline(invitationId) {
    check(invitationId, String)
    return teamsCore.decline(this.userId, invitationId)
  }),
  [names.leave]: run(function leave(orgId) {
    check(orgId, String)
    return teamsCore.leave(this.userId, orgId)
  }),
  // A slate did not open for the caller: the name of its team when they were in it and are not any more, else null
  // (the page says so instead of "This slate is private": no-access.mjs). Only ever about the caller themselves.
  'teams.formerOf': run(function formerOf(shareId) {
    check(shareId, String)
    return formerTeamOf({ users: Meteor.users.rawCollection(), slates: Slates.rawCollection(), organizations: Organizations.rawCollection() }, { userId: this.userId, shareId })
  }),
})

for (const name of [names.switch, names.accept, names.decline, names.leave, names.invitation]) {
  DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 20, 60000)
}
DDPRateLimiter.addRule({ type: 'method', name: 'teams.formerOf', connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: names.mine, connectionId: () => true }, 60, 60000)

Meteor.startup(async () => {
  const users = Meteor.users.rawCollection()
  await Promise.all([
    // a team's members, whichever team is each one's current one (memberships.mjs memberSelector)
    users.createIndex({ 'teams.orgId': 1 }, { sparse: true }),
    teamInvitations().createIndex({ userId: 1, status: 1, expiresAt: 1 }),
    teamInvitations().createIndex({ orgId: 1, userId: 1, status: 1 }),
  ]).catch((error) => console.error('[teams] index', error?.message)) // eslint-disable-line no-console
  // team-memberships-001: beside the start, never in its way; idempotent at every boot
  addTeamMemberships({ users, apiTokens: SlateApiTokens.rawCollection() })
    .catch((error) => console.error(`[${TEAM_MEMBERSHIPS_001}]`, error?.message)) // eslint-disable-line no-console
    // token-teams-001: after it, which gives the oldest tokens the field this one reads
    .then(() => giveTokensTheirTeam({ users, apiTokens: SlateApiTokens.rawCollection(), markers: SystemSettings.rawCollection() }))
    .catch((error) => console.error(`[${TOKEN_TEAMS_001}]`, error?.message)) // eslint-disable-line no-console
})

/* eslint-disable no-underscore-dangle */
/* eslint-disable no-await-in-loop */
import { Meteor } from 'meteor/meteor'
import CONSTANTS from './constants'
import { Permissions } from './models'
import { decideClaims, serverAdminSelector, splitClaims } from './server-admin-rules.mjs'
import { createAdminAsker } from './server-admin-asked.mjs'

const asker = createAdminAsker({ ask: () => Meteor.callAsync(CONSTANTS.methods.admin.status) })

export default class AuthManager {
  // Server only: (userId, orgId) -> whether this person's team claims count in this team now. Someone off a school's
  // roster who still holds one of its classes has none in the class's team (server/roster/departed-meteor.js).
  static teamClaimGate = null

  static setTeamClaimGate(gate) {
    AuthManager.teamClaimGate = typeof gate === 'function' ? gate : null
  }

  static async ensurePermissions() {
    const permissions = await Permissions.find().countAsync()
    if (permissions === 0) {
      await new Promise((resolve) => { setTimeout(resolve, 500) })
      return AuthManager.ensurePermissions()
    }
    return true
  }

  // Whether this person is an administrator of this Slatebox server (the uberMensch claim, a row in
  // no team). The server reads the row; a browser never has it (the permissions publication sends a
  // team's rows only), so it asks the server, which answers for the signed-in account alone. An answer given
  // before the sign-in reached the server is no answer: it is asked again (server-admin-asked.mjs).
  static async isServerAdmin(userId) {
    if (typeof userId !== 'string' || !userId) return false
    if (Meteor.isServer) return Boolean(await Permissions.findOneAsync(serverAdminSelector(userId), { fields: { _id: 1 } }))
    return asker.settle(userId, () => Meteor.userId() === userId)
  }

  // claims: one claim or a list. The team claims always include the team 'admin' claim (a team
  // admin holds them all). The server administrator claim (uberMensch) is read on its own: asking
  // for it alone needs it alone, never the team admin claim as well (server-admin.mjs decideClaims).
  // On the server a read that fails is an error, as in the gate, never a no: Meteor's own reads answer nothing then
  // (server/common/known-read.js), and what is open would end on it.
  // asked: { inTeam }, the team the caller asks about: on the server a team claim counts in that team only, and none counts
  // when no team is named. Every call on the server says it (scripts/claim-in-its-team.test.mjs).
  static async userHasClaim(userId, claims, mustBeInAll, asked = null) {
    if (typeof userId !== 'string' || !userId) return false
    const { serverAdmin, team } = splitClaims(claims)
    const isServerAdmin = serverAdmin ? await AuthManager.isServerAdmin(userId) : false
    if (team.length === 0) return decideClaims({ claims, isServerAdmin, mustBeInAll })
    if (Meteor.isClient) {
      await AuthManager.ensurePermissions()
    }
    // A team claim counts only in the team the person is in now: a row a person was given in
    // a team of their own says nothing about another team.
    let query = { userId }
    if (Meteor.isServer) {
      const user = await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { orgId: 1 } })
      if (!user?.orgId || (asked && user.orgId !== asked.inTeam)) return decideClaims({ claims, isServerAdmin, mustBeInAll })
      if (AuthManager.teamClaimGate && !(await AuthManager.teamClaimGate(userId, user.orgId))) return decideClaims({ claims, isServerAdmin, mustBeInAll })
      query = { userId, orgId: user.orgId }
    }
    const permissions = Meteor.isServer
      ? await Permissions.rawCollection().find(query, { projection: { claimId: 1 } }).toArray()
      : await Permissions.find(query).fetchAsync()
    return decideClaims({ claims, isServerAdmin, teamClaimIds: permissions.map((p) => p.claimId), mustBeInAll })
  }
}

/* eslint-disable no-underscore-dangle */
// "Turn on" for a turned-off account over this server's collections (turn-on-account.mjs): Admin's people search
// (methods/users.js) and the accounts.* actions (actions/turned-off-accounts.mjs).
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Organizations, ScimTokens, Slates } from '../../imports/api/common/models'
import { selfHostedServer } from '../../imports/api/common/server-admin.mjs'
import { audit } from '../audit/recorder.mjs'
import { problem } from '../actions/errors.mjs'
import { isInstanceAdmin } from '../permissions'
import { membersChanged } from '../methods/business'
import { namedAccess } from '../sharing/named-access-meteor'
import { intoTeam } from './store'
import { createTurnOnAccount } from './turn-on-account.mjs'

const users = () => Meteor.users.rawCollection()
/** What the rule and the words read of an account. */
export const TURNED_OFF_FIELDS = Object.freeze({
  isDisabled: 1, orgId: 1, isOrgOwner: 1, teams: 1, isAnonymous: 1, handedOverTo: 1, rosterHolder: 1, scimRemovedAt: 1, 'scim.orgId': 1, 'classroom.student': 1,
})
const PERSON = { ...TURNED_OFF_FIELDS, emails: 1, profile: 1 }
const STATUS = { forbidden: 403, not_allowed: 409, not_off: 409, team_deleting: 409, not_found: 404, invalid_request: 400, not_available: 404 }

const teamNames = async (ids) => {
  const teams = ids.length ? await Organizations.rawCollection().find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray() : []
  return Object.fromEntries(teams.map((team) => [team._id, team.name || '']))
}

export const turnOnAccount = createTurnOnAccount({
  isAdmin: isInstanceAdmin,
  selfHosted: () => selfHostedServer(Meteor.settings),
  refuse: (code, words) => problem(STATUS[code] || 400, code, words),
  store: {
    user: (id) => users().findOne({ _id: id }, { projection: PERSON }),
    userByEmail: (email) => Accounts.findUserByEmail(email, { fields: PERSON }),
    turnedOff: (limit) => users().find({ isDisabled: true }, { projection: PERSON, sort: { disabledAt: -1, _id: 1 }, limit }).toArray(),
    // a token of a team that is gone provisions nobody
    async directoryTeams() {
      const tokens = await ScimTokens.rawCollection().find({ revokedAt: null }, { projection: { orgId: 1 } }).toArray()
      return Object.keys(await teamNames([...new Set(tokens.map((token) => token.orgId))]))
    },
    teamNames,
    async handedOver(ids) {
      const rows = await Slates.rawCollection().find({ formerOwnerId: { $in: ids } }, { projection: { formerOwnerId: 1, userId: 1 } }).toArray()
      return new Set(rows.filter((row) => row.userId !== row.formerOwnerId).map((row) => row.formerOwnerId))
    },
    intoTeam,
    async turnOn(id, modifier, session) {
      const done = await users().updateOne({ _id: id, isDisabled: true, 'classroom.student': { $ne: true } }, modifier, { session })
      return done.modifiedCount === 1
    },
    rejoining: (userId, orgId) => namedAccess.membershipStarting(userId, orgId),
    membersChanged: async (orgId) => membersChanged(orgId),
    record: (entry) => audit.record(entry),
  },
})

// The Meteor side of relay-seats.mjs: the seats this server gave in slates' live rooms, on the real
// collections. Every room token goes through seatIssued; the canvas's page follows its own seat with
// the subscription collaborators.seat (methods/collaborators.js).
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { GuestViews, Permissions, ProjectAccess, ProjectArrivals, Projects, SlateAccess, SlateApiTokens, Slates } from '../../imports/api/common/models'
import { slateOpenStores } from '../methods/slates'
import { slateProjectRoleOf } from '../projects/access-meteor.js'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { ownTeam } from '../teams/own-team-meteor.js'
import { actingIn } from '../teams/own-team.mjs'
import { relayAccess, RELAY_CODES } from './relay-access.mjs'
import { createRelayControl } from './relay-control.mjs'
import { createSeatPrints } from './relay-seat-prints.mjs'
import { createRelaySeats } from './relay-seats.mjs'
import { createSeatRecord } from './relay-seat-record.mjs'
import { environmentNotice, readRoomToken, verifyRoomToken } from './relay-token.mjs'

// Who may join a slate's room, and as what (relay-access.mjs): the slate's open rule for read,
// the canvas save's rule for write. The room is the slate's own id from its record.
export const relayStores = {
  ...slateOpenStores,
  access: SlateAccess.rawCollection(),
  guestViews: GuestViews.rawCollection(),
  // a course's knowledge check: no seat for someone who still answers it (learn/check-copy.mjs)
  checkCopies,
}

const NO_ACCESS = Object.freeze({ code: RELAY_CODES.noAccess })

// What every seat's (and every watched subscription's: link-protection/regular-pass-meteor.js) access rests on, read for
// all of them at once; the roster's rows included (roster/staff-reach.mjs).
const rawCollection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
export const seatPrints = createSeatPrints({
  slates: Slates.rawCollection(),
  slateAccess: SlateAccess.rawCollection(),
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  users: Meteor.users.rawCollection(),
  permissions: Permissions.rawCollection(),
  apiTokens: SlateApiTokens.rawCollection(),
  arrivals: ProjectArrivals.rawCollection(),
  get identities() { return rawCollection('rosterIdentities') },
  get classes() { return rawCollection('rosterClasses') },
})
const ACCOUNT = { _id: 1, orgId: 1, teams: 1, isMasterUser: 1, isAnonymous: 1, isDisabled: 1 }

// ask: { userId, login, tokenId, visitor, shareId, routeKey, projectKey, readOnly, inPage }. login: the session's hashed login
// token, tokenId: the API token, that the seat was asked with: signed out, or revoked, and the seat is over.
async function check({ userId = null, login = null, tokenId = null, ...ask }) {
  let user = null
  if (userId) {
    user = await Meteor.users.rawCollection().findOne(
      { _id: userId, isDisabled: { $ne: true }, ...(login && { 'services.resume.loginTokens.hashedToken': login }) }, { projection: ACCOUNT })
    if (!user) return NO_ACCESS
  }
  if (tokenId) {
    const token = await SlateApiTokens.rawCollection().findOne({ _id: tokenId, revokedAt: null }, { projection: { _id: 1, orgId: 1, kind: 1, resource: 1 } })
    if (!token) return NO_ACCESS
    // its person as the token's team sees them, whichever team they have open; never a slate of another of theirs
    const team = ownTeam.teamOf(token)
    if (team !== undefined && user) {
      const slate = await Slates.rawCollection().findOne({ shareId: ask.shareId }, { projection: { _id: 1, userId: 1, orgId: 1, projectId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1 } })
      if (await ownTeam.place(slate, userId, team) !== 'own') return NO_ACCESS
      user = actingIn(user, team)
      if (!user) return NO_ACCESS
    }
  }
  // A slate its recipe opens to anyone with the link (a public repository's architecture): that rests on the recipe's own
  // record and on the hour, which the seat's fields do not show, so such a seat says that it is to be asked every minute.
  let recheck = false
  const projectRoleOf = async (board, person, options) => {
    const role = await slateProjectRoleOf(board, person, { ...options, publicView: false })
    if (role) return role
    const open = await slateProjectRoleOf(board, person, options)
    if (open) recheck = true
    return open
  }
  const access = await relayAccess({ ...relayStores, projectRoleOf }, { ...ask, user })
  return recheck ? { ...access, recheck } : access
}

let said = null
const control = createRelayControl({ settings: () => Meteor.settings })
// Said once when it changes: a relay that does not take these messages goes by the tokens' own end.
async function post(message) {
  const answer = await control(message)
  if (answer !== said && Meteor.settings?.slateboxAPI?.publicKey) {
    if (answer === 'ok') { if (said) console.info('The collaboration relay takes access messages.') } // eslint-disable-line no-console
    else console.warn(answer === 'failed' ? 'The collaboration relay did not answer an access message; it is sent again. If this stays, set SLATEBOX_RELAY_CONTROL_URL (or settings.relay.controlUrl) to an address of the relay that this server reaches.' // eslint-disable-line no-console
      : 'The collaboration relay does not take access messages: update it, or check its address (settings.relay.controlUrl). Until then a connection ends with its token.')
    said = answer
  }
  return answer
}

const database = Slates.rawDatabase()
const record = createSeatRecord({
  seats: database.collection('relaySeats'),
  servers: database.collection('relayServers'),
  secret: () => Meteor.settings?.slateboxAPI?.secretKey || null,
})

/** Whether the page is to carry its connection on itself: this server does not reach a relay that would take it. */
export const pageCarries = () => said === 'failed' || said === 'unknown'

export const relaySeats = createRelaySeats({
  record,
  check,
  post,
  prints: seatPrints,
  onError: (error) => console.warn('Live seats could not be checked; they are checked again.', error?.message ?? error), // eslint-disable-line no-console
})

/** A room token was issued (relayParams' token): its seat is watched until it can open nothing. caller: the connection's id. */
export function seatIssued(ask, access, token, caller = null) {
  const claims = readRoomToken(token)
  if (claims?.n) relaySeats.issued(ask, access, { n: claims.n, exp: claims.exp, soft: claims.s ?? null }, caller)
}

/**
 * The page's connection carries on with the token it was just given: `pass` is the one it holds, which must be a token of
 * ours for the same room and role. Nothing waits for it: a connection that is not carried on is opened again by the page.
 */
export function seatRenewed(pass, token) {
  const { publicKey, secretKey } = Meteor.settings?.slateboxAPI ?? {}
  const next = readRoomToken(token)
  if (!next?.n || typeof pass !== 'string') return
  const held = verifyRoomToken(pass, { room: next.room, secretFor: (pk) => (pk === publicKey ? secretKey : null) })
  if (!held?.n || held.role !== next.role) return
  relaySeats.renewed({ from: held.n, fromEnd: held.s ?? held.exp, to: next.n, room: next.room, role: next.role, soft: next.s ?? null, exp: next.exp })
    .catch(() => {})
}

Meteor.startup(() => {
  const notice = environmentNotice(Meteor.settings)
  if (notice) console.info(`[relay] ${notice}`) // eslint-disable-line no-console
  relaySeats.start()
})

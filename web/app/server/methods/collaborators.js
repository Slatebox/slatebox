/* eslint-disable no-underscore-dangle */
// methods.js
import { PROCESS_SECRET, presenceSecret } from '../common/presence-secret.mjs'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { joinNotices } from '../presence/join-notice-meteor'
import collaboratorDetails, { relayParams } from '../common/collaborator-details.mjs'
import { relayAccess } from '../common/relay-access.mjs'
import { pageCarries, relaySeats, relayStores, seatIssued, seatRenewed } from '../common/relay-seats-meteor'
import { RELAY_TOKEN_SHORT_SECONDS } from '../common/relay-token.mjs'
import { personKeyFor } from '../common/person-key.mjs'
import { seesTeamList } from '../common/slate-people.mjs'
import { withMembers } from '../teams/memberships.mjs'
import { Comments, ProjectAccess, Slates } from '../../imports/api/common/models'
import { createKnownNames } from '../common/known-names.mjs'
import { canReadComments, findSlate } from '../common/slate-access'
import { projectAccess } from '../projects/access-meteor'
import { guestIdOf } from '../common/guest-id.mjs'
import { growthArrive } from '../growth/meteor'
import { slateLive } from '../teams/from-slate-meteor'

// Keys a person when the collaboration relay's key pair is not set up: made once per server, so a
// person's tabs still count once (collaborator-details.mjs; presence-secret.mjs, shared with the guest sharer's name).

const text = (value) => (typeof value === 'string' && value.length > 0 && value.length <= 128 ? value : undefined)

// What the caller asks to join, and as whom: what relayAccess is asked now, and again while they are there (relay-seats.mjs).
const askOf = (connection, { id, guestSecret, shareId, routeKey, readOnly, projectKey, learn } = {}) => ({
  userId: Meteor.userId() || null,
  // the session it was asked in: signed out, here or everywhere, and the seat is over
  login: (Meteor.userId() && connection && Accounts._getLoginToken?.(connection.id)) || null, // eslint-disable-line no-underscore-dangle
  shareId: text(shareId),
  routeKey: text(routeKey),
  // (a guest's id counts only with its secret: guest-id.mjs)
  visitor: guestIdOf(id, guestSecret) ?? undefined,
  readOnly: readOnly === true,
  // a drive link's key the canvas was opened with (?p=<key>; server/projects)
  projectKey: text(projectKey) || null,
  // the course it was opened from (?learn=<projectId>)
  ...(text(learn) && { learn }),
  // a page's own connection: the project link they came by counts too, now and whenever the seat is asked again
  inPage: true,
})
const accessFor = (user, { shareId, routeKey, visitor, readOnly, projectKey, inPage, learn }) =>
  relayAccess(relayStores, { user: user || null, shareId, routeKey, visitor, readOnly, projectKey, inPage, learn })
// The canvas renews its token every minute (relay-token.mjs). A slate's picture, of which a page shows many and none
// writes, keeps its token to the end; its seat is watched as any other (relay-seats.mjs).
const shortFor = (ask) => (ask.readOnly ? null : RELAY_TOKEN_SHORT_SECONDS)

// A person on the slate's canvas (not its picture: readOnly) who got into the room: the growth funnel's together
// signal (growth/together-core.mjs) learns who is live there. Only the person's slate-scoped key goes in.
// And who is live there now (teams/from-slate-meteor.js slateLive): the account, kept 30 minutes, read only by the slate's
// owner for Team from a shared slate. The growth signal above stays identity-free.
// "X joined your slate" (presence/join-notice.mjs): on a slate an outside agent made, its owner hears in the bell when
// someone else first gets onto it. Every install. The glue lives in join-notice-meteor.js (this file writes no log line).
function arrived(user, access, personKey, readOnly) {
  if (readOnly === true || access?.code !== 'ok' || !access.slateId) return
  growthArrive({ slateId: String(access.slateId), personKey, member: Boolean(user && !user.isAnonymous), userId: user?._id || null })
  slateLive.note({ slateId: String(access.slateId), personKey, userId: user?._id || null, guest: !(user && !user.isAnonymous) })
  joinNotices.arrive({ slateId: String(access.slateId), personKey, userId: user?._id || null, member: Boolean(user && !user.isAnonymous) })
}

// as collaborator-details.mjs keys a person: the relay secret when the relay is set up, else this process's
const keySecret = () => presenceSecret(Meteor.settings)

// The team's people who gave no name: what the team calls them is told to the team alone (outside-names.mjs).
const NO_NAME = { $in: [null, ''] }
const namelessIn = (orgId) => Meteor.users.find(
  withMembers(orgId, { isAnonymous: { $ne: true }, 'profile.firstName': NO_NAME, 'profile.lastName': NO_NAME }),
  { fields: { isAnonymous: 1, emails: 1 }, limit: 500 }
).fetchAsync()

// ... and people outside it whom this person already reads by that name: in Share project, on their comments (known-names.mjs)
const knownNames = createKnownNames({
  projectRole: (user, projectId) => projectAccess.roleFor(user, projectId),
  async projectPeople(projectId) {
    const drive = await projectAccess.driveOf(projectId)
    if (!drive) return []
    const rows = await ProjectAccess.find({ projectId: drive._id, kind: 'user', role: { $ne: 'none' } }, { fields: { userId: 1 } }).fetchAsync()
    return [drive.ownerId, ...rows.map((row) => row.userId)]
  },
  readsComments: async (user, slate, byLink) => canReadComments(user._id, await findSlate({ slateId: slate._id }), byLink),
  commenters: async (slateId) => (await Comments.find({ slateId }, { fields: { createdByUserId: 1 }, sort: { timestamp: -1 }, limit: 500 }).fetchAsync()).map((row) => row.createdByUserId),
  nameless: (ids) => Meteor.users.find({ _id: { $in: ids }, isAnonymous: { $ne: true }, 'profile.firstName': NO_NAME, 'profile.lastName': NO_NAME }, { fields: { isAnonymous: 1, emails: 1 } }).fetchAsync(),
})

const method = {}
// A token is a credential: neither method logs its answer.
method[CONSTANTS.methods.collaborators.init] = async function init({ id, guestSecret, shareId, routeKey, readOnly, projectKey, learn } = {}) {
  const ask = askOf(this?.connection, { id, guestSecret, shareId, routeKey, readOnly, projectKey, learn })
  const user = await Meteor.userAsync()
  const access = await accessFor(user, ask)
  const slate = access?.slateId ? await Slates.findOneAsync({ _id: access.slateId }, { fields: { userId: 1, orgId: 1, projectId: 1 } }) : null
  const teammates = readOnly === true ? [] : [...await knownNames(user, slate, { projectKey: ask.projectKey, inPage: ask.inPage }), ...(seesTeamList(user, slate?.orgId) ? await namelessIn(slate.orgId) : [])]
  const details = collaboratorDetails({
    user,
    slate,
    teammates,
    userId: Meteor.userId(),
    id: ask.visitor,
    shareId,
    settings: Meteor.settings,
    fallbackSecret: PROCESS_SECRET,
    access,
    short: shortFor(ask),
  })
  if (details.wsParams) seatIssued(ask, access, details.wsParams.token, this?.connection?.id)
  arrived(user, access, details.personKey, readOnly)
  return details
}

// A fresh room token for the same slate, the access check run again (the engine asks before its
// token runs out and when the relay refuses it). Only the token: no legacy credential. `pass`: the token the page
// holds; its connection carries on with the new one.
method[CONSTANTS.methods.collaborators.refresh] = async function refresh({ id, guestSecret, shareId, routeKey, readOnly, projectKey, pass, learn } = {}) {
  const ask = askOf(this?.connection, { id, guestSecret, shareId, routeKey, readOnly, projectKey, learn })
  const user = await Meteor.userAsync()
  const access = await accessFor(user, ask)
  const wsParams = relayParams({ settings: Meteor.settings, access, legacy: false, short: shortFor(ask) })
  if (wsParams) {
    seatIssued(ask, access, wsParams.token, this?.connection?.id)
    seatRenewed(pass, wsParams.token)
  }
  // still on the slate: the same key collaborators.init gave this person (collaborator-details.mjs)
  arrived(user, access, personKeyFor({
    userId: Meteor.userId() || null,
    visitorId: (ask.visitor ?? '').slice(0, 64),
    slate: typeof shareId === 'string' ? shareId.slice(0, 64) : '',
  }, keySecret()), readOnly)
  return {
    wsParams,
    relayCode: wsParams ? access.code : (access.code === 'ok' ? 'relay-off' : access.code),
    relayRole: wsParams ? access.role : null,
    // the page tells the relay itself (liveSeat.js carryOn)
    ...(wsParams && !ask.readOnly && pageCarries() && { carry: access.room }),
  }
}

Meteor.methods(method)

// What the caller may do in a slate's live room now, and from the moment it changes: one document, { role: 'write' |
// 'read' | 'none' | 'new' (no such slate yet) }. The canvas follows it, so it stops or starts editing without waiting for a save to be answered.
Meteor.publish(CONSTANTS.publications.collaborators.seat, async function seat(asked) {
  const { id, guestSecret, shareId, routeKey, projectKey, learn } = asked && typeof asked === 'object' ? asked : {}
  const key = text(shareId)
  if (!key) { this.ready(); return }
  let shown = false
  let stopped = false
  let stop = null
  this.onStop(() => { stopped = true; stop?.() })
  stop = await relaySeats.page(askOf(this.connection, { id, guestSecret, shareId, routeKey, projectKey, learn }), (role) => {
    if (stopped) return
    if (shown) this.changed('liveSeats', key, { role })
    else this.added('liveSeats', key, { role })
    shown = true
  })
  if (stopped) stop()
  this.ready()
})

// A canvas asks once per slate it opens (and a slates page once per picture); a refresh comes every minute per open
// slate, so an address has a refresh a minute for every canvas its openings allow: ten classes of 35 behind one school
// address, and as many again.
const { init, refresh } = CONSTANTS.methods.collaborators
DDPRateLimiter.addRule({ type: 'method', name: init, connectionId: () => true }, 120, 60000)
DDPRateLimiter.addRule({ type: 'method', name: init, clientAddress: () => true }, 600, 60000)
DDPRateLimiter.addRule({ type: 'method', name: refresh, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: refresh, clientAddress: () => true }, 1200, 60000)
DDPRateLimiter.addRule({ type: 'subscription', name: CONSTANTS.publications.collaborators.seat, connectionId: () => true }, 60, 60000)

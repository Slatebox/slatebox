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
import { carryAdmission, guestIdOf } from '../common/guest-id.mjs'
import { growthArrive } from '../growth/meteor'
import { slateLive } from '../teams/from-slate-meteor'

// Keys a person when the collaboration relay's key pair is not set up: made once per server, so a
// person's tabs still count once (collaborator-details.mjs; presence-secret.mjs, shared with the guest sharer's name).

const text = (value) => (typeof value === 'string' && value.length > 0 && value.length <= 128 ? value : undefined)

// What the caller asks to join, and as whom: what relayAccess is asked now, and again while they are there (relay-seats.mjs).
const askOf = (connection, { id, shareId, routeKey, readOnly, projectKey } = {}) => ({
  userId: Meteor.userId() || null,
  // the session it was asked in: signed out, here or everywhere, and the seat is over
  login: (Meteor.userId() && connection && Accounts._getLoginToken?.(connection.id)) || null, // eslint-disable-line no-underscore-dangle
  shareId: text(shareId),
  routeKey: text(routeKey),
  // (a guest by their id, never what their browser sent)
  visitor: guestIdOf(id) ?? undefined,
  readOnly: readOnly === true,
  // a drive link's key the canvas was opened with (?p=<key>; server/projects)
  projectKey: text(projectKey) || null,
})
const accessFor = (user, { shareId, routeKey, visitor, readOnly, projectKey }) =>
  relayAccess(relayStores, { user: user || null, shareId, routeKey, visitor, readOnly, projectKey })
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

// Before a guest's access is looked up: an admission a server of the version before wrote (guest-id.mjs).
const admitted = async (id) => { if (!Meteor.userId()) await carryAdmission(relayStores.guestViews, id) }

const method = {}
// A token is a credential: neither method logs its answer.
method[CONSTANTS.methods.collaborators.init] = async function init({ id, shareId, routeKey, readOnly, projectKey } = {}) {
  await admitted(id)
  const ask = askOf(this?.connection, { id, shareId, routeKey, readOnly, projectKey })
  const user = await Meteor.userAsync()
  const access = await accessFor(user, ask)
  const details = collaboratorDetails({
    user,
    userId: Meteor.userId(),
    id: guestIdOf(id),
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
method[CONSTANTS.methods.collaborators.refresh] = async function refresh({ id, shareId, routeKey, readOnly, projectKey, pass } = {}) {
  await admitted(id)
  const ask = askOf(this?.connection, { id, shareId, routeKey, readOnly, projectKey })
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
    visitorId: (guestIdOf(id) ?? '').slice(0, 64),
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
  const { id, shareId, routeKey, projectKey } = asked && typeof asked === 'object' ? asked : {}
  const key = text(shareId)
  if (!key) { this.ready(); return }
  let shown = false
  let stopped = false
  let stop = null
  this.onStop(() => { stopped = true; stop?.() })
  await admitted(id)
  stop = await relaySeats.page(askOf(this.connection, { id, shareId, routeKey, projectKey }), (role) => {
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

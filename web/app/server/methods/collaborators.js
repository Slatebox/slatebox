/* eslint-disable no-underscore-dangle */
// methods.js
import { PROCESS_SECRET, presenceSecret } from '../common/presence-secret.mjs'
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { GuestViews, SlateAccess } from '../../imports/api/common/models'
import { joinNotices } from '../presence/join-notice-meteor'
import collaboratorDetails, { relayParams } from '../common/collaborator-details.mjs'
import { relayAccess } from '../common/relay-access.mjs'
import { slateOpenStores } from './slates'
import { personKeyFor } from '../common/person-key.mjs'
import { growthArrive } from '../growth/meteor'
import { slateLive } from '../teams/from-slate-meteor'

// Keys a person when the collaboration relay's key pair is not set up: made once per server, so a
// person's tabs still count once (collaborator-details.mjs; presence-secret.mjs, shared with the guest sharer's name).

// Who may join a slate's room, and as what (relay-access.mjs): the slate's open rule for read,
// the canvas save's rule for write. The room is the slate's own id from its record.
const relayStores = {
  ...slateOpenStores,
  access: SlateAccess.rawCollection(),
  guestViews: GuestViews.rawCollection(),
}

const text = (value) => (typeof value === 'string' && value.length > 0 && value.length <= 128 ? value : undefined)

async function accessFor(user, { id, shareId, routeKey, readOnly, projectKey } = {}) {
  return relayAccess(relayStores, {
    user: user || null,
    shareId: text(shareId),
    routeKey: text(routeKey),
    visitor: text(id),
    readOnly: readOnly === true,
    // a drive link's key the canvas was opened with (?p=<key>; server/projects)
    projectKey: text(projectKey) || null,
  })
}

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

const method = {}
// A token is a credential: neither method logs its answer.
method[CONSTANTS.methods.collaborators.init] = async ({ id, shareId, routeKey, readOnly, projectKey } = {}) => {
  const user = await Meteor.userAsync()
  const access = await accessFor(user, { id, shareId, routeKey, readOnly, projectKey })
  const details = collaboratorDetails({
    user,
    userId: Meteor.userId(),
    id,
    shareId,
    settings: Meteor.settings,
    fallbackSecret: PROCESS_SECRET,
    access,
  })
  arrived(user, access, details.personKey, readOnly)
  return details
}

// A fresh room token for the same slate, the access check run again (the engine asks before its
// token runs out and when the relay refuses it). Only the token: no legacy credential.
method[CONSTANTS.methods.collaborators.refresh] = async ({ id, shareId, routeKey, readOnly, projectKey } = {}) => {
  const user = await Meteor.userAsync()
  const access = await accessFor(user, { id, shareId, routeKey, readOnly, projectKey })
  const wsParams = relayParams({ settings: Meteor.settings, access, legacy: false })
  // still on the slate: the same key collaborators.init gave this person (collaborator-details.mjs)
  arrived(user, access, personKeyFor({
    userId: Meteor.userId() || null,
    visitorId: typeof id === 'string' ? id.slice(0, 64) : '',
    slate: typeof shareId === 'string' ? shareId.slice(0, 64) : '',
  }, keySecret()), readOnly)
  return {
    wsParams,
    relayCode: wsParams ? access.code : (access.code === 'ok' ? 'relay-off' : access.code),
    relayRole: wsParams ? access.role : null,
  }
}

Meteor.methods(method)

// A canvas asks once per slate it opens (and a slates page once per picture); a refresh comes
// about every 15 minutes per open slate, so ten classes of 35 behind one school address that opened theirs in the
// same minute refresh in the same minute too: an address has as many refreshes as openings.
const { init, refresh } = CONSTANTS.methods.collaborators
DDPRateLimiter.addRule({ type: 'method', name: init, connectionId: () => true }, 120, 60000)
DDPRateLimiter.addRule({ type: 'method', name: init, clientAddress: () => true }, 600, 60000)
DDPRateLimiter.addRule({ type: 'method', name: refresh, connectionId: () => true }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: refresh, clientAddress: () => true }, 600, 60000)

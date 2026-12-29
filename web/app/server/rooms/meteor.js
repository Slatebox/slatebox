/* eslint-disable no-underscore-dangle */
// Join by phone, the Meteor side: the collections and their indexes, the server key, the store (core.mjs), this
// pod's feeds (feed.mjs) watching rooms with observeChanges, the lifetime sweep, the presenter's publications, the
// Admin setting "People without an account may join rooms" and the published switch. The phone's HTTP routes
// (http.mjs) are mounted in server/startup.js; the host actions (rooms.*) in server/actions/rooms.mjs.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Accounts } from 'meteor/accounts-base'
import { Mongo } from 'meteor/mongo'
import { randomBytes } from 'node:crypto'
import { Slates, SystemSettings } from '../../imports/api/common/models'
import { roomsOn, roomsHere } from '../../imports/api/common/rooms/flag.mjs'
import { isInstanceAdmin } from '../permissions'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { canEditSlate, findSlate } from '../common/slate-access'
import { visibleLiveSession } from '../methods/live-presentation.mjs'
import { slateOfClass } from '../classroom/outside-search-meteor'
import { createRooms } from './core.mjs'
import { createRoomFeeds } from './feed.mjs'
import { createRoomsRouter } from './http.mjs'
import { createRoomAsks } from './asks.mjs'
import { createDrawnQuestions } from './drawn-questions.mjs'
import { mountPhonePage as mountPage, phoneScript, PHONE_SCRIPT_FILES } from './phone-page.mjs'
import { madeWith } from '../made-with/meteor'
import { isCloudEdition } from '../../imports/api/common/edition.mjs'

// Join by phone is off unless the operator turns it on (flag.mjs); the page reads the same answer.
Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.rooms = { ...(Meteor.settings.public.rooms || {}), on: roomsOn(process.env, Meteor.settings) }

export const Rooms = new Mongo.Collection('rooms')
export const RoomSeats = new Mongo.Collection('roomSeats')
export const RoomResponses = new Mongo.Collection('roomResponses')
export const RoomTallies = new Mongo.Collection('roomTallies')
export const RoomQuestions = new Mongo.Collection('roomQuestions')
// Ask the room: questions kept with a slate (no TTL: they are the slate's, removed with it).
export const RoomAsks = new Mongo.Collection('roomAsks')
export const roomAsks = createRoomAsks({ collection: RoomAsks.rawCollection() })
// Which notes on a slate are questions this server drew (no words, no TTL: removed with the slate). Published nowhere.
export const DrawnQuestions = new Mongo.Collection('drawnQuestions')
export const drawnQuestions = createDrawnQuestions({ collection: DrawnQuestions.rawCollection() })

// One key per server, shared by every pod: SLATEBOX_ROOMS_KEY or settings.private.roomsKey, else made once and kept
// in the database (the agent presence key's pattern). Codes are hashed and seat tokens signed with it.
const RoomKeys = new Mongo.Collection('roomKeys')
async function roomsKey() {
  const fromSettings = process.env.SLATEBOX_ROOMS_KEY || Meteor.settings.private?.roomsKey
  if (fromSettings) return fromSettings
  await RoomKeys.rawCollection().updateOne({ _id: 'roomsKey' }, { $setOnInsert: { key: randomBytes(32).toString('hex'), createdAt: new Date() } }, { upsert: true })
  return (await RoomKeys.rawCollection().findOne({ _id: 'roomsKey' })).key
}

// Admin › Phones › Join by phone: whether people without an account may join rooms (on unless an admin turns it off).
export const ROOMS_SETTING_ID = 'rooms'
const FRESH_MS = 5000
let guestsCache = null
export async function guestsMayJoin({ fresh = false } = {}) {
  if (!fresh && guestsCache && Date.now() - guestsCache.at < FRESH_MS) return guestsCache.on
  const stored = await SystemSettings.findOneAsync({ _id: ROOMS_SETTING_ID }, { fields: { guests: 1 } })
  const on = stored?.guests !== false
  guestsCache = { at: Date.now(), on }
  return on
}

const blocklist = () => (Array.isArray(Meteor.settings.rooms?.blocklist) ? Meteor.settings.rooms.blocklist.filter((w) => typeof w === 'string') : [])

async function sessionOf(slateId) {
  const board = await Slates.findOneAsync({ _id: slateId }, { fields: { livePresentation: 1 } })
  return visibleLiveSession(board)
}

export const rooms = createRooms({
  collections: {
    rooms: Rooms.rawCollection(),
    seats: RoomSeats.rawCollection(),
    responses: RoomResponses.rawCollection(),
    tallies: RoomTallies.rawCollection(),
    questions: RoomQuestions.rawCollection(),
  },
  serverKey: roomsKey,
  guestsAllowed: () => guestsMayJoin(),
  blocklist,
  sessionOf,
  // the right rooms.open asks for
  mayHost: async (room) => canEditSlate(room.hostUserId, await findSlate({ slateId: room.slateId }), { inPage: room.inPage === true }),
  ofClass: slateOfClass,
  origin: () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, ''),
})

// This pod's feeds: one observer per followed room, on its rev only.
export const roomFeeds = createRoomFeeds({
  store: rooms,
  watch: (roomId, onChange) =>
    Rooms.find({ _id: roomId }, { fields: { rev: 1 } }).observeChangesAsync({ added: onChange, changed: onChange, removed: onChange }),
  onError: (error) => console.error('[rooms] feed', error?.message), // eslint-disable-line no-console
})

// The signed-in person behind a join, from the Meteor login token the page sends in a header (never a cookie). Read
// only for a room that asks people to sign in.
async function userOf(req) {
  const token = req.get('x-slatebox-login-token')
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) }, { fields: { _id: 1 } })
  return user?._id ?? null
}

/** The phone routes, for server/startup.js to mount at /j/api. */
export const roomsRouter = () =>
  createRoomsRouter({
    store: rooms,
    feeds: roomFeeds,
    on: roomsHere,
    userOf,
    onError: (error) => console.error('[rooms] http', error?.message), // eslint-disable-line no-console
  })

/** The phone page (/j, /j/<CODE>), for server/startup.js. Its script is private/rooms/*, read once. */
export const mountPhonePage = (app) =>
  mountPage(app, {
    on: roomsHere,
    script: async () => {
      const [logic, client] = await Promise.all(PHONE_SCRIPT_FILES.map((file) => Assets.getTextAsync(file))) // eslint-disable-line no-undef
      return phoneScript(logic, client)
    },
    log: (message, detail) => console.error(message, detail), // eslint-disable-line no-console
    // "Made with Slatebox · Make your own" at the page's foot (made-with.mjs), as this server shows it
    madeWith: () => madeWith.status().then((answer) => answer?.enabled === true),
    cloud: isCloudEdition(Meteor.settings),
  })

/** The live rooms on these slates end, whoever opened them: every phone in them is out. A class that ends does it (server/roster). */
export async function endRoomsOn(slateIds) {
  if (!slateIds.length) return
  const live = await Rooms.rawCollection().find({ slateId: { $in: slateIds }, live: true }, { projection: { _id: 1, hostUserId: 1 } }).toArray()
  // one that is gone by now has ended; any other failure is told, and whoever asked asks again
  for (const room of live) await rooms.end(room._id, room.hostUserId).catch((error) => { if (error?.code !== 'room_not_found') throw error })
}

// A deleted slate's rooms end and go with it; a deleted account's rooms end.
addRemovalHooks({
  async slatesRemoved(ids) {
    const live = await Rooms.rawCollection().find({ slateId: { $in: ids } }, { projection: { _id: 1, hostUserId: 1 } }).toArray()
    await Promise.all(live.map((room) => rooms.end(room._id, room.hostUserId).catch(() => {})))
    await roomAsks.removeForSlates(ids).catch(() => {})
    await drawnQuestions.removeForSlates(ids).catch(() => {})
  },
  async accountRemoved(userId) {
    const live = await Rooms.rawCollection().find({ hostUserId: userId, live: true }, { projection: { _id: 1 } }).toArray()
    await Promise.all(live.map((room) => rooms.end(room._id, userId).catch(() => {})))
  },
})

// The presenter's view of their room: the room (never its hashes), the live tally, the questions (pending ones
// too, never who asked or who voted). Only the host who opened it.
const HOST_ROOM_FIELDS = { codeHash: 0, linkSecretHash: 0, 'activity.privatePart': 0 }
Meteor.publish('rooms.forHost', async function (roomId) {
  if (!this.userId || typeof roomId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(roomId) || !roomsHere()) return this.ready()
  const room = await Rooms.findOneAsync({ _id: roomId, hostUserId: this.userId }, { fields: { _id: 1 } })
  if (!room) return this.ready()
  return [
    Rooms.find({ _id: roomId, hostUserId: this.userId }, { fields: HOST_ROOM_FIELDS }),
    RoomTallies.find({ roomId }),
    RoomQuestions.find({ roomId, status: { $ne: 'hidden' } }, { fields: { seatId: 0, voters: 0 } }),
  ]
})

// The presenter's own live room on a slate (by its share id), if they have one: a room opened from Ask Slatebox, by an
// agent or in another tab is taken up by their presenting screen (CanvasToolbar), so its badge shows when presenting
// starts. Only the host's own room, with the fields rooms.forHost publishes.
Meteor.publish('rooms.liveForHost', async function (shareId) {
  if (!this.userId || typeof shareId !== 'string' || !/^[a-zA-Z0-9]{1,40}$/.test(shareId) || !roomsHere()) return this.ready()
  const slate = await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })
  if (!slate) return this.ready()
  return Rooms.find({ slateId: slate._id, hostUserId: this.userId, live: true }, { fields: HOST_ROOM_FIELDS, limit: 1 })
})

// The room's reactions as they come in (this pod's count of them), for the presenter's screen.
Meteor.publish('rooms.reactionsForHost', async function (roomId) {
  if (!this.userId || typeof roomId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(roomId) || !roomsHere()) return this.ready()
  const room = await Rooms.findOneAsync({ _id: roomId, hostUserId: this.userId }, { fields: { _id: 1 } })
  if (!room) return this.ready()
  let shown = false
  const unsubscribe = await roomFeeds.subscribe(roomId, {
    send: (event, data) => {
      if (event !== 'reactions') return
      if (!shown) this.added('roomReactions', roomId, data)
      else this.changed('roomReactions', roomId, data)
      shown = true
    },
  })
  this.onStop(() => unsubscribe?.())
  this.ready()
  return undefined
})

Meteor.methods({
  /** Admin › Phones › Join by phone: the setting, for this server's admins. */
  'rooms.adminSettings': async function adminSettings() {
    if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\'s admins see this.')
    return { on: roomsHere(), guests: await guestsMayJoin({ fresh: true }) }
  },
  'rooms.setGuests': async function setGuests(guests) {
    if (typeof guests !== 'boolean') throw new Meteor.Error('invalid_request', 'On or off.')
    if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error('forbidden', 'Only this server\'s admins change this.')
    await SystemSettings.rawCollection().updateOne({ _id: ROOMS_SETTING_ID }, { $set: { guests, by: this.userId, at: new Date() } }, { upsert: true })
    guestsCache = null
    return { on: roomsHere(), guests }
  },
})

Meteor.startup(async () => {
  await rooms.ensureIndexes().catch((error) => console.error('[rooms] indexes', error?.message)) // eslint-disable-line no-console
  await RoomAsks.rawCollection().createIndex({ slateId: 1, stepIndex: 1 }).catch((error) => console.error('[rooms] asks index', error?.message)) // eslint-disable-line no-console
  // Rooms whose time is up end within a minute, on one server.
  singleton('rooms.sweep', 60 * 1000, async () => {
    if (!roomsHere()) return
    await rooms.sweep().catch((error) => console.error('[rooms] sweep', error?.message)) // eslint-disable-line no-console
  })
})

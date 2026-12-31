// A Join by phone world for the drawing tests (scripts/rooms-reveal.test.mjs, scripts/rooms-join-card.test.mjs): the
// room store on in-memory collections (rooms-test-stores.mjs), a slate saved through the real save core and engine,
// a presentation deck, a live session, a file store for the QR picture, and the action registry with rooms on.
import { createRequire } from 'node:module'
import { createRooms } from '../web/app/server/rooms/core.mjs'
import { createRoomAsks } from '../web/app/server/rooms/asks.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { fakeCollection, roomCollections } from './rooms-test-stores.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { createDrawnQuestions } from '../web/app/server/rooms/drawn-questions.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
export const { applyPlanToJSON, normalizePlan, validatePlan } = appRequire('slateboxjs/operations')

export const note = (id, text, x = 100, y = 100) => ({ options: { id, text, xPos: x, yPos: y, width: 180, height: 100, vectorPath: 'rectangle' }, relationships: { associations: [] } })

export const HOST = 'hostUserAAAAAAAAA'
export const SHARE = 'talk'

export function roomsWorld({ on = true, live = true } = {}) {
  const clock = { t: 1_000_000 }
  const slates = memoryDriverCollection()
  slates.docs.set('slate-1', {
    _id: 'slate-1',
    shareId: SHARE,
    userId: HOST,
    orgId: null,
    revision: 1,
    options: { name: 'All hands' },
    nodes: [note('title', 'Q3 all hands', 100, 100), note('agenda', 'Agenda', 400, 100), note('plan', 'The plan', 100, 600)],
    ...(live && { livePresentation: { sessionId: 'session-1', step: 0, revision: 0, expiresAt: clock.t + 600_000, deck: { name: 'Talk', viewpoints: [{ nodeIds: ['title', 'agenda'], narrative: '' }, { nodeIds: ['plan'], narrative: '' }] } } }),
  })
  const current = () => structuredClone(slates.docs.get('slate-1'))
  const deck = { _id: 'deck-1', slateShareId: SHARE, userId: HOST, version: 1, name: 'Talk', viewpoints: [{ nodeIds: ['title', 'agenda'], narrative: 'Welcome' }, { nodeIds: ['plan'], narrative: 'The plan' }] }
  const collections = roomCollections()
  let n = 0
  const rooms = createRooms({ collections, serverKey: 'test-key-rooms-drawing', now: () => clock.t, newId: () => `id${String(++n).padStart(10, '0')}`, origin: () => 'https://app.example' })
  const asks = fakeCollection('roomAsks')
  let askN = 0
  const roomAsks = createRoomAsks({ collection: asks, now: () => clock.t, newId: () => `ask${String(++askN).padStart(8, '0')}` })
  const drawnQuestions = createDrawnQuestions({ collection: createMemoryCollection('drawnQuestions') })
  const saveCore = createSlateSaveCore({ slates, events: memoryDriverCollection(), now: () => clock.t })
  const saves = []
  const files = new Map()
  const removedFiles = []
  let fileN = 0
  const runs = []
  const deps = {
    rooms,
    roomAsks,
    drawnQuestions,
    saveCore: { ...saveCore, save: (request) => { saves.push(request); return saveCore.save(request) } },
    applySlateOperationPlanToJSON: applyPlanToJSON,
    operationRuns: { findOneAsync: async () => null, insertAsync: async (run) => { runs.push(run) } },
    async resolveSlateForUser(shareId, userId) {
      if (shareId !== SHARE) return null
      if (userId === HOST) return { slate: current(), canRead: true, canEdit: true }
      if (userId === 'reader') return { slate: current(), canRead: true, canEdit: false }
      return null
    },
    photos: {
      async store({ userId, bytes, type, ext }) {
        const key = `2026/12/03/u_${userId}_${String(++fileN).padStart(4, '0')}.${ext}`
        files.set(key, { bytes, type })
        return { key, url: `/files/${key}` }
      },
      async remove(key) { removedFiles.push(key); files.delete(key) },
      async removeAtOnce(key) { removedFiles.push(key); files.delete(key) },
    },
    photoAllowed: (url) => typeof url === 'string' && files.has(url.replace(/^\/files\//, '')),
    latestPresentation: async (shareId, userId) => (shareId === SHARE && userId === HOST ? structuredClone(deck) : null),
    publishedPresentation: async () => null,
    savePresentation: async (id, set) => { if (id === deck._id) Object.assign(deck, structuredClone(set)) },
    // The live session's deck as MongoDB updates it (dotted paths): the steps.mjs write, on the same slate record.
    liveSessions: {
      boards: {
        async updateOne(selector, update) {
          const doc = slates.docs.get(selector._id)
          if (!doc || doc.livePresentation?.sessionId !== selector['livePresentation.sessionId']) return { matchedCount: 0 }
          for (const [path, value] of Object.entries(update.$set || {})) {
            const keys = path.split('.')
            keys.slice(0, -1).reduce((at, key) => at[key], doc)[keys.at(-1)] = structuredClone(value)
          }
          return { matchedCount: 1 }
        },
      },
    },
  }
  const registry = createAppRegistry({ rooms: on, deps, now: () => clock.t })
  const person = (userId = HOST) => ({ kind: 'person', userId, tokenId: null, scopes: ['slates:read', 'slates:write', 'slates:delete', 'slates:share'] })
  const run = (id, input, who = person()) => registry.run(who, id, input).then((r) => r.body)
  const nodeIds = () => current().nodes.map((node) => node.options.id)
  const nodeText = (id) => current().nodes.find((node) => node.options.id === id)?.options?.text
  return { registry, deps, rooms, collections, asks, slates, current, deck, saves, runs, files, removedFiles, clock, person, run, nodeIds, nodeText }
}

/** A room on the talk with `seats` phones joined by its QR link. → { opened, roomId, tokens }. */
export async function roomWithSeats(w, count = 3, settings = {}) {
  const opened = await w.run('rooms.open', { shareId: SHARE, settings })
  const roomId = opened.room.roomId
  const code = opened.code.replace('-', '')
  const k = opened.link.split('#k=')[1]
  const tokens = []
  for (let i = 0; i < count; i += 1) tokens.push((await w.rooms.join({ code, k, nickname: `Person ${i + 1}`, bucket: `b${i}` })).token)
  return { opened, roomId, tokens }
}

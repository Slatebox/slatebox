// Servers of Slatebox around one database, for the shared links' tests: a real MongoDB (rooms-mongo.mjs) with the declared
// indexes, the real core, file reader, renderer and routes, each server with its own memory and queue, one file store
// between them. A slate, its presentation with speaker notes, and people of every kind the sharing rule knows.
import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import express from 'express'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { ensureIndexes } from '../web/app/server/indexes/ensure.mjs'
import { createExportLane } from '../web/app/server/common/slate-export.mjs'
import { createSharedLinks } from '../web/app/server/shared-links/core.mjs'
import { createLinkFiles } from '../web/app/server/shared-links/files.mjs'
import { createDrawLate, createDrawNow } from '../web/app/server/shared-links/draw.mjs'
import { createSharedRoutes } from '../web/app/server/shared-links/routes.mjs'
import { keepNotes } from '../web/app/imports/api/common/speaker-notes.mjs'
import { openDatabase } from './rooms-mongo.mjs'

export const ORIGIN = 'https://slatebox.test'
export const SPOKEN = 'Say the merger is off'
export const LATER = 'Written after sharing'
export const PHOTO = 'https://files.slatebox.test/2026/12/22/u_owner000000000001_abc.png'
const letters = 'ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz23456789'
export const randomId = (n = 22) => [...randomBytes(n)].map((b) => letters[b % letters.length]).join('')

export const note = (id, text, x = 100, y = 100, extra = {}) => ({
  options: { id, text, xPos: x, yPos: y, width: 180, height: 100, vectorPath: 'rectangle', backgroundColor: '#ffe28a', ...extra },
  relationships: { associations: [] },
})
export function makeSlate({ _id = 'slate-1', shareId = 'plan', userId = 'owner', ...extra } = {}) {
  const nodes = [note('a', 'Checkout service'), note('b', 'Payments', 420), note('c', 'Ledger', 740, 100, { image: PHOTO })]
  nodes[0].relationships.associations = [{ id: 'l1', parentId: 'a', childId: 'b', label: 'charges', showChildArrow: true }]
  return { _id, shareId, userId, revision: 7, lastSaved: 1000, created: 900, options: { id: _id, name: 'Checkout architecture', isPrivate: true, containerStyle: { backgroundColor: '#ffffff' }, ...extra.options }, nodes, ...Object.fromEntries(Object.entries(extra).filter(([key]) => key !== 'options')) }
}
const STEPS = [
  { nodeIds: ['a', 'b', 'c'], layout: 'overview', kicker: 'Start', narrative: 'How checkout works' },
  { nodeIds: ['b'], layout: 'group', kicker: 'Then', narrative: 'Payments charge the card' },
]
// speaker notes as the app keeps them, so each belongs to its step (a made-up key would match none, and prove nothing)
export const makeDeck = (extra = {}) => ({
  _id: 'deck1', slateShareId: 'plan', userId: 'owner', version: 3, name: 'Checkout talk', author: 'Ada Lovelace', showNarrative: true, // (as Present saves it, until its person switches captions off)
  viewpoints: STEPS, speakerNotes: keepNotes(STEPS, [SPOKEN, SPOKEN]),
  ...extra,
})

const PEOPLE = [
  { _id: 'owner', emails: [{ address: 'ada@example.test' }], profile: { firstName: 'Ada', lastName: 'Lovelace' } },
  { _id: 'other', emails: [{ address: 'ben@example.test' }] },
  { _id: 'manager' }, { _id: 'editor' },
  { _id: 'guest', isAnonymous: true },
  { _id: 'student', classroom: { student: true, ageBand: '13-17' } },
]
const SCOPES = ['slates:read', 'slates:write', 'slates:share']
// a signed-in session holds every permission (actions/principal.mjs)
export const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: SCOPES })
export const agent = (userId, name = 'Planner') => ({ kind: 'agent', userId, tokenId: `token-${userId}`, tokenName: name, scopes: SCOPES })

export async function makeLinksWorld(t, { slates = [makeSlate()], decks = [makeDeck()], people = PEOPLE } = {}) {
  const { db, close } = await openDatabase('slatebox_links_')
  const shut = []
  t.after(async () => {
    await Promise.all(shut.map((stop) => stop()))
    await close()
  })
  await ensureIndexes({ collection: (name) => db.collection(name), specs: ALL_INDEXES.filter(([name]) => name.startsWith('sharedLink')), log: { error() {}, log() {} } })
  await db.collection('users').insertMany(structuredClone(people))
  if (slates.length) await db.collection('slates').insertMany(structuredClone(slates))
  if (decks.length) await db.collection('slatePresentations').insertMany(structuredClone(decks))
  const kept = new Map() // the file store: key → { bytes, contentType }
  const world = {
    db, kept, clock: 0, on: true, drawings: 0, reads: 0, asked: [], slowReads: 0, failStore: false, archived: new Set(), roles: {}, invite: null, whileKeeping: null, whileRemoving: null, counted: [], solids: false,
    now: () => Date.now() + world.clock,
    slate: (shareId = 'plan') => db.collection('slates').findOne({ shareId }),
    link: (id) => db.collection('sharedLinks').findOne({ _id: id }),
    versions: () => db.collection('sharedLinkVersions').find({}).toArray(),
  }
  const store = {
    async put({ key, bytes, contentType }) { await world.whileKeeping?.(); kept.set(key, { bytes: Buffer.from(bytes), contentType }) },
    async read(key) {
      world.reads += 1
      if (world.slowReads) await new Promise((resolve) => { setTimeout(resolve, world.slowReads) })
      return kept.get(key)?.bytes ?? null
    },
    async remove(key) {
      if (world.failStore) throw new Error('the store does not answer')
      await world.whileRemoving?.(key)
      kept.delete(key)
    },
  }
  /** One more server over the same database. options: createSharedRoutes'. */
  world.server = async (options = {}) => {
    // options.collection(name, collection): one of this server's own, for a server that stops or stands still half way
    const own = (name) => options.collection?.(name, db.collection(name)) ?? db.collection(name)
    const lane = createExportLane()
    const late = createDrawLate({ lane })
    // world.asked: what each read of a version brought back (the names of its fields)
    const versions = new Proxy(own('sharedLinkVersions'), {
      get(target, name) {
        const its = target[name]
        if (name !== 'findOne') return typeof its === 'function' ? its.bind(target) : its
        return async (...args) => {
          const row = await target.findOne(...args)
          world.asked.push(Object.keys(row || {}))
          return row
        }
      },
    })
    const files = createLinkFiles({ store, versions, newName: () => randomId(32), now: world.now, draw: (...args) => { world.drawings += 1; return late(...args) }, ...options.files })
    const links = createSharedLinks({
      links: own('sharedLinks'), versions, slates: db.collection('slates'), users: db.collection('users'), files,
      draw: createDrawNow({ lane, ...options.draw }), newId: randomId, now: world.now, on: () => world.on, solids: () => world.solids, copies: options.copies, plain: options.plain,
      projectRoleOf: async (board, user) => world.roles[user._id] || null,
      inArchive: async (board) => world.archived.has(board.projectId),
      goesWithClass: async (board) => Boolean(await world.goesWithClass?.(board)),
      deckOf: (shareId, principal) => db.collection('slatePresentations').findOne({ slateShareId: shareId, userId: principal.userId }, { sort: { version: -1 } }),
      inviteOf: async () => world.invite,
      count: { made: (link, by) => world.counted.push(['made', by.kind]), off: (link, by) => world.counted.push(['off', by.kind]) },
    })
    const app = express()
    app.use(createSharedRoutes({ links, files, origin: () => ORIGIN, count: (step, kind, link) => world.counted.push([step, kind, link._id]), ...options.routes }))
    app.use((req, res) => res.status(200).type('html').send('<p>the app</p>'))
    const http = createServer(app)
    await new Promise((resolve) => { http.listen(0, '127.0.0.1', resolve) })
    shut.push(() => new Promise((resolve) => { http.closeAllConnections?.(); http.close(resolve) }))
    const base = `http://127.0.0.1:${http.address().port}`
    // a visitor: no cookie, no token
    const get = (path, init = {}) => fetch(base + path, { redirect: 'manual', ...init, headers: { accept: 'text/html,*/*', ...init.headers } })
    return { links, files, get, base }
  }
  return world
}

/** What the actions' deps need of the links world (server/shared-links/meteor.js gives the app's own), for makeExecWorld. */
export function actionDeps(world, server) {
  const { db } = world
  const slates = db.collection('slates')
  const mine = (shareId, userId) => db.collection('slatePresentations').findOne({ slateShareId: shareId, userId }, { sort: { version: -1 } })
  const created = []
  return {
    created,
    sharedLinks: server.links,
    appOrigin: () => ORIGIN,
    // the token's own rule: its account's slates, and public ones to read
    async authorizeTokenForSlate(token, shareId, write) {
      const slate = await slates.findOne({ shareId })
      const owner = Boolean(slate) && slate.userId === token.userId
      return { slate, authorized: owner || (Boolean(slate) && !write && (slate.options.isPublic === true || Boolean(world.roles[token.userId]))), access: { canEdit: owner, isOwner: owner } }
    },
    async resolveSlateForUser(shareId, userId) {
      const slate = await slates.findOne({ shareId })
      return slate ? { slate, canRead: slate.userId === userId || slate.options.isPublic === true || Boolean(world.roles[userId]), canEdit: slate.userId === userId } : null
    },
    latestPresentation: mine,
    publishedPresentation: (shareId) => db.collection('slatePresentations').findOne({ slateShareId: shareId, isPublished: true }),
    publishedBy: (userId) => db.collection('slatePresentations').find({ userId, isPublished: true }).toArray(),
    async publishedDeck(principal, id) {
      const deck = await db.collection('slatePresentations').findOne({ _id: id, userId: principal.userId, isPublished: true })
      if (!deck) throw Object.assign(new Error('gone'), { status: 404, code: 'not_found' })
      return { name: deck.name, shareId: deck.slateShareId }
    },
    async unpublishDeck(principal, id) {
      const { modifiedCount } = await db.collection('slatePresentations').updateOne({ _id: id, userId: principal.userId, isPublished: true }, { $unset: { isPublished: '' } })
      if (!modifiedCount) throw Object.assign(new Error('gone'), { status: 404, code: 'not_found' })
      return { shareId: 'plan' }
    },
    inviteOf: async () => world.invite,
    loadUser: (userId) => db.collection('users').findOne({ _id: userId }),
    generateShareId: async () => randomId(9),
    newId: () => randomId(17),
    saveCore: { async create({ row }) { created.push({ row }); return { revision: 1 } } },
    async copyPresentation(presentation, { shareId, sourceShareId, user }) { created.at(-1).deck = { ...presentation, slateShareId: shareId, sourceShareId, userId: user._id } },
  }
}

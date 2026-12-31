// Publishing a presentation again (server/methods/presentations.js publish, published-deck.mjs): the new version goes up in one
// write before the one before comes down, so its link always plays one whole version, whatever fails and whoever else publishes.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/publish-order.test.mjs
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import { afterEach, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const app = '../web/app/server'
await import(`${app}/permissions.js`)
await import(`${app}/methods/slates.js`)
const { publishedDeckOf } = await import(`${app}/methods/presentations.js`)
const { PUBLISHED_ORDER, replacedDecks } = await import(`${app}/methods/published-deck.mjs`)

const { db } = meteor
const raw = db.slatePresentations
const LAYOUT = { nodes: [{ nodeId: 'a', description: 'First', metrics: { bbox: { x: 0, y: 0, width: 100, height: 40 } }, childrenNodes: [] }] }
const drawing = (color) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><rect width="100" height="40" fill="${color}"/></svg>`
const COLOR = { 1: '#111111', 2: '#222222', 3: '#333333' }
const LARGE = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse">${'<rect width="1" height="1"/>'.repeat(200)}</pattern></defs>${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(300)}</svg>`
const UNREADABLE = '<svg xmlns="http://www.w3.org/2000/svg"><g><rect'
const deck = (_id, userId, version, over = {}) => ({ _id, slateShareId: 'planShare', userId, orgId: 'A', author: userId, version, updated: 10, timestamp: 10, presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative: `old ${version}` }], ...over })

const methods = ['updateOne', 'findOneAndUpdate']
const real = Object.fromEntries(methods.map((name) => [name, raw[name]]))
// before(name, query, update) runs ahead of each write of a deck; one that throws is a write that failed
// (the caption a page saved before it published is no write of the publish)
const captions = new AsyncLocalStorage()
function onWrite(before) {
  for (const name of methods) raw[name] = async function write(query, update, ...rest) { if (!captions.getStore()) await before(name, query, update); return real[name].call(raw, query, update, ...rest) }
}
const asBefore = () => { for (const name of methods) raw[name] = real[name] }
afterEach(asBefore)

beforeEach(async () => {
  asBefore()
  meteor.resetDb()
  for (const _id of ['own', 'lee']) await db.users.insertOne({ _id, orgId: 'A', isOrgOwner: _id === 'own', teams: [{ orgId: 'A', owner: _id === 'own', via: 'invite' }], profile: { firstName: _id }, emails: [{ address: `${_id}@example.com`, verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', nodes: [{ options: { id: 'a', text: 'First', xPos: 0, yPos: 0, width: 100, height: 40 } }], options: { name: 'Plan', isPrivate: true } })
  await db.slateAccess.insertOne({ _id: 'g1', slateId: 'plan', userId: 'lee', owningUserId: 'own', orgId: 'A', type: 'private', slateAccessPermissionId: 'EDIT' })
  // the first was edited last: the link must not play it for that
  await raw.insertMany([deck('d1', 'own', 1, { updated: 99 }), deck('d2', 'own', 2), deck('d3', 'own', 3), deck('lees', 'lee', 1)])
})

// what PresentSlate sends when a caption was typed over: saved, and only then what this page has (handlePresentationUpdate)
const saveCaption = (version, narrative, { userId = 'own', read }) => captions.run(true, async () => {
  const step = { nodeIds: ['a'], narrative }, { _id: presentationId } = await raw.findOne({ slateShareId: 'planShare', userId, version })
  await meteor.call('presentations.update', { userId }, { presentationId, marks: true, viewpoints: [step], updatedViewpoint: step, before: { nodeIds: ['a'], narrative: read } })
})
// the database keeps the time to the millisecond: each publish here starts in one of its own, as a person's do
const send = async (version, narrative, { userId = 'own', svg = drawing(COLOR[version]) } = {}) => (await new Promise((r) => setTimeout(r, 2)), meteor.call('presentations.publish', { userId }, { slateShareId: 'planShare', version, svg, rawSVG: '', presentationData: LAYOUT, viewpoints: [{ nodeIds: ['a'], narrative }] }))
// a person who types a caption and publishes: the caption first, once, then the drawing with it
const publish = async (version, how = {}) => {
  const stored = await raw.findOne({ slateShareId: 'planShare', userId: how.userId ?? 'own', version }), read = stored?.viewpoints[0].narrative
  if (stored && read !== `new ${version}`) await saveCaption(version, `new ${version}`, { ...how, read })
  return send(version, `new ${version}`, how)
}
const unpublish = (presentationId, userId = 'own') => meteor.call('presentations.unpublish', { userId }, { presentationId })
const marked = async () => (await raw.find({ isPublished: true }).toArray()).map((row) => row._id).sort()
const visit = async () => (await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation
const listed = async (userId = 'own') => (await meteor.call('presentations.forPlayer', { userId }, { slateShareId: 'planShare', asPublished: false })).presentations.filter((row) => row.isPublished).map((row) => row._id)
const whole = (row, version) => { assert.equal(row._id, `d${version}`); assert.ok(row.svg.includes(COLOR[version])); assert.equal(row.viewpoints[0].narrative, `new ${version}`) }

test('whoever opens the link before, between and after the writes sees the whole version before or the whole new one', async () => {
  await publish(1)
  const seen = []
  onWrite(async () => { const row = await visit(); assert.ok(row, 'the link always plays'); whole(row, row.version); seen.push(row.version) })
  await publish(2)
  asBefore()
  whole(await visit(), 2)
  assert.deepEqual(seen, [1, 2], 'the version before until the new one is up, the new one while the other comes down')
  assert.deepEqual(await marked(), ['d2'])
})

test('a caption another tab saved since stands when this page publishes what it read before', async () => {
  await publish(1)
  await saveCaption(1, 'from the other tab', { read: 'new 1' })
  await send(1, 'new 1', { svg: drawing('#abcdef') })
  const row = await visit()
  assert.ok(row.svg.includes('#abcdef'), 'the drawing is the one just sent')
  assert.equal(row.viewpoints[0].narrative, 'from the other tab')
  // and a caption typed over there is refused here, not lost without a word
  await assert.rejects(saveCaption(1, 'typed here', { read: 'new 1' }), { error: 'presentation-changed' })
  assert.equal((await visit()).viewpoints[0].narrative, 'from the other tab')
})

test('what another window saves between this one\'s reading and its writing is not written over', async () => {
  await publish(1)
  let once = true
  onWrite(async (_name, query, change) => {
    if (!once || query._id !== 'd1' || !change.$set?.isPublished) return
    once = false
    await saveCaption(1, 'saved in between', { read: 'new 1' })
  })
  await send(1, 'new 1')
  asBefore()
  assert.equal(once, false, 'there was a write to come between')
  assert.equal((await raw.findOne({ _id: 'd1' })).viewpoints[0].narrative, 'saved in between')
})

test('the version playing published again is changed in place, in one write', async () => {
  await publish(1)
  const seen = []
  onWrite(async () => { seen.push((await visit())?.svg.includes(COLOR[1])) })
  await publish(1, { svg: drawing('#abcdef') })
  asBefore()
  assert.deepEqual(seen, [true])
  assert.ok((await visit()).svg.includes('#abcdef'))
  assert.deepEqual(await marked(), ['d1'])
})

test('a publish whose first write fails says so and leaves the version before untouched', async () => {
  await publish(1)
  await saveCaption(2, 'new 2', { read: 'old 2' })
  const before = await raw.find({}).toArray()
  onWrite(async () => { throw new Error('the database is away') })
  await assert.rejects(send(2, 'new 2'), /the database is away/)
  asBefore()
  assert.deepEqual(await raw.find({}).toArray(), before)
  whole(await visit(), 1)
})

test('a refused publish writes nothing', async () => {
  await publish(1)
  let writes = 0
  onWrite(async () => { writes += 1 })
  await assert.rejects(publish(7), { error: 'presentation-not-found' })
  await assert.rejects(publish(2, { svg: LARGE }), /too large to show\. The version published before stays published\./)
  await assert.rejects(publish(2, { svg: UNREADABLE }), { reason: 'This presentation was not published: its drawing can\'t be read. The version published before stays published.' })
  assert.equal(writes, 0)
  whole(await visit(), 1)
})

test('a first publish that is refused does not speak of a version before', async () => {
  await assert.rejects(publish(1, { svg: LARGE }), (error) => /too large to show\.$/.test(error.reason))
  await assert.rejects(publish(1, { svg: UNREADABLE }), { reason: 'This presentation was not published: its drawing can\'t be read.' })
  assert.equal(await visit(), null)
})

test('a presentation deleted while it was being published is not found, and the one before stays', async () => {
  await publish(1)
  onWrite(async (name, query) => { if (query._id === 'd2') await raw.deleteOne({ _id: 'd2' }) })
  await assert.rejects(publish(2), { error: 'presentation-not-found' })
  assert.deepEqual(await marked(), ['d1'])
})

test('when the one before cannot be taken down, the person is told their link, it plays the new one and one version is listed', async (t) => {
  await publish(1)
  const warned = t.mock.method(console, 'warn', () => {})
  onWrite(async (name) => { if (name === 'findOneAndUpdate') throw new Error('the database is away') })
  assert.match(await publish(2), /\/present\/planShare$/)
  // (the share picture of the first publish is drawn beside this and may say something of its own)
  assert.equal(warned.mock.calls.filter((call) => /take down the version/.test(call.arguments[0])).length, 1)
  assert.deepEqual(await marked(), ['d1', 'd2'], 'the one before is still marked')
  whole(await visit(), 2)
  assert.deepEqual(await listed(), ['d2'])
  asBefore()
  await publish(3)
  assert.deepEqual(await marked(), ['d3'], 'the next publish takes both down')
})

test('a version still to be taken down does not come back when the one playing is taken down', async (t) => {
  await publish(1)
  t.mock.method(console, 'warn', () => {})
  onWrite(async (name) => { if (name === 'findOneAndUpdate') throw new Error('the database is away') })
  await publish(2)
  asBefore()
  const seen = []
  onWrite(async () => { seen.push((await visit())?.version ?? null) })
  await unpublish('d2')
  asBefore()
  assert.deepEqual(seen, [2, 2])
  assert.equal(await visit(), null)
  assert.deepEqual(await marked(), [])
})

test('one person publishing two versions at once ends with one published, the later', async () => {
  await publish(1)
  const order = []
  onWrite(async (name, query, update) => { if (update.$currentDate) { order.push(query._id); await new Promise((r) => setTimeout(r, 3)) } })
  await Promise.all([publish(2), publish(3)])
  asBefore()
  const [last] = await raw.find({ isPublished: true }).sort(PUBLISHED_ORDER).toArray()
  assert.equal(order.length, 2)
  assert.deepEqual(await marked(), [last._id])
  assert.equal((await visit())._id, last._id)
})

test('the slower of two publishes takes its own down when the other went up after it', async () => {
  // the second is up and has finished its cleaning up before the first one starts its own
  let second = null
  onWrite(async (name, query, update) => {
    if (name === 'findOneAndUpdate' && !second) { second = publish(3); await second }
  })
  await publish(1)
  await publish(2)
  asBefore()
  assert.ok(second)
  assert.deepEqual(await marked(), ['d3'])
  whole(await visit(), 3)
})

test('a version published again while another publish takes it down stays up', async () => {
  let again = null
  onWrite(async (name, query) => {
    if (name === 'findOneAndUpdate' && query._id === 'd1' && !again) { again = publish(1, { svg: drawing('#abcdef') }); await again }
  })
  await publish(1)
  await publish(2)
  asBefore()
  assert.ok(again)
  assert.deepEqual(await marked(), ['d1'])
  assert.ok((await visit()).svg.includes('#abcdef'))
})

test('two people publishing: the link plays the one published last, and an editor\'s own stays theirs to take down', async () => {
  const LEE = { userId: 'lee', svg: drawing('#1ee1ee') }
  await publish(1)
  await publish(1, LEE)
  assert.equal((await visit())._id, 'lees')
  assert.deepEqual([await listed(), await listed('lee')], [['d1'], ['lees']])
  await publish(2)
  whole(await visit(), 2)
  assert.deepEqual(await marked(), ['d2', 'lees'])
})

test('which decks have lost their place', async () => {
  const at = (ms) => new Date(ms)
  const ids = async (rows, mayEdit) => (await replacedDecks(rows, mayEdit)).map((row) => row._id)
  // published before the order was kept: none is taken down for another
  assert.deepEqual(await ids([{ _id: 'a', userId: 'own' }, { _id: 'b', userId: 'own' }, { _id: 'c', userId: 'lee' }], () => false), [])
  const rows = [{ _id: 'a', userId: 'own', publishedAt: at(2) }, { _id: 'b', userId: 'own', publishedAt: at(1) }, { _id: 'c', userId: 'lee' }, { _id: 'd', userId: 'pat' }]
  assert.deepEqual(await ids(rows, (id) => id === 'lee'), ['b', 'd'])
})

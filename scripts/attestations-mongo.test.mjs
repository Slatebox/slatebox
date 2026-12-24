// Whether the reviewer changed the slate (server/attestations changersSince), over the rows the app's own save core writes
// to a real MongoDB: 'no' never stands where the reviewer may have changed it.
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { applyAddComponent } from '../web/app/server/actions/component-add-op.mjs'
import { applyToCanvas } from '../web/app/server/actions/slate-operations.mjs'
import { ideasReveal } from '../web/app/server/actions/ideas.mjs'
import { shapesApply } from '../web/app/server/actions/shapes.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { brandApply } from '../web/app/server/actions/brand.mjs'
import { slatesUndo, slatesRedo } from '../web/app/server/actions/slate-undo.mjs'
import { canonicalSlate } from '../web/app/server/attestations/canonical.mjs'
import { createAttestations } from '../web/app/server/attestations/core.mjs'
import { createStudentMarks } from '../web/app/server/roster/student-marks.mjs'
import { createAttestationStore, slateChangersFrom } from '../web/app/server/attestations/store.mjs'

const skip = replicaSetUnavailable('ATTESTATIONS_MONGO_PORT')
let mongo
let n = 0
if (!skip) { before(async () => { mongo = await openReplicaSet('ATTESTATIONS_MONGO_PORT') }); after(() => mongo.close()) }

const BEN = { kind: 'person', userId: 'ben' }
const ANA = { kind: 'person', userId: 'ana' }
const agent = (tokenId = 't1') => ({ kind: 'agent', userId: 'ana', tokenId })
const SERVER = { kind: 'system', userId: null }
const note = (id) => ({ options: { id, text: id, xPos: 1, yPos: 1, width: 9, height: 9 }, relationships: { associations: [] } })
const row = (id, nodes = []) => ({ _id: id, shareId: id, userId: 'ben', orgId: 'o', options: { id, name: id }, nodes })

function world() {
  const db = mongo.client.db(`attestations_${(n += 1)}`)
  const [slates, events] = [db.collection('slates'), db.collection('slateEvents')]
  const core = createSlateSaveCore({ slates, events })
  let ids = 0
  const attestations = createAttestations({
    store: createAttestationStore({ attestations: db.collection('slateAttestations'), keys: db.collection('attestationKeys') }),
    resolveSlateForUser: async (shareId) => ({ slate: await slates.findOne({ shareId }), canRead: true, canEdit: true }),
    loadUser: async (_id) => ({ _id, orgId: 'o', profile: { firstName: _id } }),
    loadUsers: async (list) => list.map((_id) => ({ _id, profile: { firstName: _id } })),
    slateChangers: slateChangersFrom(events), lastAttested: async () => null, findSlate: (shareId) => slates.findOne({ shareId }), record: async () => {},
    newId: () => `att${String((ids += 1)).padStart(20, '0')}`, now: () => Date.now(), origin: () => 'https://app.example', retention: () => 730, signingKey: () => Buffer.alloc(32, 7),
  })
  const add = (id, actor, source) => core.save({ slateId: 's', actor, source, build: (current) => ({ set: { nodes: [...current.nodes, note(id)] } }) })
  const answer = async () => (await attestations.attest(BEN, { shareId: 's', note: 'Read it.' })).attestation.ownChange
  // The newest record as it was written before a slate's place stood beside its content: sealed in it, with everything else.
  const older = async () => {
    const records = db.collection('slateAttestations')
    const [last] = await records.find({ slateId: 's' }).sort({ seq: -1 }).limit(1).toArray()
    const { text, hash, bytes } = canonicalSlate(await slates.findOne({ _id: 's' }), { makersWords: true })
    await records.updateOne({ _id: last._id }, { $set: { content: text, contentHash: hash, contentBytes: bytes }, $unset: { placeHash: '', exactForAll: '' } })
  }
  return { slates, events, core, add, answer, older }
}

// The index by reviewer (server/indexes/slates.mjs) is made after the server is up and may fail: a deletion never waits for it.
test('deleting a student marks the versions they signed off, with no index on the records', { skip }, async () => {
  const db = mongo.client.db(`attestations_${(n += 1)}`)
  const records = db.collection('slateAttestations')
  await records.insertMany([
    { _id: 'a', slateId: 'gone', seq: 1, reviewer: { userId: 'stu', name: 'Stella Pupilson' }, slateDeleted: true },
    { _id: 'b', slateId: 's', seq: 1, reviewer: { userId: 'stu', name: 'Stella Pupilson' }, content: '{}' },
    { _id: 'c', slateId: 's', seq: 2, reviewer: { userId: 'ben', name: 'Ben Ode' }, changedBy: [{ userId: 'stu', name: 'Stella Pupilson' }] },
  ])
  assert.deepEqual((await records.indexes()).map((index) => index.name), ['_id_'])
  const marks = createStudentMarks({ slates: db.collection('slates'), slateTrash: db.collection('slateTrash'), events: db.collection('slateEvents'), comments: db.collection('comments'), slateAccess: db.collection('slateAccess'), attestations: records })
  for (let i = 0; i < 2; i += 1) {
    assert.equal(await marks('stu'), 0)
    assert.deepEqual((await records.find({ byStudent: true }).sort({ _id: 1 }).toArray()).map((one) => one._id), ['a', 'b'])
  }
  // the only change to a record is the mark
  assert.deepEqual(await records.findOne({ _id: 'c' }), { _id: 'c', slateId: 's', seq: 2, reviewer: { userId: 'ben', name: 'Ben Ode' }, changedBy: [{ userId: 'stu', name: 'Stella Pupilson' }] })
  assert.deepEqual(Object.keys(await records.findOne({ _id: 'b' })).sort(), ['_id', 'byStudent', 'content', 'reviewer', 'seq', 'slateId'])
})

test('there before the log, then saved once by an agent or by a migration', { skip }, async () => {
  for (const [actor, source] of [[agent(), 'operations'], [SERVER, 'migration']]) {
    const w = world()
    await w.slates.insertOne(row('s', [note('drawn-by-ben')]))
    await w.add('z', actor, source)
    assert.equal(await w.answer(), 'unconfirmed', source)
  }
})

test("a copy, an import or a library item an agent made of the reviewer's work", { skip }, async () => {
  for (const source of ['copy', 'import', 'library']) {
    const w = world()
    await w.core.create({ row: row('src', [note('drawn-by-ben')]), actor: BEN, source: 'create' })
    const copy = copyDocument(await w.slates.findOne({ _id: 'src' }), { id: 's', shareId: 's', user: { _id: 'ana', orgId: 'o' }, now: 5, name: 'Copy' })
    await w.core.create({ row: copy, actor: agent(), source })
    assert.equal(await w.answer(), 'unconfirmed', source)
  }
})

test('an agent that passes on what others did or said, or that nobody is known for', { skip }, async () => {
  for (const actor of [agent('cards:linear'), agent('agent:live:s1'), agent('recipe:r1'), agent('connector:slack:ana'), agent(null), { kind: 'agent', userId: null, tokenId: 't1' }, { ...agent(), kind: 'something-new' }, { ...agent(), source: 'something-new' }]) {
    const w = world()
    await w.core.create({ row: row('s'), actor: ANA, source: 'create' })
    await w.answer()
    const { source = 'operations', ...who } = actor
    await w.add('a', who, source)
    assert.equal(await w.answer(), 'unconfirmed', JSON.stringify(actor))
  }
})

test("a private round revealed by someone's agent: the reviewer's own idea may be among the notes", { skip }, async () => {
  const w = world()
  await w.core.create({ row: row('s', [note('a')]), actor: agent(), source: 'create' })
  assert.equal(await w.answer(), 'no')
  const round = { id: 'r1', status: 'open', anonymous: true, ideas: [{ id: 'i1', by: 'ben', text: "Ben's idea" }] }
  const ideas = { claimReveal: async () => ({ claimed: true, round, doc: { _id: 's', round } }), finishReveal: async () => ({ _id: 's', round }), releaseReveal: async () => {}, read: async () => ({ _id: 's', round }) }
  const deps = { ideas, saveCore: w.core, applySlateOperationPlanToJSON: applyPlanToJSON, operationRuns: { findOneAsync: async () => null, insertAsync: async () => 'run' }, loadUser: async (_id) => ({ _id }) }
  await ideasReveal.handler({ ...agent(), scopes: ['slates:write'] }, {}, { deps, resource: await w.slates.findOne({ _id: 's' }), now: () => Date.now() })
  assert.ok((await w.slates.findOne({ _id: 's' })).nodes.some((one) => one.options.text.includes("Ben's idea")), 'his idea is on the slate')
  assert.deepEqual((({ source, actor }) => [source, actor.kind, actor.userId])(await w.events.findOne({ _id: 's:2' })), ['reveal', 'agent', 'ana'])
  assert.equal(await w.answer(), 'unconfirmed')
})

test('a board an agent adds: from the shared library anyone may have made it, a built-in one nobody here did', { skip }, async () => {
  const component = 'launch-plan'
  for (const [named, answer] of [[{ library: { itemId: 'item1' } }, 'unconfirmed'], [{ component }, 'no']]) {
    const w = world()
    await w.core.create({ row: row('s', [note('a')]), actor: agent(), source: 'create' })
    assert.equal(await w.answer(), 'no')
    const deps = {
      saveCore: w.core, operationRuns: { findOneAsync: async () => null, insertAsync: async () => 'run' },
      library: { componentFor: async () => ({ item: { _id: 'item1' }, version: 1, workshop: catalogSamples[component](), count: async () => {} }), countBuiltinAdd: async () => {} },
    }
    const input = { shareId: 's', plan: { message: 'Add a board.', operations: [{ kind: 'add_component', ...named, expectedRevision: 1 }] } }
    await applyAddComponent(agent(), input, { deps, mode: 'save', now: () => Date.now(), idempotencyKey: 'k1', resource: await w.slates.findOne({ _id: 's' }) })
    assert.equal((await w.slates.findOne({ _id: 's' })).revision, 2)
    assert.equal(await w.answer(), answer, JSON.stringify(named))
  }
})

// What an action of an agent's needs to save on the slate, over the same save core.
const agentDeps = (w, more = {}) => ({
  saveCore: w.core, applySlateOperationPlanToJSON: applyPlanToJSON,
  operationRuns: { findOneAsync: async () => null, insertAsync: async () => 'run' }, loadUser: async (_id) => ({ _id, orgId: 'o' }), ...more,
})
const run = async (w, action, input, deps) => action.handler({ ...agent(), scopes: ['slates:write'] }, { shareId: 's', ...input }, { deps, mode: 'save', now: () => Date.now(), resource: await w.slates.findOne({ _id: 's' }) })
const lastSource = async (w) => (await w.events.find({ slateId: 's' }).sort({ revision: -1 }).limit(1).toArray())[0].source

test("a shape someone's agent puts on: from the shape library the reviewer may have drawn it; a built-in or just drawn one, not", { skip }, async () => {
  const CREST = 'M10 0 L20 8 L16 20 L4 20 L0 8 Z'
  for (const [title, shape, answer] of [
    ["the reviewer's own, shared with the team, by its id", (id) => `lib:${id}`, 'unconfirmed'],
    ["the reviewer's own, by its name", () => 'Bens crest', 'unconfirmed'],
    ['a built-in shape', () => 'ellipse', 'no'],
    ['a pack shape', () => 'pack:erd/table', 'no'],
    ['one she just had drawn', () => 'drawn-by-ana', 'no'],
    ['one the reviewer had drawn, not kept yet', () => 'drawn-by-ben', 'unconfirmed'],
  ]) {
    const w = world()
    let ids = 0
    const db = mongo.client.db(`attestations_${n}`)
    for (const userId of ['ana', 'ben']) await db.collection('drawings').insertOne({ _id: userId, userId, teamId: 'o', describe: 'a kite', model: 'm', createdAt: new Date(), candidates: [{ candidateId: `drawn-by-${userId}`, name: 'Kite', d: 'M50 0 L100 50 L50 100 L0 50 Z', fillRule: 'nonzero', aspect: 1 }] })
    const shapes = createShapeService({ shapes: db.collection('customShapes'), generations: db.collection('drawings'), newId: () => `shape${(ids += 1)}`, builtins: ['rectangle', 'ellipse'] })
    const his = await shapes.library.save({ userId: 'ben', teamId: 'o' }, { name: 'Bens crest', d: CREST, visibility: 'team', source: 'drawn' })
    await w.core.create({ row: row('s', [note('a')]), actor: agent(), source: 'create' })
    assert.equal(await w.answer(), 'no', title)
    const out = await run(w, shapesApply, { ids: ['a'], shape: shape(his.id) }, agentDeps(w, { shapes }))
    assert.equal(out.body.revision, 2, title)
    assert.equal(await lastSource(w), answer === 'no' ? 'operations' : 'library', title)
    assert.equal(await w.answer(), answer, title)
  }
})

test("the team's brand kit put on by someone's agent: the reviewer may have made it", { skip }, async () => {
  const w = world()
  await w.core.create({ row: row('s', [note('a')]), actor: agent(), source: 'create' })
  assert.equal(await w.answer(), 'no')
  const teamBrand = async () => ({ colors: [{ value: { name: 'Ink', value: '#123456', role: 'neutral' } }, { value: { name: 'Sun', value: '#ffcc00', role: 'accent' } }] })
  const out = await run(w, brandApply, {}, agentDeps(w, { teamBrand }))
  assert.deepEqual([out.outcome, out.revision, await lastSource(w)], ['saved', 2, 'brand'])
  assert.equal(await w.answer(), 'unconfirmed')
})

test("an agent's undo and redo put back what was there, whoever made it", { skip }, async () => {
  const w = world()
  const runs = mongo.client.db(`attestations_${n}`).collection('operationRuns')
  const operationRuns = {
    findOneAsync: (q, o) => runs.findOne(q, o), insertAsync: async (doc) => (await runs.insertOne({ _id: `run${doc.revision}`, ...doc })).insertedId,
    updateAsync: async (q, u) => (await runs.updateOne(q, u)).matchedCount, find: (q, o) => ({ fetchAsync: () => runs.find(q, o).toArray() }),
  }
  const deps = agentDeps(w, { operationRuns, resolveSlateForUser: async () => ({ slate: await w.slates.findOne({ _id: 's' }), canRead: true, canEdit: true }) })
  const notes = [note('a'), note('drawn-by-ben')]
  for (const one of notes) Object.assign(one.options, { width: 160, height: 80 })
  await w.core.create({ row: row('s', notes), actor: BEN, source: 'create' })
  const edit = async (operation) => applyToCanvas({ ...agent(), scopes: ['slates:write'] }, { shareId: 's', plan: { message: 'Edit.', operations: [operation] }, expectedRevision: (await w.slates.findOne({ _id: 's' })).revision }, { deps, mode: 'save', now: () => Date.now(), resource: await w.slates.findOne({ _id: 's' }) })
  const ids = async () => (await w.slates.findOne({ _id: 's' })).nodes.map((one) => one.options.id)
  await edit({ kind: 'delete_nodes', target: { ids: ['drawn-by-ben'] } })
  assert.deepEqual(await ids(), ['a'])
  assert.equal(await w.answer(), 'yes', 'he made the slate')
  assert.equal((await run(w, slatesUndo, {}, deps)).body.revision, 3)
  assert.ok((await ids()).includes('drawn-by-ben'), "Ben's note is back")
  assert.equal(await lastSource(w), 'undo')
  assert.equal(await w.answer(), 'unconfirmed')
  await edit({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'More' } })
  assert.equal(await w.answer(), 'no', "her agent's own edit")
  await run(w, slatesUndo, {}, deps)
  assert.equal(await w.answer(), 'unconfirmed')
  assert.equal((await run(w, slatesRedo, {}, deps)).body.revision, 6)
  assert.equal(await lastSource(w), 'undo')
  assert.equal(await w.answer(), 'unconfirmed')
})

test('a place in a trail is sealed but written past the log: given, changed or taken away', { skip }, async () => {
  const place = (w, up) => w.slates.updateOne({ _id: 's' }, up ? { $set: { 'options.up': { shareId: up } } } : { $unset: { 'options.up': '' } })
  const w = world()
  const words = note('a')
  words.options.text = 'He wrote "up":{ and "level":"x" here'
  await w.core.create({ row: row('s', [words]), actor: agent(), source: 'create' })
  assert.equal(await w.answer(), 'no', "a note's words are not a place")
  await w.add('b', agent(), 'operations')
  assert.equal(await w.answer(), 'no')
  await place(w, 'above')
  await w.add('c', agent(), 'operations')
  assert.equal(await w.answer(), 'unconfirmed', 'given')
  assert.equal(await w.answer(), 'no', 'nothing at all changed since: the same hash')
  await place(w, 'another')
  assert.equal(await w.answer(), 'unconfirmed', 'changed, and nothing saved')
  await place(w, null)
  await w.add('d', agent(), 'operations')
  assert.equal(await w.answer(), 'unconfirmed', 'taken away')
  await w.add('e', agent(), 'operations')
  assert.equal(await w.answer(), 'no', 'none then and none now')
  await w.slates.updateOne({ _id: 's' }, { $set: { 'options.level': 'component' } })
  await w.add('f', agent(), 'operations')
  assert.equal(await w.answer(), 'unconfirmed', 'its level')
})

test('after a record that sealed the place with the content: unchanged is no, a place given or taken away is not', { skip }, async () => {
  const cases = [
    ['unchanged, no place', false, async () => {}, 'no'],
    ['unchanged, with its place', true, async () => {}, 'no'],
    ['a place given', false, (w, place) => place('above'), 'unconfirmed'],
    ['taken away, nothing saved', true, (w, place) => place(null), 'unconfirmed'],
    ['taken away, then saved', true, async (w, place) => { await place(null); await w.add('b', agent(), 'operations') }, 'unconfirmed'],
    ['none then and none now, saved', false, (w) => w.add('b', agent(), 'operations'), 'no'],
  ]
  for (const [title, placed, change, expected] of cases) {
    const w = world()
    const place = (up) => w.slates.updateOne({ _id: 's' }, up ? { $set: { 'options.up': { shareId: up } } } : { $unset: { 'options.up': '' } })
    const made = row('s', [note('a')])
    await w.core.create({ row: { ...made, options: { ...made.options, creationBrief: 'A plan of the port' } }, actor: agent(), source: 'create' })
    if (placed) await place('above')
    await w.answer()
    await w.older()
    await change(w, place)
    assert.equal(await w.answer(), expected, title)
  }
})

test("no: made from nothing by someone else's agent, and later saves of the same kind; yes as soon as the log names the reviewer", { skip }, async () => {
  const w = world()
  await w.core.create({ row: row('s', [note('a')]), actor: agent(), source: 'create' })
  await w.add('b', agent('chat:c1'), 'operations')
  assert.equal(await w.answer(), 'no')
  assert.equal(await w.answer(), 'no', 'nothing changed since')
  await w.add('c', agent('session:c1'), 'operations')
  await w.add('d', SERVER, 'migration')
  assert.equal(await w.answer(), 'no')
  await w.add('e', agent(), 'operations')
  await w.add('f', agent(), 'operations')
  await w.events.deleteOne({ _id: 's:5' })
  assert.equal(await w.answer(), 'unconfirmed', 'a row was lost')
  await w.add('g', ANA, 'autosave')
  assert.equal(await w.answer(), 'unconfirmed', "a person's page")
  await w.add('h', { kind: 'agent', userId: 'ben', tokenId: 'cards:linear' }, 'operations')
  assert.equal(await w.answer(), 'yes')
})

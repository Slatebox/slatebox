// Whether the reviewer changed the slate (server/attestations changersSince), over the rows the app's own save core writes
// to a real MongoDB: 'no' never stands where the reviewer may have changed it.
import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { openReplicaSet, replicaSetUnavailable } from './mongo-replset.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { createAttestations } from '../web/app/server/attestations/core.mjs'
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
  return { slates, events, core, add, answer }
}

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

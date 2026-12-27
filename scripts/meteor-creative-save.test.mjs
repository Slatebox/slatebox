// creativeSlates.save (web/app/server/methods/creative-slates.js), run as Meteor runs it, for every creative
// kind. Walk D on TEST v2.32.0 (2026-12-13): "Hang Moon" on a guest slate from /new/moon-gallery answered
// "This slate is unavailable." and saved nothing, because the save read the slate through slateAsBoard,
// which knows only workshop boards. Every kind saves for its owner (a guest owner too) and an editor, and
// is refused for a viewer, a stranger, a visitor with no account, a draft of another kind and another board.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
await import('../web/app/server/methods/creative-slates.js')
const { creativeSlates } = await import('../web/app/imports/api/common/creativeSlates.mjs')
const { catalogPreset } = await import('slateboxjs/catalog')
const { catalogSamples } = await import('slateboxjs/workshops/samples')
const { validateWorkshop } = await import('slateboxjs/workshops/model')
const { proposeBoardChange } = await import('../web/app/imports/api/common/board-chat.mjs')
const { RULES_BACK_ON } = await import('../web/app/imports/api/common/team-move-words.mjs')
const { switchRulesOff } = await import('../web/app/server/team-export/format.mjs')
const { db } = meteor

let shares = 0
meteor.methods.set('slates.generateShareId', async () => 'share' + (++shares))

// A change a person makes on each kind's canvas (Hang Moon, the mix slider, a print's name, a field note).
const edits = {
  'moon-gallery': (model) => ({ ...model, hung: [...model.hung, 'moon'] }),
  'listening-room': (model) => ({ ...model, mix: 0.6 }),
  'focus-darkroom': (model) => ({ ...model, firstPrint: 'Lichen' }),
  'offline-handoff': (model) => ({ ...model, fieldNote: 'Badge fixed at Gate B.' }),
}
const kinds = [...creativeSlates.keys()].filter((kind) => kind !== 'workshop')

test('every creative kind but the workshop has a change in this file', () => {
  assert.deepEqual(kinds.slice().sort(), Object.keys(edits).sort())
})

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'owner', emails: [{ address: 'owner@example.com', verified: true }], profile: { name: 'Olive Owner' } },
    { _id: 'guest', isAnonymous: true, profile: { name: 'Guest' } },
    { _id: 'viewer', emails: [{ address: 'viewer@example.com', verified: true }] },
    { _id: 'editor', emails: [{ address: 'editor@example.com', verified: true }] },
    { _id: 'stranger', emails: [{ address: 'stranger@example.com', verified: true }] },
  ])
})

let requests = 0
const requestId = () => String(++requests).padStart(17, 'r')
async function createSlate(kind, userId = 'owner') {
  const shareId = await meteor.call('creativeSlates.create', { userId }, kind, '', requestId())
  const slate = await db.slates.findOne({ shareId })
  assert.equal(slate.creative.model.kind, kind)
  assert.equal(slate.creative.revision, 0)
  return slate
}
const grant = (slate, userId, permission) => db.slateAccess.insertOne({
  _id: `private_${userId}_${slate._id}`, slateId: slate._id, type: 'private', userId, owningUserId: slate.userId,
  slateAccessPermissionId: permission, accessKey: `k-${userId}`,
})
const stored = async (slate) => (await db.slates.findOne({ _id: slate._id })).creative
const refusedAs = (code) => (error) => error?.error === code

for (const kind of Object.keys(edits)) {
  test(`${kind}: its owner's change is saved, and the next revision goes on from it`, async () => {
    const slate = await createSlate(kind)
    const next = edits[kind](slate.creative.model)
    assert.equal(await meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 0, next), 1)
    const after = await stored(slate)
    assert.equal(after.revision, 1)
    assert.deepEqual(after.model, creativeSlates.get(kind).normalize(next))
    assert.notDeepEqual(after.model, slate.creative.model)
    // Undo puts it back, on the revision the change made.
    assert.equal(await meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 1, slate.creative.model), 2)
    assert.deepEqual((await stored(slate)).model, slate.creative.model)
    // An older revision is a teammate's change coming first: refused as stale, nothing written.
    await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 1, next), refusedAs('stale'))
    assert.equal((await stored(slate)).revision, 2)
  })

  test(`${kind}: a guest's own slate (from /new) saves for that guest`, async () => {
    const slate = await createSlate(kind, 'guest')
    const next = edits[kind](slate.creative.model)
    assert.equal(await meteor.call('creativeSlates.save', { userId: 'guest' }, slate.shareId, 0, next), 1)
    assert.deepEqual((await stored(slate)).model, creativeSlates.get(kind).normalize(next))
  })

  test(`${kind}: a person it is shared with to edit saves; a viewer, a stranger and a visitor with no account do not`, async () => {
    const slate = await createSlate(kind)
    await grant(slate, 'editor', 'EDIT')
    await grant(slate, 'viewer', 'READ')
    const next = edits[kind](slate.creative.model)
    const before = meteor.snapshot()
    for (const userId of ['viewer', 'stranger', null]) {
      await assert.rejects(meteor.call('creativeSlates.save', { userId }, slate.shareId, 0, next), refusedAs('unavailable'), String(userId))
    }
    assert.equal(meteor.snapshot(), before)
    assert.equal(await meteor.call('creativeSlates.save', { userId: 'editor' }, slate.shareId, 0, next), 1)
    assert.deepEqual((await stored(slate)).model, creativeSlates.get(kind).normalize(next))
  })

  test(`${kind}: a draft of another kind, another board, or one that does not read is refused`, async () => {
    const slate = await createSlate(kind)
    const before = meteor.snapshot()
    for (const other of kinds.filter((name) => name !== kind)) {
      const draft = creativeSlates.get(other).initial(new URLSearchParams(''))
      await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 0, draft), refusedAs('unavailable'), other)
    }
    const board = { version: 1, kind: 'workshop', workshop: { version: 1, title: 'Retro', lanes: [{ id: 'todo', label: 'Todo' }], cards: [] } }
    await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 0, board), refusedAs('unavailable'))
    // One record, the slate's first board: a further board's id names nothing here.
    await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 0, edits[kind](slate.creative.model), 'b2'), refusedAs('unavailable'))
    await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, slate.shareId, 0, { kind, version: 99 }), refusedAs('invalid-model'))
    assert.equal(meteor.snapshot(), before)
  })
}

test('a workshop board stays a workshop: a moon gallery or listening room draft is refused on it', async () => {
  await db.slates.insertOne({
    _id: 'board1', shareId: 'board1', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Retro', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: { version: 1, title: 'Retro', lanes: [{ id: 'todo', label: 'Todo' }], cards: [] } } },
  })
  const before = meteor.snapshot()
  for (const kind of kinds) {
    const draft = creativeSlates.get(kind).initial(new URLSearchParams(''))
    await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, 'board1', 0, draft), refusedAs('unavailable'), kind)
  }
  assert.equal(meteor.snapshot(), before)
})

test('a slate that says it holds a workshop but holds no board is refused, not read as another kind', async () => {
  await db.slates.insertOne({
    _id: 'hollow', shareId: 'hollow', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Hollow', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop' } },
  })
  await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, 'hollow', 0, { version: 1, kind: 'workshop', workshop: { version: 1, title: 'X', lanes: [{ id: 'a', label: 'A' }], cards: [] } }), refusedAs('unavailable'))
  await assert.rejects(meteor.call('creativeSlates.save', { userId: 'owner' }, 'hollow', 0, edits['moon-gallery'](creativeSlates.get('moon-gallery').initial(new URLSearchParams('')))), refusedAs('unavailable'))
})

// The slate read names its kind (slates.js readCreativeState), so the save reads it as a darkroom too.
test('a darkroom stored before kinds were named saves as a darkroom', async () => {
  const model = creativeSlates.get('focus-darkroom').initial(new URLSearchParams(''))
  const { kind, ...unnamed } = model
  await db.slates.insertOne({
    _id: 'dark1', shareId: 'dark1', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Darkroom', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: unnamed },
  })
  assert.equal(kind, 'focus-darkroom')
  const next = edits['focus-darkroom'](model)
  assert.equal(await meteor.call('creativeSlates.save', { userId: 'owner' }, 'dark1', 0, next), 1)
  assert.deepEqual((await db.slates.findOne({ _id: 'dark1' })).creative.model, creativeSlates.get('focus-darkroom').normalize(next))
})

test('a workshop board still saves through its own rules (the fix leaves the board path as it was)', async () => {
  const workshop = { version: 1, title: 'Retro', lanes: [{ id: 'todo', label: 'Todo' }, { id: 'done', label: 'Done' }], cards: [{ id: 'card-1', label: 'First', laneId: 'todo' }] }
  await db.slates.insertOne({
    _id: 'board2', shareId: 'board2', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Retro', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop } },
  })
  const moved = { ...workshop, cards: [{ id: 'card-1', label: 'First', laneId: 'done' }] }
  assert.equal(await meteor.call('creativeSlates.save', { userId: 'owner' }, 'board2', 0, { version: 1, kind: 'workshop', workshop: moved }), 1)
  const after = (await db.slates.findOne({ _id: 'board2' })).creative
  assert.equal(after.model.workshop.cards.find((card) => card.id === 'card-1').laneId, 'done')
  assert.equal(after.revision, 1)
  await assert.rejects(meteor.call('creativeSlates.save', { userId: 'viewer' }, 'board2', 1, { version: 1, kind: 'workshop', workshop }), refusedAs('unavailable'))
})

test('"Turn the rules back on" is typed by anybody and kept only for whoever may edit the slate', async () => {
  const held = { workshop: structuredClone(catalogPreset('quick-poll', undefined, catalogSamples)) }
  switchRulesOff(held, validateWorkshop)
  await db.slates.insertOne({
    _id: 'rules1', shareId: 'rules1', userId: 'owner', orgId: null, lastSaved: 1, options: { name: 'Poll', isPrivate: true }, nodes: [],
    creative: { revision: 0, model: { version: 1, kind: 'workshop', workshop: validateWorkshop(held.workshop) } },
  })
  const slate = { _id: 'rules1', shareId: 'rules1', userId: 'owner' }
  await grant(slate, 'editor', 'EDIT')
  await grant(slate, 'viewer', 'READ')
  const rules = async () => (await stored(slate)).model.workshop.behaviour.rules
  assert.ok((await rules()).length && (await rules()).every((rule) => rule.on === false))
  // what the sentence makes in the page, sent as the page sends it
  const draft = { version: 1, kind: 'workshop', workshop: proposeBoardChange((await stored(slate)).model.workshop, RULES_BACK_ON).workshop }
  const change = [{ edits: (await rules()).map((rule) => ({ kind: 'set_rule', rule: rule.id, on: true })) }]
  const before = meteor.snapshot()
  for (const userId of ['viewer', 'stranger', null]) {
    await assert.rejects(meteor.call('creativeSlates.save', { userId }, 'rules1', 0, draft), refusedAs('unavailable'), String(userId))
    await assert.rejects(meteor.call('creativeSlates.play', { userId }, 'rules1', change), refusedAs('unavailable'), String(userId))
  }
  assert.equal(meteor.snapshot(), before)
  assert.equal(await meteor.call('creativeSlates.save', { userId: 'editor' }, 'rules1', 0, draft), 1)
  assert.ok((await rules()).every((rule) => rule.on === true))
})

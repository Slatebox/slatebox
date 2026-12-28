// Nothing of a slate's 3D, nor an agent's note, is lost by a save, a version put back, a style reverted or a page opened
// before 3D: the server's half (server/common/older-page-saves.mjs), over the real save path, save patch and engine. The
// room's half is the engine's (src/core/solidKeep.ts, tests/e2e/solid-kept.spec.ts).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { SOLID_NOTE_OPTIONS, withoutSolid } from '../web/app/imports/api/common/solids/note-options.mjs'
import { followHeard } from '../web/app/imports/api/common/heard-changes.mjs'
import { memoryBackend, offlineSlates } from '../web/app/imports/api/common/offline-slates.mjs'
import { PAGE_FIELDS, saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { replaceInOwnStep } from '../web/app/imports/api/client/replaceSlate.mjs'
import { keepOriginal, revertToOriginal, wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { SOLID_GONE_LIMIT, keepSolids, patchOnto, restoredMarker, roomKnown, undoMarker } from '../web/app/server/common/older-page-saves.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createSlateVersions } from '../web/app/server/slate-versions/core.mjs'
import { memoryCollection } from './exec-test-world.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

const note = (id, options = {}) => ({ options: { id, text: id, width: 100, height: 60, ...options }, relationships: { associations: [] } })
const HOLE = { solidKind: 'cut', solidDepth: 6 }
const SIZE = { v: 1, mmPerUnit: 0.5 }
const R1 = { id: 's1', t: 50, c: 7, k: 'onSlateReplaced_50_a' }
const R2 = { id: 's1', t: 60, c: 7, k: 'onSlateReplaced_60_a' }
const clone = (value) => structuredClone(value)
/** The marker of a version put back. */
const restoredAt = (at, seen) => ({ id: 's1', t: at, c: 0, k: `restored_${at}`, all: at, ...(seen !== undefined && { seen }) })

/** A stored slate, and pages on it that save as the canvas does. */
async function world(slate) {
  const slates = memoryCollection()
  const events = memoryCollection()
  await slates.insertOne({ _id: 's1', userId: 'owner', shareId: 'share1', revision: 1, recentTouches: [], ...slate, options: { id: 's1', name: 'Bracket', ...slate.options } })
  const saveCore = createSlateSaveCore({ slates, events })
  const stored = () => slates.docs.get('s1')
  const send = (request) => saveNativeSlate({
    slates, saveCore, denied: () => new Error('denied'), access: { find: () => ({ toArray: async () => [] }) }, guestViews: { findOne: async () => null },
    isTeamAdmin: async () => false, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false,
  }, { _id: 'owner' }, request)
  /** A page that has just opened the slate. `older`: from before 3D, it keeps none of it and draws a small note at 20. */
  const open = ({ older = false } = {}) => {
    const loses = (doc) => {
      if (!older) return doc
      delete doc.options.space3d
      for (const { options } of doc.nodes) for (const key of SOLID_NOTE_OPTIONS) delete options[key]
      return doc
    }
    const { options, nodes } = stored()
    const page = { slate: loses(clone({ options, nodes })) }
    page.base = saveBaseOf(page.slate)
    page.follow = followHeard()
    const says = () => (older ? {} : { fields: PAGE_FIELDS, roomTime: page.roomTime })
    page.save = async ({ leaving = false, whole = false, back = [] } = {}) => {
      // (a page of this version says which notes an undo brought back: none here, or the test says which)
      const patch = savePatch(page.base, page.slate, older ? null : back)
      const heard = older ? null : page.follow.heard(patch)
      const answer = await send(clone({ ...(heard && { heard }), slate: leaving ? { options: { id: 's1' }, shareId: 'share1', nodes: [] } : { ...page.slate, shareId: 'share1' }, ...(!whole && { patch }), ...says() }))
      page.base = saveBaseOf(page.slate)
      page.follow.saved(page.follow.now(), answer?.behind)
    }
    page.note = (id) => page.slate.nodes.find((each) => each.options.id === id)
    page.remove = (id) => {
      const gone = page.note(id)
      page.slate.nodes = page.slate.nodes.filter((each) => each !== gone)
      return () => page.slate.nodes.push(clone(gone))
    }
    return page
  }
  /** What an agent saves: the engine's plan on the slate as stored. */
  const agent = (...operations) => saveCore.save({
    slateId: 's1', actor: { kind: 'agent', userId: 'owner' }, source: 'operations',
    build: (current) => ({ set: { nodes: applyPlanToJSON(clone(current), { message: 'Agent', operations }, { userMessage: 'Agent' }).slate.nodes } }),
  })
  return { stored, open, agent, send, saveCore, noteOf: (id) => stored().nodes.find((each) => each.options.id === id)?.options }
}
const solidOf = (options) => Object.fromEntries(SOLID_NOTE_OPTIONS.filter((key) => options?.[key] !== undefined).map((key) => [key, options[key]]))

test('the fields named here are the ones the engine stores', () => {
  const made = applyPlanToJSON({ options: { id: 's1' }, nodes: [note('a')] }, { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: { kind: 'add', thickness: 3, depth: 2, base: 1, form: 'ball glass' } } }] }, { userMessage: 'x' }).slate
  assert.deepEqual(Object.keys(made.nodes[0].options).filter((key) => /^solid/.test(key)).sort(), [...SOLID_NOTE_OPTIONS].sort())
})

// ---------- the undo marker ----------

test('a page that has seen the room\'s undo leaves its marker on the slate with every save, so what an agent saved after it is not drawn over', async () => {
  const w = await world({ nodes: [note('words')] })
  const a = w.open()
  a.slate.options.collabBaseline = R1
  await a.save()
  assert.deepEqual(w.stored().options.collabBaseline, R1)
  await w.agent({ kind: 'add_nodes', count: 1, ids: ['agents'], shape: 'rectangle', x: 0, y: 300, width: 100, height: 60 })
  // Its next save says nothing of the marker in its patch: it did not change.
  a.note('words').options.text = 'more'
  await a.save()
  assert.deepEqual(w.stored().options.collabBaseline, R1, 'this was null: the next to join drew the undo again, without the agent\'s note')
  assert.deepEqual(w.stored().nodes.map((n) => n.options.id), ['words', 'agents'])
  // The save a page sends as it closes carries no slate, so it says the marker itself.
  a.note('words').options.text = 'and more'
  await a.save({ leaving: true })
  assert.deepEqual(w.stored().options.collabBaseline, R1)
  // Someone else's later undo: a page that has not seen it takes the marker off. One that only repeats it does not put it
  // back: that save may have undone it in part.
  const b = w.open()
  b.slate.options.collabBaseline = R2
  await b.save()
  assert.deepEqual(w.stored().options.collabBaseline, R2)
  a.note('words').options.text = 'late'
  await a.save()
  assert.equal(w.stored().options.collabBaseline, null)
  b.note('words').options.xPos = 5
  await b.save()
  assert.equal(w.stored().options.collabBaseline, null)
})

test('which marker a patch leaves', () => {
  const back = { all: 55, seen: 40 }
  const bare = { id: 's1', t: 55, c: 0, k: 'restored_55' }
  const restored = { id: 's1', t: 55, c: 0, k: 'restored_55', ...back }
  for (const [stored, own, left] of [
    [null, null, null], [undefined, undefined, null], [null, R1, R1], [R1, R1, R1], [R1, R2, R2], [R2, R1, null], [R1, undefined, null],
    // a slate copied from another names that one's undo
    [null, { ...R1, id: 'other' }, null], [{ ...R1, id: 'other' }, null, null], [null, 'x', null], [null, { id: 's1', t: '5', c: 1 }, null],
    [{ ...R1, kept: 1 }, R1, { ...R1, kept: 1 }], [R1, { ...R1, kept: 1 }, { ...R1, kept: 1 }],
    [R1, { ...R1, c: 8 }, { ...R1, c: 8 }], [R1, { ...R1, k: 'onSlateReplaced_50_b' }, { ...R1, k: 'onSlateReplaced_50_b' }],
    // a version put back holds nothing older
    [restored, null, restored], [restored, R1, restored],
    // ... and a later undo keeps saying so, whichever restore its page knew of
    [restored, R2, { ...R2, ...back }], [restored, { ...R2, ...back }, { ...R2, ...back }], [{ ...R2, ...back }, R2, { ...R2, ...back }],
    [restored, { ...R2, all: 9, seen: 9 }, { ...R2, ...back }], [{ ...R2, ...back }, R1, { ...R2, ...back }], [null, { ...R2, ...back }, R2],
    // ... and only the server makes one
    [null, restored, null], [R1, { ...restored, t: 90, k: 'restored_90' }, null], [restored, { ...restored, t: 90, k: 'restored_90', all: 90 }, restored],
    // ... one that names its restore by its time alone, as another release may have stored it, says so from then on
    [bare, null, { ...bare, all: 55 }], [bare, bare, { ...bare, all: 55 }], [bare, R2, { ...R2, all: 55 }],
  ]) assert.deepEqual(undoMarker(stored, own, 's1'), left, JSON.stringify([stored, own]))
})

test('a save of which nothing is taken leaves the marker: the slate is as it was', () => {
  const restored = { id: 's1', t: 55, c: 0, k: 'restored_55', all: 55 }
  for (const [stored, own, idle, left] of [
    [R2, null, true, R2], [R2, null, false, null], [R2, R1, true, R2], [R2, R1, false, null], [null, null, true, null], [restored, R1, true, restored], [R1, R2, true, R2],
  ]) assert.deepEqual(undoMarker(stored, own, 's1', { idle }), left, JSON.stringify([stored, own, idle]))
})

test('... a page closed before it heard of an undo, saved late: its teammate\'s older words are not taken, and the undo\'s marker stays', async () => {
  const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0 }, relationships: { associations: [] } })
  const { open, stored, send } = await world({ nodes: [note('a', 'one'), note('b', 'two')] })
  const says = (page, more) => send(clone({ slate: { ...page.slate, shareId: 'share1' }, fields: PAGE_FIELDS, patch: { ...savePatch(page.base, page.slate, []), ...more } }))
  const [ana, late] = [open(), open()]
  ana.note('b').options.text = 'Ana'
  await ana.save()
  late.note('b').options.text = 'Ana'
  ana.note('b').options.text = 'two'
  ana.slate.options.collabBaseline = R2
  await ana.save()
  assert.deepEqual(stored().options.collabBaseline, R2)
  const where = [{ id: 'b', path: 'options.text', was: ['"nothing it holds"'], unnamed: true }]
  await says(late, { theirs: true, where })
  assert.deepEqual([stored().nodes.map((one) => one.options.text), stored().options.collabBaseline], [['one', 'two'], R2])
  // (what it does change is a slate as it was before the undo: the marker goes)
  late.note('a').options.text = 'mine'
  await says(late, { where })
  assert.deepEqual([stored().nodes.map((one) => one.options.text), stored().options.collabBaseline], [['mine', 'two'], null])
})

test('one rule for both kinds of page and both kinds of marker', () => {
  const now = 1000
  const all = { id: 's1', t: 55, c: 0, k: 'restored_55', all: 55, seen: 40 }
  const later = { id: 's1', t: 60, c: 7, k: 'u', all: 55, seen: 40 }
  for (const [stored, own, how, left] of [
    // a page that does not say what came back: what it leaves goes with the next save, which repeats it or not
    [null, R1, { back: false }, { ...R1, k: `${R1.k}?` }], [{ ...R1, k: `${R1.k}?` }, R1, { changed: false }, null], [all, later, { back: false }, { ...later, k: 'u?' }],
    [null, R1, { changed: false }, null], [R1, R1, { changed: false }, R1], [all, R2, { changed: false }, all],
    // a whole slate says what it holds itself, and keeps the restore only where its page has it
    [all, later, { whole: true }, later], [all, R2, { whole: true }, R2], [all, null, { whole: true }, null], [all, all, { whole: true }, all], [R2, R1, { whole: true }, R1], [null, all, { whole: true }, null],
    // a time no clock could give
    [all, { ...R1, t: Number.MAX_SAFE_INTEGER }, {}, all], [null, { ...R1, t: Number.MAX_SAFE_INTEGER }, { whole: true }, null],
  ]) assert.deepEqual(undoMarker(stored, own, 's1', { now, ...how }), left, JSON.stringify([stored, own, how]))
})

test('a page that had the version as it last saved may bring back what its undo did; one that never had it may not', () => {
  const stored = restoredAt(1000)
  const undo = { id: 's1', t: 1500, c: 7, k: 'u' }
  const patch = { changed: [], added: [], removed: [], order: null, options: {}, back: [{ note: note('x'), after: null, lines: [] }] }
  assert.equal(patchOnto(stored, undo, { patch }).back.length, 0)
  // (from a release whose undo does not name the restore, only `over` says it)
  assert.equal(patchOnto(stored, undo, { patch: { ...patch, over: { id: 's1', t: 1000, c: 0, k: 'restored_1000' } } }).back.length, 1)
  assert.equal(patchOnto(stored, { ...undo, all: 1000 }, { patch }).back.length, 1)
  assert.equal(patchOnto({ ...undo, all: 1000 }, { ...undo, t: 1600 }, { patch }).back.length, 0, 'after a later undo too')
  // One that never had it says whose they are: its own person's come back, unless it says so in a way it could not have.
  const says = { patch, fields: PAGE_FIELDS }
  for (const [heard, left] of [[undefined, 1], [{ notes: ['x'], paths: [] }, 0], [{ notes: ['y'], paths: [] }, 1], [{ notes: ['x', 'y'], paths: [] }, 0], ['?', 0]])
    assert.equal(patchOnto(stored, undo, { ...says, heard }).back.length, left, JSON.stringify(heard))
})

// ---------- a page opened before 3D ----------

test('a hole such a page deletes and takes back is a hole again, small ones at their size; a slate without 3D is stored as ever', async () => {
  const w = await world({ options: { space3d: SIZE }, nodes: [note('plate', { solidThickness: 3 }), note('hole', HOLE), note('bore', { solidKind: 'cut', width: 10, height: 10 }), note('peg', { width: 8 })] })
  const old = w.open({ older: true })
  for (const id of ['bore', 'peg']) Object.assign(old.note(id).options, { width: 20, height: Math.max(20, old.note(id).options.height) })
  old.base = saveBaseOf(old.slate)
  const back = ['hole', 'bore', 'peg'].map((id) => old.remove(id))
  await old.save()
  assert.deepEqual(w.stored().nodes.map((n) => n.options.id), ['plate'])
  back.forEach((again) => again())
  await old.save()
  assert.deepEqual(solidOf(w.noteOf('hole')), HOLE)
  assert.deepEqual([solidOf(w.noteOf('bore')), w.noteOf('bore').width, w.noteOf('bore').height], [{ solidKind: 'cut' }, 10, 10])
  assert.deepEqual([w.noteOf('peg').width, w.noteOf('peg').height], [8, 60])
  assert.deepEqual(w.stored().solidGone, [])
  assert.deepEqual(w.stored().options.space3d, SIZE)

  // It is told of by this version's page too: whoever saves the delete first.
  const now = w.open()
  now.remove('hole')
  await now.save()
  assert.deepEqual(w.stored().solidGone, [{ id: 'hole', ...HOLE }])

  const plain = await world({ nodes: [note('a'), note('stroke', { ink: { tool: 'pen' }, width: 4, height: 9 })] })
  const page = plain.open({ older: true })
  const again = page.remove('stroke')
  await page.save()
  again()
  await page.save()
  assert.equal('solidGone' in plain.stored(), false)
  assert.equal(plain.noteOf('stroke').width, 4)
})

test('nothing it says of 3D is taken: a whole slate it saves, or a note it changes, keeps the fields; a size it gives is taken', async () => {
  for (const whole of [true, false]) {
    const w = await world({ options: { space3d: SIZE }, nodes: [note('hole', HOLE), note('bore', { width: 10, height: 10 }), note('plain')] })
    const old = w.open({ older: true })
    // It has an older hole's fields from somewhere, and lost this one's.
    Object.assign(old.note('plain').options, HOLE)
    old.note('hole').options.text = 'moved'
    Object.assign(old.note('bore').options, { width: 20, height: 44 })
    old.slate.options.space3d = null
    await old.save({ whole })
    assert.deepEqual([w.noteOf('hole').text, solidOf(w.noteOf('hole'))], ['moved', HOLE])
    assert.deepEqual(solidOf(w.noteOf('plain')), {})
    assert.deepEqual([w.noteOf('bore').width, w.noteOf('bore').height], [10, 44])
    assert.deepEqual(w.stored().options.space3d, SIZE)
  }
})

test('a 3D setting of a later release outlives a save that does not know it: from a page, a whole slate, an agent or a kept size', async () => {
  const LATER = { ...SIZE, stands: true, tilt: 12, look: 'soft metal' }
  const later = (w) => Object.fromEntries(Object.entries(w.stored().options.space3d ?? {}).filter(([key]) => ['stands', 'tilt', 'look'].includes(key)))
  const all = { stands: true, tilt: 12, look: 'soft metal' }
  for (const whole of [true, false]) for (const size of [{ v: 1, mmPerUnit: 2 }, { v: 1, mmPerUnit: 0.5, unit: 'in' }, { v: 1, mmPerUnit: 0.5, thickness: 9 }]) {
    const w = await world({ options: { space3d: LATER }, nodes: [note('a')] }), page = w.open()
    page.slate.options.space3d = size
    await page.save({ whole })
    assert.deepEqual(w.stored().options.space3d, { ...size, ...all })
  }
  // (a plan through the engine this server has, which writes only the fields it knows)
  const w = await world({ options: { space3d: LATER }, nodes: [note('a')] })
  const plan = (space3d) => w.saveCore.save({ slateId: 's1', actor: { kind: 'agent', userId: 'owner' }, source: 'operations',
    build: (current) => ({ set: { 'options.space3d': applyPlanToJSON(clone(current), { message: 'Size', operations: [{ kind: 'update_slate', changes: { space3d } }] }, { userMessage: 'Size' }).slate.options.space3d ?? null } }) })
  await plan({ mmPerUnit: 3 })
  assert.equal(w.stored().options.space3d.mmPerUnit, 3)
  assert.deepEqual(later(w), all)
  // what a save says of it is taken, and the whole taken off takes everything
  const page = w.open()
  page.slate.options.space3d = { v: 1, mmPerUnit: 3, stands: false }
  await page.save()
  assert.deepEqual(later(w), { ...all, stands: false })
  await plan(null)
  assert.equal(w.stored().options.space3d, null)
})

test('only a few short, plain settings of a later release are kept, and a version put back is as it was', async () => {
  const odd = { nested: { a: 1 }, list: [1], long: 'a'.repeat(41), markup: '<b>', address: 'https://x.example/y', none: null, 'a.b': 1, $set: 1, __name: 1, ['n'.repeat(25)]: 1 }
  const many = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`more${i}`, i]))
  const w = await world({ options: { space3d: { ...SIZE, ...odd, ...many } }, nodes: [note('a')] }), page = w.open()
  page.slate.options.space3d = { v: 1, mmPerUnit: 2 }
  await page.save()
  assert.deepEqual(w.stored().options.space3d, { v: 1, mmPerUnit: 2, ...Object.fromEntries(Object.entries(many).slice(0, 8)) })
  await w.saveCore.save({ slateId: 's1', actor: { kind: 'person', userId: 'owner' }, source: 'restore', build: () => ({ set: { 'options.space3d': SIZE } }) })
  assert.deepEqual(w.stored().options.space3d, SIZE)
})

test('a page of this version takes a hole off and it stays off; one it brings back is as it says', async () => {
  const w = await world({ options: { space3d: SIZE }, nodes: [note('hole', HOLE), note('b', HOLE)] })
  const page = w.open()
  for (const key of SOLID_NOTE_OPTIONS) delete page.note('hole').options[key]
  delete page.slate.options.space3d
  const back = page.remove('b')
  await page.save()
  assert.deepEqual(solidOf(w.noteOf('hole')), {})
  assert.equal(w.stored().options.space3d, null)
  back()
  delete page.note('b').options.solidDepth
  await page.save()
  assert.deepEqual(solidOf(w.noteOf('b')), { solidKind: 'cut' })
  assert.deepEqual(w.stored().solidGone, [])
})

test('3D changed offline, or kept as the page closed, arrives when it is sent later; what an older release kept stays an older page\'s', async () => {
  const changes = {
    thickness: [(page) => Object.assign(page.note('plate').options, { solidKind: 'add', solidThickness: 12 }), (slate) => slate.nodes[0].options.solidThickness, 12, undefined],
    'a hole made solid': [(page) => { for (const key of Object.keys(HOLE)) delete page.note('hole').options[key] }, (slate) => slate.nodes[1].options.solidKind ?? null, null, 'cut'],
    'the depth of a hole': [(page) => { page.note('hole').options.solidDepth = 9 }, (slate) => slate.nodes[1].options.solidDepth, 9, 6],
    'the real size': [(page) => { page.slate.options.space3d = SIZE }, (slate) => slate.options.space3d?.mmPerUnit, 0.5, undefined],
    words: [(page) => { page.note('plate').options.text = 'hi' }, (slate) => slate.nodes[0].options.text, 'hi', 'hi'],
  }
  for (const [what, [change, read, now, older]] of Object.entries(changes)) for (const release of ['this', 'older']) {
    const w = await world({ roomTime: 40, nodes: [note('plate'), note('hole', HOLE)] }), page = w.open(), device = offlineSlates({ backend: memoryBackend(), enabled: () => true })
    change(page)
    // (as offlineCanvas.js keeps it; a release before 3D kept no list of fields)
    await device.keepPending({ key: 'share1', userId: 'owner', slate: { ...page.slate, shareId: 'share1' }, saveBase: page.base, page: 'p1', access: 'edit', loadGuard: 1, ...(release === 'this' && { fields: PAGE_FIELDS, roomTime: 55 }) })
    const { sent } = await device.flush('share1', 'owner', (request) => w.send(clone(request)))
    assert.equal(sent, true)
    assert.equal(read(w.stored()), release === 'this' ? now : older, `${what}, kept by ${release} release`)
    assert.equal(w.stored().roomTime, release === 'this' ? 55 : null, `${what}: how far its room went, as ${release} release knew it`)
  }
  // (that every place of the page says both: kept-parts.test.mjs)
})

test('what a slate remembers of removed notes has a limit, the latest kept', () => {
  const nodes = Array.from({ length: SOLID_GONE_LIMIT + 5 }, (_, i) => note(`n${i}`, HOLE))
  const { solidGone } = keepSolids({ nodes, solidGone: [{ id: 'first', ...HOLE }] }, [], PAGE_FIELDS)
  assert.equal(solidGone.length, SOLID_GONE_LIMIT)
  assert.equal(solidGone.at(-1).id, `n${SOLID_GONE_LIMIT + 4}`)
  // the stored slate and what is saved are never changed in place
  const stored = { nodes: [note('a', HOLE)] }
  const sent = [note('a')]
  assert.deepEqual(solidOf(keepSolids(stored, sent).nodes[0].options), HOLE)
  assert.deepEqual([solidOf(sent[0].options), stored], [{}, { nodes: [note('a', HOLE)] }])
})

test('the page says what it keeps and which undo it has seen, in every save', () => {
  const source = readFileSync(new URL('../web/app/imports/api/client/saveSlateLite.js', import.meta.url), 'utf8')
  assert.match(source, /fields: PAGE_FIELDS,/)
  assert.deepEqual(savePatch(saveBaseOf({ options: { collabBaseline: R1 }, nodes: [] }), { options: { collabBaseline: R1 }, nodes: [] }).marker, R1, 'changed or not')
  assert.match(source, /\.\.\.\(heard && \{ heard \}\),/)
  assert.match(source, /drawnOn\(slate\)\?\.saved\(upTo \?\? 0, result\?\.behind, leftOut\)/)
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  for (const [event, own] of [['onSlateChanged', true], ['onCollaboration', false]]) assert.match(canvas, new RegExp(`${event}: async \\(pkg[^]*?drewChange\\(slate\\.current, pkg, ${own}\\)`))
  // and a page that opens the slate writes later than its room had gone
  assert.match(readFileSync(new URL('../web/app/imports/api/client/createSlate.js', import.meta.url), 'utf8'), /collab\?\.sawTime\?\.\(loaded\.roomTime\)/)
  assert.match(source, /roomTime: roomTimeOf\(slate\)/)
})

// ---------- new notes, versions, styles ----------

test('a note that starts from a hole\'s look is not a hole', () => {
  const look = { id: 'hole', backgroundColor: '#fff', solidThickness: 2, solidBase: 1, ...HOLE }
  assert.deepEqual(withoutSolid(look), { id: 'hole', backgroundColor: '#fff' })
  assert.deepEqual(solidOf(look), { solidThickness: 2, solidBase: 1, ...HOLE }, 'the hole still is')
  assert.equal(withoutSolid(undefined), undefined)
  // the tool dock, a phone's + Add, the quick actions and the style bar all start from noteBase
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8'), /return withoutSolid\(cloneDeep\(\[\.\.\.ownNotes\]\.reverse\(\)\.find\(/)
})

test('a version put back has its own real size and 3D fields, or none, and nothing in the room from before it comes over it', async () => {
  for (const size of [undefined, { v: 1, mmPerUnit: 2 }]) {
    const w = await world({ options: { space3d: SIZE, collabBaseline: R1 }, nodes: [note('hole', HOLE), note('b', HOLE)] })
    const version = { options: { id: 's1', name: 'Then', collabBaseline: R2, ...(size && { space3d: size }) }, nodes: [note('hole'), note('b', { solidThickness: 9 })] }
    const versions = createSlateVersions({
      snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify(version), created: new Date() }) },
      projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore, now: () => 1000,
    })
    const open = w.open()
    await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
    assert.deepEqual(w.stored().options.space3d, size ?? null)
    assert.deepEqual([solidOf(w.noteOf('hole')), solidOf(w.noteOf('b'))], [{}, { solidThickness: 9 }])
    const marker = { id: 's1', t: 1000, c: 0, k: 'restored_1000', all: 1000 } // (the page that was open never said how far the room went)
    assert.deepEqual(w.stored().options.collabBaseline, marker)
    // A page that was open then has an earlier marker, and its save leaves the version's.
    open.note('b').options.text = 'typed'
    await open.save()
    assert.deepEqual(w.stored().options.collabBaseline, marker)
  }
  // a slate that never had a real size gains no key for one
  const w = await world({ nodes: [note('a')] })
  const versions = createSlateVersions({ snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify({ options: {}, nodes: [note('a')] }) }) }, projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore })
  await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
  assert.equal('space3d' in w.stored().options, false)
})

test('a slate knows how far its room went from what its pages save, and a version put back says it', async () => {
  const w = await world({ nodes: [note('a')] })
  const restore = async (now) => {
    const versions = createSlateVersions({
      snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify({ options: {}, nodes: [note('a')] }), created: new Date() }) },
      projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore, now: () => now,
    })
    await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
    return w.stored().options.collabBaseline
  }
  const now = Date.now()
  const types = async (page, words, roomTime) => {
    page.note('a').options.text = words
    page.roomTime = roomTime
    await page.save()
  }
  const [a, b] = [w.open(), w.open()]
  await types(a, 'one', undefined)
  assert.equal('roomTime' in w.stored(), false, 'a page that has not had the room yet says nothing of it')
  // a's clock is two minutes ahead of the server's, b's as far behind; b has not heard a's last change
  await types(a, 'two', now + 120_000)
  const revision = w.stored().revision
  await types(b, 'three', now - 120_000)
  assert.equal(w.stored().roomTime, now + 120_000)
  assert.deepEqual(await restore(now), restoredAt(now + 120_001, now + 120_000))
  assert.equal(w.stored().revision, revision + 2)
  // An undo stamped ahead, and a second version put back: later than both, whatever the server's clock says.
  a.slate.options.collabBaseline = { id: 's1', t: now + 130_000, c: 7, k: 'onSlateReplaced_x' }
  await types(a, 'four', now + 130_000)
  assert.deepEqual(w.stored().options.collabBaseline, { ...a.slate.options.collabBaseline, all: now + 120_001, seen: now + 120_000 })
  assert.deepEqual(await restore(now + 5), restoredAt(now + 130_001, now + 130_000))
  assert.equal((await restore(now + 6)).all, now + 130_002)
  // A save with nothing else in it still says how far the room went.
  a.roomTime = now + 140_000
  await a.save()
  const still = w.stored().revision
  a.roomTime = now + 150_000
  await a.save()
  assert.deepEqual([w.stored().roomTime, w.stored().revision], [now + 150_000, still])
  // What a page of an earlier release wrote may be later than anyone said: not known, until a page that has the room saves.
  await types(w.open({ older: true }), 'five')
  assert.equal(w.stored().roomTime, null)
  assert.equal('seen' in await restore(now + 200_000), false)
  await types(w.open(), 'six', now + 160_000)
  assert.equal((await restore(now + 200_001)).seen, now + 160_000)
})

test('a version put back is later than all its room held, so what people do next is later than what the room held', () => {
  const now = Date.now()
  // someone's clock was a day ahead; the relay has forgotten the room since, and the next page to write starts from the marker's time
  for (const [held, roomTime, at] of [[null, now + 864e5, now + 864e5 + 1], [restoredAt(now + 50), now - 5, now + 51], [{ ...R1, k: 'restored_x', t: now + 70 }, now + 60, now + 71], [null, now - 5, now]])
    assert.deepEqual(restoredMarker({ roomTime, options: { collabBaseline: held } }, 's1', now), restoredAt(at, roomTime), JSON.stringify(held))
})

test('a page open since before a restore stores what its person does, and none of what it only heard before', async () => {
  for (const marker of [undefined, 'bare']) {
    const w = await world({ nodes: ['a', 'b', 'c'].map((id) => note(id)) })
    const [mate, page] = [w.open(), w.open()]
    // A teammate's words, note and name for the slate reach both screens; the page has not saved since.
    for (const each of [mate, page]) {
      each.note('a').options.text = 'before the restore'
      each.slate.nodes.push(note('extra'))
      each.slate.options.name = 'Before'
      each.follow[each === mate ? 'mine' : 'theirs']([{ type: 'onNodeTextChanged', data: { id: 'a' } }, { type: 'onNodeAdded', data: { nodeOptions: [{ id: 'extra' }] } }, { type: 'onSlateNameChanged', data: {} }])
    }
    await mate.save()
    const versions = createSlateVersions({
      snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify({ options: { name: 'Then' }, nodes: ['a', 'b', 'c'].map((id) => note(id, { text: `${id} then` })) }), created: new Date() }) },
      projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore,
    })
    await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
    if (marker) delete w.stored().options.collabBaseline.all
    page.note('b').options.text = 'since'
    page.follow.mine({ type: 'onNodeTextChanged', data: { id: 'b' } })
    await page.save()
    assert.deepEqual(w.stored().nodes.map((each) => [each.options.id, each.options.text]), [['a', 'a then'], ['b', 'since'], ['c', 'c then']])
    assert.equal(w.stored().options.name, 'Then')
    // What it has since from someone who has the version is theirs to save, and is not taken off either.
    page.remove('c')
    page.follow.theirs({ type: 'onNodeDeleted', data: { id: 'c' } })
    page.note('a').options.xPos = 9
    page.follow.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a' }] } })
    await page.save({ leaving: true })
    assert.deepEqual([w.noteOf('c').text, w.noteOf('a').xPos, w.noteOf('a').text], ['c then', 9, 'a then'])
    // A page that has the version saves all it holds, as ever: whoever is first.
    const since = w.open()
    since.note('c').options.text = 'heard'
    since.follow.theirs({ type: 'onNodeTextChanged', data: { id: 'c' } })
    await since.save()
    assert.equal(w.noteOf('c').text, 'heard')
  }
})

/** An earlier version of w's slate put back: these notes and options. */
const putBack = async (w, version) => createSlateVersions({
  snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify(version), created: new Date() }) }, projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore,
}).restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })

// One person's change of note a or of the slate: what it sets on a screen, and as the room and the page's follower have it.
const CHANGES = {
  words: { set: { text: 'typed' }, says: ['onNodeTextChanged', { id: 'a', text: 'typed' }] },
  place: { set: { xPos: 300, yPos: 40 }, says: ['onNodesMove', { nodes: [{ id: 'a', x: 300, y: 40 }] }] },
  size: { set: { width: 200, height: 90 }, says: ['onNodeResized', { id: 'a', width: 200, height: 90 }] },
  color: { set: { backgroundColor: 'red' }, says: ['onNodeColorChanged', { id: 'a', color: 'red' }] },
  border: { set: { borderWidth: 4 }, says: ['onNodeBorderPropertiesChanged', { id: 'a', prop: 'borderWidth', val: 4 }] },
  line: { line: { id: 'l', parentId: 'a', childId: 'b' }, says: ['addRelationship', { id: 'l', parentId: 'a', childId: 'b' }] },
  gone: { gone: 'a', says: ['onNodeDeleted', { id: 'a' }] },
  front: { order: ['a', 'c', 'b'], says: ['onNodeToFront', { id: 'b', order: ['a', 'c', 'b'] }] },
  name: { slate: { name: 'Ours' }, says: ['onSlateNameChanged', { name: 'Ours' }] },
  background: { slate: { containerStyle: { backgroundColor: 'red' } }, says: ['onSlateBackgroundColorChanged', { color: 'red' }] },
}
function change(page, { set, line, gone, order, slate, says: [type, data] }, who) {
  if (page.note('a')) {
    if (set) Object.assign(page.note('a').options, set)
    if (line) page.note('a').relationships = { associations: [line] }
  }
  if (gone) page.remove(gone)
  if (order) page.slate.nodes.sort((one, other) => order.indexOf(one.options.id) - order.indexOf(other.options.id))
  Object.assign(page.slate.options, slate)
  page.follow[who]({ type, data })
}

test('two people change something in the same moment on pages from before a restore: all that both see is stored, whoever saves first', async () => {
  const missing = []
  for (const [first, one] of Object.entries(CHANGES)) for (const [second, other] of Object.entries(CHANGES)) if (first !== second) for (const restored of [true, false]) for (const turn of [false, true]) {
    const w = await world({ nodes: ['a', 'b', 'c'].map((id) => note(id, { xPos: 0, yPos: 0 })) })
    const pages = [w.open(), w.open()]
    if (restored) await putBack(w, { options: { name: 'Then' }, nodes: ['a', 'b', 'c'].map((id) => note(id, { xPos: 0, yPos: 0, text: `${id} then` })) })
    change(pages[0], one, 'mine')
    change(pages[1], other, 'mine')
    change(pages[0], other, 'theirs')
    change(pages[1], one, 'theirs')
    for (const page of turn ? [...pages].reverse() : pages) await page.save()
    const { nodes, options } = w.stored()
    const lost = [one, other].filter(({ set, line, gone, order, slate }) => {
      const a = w.noteOf('a')
      if (gone) return Boolean(a)
      if (order) return nodes.map((each) => each.options.id).join() !== order.filter((id) => id !== 'a' || a).join()
      if (slate) return Object.keys(slate).some((key) => JSON.stringify(options[key]) !== JSON.stringify(slate[key]))
      return a && (line ? nodes.find((each) => each.options.id === 'a').relationships.associations[0]?.id !== 'l' : Object.keys(set).some((key) => a[key] !== set[key]))
    })
    if (lost.length) missing.push([first, second, restored ? 'restored' : 'plain', turn, lost.map((each) => each.says[0])].join(' '))
    // ... and nothing nobody touched is from before the restore
    if (restored) assert.deepEqual([w.noteOf('b').text, w.noteOf('c').text], ['b then', 'c then'])
  }
  assert.deepEqual(missing, [])
})

test('... and where one page\'s save came before the other\'s change did, its next save stores that change', async () => {
  const start = async () => {
    const w = await world({ nodes: ['a', 'b', 'c'].map((id) => note(id)) })
    const pages = [w.open(), w.open()]
    await putBack(w, { options: { name: 'Then' }, nodes: ['a', 'b', 'c'].map((id) => note(id, { text: `${id} then` })) })
    return [w, ...pages]
  }
  const blue = { ...CHANGES.color, set: { backgroundColor: 'blue' }, says: ['onNodeColorChanged', { id: 'a', color: 'blue' }] }
  const [w, maya, ana] = await start()
  change(maya, CHANGES.color, 'mine')
  change(ana, blue, 'mine')
  await ana.save()
  await maya.save()
  // The room has Ana's as the later one, on both screens.
  change(maya, blue, 'theirs')
  assert.equal(w.noteOf('a').backgroundColor, 'red')
  change(maya, CHANGES.name, 'mine')
  await maya.save()
  assert.deepEqual([w.noteOf('a').backgroundColor, w.noteOf('a').text], ['blue', 'a then'])
  // Another version put back: what it heard before that is not brought over it.
  change(maya, CHANGES.color, 'theirs')
  await putBack(w, { options: { name: 'Then' }, nodes: ['a', 'b', 'c'].map((id) => note(id, { text: `${id} then`, backgroundColor: 'white' })) })
  change(maya, CHANGES.border, 'mine')
  await maya.save()
  assert.deepEqual([w.noteOf('a').backgroundColor, w.noteOf('a').borderWidth], ['white', 4])

  // A note one of them deleted, stored again by the other's save of a change from before that came: gone once it came.
  const [v, ben, cara] = await start()
  change(ben, CHANGES.gone, 'mine')
  change(cara, CHANGES.border, 'mine')
  await ben.save()
  await cara.save()
  assert.ok(v.noteOf('a'))
  change(cara, CHANGES.gone, 'theirs')
  change(cara, CHANGES.name, 'mine')
  await cara.save()
  assert.equal(v.noteOf('a'), undefined)
})

test('a recolor on a page from before a restore stores the color, not a teammate\'s older words, place or lines', async () => {
  const w = await world({ nodes: ['a', 'b', 'c'].map((id) => note(id, { xPos: 0, yPos: 0 })) })
  const [ana, maya] = [w.open(), w.open()]
  for (const older of [CHANGES.words, CHANGES.place, CHANGES.line]) { change(ana, older, 'mine'); change(maya, older, 'theirs') }
  await ana.save()
  await putBack(w, { options: { name: 'Then' }, nodes: ['a', 'b', 'c'].map((id) => note(id, { xPos: 0, yPos: 0, text: `${id} then` })) })
  for (const since of [CHANGES.color, CHANGES.border]) {
    change(maya, since, 'mine')
    await maya.save()
  }
  const { options, relationships } = w.stored().nodes.find((each) => each.options.id === 'a')
  assert.deepEqual([options.backgroundColor, options.borderWidth, options.text, options.xPos, relationships.associations], ['red', 4, 'a then', 0, []])
})

test('such a page\'s own undo, redo and style are stored, for what they changed and nothing else it holds', async () => {
  const ids = ['a', 'b', 'c', 'd']
  const then = { a: 'a then', b: 'b then', c: 'c then', d: 'd then' }
  /** The page holds a teammate's words on d and its own person's on b, saved, from before the restore. `away`: it had not saved when the version was put back. */
  const start = async () => {
    const w = await world({ nodes: ids.map((id) => note(id)) })
    const page = w.open()
    const types = (id, text) => { page.note(id).options.text = text; page.follow.mine({ type: 'onNodeTextChanged', data: { id } }) }
    const deletes = (id) => { const back = page.remove(id); page.follow.mine({ type: 'onNodeDeleted', data: { id } }); return back }
    const step = (did, who = 'mine') => page.follow[who]({ type: 'onSlateReplaced', data: { action: 'undo', did: { added: [], removed: [], changed: [], options: [], ...did } } })
    page.note('d').options.text = 'by a teammate'
    page.follow.theirs({ type: 'onNodeTextChanged', data: { id: 'd' } })
    const versions = createSlateVersions({
      snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify({ options: { name: 'Then' }, nodes: ids.map((id) => note(id, { text: then[id] })) }), created: new Date() }) },
      projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore,
    })
    await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
    return { w, page, types, deletes, step, texts: () => Object.fromEntries(w.stored().nodes.map(({ options }) => [options.id, options.text])) }
  }
  const words = (id) => ({ changed: [{ id, keys: ['text', 'textLines'], lines: [] }] })

  // Every step saved as it is made, or (the page was away) all of them at once.
  for (const each of [true, false]) {
    const { w, page, types, deletes, step, texts } = await start()
    const save = async () => { if (each) await page.save() }
    // delete + save + undo
    const back = deletes('a')
    await save()
    if (each) assert.deepEqual(texts(), { b: 'b then', c: 'c then', d: 'd then' })
    back()
    step({ added: ['a'] })
    await save()
    // type + save + undo
    types('b', 'by mistake')
    await save()
    if (each) assert.equal(texts().b, 'by mistake')
    page.note('b').options.text = 'b'
    step(words('b'))
    await page.save()
    // (nothing of it was ever saved by a page that was away, so the version has it all as it was)
    assert.deepEqual(texts(), each ? { ...then, a: 'a', b: 'b' } : then, String(each))
    // a style worn and taken off
    Object.assign(page.slate.options, { theme: 'navy' })
    page.note('c').options.backgroundColor = 'navy'
    page.slate.nodes.push(note('art'))
    step({ changed: [{ id: 'c', keys: ['backgroundColor'], lines: [] }], options: ['theme'], added: ['art'] })
    await save()
    if (each) assert.deepEqual([texts().art, w.stored().options.theme, w.noteOf('c').backgroundColor, w.noteOf('c').text], ['art', 'navy', 'navy', 'c then'])
    page.remove('art')
    delete page.slate.options.theme
    delete page.note('c').options.backgroundColor
    step({ changed: [{ id: 'c', keys: ['backgroundColor'], lines: [] }], options: ['theme'], removed: ['art'] })
    await page.save()
    assert.deepEqual([texts().art, w.stored().options.theme ?? null, w.noteOf('c').backgroundColor], [undefined, null, undefined])
    assert.deepEqual([texts().d, w.stored().options.name], ['d then', 'Then'])
    // what they wrote, and a teammate's undo before it is saved
    types('c', 'mine')
    page.note('d').options.text = 'undone by a teammate'
    step(words('d'), 'theirs')
    await page.save()
    assert.deepEqual([texts().c, texts().d], ['mine', 'd then'])
  }

  // Deleted and undone between two saves, while a teammate's page stored it gone: it is back.
  const { w, page, deletes, step, texts } = await start()
  deletes('a')()
  step({ added: ['a'] })
  w.stored().nodes = w.stored().nodes.filter(({ options }) => options.id !== 'a')
  page.slate.options.collabBaseline = R2
  await page.save({ back: ['a', 'd'] })
  assert.deepEqual(Object.keys(texts()).sort(), ids)
  assert.equal(texts().a, 'a')
})

test('a note moved or sized by such a page is in the store as its person has it, not half of it', async () => {
  const w = await world({ nodes: ['a', 'b'].map((id) => note(id, { xPos: 10, yPos: 80 })) })
  const page = w.open()
  // Moved down and saved, or moved by a teammate: the page's own base has it either way.
  Object.assign(page.note('a').options, { yPos: 400, height: 90 })
  page.follow.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a' }] } })
  await page.save()
  const versions = createSlateVersions({
    snapshots: { keep: async () => {}, drop: async () => {}, findOne: async () => ({ _id: 'v1', snapshot: JSON.stringify({ options: {}, nodes: ['a', 'b'].map((id) => note(id, { xPos: 10, yPos: 80 })) }), created: new Date() }) },
    projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore,
  })
  await versions.restore({ kind: 'person', userId: 'owner' }, clone(w.stored()), { versionId: 'v1' })
  page.note('a').options.xPos = 260
  page.follow.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a' }] } })
  await page.save()
  assert.deepEqual([w.noteOf('a').xPos, w.noteOf('a').yPos, w.noteOf('a').height], [260, 400, 60], 'its place, and not its size')
  page.note('a').options.width = 200
  page.follow.mine({ type: 'onNodeResized', data: { id: 'a' } })
  await page.save()
  assert.deepEqual([w.noteOf('a').width, w.noteOf('a').height, 'textLines' in w.noteOf('a')], [200, 90, false])
})

test('a stamp no clock could give is not how far a room went', () => {
  const now = Date.now()
  for (const roomTime of [Number.MAX_SAFE_INTEGER, Infinity, -1, 1.5, '5', null, {}, now + 400 * 24 * 3600 * 1000])
    assert.deepEqual(roomKnown({ roomTime: 5 }, { fields: PAGE_FIELDS, roomTime }, now), {}, String(roomTime))
  assert.deepEqual(roomKnown({}, { fields: PAGE_FIELDS, roomTime: 0 }, now), { roomTime: 0 })
  assert.deepEqual(roomKnown({}, {}, now), {})
  const marker = { id: 's1', t: Number.MAX_SAFE_INTEGER, all: 'x' }
  assert.deepEqual(restoredMarker({ roomTime: '7', options: { collabBaseline: marker } }, 's1', now), restoredAt(now))
  assert.equal(restoredMarker(null, 's1', now).all, now)
})

test('Revert to original leaves the real size and the notes\' 3D fields as people left them: no style writes either', () => {
  const start = (options, hole) => ({ options: { id: 's1', ...options }, nodes: [note('plate'), note('hole', hole)] })
  for (const [was, since] of [[start({}, {}), [SIZE, HOLE]], [start({ space3d: SIZE }, HOLE), [null, {}]], [start({ space3d: SIZE }, HOLE), [{ v: 1, mmPerUnit: 9 }, { solidKind: 'add' }]]]) {
    // worn with a record of what the style wrote, before there was one, and with an original that still holds the size
    for (const how of ['record', 'none', 'size kept']) {
      const worn = how === 'none' ? keepOriginal(clone(was)) : clone(wearStyle(clone(was), { id: 'calm' }, { ambient: true }).slate)
      if (how === 'size kept') worn.options.styleOriginal.options.space3d = { v: 1, mmPerUnit: 77 }
      if (since[0]) worn.options.space3d = since[0]; else delete worn.options.space3d
      const hole = worn.nodes.find((node) => node.options.id === 'hole')
      for (const key of SOLID_NOTE_OPTIONS) delete hole.options[key]
      Object.assign(hole.options, since[1])
      const back = clone(revertToOriginal(worn).slate), now = back.nodes.find((node) => node.options.id === 'hole').options
      assert.deepEqual(back.options.space3d ?? null, since[0], how)
      assert.deepEqual(Object.fromEntries(SOLID_NOTE_OPTIONS.filter((key) => key in now).map((key) => [key, now[key]])), since[1], how)
      assert.equal(now.backgroundColor, undefined, `${how}: nothing of the style`)
    }
  }
})

test('a style worn or reverted tells the room which notes it took away, and no other', async () => {
  const said = []
  const engine = {
    nodes: { allNodes: [note('art'), note('a')] },
    ownStep: async (run) => run(),
    invoker: { onSlateReplaced: async (pkg) => { said.push(pkg); engine.nodes.allNodes = [note('a')] } },
    broadcast: (type, data) => said.push({ type, data }),
  }
  const doc = { options: { id: 's1' }, nodes: [note('a'), note('b')] }
  assert.equal(await replaceInOwnStep(engine, doc, 'style-revert'), JSON.stringify(doc))
  assert.deepEqual(said, [
    { type: 'onSlateReplaced', data: { snapshot: JSON.stringify(doc) } },
    { type: 'onSlateReplaced', data: { action: 'style-revert', snapshot: JSON.stringify(doc), removed: ['art'] } },
  ])
  // An engine that keeps the person's steps says what this one changed, too.
  const before = { nodes: [] }
  engine.undoRedo = { beforeRemote: () => (said.push('before'), before), changesSince: (since) => (said.push(since), { added: ['b'] }) }
  said.length = 0
  await replaceInOwnStep(engine, doc, 'style')
  assert.deepEqual(said, ['before', { type: 'onSlateReplaced', data: { snapshot: JSON.stringify(doc) } }, before, { type: 'onSlateReplaced', data: { action: 'style', snapshot: JSON.stringify(doc), removed: [], did: { added: ['b'] } } }])
  // every whole slate a person's own step sends goes this way
  for (const file of ['ui/components/slate/SlateStyle.jsx', 'ui/components/PresentSlate.jsx', 'api/client/offlineCanvas.js'])
    assert.doesNotMatch(readFileSync(new URL(`../web/app/imports/${file}`, import.meta.url), 'utf8'), /broadcast\?\.\('onSlateReplaced'/, file)
})

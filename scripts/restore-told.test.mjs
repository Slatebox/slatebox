// An earlier version put back on the server: open pages are told of it, and what a page changed before it knew is not
// written over the version. By the restore's number, never by comparing words or clocks: the version may hold the very words
// the page last knew. The page is told what was not taken, so its person can put it back themselves.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { createSlateVersions } from '../web/app/server/slate-versions/core.mjs'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { restoreOf, saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { followHeard } from '../web/app/imports/api/common/heard-changes.mjs'
import { drawRestored } from '../web/app/imports/api/client/drawRestored.mjs'
import { crossedBy, settledBase } from '../web/app/imports/api/common/restored-notes.mjs'
import { memoryBackend, offlineSlates } from '../web/app/imports/api/common/offline-slates.mjs'
import { appliesToCanvas, runFields } from '../web/app/imports/api/common/slate-operation-runs.mjs'

const note = (id, text, xPos = 0) => ({ options: { id, text, xPos, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const VERSION = [note('a', 'one'), note('b', 'two'), note('old', 'Only then')]

function world(t) {
  const w = makeExecWorld()
  t.after(() => w.close())
  const slate = () => w.slate('demo')
  slate().nodes = [note('a', 'one'), note('b', 'two'), note('new', 'Only now')]
  slate().options.description = 'Now'
  const runs = []
  const versions = createSlateVersions({
    snapshots: { keep: async () => {}, drop: async () => {}, find: async () => [], count: async () => 1,
      findOne: async ({ _id }) => ({ _id, slateId: 'slate-1', userId: 'owner', snapshot: JSON.stringify({ options: { id: 'slate-1', description: 'Then' }, nodes: VERSION }), created: new Date() }) },
    projectRoleOf: async () => null, projectCan: () => false, saveCore: w.saveCore,
    runs: { insertOne: async (row) => { runs.push(structuredClone(row)) } },
  })
  const owner = { kind: 'person', userId: 'owner', tokenId: null, scopes: [...API_TOKEN_SCOPES] }
  const restore = () => versions.restore(owner, slate(), { versionId: 'v1' })
  const restored = { since: async (slateId, number) => runs.filter((run) => run.slateId === slateId && run.restored.all > number).map((run) => run.restored) }
  const load = () => structuredClone({ options: { ...slate().options, id: 'slate-1' }, shareId: 'demo', nodes: slate().nodes })
  const deps = { slates: { findOne: async () => structuredClone(slate()) }, saveCore: w.saveCore, restored, denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [] }) }, guestViews: { findOne: async () => null }, slateAdmin: async () => false, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false }
  const save = (loaded, edit, { back = [], ...says } = { knowsRestores: true }) => {
    const page = structuredClone(loaded)
    edit(page)
    return saveNativeSlate(deps, { _id: 'owner' }, { slate: page, patch: savePatch(saveBaseOf(loaded), page, back), fields: 1, routeKey: 'demo', ...says })
  }
  const send = (request) => saveNativeSlate(deps, { _id: 'owner' }, { fields: 1, routeKey: 'demo', ...request })
  const text = (id) => slate().nodes.find((one) => one.options.id === id)?.options.text
  return { send, slate, runs, restore, load, save, text, restored }
}
const by = (page, id) => page.nodes.find((one) => one.options.id === id).options
const KNOWS = { knowsRestores: true }

test('open pages are told of a restore: its record names what it changed, and the run they are sent names nothing', async (t) => {
  const w = world(t)
  w.slate().nodes[1].options.text = 'two, later'
  const { revision } = await w.restore()
  assert.equal(w.runs.length, 1)
  const [run] = w.runs
  assert.deepEqual([run.slateId, run.slateShareId, run.revision], ['slate-1', 'demo', revision])
  assert.equal(run.restored.all, restoreOf(w.slate().options.collabBaseline))
  assert.deepEqual([[...run.restored.notes].sort(), run.restored.removed, run.restored.settings], [['b', 'old'], ['new'], ['description']])
  assert.ok(appliesToCanvas(run))
  // the run itself names no note, to anybody: a page that may edit is told as it reads the slate again (slates.open)
  for (const canEdit of [false, true]) assert.equal('restored' in runFields(canEdit), false)
  assert.doesNotMatch(JSON.stringify({ plan: run.plan, message: run.userMessage }), /"(a|b|new|old)"|two|Only/)
})

test('words written before the page knew of the restore are not written over it, also where the version holds the words it last knew', async (t) => {
  const w = world(t)
  const loaded = w.load()
  // (Ana's words were saved, and the version puts back the ones from before: her page's base and the store say the same)
  w.slate().nodes[0].options.text = 'Ana, saved'
  await w.restore()
  assert.equal(w.text('a'), 'one')
  const said = await w.save(loaded, (page) => { by(page, 'a').text = 'Ana, unsaved'; by(page, 'b').text = 'Untouched by the restore' })
  assert.equal(w.text('a'), 'one')
  assert.equal(w.text('b'), 'Untouched by the restore', 'what the restore did not change is written')
  assert.deepEqual(said.notTaken, { notes: ['a'] })
  assert.equal(said.behind, restoreOf(w.slate().options.collabBaseline))
})

test('nor a note taken away, added again or moved, a setting, or a line of a note the restore set', async (t) => {
  const w = world(t)
  const loaded = w.load()
  w.slate().nodes[0].options.xPos = 50
  await w.restore()
  const said = await w.save(loaded, (page) => {
    by(page, 'new').text = 'Written on a note the version does not have'
    by(page, 'a').xPos = 900
    page.options.description = 'Mine'
    page.nodes.push(note('mine', 'Made meanwhile'))
  })
  assert.deepEqual(w.slate().nodes.map((one) => one.options.id), ['a', 'b', 'old', 'mine'])
  assert.deepEqual([w.slate().nodes[0].options.xPos, w.slate().options.description], [0, 'Then'])
  assert.deepEqual([[...said.notTaken.notes].sort(), said.notTaken.settings], [['a', 'new'], ['description']])
  const gone = await w.save(loaded, (page) => { page.nodes = page.nodes.filter((one) => one.options.id !== 'a') })
  assert.ok(w.text('a'))
  assert.deepEqual(gone.notTaken, { notes: ['a'] })
})

test('a page that has the restored version writes as ever, and one behind two restores is held to both', async (t) => {
  const w = world(t)
  const first = w.load()
  w.slate().nodes[0].options.text = 'later'
  await w.restore()
  const second = w.load()
  assert.equal((await w.save(second, (page) => { by(page, 'a').text = 'After it' })).notTaken, undefined)
  assert.equal(w.text('a'), 'After it')
  w.slate().nodes[1].options.text = 'later too'
  await w.restore()
  assert.deepEqual((await w.save(first, (page) => { by(page, 'a').text = 'x'; by(page, 'b').text = 'y' })).notTaken.notes.sort(), ['a', 'b'])
  assert.deepEqual((await w.save(second, (page) => { by(page, 'b').text = 'y' })).notTaken.notes, ['b'])
})

test('a restore nobody has a record of any more: nothing the page changed on a stored note is written', async (t) => {
  const w = world(t)
  const loaded = w.load()
  await w.restore()
  w.runs.length = 0
  const said = await w.save(loaded, (page) => { by(page, 'b').text = 'Days old'; page.nodes.push(note('mine', 'Made meanwhile')) })
  assert.equal(w.text('b'), 'two')
  assert.equal(w.text('mine'), 'Made meanwhile')
  assert.deepEqual(said.notTaken, { notes: ['b'] })
})

test('a page of an earlier release, which could not say what was left out, saves as it did', async (t) => {
  const w = world(t)
  const loaded = w.load()
  w.slate().nodes[0].options.text = 'Ana, saved'
  await w.restore()
  const said = await w.save(loaded, (page) => { by(page, 'a').text = 'Ana, unsaved' }, {})
  assert.equal(w.text('a'), 'Ana, unsaved')
  assert.equal(said.notTaken, undefined)
})

test('a save sent twice, its first answer lost, is told the same the second time and written once', async (t) => {
  const w = world(t)
  const loaded = w.load()
  w.slate().nodes[0].options.text = 'Ana, saved'
  await w.restore()
  const edit = (page) => { by(page, 'a').text = 'Ana, unsaved'; by(page, 'b').text = 'Hers too' }
  const first = await w.save(loaded, edit, { ...KNOWS, saveId: 'save-one-0001' })
  w.slate().nodes.find((one) => one.options.id === 'b').options.text = 'Ben, later'
  const again = await w.save(loaded, edit, { ...KNOWS, saveId: 'save-one-0001' })
  assert.deepEqual(first.notTaken, { notes: ['a'] })
  assert.deepEqual([again.notTaken, again.behind], [first.notTaken, first.behind])
  assert.deepEqual([w.text('a'), w.text('b')], ['one', 'Ben, later'])
})

// Nobody reads the answer to the save a closing page sends (saveSlateLite.js leaveSaveOf), so nothing is left out of it.
test('closed before the page heard of the restore: her last words are stored, and nothing says later that they are not', async (t) => {
  const edit = (page) => { by(page, 'a').text = 'Ana, unsaved'; by(page, 'new').text = 'Hers too' }
  for (const kept of [false, true]) {
    const w = world(t)
    const loaded = w.load()
    const device = offlineSlates({ backend: memoryBackend(), now: () => 1000 })
    const page = structuredClone(loaded)
    edit(page)
    if (kept) await device.keepPending({ key: 'demo', userId: 'owner', slate: page, saveBase: saveBaseOf(loaded), access: 'edit', saveId: 'left-one-0001', fields: 1 })
    w.slate().nodes[0].options.text = 'Ana, saved'
    await w.restore()
    const left = await w.save(loaded, edit, { saveId: 'left-one-0001' })
    assert.equal(left.notTaken, undefined)
    assert.equal(w.text('a'), 'Ana, unsaved')
    // the same over the connection, by its name or by another one: the store has it, so nothing is said not to be taken
    for (const saveId of ['left-one-0001', 'left-one-0002']) {
      const again = await w.save(loaded, edit, { ...KNOWS, saveId })
      assert.deepEqual([w.text('a'), w.text('new'), again.notTaken], ['Ana, unsaved', 'Hers too', undefined], saveId)
    }
    // and what the device kept of it: her words are not offered to her, for they are there
    const offered = []
    await device.flush('demo', 'owner', w.send, {}, { onRefused: (entry) => offered.push(entry) })
    assert.deepEqual(offered.flatMap((entry) => savePatch(entry.saveBase, entry.slate)).flatMap((patch) => [...patch.changed.map((one) => one.id), ...patch.added.map((one) => one.options.id)]), [])
    // but where somebody reworded it since, that stays, and she is told
    w.slate().nodes[0].options.text = 'Ben, later'
    const last = await w.save(loaded, edit, { ...KNOWS, saveId: 'left-one-0001' })
    assert.deepEqual([w.text('a'), last.notTaken], ['Ben, later', { notes: ['a'] }])
  }
})

test('what a device kept from before a restore: the rest is saved, what the version replaced stays kept, and is given back to its person', async (t) => {
  const w = world(t)
  const device = offlineSlates({ backend: memoryBackend(), now: () => 1000 })
  const loaded = w.load()
  const page = structuredClone(loaded)
  by(page, 'a').text = 'Ana, offline'
  by(page, 'b').text = 'Hers too'
  await device.keepPending({ key: 'demo', userId: 'owner', slate: page, saveBase: saveBaseOf(loaded), access: 'edit', saveId: 'kept-one-0001', fields: 1 })
  w.slate().nodes[0].options.text = 'Ben, saved'
  await w.restore()
  const send = ({ slate, patch, ...says }) => { assert.equal(says.knowsRestores, true); return w.send({ slate, patch, ...says }) }
  for (const opening of ['first', 'second']) {
    const offered = []
    const result = await device.flush('demo', 'owner', send, {}, { onRefused: (entry) => offered.push(entry) })
    assert.equal(result.refused, 'an earlier version was restored', opening)
    assert.deepEqual([w.text('a'), w.text('b')], ['one', 'Hers too'], opening)
    assert.deepEqual(offered.map((entry) => savePatch(entry.saveBase, entry.slate).changed.map((one) => [one.id, one.note.options.text])), [[['a', 'Ana, offline']]], opening)
  }
  const [kept] = await device.waits('demo', 'owner')
  assert.equal(kept.refused.reason, 'an earlier version was restored')
})

test('a base that has the restore: what it changed is no change of the page\'s, everything else still is', () => {
  const before = { options: { name: 'Plan', description: 'x' }, nodes: [note('a', 'one'), note('b', 'two'), note('gone', 'was')] }
  const page = { options: { name: 'Mine', description: 'mine' }, nodes: [note('a', 'A'), note('b', 'B'), note('own', 'New here')] }
  const patchOf = (what) => savePatch(settledBase(saveBaseOf(before), page, what), page)
  const some = patchOf({ complete: true, notes: ['a'], removed: ['gone'], settings: ['description'] })
  assert.deepEqual([some.changed.map((one) => one.id), some.added.map((one) => one.options.id), some.removed, some.options], [['b'], ['own'], [], { name: 'Mine' }])
  const all = patchOf({ complete: false, notes: [], removed: [], settings: [] })
  assert.deepEqual([all.changed, all.added.map((one) => one.options.id), all.removed, all.options], [[], ['own'], [], {}])
})

// The room can bring the version before the page has heard of it itself: a teammate's page that has it says so. What is
// changed on it until the page reads the slate stands, and the page never takes for stored what the server does not hold.
test('changed on the version before the page has read it: her own stays, and so does a teammate\'s', async () => {
  const slateOf = (all, options, ...notes) => ({ options: { id: 'slate-1', ...options, ...(all && { collabBaseline: { id: 'slate-1', t: all, c: 0, k: `restored_${all}`, all } }) }, shareId: 'demo', nodes: notes })
  const older = slateOf(0, { description: 'Now', tags: 'x' }, note('a', 'a now'), note('b', 'b now'), note('c', 'c now'), note('d', 'd now'))
  const version = slateOf(7, { description: 'Then', tags: 'y' }, note('a', 'a then'), note('b', 'b then'), note('c', 'c then'), note('d', 'd then'))
  // since then: she rewords a and names the slate's description, Carl rewords b and c, and c is stored
  const stored = structuredClone(version)
  by(stored, 'c').text = 'c, Carl'
  const page = structuredClone(version)
  const follows = followHeard()
  const at = follows.now()
  follows.theirs({ type: 'onSlateReplaced', data: { action: 'superseded', did: { changed: ['a', 'b', 'c', 'd'].map((id) => ({ id, keys: ['text'] })), options: ['description', 'tags'] } } })
  for (const [who, id, text] of [['mine', 'a', 'a, hers'], ['theirs', 'b', 'b, Carl'], ['theirs', 'c', 'c, Carl']]) {
    follows[who]({ type: 'onNodeTextChanged', data: { id, text }, timestamp: 9, clientID: who === 'mine' ? 1 : 2 })
    by(page, id).text = text
  }
  follows.mine({ type: 'onSlateDescriptionChanged', data: { description: 'Hers' } })
  page.options.description = 'Hers'
  const engine = {
    options: page.options, nodes: { allNodes: [] }, exportJSON: () => JSON.stringify(page), saveBase: saveBaseOf(older),
    invoker: { onSlateReplaced: ({ data }) => { Object.assign(page, JSON.parse(data.snapshot)) } }, othersChange: async (change) => change(), collab: null,
  }
  const offered = []
  const drawn = await drawRestored(engine, {
    reopen: async (from) => { assert.equal(from, 0); return { slateBase: structuredClone(stored), restored: { complete: true, notes: ['a', 'b', 'c', 'd'], removed: [], settings: ['description', 'tags'] } } },
    exported: () => structuredClone(page), offer: (patch) => offered.push(patch),
    overtaken: () => ({ from: 0, before: older, version: JSON.stringify(version), unsaved: null, own: null, at, later: (anyone) => follows.since(at, anyone), by: () => follows.stamps(), page: 1 }),
  })
  assert.ok(drawn)
  assert.deepEqual(page.nodes.map((one) => one.options.text), ['a, hers', 'b, Carl', 'c, Carl', 'd then'])
  assert.deepEqual([page.options.description, page.options.tags], ['Hers', 'y'])
  // her next save says what the server does not have, and only that
  const patch = savePatch(engine.saveBase, structuredClone(page))
  assert.deepEqual(patch.changed.map(({ id, paths }) => [id, paths]), [['a', ['options.text']], ['b', ['options.text']]])
  assert.deepEqual(patch.options, { description: 'Hers' })
  assert.deepEqual(offered, [])
})

test('two versions heard of at once are drawn one after the other, also when the engine takes its time to begin', async () => {
  const slateOf = (all, ...notes) => ({ options: { id: 'slate-1', ...(all && { collabBaseline: { id: 'slate-1', t: all, c: 0, k: `restored_${all}`, all } }) }, shareId: 'demo', nodes: notes })
  const page = slateOf(0, note('a', 'now'))
  let begins = 40
  const drawn = []
  const engine = {
    options: page.options, nodes: { allNodes: [] }, exportJSON: () => JSON.stringify(page), saveBase: saveBaseOf(page), collab: null,
    invoker: { onSlateReplaced: ({ data }) => { Object.assign(page, JSON.parse(data.snapshot)); engine.options = page.options; drawn.push(by(page, 'a').text) } },
    othersChange: async (change) => { const wait = begins; begins = 0; await new Promise((done) => { setTimeout(done, wait) }); return change() },
  }
  const answers = [slateOf(7, note('a', 'the first')), slateOf(9, note('a', 'the second'))]
  const how = { reopen: async () => ({ slateBase: answers.shift(), restored: { complete: true, notes: ['a'], removed: [], settings: [] } }), exported: () => structuredClone(page) }
  await Promise.all([drawRestored(engine, how), drawRestored(engine, how)])
  assert.deepEqual(drawn, ['the first', 'the second'])
  assert.deepEqual([page.options.collabBaseline.all, savePatch(engine.saveBase, page).changed], [9, []])
})

test('an undo and a teammate\'s whole slate cross: the room is told of the undo again, also where it went back to what that slate says', () => {
  const [me, ben] = [11, 22]
  const mine = { notes: { a: { 'options.text': [5000, me] } }, settings: {} }
  // (Ben's page made its slate without having heard of the undo; it draws the change that was undone a moment later)
  const crossed = (notes, now = mine, since = 0) => crossedBy({ notes, settings: {} }, now, me, since)
  assert.equal(crossed({}), 5000)
  assert.equal(crossed({ a: { 'options.text': [4900, me] } }), 5000, 'he knew the change, not its undo')
  assert.equal(crossed({ a: { 'options.text': [5000, me] } }), 0, 'he had heard of it')
  assert.equal(crossed({ a: { 'options.text': [5100, ben] } }), 0, 'he changed the same since')
  assert.equal(crossed({}, mine, 5000), 0, 'long ago, or told again already')
  assert.equal(crossed({}, { notes: { a: { 'options.text': [5000, ben] } }, settings: {} }), 0, 'a teammate\'s is theirs to tell')
  assert.equal(crossed({}, { notes: { a: { 'options.text': [5000, me], 'options.xPos': [5200, me] } }, settings: { description: [4800, me] } }), 5200, 'the last of them')
})

test('a page draws the notes that came back beside what it has, and says that it was only that', async () => {
  const marked = (all) => ({ collabBaseline: { id: 'slate-1', t: all, c: 0, k: `restored_${all}`, all } })
  const page = { options: { id: 'slate-1' }, shareId: 'demo', nodes: [note('a', 'hers, not saved yet')] }
  const stored = { options: { id: 'slate-1', ...marked(7) }, shareId: 'demo', nodes: [note('a', 'now'), note('b', 'back')] }
  const engine = {
    options: page.options, nodes: { allNodes: [] }, exportJSON: () => JSON.stringify(page), saveBase: saveBaseOf({ ...page, nodes: [note('a', 'now')] }), collab: null,
    invoker: { onSlateReplaced: ({ data }) => { Object.assign(page, JSON.parse(data.snapshot)); engine.options = page.options } }, othersChange: async (change) => change(),
  }
  const restored = { complete: true, notes: ['b'], removed: [], settings: [], notesBack: true }
  const drawn = await drawRestored(engine, { reopen: async () => ({ slateBase: structuredClone(stored), restored }), exported: () => structuredClone(page), offer: () => assert.fail('nothing of hers was replaced') })
  assert.equal(drawn.notesBack, true)
  assert.deepEqual(page.nodes.map((one) => one.options.text), ['hers, not saved yet', 'back'])
  assert.deepEqual(savePatch(engine.saveBase, structuredClone(page)).changed.map(({ id, paths }) => [id, paths]), [['a', ['options.text']]])
})

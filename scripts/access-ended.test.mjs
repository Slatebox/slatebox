// What the page of a person whose access changed tells them when the server is slow or does not answer
// (web/app/imports/api/client/offlineCanvas.js accessEnded): no answer is never taken for no access.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const kept = []
let saving = false
const quiet = { async keepPending(entry) { kept.push(entry); return true }, async refuse() { return [] }, async waits() { return [] } }
meteor.mock('imports/api/client/offlineDevice', { deviceSlates: quiet, deviceUserId: () => 'ben', forgetOwnName() {}, getOpenPage: () => null, setOpenPage() {}, setLeavingAsks() {}, hasIndexedDB: () => true, signingOut: () => false })
meteor.mock('imports/api/client/connectionWatch', { savesWaiting: () => saving, trackSave: (save) => save, setWaitingCheck() {} })
Object.assign(meteor.Meteor, { userId: () => 'ben', loggingIn: () => false, status: () => ({ connected: true }) })

const listeners = { addEventListener() {}, removeEventListener() {} }
Object.assign(globalThis, { window: globalThis, document: { ...listeners, documentElement: { classList: { contains: () => false } } } }, listeners)
const { editsOf, saveUnsaved, seatSays, wordsKept } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')

const note = (id, text) => ({ options: { id, text, xPos: 1 }, relationships: { associations: [] } })
/** Ben's page on a slate he may edit. look: what the server answers when the page asks (a promise). */
function page(look, { shown = null, save = async () => {} } = {}) {
  const held = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A')] }
  const slate = { exportJSON: () => JSON.stringify(shown ?? held), saveBase: saveBaseOf(held), options: held.options }
  const seen = { told: [], lost: [], gone: [], back: 0, writes: true, asked: 0 }
  const key = `k${Math.random()}`
  const stop = saveUnsaved(key, {
    getSlate: () => slate, save, mayWrite: () => seen.writes, look: () => { seen.asked += 1; return look(seen.asked) },
    tell: (what, entries, more) => seen.told.push([what, more.access ?? null]),
    onGone: (now) => seen.gone.push(now),
    onLost: (now) => { seen.writes = false; seen.lost.push(now) }, onBack: () => { seen.writes = true; seen.back += 1 },
  })
  return { key, seen, stop, slate }
}
const never = () => new Promise(() => {})
async function pass(ms) {
  for (let left = ms; left > 0; left -= 250) { mock.timers.tick(250); for (let i = 0; i < 12; i += 1) await Promise.resolve() }
}
const clock = (t) => { mock.timers.enable({ apis: ['setTimeout', 'Date'] }); t.after(() => mock.timers.reset()) }

for (const [what, look] of [['does not answer', never], ['answers with faults', () => Promise.reject(new Error('500'))]]) {
  test(`made view only while the server ${what}: told view only, never no access, and the page stays`, async (t) => {
    clock(t)
    const { key, seen, stop } = page(look)
    t.after(stop)
    seatSays(key, 'read')
    assert.equal(seen.writes, false, 'editing stops at once')
    await pass(60000)
    assert.deepEqual(seen.told, [['ended', 'read']])
    assert.ok(seen.lost.every((now) => now === undefined), 'nothing takes them off the slate')
  })
}

test('the answer comes late: a commenter is given their comments, and one with no access any more is told then', async (t) => {
  clock(t)
  const answers = { comment: { slateBase: { options: {} }, accessLevel: 'COMMENT' }, none: null }
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  answers.comment.accessLevel = CONSTANTS.slateAccessPermissions.comment.id
  for (const [answer, told] of [[answers.comment, [['ended', 'read']]], [answers.none, [['ended', 'read'], ['ended', null]]]]) {
    const { key, seen, stop } = page((asked) => (asked <= 5 ? never() : Promise.resolve(answer)))
    seatSays(key, 'read')
    await pass(80000)
    assert.deepEqual(seen.told, told)
    assert.deepEqual(seen.lost.at(-1), answer)
    stop()
  }
})

test('no access, by the server\'s own word: told so with no answer to the page either', async (t) => {
  clock(t)
  const gone = page(never)
  t.after(gone.stop)
  seatSays(gone.key, 'none')
  await pass(60000)
  assert.deepEqual([gone.seen.told, gone.seen.lost.at(-1)], [[['ended', null]], null])
})

test('made view only and given back while the server does not answer: editing comes back when it does', async (t) => {
  clock(t)
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const may = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.edit.id }
  let up = false
  const { key, seen, stop } = page(() => (up ? Promise.resolve(may) : never()))
  t.after(stop)
  seatSays(key, 'read')
  await pass(50000)
  seatSays(key, 'write')
  await pass(50000)
  assert.equal(seen.writes, false)
  up = true
  await pass(40000)
  assert.equal(seen.writes, true)
  assert.deepEqual(seen.told.at(-1), ['back', null])
})

test('made view only with a phone\'s Edit text sheet open: the words typed there are kept with the note, and not put in the room', async (t) => {
  clock(t)
  const { holdPhoneText } = await import('../web/app/imports/api/client/phone-text.mjs')
  const { key, seen, stop, slate } = page(never)
  t.after(stop)
  const nodes = [{ options: note('a', 'A').options }, { options: note('b', 'B').options }]
  const invoked = []
  slate.nodes = { allNodes: nodes }
  slate.collab = { invoke: (pkgs) => { invoked.push(...pkgs); nodes[0].options.text = pkgs[0].data.text }, send: () => assert.fail('sent to the room') }
  slate.exportJSON = () => JSON.stringify({ options: { id: 's' }, nodes: [note('a', nodes[0].options.text)] })
  let words = { id: 'a', text: 'typed on a phone' }
  t.after(holdPhoneText(() => { const now = words; words = null; return now }))
  kept.length = 0
  seatSays(key, 'read')
  assert.deepEqual(invoked, [{ type: 'onNodeTextChanged', data: { id: 'a', text: 'typed on a phone' } }])
  assert.equal(editsOf(key).state.own.size ?? Object.keys(editsOf(key).state.own).length, 1, 'their own words')
  await pass(60000)
  assert.deepEqual(seen.told, [['ended', 'read']])
  assert.match(JSON.stringify(kept), /typed on a phone/)
})

test('words kept while others wrote too: what is kept says whose they are', async (t) => {
  clock(t)
  const { keepWhileOffline } = await import('../web/app/imports/api/client/offlineCanvas.js')
  const { offlineSlates, memoryBackend } = await import('../web/app/imports/api/common/offline-slates.mjs')
  const { screened } = await import('../web/app/imports/api/common/own-words.mjs')
  const key = 'both'
  const nodes = [note('a', 'A'), note('b', 'B')]
  const slate = { saveBase: saveBaseOf({ options: { id: 's' }, nodes }), exportJSON: () => JSON.stringify({ options: { id: 's' }, nodes: [note('a', 'A by Ben'), note('b', 'B by Ana, later')] }) }
  editsOf(key).mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by Ben' } })
  editsOf(key).theirs({ type: 'onNodeTextChanged', data: { id: 'b', text: 'B by Ana, later' } })
  meteor.Meteor.status = () => ({ connected: false })
  t.after(() => { meteor.Meteor.status = () => ({ connected: true }) })
  const stop = keepWhileOffline(key, () => slate)
  kept.length = 0
  stop()
  for (let i = 0; i < 12; i += 1) await Promise.resolve()
  const store = offlineSlates({ backend: memoryBackend() })
  await store.keepPending({ ...kept.at(-1), access: 'edit' })
  const [entry] = await store.waits(key, 'ben')
  assert.deepEqual(screened(entry).slate.nodes.map((one) => one.options.text), ['A by Ben', 'B'])
})

test('someone who only views or comments, told they have no access: the page leaves once the server opens nothing for them', async (t) => {
  clock(t)
  let answer = never
  const { key, seen, stop } = page(() => answer())
  t.after(stop)
  seen.writes = false
  seatSays(key, 'none')
  await pass(60000)
  assert.deepEqual([seen.gone, seen.told], [[], []], 'a server that does not answer takes nobody off the slate')
  answer = () => Promise.reject(new Error('500'))
  await pass(60000)
  assert.deepEqual(seen.gone, [], 'a fault does not either')
  answer = () => Promise.resolve(null)
  await pass(60000)
  assert.deepEqual([seen.gone, seen.told, seen.lost], [[null], [], []], 'its own word does, once')
})

test('someone who only views, told they have no access: the page stays where the server still opens the slate, or gives it back', async (t) => {
  clock(t)
  const still = page(() => Promise.resolve({ slateBase: { options: {} }, accessLevel: 'READ' }))
  t.after(still.stop)
  still.seen.writes = false
  seatSays(still.key, 'none')
  await pass(60000)
  assert.deepEqual([still.seen.gone, still.seen.asked], [[], 1])
  let answer = never
  const back = page(() => answer())
  t.after(back.stop)
  back.seen.writes = false
  seatSays(back.key, 'none')
  await pass(5000)
  seatSays(back.key, 'read')
  answer = () => Promise.resolve(null)
  await pass(60000)
  assert.deepEqual(back.seen.gone, [])
})

/** Ben changed note a and the server has not: his page on it, taken down as soon as it is led away, as the canvas is. */
function writing(t, look) {
  const shown = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A by Ben')] }
  const one = page(look, { shown })
  editsOf(one.key).mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by Ben' } })
  const leave = (to) => (now) => { to.push(now); if (now === null) { one.seen.keptByThen = kept.length; one.stop() } }
  for (const way of ['lost', 'gone']) { const list = one.seen[way]; one.seen[way] = { list, push: leave(list), at: (i) => list.at(i) } }
  t.after(() => { saving = false; one.stop() })
  kept.length = 0
  return one
}

test('lowered to viewing and removed half a second later, with a save on its way: the words are kept, they are told once, then the page leaves', async (t) => {
  clock(t)
  const { key, seen } = writing(t, () => Promise.resolve(null))
  saving = true
  seatSays(key, 'read')
  await pass(500)
  seatSays(key, 'none')
  await pass(1000)
  assert.deepEqual([seen.gone.list, seen.lost.list.filter((now) => now === null)], [[], []], 'nothing leads away while the save is on its way')
  await pass(60000)
  assert.deepEqual(kept.map((entry) => entry.slate.nodes.map((one) => one.options.text)), [['A by Ben']])
  assert.equal(seen.keptByThen, 1, 'kept before the page leaves')
  assert.deepEqual(seen.told, [['ended', null]])
  assert.equal(seen.gone.list.length + seen.lost.list.filter((now) => now === null).length, 1, 'led away once')
})

test('lowered to viewing, and removed an hour later: the page leaves', async (t) => {
  clock(t)
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  let answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.read.id }
  const { key, seen, stop } = page(() => Promise.resolve(answer))
  t.after(stop)
  seatSays(key, 'read')
  await pass(3600000)
  assert.deepEqual([seen.told, seen.gone], [[['ended', 'read']], []])
  answer = null
  seatSays(key, 'none')
  await pass(10000)
  assert.deepEqual(seen.gone, [null])
})

test('another way out waits until what they wrote is kept: a workshop that is gone while the save is on its way', async (t) => {
  clock(t)
  const { key, seen } = writing(t, never)
  await wordsKept(key) // nothing at work: no wait
  await wordsKept('no such page')
  saving = true
  seatSays(key, 'none')
  let free = false
  wordsKept(key).then(() => { free = true })
  await pass(1000)
  assert.deepEqual([free, kept.length], [false, 0])
  await pass(60000)
  assert.deepEqual([free, kept.length, seen.told], [true, 1, [['ended', null]]])
})

test('lowered to viewing as the canvas is taken down: its notes are not taken for removed ones, and they are told', async (t) => {
  clock(t)
  const { key, seen, slate } = page(never)
  saving = true
  t.after(() => { saving = false })
  kept.length = 0
  seatSays(key, 'read')
  await pass(26000)
  // Slate.destroy: marked, then no notes
  Object.assign(slate, { _destroyed: true, exportJSON: () => JSON.stringify({ options: slate.options, nodes: [] }) })
  await pass(60000)
  assert.deepEqual([kept, seen.told], [[], [['ended', 'read']]])
})

test('given back while the slate is taken down: nothing of it goes to the room, nor to the server', async (t) => {
  clock(t)
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const sent = []
  let answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.read.id }
  let drawn = null
  const shown = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A by Ben')] }
  const { key, slate, stop } = page(() => Promise.resolve(answer), { shown, save: async () => { sent.push('server') } })
  t.after(stop)
  editsOf(key).mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by Ben' } })
  const live = { synced: true, applying: true, isReadOnlyRole: () => false, isCollabConnected: () => true, whenApplied: () => new Promise((resolve) => { drawn = () => { live.applying = null; resolve() } }) }
  Object.assign(slate, { collab: live, ownStep: (step) => step(), invoker: { onSlateReplaced() {} }, broadcast() { sent.push('room') } })
  seatSays(key, 'read')
  await pass(5000)
  answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.edit.id }
  seatSays(key, 'write')
  await pass(5000)
  assert.ok(drawn, 'the page waits for its room')
  Object.assign(slate, { _destroyed: true, exportJSON: () => JSON.stringify({ options: slate.options, nodes: [] }) })
  drawn()
  await pass(5000)
  assert.deepEqual(sent, [])
})

test('given back while the slate is drawn again, with a change waiting: nothing is thrown, sent or lost', async (t) => {
  clock(t)
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const sent = []
  let answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.read.id }
  const shown = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A by Ben')] }
  const { key, slate, stop } = page(() => Promise.resolve(answer), { shown, save: async () => { sent.push('server') } })
  t.after(stop)
  const thrown = []
  const hear = (error) => { thrown.push(error.message) }
  process.on('unhandledRejection', hear)
  t.after(() => { process.off('unhandledRejection', hear) })
  kept.length = 0
  editsOf(key).mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by Ben' } })
  Object.assign(slate, { broadcast() { sent.push('room') } })
  seatSays(key, 'read')
  await pass(5000)
  assert.equal(kept.length, 1)
  Object.assign(slate, { _destroyed: true, exportJSON: () => JSON.stringify({ options: slate.options, nodes: [] }) })
  answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.edit.id }
  seatSays(key, 'write')
  await pass(20000)
  await new Promise((resolve) => { setImmediate(resolve) })
  assert.deepEqual([thrown, sent, kept.length], [[], [], 1])
})

test('given back, and what waited is saved: what this page kept of it goes, an open offer of what a version replaced stays', async (t) => {
  clock(t)
  const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
  const { RESTORED } = await import('../web/app/imports/api/common/offline-slates.mjs')
  let answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.read.id }
  const [entries, taken, saves] = [[], [], []]
  const { waits } = quiet
  Object.assign(quiet, { waits: async () => entries, taken: async ({ saveId }) => { taken.push(saveId) } })
  t.after(() => { quiet.waits = waits; delete quiet.taken })
  const shown = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A by Ben')] }
  const { key, seen, slate, stop } = page(() => Promise.resolve(answer), { shown, save: async () => { saves.push(1) } })
  t.after(stop)
  editsOf(key).mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by Ben' } })
  const live = { synced: true, applying: null, isReadOnlyRole: () => false, isCollabConnected: () => true, whenApplied: async () => {} }
  Object.assign(slate, { collab: live, ownStep: (step) => step(), invoker: { onSlateReplaced() {} }, broadcast() {} })
  kept.length = 0
  seatSays(key, 'read')
  await pass(5000)
  const at = kept.at(-1).page
  entries.push({ saveId: 'waited', page: at, refused: { reason: 'no access' } }, { saveId: 'offer', page: at, refused: { reason: RESTORED } }, { saveId: 'elsewhere', page: 'another', refused: { reason: 'no access' } })
  answer = { slateBase: { options: {} }, accessLevel: CONSTANTS.slateAccessPermissions.edit.id }
  seatSays(key, 'write')
  await pass(20000)
  assert.deepEqual([seen.writes, saves.length, taken], [true, 1, ['waited']])
})

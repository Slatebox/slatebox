// Signed out everywhere while writing in a note (web/app/imports/api/client/offlineCanvas.js): the words are kept in this
// browser under the person who wrote them, whichever is heard first, that the session is over or that the seat is.
import assert from 'node:assert/strict'
import { beforeEach, mock, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

let user = 'ben'
let saving = false
let openPage = null
let store = null
const watching = []
const device = Object.fromEntries(['keepPending', 'refuse', 'waits', 'saved', 'taken'].map((name) => [name, (...args) => store[name](...args)]))
// (a slate opened here is known by the right it was opened with)
device.keepPending = (entry) => store.keepPending({ ...entry, access: entry.access ?? 'edit' })
meteor.mock('tracker', { Tracker: { autorun(fn) { watching.push(fn); fn({}); return { stop() { watching.splice(watching.indexOf(fn), 1) } } }, nonreactive: (fn) => fn() } })
meteor.mock('imports/api/client/offlineDevice', { setLeavingAsks() {}, deviceSlates: device, deviceUserId: () => user, forgetOwnName() {}, getOpenPage: () => openPage, setOpenPage(page) { openPage = page }, hasIndexedDB: () => true, signingOut: () => false })
meteor.mock('imports/api/client/connectionWatch', { savesWaiting: () => saving, trackSave: (save) => save, setWaitingCheck() {} })
Object.assign(meteor.Meteor, { userId: () => user, loggingIn: () => false, status: () => ({ connected: true }) })
const listeners = { addEventListener() {}, removeEventListener() {} }
Object.assign(globalThis, { window: globalThis, document: { ...listeners, documentElement: { classList: { contains: () => false } } } }, listeners)
const { editsOf, saveUnsaved, seatSays } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { offlineSlates, memoryBackend } = await import('../web/app/imports/api/common/offline-slates.mjs')

beforeEach(() => { user = 'ben'; saving = false; store = offlineSlates({ backend: memoryBackend() }) })
const turn = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve() }
async function pass(ms) { await turn(); for (let left = ms; left > 0; left -= 5) { mock.timers.tick(5); await turn() } }

/** Ben's page, with a note open and words typed in it that are saved nowhere. board: the note is a card of a board. */
function writing(t, { board = false, look = () => Promise.resolve(null) } = {}) {
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const note = { options: { id: 'a', text: 'A', xPos: 1 }, relationships: { associations: [] } }
  const saved = structuredClone({ options: { id: 's', name: 'Plan' }, nodes: [note] })
  const seen = { told: [], writes: true }
  let inline = true
  const node = { ...note, editor: { isInlineEditing: () => inline, draft: () => ({ text: 'A, and what Ben was typing' }), cancelInline() { inline = false } } }
  const slate = {
    options: saved.options, saveBase: saveBaseOf(saved), nodes: { allNodes: [node] }, governanceOf: () => board,
    collab: { invoke: ([{ data }]) => { note.options.text = data.text } },
    exportJSON: () => JSON.stringify({ options: saved.options, nodes: [note] }),
  }
  const key = `k${Math.random()}`
  const stop = saveUnsaved(key, {
    getSlate: () => slate, save: async () => {}, mayWrite: () => seen.writes, look,
    tell: (what, _entries, { kept, access }) => seen.told.push([what, access ?? null, kept]), onLost: () => { seen.writes = false }, onBack: () => { seen.writes = true },
  })
  t.after(() => { stop(); mock.timers.reset() })
  const words = async (userId = 'ben') => (await store.waits(key, userId)).map((entry) => ({ texts: entry.slate.nodes.map((one) => one.options.text), refused: Boolean(entry.refused) }))
  return { key, seen, words, slate }
}
/** The connection closed and the server has no session for this person any more; the page waits for the words, then loads again. */
async function sessionOver() {
  user = null
  for (const fn of [...watching]) fn({})
  await openPage.sessionEnded()
}
const WORDS = { board: ['A', 'A, and what Ben was typing'], note: ['A, and what Ben was typing'] }

for (const kind of ['note', 'board']) {
  for (const gap of [0, 5, 25, 500, 2900]) {
    test(`${kind}: the seat ends ${gap} ms before the session: kept once, for when they sign in again`, async (t) => {
      const { key, words } = writing(t, { board: kind === 'board' })
      saving = true // a save of theirs is on its way, as it is while someone writes
      seatSays(key, 'none')
      await pass(gap)
      await sessionOver()
      assert.deepEqual(await words(), [{ texts: WORDS[kind], refused: false }], 'by the time the page loads again')
      await pass(10000)
      assert.deepEqual(await words(), [{ texts: WORDS[kind], refused: false }], 'and after, if it did not')
    })
  }

  test(`${kind}: the session ends before the seat: kept once`, async (t) => {
    const { key, words } = writing(t, { board: kind === 'board' })
    const over = sessionOver()
    seatSays(key, 'none')
    await over
    await pass(10000)
    assert.deepEqual(await words(), [{ texts: WORDS[kind], refused: false }])
  })
}

test('the seat ends, no answer comes, and the session ends while the page still asks: kept', async (t) => {
  const { key, words } = writing(t, { look: () => new Promise(() => {}) })
  seatSays(key, 'none')
  await pass(7000)
  await sessionOver()
  assert.deepEqual(await words(), [{ texts: WORDS.note, refused: false }])
})

test('the seat alone ends: kept as what they may not save, and they are told; a session that ends later adds nothing', async (t) => {
  const { key, seen, words } = writing(t)
  seatSays(key, 'none')
  await pass(1000)
  assert.deepEqual([await words(), seen.told], [[{ texts: WORDS.note, refused: true }], [['ended', null, true]]])
  await sessionOver()
  assert.deepEqual(await words(), [{ texts: WORDS.note, refused: true }])
})

test('nothing of their own on the page: nothing is kept', async (t) => {
  const { key, words, slate } = writing(t)
  slate.nodes.allNodes = []
  assert.ok(editsOf(key))
  seatSays(key, 'none')
  await sessionOver()
  assert.deepEqual(await words(), [])
})

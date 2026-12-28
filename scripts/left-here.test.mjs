// Signing out ends saving in every tab (web/app/imports/api/common/left-here.mjs): once its person signed out here themselves, a
// tab keeps nothing more of theirs, and what it still wrote goes. A session that only ended keeps their words for them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const box = new Map()
const localStorage = { get length() { return box.size }, key: (i) => [...box.keys()][i] ?? null, getItem: (k) => box.get(k) ?? null, setItem: (k, v) => { box.set(k, String(v)) }, removeItem: (k) => { box.delete(k) } }
Object.defineProperty(globalThis, 'localStorage', { value: localStorage, configurable: true })
const heard = new Map()
const listeners = { addEventListener(type, run) { heard.set(type, run) }, removeEventListener(type) { heard.delete(type) } }
Object.assign(globalThis, { window: globalThis, document: { ...listeners, querySelector: () => null, documentElement: { classList: { contains: () => false } } } }, listeners)

const { allWhoLeft, cameBack, leavesHere, leftHere } = await import('../web/app/imports/api/common/left-here.mjs')
const { memoryBackend, offlineSlates } = await import('../web/app/imports/api/common/offline-slates.mjs')
let user = 'ben'
let account = null
let connected = true
let open = null
let store = null
let backend = null
const device = new Proxy({}, { get: (_, name) => (...args) => store[name](...args) })
meteor.mock('imports/api/client/offlineDevice', { setLeavingAsks() {}, deviceSlates: device, deviceUserId: () => user, forgetOwnName() {}, getOpenPage: () => open, setOpenPage(page) { open = page }, hasIndexedDB: () => true, signingOut: () => false })
meteor.mock('imports/api/client/connectionWatch', { savesWaiting: () => false, trackSave: (save) => save, setWaitingCheck() {} })
Object.assign(meteor.Meteor, { user: () => account, userId: () => user, loggingIn: () => false, status: () => ({ connected }) })
const { keepWhileOffline, rememberLoaded, saveUnsaved, someoneElses } = await import('../web/app/imports/api/client/offlineCanvas.js')
const { saveBaseOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')

const signedIn = (id) => { user = id; box.set('Meteor.userId', id); box.set('Meteor.loginToken', `t-${id}`) }
const signedOff = () => { user = null; account = null; box.delete('Meteor.userId'); box.delete('Meteor.loginToken') }
const student = { classroom: { student: true } }

/** A tab of Ben's with note a open for writing. The computer's storage is shared with his other tabs. */
async function tab(t, { who = {} } = {}) {
  account = { _id: 'ben', orgId: 'team', isAnonymous: false, ...who }
  meteor.Meteor.user = () => account
  connected = true
  const nodes = ['a', 'b'].map((id) => ({ options: { id, text: id.toUpperCase(), xPos: 1, yPos: 2, width: 3, height: 4 }, relationships: { associations: [] } }))
  let draft = 'A, and more'
  nodes[0].editor = { isInlineEditing: () => draft !== null, draft: () => ({ text: draft }), cancelInline() { draft = null } }
  const exported = () => ({ options: { id: 's', name: 'Plan' }, nodes: nodes.map(({ options, relationships }) => ({ options: { ...options }, relationships })) })
  const collab = { invoke: (pkgs) => [pkgs].flat().forEach(({ data }) => { nodes.find((one) => one.options.id === data.id).options.text = data.text }), send() {} }
  const slate = { exportJSON: () => JSON.stringify(exported()), saveBase: saveBaseOf(exported()), options: exported().options, nodes: { allNodes: nodes }, collab, governanceOf: () => null }
  const key = `k${Math.random()}`
  await rememberLoaded({ key, slateBase: { ...exported(), userId: 'teacher', orgId: 'team' }, accessLevel: { isEditable: true } })
  let writes = true
  t.after(saveUnsaved(key, { getSlate: () => slate, save: async () => {}, mayWrite: () => writes, look: () => new Promise(() => {}), tell() {}, onLost: () => { writes = false }, onBack: () => { writes = true } }))
  t.after(keepWhileOffline(key, () => slate))
  return { key, page: open, slate, nodes }
}
const fresh = (t) => {
  box.clear(); heard.clear(); signedIn('ben')
  backend = memoryBackend()
  store = offlineSlates({ backend, enabled: () => true, left: leftHere })
  t.after(() => { box.clear(); open = null })
}
/** Sign out in another tab, in the order of client/signOut.js: the word to the other tabs, the clearing, the session's end. */
const signsOutElsewhere = async () => { leavesHere('ben'); await store.forgetAll() }
const kept = async (id = 'ben') => [...(await backend.all('pending')), ...(await backend.all('slates'))].filter((entry) => entry.userId === id).length
const words = async (key, id) => (await store.waits(key, id)).map((entry) => entry.slate.nodes[0].options.text)

for (const [name, who] of [['a member', {}], ['a student in a team', student]]) {
  test(`${name} signs out in one tab: a tab with a note open for writing keeps nothing`, async (t) => {
    fresh(t)
    const { page } = await tab(t, { who })
    await signsOutElsewhere()
    signedOff()
    await page.sessionEnded()
    assert.equal(await kept(), 0)
  })

  test(`${name}: a session that only ended keeps the words of both tabs for them, and for nobody else`, async (t) => {
    fresh(t)
    const one = await tab(t, { who })
    const two = await tab(t, { who })
    signedOff()
    await one.page.sessionEnded()
    await two.page.sessionEnded()
    assert.deepEqual([await words(one.key, 'ben'), await words(two.key, 'ben')], [['A, and more'], ['A, and more']])
    signedIn('ana')
    await store.keepOnlyFor('ana', { member: true })
    for (const { key } of [one, two]) assert.deepEqual([await store.waits(key, 'ana'), await store.open(key, 'ana')], [[], null])
    assert.deepEqual([await store.recent('ana'), await store.waitingFor('ana')], [[], []])
    // they sign out themselves later: nothing of theirs is left
    await signsOutElsewhere()
    assert.equal(await kept(), 0)
  })

  test(`${name}: words kept as the right to edit ended are theirs only, and go when they sign out`, async (t) => {
    fresh(t)
    const { key, slate } = await tab(t, { who })
    slate.nodes.allNodes[0].options.text = 'A, reworded'
    await store.keepPending({ key, userId: 'ben', slate: JSON.parse(slate.exportJSON()), saveBase: slate.saveBase, page: 'p', access: 'edit' })
    await store.refuse(key, 'ben', 'no right to edit')
    assert.deepEqual([await words(key, 'ben'), await words(key, 'ana'), await store.recent('ana'), await store.waitingFor('ana'), await store.open(key, 'ana')], [['A, reworded'], [], [], [], null])
    await signsOutElsewhere()
    assert.equal(await kept(), 0)
  })
}

test('a write that was under way while everything was cleared goes again', async (t) => {
  fresh(t)
  const { page } = await tab(t)
  const real = backend.changePending
  let write = null
  backend.changePending = (...args) => new Promise((resolve) => { write = () => resolve(real(...args)) })
  const ending = page.sessionEnded()
  while (!write) await new Promise((resolve) => { setImmediate(resolve) })
  await signsOutElsewhere()
  backend.changePending = real
  write()
  await ending
  assert.equal(await kept(), 0)
})

const settled = async () => { for (let i = 0; i < 40; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
test('a tab with changes that are not saved, as it is put away: kept, but not once its person signed out, under nobody\'s name', async (t) => {
  for (const [signsOut, next, expected] of [[false, null, [1, 0]], [true, null, [0, 0]], [true, 'ana', [0, 0]]]) {
    fresh(t)
    const { nodes } = await tab(t)
    await store.forgetAll()
    connected = false
    nodes[0].options.text = 'A, written before it slept'
    if (signsOut) await signsOutElsewhere()
    // (it slept through all of that, and wakes with someone else signed in, or before it has noticed anything)
    if (next) { signedOff(); signedIn(next); account = { _id: next, orgId: 'team', isAnonymous: false } }
    heard.get('pagehide')()
    await settled()
    assert.deepEqual([await kept('ben'), await kept('ana')], expected, `${signsOut} ${next}`)
    assert.equal(heard.has('beforeunload'), false)
  }
})

test('the store: no copy and no change of someone who signed out here; the others as before', async (t) => {
  fresh(t)
  const slate = { options: { name: 'Plan' }, nodes: [{ options: { id: 'a', text: 'A' } }] }
  const all = async (userId) => [await store.remember({ key: 's', userId, slate, access: 'edit' }), await store.keepPending({ key: 's', userId, slate, saveBase: saveBaseOf(slate), access: 'edit' }), await store.saved({ key: 's', userId, slate })]
  leavesHere('ben')
  assert.deepEqual([await all('ben'), await kept()], [[false, false, false], 0])
  assert.deepEqual(await all('ana'), [true, true, true])
})

test('who signed out here is known until they are back, also after hours and with others signed in meanwhile', (t) => {
  fresh(t)
  const hours = Date.now() - 9 * 60 * 60 * 1000
  leavesHere('ben', hours); signedOff()
  leavesHere('eve', hours)
  signedIn('ana')
  assert.deepEqual([leftHere('ben'), leftHere('eve'), leftHere('ana'), leftHere(null), allWhoLeft().sort()], [true, true, false, false, ['ben', 'eve']])
  // an entry holds the time and nothing else
  assert.deepEqual([...box].filter(([key]) => key.includes('left')).map(([key, value]) => [key, value]).sort(), [['slatebox:left:ben', String(hours)], ['slatebox:left:eve', String(hours)]])
  cameBack('ben')
  assert.deepEqual([leftHere('ben'), allWhoLeft()], [false, ['eve']])
})

test('they sign in again: words are kept again at once', async (t) => {
  fresh(t)
  await signsOutElsewhere()
  signedOff()
  signedIn('ben'); cameBack('ben')
  const { key, page } = await tab(t)
  await page.sessionEnded()
  assert.deepEqual(await words(key, 'ben'), ['A, and more'])
})

test('a page closed before the sign-out was through: still signed in later, they are here; the mark goes', (t) => {
  fresh(t)
  leavesHere('ben')
  assert.equal(leftHere('ben'), true)
  leavesHere('ben', Date.now() - 60 * 1000)
  assert.deepEqual([leftHere('ben'), box.has('slatebox:left:ben')], [false, false])
})

test('storage that is blocked stops nothing', (t) => {
  fresh(t)
  const { getItem } = localStorage
  localStorage.getItem = () => { throw new Error('blocked') }
  t.after(() => { localStorage.getItem = getItem })
  assert.deepEqual([leftHere('ben'), allWhoLeft()], [false, []])
})

test('an account being deleted tells the other tabs too; the next page clears what was left', () => {
  const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  const code = app('imports/api/client/offlineDevice.js')
  assert.match(code, /export function forgetDeviceNext\(on\) \{\n\s+if \(on\) leavesHere\(Meteor\.userId\(\)\); else cameBack\(Meteor\.userId\(\)\)/)
  assert.match(code, /enabled: offlineOn, left: leftHere \}\)/)
  assert.match(code, /allWhoLeft\(\)\.forEach\(userId => \{ deviceSlates\.forgetPerson\(userId\)/)
})

// ---- the session only ended, and someone else signed in while this tab slept
const anaIsHere = () => { signedOff(); signedIn('ana'); account = { _id: 'ana', orgId: 'team', isAnonymous: false } }
// the page goes with a note open for writing: closed as on a click beside it, then what the page holds is kept
const goes = async (nodes) => {
  nodes[0].options.text = nodes[0].editor.draft().text
  nodes[0].editor.cancelInline()
  heard.get('pagehide')()
  await settled()
}
const waiting = async () => (await backend.all('pending')).map((entry) => [entry.userId, entry.slate.nodes[0].options.text])
const nothingFor = async (id) => assert.deepEqual([await store.recent(id), await store.waitingFor(id)], [[], []])
for (const on of [true, false]) {
  const how = on ? 'connected' : 'no connection'
  test(`a note open for writing as the page goes, its person signed out in another tab (${how}): nothing is kept`, async (t) => {
    fresh(t)
    const { nodes } = await tab(t)
    await store.forgetAll()
    connected = on
    await signsOutElsewhere()
    await goes(nodes)
    assert.deepEqual(await waiting(), [])
    anaIsHere()
    await nothingFor('ana')
  })
  test(`the same, the session only ended and someone else is here (${how}): the words wait for whose they are`, async (t) => {
    fresh(t)
    const { nodes } = await tab(t)
    await store.forgetAll()
    connected = on
    anaIsHere()
    await goes(nodes)
    assert.deepEqual(await waiting(), [['ben', 'A, and more']])
    await nothingFor('ana')
  })
}
test('the same with its person still here: kept for them', async (t) => {
  fresh(t)
  const { nodes } = await tab(t)
  await store.forgetAll()
  await goes(nodes)
  assert.deepEqual(await waiting(), [['ben', 'A, and more']])
})
test('a guest who signed in on the page: kept as the member they are now', async (t) => {
  fresh(t)
  signedIn('guest1')
  const { nodes } = await tab(t, { who: { _id: 'guest1', isAnonymous: true } })
  await store.forgetAll()
  connected = false
  nodes[0].options.text = 'by the guest'
  signedIn('ben')
  account = { _id: 'ben', orgId: 'team', isAnonymous: false }
  heard.get('pagehide')()
  await settled()
  assert.deepEqual(await waiting(), [['ben', 'by the guest']])
})
test('the tab sees that someone else is here: the words wait for whose they are, and the page opens again, saving nothing', async (t) => {
  fresh(t)
  const { Tracker } = await import('meteor/tracker')
  const runs = []
  const real = Tracker.autorun
  let reloads = 0
  Tracker.autorun = (run) => { const one = { stop() {} }; runs.push(() => run(one)); run(one); return one }
  Object.defineProperty(globalThis, 'location', { value: { reload() { reloads += 1 }, pathname: '/' }, configurable: true })
  t.after(() => { Tracker.autorun = real })
  const { key } = await tab(t)
  await store.forgetAll()
  assert.equal(someoneElses(key), false)
  anaIsHere()
  assert.equal(someoneElses(key), true)
  runs.forEach((run) => run())
  await settled()
  assert.deepEqual([await waiting(), reloads], [[['ben', 'A, and more']], 1])
  await nothingFor('ana')
})
test('the class card asks about unsaved changes as Sign out does, and clears only what is that person\'s', () => {
  const signOut = readFileSync(new URL('../web/app/imports/api/client/signOut.js', import.meta.url), 'utf8')
  const card = signOut.slice(signOut.indexOf('export const signOutHere'), signOut.indexOf('const loggedOut'))
  const order = ['await mayLeave()', 'leavesHere(id)', 'forgetDrafts()', 'deviceSlates.forgetPerson(id)', 'await loggedOut()'].map((step) => card.indexOf(step))
  assert.ok(order.every((at, i) => at > (order[i - 1] ?? 0)), String(order))
  const join = readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8')
  assert.match(join, /signOutHere\(\{ forget: true \}\)\.then\(out => \(out \? go\(\) : done\(STILL_HERE\)\)\)/)
})

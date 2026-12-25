// Whose waiting edits a browser asks the server about, and when (offlineDevice.js askIfGone, settleGoneAsks): the real module
// with an in-memory store (offline-slates.mjs memoryBackend) and a stand-in Meteor. Two cases a review found (2026-12-23):
// a student archived first (asked, "not gone") and deleted 30 days later is asked again when a page opens; and the words an
// open page keeps as the session ends are waited for before the browser looks. Asked at most once a day per person, never
// about the person signed in, and about everyone something is kept for (no short list that drops the oldest).
// Run: node --test scripts/account-gone-asks.test.mjs
import { registerHooks } from 'node:module'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'

const APP = new URL('../web/app/', import.meta.url).href
registerHooks({ resolve(s, c, next) {
  if (s === 'meteor/meteor') return { url: 'data:text/javascript,export const Meteor = globalThis.__m', shortCircuit: true }
  if (c.parentURL?.startsWith(APP) && s.startsWith('.') && !/\.\w+$/.test(s)) { const u = new URL(`${s}.js`, c.parentURL); if (existsSync(fileURLToPath(u))) return { url: u.href, format: 'module', shortCircuit: true } }
  return next(s, c)
} })
const store = new Map()
const localStorage = { get length() { return store.size }, key: i => [...store.keys()][i] ?? null, getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k) }
globalThis.window = { localStorage, addEventListener() {} }
globalThis.document = { addEventListener() {}, querySelector: () => null }
globalThis.indexedDB = {}
const goneIds = new Set()
let asked = []
let signedIn = null
globalThis.__m = { settings: { public: {} }, userId: () => signedIn, user: () => null, isClient: true, startup() {}, status: () => ({ connected: true }),
  callAsync: async (_name, { userId }) => { asked.push(userId); await new Promise(r => setTimeout(r, 5)); return { gone: goneIds.has(userId) } } }
let clock = Date.UTC(2026, 11, 23)
Date.now = () => clock
const { memoryBackend, offlineSlates } = await import('../web/app/imports/api/common/offline-slates.mjs')
const device = await import('../web/app/imports/api/client/offlineDevice.js')
const { owe, owedTo } = await import('../web/app/imports/api/common/guest-owed.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms))
const slate = t => ({ options: { id: 's', name: 'Plan' }, nodes: [{ options: { id: 'a', text: t } }] })
const DAY = 24 * 60 * 60 * 1000
const fresh = () => {
  store.clear(); asked = []; goneIds.clear(); signedIn = null; device.setOpenPage(null)
  const backend = memoryBackend()
  Object.assign(device.deviceSlates, offlineSlates({ backend, now: () => clock }))
  return backend
}
const write = (userId, key = `k-${userId}`) => device.deviceSlates.keepPending({ key, userId, slate: slate(`${userId}'s last words`), saveBase: { nodes: [] }, access: 'edit', page: 'p' })
const left = async (b, userId) => (await b.all('pending')).filter(e => e.userId === userId).length
const note = () => JSON.parse(store.get('slatebox:ask-gone') ?? '{}')

test('the open page keeps its last words as the session ends: the browser waits for them, then asks, and they go', async () => {
  const b = fresh()
  goneIds.add('ann')
  // the page's write lands after askIfGone started (sessionEnded resolves once it is kept)
  device.setOpenPage({ sessionEnded: async () => { await wait(30); await write('ann') } })
  device.endSession()
  await device.askIfGone('ann')
  assert.deepEqual(asked, ['ann'], 'asked once, after the write')
  assert.equal(await left(b, 'ann'), 0, 'nothing of Ann\'s is left')
  assert.deepEqual(note(), {})
})

test('words written just after the session ended, with no open page to wait for: the next page asks', async () => {
  const b = fresh()
  goneIds.add('ann')
  device.endSession()
  const first = device.askIfGone('ann')
  await wait(5)
  await write('ann')
  await first
  await device.settleGoneAsks() // the next page (registerOffline)
  assert.ok(asked.includes('ann'))
  assert.equal(await left(b, 'ann'), 0)
})

test('archived first (asked: not gone), deleted 30 days later: asked again on a later day, and forgotten', async () => {
  const b = fresh()
  await write('ann')
  await device.askIfGone('ann')
  assert.deepEqual(asked, ['ann'])
  assert.equal(await left(b, 'ann'), 1, 'not gone: kept for them')
  assert.ok('ann' in note(), 'still on the list while something is kept')
  // pages the same day: not asked again
  await device.settleGoneAsks()
  assert.deepEqual(asked, ['ann'], 'at most once a day')
  clock += 30 * DAY
  goneIds.add('ann')
  await device.settleGoneAsks()
  assert.deepEqual(asked, ['ann', 'ann'], 'asked again on the next page after a day')
  assert.equal(await left(b, 'ann'), 0)
  assert.deepEqual(note(), {}, 'off the list once gone')
})

test('an account that is gone is owed no guest\'s slates any more; one that is not gone still is', async () => {
  fresh()
  for (const id of ['ann', 'ben']) { await write(id); owe(localStorage, { from: `guest-of-${id}`, token: `t-${id}`, to: id, now: clock }) }
  goneIds.add('ann')
  await device.settleGoneAsks()
  assert.deepEqual([owedTo(localStorage, 'ann', clock).length, owedTo(localStorage, 'ben', clock).length], [0, 1])
})

test('Sign out forgets the guests nobody can say the account of, a session that only ended does not; somebody else\'s stay', async () => {
  fresh()
  owe(localStorage, { from: 'g1', token: 't1', to: 'ben', now: clock }); owe(localStorage, { from: 'g2', token: 't2', now: clock })
  const written = () => [...store.keys()].filter((key) => key.startsWith('slatebox:guest-owed:')).sort()
  device.endSession()
  assert.deepEqual(written(), ['slatebox:guest-owed:g1', 'slatebox:guest-owed:g2'])
  await device.forgetDevice()
  assert.deepEqual(written(), ['slatebox:guest-owed:g1'])
})

test('everyone something is kept for is asked about, not only the last five', async () => {
  const b = fresh()
  const people = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']
  for (const id of people) { await write(id); await device.askIfGone(id) } // eslint-disable-line no-restricted-syntax, no-await-in-loop
  clock += 2 * DAY
  people.forEach(id => goneIds.add(id))
  asked = []
  await device.settleGoneAsks()
  assert.deepEqual([...asked].sort(), people)
  for (const id of people) assert.equal(await left(b, id), 0, id) // eslint-disable-line no-restricted-syntax, no-await-in-loop
})

test('an id the server would refuse is never asked about, and never stops the questions for the people after it', async () => {
  const b = fresh()
  const call = globalThis.__m.callAsync
  // the server refuses an id that does not fit its pattern (a 400): as the reviewer's probe, a made-up "a:b"
  globalThis.__m.callAsync = async (name, args) => { if (!/^[A-Za-z0-9_-]{1,64}$/.test(args.userId)) { asked.push(args.userId); throw Object.assign(new Error('Match failed'), { error: 400 }) } return call(name, args) }
  try {
    await write('a:b')
    await write('zed')
    store.set('slatebox:ask-gone', JSON.stringify({ 'a:b': 0, zed: 0 }))
    goneIds.add('zed')
    await device.settleGoneAsks()
    assert.equal(asked.includes('a:b'), false, 'not asked')
    assert.deepEqual(asked, ['zed'], 'the next one still is')
    assert.equal(await left(b, 'zed'), 0)
    assert.equal('a:b' in note(), false, 'and off the list')
  } finally {
    globalThis.__m.callAsync = call
  }
})

test('the page-open ask waits until the page has time; a session that ends asks at once', () => {
  const src = readFileSync(new URL('../web/app/imports/api/client/offlineDevice.js', import.meta.url), 'utf8')
  const register = src.slice(src.indexOf('export function registerOffline'))
  assert.match(register, /atIdle\(\(\) => \{ settleGoneAsks\(\) \}\)/)
  assert.doesNotMatch(register.replace(/atIdle\(\(\) => \{ settleGoneAsks\(\) \}\)/, ''), /settleGoneAsks\(\)/, 'never straight away at page open')
  assert.match(src, /const atIdle = \(run\) => \{\n {2}if \(window\.requestIdleCallback\) window\.requestIdleCallback\(run, \{ timeout: 5000 \}\)/)
  const ask = src.slice(src.indexOf('export async function askIfGone'), src.indexOf('export function forgetDeviceNext'))
  assert.match(ask, /\n {2}await settleGoneAsks\(\)\n\}/, 'askIfGone: at once')
})

test('never about the person signed in, nor about anyone with nothing kept here (and they come off the list)', async () => {
  const b = fresh()
  await write('bea')
  signedIn = 'bea'
  await device.settleGoneAsks()
  assert.deepEqual(asked, [], 'not about the one signed in')
  signedIn = null
  store.set('slatebox:ask-gone', JSON.stringify({ cal: 0 }))
  await device.settleGoneAsks()
  assert.equal(asked.includes('cal'), false, 'nothing of Cal kept: no question')
  assert.equal('cal' in note(), false, 'and no note')
  assert.equal(await left(b, 'bea'), 1)
})

test('the open page keeps its last words once: a second sessionEnded waits for the same write', () => {
  const src = readFileSync(new URL('../web/app/imports/api/client/offlineCanvas.js', import.meta.url), 'utf8')
  assert.match(src, /function sessionEnded\(\) \{\n\s+if \(!ending\) ending = keepLastWords\(\)\n\s+return ending\n\s+\}/)
  assert.match(src, /if \(now\) \{ person = now; ending = null \}/)
})

// The Security panel in a page (ui/components/stylebar/SecurityPanel.jsx, api/common/security/panel-words.mjs), rendered with
// the app's own React under jsdom against a slate whose properties are read and changed with the real model: what a person
// types is saved when the panel closes, another item is chosen or the page goes away, also when somebody else changes the
// same item meanwhile (2027-01-01: words typed in the last 0.6 s before a close were dropped, without a word).
// Run: node --test scripts/security-panel.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { handleLeaveSave } from '../web/app/server/leave-save-server.mjs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { applySecurityPatch, securityReport } from '../web/app/imports/api/common/security/model.mjs'
import { none } from './dom-assert.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/demo', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'sessionStorage', 'localStorage'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })

const note = (id, text, links = []) => ({
  options: { id, text, xPos: 0, yPos: 0, width: 160, height: 80 },
  relationships: { associations: links.map((to) => ({ id: `${id}->${to}`, parentId: id, childId: to })) },
})

// The server: one slate, changed as security.set changes it (a stale expectedRevision is refused).
let server
const refusal = (error, reason) => Object.assign(new Error(reason), { error, reason })
const newServer = () => {
  const slate = { revision: 4, nodes: [note('browser', 'Browser', ['api']), note('api', 'API')], security: { changed: 4, notes: {}, lines: {} } }
  const answer = () => ({ shareId: 'demo', revision: slate.revision, ...securityReport(slate) })
  const change = ({ notes = {}, lines = {}, expectedRevision }) => {
    if (expectedRevision !== undefined && slate.security.changed > expectedRevision) throw refusal('security_changed', 'The security properties changed since you read them.')
    try {
      slate.security = { ...applySecurityPatch(slate, { notes, lines }), changed: slate.revision + 1 }
    } catch (error) { throw refusal('invalid_security', error.message) }
    slate.revision += 1
    return answer()
  }
  return { slate, answer, change, sets: [], posts: [], answered: new Map(), hold: null, down: false }
}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1' }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, input, options) => {
    if (server.down) throw refusal('offline', 'No connection.')
    if (name === 'security.get') return server.answer()
    assert.equal(name, 'security.set')
    server.sets.push(structuredClone(input))
    if (server.hold) await server.hold
    const answer = server.change(input)
    server.answered.set(options?.idempotencyKey, answer.revision)
    return answer
  },
}
globalThis.fetch = async (url, { body }) => { server.posts.push({ url, body: JSON.parse(body) }); return { status: 200 } }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { globalMessage } = await import('../web/app/imports/ui/jotai/atoms.js')
const { default: SecurityPanel } = await import('../web/app/imports/ui/components/stylebar/SecurityPanel.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
let store, root, host
const show = async (kind, id) => {
  await act(async () => { root.render(h(Provider, { store }, h(SecurityPanel, { slate: { shareId: server.share }, kind, id }))) })
  await wait(5)
}
const close = async () => { await act(async () => { root.render(h(Provider, { store })) }); await wait(5) }
const box = (label) => [...host.querySelectorAll('label')].find((l) => l.textContent.startsWith(label))?.querySelector('input,select')
const type = (label, value) => act(async () => {
  const input = box(label)
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new win.Event('input', { bubbles: true }))
})
const choose = (label, value) => act(async () => {
  const select = box(label)
  Object.getOwnPropertyDescriptor(win.HTMLSelectElement.prototype, 'value').set.call(select, value)
  select.dispatchEvent(new win.Event('change', { bubbles: true }))
})
const press = (name) => act(async () => { [...host.querySelectorAll('button')].find((b) => b.textContent === name).click() })
const said = () => store.get(globalMessage)?.text ?? ''
const LINE = 'browser->api'
const line = () => server.slate.security.lines[LINE] ?? {}
const api = () => server.slate.security.notes.api ?? {}

let shares = 0
beforeEach(async () => {
  server = newServer()
  shares += 1
  server.share = `demo${shares}`
  sessionStorage.clear()
  store = createStore()
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => { root.unmount() }); host.remove() })

// ─── Typed words are never dropped ─────────────────────────────────────

test('words typed right before the panel closes are saved', async () => {
  await show('line', LINE)
  await type('Notes for a reviewer', 'Only from the office')
  await close()
  assert.equal(line().notes, 'Only from the office')
})

test('two fields typed one right after the other are both saved', async () => {
  await show('line', LINE)
  await type('Ports', '443')
  await type('Notes for a reviewer', 'Public')
  await wait(700)
  assert.deepEqual(line(), { ports: '443', notes: 'Public' })
})

test('another item chosen: the words go to the item they were typed on, and the other item does not show them', async () => {
  await show('line', LINE)
  await type('Notes for a reviewer', 'About the line')
  await show('note', 'api')
  assert.equal(line().notes, 'About the line')
  assert.equal(box('Notes for a reviewer').value, '')
  await wait(650)
  assert.deepEqual(api(), {})
})

test('the page goes away: what was typed and not saved yet goes over the leave door, once', async () => {
  await show('line', LINE)
  await type('Ports', '8443')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  assert.equal(server.posts.length, 1)
  const { url, body } = server.posts[0]
  assert.equal(url, '/sb/leave-save')
  assert.equal(body.method, 'security.set')
  assert.deepEqual(body.input, { shareId: server.share, lines: { [LINE]: { ports: '8443' } }, expectedRevision: 4 })
  assert.ok(body.options.idempotencyKey, 'the door runs it once')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  assert.equal(server.posts.length, 1)
})

test('the page comes back after the leave door saved: writing goes on, and no one is told of somebody else', async () => {
  await show('line', LINE)
  await type('Ports', '84')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  server.change(server.posts[0].body.input)
  await type('Ports', '8443')
  await wait(700)
  assert.equal(line().ports, '8443')
  none(host.querySelector('[role="alert"]'))
})

// The page goes with "Only from" on its way and "Only from the office" in the box. What it sent then reaches the door after
// `meanwhile` and the save that was on its way.
const goesWhileSaving = async (meanwhile) => {
  let go
  await show('line', LINE)
  server.hold = new Promise((resolve) => { go = resolve })
  await type('Notes for a reviewer', 'Only from')
  await wait(620)
  await type('Notes for a reviewer', 'Only from the office')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  const last = server.posts.map((p) => p.body).filter((b) => b.input.lines[LINE].notes === 'Only from the office')
  assert.equal(last.length, 1)
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  assert.equal(server.posts.length, 2, 'each of them once')
  meanwhile()
  const send = globalThis.__paySheetTest.call
  globalThis.__paySheetTest.call = async (...args) => (args[0] === 'security.get' ? new Promise(() => {}) : send(...args)) // (the page is gone: it reads nothing more)
  go()
  await wait(10)
  await door(last[0])
  globalThis.__paySheetTest.call = send
}
const door = (body) => handleLeaveSave({ body, headerToken: 'a-login-token-of-this-person' }, {
  userIdOfToken: async () => 'u1', slateExists: async () => true, alreadyAnswered: async (_u, key) => server.answered.has(key),
  answeredRevision: async (_u, key) => server.answered.get(key) ?? null,
  run: async (_method, _userId, input, options) => { server.answered.set(options.idempotencyKey, server.change(input).revision) },
})

test('the page goes while a save is on its way: the last words are on the slate all the same', async () => {
  await goesWhileSaving(() => {})
  assert.equal(line().notes, 'Only from the office')
})

test('the same, and somebody else has just written in that field: theirs stays, mine waits in the tab', async () => {
  await goesWhileSaving(() => server.change({ lines: { [LINE]: { notes: 'Theirs' } } }))
  assert.equal(line().notes, 'Theirs')
  assert.match(sessionStorage.getItem(`slatebox:waits:u1:${server.share}:security`), /Only from the office/)
})

// "Show on the line" is pressed and the page goes with words in the box while the label is being saved.
const goesWhileLabeling = async (before) => {
  let go
  server.change({ lines: { [LINE]: { protocol: 'http' } } })
  await show('line', LINE)
  before()
  server.hold = new Promise((resolve) => { go = resolve })
  await press('Show on the line')
  await wait(5)
  await type('Notes for a reviewer', 'Mine')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  const last = server.posts.map((p) => p.body).filter((b) => b.input.lines?.[LINE]?.notes === 'Mine')
  assert.equal(last.length, 1)
  const send = globalThis.__paySheetTest.call
  globalThis.__paySheetTest.call = async (...args) => (args[0] === 'security.get' ? new Promise(() => {}) : send(...args)) // (the page is gone: it reads nothing more)
  go()
  await wait(10)
  const answer = await door(last[0])
  globalThis.__paySheetTest.call = send
  return answer.status
}

test('the page goes while the label is being saved, and somebody else wrote there unread: theirs stays, mine waits in the tab', async () => {
  assert.equal(await goesWhileLabeling(() => server.change({ lines: { [LINE]: { notes: 'Theirs' } } })), 409)
  assert.equal(line().notes, 'Theirs')
  assert.match(sessionStorage.getItem(`slatebox:waits:u1:${server.share}:security`), /Mine/)
})

test('the page goes while the label is being saved and nobody else wrote: the last words are on the slate', async () => {
  assert.equal(await goesWhileLabeling(() => {}), 200)
  assert.equal(line().notes, 'Mine')
})

test('the page is hidden, comes back for a few more words and goes: those are on the slate too', async () => {
  await show('line', LINE)
  await type('Notes for a reviewer', 'Only from')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  await type('Notes for a reviewer', 'Only from the office')
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  assert.equal(server.posts.length, 2)
  for (const { body } of server.posts) await door(body)
  assert.equal(line().notes, 'Only from the office')
})

test('a note deleted meanwhile: the person is told with their words, and the words on another item are saved all the same', async () => {
  await show('line', LINE)
  server.hold = new Promise((resolve) => { setTimeout(resolve, 30) })
  await type('Ports', '443')
  await show('note', 'api')
  await type('Notes for a reviewer', 'On a note that goes')
  server.slate.nodes = [note('browser', 'Browser', ['api2']), note('api2', 'API 2')]
  await close()
  await wait(80)
  assert.match(said(), /^Not saved: There is no note api on this slate\. You wrote: “On a note that goes”/)
  none(sessionStorage.getItem(`slatebox:waits:u1:${server.share}:security`), 'asked again it would be refused again')
})

test('Show on the line saves the words that wait first, and overwrites nothing', async () => {
  await show('line', LINE)
  await choose('Protocol', 'http')
  server.change({ lines: { [LINE]: { inTransit: 'tls' } } })
  await type('Ports', '443')
  await press('Show on the line')
  await wait(5)
  assert.deepEqual(line(), { protocol: 'http', inTransit: 'tls', ports: '443' })
  assert.deepEqual(server.sets.at(-1), { shareId: server.share, lines: { [LINE]: {} }, labelLines: true, expectedRevision: server.slate.revision - 1 })
})

test('Show on the line after somebody else changed the slate: one press is enough, and nobody is told of a failure', async () => {
  server.change({ lines: { [LINE]: { protocol: 'http' } } })
  await show('line', LINE)
  server.change({ notes: { api: { notes: 'Theirs, on a note' } } })
  await press('Show on the line')
  await wait(5)
  const labels = server.sets.filter((s) => s.labelLines)
  assert.equal(labels.at(-1).expectedRevision, server.slate.revision - 1, 'the last one was made on what the slate says now')
  assert.equal(labels.length, 2)
  assert.doesNotMatch(said() ?? '', /Not saved/)
})

// ─── Somebody else changes the same item meanwhile ─────────────────────

test('somebody else changed another field of the item: both stay', async () => {
  await show('line', LINE)
  server.change({ lines: { [LINE]: { protocol: 'grpc', notes: 'Theirs' } } })
  await type('Ports', '443')
  await close()
  assert.deepEqual(line(), { protocol: 'grpc', notes: 'Theirs', ports: '443' })
})

test('somebody else wrote in the same field: theirs stays, mine stays in the box, and the person chooses', async () => {
  await show('note', 'api')
  server.change({ notes: { api: { notes: 'Theirs' } } })
  await type('Notes for a reviewer', 'Mine')
  await wait(700)
  assert.equal(api().notes, 'Theirs')
  assert.equal(box('Notes for a reviewer').value, 'Mine')
  assert.match(host.querySelector('[role="alert"]').textContent, /Somebody else wrote here meanwhile: “Theirs”/)
  await press('Keep mine')
  await wait(5)
  assert.equal(api().notes, 'Mine')
  none(host.querySelector('[role="alert"]'))
  // and the other way
  server.change({ notes: { api: { notes: 'Theirs again' } } })
  await type('Notes for a reviewer', 'Mine again')
  await wait(700)
  await press('Use theirs')
  await wait(5)
  assert.equal(api().notes, 'Theirs again')
  assert.equal(box('Notes for a reviewer').value, 'Theirs again')
})

test('the same, and the panel closes: the person is told with their words, which are there when it opens again', async () => {
  await show('note', 'api')
  server.change({ notes: { api: { notes: 'Theirs' } } })
  await type('Notes for a reviewer', 'Mine')
  await close()
  assert.equal(api().notes, 'Theirs')
  assert.match(said(), /Somebody else wrote .*“Mine”/)
  await show('note', 'api')
  assert.equal(box('Notes for a reviewer').value, 'Mine')
  assert.match(host.querySelector('[role="alert"]').textContent, /“Theirs”/)
})

test('a list somebody else added to keeps what they added', async () => {
  await show('note', 'api')
  server.change({ notes: { api: { data: ['payment'] } } })
  await act(async () => { [...host.querySelectorAll('input[type=checkbox]')].find((c) => c.parentNode.textContent === 'Health data').click() })
  await wait(5)
  assert.deepEqual([...api().data].sort(), ['health', 'payment'])
})

// ─── Saves that fail, and saves on their way ───────────────────────────

test('a save that fails keeps the words in the box; closing says them, and the next time it is saved', async () => {
  await show('line', LINE)
  await type('Notes for a reviewer', 'Kept')
  server.down = true
  await wait(700)
  assert.match(said(), /^Not saved: No connection\./)
  assert.equal(box('Notes for a reviewer').value, 'Kept')
  await close()
  assert.match(said(), /Not saved: No connection\. You wrote: “Kept”/)
  server.down = false
  await show('line', LINE)
  await wait(5)
  assert.equal(line().notes, 'Kept')
})

test('words typed while a save is on its way are saved after it, in order', async () => {
  let go
  await show('line', LINE)
  await choose('Protocol', 'http')
  server.hold = null
  server.hold = new Promise((resolve) => { go = resolve })
  await type('Ports', '44')
  await wait(620)
  await type('Ports', '443')
  await close()
  go()
  await wait(10)
  assert.deepEqual(line(), { protocol: 'http', ports: '443' })
  assert.deepEqual(server.sets.map((s) => s.lines[LINE]), [{ protocol: 'http' }, { ports: '44' }, { ports: '443' }])
})

test('boxes ticked while a save is on its way: each one counts, and shows at once', async () => {
  let go
  const tick = (name) => act(async () => { [...host.querySelectorAll('input[type=checkbox]')].find((c) => c.parentNode.textContent === name).click() })
  const ticked = () => [...host.querySelectorAll('input[type=checkbox]')].filter((c) => c.checked).map((c) => c.parentNode.textContent)
  await show('note', 'api')
  server.hold = new Promise((resolve) => { go = resolve })
  await tick('Health data')
  await tick('Payment data')
  await tick('Internal')
  await tick('Health data')
  assert.deepEqual(ticked().sort(), ['Internal', 'Payment data'])
  go()
  await wait(10)
  assert.deepEqual([...api().data].sort(), ['internal', 'payment'])
  assert.deepEqual(ticked().sort(), ['Internal', 'Payment data'])
})

test('a page loaded again in this tab saves what the last one could not, and asks when somebody else wrote there', async () => {
  const name = `slatebox:waits:u1:${server.share}:security`
  await show('line', LINE)
  await type('Ports', '22')
  const kept = sessionStorage.getItem(name)
  assert.ok(kept, 'kept in the tab while it is nowhere else')
  await wait(700)
  none(sessionStorage.getItem(name), 'saved: nothing is kept')
  await close()
  server.change({ lines: { [LINE]: { ports: null } } })
  sessionStorage.setItem(name, kept)
  await show('line', LINE)
  await wait(5)
  assert.equal(line().ports, '22')
  await close()
  server.change({ lines: { [LINE]: { ports: '80' } } })
  sessionStorage.setItem(name, kept)
  await show('line', LINE)
  await wait(5)
  assert.equal(line().ports, '80')
  assert.equal(box('Ports').value, '22')
  assert.match(host.querySelector('[role="alert"]').textContent, /“80”/)
})

// (the next four and the choice were played by a second reader, 2027-01-02)
test('the server cannot be read when the panel opens first: what an earlier page kept stays in the tab, also after closing', async () => {
  const name = `slatebox:waits:u1:${server.share}:security`
  await show('line', LINE)
  await type('Ports', '22')
  const kept = sessionStorage.getItem(name)
  await wait(700)
  await close()
  server.change({ lines: { [LINE]: { ports: null } } })
  sessionStorage.setItem(name, kept)
  server.down = true
  await show('line', LINE)
  assert.match(host.textContent, /No connection\./)
  await close()
  assert.equal(sessionStorage.getItem(name), kept)
  server.down = false
  await show('line', LINE)
  await wait(5)
  assert.equal(line().ports, '22')
  none(sessionStorage.getItem(name))
})

test('a choice changed again while its first save is on its way: the last one stays', async () => {
  let go
  await show('line', LINE)
  server.hold = new Promise((resolve) => { go = resolve })
  await choose('Protocol', 'http')
  await choose('Protocol', 'grpc')
  assert.equal(box('Protocol').value, 'grpc', 'shown at once')
  go()
  await wait(10)
  assert.equal(line().protocol, 'grpc')
  assert.equal(box('Protocol').value, 'grpc')
})

test('somebody else wrote meanwhile and the line is labeled: what I type during that is asked about, not written over theirs', async () => {
  let go
  server.change({ lines: { [LINE]: { protocol: 'http' } } })
  await show('line', LINE)
  server.change({ lines: { [LINE]: { notes: 'Theirs' } } })
  server.hold = new Promise((resolve) => { go = resolve })
  await press('Show on the line')
  await wait(5)
  await type('Notes for a reviewer', 'Mine')
  go()
  await wait(700)
  assert.equal(line().notes, 'Theirs')
  assert.match(host.querySelector('[role="alert"]').textContent, /“Theirs”/)
})

test('a save failed and the page goes: the words go over the leave door', async () => {
  await show('line', LINE)
  server.down = true
  await type('Notes for a reviewer', 'Kept')
  await wait(700)
  await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
  assert.deepEqual(server.posts.map((p) => p.body.input.lines[LINE]), [{ notes: 'Kept' }])
})

test('words the server writes its own way are still mine: nobody is told of somebody else', async () => {
  await show('line', LINE)
  for (const [words, stored] of [['under <500 ms', 'under 500 ms'], ['two  spaces', 'two spaces']]) {
    server.posts = []
    await type('Notes for a reviewer', words)
    await act(async () => { win.dispatchEvent(new win.Event('pagehide')) })
    const { shareId, ...input } = server.posts[0].body.input
    server.change(input)
    await wait(700)
    assert.equal(line().notes, stored)
    none(host.querySelector('[role="alert"]'), words)
  }
})

// ─── The checks about the whole slate ──────────────────────────────────

test('no trust boundary yet: a person reads it on any part or line, in the words the agent reads', async () => {
  const words = () => server.answer().findings.find((f) => f.key === 'no-boundary')?.text
  server.change({ notes: { browser: { element: 'actor' } } })
  await show('note', 'api')
  assert.doesNotMatch(host.textContent, /trust boundary yet/, 'one typed part: nothing to put a boundary around')
  await choose('What it is', 'process')
  await wait(5)
  assert.match(words(), /^No trust boundary yet\./)
  const shown = () => host.querySelector('[role="list"][aria-label="Checks on the whole slate"]')?.textContent ?? ''
  assert.ok(shown().includes(words()), shown())
  await show('line', LINE)
  assert.ok(shown().includes(words()), shown())
  // typed as the boundary: it is gone
  await show('note', 'browser')
  await choose('What it is', 'boundary')
  await wait(5)
  assert.equal(words(), undefined)
  assert.equal(shown(), '')
})

// ─── The label ─────────────────────────────────────────────────────────

test('Show on the line is offered only when there is something to show', async () => {
  const offered = () => [...host.querySelectorAll('button')].some((b) => b.textContent === 'Show on the line')
  server.change({ lines: { [LINE]: { ports: '443', carries: ['data'], notes: 'Nightly' } } })
  await show('line', LINE)
  assert.equal(offered(), false)
  await choose('Protocol', 'http')
  await wait(5)
  assert.equal(offered(), true)
})

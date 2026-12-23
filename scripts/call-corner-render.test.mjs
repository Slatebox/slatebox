// The slate's call in the canvas's corner, drawn (the app's own huddle, React, MUI and @daily-co/daily-react under jsdom),
// around a stand-in for Daily's call object (lib/stand-in-call.mjs): no real call. The owner, 2026-12-23: people are
// circles again, the buttons are round and never move when a camera starts, and there is one listen button at a time.
// Also: who joined muted is told and turns their own microphone on, and nothing here ever turns one on for them.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { standInCall } from './lib/stand-in-call.mjs'

const imports = fileURLToPath(new URL('../web/app/imports/', import.meta.url))
const stub = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({ resolve: (spec, context, next) => {
  if (spec === './TranscriptionText') return stub('export default () => "the transcript"')
  if (spec === './useCallListening') return stub('export default () => ({ state: { phase: "idle" }, carry: null, start() {} })')
  if (spec === './ListenDialog') return stub('export default ({ huddle }) => huddle ? "listen to the huddle" : "listen to a call"')
  if (spec === '../collections') return stub('export const LiveListening = { find: () => ({ fetch: () => globalThis.__listening, count: () => globalThis.__listening.length }) }')
  if (/AuthManager$/.test(spec)) return stub('export default { userHasClaim: async () => false }')
  return spec.startsWith('/imports/') ? next('./' + spec.slice('/imports/'.length), { ...context, parentURL: pathToFileURL(imports + 'x.js').href }) : next(spec, context)
} })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'MutationObserver', 'Event', 'CustomEvent', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.MediaStream = win.MediaStream = class { constructor(tracks) { this.tracks = tracks } getTracks() { return this.tracks } }
globalThis.MediaStreamTrack = win.MediaStreamTrack = class { constructor(kind) { this.kind = kind; this.id = Math.random().toString(36).slice(2); this.readyState = 'live' } getSettings() { return {} } stop() { this.readyState = 'ended' } addEventListener() {} removeEventListener() {} }
Object.assign(win.HTMLMediaElement.prototype, { load() {}, pause() {}, play: () => Promise.resolve() })
let phone = false
win.matchMedia = (media) => ({ matches: /max-width:\s*599/.test(media) ? phone : /min-width/.test(media) ? !phone : false, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
win.sbPage = { note() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// the server: daily.join and daily.useVideo as the app's methods answer them, and the open call the page follows
let calls = []
let watchers = new Set()
let open = null
globalThis.__listening = []
const say = () => { for (const run of watchers) run() }
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1', isAnonymous: false, emails: [], profile: {} }), subscribe: () => ({ ready: () => true }),
  watch: (run) => { watchers.add(run); return () => watchers.delete(run) },
  collections: { huddleCalls: () => open },
  call: async (name, args) => {
    calls.push([name, args])
    if (name === 'live.status') return { available: true, code: 'ok' }
    if (/useVideo/.test(name)) { open = { ...open, mode: 'video', roomName: 'room-2' }; setTimeout(say, 0); return { mode: 'video' } }
    if (/join/.test(name)) { open ||= { _id: 'call-1', shareId: 'a1', state: 'open', mode: 'voice', roomName: 'room-1', starterName: 'Me' }; setTimeout(say, 0); return { url: `https://x.daily.co/${open.roomName}`, token: 't', callId: 'call-1' } }
    return null
  },
}

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider, createStore } = await import('app:jotai')
const { DailyProvider } = await import('app:@daily-co/daily-react')
const { ThemeProvider } = await import('app:@mui/material/styles')
const { default: theme } = await import('../web/app/imports/ui/common/muiThemes.js')
const { default: CollaborationHuddle } = await import('../web/app/imports/ui/components/huddle/CollaborationHuddle.jsx')
const { default: HuddleListen } = await import('../enterprise/client/live/HuddleListen.jsx')
const { default: ListenButton } = await import('../enterprise/client/live/ListenButton.jsx')
const { enterpriseSlots } = await import('../web/app/imports/api/client/enterprise-slots.mjs')
const { collaborationUsers, huddleEnabled, slateHuddleType } = await import('../web/app/imports/ui/jotai/atoms.js')
enterpriseSlots.api.fill('huddle.live', HuddleListen)
const h = React.createElement
const slate = { shareId: 'a1', collab: { updateUserData() {} } }
const wait = (ms = 0) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })

let end = null // the page of the test that runs now goes with it, whether it passed or not
test.afterEach(async () => { await end?.(); end = null })

async function inCall({ others = [], onPhone = false, dock = false, ...options } = {}) {
  phone = onPhone
  calls = []
  open = null
  watchers = new Set()
  globalThis.__listening = []
  const call = standInCall({ muted: true, track: (kind) => new win.MediaStreamTrack(kind), ...options })
  for (const [name, fields] of others) call.add(name, fields)
  const store = createStore()
  store.set(huddleEnabled, true)
  store.set(slateHuddleType, 'audio')
  store.set(collaborationUsers, others.map(([name], i) => ({ key: name, userName: name, color: ['#7a2f55', '#1f4f5a', '#45601f'][i % 3] })))
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  await act(async () => root.render(h(Provider, { store }, h(ThemeProvider, { theme }, h(DailyProvider, { callObject: call, jotaiStore: store },
    h(CollaborationHuddle, { slate, localCollaborator: { color: '#3b2f16' } })), dock && h(ListenButton, { slate, canEdit: true })))))
  end = async () => { end = null; await act(async () => root.unmount()); at.remove(); win.document.body.innerHTML = '' }
  const $ = (selector) => win.document.querySelector(selector)
  const button = (name) => [...win.document.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') || one.textContent) === name)
  return {
    call, store, at, $, button,
    $$: (selector) => [...win.document.querySelectorAll(selector)],
    press: (name) => act(async () => { assert.ok(button(name), `the button ${name}`); button(name).click() }),
    names: () => [...win.document.querySelectorAll('[data-call-person]')].map((one) => one.dataset.callPerson),
    end: () => end(),
  }
}
const css = (element) => win.getComputedStyle(element)
test.after(() => win.close())

test('people are circles with their initials, their color and their name; a microphone that is off is a badge on the circle', async () => {
  const page = await inCall({ others: [['Ana Ruiz', { audio: true }], ['Ben Ott', {}]] })
  await wait(150)
  assert.deepEqual(page.names(), ['you', 'Ana Ruiz', 'Ben Ott'])
  const circles = page.$$('[data-call-circle]')
  for (const circle of circles) {
    const { width, height, borderRadius } = css(circle)
    assert.equal(width, height, 'round')
    assert.equal(borderRadius, '50%')
  }
  assert.deepEqual(circles.map((one) => one.firstChild.textContent), ['Y', 'AR', 'BO'], 'the presence pill\'s initials')
  assert.equal(css(circles[1]).backgroundColor, 'rgb(122, 47, 85)', 'and its colors')
  assert.match(css(circles[1]).boxShadow, /#7a2f55|rgb\(122, 47, 85\)/i, 'and rings')
  assert.deepEqual(page.$$('[data-call-name]').map((one) => one.textContent), ['You', 'Ana', 'Ben'])
  assert.deepEqual(page.$$('[data-call-person]').map((one) => Boolean(one.querySelector('[data-call-muted]'))), [true, false, true])
  // whoever speaks is marked, and a muted one never is
  await act(async () => page.call.speak('Ana Ruiz'))
  await wait(150)
  assert.deepEqual(page.$$('[data-speaking]').map((one) => one.dataset.callPerson), ['Ana Ruiz'])
  await act(async () => page.call.set('Ana Ruiz', { audio: false }))
  await wait(150)
  assert.equal(page.$$('[data-speaking]').length, 0)
  await page.end()
})

test('the empty room between the circles is the canvas\'s; the circles, names and buttons are not', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(150)
  const corner = page.$('section[aria-label="Huddle"]')
  assert.equal(css(corner).pointerEvents, 'none')
  for (const between of ['[data-call-corner]', '[data-call-people]', '[data-call-person]']) assert.notEqual(css(page.$(between)).pointerEvents, 'auto', between)
  for (const taken of ['[data-call-circle]', '[data-call-name]', '[data-call-controls]']) assert.equal(css(page.$(taken)).pointerEvents, 'auto', taken)
  await page.end()
})

test('the four buttons are round, equal and in one bar, on a desktop and on a phone; before the call lets this person in they wait', async () => {
  for (const onPhone of [false, true]) {
    const page = await inCall({ onPhone })
    await wait(50)
    const buttons = page.$$('[data-call-controls] [data-call-button]')
    assert.deepEqual(buttons.map((one) => one.getAttribute('aria-label')), ['Unmute microphone', 'Turn camera on', 'More for this call', 'Leave the call'])
    for (const one of buttons) {
      const { width, height, flex, borderRadius } = css(one)
      assert.equal(width, onPhone ? '44px' : '40px')
      assert.equal(height, width)
      assert.equal(borderRadius, '50%')
      assert.match(flex, /^(none|0 0 auto)$/, 'never stretched')
    }
    assert.equal(css(page.$('[data-call-controls]')).alignItems, 'center')
    await page.end()
  }
})

test('turning the camera on: asked first, then the same buttons in the same order, and nobody loses their circle while the call changes rooms', async () => {
  const page = await inCall({ others: [['Ana Ruiz', { audio: true }], ['Ben Ott', {}]], backAfter: 80 })
  await wait(150)
  const before = page.$$('[data-call-controls] [data-call-button]')
  const size = css(page.$('[data-call-circle]')).width
  await page.press('Turn camera on')
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [], 'a camera makes it a video call for everybody: asked first')
  await page.press('Turn on camera')
  const seen = []
  for (let i = 0; i < 12; i += 1) { await wait(25); seen.push(page.names().join()) }
  assert.deepEqual([...new Set(seen)], ['you,Ana Ruiz,Ben Ott'], 'the row never empties or changes its order')
  await wait(900)
  assert.deepEqual(page.names(), ['you', 'Ana Ruiz', 'Ben Ott'])
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [['setLocalVideo', true]])
  const after = page.$$('[data-call-controls] [data-call-button]')
  assert.equal(after.length, before.length)
  for (const [i, one] of after.entries()) assert.equal(one, before[i], 'the very same button')
  assert.equal(after[1].getAttribute('aria-label'), 'Turn camera off')
  assert.ok(page.$('[data-call-person="you"] video'), 'their picture is in the circle')
  assert.ok(parseFloat(css(page.$('[data-call-circle]')).width) >= 112, 'and the circles are large now')
  assert.ok(parseFloat(size) < 112)
  // Leave the call: the camera's light goes out with it, and the next call does not find it on
  const camera = page.call.participants().local.tracks.video.persistentTrack
  assert.equal(camera.readyState, 'live')
  await page.press('Leave the call')
  await wait(20)
  assert.equal(camera.readyState, 'ended')
  assert.equal(page.call.localVideo(), false)
  await page.end()
})

test('leaving while the call is on its way to the video room: not joined again, and no camera goes on', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  const leave = page.call.leave
  const going = []
  page.call.leave = () => new Promise((done) => { going.push(async () => { await leave(); done() }) })
  await page.press('Turn camera on')
  await page.press('Turn on camera')
  await wait(20)
  assert.equal(going.length, 1, 'on its way out of the voice room')
  await page.press('Leave the call')
  await act(async () => { for (const out of going) await out() })
  await wait(60)
  assert.equal(page.call.askedFor('join').length, 1)
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [])
  page.call.leave = leave
  await page.end()
})

test('a call that changes rooms leaves every microphone as its person had it, on or off', async () => {
  for (const mine of [true, false]) {
    // the room's own rule is the opposite of what the person has: it is for joining, not for this
    const page = await inCall({ others: [['Ana Ruiz', {}]], muted: mine })
    await wait(50)
    await act(async () => page.call.setLocalAudio(mine))
    await act(async () => { open = { ...open, mode: 'video', roomName: 'room-2' }; say() })
    await wait(900)
    assert.equal(page.call.askedFor('join').length, 2)
    assert.equal(page.call.askedFor('join')[1][1].startAudioOff, !mine)
    assert.equal(page.call.localAudio(), mine)
    assert.equal(Boolean(page.button(mine ? 'Mute microphone' : 'Unmute microphone')), true)
    await page.end()
  }
})

test('who joined muted reads that others can\'t hear them, and one press turns the microphone on; nothing turns it on for them', async () => {
  const page = await inCall({ others: [['Ana Ruiz', { audio: true }]] })
  await wait(1000)
  assert.equal(page.$('[data-call-hint]')?.dataset.callHint, 'unheard')
  assert.match(page.$('[data-call-hint]').textContent, /^Others can’t hear you yet\./)
  assert.equal(page.$('[data-call-hint]').getAttribute('role'), 'status')
  assert.deepEqual([...page.call.askedFor('setLocalAudio'), ...page.call.askedFor('setLocalVideo')], [], 'only the person turns them on')
  await page.press('Turn on microphone')
  await wait(150)
  assert.deepEqual(page.call.askedFor('setLocalAudio'), [['setLocalAudio', true]])
  assert.ok(!page.$('[data-call-hint]'))
  await page.press('Mute microphone')
  await wait(150)
  assert.ok(!page.$('[data-call-hint]'), 'muted on purpose: they know')
  await page.end()
})

test('who joined with the microphone on reads nothing, and the line can be closed', async () => {
  const on = await inCall({ muted: false })
  await wait(1000)
  assert.ok(!on.$('[data-call-hint]'))
  await on.end()
  const page = await inCall({})
  await wait(1000)
  await page.press('Close this line')
  assert.ok(!page.$('[data-call-hint]'))
  await page.end()
})

test('someone who may only read listens: no microphone or camera that would not work, and one line that says so', async () => {
  const page = await inCall({ permissions: { hasPresence: true, canSend: false, canAdmin: false } })
  await wait(1000)
  assert.deepEqual(page.$$('[data-call-controls] [data-call-button]').map((one) => one.getAttribute('aria-label')), ['More for this call', 'Leave the call'])
  assert.equal(page.$('[data-call-hint]').dataset.callHint, 'listener')
  assert.ok(!page.$('[data-call-unmute]'))
  await page.end()
})

test('20 people: eight circles and "+12", which opens the list of everyone; the one who speaks is always in sight', async () => {
  const page = await inCall({ others: Array.from({ length: 19 }, (_, i) => [`Person ${i + 1}`, { audio: true }]) })
  await wait(150)
  assert.equal(page.names().length, 8)
  assert.equal(page.$('[data-call-more]').textContent, '+12')
  await act(async () => page.call.speak('Person 17'))
  await wait(150)
  assert.equal(page.names().at(-1), 'Person 17')
  assert.deepEqual(page.$$('[data-speaking]').map((one) => one.dataset.callPerson).filter(Boolean), ['Person 17'])
  await act(async () => page.$('[data-call-more]').click())
  assert.equal(page.$$('[data-call-list] li').length, 20)
  await page.end()
})

test('leaving is Huddle off: the call object leaves and the corner goes', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  await page.press('Leave the call')
  await wait(20)
  assert.equal(page.store.get(huddleEnabled), false)
  assert.equal(page.call.askedFor('leave').length, 1)
  assert.ok(!page.$('section[aria-label="Huddle"]'))
  await page.end()
})

test('one listen button at a time: Listen to a call in the dock steps aside while Listen to this huddle shows, and comes back', async () => {
  const page = await inCall({ dock: true })
  await wait(50)
  const shown = () => page.$$('[data-live-listen], [data-live-huddle]').map((one) => one.textContent)
  assert.deepEqual(shown(), ['Listen to this huddle'])
  assert.ok(page.$('[data-call-controls] [data-live-huddle]'), 'in line with the call\'s buttons')
  assert.equal(css(page.$('[data-live-huddle]')).height, '40px', 'an ordinary button, not a tall oval')
  await page.press('Listen to this huddle')
  assert.match(page.at.textContent, /listen to the huddle/, 'its dialog still opens, on the huddle')
  await page.press('Leave the call')
  await wait(20)
  assert.deepEqual(shown(), ['Listen to a call'])
  await page.end()
})

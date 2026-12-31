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
import { same } from './dom-assert.mjs'

const imports = fileURLToPath(new URL('../web/app/imports/', import.meta.url))
const stub = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({ resolve: (spec, context, next) => {
  if (spec === './TranscriptionText') return stub('export default () => "the transcript"')
  if (spec === './useCallListening') return stub('export default () => ({ state: { phase: "idle" }, carry: null, start() {} })')
  if (spec === './ListenDialog') return stub('export default ({ huddle }) => huddle ? "listen to the huddle" : "listen to a call"')
  if (spec === '../collections') return stub('export const LiveListening = { find: () => ({ fetch: () => globalThis.__listening, count: () => globalThis.__listening.length }) }')
  // the start card's one link, without the app's router around it
  if (spec === '../router' && context.parentURL?.endsWith('/SlateWelcome.jsx')) return stub('export const Link = "a"')
  if (spec === '../router' && context.parentURL?.endsWith('/TogetherCardDock.jsx')) return stub('export const useLocation = () => ({ pathname: "/canvas/a1", search: "" })')
  if (spec.endsWith('.css')) return stub('')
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
let refuse = null // what the server answers a camera with, instead of the video room
globalThis.__listening = []
const say = () => { for (const run of watchers) run() }
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1', isAnonymous: false, emails: [], profile: {} }), subscribe: () => ({ ready: () => true }),
  watch: (run) => { watchers.add(run); return () => watchers.delete(run) },
  collections: { huddleCalls: () => open },
  call: async (name, args) => {
    calls.push([name, args])
    if (name === 'live.status') return { available: true, code: 'ok' }
    if (/useVideo/.test(name) && refuse) throw refuse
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
const { default: HuddleUp } = await import('../web/app/imports/ui/components/HuddleUp.jsx')
const { default: SlateWelcome } = await import('../web/app/imports/ui/components/SlateWelcome.jsx')
const { default: TogetherCardDock } = await import('../web/app/imports/ui/components/TogetherCardDock.jsx')
const { default: CanvasBottomBar } = await import('../web/app/imports/ui/components/CanvasBottomBar.jsx')
const { enterpriseSlots } = await import('../web/app/imports/api/client/enterprise-slots.mjs')
const { collaborationUsers, currentSlate, huddleEnabled, slateHuddleType } = await import('../web/app/imports/ui/jotai/atoms.js')
enterpriseSlots.api.fill('huddle.live', HuddleListen)
const h = React.createElement
const slate = { shareId: 'a1', collab: { updateUserData() {} } }
const wait = (ms = 0) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })

let end = null // the page of the test that runs now goes with it, whether it passed or not
test.afterEach(async () => { await end?.(); end = null })

async function inCall({ others = [], onPhone = false, dock = false, on = slate, ...options } = {}) {
  phone = onPhone
  calls = []
  open = null
  refuse = null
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
    h(CollaborationHuddle, { slate: on, localCollaborator: { color: '#3b2f16' } })), dock && h(ListenButton, { slate, canEdit: true })))))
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

test('the row of circles keeps its top for the corner dock while the call is up, and gives it back with the call', async () => {
  const { getBoundingClientRect } = win.Element.prototype, kept = () => win.document.documentElement.style.getPropertyValue('--sb-huddle-top')
  win.Element.prototype.getBoundingClientRect = function rect() {
    return this.matches('section[aria-label="Huddle"]') ? { left: 0, top: win.innerHeight - 190, right: 900, bottom: win.innerHeight - 70, width: 900, height: 120 } : getBoundingClientRect.call(this)
  }
  try {
    const page = await inCall({ others: [['Ana Ruiz', {}]] })
    await wait(150)
    assert.equal(kept(), '190px')
    await page.end()
    assert.equal(kept(), '')
  } finally { win.Element.prototype.getBoundingClientRect = getBoundingClientRect }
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
  for (const [i, one] of after.entries()) same(one, before[i], 'the very same button')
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
  const shown = () => page.$$('[data-live-listen], [data-live-huddle]').map((one) => one.getAttribute('aria-label') || one.textContent)
  assert.deepEqual(shown(), ['Listen to this huddle'])
  assert.ok(page.$('[data-call-controls] [data-live-huddle]'), 'in line with the call\'s buttons')
  const listen = page.$('[data-live-huddle]')
  assert.equal(listen.textContent, '', 'its icon, no words beside it: the owner asked for even round buttons, not long ovals')
  assert.deepEqual([css(listen).width, css(listen).height, css(listen).borderRadius], ['40px', '40px', '50%'], 'round, in the size of the others')
  await act(async () => { listen.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true })) })
  await wait(150)
  assert.equal(page.$('[role="tooltip"]')?.textContent, 'Listen to this huddle', 'its words are its tooltip')
  await page.press('Listen to this huddle')
  assert.match(page.at.textContent, /listen to the huddle/, 'its dialog still opens, on the huddle')
  // once the agent listens the button gives way to the corner's own bar or badge, which say so in words
  globalThis.__listening = [{ _id: 'l1', name: 'Ana Ruiz', userId: 'u2', startedAt: new Date() }]
  await act(async () => say())
  assert.ok(!page.$('[data-live-huddle]'), 'no button that could be read as off')
  assert.match(page.at.textContent, /listening/i)
  globalThis.__listening = []
  await act(async () => say())
  await page.press('Leave the call')
  await wait(20)
  assert.deepEqual(shown(), ['Listen to a call'])
  await page.end()
})

// ---- the independent check of 2026-12-23: a yes to the camera is for one answer, and nobody's goes on by itself
const toVideo = () => act(async () => { open = { ...open, mode: 'video', roomName: 'room-2' }; say() })
const alerts = (page) => page.$$('[role="alert"]').map((one) => one.textContent)
const lineOf = (page) => page.$('[data-call-hint]')?.dataset.callHint

test('a camera that was refused stays off when somebody else turns the call to video later', async () => {
  for (const error of [{ error: 'huddle-video', reason: 'Video is not available for this call. It carries on as voice.' }, { error: 500, reason: 'Internal server error' }]) {
    const page = await inCall({ others: [['Ana Ruiz', {}]] })
    await wait(50)
    refuse = Object.assign(new Error('refused'), error)
    await page.press('Turn camera on')
    await page.press('Turn on camera')
    await wait(50)
    assert.match(alerts(page).join(), /^Video is not available for this call\./, 'said in plain words')
    assert.doesNotMatch(alerts(page).join(), /Internal server error/)
    await toVideo()
    await wait(900)
    assert.equal(page.call.askedFor('join').length, 2, 'in the video room with everybody')
    assert.deepEqual(page.call.askedFor('setLocalVideo'), [])
    assert.equal(page.button('Turn camera on') !== undefined, true)
    await page.end()
  }
})

test('a yes to the camera does not outlive its call: left before the answer, back later, still off', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  // the server answers yes, but the call has not moved yet
  const { call: server } = globalThis.__paySheetTest
  globalThis.__paySheetTest.call = async (name, args) => (/useVideo/.test(name) ? { mode: 'video' } : server(name, args))
  await page.press('Turn camera on')
  await page.press('Turn on camera')
  globalThis.__paySheetTest.call = server
  await page.press('Leave the call')
  await wait(50)
  await act(async () => page.store.set(huddleEnabled, true))
  await wait(50)
  await toVideo()
  await wait(900)
  assert.equal(page.call.askedFor('join').length, 3)
  assert.deepEqual(page.call.askedFor('setLocalVideo').filter(([, on]) => on), [])
  await page.end()
})

test('two people asked at once: the second yes turns their camera on in the video call the first one made', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  await page.press('Turn camera on')
  assert.match(page.$('[role="dialog"]').textContent, /makes this a video call for everyone/)
  await toVideo()
  await wait(900)
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [], 'not before they say so')
  assert.match(page.$('[role="dialog"]').textContent, /This is a video call now\. Everyone in it will see you\./)
  await page.press('Turn on camera')
  await wait(100)
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [['setLocalVideo', true]])
  assert.ok(page.button('Turn camera off'))
  assert.equal(calls.filter(([name]) => /useVideo/.test(name)).length, 0, 'the server has nothing left to do')
  await page.end()
})

test('a yes while the call is on its way to the video room goes on once this person is in it', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  const leave = page.call.leave
  let go = null
  page.call.leave = () => new Promise((done) => { go = async () => { await leave(); done() } })
  await page.press('Turn camera on')
  await toVideo()
  await wait(20)
  await page.press('Turn on camera')
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [])
  await act(async () => { await go() })
  await wait(700)
  page.call.leave = leave
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [['setLocalVideo', true]])
  await page.end()
})

// ---- a camera press while the call is between two rooms (found on 2026-12-23: 60 to 250 ms after somebody else's yes it was lost)
async function onItsWay(options) {
  const page = await inCall({ others: [['Ana Ruiz', {}]], ...options })
  await wait(50)
  const { leave } = page.call
  let go = null
  page.call.leave = () => new Promise((done) => { go = async () => { page.call.leave = leave; await leave(); done() } })
  await toVideo()
  await wait(20)
  return { page, land: async () => { await act(async () => { await go() }); await wait(800) } }
}

test('a camera press while somebody else\'s yes is turning the call to video takes effect in the video room, and the button shows it is coming', async () => {
  const { page, land } = await onItsWay()
  await page.press('Turn camera on')
  assert.ok(!page.$('[role="dialog"]'), 'it is a video call already: nothing to ask')
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [])
  assert.equal(page.button('Keep camera off')?.dataset.callButton, 'on')
  await land()
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [['setLocalVideo', true]])
  assert.ok(page.button('Turn camera off'))
})

test('a camera press taken back on the way counts as taken back, and without a press no camera goes on', async () => {
  const back = await onItsWay()
  await back.page.press('Turn camera on')
  await back.page.press('Keep camera off')
  await back.land()
  assert.deepEqual(back.page.call.askedFor('setLocalVideo'), [])
  assert.ok(back.page.button('Turn camera on'))
  await back.page.end()
  const none = await onItsWay()
  await none.land()
  assert.deepEqual(none.page.call.askedFor('setLocalVideo'), [])
})

test('a camera press just after this person is in the video room, while the corner still settles, works both ways', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  await toVideo()
  for (let i = 0; i < 40 && page.call.askedFor('join').length < 2; i += 1) await wait(5)
  await wait(20)
  await page.press('Turn camera on')
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [['setLocalVideo', true]])
  await wait(800)
  assert.equal(page.call.localVideo(), true)
  assert.ok(page.button('Turn camera off'))
})

test('a camera press when the old room closed and no new one came says that the camera is still off', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  await act(async () => page.call.close())
  await page.press('Turn camera on')
  assert.deepEqual(alerts(page), [])
  await wait(6200)
  assert.deepEqual(page.call.askedFor('setLocalVideo'), [])
  assert.deepEqual(alerts(page), ['Your camera is still off. Press it once more to turn it on.'])
})

test('back in the same call after leaving it: muted again, and told so again', async () => {
  const page = await inCall({ others: [['Ana Ruiz', { audio: true }]] })
  await wait(1000)
  await page.press('Turn on microphone')
  await wait(150)
  await page.press('Leave the call')
  await wait(50)
  await act(async () => page.store.set(huddleEnabled, true))
  await wait(1100)
  assert.equal(page.call.localAudio(), false)
  assert.equal(lineOf(page), 'unheard')
  await page.end()
})

test('the old room closes before the page hears of the new one: the microphone stays on and nobody loses their circle', async () => {
  const page = await inCall({ others: [['Ana Ruiz', { audio: true }], ['Ben Ott', {}]], backAfter: 60 })
  await wait(1000)
  await page.press('Turn on microphone')
  await wait(50)
  const seen = new Set()
  const look = () => seen.add(page.$$('[data-call-person]').map((one) => `${one.dataset.callPerson}${one.querySelector('[data-call-muted]') ? ' muted' : ''}`).join())
  await act(async () => page.call.close())
  for (let i = 0; i < 4; i += 1) { await wait(25); look() }
  await toVideo()
  for (let i = 0; i < 40; i += 1) { await wait(25); look() }
  assert.deepEqual([...seen], ['you,Ana Ruiz,Ben Ott muted'])
  assert.equal(page.call.askedFor('join')[1][1].startAudioOff, false)
  assert.equal(page.call.localAudio(), true)
  assert.ok(!page.$('[data-call-hint]'))
  await page.end()
})

test('with the keyboard, the focus goes from the line that leaves to the microphone\'s button', async () => {
  for (const name of ['Turn on microphone', 'Close this line']) {
    const page = await inCall({})
    await wait(1000)
    page.button(name).focus()
    await page.press(name) // a click without a pointer (detail 0), as Enter makes it
    await wait(50)
    assert.ok(!page.$('[data-call-hint]'))
    assert.match(win.document.activeElement.getAttribute('aria-label') || win.document.activeElement.tagName, /mute microphone/i)
    await page.end()
  }
})

test('a camera the browser blocks says so, once this person asked for it, and again at the next press', async () => {
  const page = await inCall({ noCamera: true, blocked: true })
  await wait(1000)
  assert.equal(lineOf(page), 'blocked', 'the microphone\'s line')
  await page.press('Turn camera on')
  await page.press('Turn on camera')
  await wait(900)
  assert.equal(lineOf(page), 'camera')
  assert.match(page.$('[data-call-hint]').textContent, /blocking the camera and the microphone/)
  await page.press('Close this line')
  assert.notEqual(lineOf(page), 'camera')
  await page.press('Turn camera on')
  await wait(50)
  assert.equal(lineOf(page), 'camera')
  await page.end()
})

test('the Huddle switch shows people, never a microphone or a camera that could be read as this person\'s own', async () => {
  for (const on of [false, true]) for (const type of ['audio', 'video']) {
    const store = createStore()
    store.set(huddleEnabled, on)
    store.set(slateHuddleType, type)
    const at = win.document.body.appendChild(win.document.createElement('div'))
    const root = createRoot(at)
    await act(async () => root.render(h(Provider, { store }, h(ThemeProvider, { theme }, h(HuddleUp, { variant: 'bar' })))))
    assert.deepEqual([...at.querySelectorAll('label svg')].map((one) => one.dataset.testid), ['GroupsIcon'])
    await act(async () => root.unmount())
    at.remove()
  }
})

test('a new slate\'s start card makes room for the call: its buttons are never under it', async () => {
  const at = win.document.body.appendChild(win.document.createElement('div'))
  at.innerHTML = '<div id="paper"></div><div data-call-controls=""></div><div id="card"></div>'
  const bar = at.querySelector('[data-call-controls]')
  const rects = new Map()
  const { getBoundingClientRect, getClientRects } = win.Element.prototype
  const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top })
  win.Element.prototype.getBoundingClientRect = function rect() { return this.matches('[data-slate-welcome]') ? box(0, 64, 390, 788) : rects.get(this) ?? box(0, 0, 0, 0) }
  win.Element.prototype.getClientRects = function list() { return rects.has(this) ? [rects.get(this)] : [] }
  const root = createRoot(at.querySelector('#card'))
  try {
    await act(async () => root.render(h(ThemeProvider, { theme }, h(SlateWelcome, { slate: { v2: { getAllNodes: () => [] } }, canvasId: 'paper', active: true, phone: true }))))
    await wait(600)
    const card = () => at.querySelector('[data-slate-welcome]')
    const padding = () => { const { paddingTop, paddingBottom } = css(card()); return [paddingTop, paddingBottom] }
    assert.equal(padding()[1], '72px', 'no call: where it always is')
    const call = async (rect) => { rects.set(bar, rect); await act(async () => { win.dispatchEvent(new win.Event('sb-corner-dock-move')) }) }
    await call(box(16, 432, 322, 678))
    assert.deepEqual(padding(), ['12px', '368px'], 'over the call')
    assert.ok(at.querySelector('[data-slate-welcome] button'))
    await call(box(16, 70, 322, 780))
    assert.ok(!at.querySelector('[data-slate-welcome] button'), 'no room for it at all')
    rects.delete(bar)
    await act(async () => { win.dispatchEvent(new win.Event('sb-corner-dock-move')) })
    assert.equal(padding()[1], '72px', 'the call is over: back in the middle')
  } finally {
    Object.assign(win.Element.prototype, { getBoundingClientRect, getClientRects })
    await act(async () => root.unmount())
    at.remove()
  }
})

// ---- a small canvas (the check of 2026-12-24): one slim form, and nothing of it comes or goes
/** The page around the call: a canvas this high, and a phone's Undo and zoom columns. → set(height), gone() */
function pageOf(height, width = 1024) {
  const box = (left, top, w, tall) => ({ left, top, width: w, height: tall, right: left + w, bottom: top + tall, x: left, y: top })
  const at = win.document.createElement('div')
  at.innerHTML = '<div id="slateCanvas"></div><div class="slatebox-zoom-slider"></div>'
  win.document.body.append(at)
  const { getBoundingClientRect, getClientRects } = win.Element.prototype
  const { innerWidth } = win
  let high = height
  win.innerWidth = width
  win.document.documentElement.style.setProperty('--sb-undo-redo-end', '54px')
  win.Element.prototype.getBoundingClientRect = function rect() { return this.id === 'slateCanvas' ? box(0, 64, width, high) : this.matches('.slatebox-zoom-slider') ? box(width - 54, high - 100, 42, 156) : box(0, 0, 0, 0) }
  win.Element.prototype.getClientRects = function list() { const one = this.getBoundingClientRect(); return one.width ? [one] : [] }
  return {
    set: (next) => act(async () => { high = next; win.dispatchEvent(new win.Event('resize')); await new Promise((done) => { setTimeout(done, 20) }) }),
    gone() { win.innerWidth = innerWidth; win.document.documentElement.style.removeProperty('--sb-undo-redo-end'); Object.assign(win.Element.prototype, { getBoundingClientRect, getClientRects }); at.remove() },
  }
}

test('on a small canvas the call is slim: its buttons and small faces, and no line over the canvas; the microphone\'s button says it instead', async () => {
  for (const [width, height] of [[390, 243], [844, 128]]) {
    const paper = pageOf(height, width)
    try {
      const page = await inCall({ others: [['Ana Ruiz', { audio: true }]], onPhone: width < 600 })
      await wait(1000)
      assert.ok(page.$('[data-call-slim]'))
      assert.ok(!page.$('[data-call-hint]') && !page.$('[data-call-waits]'), 'no line')
      assert.deepEqual(page.names(), ['you', 'Ana Ruiz'])
      assert.deepEqual([css(page.$('[data-call-circle]')).width, page.$$('[data-call-name]').length], ['28px', 0])
      const buttons = page.$$('[data-call-controls] button')
      assert.deepEqual(buttons.map((one) => one.getAttribute('aria-label')), ['Unmute microphone', 'Turn camera on', 'More for this call', 'Leave the call', 'Listen to this huddle'])
      assert.deepEqual([...new Set(buttons.map((one) => css(one).width))], ['40px'])
      // said to a screen reader, shown as a mark, and in words over the button
      assert.match(page.$('[data-call-slim] [role="status"]').textContent, /^Others can’t hear you yet\./)
      const mic = page.button('Unmute microphone')
      assert.ok(mic.querySelector('[data-call-mark]'))
      await act(async () => { mic.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true })) })
      await wait(150)
      assert.equal(page.$('[role="tooltip"]')?.textContent, 'Others can’t hear you yet. Turn on your microphone.')
      // not while a note is being written: a pointer can rest where the buttons have just come
      await act(async () => { mic.dispatchEvent(new win.MouseEvent('mouseout', { bubbles: true })) })
      await wait(400)
      const writing = win.document.body.appendChild(win.document.createElement('div'))
      writing.className = 'sb-inline-editor'
      await act(async () => { mic.dispatchEvent(new win.MouseEvent('mouseover', { bubbles: true })) })
      await wait(400)
      assert.ok(!page.$('[role="tooltip"]'), 'no words over the note')
      writing.remove()
      assert.deepEqual([...page.call.askedFor('setLocalAudio'), ...page.call.askedFor('setLocalVideo')], [], 'only the person turns them on')
      await page.press('Unmute microphone')
      await wait(150)
      assert.equal(page.call.localAudio(), true)
      assert.ok(!page.$('[data-call-mark]') && !page.$('[data-call-slim] [role="status"]').textContent)
      await page.end()
    } finally { paper.gone() }
  }
})

test('slim stays slim until there is clearly more canvas, and then the whole call is back as it always was', async () => {
  const paper = pageOf(440)
  try {
    const page = await inCall({ others: [['Ana Ruiz', {}]] })
    await wait(1000)
    const slim = () => Boolean(page.$('[data-call-slim]'))
    assert.equal(slim(), true)
    await paper.set(510)
    assert.equal(slim(), true, 'a few px more')
    await paper.set(640)
    assert.equal(slim(), false)
    assert.equal(lineOf(page), 'unheard')
    assert.equal(css(page.$('[data-call-circle]')).width, '76px')
    await paper.set(490)
    assert.equal(slim(), false, 'a few px less')
    await paper.set(440)
    assert.equal(slim(), true)
    await page.end()
  } finally { paper.gone() }
})

test('slim, for one who listens and for one whose browser blocks the camera: said on the call\'s own bar and at the top, not over the canvas', async () => {
  let paper = pageOf(243, 390)
  try {
    const listener = await inCall({ onPhone: true, permissions: { hasPresence: true, canSend: false, canAdmin: false } })
    await wait(1000)
    assert.match(listener.$('[data-call-listener]').getAttribute('aria-label'), /^You are listening\./)
    assert.ok(!listener.button('Unmute microphone') && !listener.$('[data-call-hint]'))
    await listener.end()
    paper.gone()
    paper = pageOf(243, 390)
    const page = await inCall({ onPhone: true, noCamera: true, blocked: true })
    await wait(1000)
    await page.press('Turn camera on')
    await page.press('Turn on camera')
    await wait(900)
    for (const name of ['Turn camera on', 'Unmute microphone']) assert.ok(page.button(name).querySelector('[data-call-mark]'), name)
    assert.match(alerts(page).join(), /blocking the camera and the microphone/)
    assert.ok(!page.$('[data-call-hint]'))
    await page.end()
  } finally { paper.gone() }
})

test('a call that ended just as this person came back to it: the page says so and leaves, nobody stands in it alone', async () => {
  // the page hears of the open call, and then that it is over
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(50)
  open = null
  await act(async () => say())
  await wait(50)
  assert.equal(page.store.get(huddleEnabled), false)
  assert.match(alerts(page).join(), /^This call has ended\./)
  await page.end()
  // the server ended it before this page ever heard of it as open, with another call on the slate or none
  const { call: server } = globalThis.__paySheetTest
  try {
    for (const now of [null, { _id: 'call-2', shareId: 'a1', state: 'open', mode: 'voice', roomName: 'room-9', starterName: 'Ana Ruiz' }]) {
      globalThis.__paySheetTest.call = async (name, args) => { const said = await server(name, args); if (/join/.test(name)) open = now; return said }
      const late = await inCall({ others: [] })
      await wait(1000)
      assert.equal(late.store.get(huddleEnabled), true, 'a call just joined may take a moment to be heard of')
      await wait(8000)
      assert.equal(late.store.get(huddleEnabled), false)
      assert.match(alerts(late).join(), /^This call has ended\./)
      assert.equal(late.call.askedFor('leave').length, 1)
      await late.end()
      globalThis.__paySheetTest.call = server
    }
  } finally { globalThis.__paySheetTest.call = server }
})

// ---- a note written on a phone during the call: its words are never under it (the owner's first note, 2026-12-23)
test('a note being written stays clear of the call: the view moves when its words are covered and only then, also when the call grows; where there is no room the line waits', async () => {
  const rect = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top })
  const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const element = win.document.createElement('div')
  element.innerHTML = '<svg><g data-node-id="n1"><foreignObject><div class="sb-inline-editor" contenteditable="true">From the phone</div></foreignObject></g></svg>'
  const editor = element.querySelector('.sb-inline-editor')
  const pans = []
  const at = { x: 0, y: 0 }
  // the note as it opened on 2026-12-23: in the middle of the canvas, under the line about the microphone
  const note = () => rect(115 + at.x, 342 + at.y, 160, 150)
  const words = () => rect(130 + at.x, 405 + at.y, 130, 24)
  const board = {
    element, getNode: (id) => (id === 'n1' ? { options: { x: 115, y: 342, width: 160, height: 150, text: 'From the phone' } } : null), getSelectedNodes: () => [],
    worldToClient: ({ x, y }) => ({ x: x + at.x, y: y + at.y }), clientToWorld: ({ x, y }) => ({ x: x - at.x, y: y - at.y }),
    panBy: ({ x, y }) => { pans.push([x, y]); at.x -= x; at.y -= y },
  }
  const mine = { ...slate, v2: board }
  let canvas = rect(0, 64, 390, 706)
  const call = { '[data-call-controls]': rect(16, 606, 246, 54), '[data-call-hint]': rect(16, 397, 298, 54), '[data-call-people]': rect(16, 463, 230, 131) }
  const { getBoundingClientRect, getClientRects } = win.Element.prototype
  const range = [win.Range.prototype.getBoundingClientRect, win.Range.prototype.getClientRects]
  win.Element.prototype.getBoundingClientRect = function box() {
    if (this === element) return canvas
    if (this === editor) return note()
    return Object.entries(call).find(([selector]) => this.matches(selector))?.[1] ?? rect(0, 0, 0, 0)
  }
  win.Element.prototype.getClientRects = function boxes() { const one = this.getBoundingClientRect(); return one.width ? [one] : [] }
  win.Range.prototype.getBoundingClientRect = words
  win.Range.prototype.getClientRects = () => []
  Object.defineProperty(editor, 'offsetHeight', { value: 150 })
  win.document.body.append(element)
  const clear = () => Object.entries(call).every(([, one]) => !over(words(), one))
  try {
    const page = await inCall({ others: [['Ana Ruiz', {}]], onPhone: true, on: mine })
    await wait(1000)
    assert.deepEqual(pans, [], 'nobody writes: the view stays')
    const spot = mine.duringCall.spot({ width: 160, height: 150 })
    assert.ok(spot.y + 75 <= 397 - 8 && spot.y - 75 >= 64, 'a new note opens over the line, not under it')
    mine.duringCall.bar(null)
    assert.ok(!clear())
    await act(async () => { editor.dispatchEvent(new win.FocusEvent('focusin', { bubbles: true })) })
    await wait(400)
    assert.ok(clear(), 'the words can be read')
    assert.ok(note().bottom <= 397, 'and the whole note, for more of them')
    assert.ok(!page.$('[data-call-waits]'), 'there is room over the call: nothing of it goes')
    const before = pans.length
    await act(async () => { editor.dispatchEvent(new win.Event('input', { bubbles: true })) })
    await wait(300)
    assert.equal(pans.length, before, 'words that can be read move nothing')
    // the call turns to video: its circles grow, and the line over them stands higher
    call['[data-call-hint]'] = rect(16, 250, 298, 54)
    call['[data-call-people]'] = rect(16, 316, 230, 278)
    await act(async () => { win.dispatchEvent(new win.Event('sb-corner-dock-move')) })
    await wait(400)
    assert.ok(clear(), 'still in sight')
    // a small phone, or the keyboard: no room for the note over the line, so the line waits, in its place, until they are done
    canvas = rect(0, 64, 390, 450)
    call['[data-call-hint]'] = rect(16, 140, 298, 54)
    call['[data-call-people]'] = rect(16, 230, 230, 118)
    call['[data-call-controls]'] = rect(16, 360, 246, 54)
    await act(async () => { win.dispatchEvent(new win.Event('resize')) })
    await wait(400)
    const waiting = page.$('[data-call-waits]')
    assert.ok(waiting?.querySelector('[data-call-hint]'))
    assert.equal(css(waiting).visibility, 'hidden')
    assert.ok(page.$('[data-call-controls]') && !page.$('[data-call-controls]').closest('[data-call-waits]'), 'the buttons never go')
    assert.ok(!over(words(), call['[data-call-people]']) && !over(words(), call['[data-call-controls]']))
    editor.remove()
    await act(async () => { mine.duringCall.bar(null) })
    await act(async () => { win.dispatchEvent(new win.Event('sb-corner-dock-move')) })
    await wait(100)
    await page.press('Leave the call')
    await wait(20)
    assert.equal(mine.duringCall, undefined, 'without a call a note opens where it always did')
  } finally {
    Object.assign(win.Element.prototype, { getBoundingClientRect, getClientRects })
    ;[win.Range.prototype.getBoundingClientRect, win.Range.prototype.getClientRects] = range
    element.remove()
  }
})

test('the note\'s own bar never lies over the words being typed, without a call too; it is back when the writing ends', async () => {
  const { default: StyleBar } = await import('../web/app/imports/ui/components/stylebar/StyleBar.jsx')
  const box = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top })
  phone = true
  const element = win.document.createElement('div')
  element.innerHTML = '<svg><g data-node-id="n1"><text>words</text></g></svg>'
  const editor = win.document.createElement('div')
  editor.className = 'sb-inline-editor'
  editor.textContent = 'Plus'
  win.document.body.append(element)
  let words = box(135, 200, 120, 24)
  const { getBoundingClientRect, getClientRects } = win.Element.prototype
  const range = win.Range.prototype.getBoundingClientRect
  win.Element.prototype.getBoundingClientRect = function rect() { return this.matches('.sb-style-layer') ? box(0, 64, 390, 243) : this.matches('.sb-style-bar') ? box(0, 0, 290, 60) : this === editor || this.matches('text') ? words : box(0, 0, 0, 0) }
  win.Element.prototype.getClientRects = function list() { const one = this.getBoundingClientRect(); return one.width ? [one] : [] }
  win.Range.prototype.getBoundingClientRect = () => words
  const node = { id: 'n1', options: { id: 'n1', text: 'words', x: 0, y: 0, width: 160, height: 150 }, textElement: { node: element.querySelector('text') } }
  const board = { v2: { element, getNode: () => node, governanceOf: () => null, getZoom: () => 1, getAllNodes: () => [node], capabilitiesOf: () => ({}) }, nodes: { allNodes: [] } }
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  // the note at the canvas's foot: its bar goes to the foot too
  const frame = { kind: 'node', ids: ['n1'], rect: box(115, 137, 160, 150), topClearance: 52, moving: false }
  const draw = () => act(async () => root.render(h(Provider, { store: createStore() }, h(ThemeProvider, { theme }, h(StyleBar, { slate: board, frame, editable: true, updateNode() {}, updateLine() {}, onAsk() {} })))))
  const bar = () => { const one = at.querySelector('.sb-style-anchor'); return one.dataset.placementReady === 'true' ? box(parseFloat(one.style.left), 64 + parseFloat(one.style.top), 290, 60) : null }
  const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  const tell = (type) => act(async () => { editor.dispatchEvent(new win.Event(type, { bubbles: true })); await new Promise((done) => { setTimeout(done, 80) }) })
  try {
    element.querySelector('g').append(editor)
    await draw()
    assert.ok(bar() && !over(bar(), words), 'one line: the bar has a place')
    // a third line: neither the canvas's foot nor its top is free now
    words = box(135, 130, 120, 120)
    await tell('input')
    for (const end = Date.now() + 10000; bar() && Date.now() < end;) await wait(20)
    same(bar(), null, 'no place that covers no words: it waits')
    editor.remove()
    await draw()
    assert.ok(bar(), 'the writing has ended')
    // shorter words again: it covers none of them
    words = box(135, 150, 120, 24)
    await draw()
    assert.ok(!over(bar(), words))
  } finally {
    Object.assign(win.Element.prototype, { getBoundingClientRect, getClientRects })
    win.Range.prototype.getBoundingClientRect = range
    await act(async () => root.unmount())
    at.remove()
    element.remove()
  }
})

test('the video runs out: the page turns this person\'s camera off itself before it leaves the video room', async () => {
  const page = await inCall({ others: [['Ana Ruiz', {}]] })
  await wait(150)
  await page.press('Unmute microphone')
  await page.press('Turn camera on')
  await page.press('Turn on camera')
  await wait(900)
  const camera = page.call.participants().local.tracks.video.persistentTrack
  assert.equal(camera.readyState, 'live')
  const from = page.call.asked.length
  open = { ...open, mode: 'voice', roomName: 'room-3', videoFallbackAt: 1 }
  await act(async () => say())
  await wait(900)
  assert.deepEqual(page.call.asked.slice(from).filter(([what]) => what !== 'setLocalAudio').map(([what, value]) => (what === 'setLocalVideo' ? [what, value] : [what])), [['setLocalVideo', false], ['leave'], ['join']])
  assert.equal(camera.readyState, 'ended')
  assert.equal(page.call.localVideo(), false)
  assert.equal(page.call.localAudio(), true, 'and the microphone stays as it was')
  await page.end()
})

test('"2 people worked on this together" waits for the first note, with a call and without one', async () => {
  const server = globalThis.__paySheetTest.call
  for (const huddle of [false, true]) {
    let asks = 0
    globalThis.__paySheetTest.call = async (name) => { if (name === 'team.togetherCard') { asks += 1; return { view: 'owner', count: 2, people: [{ kind: 'member', name: 'Ana Ruiz' }] } } return null }
    const at = win.document.body.appendChild(win.document.createElement('div'))
    at.innerHTML = '<div id="slateCanvas"><svg></svg></div><div id="dock"></div>'
    const notes = []
    win.slate = { v2: { getAllNodes: () => notes } }
    const drawn = (list) => act(async () => { notes.splice(0, notes.length, ...list); at.querySelector('svg').innerHTML = list.map((id) => `<g data-node-id="${id}"></g>`).join(''); await new Promise((done) => { setTimeout(done, 60) }) })
    const card = () => Boolean(win.document.querySelector('[data-together-card]'))
    const store = createStore()
    store.set(huddleEnabled, huddle)
    store.set(collaborationUsers, [{ key: 'ana', userName: 'Ana Ruiz' }])
    const root = createRoot(at.querySelector('#dock'))
    try {
      await act(async () => root.render(h(Provider, { store }, h(ThemeProvider, { theme }, h(TogetherCardDock)))))
      await act(async () => store.set(currentSlate, { shareId: 'a1', nodes: [] }))
      await wait(80)
      same(card(), false, 'nobody has worked on anything yet')
    } finally {
      await act(async () => root.unmount())
    }
    // the slate is there and empty from the start: the server isn't asked either (its first answer counts as the card shown)
    asks = 0
    const again = createRoot(at.querySelector('#dock'))
    try {
      await act(async () => again.render(h(Provider, { store }, h(ThemeProvider, { theme }, h(TogetherCardDock)))))
      await wait(80)
      assert.deepEqual([asks, card()], [0, false])
      if (huddle) continue // (after the first note, whether it shows during a call is the ordinary rule's to say)
      await drawn(['n1'])
      assert.deepEqual([asks, card()], [1, true], 'the first note: the ordinary rule')
      await drawn([])
      same(card(), false, 'emptied again')
      await drawn(['n2'])
      assert.deepEqual([asks, card()], [1, true])
      // a drawing keeps no notes: the ordinary rule
      await drawn([])
      await act(async () => store.set(currentSlate, { shareId: 'a1', nodes: [], creativeKind: 'tldraw' }))
      await wait(60)
      same(card(), true)
    } finally {
      await act(async () => again.unmount())
      at.remove()
      delete win.slate
      globalThis.__paySheetTest.call = server
    }
  }
})

test('the narrowest phones\' bar gives "+ Add" and Ask Slatebox room beside the huddle, on or off, and only then', async () => {
  const store = createStore()
  store.set(huddleEnabled, true)
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  try {
    await act(async () => root.render(h(Provider, { store }, h(ThemeProvider, { theme }, h(CanvasBottomBar, { conversation: true, huddle: true, add: h('button', { className: 'sb-add' }, 'Add') })))))
    const bar = at.querySelector('.sb-canvas-bar')
    const upTo = (width) => [...win.document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter((rule) => rule.media?.mediaText.includes(width)).flatMap((rule) => [...rule.cssRules])
      .filter((rule) => [...bar.classList].some((name) => rule.selectorText.startsWith(`.${name}`)))
    const rules = upTo('389.95px')
    const said = (part, among = rules) => among.filter((rule) => rule.selectorText.includes(part)).map((rule) => rule.cssText).join(' ')
    assert.match(said('.sb-add'), /padding-left: 10px/)
    assert.match(said('.MuiButton-endIcon'), /display: none/)
    assert.ok(rules.length && rules.every((rule) => rule.selectorText.includes(':has(.sb-huddle-bar)')), 'a bar without a huddle stays as it is')
    // the three ran into each other at 320, 340 and 360 px with the huddle off: under 360 it is its icon and switch then, too
    const least = upTo('359.95px')
    assert.match(said('.sb-huddle-label', least), /clip: rect/)
    assert.ok(!said('.sb-huddle-label', least).includes('data-huddle-on'))
    // all three with their words need about 500 px: up to there the pill is its icon and switch
    assert.match(said('.sb-huddle-label', upTo('519.95px')), /clip: rect/)
    assert.match(said('Huddle settings', upTo('519.95px')), /display: none/)
  } finally {
    await act(async () => root.unmount())
    at.remove()
  }
})

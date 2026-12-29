// "Let people join": the code is in sight right after the press. The join card is drawn beside the slate's notes, which is
// often off the screen, so the presenter's own screen shows the code large (rooms/JoinCodeWindow.jsx): whole at any window
// size, whatever the zoom, beside the chat and over a presentation, where it covers least of the notes, until they go on.
// Run: node --import ./scripts/one-engine.mjs --test scripts/rooms-code-in-sight.test.mjs
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

registerHooks({
  resolve: (spec, context, next) => (spec === 'meteor/react-meteor-data' && context.parentURL?.endsWith('/RoomChrome.jsx') ? { url: 'stand-in:tracker', shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url === 'stand-in:tracker' ? { format: 'commonjs', shortCircuit: true, source: 'exports.useTracker = () => ({ room: globalThis.__room })' } : next(url, context)),
})
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="slateCanvas"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
for (const k of ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', ...Object.getOwnPropertyNames(dom.window).filter((name) => /^[A-Z]/.test(name) && !(name in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
for (const k of ['CustomEvent', 'Event', 'KeyboardEvent']) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class { observe() {} disconnect() {} }
dom.window.matchMedia = (media) => ({ matches: false, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
const { Meteor } = meteor
globalThis.Meteor = Meteor
const rooms = '../web/app/imports/ui/components/rooms/'
const { default: RoomChrome } = await import(`${rooms}RoomChrome.jsx`)
const { codeWindowAt, LEAST_QR } = await import(`${rooms}join-code-place.mjs`).catch(() => ({}))
const { currentPresentation, presentersOnScreen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

const settle = async (times = 4) => { for (let i = 0; i < times; i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 15) }) }) }
const LINK = 'https://example.com/j/ABCDEF#k=0123456789abcdef'
const code = () => document.querySelector('[data-join-code-window]')
const qr = () => code()?.querySelector('svg[aria-label^="QR code"]') ?? null
const button = (words) => [...document.querySelectorAll('button')].find((one) => one.textContent === words || one.getAttribute('aria-label') === words)

/** The room chrome on the presenter's screen. draws: the server's own drawing of the card, when it is done. */
async function pressed({ adopt = null, status = 'open', playing = null, presenting = 0, draws = Promise.resolve({ noteIds: ['rj1-card'] }) } = {}) {
  const calls = [], store = createStore(), root = createRoot(document.body.appendChild(document.createElement('div')))
  Meteor.callAsync = async (name, input) => {
    calls.push([name, input])
    if (name === 'rooms.showJoinCard') return draws
    if (['rooms.open', 'rooms.rotateCode'].includes(name)) return { room: { roomId: `room-${Math.random()}`, status }, code: 'ABC-DEF', link: LINK, card: null }
    return { asks: [], people: [] }
  }
  store.set(presentersOnScreen, presenting)
  if (playing) store.set(currentPresentation, (was) => ({ ...was, ...playing }))
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(RoomChrome, { shareId: `s${Math.random()}`, adopt }))) })
  await settle()
  return { calls, store, close: () => act(async () => root.unmount()) }
}

test('right after "Let people join" the code is on the presenter\'s own screen, before the card is drawn on the slate', async () => {
  const page = await pressed({ draws: new Promise(() => {}) })
  try {
    assert.ok(qr(), 'the QR code shows')
    assert.match(code().textContent, /ABC-DEF/)
    assert.match(code().textContent, /example\.com\/j\/ABCDEF/)
    assert.doesNotMatch(code().textContent, /0123456789abcdef/, 'the typed address leaves the QR\'s own key out')
    assert.deepEqual(page.calls.filter(([name]) => name === 'rooms.showJoinCard').map(([, input]) => input.stepIndex), [0], 'the slate gets its card as before')
  } finally { await page.close() }
})

test('it goes with its close button, with Escape (which then leaves the presentation alone), and on a press anywhere else', async () => {
  for (const away of ['close', 'escape', 'elsewhere']) {
    const page = await pressed({ presenting: 1 })
    let heard = 0
    const others = () => { heard += 1 }
    window.addEventListener('keydown', others)
    try {
      assert.ok(qr(), away)
      await act(async () => { code().querySelector('p, h2').dispatchEvent(new window.Event('pointerdown', { bubbles: true })) })
      assert.ok(qr(), 'a press on itself leaves it')
      await act(async () => {
        if (away === 'close') button('Close the code').click()
        else if (away === 'escape') document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        else document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }))
      })
      await settle(1)
      assert.ok(!code(), away)
      assert.equal(heard, 0, 'nobody else heard that Escape')
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      assert.equal(heard, 1, 'and the next one is the page\'s own')
    } finally { window.removeEventListener('keydown', others); await page.close() }
  }
})

test('in the browser\'s full screen the browser may keep that Escape for itself: it ends the presentation, and the code stays until the next one', async () => {
  // Chrome, Safari and Firefox leave full screen on Escape and tell the page nothing of the key, only that full screen is over;
  // PresenterFrame ends the presentation on that, as it always did. Only where the key does reach the page does it close the code first.
  const page = await pressed({ presenting: 1, playing: { currentView: 0, isPlaying: false } })
  try {
    await act(async () => { document.dispatchEvent(new window.Event('fullscreenchange')); page.store.set(presentersOnScreen, 0) }); await settle(1)
    assert.ok(qr(), 'the code is still in sight, over the canvas now')
    await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) }); await settle(1)
    assert.ok(!code(), 'and this Escape closes it')
  } finally { await page.close() }
})

test('presenting: "Show join card here" shows the code over the step, and it goes when the presenter goes on', async () => {
  const page = await pressed({ adopt: 'room-taken-up', presenting: 1, playing: { currentView: 1, viewpoints: [{ nodeIds: ['a'] }, { nodeIds: ['b'] }, { nodeIds: ['c'] }] } })
  try {
    assert.ok(!code(), 'a room taken up when presenting started asks for nothing: no window over the first step')
    await act(async () => { document.querySelector('.sb-room-badge').click() }); await settle()
    await act(async () => { button('Show join card here').click() }); await settle()
    assert.ok(qr(), 'the code')
    assert.equal(page.calls.filter(([name]) => name === 'rooms.showJoinCard').at(-1)[1].stepIndex, 1)
    await act(async () => { page.store.set(currentPresentation, (was) => ({ ...was, currentView: 2 })) }); await settle(1)
    assert.ok(!code(), 'on the next step it is gone')
  } finally { await page.close() }
})

test('presenting a design, whose pages have the card before them, "Show join card here" shows that page and nothing over it', async () => {
  const page = await pressed({ adopt: 'room-taken-up', presenting: 1, playing: { currentView: 0, stepsOfPages: [0], viewpoints: [{ nodeIds: ['a'] }] } })
  try {
    await act(async () => { document.querySelector('.sb-room-badge').click() }); await settle()
    await act(async () => { button('Show join card here').click() }); await settle()
    assert.ok(!code())
  } finally { await page.close() }
})

test('closed with its button or Escape, the keyboard is back on the room\'s badge', async () => {
  for (const away of ['close', 'escape']) {
    const page = await pressed()
    try {
      assert.ok(code().contains(document.activeElement), 'THE SETUP IS WRONG: the window has the keyboard')
      await act(async () => { if (away === 'close') button('Close the code').click(); else document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
      await settle(3)
      assert.ok(document.activeElement === document.querySelector('.sb-room-badge'), `${away}: not on ${document.activeElement?.tagName}`)
    } finally { await page.close() }
  }
})

test('somebody typing in the chat, who closes the code with Escape, goes on typing there', async () => {
  const chat = document.body.appendChild(document.createElement('textarea'))
  chat.focus()
  const page = await pressed()
  try {
    assert.ok(qr() && document.activeElement === chat, 'THE SETUP IS WRONG: the chat has the keyboard, the code is up')
    await act(async () => { chat.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) }); await settle(3)
    assert.ok(!code(), 'the code is closed')
    assert.ok(document.activeElement === chat, `the keyboard is on ${document.activeElement?.className || document.activeElement?.tagName}`)
  } finally { chat.remove(); await page.close() }
})

test('a locked room shows no code, but that it is locked, and unlocks', async () => {
  const page = await pressed({ status: 'locked' })
  try {
    assert.ok(!qr())
    assert.match(code().textContent, /This room is locked/)
    assert.doesNotMatch(code().textContent, /ABC-DEF/)
    button('Unlock the room').focus()
    await act(async () => { button('Unlock the room').click() }); await settle(1)
    assert.equal(page.calls.filter(([name]) => name === 'rooms.unlock').length, 1)
    globalThis.__room = { status: 'open' } // (as the server publishes it then)
    for (const on of [1, 0]) await act(async () => { page.store.set(presentersOnScreen, on) }) // (drawn again)
    assert.ok(qr(), 'unlocked: the code')
    assert.ok(code().contains(document.activeElement), `the button is gone, the keyboard is still in the window, not on ${document.activeElement?.tagName}`)
  } finally { globalThis.__room = undefined; await page.close() }
})

test('presenting, a screen reader hears that the code is up', async () => {
  const page = await pressed({ presenting: 1 })
  try {
    await settle(10)
    assert.equal(code().querySelector('[role=status]').textContent, 'Join code shown')
  } finally { await page.close() }
})

test('Escape closes what was opened last: the room panel over the code first, then the code', async () => {
  const page = await pressed(), escape = () => act(async () => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) }), panel = () => document.querySelector('[aria-label="Room panel"]')
  try {
    await act(async () => { document.querySelector('.sb-room-badge').click() }); await settle() // (as Enter on it does: no press of the pointer)
    assert.ok(panel() && qr(), 'THE SETUP IS WRONG: both are open')
    await escape(); await settle(30)
    assert.deepEqual([Boolean(panel()), Boolean(qr())], [false, true])
    await escape(); await settle(3)
    assert.ok(!code())
  } finally { await page.close() }
})

const box = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height })
const SCREENS = [
  ['1440', box(0, 0, 1440, 900), box(0, 56, 1440, 844)],
  ['1440, the chat beside it', box(0, 0, 1440, 900), box(0, 56, 1040, 844)],
  ['1024', box(0, 0, 1024, 768), box(0, 56, 1024, 712)],
  ['1024, the chat beside it', box(0, 0, 1024, 768), box(0, 56, 624, 712)],
  ['390', box(0, 0, 390, 844), box(0, 56, 390, 732)],
  ['390, the chat under it', box(0, 0, 390, 844), box(0, 56, 390, 130)],
  ['1440, presenting', box(0, 0, 1440, 900), box(0, 48, 1440, 788)],
  ['a low window', box(0, 0, 1024, 480), box(0, 56, 1024, 368)],
]
const shared = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))

test('whole in sight on every screen, and as large as it can be there', () => {
  for (const [name, screen, canvas] of SCREENS) {
    const at = codeWindowAt({ screen, canvas })
    const window = box(at.left, at.top, at.width, at.height)
    assert.ok(window.left >= screen.left && window.top >= screen.top && window.right <= screen.right && window.bottom <= screen.bottom, `${name}: ${JSON.stringify(at)}`)
    assert.ok(at.qr >= (name === 'a low window' ? 160 : LEAST_QR), `${name}: a code of ${at.qr} px`)
    if (/beside|presenting/.test(name)) assert.ok(window.right <= canvas.right && window.top >= canvas.top && window.bottom <= canvas.bottom, `${name}: beside the chat, clear of the presenter's bars`)
  }
})

test('it stands where it covers least of the notes in sight', () => {
  const [, screen, canvas] = SCREENS[0]
  for (const [where, notes] of [['on the left', [box(60, 100, 700, 700)]], ['on the right', [box(720, 100, 700, 700)]], ['at both ends', [box(20, 100, 300, 700), box(1120, 100, 300, 700)]]]) {
    const at = codeWindowAt({ screen, canvas, notes })
    assert.equal(notes.reduce((sum, note) => sum + shared(box(at.left, at.top, at.width, at.height), note), 0), 0, `notes ${where}: ${JSON.stringify(at)}`)
  }
})

test('the room\'s panel in a class says that typed questions are off, and how people are named; in any other room, or with questions on, as before', async () => {
  const said = async (room) => {
    globalThis.__room = { status: 'open', seatCount: 2, ...room }
    const page = await pressed()
    try {
      await act(async () => { document.querySelector('.sb-room-badge').click() }); await settle(1)
      const heading = [...document.querySelectorAll('h3')].find((one) => one.textContent === 'Questions')
      return heading.nextElementSibling.textContent
    } finally { delete globalThis.__room; await page.close() }
  }
  const off = { freeText: false }
  assert.equal(await said({ classroom: true, settings: { ...off, identity: 'nickname' } }), 'In a class\'s session, typed questions are off and names are made up.')
  assert.equal(await said({ classroom: true, settings: { ...off, identity: 'anonymous' } }), 'In a class\'s session, typed questions are off.', 'nobody is named there at all')
  assert.equal(await said({ classroom: true, settings: { ...off, identity: 'signedIn' } }), 'In a class\'s session, typed questions are off.')
  assert.equal(await said({ classroom: true, settings: { freeText: true, identity: 'nickname' } }), 'No questions yet.')
  for (const freeText of [true, false]) assert.equal(await said({ classroom: false, settings: { freeText, identity: 'nickname' } }), 'No questions yet.')
})

// Present feel (plan B22 and a walk nit, 2026-12-12):
// 1. Long camera flights (Back to a far step, the finale) settled about 3 s after the press: a flight ran up to 2.2 s
//    (2.4 s for the homecoming) times the style's pace (up to 1.35), then the step's notes faded in over .65 s after a
//    stagger of 120 ms a note. Now each step, from the press until it is still, takes at most 1.5 s at 1440 and at
//    390: the flight is capped (livePresenter.mjs flightMs, homecomingMs), the fade is 300 ms and the stagger spreads
//    over 180 ms at most (revealDelayMs). A near move still glides (a floor, no snap); reduced motion cuts.
//    2026-12-13: the TEST walk measured the slowest step at 1,522 ms (the homecoming at the full budget plus a real
//    browser's frames). The settle below counts the real worst case: each flight leg starts a frame late, and the
//    landed notes' fade starts a frame after the landing, so the flight cap keeps SETTLE_FRAMES frames.
// 2. The presenter's Refine wand was a 4px square beside the bar's round icons (its hover and the "your slate has
//    changed" glow were square). It is round, and on a touch phone it takes the bar's 44px tap (presenterBar.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/present-feel.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import {
  FADE_MS, FLIGHT_MAX_MS, FLIGHT_MIN_MS, FRAME_MS, LIFT_MOVE_MS, LIFT_MS, LIFT_REST_MS, LIFT_SETTLE_MS, LIFT_WAIT_MS, REVEAL_SPREAD_MS, SETTLE_FRAMES, STEP_SETTLE_MS, flightMs, homecomingMs, mountLiveDeck, revealDelayMs,
} from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { repeatsStep } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { STYLES } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { PHONE_TAP, TAP, phoneBarSx, refineButtonSx } from '../web/app/imports/ui/components/presentations/presenterBar.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const require = createRequire(import.meta.url)
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }
const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const PACES = [1, ...Object.values(STYLES).map((s) => s.motion?.pace || 1)]

// ---- 1. the camera settles within 1.5 s --------------------------------------------------------------------------------

test('the step budget: the longest flight, a browser\'s frames and the fade-in are 1.5 s', () => {
  assert.equal(STEP_SETTLE_MS, 1500)
  assert.ok(FRAME_MS >= 1000 / 60, 'a whole 60 Hz frame')
  assert.ok(SETTLE_FRAMES >= 3, 'the press, the frame between the homecoming\'s legs, the reveal')
  assert.equal(FLIGHT_MAX_MS + SETTLE_FRAMES * FRAME_MS + REVEAL_SPREAD_MS + FADE_MS, STEP_SETTLE_MS)
  assert.ok(FLIGHT_MAX_MS + 22 + REVEAL_SPREAD_MS + FADE_MS <= STEP_SETTLE_MS, 'the walk\'s measured 22 ms over fits')
  assert.ok(FLIGHT_MIN_MS >= 400 && FLIGHT_MIN_MS < FLIGHT_MAX_MS, 'a near move still glides')
})

test('a step in 3D: its own times, pinned, on top of the same 1.5 s; nothing moves 3.2 s after the press', () => {
  assert.deepEqual({ LIFT_REST_MS, LIFT_MS, LIFT_MOVE_MS, LIFT_SETTLE_MS, LIFT_WAIT_MS }, { LIFT_REST_MS: 250, LIFT_MS: 1450, LIFT_MOVE_MS: 1400, LIFT_SETTLE_MS: 1250, LIFT_WAIT_MS: 4000 })
  assert.ok(STEP_SETTLE_MS + LIFT_REST_MS + LIFT_MS <= 3200)
})

test('a flight is longer for more travel and zoom, never past the cap, never a snap, for every style\'s pace', () => {
  for (const pace of PACES) {
    for (const deep of [false, true]) {
      let last = 0
      for (const screens of [0, 0.5, 1, 2, 4, 8, 30, 200]) {
        const ms = flightMs({ screens, zoom: 1, pace, deep })
        assert.ok(ms >= FLIGHT_MIN_MS && ms <= FLIGHT_MAX_MS, `pace ${pace} deep ${deep} ${screens} screens: ${ms} ms`)
        assert.ok(ms >= last, 'more travel never flies faster')
        last = ms
      }
      for (const zoom of [1 / 40, 1 / 6, 6, 40]) assert.ok(flightMs({ screens: 3, zoom, pace, deep }) <= FLIGHT_MAX_MS)
    }
  }
  // a near move and a far one differ (the move still reads as distance), and bad input is a plain flight
  assert.ok(flightMs({ screens: 0.2 }) < flightMs({ screens: 2.5 }))
  assert.equal(flightMs({ screens: NaN, zoom: 0, pace: -1 }), flightMs({ screens: 0 }))
})

test('the homecoming\'s two legs together fit a flight\'s budget, each leg long enough to read', () => {
  for (const pace of PACES) {
    const [out, back] = homecomingMs(pace)
    assert.ok(out + back <= FLIGHT_MAX_MS, `pace ${pace}: ${out} + ${back}`)
    assert.ok(out >= 200 && back >= 200 && back >= out, 'out, then a slightly longer landing')
  }
})

test('the reveal stagger never spreads past 180 ms, however many notes; calm is all at once', () => {
  for (const reveal of ['fade', 'pop', 'stagger']) {
    for (const count of [1, 2, 3, 6, 20, 200]) {
      const delays = Array.from({ length: count }, (_, k) => revealDelayMs(k, count, { reveal }))
      assert.ok(Math.max(...delays) <= REVEAL_SPREAD_MS, `${reveal} x${count}`)
      assert.deepEqual([...delays].sort((a, b) => a - b), delays, 'in order')
    }
  }
  assert.equal(revealDelayMs(1, 2, { reveal: 'pop' }), 70, 'two pop notes keep the pop gap')
  assert.equal(revealDelayMs(5, 6, { calm: true }), 0)
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url), 'utf8'),
    /\{transition:opacity \$\{FADE_MS\}ms ease\}/, 'the notes\' CSS fade is FADE_MS')
})

// The live presenter on a stand-in engine (the real Camera): every flight a step asks for is recorded and cut at once,
// and the step's settle is its flights, a frame before each leg and one for the reveal, its own notes' latest fade-in
// start and the fade (the real worst case a browser adds to the flights' own durations).
const NS = 'http://www.w3.org/2000/svg'
const OWN = Array.from({ length: 12 }, (_, i) => `own${i}`)
function slateOf() {
  const far = (i) => ({ options: { id: `n${i}`, text: `note ${i}`, x: i * 20000, y: (i % 3) * 9000, width: 160, height: 80 } })
  return {
    options: { containerStyle: { backgroundColor: '#10231c' } },
    nodes: [...Array.from({ length: 5 }, (_, i) => far(i)), ...OWN.map((id, k) => ({ options: { id, text: id, x: 80000 + k * 200, y: 18000, width: 160, height: 80 } }))],
  }
}
const DECK = (style) => ({
  version: 5,
  ...(style && { style: { id: style } }),
  steps: [
    { id: 'open', box: { x: 0, y: 0, width: 1000, height: 600 }, lit: 'all', own: [] },
    { id: 'map', layout: 'overview', box: { x: 0, y: 0, width: 100000, height: 30000 }, lit: 'all', own: [] },
    { id: 'far', box: { x: 60000, y: 0, width: 800, height: 500 }, lit: 'all', own: [] },
    { id: 'deep', deep: true, box: { x: 80000, y: 18000, width: 120, height: 80 }, lit: OWN, own: OWN },
    { id: 'home', camera: { via: 'overview' }, box: { x: 0, y: 0, width: 1000, height: 600 }, lit: 'all', own: [] },
  ],
})

async function stage({ w, h, style = null, reduced = false, flown = false, onStep = null, slateJSON = slateOf(), deck = DECK(style), lift = null }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const doc = dom.window.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: w, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: h, configurable: true })
  let vb = { x: 0, y: 0, width: w, height: h }
  let svg = null
  const all = []
  const slate = {
    canvas: {
      get node() { return svg },
      viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this },
    },
    nodes: { allNodes: all, one: (id) => all.find((n) => n.options.id === id) || null },
    async loadJSON(json) {
      for (const o of json.nodes) {
        const g = doc.createElementNS(NS, 'g')
        g.setAttribute('data-node-id', o.options.id)
        svg.appendChild(g)
        all.push({ options: { ...o.options }, svgGroup: { node: g }, centerText() {} })
      }
    },
    disablePanZoom() {}, enablePanZoom() {}, destroy() {},
  }
  // As the engine follows its canvas (Slate._syncViewBoxToElement): it measures the canvas as turned, takes a size it has
  // not taken yet, and keeps the zoom it finds. A browser asks it a moment after the size changed; here `watch` does.
  let taken = 0
  slate.watch = () => {
    const roll = host.querySelector('.sbp-roll'), lean = (parseFloat(/rotate\((.*)deg/.exec(roll.style.transform)?.[1]) || 0) * Math.PI / 180
    const px = Math.round(parseFloat(roll.style.width) * (Math.abs(Math.cos(lean)) + Math.abs(Math.sin(lean))))
    if (px === taken) return
    const size = px * vb.width / (taken || px)
    taken = px
    slate.canvas.viewbox(vb.x + vb.width / 2 - size / 2, vb.y + vb.height / 2 - size / 2, size, size)
  }
  slate.resizePanZoom = slate.watch
  slate.camera = new Camera(slate)
  const fly = slate.camera.flyTo.bind(slate.camera)
  const flights = []
  slate.camera.flyTo = (target, opts = {}) => { flights.push({ arc: opts.arc, duration: opts.duration ?? 0 }); return fly(target, flown ? opts : { ...opts, arc: 'cut' }) }
  const Slatebox = { slate: function Facade(opts) { this.init = async () => { svg = doc.createElementNS(NS, 'svg'); doc.getElementById(opts.container).appendChild(svg); return { v2: slate } } } }
  const player = await mountLiveDeck({ host, Slatebox, slateJSON, deck, reduced, onStep, ...(lift && { lift }) })
  const delayOf = (id) => parseFloat(slate.nodes.one(id).svgGroup.node.style.transitionDelay) || 0
  /** Go to step `index` and answer what it cost: its flights and its settle (flights + latest reveal start + fade). */
  const press = async (index) => {
    flights.length = 0
    await player.goTo(index)
    const fly = flights.reduce((sum, f) => sum + f.duration, 0)
    const own = DECK(style).steps[index].own
    const reveal = own.length ? Math.max(...own.map(delayOf)) + FADE_MS : 0
    const frames = (flights.length + 1) * FRAME_MS
    return { flights: [...flights], fly, settle: fly + frames + reveal }
  }
  const turn = (width, height) => {
    Object.defineProperty(host, 'clientWidth', { value: width, configurable: true })
    Object.defineProperty(host, 'clientHeight', { value: height, configurable: true })
    player.resize()
  }
  return { player, press, slate, turn }
}

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`every step settles within 1.5 s of the press at ${w}: far jumps, the deep zoom with its notes, the homecoming, Back`, async () => {
    for (const style of [null, ...Object.keys(STYLES)]) {
      const s = await stage({ w, h, style })
      await s.player.goTo(0, { instant: true })
      // forward through the deck, then Back from the end to the far steps (the walk's slow case)
      for (const index of [1, 2, 3, 4, 2, 0, 3, 0, 4]) {
        const { flights, fly, settle } = await s.press(index)
        const label = `${style || 'plain'} at ${w}: step ${index}`
        assert.ok(flights.length >= 1, `${label}: it moves`)
        assert.ok(flights.length + 1 <= SETTLE_FRAMES, `${label}: ${flights.length} legs, more frames than the budget keeps`)
        // the Calm style cuts by design ("cuts, no flights"); every other style glides
        if (STYLES[style]?.motion?.arc === 'cut') assert.ok(flights.every((f) => f.arc === 'cut' && !f.duration), `${label}: a cut`)
        else for (const f of flights) assert.ok(f.duration >= 200, `${label}: no leg is a snap (${f.duration} ms)`)
        assert.ok(fly <= FLIGHT_MAX_MS, `${label}: the flight ${fly} ms`)
        assert.ok(settle <= STEP_SETTLE_MS, `${label}: settled ${settle} ms after the press`)
      }
      s.player.destroy()
    }
  })
}

test('reduced motion: every step is a cut (no flight to wait for)', async () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    const s = await stage({ w, h, style: 'voyage', reduced: true })
    await s.player.goTo(0, { instant: true })
    for (const index of [1, 2, 3, 4, 0]) {
      const { flights, settle } = await s.press(index)
      assert.ok(flights.every((f) => f.arc === 'cut' && !f.duration), `step ${index} at ${w}: a cut`)
      assert.ok(settle <= 2 * FRAME_MS + FADE_MS, 'its notes are on at once (the cut and the reveal a frame each)')
    }
    s.player.destroy()
  }
})

// ---- 1b. a flight cut short by a change of size still arrives (2026-12-23) --------------------------------------------

/** Real flights: the engine's camera moves by animation frames, here one every few milliseconds. */
async function flown(run, more = {}) {
  const before = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame }
  globalThis.requestAnimationFrame = (draw) => setTimeout(() => draw(performance.now()), 4)
  globalThis.cancelAnimationFrame = clearTimeout
  const steps = []
  try {
    const { player, slate, turn } = await stage({ w: 1440, h: 900, flown: true, onStep: (event) => steps.push(`${event.index} ${event.flying ? 'leaves' : 'lands'}`), ...more })
    await player.goTo(0, { instant: true })
    steps.length = 0
    // everything a step shows: each note's opacity, and where the camera stands
    const looks = () => ({ light: slate.nodes.allNodes.map((n) => [n.options.id, n.svgGroup.node.style.opacity]), view: slate.canvas.viewbox() })
    await run({ player, slate, turn, steps, looks, later: (ms) => new Promise((go) => setTimeout(go, ms)) })
    player.destroy()
  } finally { globalThis.requestAnimationFrame = before.raf; globalThis.cancelAnimationFrame = before.caf }
}

const REFITS = {
  'the screen changes size': (player) => player.resize(),
  'the control bar settles': (player) => player.setInset(48),
}
for (const [what, refit] of Object.entries(REFITS)) {
  for (const [way, from, to] of [['forward', 0, 3], ['back', 3, 0], ['home', 3, 4]]) {
    test(`${what} during a flight ${way}: the step looks as after a flight left alone, and lands once`, () => flown(async ({ player, steps, looks, later }) => {
      if (from) await player.goTo(from, { instant: true })
      // the same step, flown to with nothing in the way, the bar already at its height
      refit(player)
      await player.goTo(to)
      const alone = looks()
      await player.goTo(from, { instant: true })
      steps.length = 0
      if (what === 'the control bar settles') player.setInset(56)
      const move = player.goTo(to)
      await later(40)
      assert.deepEqual(steps, [`${to} leaves`], 'still on its way')
      refit(player)
      await move
      assert.deepEqual(looks(), alone)
      await later(60)
      assert.deepEqual(steps, [`${to} leaves`, `${to} lands`])
    }))
  }
}

test('two changes of size in one flight: it lands once, lit', () => flown(async ({ player, steps, looks, later }) => {
  await player.goTo(3)
  const alone = looks()
  for (const between of [0, 15]) {
    await player.goTo(0, { instant: true })
    steps.length = 0
    const move = player.goTo(3)
    await later(30)
    player.resize()
    if (between) await later(between)
    player.resize()
    await move
    await later(60)
    assert.deepEqual(looks(), alone)
    assert.deepEqual(steps, ['3 leaves', '3 lands'])
  }
}))

test('a newer move wins over a flight cut short, and a closed player lands nowhere', () => flown(async ({ player, steps, looks, later }) => {
  await player.goTo(3)
  const alone = looks()
  await player.goTo(0, { instant: true })
  steps.length = 0
  const older = player.goTo(1)
  await later(30)
  player.resize()
  const newer = player.goTo(3)
  await Promise.all([older, newer])
  assert.deepEqual(looks(), alone, 'the older move lights nothing after the newer one')
  assert.equal(steps.filter((s) => s === '3 lands').length, 1)
  assert.equal(steps.at(-1), '3 lands')
  steps.length = 0
  const closing = player.goTo(1)
  await later(30)
  player.destroy()
  await closing
  assert.deepEqual(steps, ['1 leaves'])
}))

test('a talk playing by itself: a change of size in a flight neither skips a step nor plays one twice', () => flown(async ({ player, steps, later }) => {
  // the host moves on by its own clock, whatever the camera does
  for (const index of [1, 2, 3, 4]) {
    void player.goTo(index)
    await later(40)
    player.resize()
    await later(40)
  }
  assert.deepEqual(steps, [1, 2, 3, 4].flatMap((index) => [`${index} leaves`, `${index} lands`]))
  assert.equal(player.index(), 4)
}))

// ---- 1c. the light follows the screen, as the camera does -------------------------------------------------------------

const ROW = ['r0', 'r1', 'r2', 'r3']
const rowOf = () => ({ options: { id: 'row' }, nodes: ROW.map((id, i) => ({ options: { id, text: id, xPos: 100 + i * 260, yPos: 340, width: 220, height: 110, fontSize: 24 }, relationships: { associations: [] } })) })
const ROW_DECK = { steps: [
  { id: 'open', layout: 'title', box: { x: 100, y: 340, width: 1000, height: 110 }, nodeIds: ROW, lit: ROW, own: [] },
  { id: 'two', layout: 'overview', box: { x: 100, y: 340, width: 1000, height: 110 }, nodeIds: ROW, lit: ROW, own: ['r3'] },
] }
for (const flies of [false, true]) test(`a phone turned ${flies ? 'during a flight' : 'on a step'}: the notes now in sight are lit, and turned back it looks as before`, () => flown(async ({ later }) => {
  const s = await stage({ w: 390, h: 844, flown: true, slateJSON: rowOf(), deck: ROW_DECK })
  const light = () => s.slate.nodes.allNodes.map((n) => Number(n.svgGroup.node.style.opacity))
  await s.player.goTo(0, { instant: true })
  const upright = light()
  assert.ok(upright.some((one) => one === 1) && upright.some((one) => one < 1), `upright the screen shows a part of the row: ${upright}`)
  const move = flies ? s.player.goTo(1) : null
  if (flies) await later(30)
  s.turn(844, 390)
  await move
  await later(30)
  assert.deepEqual(light(), [1, 1, 1, 1], 'sideways the whole row is in sight')
  if (flies) await s.player.goTo(0, { instant: true })
  s.turn(390, 844)
  await later(30)
  assert.deepEqual(light(), upright)
  s.player.destroy()
}))

// ---- 1c. a window that changes its size leaves the step framed as it would be there (2026-12-24) -----------------------

/** The deck with its steps turned: a style leans them, and the engine measures the canvas as turned. */
const LEANING = () => { const deck = DECK(null); deck.steps.forEach((step, k) => { step.camera = { ...step.camera, roll: [0, -4, 6, 3, 0][k] } }); return deck }
const near = (a, b, label) => ['x', 'y', 'width', 'height'].forEach((k) => assert.ok(Math.abs(a[k] - b[k]) <= Math.abs(b.width) * 1e-6, `${label}: ${k} ${a[k]}, not ${b[k]}`))

test('a window that changes its size: the engine\'s own watcher, a moment later, does not zoom the step once more', async () => {
  for (const reduced of [false, true]) {
    const { player, slate, turn } = await stage({ w: 1440, h: 900, reduced, deck: LEANING() })
    for (const index of [2, 3]) {
      await player.goTo(index, { instant: true })
      slate.watch()
      for (const [w, h] of [[1000, 700], [1440, 900], [768, 1024], [1024, 768]]) {
        turn(w, h)
        slate.watch()
        const now = slate.canvas.viewbox()
        await player.goTo(0, { instant: true })
        await player.goTo(index, { instant: true })
        near(now, slate.canvas.viewbox(), `step ${index} at ${w} by ${h}`)
        slate.watch()
      }
    }
    player.destroy()
  }
})

test('a window that changes its size in a flight from one lean to another: the step is framed for the new size', () => flown(async ({ player, slate, turn, later }) => {
  await player.goTo(2, { instant: true })
  slate.watch()
  const move = player.goTo(3)
  await later(40)
  turn(1000, 700)
  slate.watch()
  await move
  const now = slate.canvas.viewbox()
  await player.goTo(0, { instant: true })
  await player.goTo(3, { instant: true })
  near(now, slate.canvas.viewbox(), 'on the way')
}, { deck: LEANING() }))

test('a phone follows a wide presenter step by step: the same steps, on each a note it has not shown, turned or not', () => flown(async ({ later }) => {
  const steps = [0, 1, 2, 3].map((k) => ({ ...ROW_DECK.steps[0], id: `s${k}` }))
  const wide = await stage({ w: 1440, h: 900, slateJSON: rowOf(), deck: { steps } })
  const phone = await stage({ w: 390, h: 844, slateJSON: rowOf(), deck: { steps } })
  const lit = (s) => s.slate.nodes.allNodes.filter((n) => Number(n.svgGroup.node.style.opacity) === 1).map((n) => n.options.id)
  const seen = []
  for (const index of [0, 1, 2, 3]) {
    await wide.player.goTo(index, { instant: index === 0 })
    await phone.player.goTo(index, { instant: index === 0 })
    assert.deepEqual(lit(wide), ROW, `wide, step ${index}: the whole row`)
    seen.push(lit(phone).join(' '))
  }
  // (a row without a title: a phone reads its middle first, two notes wide; then the ones not shown yet; then as it began)
  assert.deepEqual(seen, ['r1 r2', 'r0', 'r3', 'r1 r2'])
  // back, and turned there and back again: the same note as on the way
  await phone.player.goTo(1)
  assert.deepEqual(lit(phone), ['r0'])
  phone.turn(844, 390)
  await later(30)
  assert.deepEqual(lit(phone), ROW)
  phone.turn(390, 844)
  await later(30)
  assert.deepEqual(lit(phone), ['r0'])
  // the page asks the stage which steps it shows; words the page writes over a step count there too
  assert.deepEqual(phone.player.steps().map((step) => step.read ?? null), [null, 'r0', 'r3', null])
  assert.equal(phone.player.steps(), phone.player.steps(), 'worked out once for a screen')
  const plain = phone.player.steps()
  phone.player.setWords([0, 700, 0, 0])
  assert.notEqual(phone.player.steps(), plain, 'worked out anew for the words over it')
  assert.deepEqual(phone.player.steps()[1].onPhone, ['r0'], 'the same note, whole in the room that is left')
  phone.player.setWords([])
  await later(30)
  assert.deepEqual(lit(phone), ['r0'])
  wide.player.destroy()
  phone.player.destroy()
}))

test('a step put in 3D while the talk plays counts as such at once: Next on a phone no longer passes it over', () => flown(async () => {
  const steps = [0, 1, 2, 3, 4].map((k) => ({ ...ROW_DECK.steps[0], id: `s${k}` }))
  const { player } = await stage({ w: 390, h: 844, slateJSON: rowOf(), deck: { steps }, lift: { load: () => new Promise(() => {}), onLift() {} } })
  await player.goTo(3, { instant: true })
  const alike = () => { const here = player.steps(); return repeatsStep(here[3], here[4], { w: 390, h: 844 }) }
  assert.equal(alike(), true, 'flat, the last step shows what the one before it does')
  player.setLifts([null, null, null, null, { tilt: 40 }])
  assert.deepEqual(player.steps().map((step) => step.lift?.tilt ?? null), [null, null, null, null, 40])
  assert.equal(alike(), false)
  player.setLifts([])
  assert.equal(alike(), true, 'and flat again')
  player.destroy()
}))

// ---- 2. the Refine wand is round, with the bar's 44px tap -------------------------------------------------------------

test('the Refine wand wears the round icon style (the glow round with it), reduced motion without the pulse', () => {
  const plain = refineButtonSx(undefined, false)
  assert.equal(plain.borderRadius, '50%')
  assert.equal(plain.animation, 'none')
  assert.equal(plain.color, 'common.white', 'the bar\'s default icon color')
  const glowing = refineButtonSx('#123456', true)
  assert.equal(glowing.color, '#123456')
  assert.match(glowing.animation, /iconGlowPulse/)
  assert.equal(glowing['@media (prefers-reduced-motion: reduce)'].animation, 'none')
  const src = app('imports/ui/components/PresentSlate.jsx')
  const refine = src.slice(src.indexOf('const refineButton = ('), src.indexOf('const styleButton = ('))
  assert.match(refine, /sx=\{refineButtonSx\(curPresentation\?\.presentationControlsColorKey, slateHasChangedSincePresentationWasCreated\)\}/)
  assert.doesNotMatch(refine, /borderRadius: '4px'/, 'no square wand')
})

const mui = (name) => { const m = appRequire(`@mui/material/${name}`); return m.default ?? m }
const icon = (name) => { const m = appRequire(`@mui/icons-material/${name}`); return m.default ?? m }
const [Box, IconButton, Tooltip] = ['Box', 'IconButton', 'Tooltip'].map(mui)
const { ThemeProvider, createTheme } = appRequire('@mui/material/styles')
const el = React.createElement
const appTheme = () => createTheme({ components: { MuiIconButton: { styleOverrides: { root: { [PHONE_TAP]: { minWidth: TAP, minHeight: TAP } } } } } })
// The bar with the Refine wand as PresentSlate.jsx renders it (a Tooltip over a <span> over the IconButton) beside a
// plain icon (Speaker notes).
const bar = () => el(ThemeProvider, { theme: appTheme() }, el(Box, {
  className: 'sb-presentation-controls',
  sx: { position: 'absolute', bottom: 10, left: 0, right: 0, margin: '0 auto', width: 'fit-content', display: 'flex', alignItems: 'center', gap: 0.5, '& .MuiIconButton-root': { color: '#fff', p: 1 }, ...phoneBarSx({ ink: '#fff' }) },
},
el(Tooltip, { title: 'Refine presentation' }, el('span', null, el(IconButton, { 'aria-label': 'Refine presentation', sx: refineButtonSx(null, true) }, el(icon('AutoFixHigh'))))),
el(IconButton, { 'aria-label': 'Speaker notes', sx: { color: '#fff' } }, el(icon('SpeakerNotes')))))
const page = () => `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>body{margin:0}.stage{position:relative;width:100vw;height:100vh;background:#123}</style></head><body><div class="stage">${renderToStaticMarkup(bar())}</div></body></html>`
const measure = (tab) => tab.evaluate(() => Object.fromEntries([...document.querySelectorAll('.sb-presentation-controls .MuiIconButton-root')].map((b) => {
  const r = b.getBoundingClientRect()
  const before = getComputedStyle(b, '::before')
  const at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2 + 20)
  return [b.getAttribute('aria-label'), { w: r.width, h: r.height, radius: getComputedStyle(b).borderTopLeftRadius, tap: parseFloat(before.width) || 0, below: Boolean(at && (at === b || b.contains(at))) }]
})))

test('laid out: the wand is as round as its neighbor at 1440 and at 390, and takes a 44px tap on a touch phone', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const browser = await chromium.launch()
  try {
    for (const { width, touch } of [{ width: 1440, touch: false }, { width: 390, touch: true }]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, ...(touch && { isMobile: true, hasTouch: true, deviceScaleFactor: 2 }) })
      const tab = await context.newPage()
      await tab.setContent(page())
      const m = await measure(tab)
      const wand = m['Refine presentation']
      const notes = m['Speaker notes']
      assert.equal(wand.radius, '50%', `${width}: the wand is round`)
      assert.equal(wand.radius, notes.radius, `${width}: as round as the other icons`)
      assert.deepEqual([wand.w, wand.h], [notes.w, notes.h], `${width}: the same size as the other icons`)
      if (touch) {
        assert.equal(wand.tap, TAP, 'a 44px tap target')
        assert.ok(wand.below, 'a tap past its 32px face, inside 44px, is its own')
      } else {
        assert.equal(wand.tap, 0, 'no tap target off a phone')
      }
      await context.close()
    }
  } finally {
    await browser.close()
  }
})

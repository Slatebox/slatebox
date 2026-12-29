// The hand on a scene (sceneHands.mjs): the view hears every move, the talk is changed once, when it lets go.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sceneHands } from '../web/app/imports/ui/components/presentations/sceneHands.mjs'
import { dragged, sceneLayout, slid, stepHome, stepTo } from '../web/app/imports/ui/components/presentations/sceneStops.mjs'

const LIGHT = { from: 40, high: 55, strength: 1, warmth: 0 }
function world({ lift = { move: 'follow' }, up = Boolean(lift) && !lift.off, start = { move: 'rise' }, turn = -20, tilt = 40, more = {} } = {}) {
  const log = { hand: [], rest: [], done: [], raised: [] }
  const at = { step: 2, lift, up }
  const scene = {
    hold: async () => (at.up ? { turn: at.up === 'raised' ? 0 : turn, tilt: at.up === 'raised' ? 0 : tilt, lens: 0.5, light: LIGHT, ...more } : null),
    hand: (to) => log.hand.push(to),
    rest: (to) => log.rest.push(to),
    standUp: async (by) => { log.raised.push(by); at.up = 'raised'; return true },
    seen: () => (at.up ? { turn, tilt, lens: 0.5, light: LIGHT } : null),
  }
  const hands = sceneHands({ scene: () => scene, index: () => at.step, lift: () => at.lift, start: async () => start, done: (change) => log.done.push(change), wait: async () => {} })
  return { hands, log, at }
}
const drag = (hands, dx, dy, options) => hands.move((from) => dragged(from, dx, dy), options)

test('a hundred moves of the hand reach the view, and one change is told when it lets go', async () => {
  const { hands, log } = world()
  await hands.take().ready
  for (let k = 1; k <= 100; k += 1) drag(hands, -k, k / 10)
  assert.equal(log.hand.length, 100)
  assert.deepEqual([log.rest, log.done], [[], []], 'nothing is kept while the hand is down')
  await hands.letGo()
  assert.deepEqual(log.done, [{ step: 2, set: { turn: 15, tilt: 36.5 }, unset: ['off'] }])
  assert.deepEqual(log.rest, [{ move: 'follow', turn: 15, tilt: 36.5, set: true }])
  await hands.letGo()
  assert.equal(log.done.length, 1)
})
test('moves made before the scene is in hand are not lost', async () => {
  const { hands, log } = world()
  hands.take()
  drag(hands, -100, 0)
  const over = hands.letGo()
  await over
  assert.deepEqual(log.done[0].set, { turn: 15, tilt: 40 })
})
test('in a tall or a square picture what is dragged stays under the hand, and the first one keeps where Slatebox\'s camera stood', async () => {
  const tall = { near: 1.4, x: 0.1, y: 0.2, first: true, across: { x: 0.5, y: 2 } }, { hands, log } = world({ more: tall })
  await hands.take().ready
  hands.move((from) => ({ x: from.x + 0.2, y: from.y - 0.1 })); hands.move((from) => ({ x: from.x + 0.4, y: from.y - 0.2 }))
  assert.deepEqual([log.hand.at(-1).x, log.hand.at(-1).y].map((v) => Number(v.toFixed(6))), [0.3, -0.2])
  await hands.letGo()
  assert.deepEqual(log.done[0].set, { near: 1.4, x: 0.3, y: -0.2 }, 'as near as it was, though nobody touched that')
  const again = world({ more: { ...tall, first: false } })
  await again.hands.take().ready
  again.hands.move((from) => ({ x: from.x + 0.2 })); again.hands.move((_from, now) => ({ x: now.x + 0.2 }))
  await again.hands.letGo()
  assert.deepEqual(again.log.done[0].set, { x: 0.3 })
})
test('a press that moves nothing changes nothing', async () => {
  const { hands, log } = world()
  await hands.take().ready
  await hands.letGo()
  assert.deepEqual([log.done, log.rest], [[], [{ move: 'follow' }]])
})
test('it catches at a stop, and passes one with the key held', async () => {
  const { hands, log } = world({ turn: -20, tilt: 42 })
  await hands.take().ready
  hands.move(() => ({ turn: -29, tilt: 44 }))
  assert.equal(hands.get().stop, 'left')
  assert.deepEqual(log.hand.at(-1), { turn: -32, tilt: 42 })
  hands.move(() => ({ turn: -29, tilt: 44 }), { free: true })
  assert.deepEqual([hands.get().stop, log.hand.at(-1)], [null, { turn: -29, tilt: 44 }])
  hands.move(() => ({ turn: -14, tilt: 66 }))
  await hands.letGo()
  assert.deepEqual(log.done[0], { step: 2, set: { turn: -16, tilt: 68, lens: 0.8 }, unset: ['off'] })
})
test('let go near from above, the step plays flat, and keeps the angle it had', async () => {
  const { hands, log } = world({ lift: { move: 'follow', turn: 30, tilt: 50, set: true } })
  await hands.take().ready
  hands.move(() => ({ turn: 3, tilt: 6 }))
  assert.equal(hands.get().stop, 'flat')
  await hands.letGo()
  assert.deepEqual(log.done, [{ step: 2, set: { off: true }, unset: [] }])
  assert.deepEqual(log.rest, [null])
})
test('a flat slate rises under the hand with what Slatebox chose for it; barely leaned, it stays flat', async () => {
  const { hands, log } = world({ lift: null, start: { move: 'layers' } })
  hands.take()
  hands.move((from) => ({ turn: from.turn + 20, tilt: from.tilt + 30 }))
  await hands.letGo()
  assert.deepEqual(log.raised, [{ move: 'layers' }])
  assert.deepEqual(log.done, [{ step: 2, set: { move: 'layers', turn: 20, tilt: 30 }, unset: ['off'] }])
  const other = world({ lift: null })
  other.hands.take()
  other.hands.move((from) => ({ tilt: from.tilt + 5 }))
  await other.hands.letGo()
  assert.deepEqual([other.log.done, other.log.rest], [[], [null]])
  const board = world({ lift: null, start: null })
  board.hands.take()
  board.hands.move(() => ({ tilt: 40 }))
  await board.hands.letGo()
  assert.deepEqual([board.log.raised, board.log.done], [[], []])
})
test('only what the hand touched is kept: the sun, or how close', async () => {
  const { hands, log } = world()
  await hands.take().ready
  hands.move(() => ({ light: { from: 180, high: 30 } }))
  await hands.letGo()
  assert.deepEqual(log.done[0], { step: 2, set: { light: { from: 180, high: 30 } }, unset: ['off'] })
  await hands.take().ready
  hands.move(() => ({ near: 1.004, x: 0.25 }))
  await hands.letGo()
  assert.deepEqual(log.done[1], { step: 2, set: { x: 0.25 }, unset: ['off', 'near'] })
})
test('keys: many presses, one change once it is quiet; Escape and whatever comes next find it kept, however short ago it was', async () => {
  const { hands, log } = world()
  for (let k = 0; k < 6; k += 1) hands.nudge((_from, at) => ({ turn: at.turn + 5 }), { quiet: 20 })
  await new Promise((go) => { setTimeout(go, 60) })
  assert.deepEqual(log.done, [{ step: 2, set: { turn: 10, tilt: 40 }, unset: ['off'] }])
  hands.nudge((_from, at) => ({ turn: at.turn + 5 }), { quiet: 20 })
  assert.equal(await hands.leave(), false, 'no hand was down: Escape goes on to what it closes')
  assert.deepEqual(log.done[1], { step: 2, set: { turn: -15, tilt: 40 }, unset: ['off'] })
  hands.nudge((_from, at) => ({ turn: at.turn + 10 }), { quiet: 20 })
  await new Promise((go) => { setTimeout(go) })
  assert.equal(hands.letGo(), null, 'at once, so that it comes before what is pressed next')
  assert.equal(log.done.length, 3)
  await new Promise((go) => { setTimeout(go, 60) })
  assert.equal(log.done.length, 3)
})
test('Escape with a hand down takes back what the hand did, and only that', async () => {
  const { hands, log } = world()
  await hands.take().ready
  hands.move(() => ({ turn: 12, tilt: 30 }))
  assert.equal(await hands.leave(), true)
  assert.deepEqual([log.done, log.rest], [[], [{ move: 'follow' }]])
  // keys, then the hand before they were quiet
  hands.nudge((_from, at) => ({ turn: at.turn + 10 }), { quiet: 20 })
  await new Promise((go) => { setTimeout(go) })
  hands.take()
  hands.move(() => ({ turn: 100, near: 2 }))
  await new Promise((go) => { setTimeout(go, 60) })
  assert.deepEqual(log.done, [], 'no quiet moment ends a hand that is down')
  assert.equal(await hands.leave(), true)
  assert.deepEqual(log.done, [{ step: 2, set: { turn: -10, tilt: 40 }, unset: ['off'] }])
})
test('a slider or a wheel while a hand is down is a part of the same hold', async () => {
  const { hands, log } = world()
  await hands.take().ready
  hands.move(() => ({ turn: 12, tilt: 30 }))
  hands.nudge(() => ({ near: 1.5 }), { quiet: 10 })
  await new Promise((go) => { setTimeout(go, 50) })
  assert.deepEqual(log.done, [])
  await hands.letGo()
  assert.deepEqual(log.done, [{ step: 2, set: { turn: 12, tilt: 30, near: 1.5 }, unset: ['off'] }])
})
test('what is behind follows the hand too', async () => {
  const { hands, log } = world()
  await hands.take().ready
  for (const color of ['#aa0000', '#bb0000', '#cc0000']) hands.move(() => ({ space: { color } }))
  assert.deepEqual(log.hand.map(({ space }) => space.color), ['#aa0000', '#bb0000', '#cc0000'])
  await hands.letGo()
  assert.deepEqual(log.done, [{ step: 2, set: { space: { color: '#cc0000' } }, unset: ['off'] }])
})
test('Next pressed with the hand down: the scene it was on is kept, and the new step is left alone', async () => {
  const { hands, log, at } = world()
  await hands.take().ready
  hands.move(() => ({ turn: 12, tilt: 30 }))
  at.step = 3
  await hands.letGo()
  assert.equal(log.done[0].step, 2)
  assert.deepEqual(log.rest, [])
})
test('the angle is said while the hand turns the scene, not while it moves a color or a light', async () => {
  const { hands } = world()
  await hands.take().ready
  hands.move(() => ({ space: { color: '#2fb25d' } }))
  assert.deepEqual([hands.get().held, hands.get().turning], [true, false])
  drag(hands, -40, 0)
  assert.equal(hands.get().turning, true)
  hands.letGo()
  await hands.take().ready
  hands.move(() => ({ light: { from: 90 } }))
  assert.equal(hands.get().turning, false)
  hands.letGo()
})

test('the dials follow the talk, and only when something moved', () => {
  const { hands } = world()
  let heard = 0
  hands.listen(() => { heard += 1 })
  hands.follow(); hands.follow(); hands.follow()
  assert.equal(heard, 1)
  assert.equal(hands.get().turn, -20)
})
test('a step in 3D whose scene is not up yet: the dials say the angle it comes to, never 2D', () => {
  const at = { lift: { move: 'follow', near: 1.4 }, up: false }
  const scene = { seen: () => (at.up ? { turn: -20, tilt: 40, lens: 0.5, light: LIGHT } : null) }
  const hands = sceneHands({ scene: () => scene, index: () => 1, lift: () => at.lift, start: async () => null, done() {}, rest: () => ({ turn: -14, tilt: 36, lens: 0.5 }) })
  const read = () => { hands.follow(); const { turn, tilt, near } = hands.get(); return [turn, tilt, near] }
  assert.deepEqual(read(), [-14, 36, 1.4])
  at.up = true
  assert.deepEqual(read(), [-20, 40, 1.4], 'and then the one it has')
  at.up = false; at.lift = { off: true }
  assert.deepEqual(read(), [-20, 40, 1.4], 'a step in 2D has none to say')
  assert.equal(hands.get().up, false)
})
test('the stage keeps the screen\'s shape, and nothing stands on anything', () => {
  // the controls are up to 680 px wide (the presenter's own row of buttons, 2D | 3D and the sound among them)
  const CONTROLS = 680
  for (const [width, height] of [[1440, 826], [1920, 1080], [1024, 768], [1280, 600], [768, 1024], [820, 1180], [834, 1194], [900, 700], [1000, 600], [700, 620], [600, 900]]) {
    const { stage, bar, total, strip, tools, panel, ...rest } = sceneLayout({ width, height })
    const at = `${width}x${height}`
    // the window's own shape; an upright window's stage is square where it would else be taken for a phone, which cuts a wide step
    const square = width >= 600 && width < height && stage.width < 600
    assert.ok(Math.abs(stage.width / stage.height - (square ? 1 : width / height)) < 0.03, at)
    const boxes = {
      stage: [stage.left, stage.top, stage.width, stage.height],
      controls: [bar.left + (bar.width - Math.min(CONTROLS, bar.width)) / 2, height - bar.bottom - bar.height, Math.min(CONTROLS, bar.width), bar.height],
      total: [total.left, height - total.bottom - total.height, total.width, total.height],
      strip: [strip.left, height - strip.bottom - strip.height, strip.width, strip.height],
      tools: [tools.left, height - tools.bottom - tools.height, tools.width, tools.height],
      panel: [width - panel.right - panel.width, panel.top, panel.width, panel.height],
    }
    for (const [name, [left, top, wide, tall]] of Object.entries(boxes)) assert.ok(left >= 12 && top >= 12 && left + wide <= width - 12 && top + tall <= height - 12, `${at}: ${name} is on the screen`)
    const names = Object.keys(boxes)
    names.forEach((a, k) => names.slice(k + 1).forEach((b) => {
      const [p, q] = [boxes[a], boxes[b]]
      assert.ok(p[0] + p[2] + 11 <= q[0] || q[0] + q[2] + 11 <= p[0] || p[1] + p[3] + 11 <= q[1] || q[1] + q[3] + 11 <= p[1], `${at}: ${a} and ${b} stand apart`)
    }))
    if (width >= 720) assert.ok(bar.width >= CONTROLS, `${at}: the controls fit`)
    // everything of the Angle tab is 556 px high once it is tight, 754 before
    assert.equal(rest.tight, panel.height < 740, at)
    assert.equal(rest.tiny, panel.height < 560, at)
    assert.equal(rest.snug, panel.height >= 740 && panel.height < 800, at)
  }
})

test('over the stage stands the choice of its shape, and in a video\'s shape the stage is that shape', () => {
  for (const [width, height] of [[1440, 826], [1024, 768], [820, 1180], [700, 620]]) for (const page of [null, { w: 432, h: 768 }, { w: 720, h: 720 }]) {
    const { stage, shapes } = sceneLayout({ width, height }, page), at = `${width}x${height} ${page?.w}`
    assert.ok(shapes.top >= 12 && shapes.top + shapes.height + 7 <= stage.top, `${at}: nothing on anything`)
    if (page) assert.ok(Math.abs(stage.width / stage.height - page.w / page.h) < 0.01, at)
  }
})

test('a scene set by hand is whole at 768x1024, and at 640x800 its buttons stay in sight', () => {
  const at = (width, height) => sceneLayout({ width, height })
  assert.ok(at(768, 1024).snug && !at(768, 1024).tight && !at(1440, 900).snug)
  assert.ok(at(640, 800).held && at(640, 800).tiny && !at(600, 600).held)
  const css = readFileSync(new URL('../web/app/imports/ui/components/presentations/scenes.css', import.meta.url), 'utf8')
  assert.match(css, /\.snug, \.snug \.sb-scene-body \{ gap: 9px; \}/)
  assert.match(css, /\.held footer \{ position: sticky; bottom: -16px;/)
  const editor = readFileSync(new URL('../web/app/imports/ui/components/presentations/SceneEditor.jsx', import.meta.url), 'utf8')
  assert.match(editor, /layout\.held \? ' held' : ''\}\$\{layout\.snug \? ' snug' : ''/)
})

test('the keys go from step to step, past the ones that cannot be chosen', () => {
  const can = (k) => ![2, 3, 6].includes(k), all = () => true
  assert.deepEqual([stepTo(1, 1, can, 7), stepTo(4, -1, can, 7), stepTo(5, 1, can, 7), stepTo(0, -1, all, 7), stepTo(3, 1, all, 7)], [4, 1, 5, 0, 4])
  assert.deepEqual([stepHome(4, can, 7), stepHome(2, can, 7), stepHome(3, can, 7), stepHome(6, can, 7), stepHome(0, () => false, 1)], [4, 1, 4, 5, 0])
})

test('a key takes a slider out of its middle, through it, and never past its ends', () => {
  assert.equal(slid(0, 'ArrowRight'), 0.1)
  assert.equal(slid(0, 'ArrowLeft', true), -0.02)
  assert.equal(slid(-0.1, 'ArrowUp'), 0)
  assert.equal(slid(0.98, 'ArrowRight'), 1)
  assert.equal(slid(0.7, 'Home'), 0)
  assert.equal(slid(0.7, 'Tab'), null)
})

test('on a phone on its side the slate stays readable, with the panel beside it and the controls at the foot', () => {
  for (const [width, height] of [[844, 390], [932, 430], [667, 375], [800, 500]]) {
    const { low, stage, bar, panel, total, strip, tools, tiny } = sceneLayout({ width, height }), at = `${width}x${height}`
    assert.deepEqual([low, total, strip, tools, tiny], [true, null, null, null, true], at)
    // (nor a video's shapes: one chosen before is seen again once the phone stands upright)
    const tall = sceneLayout({ width, height }, { w: 432, h: 768 })
    assert.equal(tall.shapes, null, at); assert.deepEqual(tall.stage, stage, at)
    // half of the screen's width, or all that is left beside the panel; before it was a third
    assert.ok(stage.width >= Math.min(width * 0.5, width - panel.width - 36), `${at}: ${stage.width} wide`)
    assert.ok(panel.height >= height - 104, `${at}: a panel ${panel.height} high`)
    assert.ok(stage.left + stage.width + 11 <= width - panel.right - panel.width, `${at}: beside the panel`)
    const foot = height - bar.bottom - bar.height
    assert.ok(stage.top >= 12 && stage.top + stage.height + 11 <= foot && panel.top + panel.height + 11 <= foot, `${at}: over the controls`)
  }
  // what is not there is said
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/presentations/SceneEditor.jsx', import.meta.url), 'utf8'), /\{low && <p className="sb-scene-hint">Choose and copy steps on a larger screen\.<\/p>\}/)
  for (const [width, height] of [[1440, 826], [1280, 600], [700, 620], [768, 1024]]) assert.equal(sceneLayout({ width, height }).low, false, `${width}x${height}`)
})

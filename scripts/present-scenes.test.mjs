// Scenes on the live stage, in a real browser on the real engine (docs/3d.md): a step seen the way somebody set it, one
// scene gliding into the next also when Next is pressed on the way, the hand on the slate, a space whose words can be
// read, a cut, reduced motion, and the flat picture exactly the slate's own whatever the scene is.
// They need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browserSkip } from './lib/test-skips.mjs'
import { compare, missing, openHarness, reads } from './lib/lift-harness.mjs'
import { contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'
import { FIXTURES } from './lift-fixtures.mjs'
import { inkOver, spaceOf } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let harness = null
before(async () => { if (!skip) harness = await openHarness() }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const shot = async (tab, name) => { const picture = await tab.screenshot(); if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), picture); return picture }
const seen = (name, { timeout = 90000, ...options }, run) => test(name, { skip, timeout }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page(options)
  await reads(tab)
  await tab.evaluate(() => {
    // the talk, with its steps seen like this; and where the camera is
    window.scened = async (name, lifts, options) => { await window.play(name, options); window.player.setLifts(lifts); return true }
    window.cam = () => window.player.scene.seen()
    window.follow = () => { const list = []; let on = true; const each = (at) => { if (!on) return; const now = window.cam(); list.push(!now ? { at, flat: true } : { at, turn: now.turn, tilt: now.tilt, from: now.light.from, high: now.light.high }); requestAnimationFrame(each) }; requestAnimationFrame(each); return () => { on = false; return list } }
    window.wait = (ms) => new Promise((go) => { setTimeout(go, ms) })
  })
  try { await run(tab, t) } finally { await tab.context().close() }
})
const isClear = (options) => !options.backgroundColor || /^(transparent|none)$/i.test(options.backgroundColor) || Number(options.opacity) === 0
const LEFT = { move: 'follow', turn: -32, tilt: 42, light: { from: 180, high: 30 }, set: true }
const BACK = { move: 'follow', turn: 170, tilt: 60, look: 'night', space: { name: 'stars' }, set: true }

seen('a step is seen the way it was set, and one scene glides into the next, also with Next pressed on the way', {}, async (tab, t) => {
  const out = await tab.evaluate(async ([a, b]) => {
    await window.scened('system', [null, a, b, null])
    await window.player.goTo(1); await window.risen()
    const first = window.cam()
    await window.wait(1500) // the next step is made ready while this one is on screen
    const stop = window.follow()
    void window.player.goTo(2)
    await window.wait(600)
    void window.player.goTo(1)
    await window.wait(500)
    await window.player.goTo(2)
    await window.risen()
    const list = stop(), second = window.cam()
    await window.player.goTo(3)
    return { first, second, list, settled: await window.settled() }
  }, [LEFT, BACK])
  assert.ok(Math.abs(out.first.turn + 32) < 0.01 && Math.abs(out.first.tilt - 42) < 0.01, JSON.stringify(out.first))
  assert.ok(Math.abs(out.first.light.from - 180) < 0.5 && Math.abs(out.first.light.high - 30) < 0.5)
  const short = (turn) => turn - 360 * Math.round(turn / 360)
  assert.ok(Math.abs(out.second.turn - 170) < 0.01 && Math.abs(out.second.tilt - 60) < 0.01, JSON.stringify(out.second))
  // no frame jumps: nothing covers more in a millisecond than the whole way does at its fastest
  assert.deepEqual(out.list.filter(({ flat }) => flat).length, 0, 'never by way of the flat picture')
  let most = 0
  for (let k = 1; k < out.list.length; k += 1) { const [a, b] = [out.list[k - 1], out.list[k]]; most = Math.max(most, Math.abs(short(b.turn - a.turn)) / Math.max(8, b.at - a.at), Math.abs(b.tilt - a.tilt) / Math.max(8, b.at - a.at)) }
  t.diagnostic(`${out.list.length} frames, at most ${most.toFixed(2)} degrees in a millisecond`)
  assert.ok(most < 0.6)
  assert.ok(out.settled)
})

seen('Next in the middle of a long glide goes on to the next scene in 3D, never by way of the flat slate', {}, async (tab, t) => {
  for (const [name, options] of [['from flat', {}], ['from another scene', { before: 1 }]]) {
    const out = await tab.evaluate(async ([a, b, long, { before }]) => {
      await window.scened('system', before ? [null, a, { ...b, glide: long }, { ...a, turn: 60 }] : [null, { ...a, glide: long }, b, null])
      if (before) { await window.player.goTo(1); await window.risen(); await window.wait(1500) }
      const on = before ? 2 : 1
      void window.player.goTo(on)
      await window.until(() => window.cam()?.tilt > 12, 9000); await window.wait(900)
      const stop = window.follow(), began = window.cam()
      void window.player.goTo(on + 1)
      await window.wait(200)
      await window.risen()
      const list = stop(), end = window.cam()
      return { began, end, flat: list.filter(({ flat }) => flat).length, least: Math.min(...list.filter(({ flat }) => !flat).map(({ tilt }) => tilt)), frames: list.length }
    }, [LEFT, BACK, { ms: 6000 }, options])
    t.diagnostic(`${name}: ${JSON.stringify(out)}`)
    assert.equal(out.flat, 0, `${name}: the picture dropped to the flat slate`)
    assert.ok(out.least > Math.min(out.began.tilt, out.end.tilt) - 1, `${name}: it leaned back to ${out.least}`)
    assert.ok(Math.abs(out.end.turn - (options.before ? 60 : 170)) < 0.01)
  }
})

seen('a color behind the scene is seen while it is being chosen, and stays when the hand goes on to turn it', {}, async (tab, t) => {
  await tab.evaluate(async (a) => { await window.scened('system', [null, a, null, null]); await window.player.goTo(1); await window.risen(); await window.player.scene.hold(a) }, LEFT)
  const before = await shot(tab, 'scene-color-before')
  const one = await tab.evaluate(async () => { window.player.scene.hand({ space: { color: '#b02020' } }); await window.wait(120); return window.cam().space })
  const after = await shot(tab, 'scene-color-live')
  const two = await tab.evaluate(async () => { window.player.scene.hand({ turn: 10 }); window.player.scene.hand({ near: 1.2 }); await window.wait(120); return window.cam() })
  t.diagnostic(JSON.stringify([one, two]))
  assert.equal(one.top, '#b02020')
  assert.ok((await compare(tab, before, after)).same < 0.7)
  assert.equal(two.space.top, '#b02020')
  assert.ok(Math.abs(two.turn - 10) < 0.01, 'coming closer leaves the turn before it as it was')
})

seen('an angle chosen in the middle of a long glide is gone to at once, from where the camera is', {}, async (tab, t) => {
  for (const before of [false, true]) {
    const out = await tab.evaluate(async ([a, b, more]) => {
      const long = { ...b, glide: { ms: 5000 } }, right = { ...long, turn: 32, tilt: 42 }
      await window.scened('system', more ? [null, a, long, null] : [null, long, null, null])
      const on = more ? 2 : 1
      if (more) { await window.player.goTo(1); await window.risen(); await window.wait(1500) }
      void window.player.goTo(on)
      await window.until(() => window.cam() && Math.abs(window.cam().turn - (more ? -32 : 0)) > 25, 9000)
      const from = window.cam().turn, stop = window.follow(), began = performance.now()
      window.player.setLifts(more ? [null, a, right, null] : [null, right, null, null])
      await window.until(() => Math.abs(window.cam().turn - 32) < 0.01, 9000)
      const took = performance.now() - began
      await window.wait(500)
      return { from, took, list: stop(), end: window.cam(), told: window.events.filter(({ index }) => index === on).map(({ flying }) => flying) }
    }, [LEFT, BACK, before])
    t.diagnostic(`${before ? 'between two scenes' : 'from flat'}: at ${out.from.toFixed(1)}, there after ${Math.round(out.took)} ms, told ${out.told}`)
    assert.ok(out.took < 1700, `${out.took} ms`)
    assert.ok(Math.abs(out.end.turn - 32) < 0.01 && Math.abs(out.end.tilt - 42) < 0.01)
    const short = (turn) => turn - 360 * Math.round(turn / 360)
    let most = 0
    for (let k = 1; k < out.list.length; k += 1) most = Math.max(most, Math.abs(short(out.list[k].turn - out.list[k - 1].turn)) / Math.max(8, out.list[k].at - out.list[k - 1].at))
    assert.ok(most < 0.6, `no jump: ${most}`)
    assert.equal(out.told.at(-1), false, 'whoever waits for the step to be there hears it')
    if (before) assert.deepEqual(out.told, [true, false], 'once')
  }
})

seen('the flat picture is the slate\'s own at both ends, whatever the light and the space are', {}, async (tab, t) => {
  await tab.evaluate(async () => { await window.scened('system', []); await window.player.goTo(1, { instant: true }); await window.wait(900) })
  const flat = await shot(tab, 'scene-flat')
  for (const [k, lift] of [LEFT, BACK, { move: 'rise', turn: 40, tilt: 80, light: { strength: 2, warmth: 1 }, space: { name: 'drafting' } }, { move: 'rise', turn: 90, tilt: 30, light: { strength: 0, warmth: -1 }, space: { gradient: { type: 'linear', colors: ['#ffffff', '#000000'], angle: 180 } } }].entries()) {
    await tab.evaluate(async (l) => { window.player.setLifts([null, l, null, null]); await window.risen() }, lift)
    await tab.waitForTimeout(200)
    const up = await shot(tab, `scene-up-${k}`)
    assert.ok((await compare(tab, flat, up)).same < 0.8)
    await tab.evaluate(async () => { window.player.setLifts([]); await window.settled(); await window.wait(400) })
    const again = await compare(tab, flat, await tab.screenshot(), { near: 3 })
    t.diagnostic(`scene ${k}: ${JSON.stringify(again)}`)
    assert.ok(again.same > 0.9999 && again.far === 0)
  }
})

seen('the hand: the view follows it, the words stay, it lands where it is told, and a flat step rises under it', {}, async (tab, t) => {
  const out = await tab.evaluate(async (a) => {
    await window.scened('system', [null, a, null, null])
    await window.player.goTo(1); await window.risen()
    const { scene } = window.player
    const at = await scene.hold(a)
    const seen = []
    for (let k = 1; k <= 40; k += 1) { scene.hand({ turn: at.turn + k * 2, tilt: at.tilt + k / 2 }); await new Promise((go) => { requestAnimationFrame(go) }); await new Promise((go) => { requestAnimationFrame(go) }); seen.push([scene.seen().turn, scene.seen().tilt]) }
    const flat = window.look().flat
    const next = { ...a, turn: 45, tilt: 62 }
    const began = performance.now()
    scene.rest(next); window.player.setLifts([null, next, null, null])
    await window.until(() => Math.abs(scene.seen().turn - 45) < 0.01 && !window.look().moving)
    const took = performance.now() - began, end = scene.seen()
    // on a flat step: it rises, then the hand has it
    await window.player.goTo(3); await window.settled()
    const raised = await scene.standUp({ move: 'rise' })
    let held = null
    await window.until(() => { if (!held) void scene.hold({}).then((now) => { held ||= now }); return held })
    scene.hand({ turn: 30, tilt: 35 }); await window.wait(120)
    const under = scene.seen()
    scene.rest({ move: 'rise', turn: 30, tilt: 35 })
    await window.until(() => !window.look().moving, 4000); await window.wait(300)
    const stands = scene.seen(), up = window.player.lifted()
    // and let go flat
    await scene.hold({ turn: 30, tilt: 35 }); scene.hand({ turn: 30, tilt: 4 }); scene.rest(null)
    return { at, seen: seen.at(-1), flat, took, end, raised, from: held.tilt, under, stands, up, settled: await window.settled() }
  }, LEFT)
  t.diagnostic(JSON.stringify(out))
  assert.deepEqual(out.seen.map(Math.round), [48, 62])
  assert.equal(out.flat, false)
  assert.ok(Math.abs(out.end.turn - 45) < 0.01 && out.took < 700, `${out.took} ms`)
  assert.ok(out.raised && out.from < 40)
  assert.ok(Math.abs(out.under.turn - 30) < 0.01 && Math.abs(out.stands.tilt - 35) < 0.01 && out.up)
  assert.ok(out.settled)
})

seen('a cut is there in one frame, and a glide takes as long as it was given', {}, async (tab, t) => {
  const out = await tab.evaluate(async ([a, b]) => {
    const time = async (glide) => {
      await window.scened('system', [null, a, { ...b, glide }, null])
      await window.player.goTo(1); await window.risen(); await window.wait(400)
      const stop = window.follow(), began = performance.now()
      await window.player.goTo(2); await window.until(() => !window.look().moving)
      const took = performance.now() - began
      await window.wait(100)
      return { took, turns: new Set(stop().map(({ turn }) => Math.round(turn))).size }
    }
    return { cut: await time({ cut: true }), quick: await time({ ms: 500 }), slow: await time({ ms: 2400, feel: 'swoop' }) }
  }, [LEFT, BACK])
  t.diagnostic(JSON.stringify(out))
  assert.ok(out.cut.turns <= 2 && out.cut.took < 100, 'only where it was and where it is')
  assert.ok(out.quick.took > 400 && out.quick.took < 1100 && out.slow.took > 2200 && out.slow.took < 3200)
})

seen('reduced motion: scenes change with no move, and the hand still turns one', {}, async (tab) => {
  const out = await tab.evaluate(async ([a, b]) => {
    await window.scened('system', [null, a, b, null], { reduced: true })
    await window.player.goTo(1); await window.until(() => window.player.lifted() && !window.look().flat); await window.wait(500)
    const stop = window.follow()
    await window.player.goTo(2); await window.wait(700)
    const turns = [...new Set(stop().map(({ turn }) => Math.round(turn)))]
    const { scene } = window.player
    await scene.hold(b); scene.hand({ turn: 120, tilt: 50 }); await window.wait(80)
    const held = scene.seen()
    scene.rest({ ...b, turn: 100, tilt: 50 }); await window.wait(400)
    const end = scene.seen(), { look: _look, ...own } = b
    scene.rest(own); await window.wait(400)
    const alone = [scene.look(), scene.look(true)]
    scene.rest({ ...own, look: 'drafting' }); await window.wait(400)
    return { turns, held, end, alone, chosen: [scene.look(), scene.look(true)] }
  }, [LEFT, BACK])
  assert.equal(out.turns.length, 2, JSON.stringify(out.turns))
  assert.equal(Math.round(out.held.turn), 120)
  assert.equal(Math.round(out.end.turn), 100)
  // the light a step has while nobody chooses one is known also when somebody has
  assert.equal(out.alone[0], out.alone[1]); assert.deepEqual(out.chosen, ['drafting', out.alone[0]])
})

test('over any one color words read at 4.5 or better, and keep the ink they have where that reads', () => {
  for (let g = 0; g <= 255; g += 5) for (const color of [[g, g, g], [g, 255 - g, 128], [255, g, 0]]) {
    const hex = `#${color.map((v) => v.toString(16).padStart(2, '0')).join('')}`, space = spaceOf({ color: hex })
    for (const ink of ['#111827', '#ffffff', '#b45309', '#94a3b8']) {
      const other = inkOver(ink, space)
      assert.ok(contrast(other ?? ink, hex) >= 4.5, `${ink} on ${hex}`)
      if (contrast(ink, hex) >= 4.5) assert.equal(other, null)
    }
  }
})

seen('words that stand over a space can be read on it, and the slate keeps its own ink', {}, async (tab, t) => {
  let read = 0
  for (const name of ['voyage', 'editorial']) for (const space of [{ name: 'stars' }, { name: 'drafting' }, { name: 'paper' }, { color: '#ffffff' }, { color: '#808080' }]) {
    const out = await tab.evaluate(async ([talk, s]) => {
      const { step } = await window.play(talk)
      const list = []; list[step] = { move: 'rise', space: s, set: true }
      const own = () => [...document.querySelectorAll('.sbp-roll:not([data-lift-words]) svg text')].map((el) => getComputedStyle(el).fill).join()
      const before = own()
      window.player.setLifts(list); await window.player.goTo(step); await window.risen(); await window.wait(300)
      const words = [...document.querySelectorAll('[data-lift-words] text:not([data-lift-edge])')].filter((el) => el.textContent.trim())
      return { same: before === own(), inks: words.map((el) => [el.textContent.trim(), getComputedStyle(el).fill]) }
    }, [name, space])
    await shot(tab, `scene-words-${name}-${space.name || space.color.slice(1)}`)
    assert.ok(out.same, 'nothing is drawn on the slate itself')
    const behind = spaceOf(space)
    const plates = FIXTURES[name]().slate.nodes.filter((node) => !isClear(node.options)).map((node) => String(node.options.text).replace(/\s+/g, ''))
    for (const [words, ink] of out.inks) {
      if (plates.some((text) => text.includes(words.replace(/\s+/g, '')))) continue // on a plate of its own, which keeps its color
      const hex = `#${ink.match(/[\d.]+/g).slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`
      assert.ok(Math.min(contrast(hex, behind.top), contrast(hex, behind.low)) >= 4.5, `${name}: "${words}" in ${hex} over ${JSON.stringify(space)}`)
      read += 1
    }
  }
  t.diagnostic(`${read} lines of words read`)
  assert.ok(read >= 5)
})

seen('in 3D the arrows are the talk\'s own, with nothing in focus too, and the slate never walks its notes with them; with 3D off it does, as before', {}, async (tab) => {
  for (const lift of [true, false]) {
    const out = await tab.evaluate(async (on) => {
      await window.play('system', { lift: on })
      await window.wait(600)
      document.activeElement?.blur?.()
      const event = new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true })
      document.body.dispatchEvent(event)
      return event.defaultPrevented // the slate took it
    }, lift)
    assert.equal(out, !lift, lift ? '3D on' : '3D off')
  }
})

// The engine takes the canvas's new size by itself, a moment after the presenter did, and keeps the zoom it finds: on top of
// the presenter's own frame a flat step stood 1.44 times too large beside the open panel, and too small once it closed.
for (const [name, size, panel, options] of [['a desk', { width: 1440, height: 810 }, 440, {}], ['a tablet held upright', { width: 768, height: 1024 }, 420, {}], ['a desk, with less motion', { width: 1440, height: 810 }, 440, { reduced: true }]]) seen(`a flat step fits the stage while the panel opens and closes and the window changes: ${name}`, size, async (tab, t) => {
  await tab.evaluate(async (more) => {
    const host = document.getElementById('host')
    new ResizeObserver(() => window.player?.resize()).observe(host) // as LiveStage does, before the slate is there
    await window.scened('system', [], more)
    // how the step's notes stand on the stage: the room left at each side, in px, and their share of the width
    window.fits = () => {
      const s = host.getBoundingClientRect(), all = ['queue', 'mail'].map((id) => document.querySelector(`.sbp-canvas g[data-node-id="${id}"]`).getBoundingClientRect())
      const [l, r, u, d] = [Math.min(...all.map((x) => x.left)), Math.max(...all.map((x) => x.right)), Math.min(...all.map((x) => x.top)), Math.max(...all.map((x) => x.bottom))]
      return { room: [l - s.left, s.right - r, u - s.top, s.bottom - d].map((n) => Math.round(n * 10) / 10), share: Math.round((r - l) / s.width * 1000) / 1000, width: Math.round(s.width) }
    }
    window.change = (right) => { host.style.right = `${right}px` }
    await window.player.goTo(2); await window.wait(900)
  }, { ...options, rolls: [0, 6, -4, 0] })
  const wrong = [], told = {}
  /** The same frame at once, later, and as if the step were reached at this size. */
  const same = async (what) => {
    const now = await tab.evaluate(async () => { await window.wait(120); const soon = window.fits(); await window.wait(900); return [soon, window.fits()] })
    const own = await tab.evaluate(async () => { await window.player.goTo(3, { instant: true }); await window.player.goTo(2, { instant: true }); await window.wait(250); return window.fits() })
    told[what] = [now[0], own]
    for (const each of now) if (each.room.some((n, k) => Math.abs(n - own.room[k]) > 1.5)) wrong.push([what, each, own])
    // (a stage as narrow as a phone shows the part of the step it can read)
    if (own.width >= 600 && own.room.some((n) => n < 0)) wrong.push([what, 'cut off', own])
  }
  await same('before')
  await tab.evaluate((w) => window.change(w), panel); await same('the panel opens')
  await tab.evaluate(() => window.change(0)); await same('the panel closes')
  await tab.setViewportSize({ width: Math.round(size.width * 0.7), height: size.height - 110 }); await same('a smaller window')
  await tab.setViewportSize(size); await same('the window as it was')
  // on the way there, while the slate is still turning
  await tab.evaluate(async (w) => { await window.player.goTo(1, { instant: true }); await window.wait(300); void window.player.goTo(2); await window.wait(200); window.change(w); await window.wait(1500) }, panel)
  await same('on the way')
  t.diagnostic(JSON.stringify(told))
  assert.deepEqual(wrong, [])
})

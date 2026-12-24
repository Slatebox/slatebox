// A presentation that goes into 3D, played in a real browser on the real engine: the colors and the change once a step has
// risen, one picture at a time on the way there and back, presses at any moment, reduced motion, everything that can go
// wrong (it plays flat), and what is left behind. The first frame and the words: present-lift-first-frame.test.mjs.
// They need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browserSkip } from './lib/test-skips.mjs'
import { compare, missing, openHarness, reads, sharesOf } from './lib/lift-harness.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let harness = null
before(async () => { if (!skip) harness = await openHarness() }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const shot = async (tab, name) => { const picture = await tab.screenshot(); if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), picture); return picture }
/** A test in a page of its own, on a machine that can draw it. */
const seen = (name, { timeout = 90000, ...options }, run) => test(name, { skip, timeout }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page(options)
  await reads(tab)
  try { await run(tab, t) } finally { await tab.context().close() }
})
const near = (value) => Math.round(value * 10000) / 100

seen('a step that lands flat rises by itself, and the next press takes it back down', {}, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step)
    // the 3D button waits for the picture alone: it is told as the slate sets out, not 1.5 s later when it is there
    await window.until(() => window.lifts.length)
    const told = window.look()
    const up = await window.risen()
    const at = window.look()
    await window.player.goTo(3)
    return { told, up, at, down: await window.settled(), index: window.player.index(), lifts: window.lifts, loads: window.loads }
  })
  t.diagnostic(JSON.stringify(run))
  assert.ok(run.up && run.down)
  assert.equal(run.index, 3)
  assert.equal(run.loads, 1)
  assert.ok(run.told.tilt < run.at.tilt / 2, `told at ${run.told.tilt} of ${run.at.tilt} degrees`)
  assert.deepEqual(run.lifts.map(({ up }) => up), [true, false])
})

for (const look of ['day', 'dusk', 'night', 'paper', 'drafting']) seen(`${look}: a lit note keeps its color, and the step does look different`, {}, async (tab, t) => {
  const { step } = await tab.evaluate((l) => window.play('system', { look: l }), look)
  await tab.evaluate(async (k) => { window.player.setLifts([]); await window.player.goTo(k, { instant: true }) }, step)
  await tab.waitForTimeout(700)
  const flat = await shot(tab, `look-${look}-flat`)
  await tab.evaluate(async ({ l, k }) => { await window.play('system', { look: l }); await window.player.still(k) }, { l: look, k: step })
  await tab.waitForTimeout(400)
  const risen = await shot(tab, `look-${look}-risen`)
  const shares = await sharesOf(tab, risen, ['#fde68a', '#bbf7d0', '#fecaca'])
  const drawn = await compare(tab, flat, risen, { near: 16 })
  t.diagnostic(`lit colors ${shares.map(near)}%, changed ${near(1 - drawn.same)}%`)
  assert.ok(shares.every((share) => share > 0.004), `each lit note's own color is there: ${shares.map(near)}%`)
  assert.ok(1 - drawn.same >= 0.25, `${near(1 - drawn.same)}% of the pixels changed`)
})

seen('each look is a picture of its own', {}, async (tab, t) => {
  const pictures = {}
  for (const look of ['day', 'dusk', 'night', 'paper', 'drafting']) {
    await tab.evaluate(async (l) => { const { step } = await window.play('system', { look: l }); await window.player.still(step) }, look)
    await tab.waitForTimeout(400)
    pictures[look] = await tab.screenshot()
  }
  const apart = {}
  for (const look of ['dusk', 'night', 'paper', 'drafting']) apart[look] = near(1 - (await compare(tab, pictures.day, pictures[look], { near: 2 })).same)
  t.diagnostic(`changed from day, %: ${JSON.stringify(apart)}`)
  assert.ok(Object.values(apart).every((share) => share > 1), `every look differs from day: ${JSON.stringify(apart)}`)
})

for (const [screen, box, least] of [['wide', {}, 0.02], ['phone', { width: 390, height: 844 }, 0.005]]) seen(`${screen}: the camera holds the notes of the step, not the decoration of its style`, box, async (tab, t) => {
  await tab.evaluate(async () => { const { step } = await window.play('voyage'); await window.player.still(step) })
  await tab.waitForTimeout(400)
  // the pink and yellow notes are the only strong colors on Voyage's night
  const strong = await tab.evaluate(async (picture) => {
    const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob())
    const pen = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d')
    pen.drawImage(bitmap, 0, 0)
    const { data } = pen.getImageData(0, 0, bitmap.width, bitmap.height)
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (data[i] - Math.min(data[i + 1], data[i + 2]) > 90) count += 1
    return count / (data.length / 4)
  }, (await shot(tab, `voyage-${screen}-held`)).toString('base64'))
  t.diagnostic(`its filled notes: ${near(strong)}% of the screen`)
  assert.ok(strong > least, `they are large enough to see: ${near(strong)}%`)
})

seen('never two pictures: while the flat canvas is on screen with the 3D one, nothing leans', {}, async (tab, t) => {
  const { frames, ok } = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    const stop = window.record()
    await window.player.goTo(step)
    const up = await window.risen()
    // up, across to the next step in 3D, down, and straight up again from a flat step with its 3D ready
    await window.player.goTo(step + 1)
    await window.player.goTo(step + 2)
    const down = await window.settled()
    await window.player.goTo(step)
    return { ok: up && down && await window.risen(), frames: stop() }
  })
  assert.ok(ok, 'it went up, across, down and up')
  const both = frames.filter((one) => one.flat && one.solid > 0)
  t.diagnostic(`${frames.length} frames, ${both.length} with both pictures`)
  assert.ok(both.length > 0, 'the two are on screen together for a moment')
  assert.deepEqual(both.filter((one) => one.tilt !== 0), [])
  assert.deepEqual(frames.filter((one) => !one.flat && one.solid < 1), [], 'the slate is always on screen')
})

seen('one unbroken move: with its 3D ready, a press goes from the flat step on screen straight up', {}, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step); await window.risen()
    await window.player.goTo(step - 1); await window.settled()
    await window.until(() => false, 1200) // its picture is made ready while nothing moves
    const stop = window.record()
    const from = performance.now()
    const going = window.player.goTo(step)
    await going
    const took = performance.now() - from
    const frames = stop()
    const starts = frames.find((one) => !one.flat)?.at - from
    return { took, starts, frames: frames.length, leans: frames.map((one) => one.tilt), max: window.times.LIFT_MS }
  })
  t.diagnostic(`left the flat picture after ${Math.round(run.starts)} ms, there after ${Math.round(run.took)} ms, ${run.frames} frames`)
  assert.ok(run.starts < 200, `the move starts at once (${Math.round(run.starts)} ms)`)
  assert.ok(run.took < run.max + 600, `${Math.round(run.took)} ms`)
  assert.ok(run.leans.every((tilt, k) => k === 0 || tilt >= run.leans[k - 1] - 1), 'it only ever leans further')
})

seen('a press at any moment: it ends on the step pressed last, flat or in 3D as that step is, and no press is left waiting', { timeout: 400000 }, async (tab, t) => {
  const wrong = await tab.evaluate(async () => {
    const out = []
    const { step, steps, lifts } = await window.play('system')
    const soon = (press, ms) => Promise.race([press.then(() => true), new Promise((r) => { setTimeout(() => r(false), ms) })])
    for (let k = 0; k < 30; k += 1) {
      await window.player.goTo(k % 2 ? step : step - 1, { instant: k % 3 === 0 })
      if (k % 2) await window.until(() => window.player.lifted(), 3000)
      const first = window.player.goTo(k % 2 ? step + 1 : step)
      await window.until(() => false, k * 55)
      const second = window.player.goTo([step - 1, step + 1, steps - 1][k % 3], { instant: k % 5 === 4 })
      const want = [step - 1, step + 1, steps - 1][k % 3]
      if (!await soon(Promise.all([first, second]), 6000)) out.push(`${k}: a press never ended`)
      const right = lifts[want] ? await window.risen() : await window.settled()
      if (window.player.index() !== want) out.push(`${k}: on step ${window.player.index()}, not ${want}`)
      if (!right) out.push(`${k}: step ${want} should be ${lifts[want] ? 'in 3D' : 'flat'}: ${JSON.stringify(window.look())}`)
    }
    return out
  })
  assert.deepEqual(wrong, [])
})

seen('a press in the middle of a move turns it where it is: the slate never jumps', {}, async (tab, t) => {
  const frames = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    const out = []
    for (let k = 0; k < 10; k += 1) {
      await window.player.goTo(k % 2 ? step : step - 1); await (k % 2 ? window.risen() : window.settled())
      await window.until(() => false, 300)
      const stop = window.record()
      const first = window.player.goTo(k % 2 ? step - 1 : step)
      await window.until(() => false, 150 + k * 110)
      const second = window.player.goTo(k % 2 ? step : step - 1)
      await Promise.all([first, second]); await (k % 2 ? window.risen() : window.settled())
      out.push(stop())
    }
    return out
  })
  // a lift or a settle turns at most about .06 of a degree a millisecond; the angle is read to the degree
  const jumps = frames.flatMap((run, k) => run.slice(1).flatMap((one, i) => { const last = run[i]; const turned = Math.abs(one.tilt - last.tilt); return !one.flat && !last.flat && turned > 1 + 0.12 * (one.at - last.at) ? [`${k}: ${last.tilt} to ${one.tilt} in ${Math.round(one.at - last.at)} ms`] : [] }))
  t.diagnostic(`${frames.flat().length} frames, most tilt ${Math.max(...frames.flat().map(({ tilt }) => tilt))}`)
  assert.deepEqual(jumps, [])
})

seen('back on a flat step the canvas is what it was, to the pixel', {}, async (tab) => {
  const { step } = await tab.evaluate(() => window.play('system'))
  await tab.evaluate(async (k) => { await window.player.goTo(k - 1, { instant: true }) }, step)
  await tab.waitForTimeout(700)
  const was = await shot(tab, 'round-trip-before')
  await tab.evaluate(async (k) => { await window.player.goTo(k); await window.risen(); await window.player.goTo(k - 1); await window.settled() }, step)
  await tab.waitForTimeout(700)
  const now = await shot(tab, 'round-trip-after')
  const drawn = await compare(tab, was, now, { near: 0 })
  assert.ok(drawn.same >= 0.9999, JSON.stringify(drawn))
})

for (const calm of [false, true]) seen(calm ? 'calm motion: it fades through the plain ground' : 'reduced motion: nothing travels, it fades through the plain ground', {}, async (tab) => {
  const { frames, up } = await tab.evaluate(async (gentle) => {
    const { step } = await window.play('system', gentle ? { calm: true } : { reduced: true })
    await window.player.goTo(step)
    const stop = window.record()
    const ok = await window.until(() => window.player.lifted() && window.look().tilt > 5)
    await window.until(() => false, 400)
    return { up: ok, frames: stop() }
  }, calm)
  assert.ok(up)
  const leans = [...new Set(frames.map((one) => one.tilt))]
  assert.ok(leans.length <= 2, `it leans in one cut: ${leans}`)
  assert.ok(!frames.some((one) => one.flat && one.solid > 0 && one.tilt > 0), 'the two pictures are never mixed')
})

const FLAT = async (tab, options) => tab.evaluate(async (asked) => {
  const { step } = await window.play('system', asked)
  await window.player.goTo(step)
  await window.until(() => window.lifts.some((one) => one.failed), 8000)
  const first = { ...window.look(), index: window.player.index() }
  await window.player.goTo(step + 1)
  return { first, then: { ...window.look(), index: window.player.index() }, failed: window.lifts.map((one) => one.failed).filter(Boolean), step, views: document.querySelectorAll('[data-lift] canvas').length }
}, options)
const plays = (run) => {
  assert.deepEqual([run.first.flat, run.first.solid, run.first.index], [true, 0, run.step], 'flat, on its step')
  assert.deepEqual([run.then.flat, run.then.solid, run.then.index], [true, 0, run.step + 1], 'the next press works')
}
seen('the 3D files are not there: it plays flat, and says so once', {}, async (tab) => {
  const run = await FLAT(tab, { broken: true })
  plays(run)
  assert.equal(run.failed.length <= 1, true, JSON.stringify(run.failed))
})
seen('no WebGL2: it plays flat, and says so once', { init: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { return /webgl/.test(kind) ? null : get.call(this, kind, ...rest) } } }, async (tab) => {
  const run = await FLAT(tab, {})
  plays(run)
  assert.equal(run.failed.length, 1)
})
seen('the graphics are lost in the middle of the lift: the flat step is there, and the next press works', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step)
    await window.until(() => window.look().tilt > 5)
    document.querySelector('[data-lift] canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
    await window.until(() => window.lifts.some((one) => one.failed), 4000)
    const first = { ...window.look(), index: window.player.index() }
    await window.player.goTo(step + 1)
    return { step, first, then: { ...window.look(), index: window.player.index() } }
  })
  plays(run)
})
seen('not ready in time: the step stays flat, and is not raised late under a presenter who has gone on', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system', { slow: 5000 })
    await window.player.goTo(step)
    await window.until(() => false, 7500)
    return { ...window.look(), lifted: window.player.lifted(), index: window.player.index(), step }
  })
  assert.deepEqual([run.flat, run.lifted, run.index], [true, false, run.step])
})

seen('a flat presentation loads nothing and makes no 3D view; ten talks opened and closed leave none behind', {
  init: () => { window.contexts = []; const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...rest) { const made = get.call(this, kind, ...rest); if (/webgl/.test(kind) && made && !window.contexts.includes(made)) window.contexts.push(made); return made } },
}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const alive = () => window.contexts.filter((one) => !one.isContextLost()).length
    const before = alive()
    await window.play('system', { lift: false })
    await window.player.goTo(1)
    await window.until(() => false, 800)
    const flat = { contexts: alive() - before, layers: document.querySelectorAll('[data-lift]').length }
    await window.play('longWords')
    window.player.setLifts([])
    let most = 0
    for (let k = 0; k < 10; k += 1) {
      const { step } = await window.play('system')
      await window.player.goTo(step)
      await window.risen()
      most = Math.max(most, alive() - before)
    }
    window.player.destroy(); window.player = null
    await window.until(() => false, 300)
    return { flat, most, left: alive() - before, layers: document.querySelectorAll('[data-lift]').length }
  })
  assert.deepEqual(run.flat, { contexts: 0, layers: 0 })
  assert.ok(run.most <= 1, `${run.most} 3D views at once`)
  assert.deepEqual([run.left, run.layers], [0, 0])
})

for (const name of ['system', 'voyage', 'editorial']) seen(`${name}: a step in 3D has its own picture in the PDF, the one on screen, and the PDF has as many pages`, { width: 1920, height: 1080 }, async (tab, t) => {
  const { step } = await tab.evaluate((n) => window.play(n), name)
  // the screen, with nothing of the page's own over the slate
  await tab.addStyleTag({ content: '[data-lift]~div>div:not([data-lift-words]){opacity:0!important}' })
  assert.ok(await tab.evaluate(async (k) => Boolean(await window.player.still(k)), step))
  await tab.waitForTimeout(500)
  const screen = await shot(tab, `still-${name}-screen`)
  const made = await tab.evaluate((n) => window.pages(n), name)
  const flat = await tab.evaluate((n) => window.pages(n, { flat: true }), name)
  assert.equal(made.pages, flat.pages)
  assert.equal(made.left, 0, 'the hidden player is gone')
  assert.notEqual(made.pictures[step], flat.pictures[step])
  const same = await compare(tab, ...[made, flat].map(({ pictures }) => Buffer.from(pictures[0].split(',')[1], 'base64')), { near: 1 })
  assert.ok(same.same >= 0.9999, `a flat step has the page it always had: ${JSON.stringify(same)}`)
  // the page's picture at the size of the screen
  const page = Buffer.from(await tab.evaluate(async (src) => {
    const bitmap = await createImageBitmap(await (await fetch(src)).blob(), { resizeWidth: 1920, resizeHeight: 1080, resizeQuality: 'high' })
    const canvas = new OffscreenCanvas(1920, 1080)
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer())
    let text = ''
    for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(text)
  }, made.pictures[step]), 'base64')
  if (SHOTS) writeFileSync(join(SHOTS, `still-${name}-page.png`), page)
  const drawn = await compare(tab, screen, page)
  t.diagnostic(JSON.stringify(drawn))
  assert.ok(drawn.same >= 0.99, `${near(drawn.same)}% of the page is as on screen`)
})

test('no page failed on the way', { skip }, () => { if (!software()) assert.deepEqual(harness.errors, []) })

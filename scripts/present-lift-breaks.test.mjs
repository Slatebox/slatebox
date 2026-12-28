// A presentation in 3D under rough use, in a real browser on the real engine: keys mashed in the middle of a lift, a window
// that changes size, controls that come and go, a page nobody sees, a talk closed half way, graphics lost, a picture this
// page may not read, lifts nobody sane would write, a slate of 1,000 notes, a phone held upright.
// How it moves when used gently: present-lift-moves.test.mjs. They need a graphics chip, and say so where there is none.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'

const skip = browserSkip(missing)
let harness = null
let big = null
before(async () => { if (!skip) harness = await openHarness() }, { timeout: 180000 })
after(async () => { await harness?.close(); await big?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const seen = (name, { timeout = 90000, from = () => harness, ...options }, run) => test(name, { skip, timeout }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await (await from()).page(options)
  await reads(tab)
  try { await run(tab, t) } finally { await tab.context().close() }
})
const never = (frames, t) => {
  assert.deepEqual(frames.filter((one) => !one.flat && one.solid < 1), [], 'the slate is always on screen')
  const both = frames.filter((one) => one.flat && one.solid > 0 && one.tilt !== 0)
  assert.deepEqual(both, [], 'the flat picture is never seen with a leaning one')
  t.diagnostic(`${frames.length} frames`)
}

seen('forty presses, forward and back, as fast as a key repeats: it ends where the last one says', {}, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step, steps } = await window.play('system')
    await window.player.goTo(step); await window.risen()
    const stop = window.record()
    const all = []
    let at = step
    for (let k = 0; k < 40; k += 1) {
      at = Math.max(0, Math.min(steps - 1, at + (k % 3 === 2 ? -1 : 1) * (k % 11 < 6 ? 1 : -1)))
      all.push(window.player.goTo(at))
      await window.until(() => false, 33)
    }
    all.push(window.player.goTo(step))
    const over = await Promise.race([Promise.all(all).then(() => true), new Promise((r) => { setTimeout(() => r(false), 8000) })])
    const up = await window.risen()
    all.length = 0
    await window.player.goTo(0)
    return { over, up, down: await window.settled(), index: window.player.index(), frames: stop() }
  })
  assert.deepEqual([run.over, run.up, run.down, run.index], [true, true, true, 0])
  never(run.frames, t)
})

for (const [when, ms] of [['going up', 500], ['up', 3000]]) seen(`the window changes size ${when}: the next step in 3D is still reached in 3D, never by way of flat`, {}, async (tab, t) => {
  const { step } = await tab.evaluate(() => window.play('system'))
  await tab.evaluate(async (k) => { await window.player.goTo(k); await window.risen(); await window.player.goTo(k - 1); await window.settled(); await window.until(() => false, 1200) }, step)
  await tab.evaluate(({ k, wait }) => { window.going = window.player.goTo(k); return window.until(() => false, wait) }, { k: step, wait: ms })
  await tab.setViewportSize({ width: 1100, height: 700 })
  await tab.evaluate(() => window.player.resize())
  const run = await tab.evaluate(async (k) => {
    await window.going
    const up = await window.risen()
    await window.until(() => false, 1500)
    const stop = window.record()
    await window.player.goTo(k + 1)
    const across = await window.risen()
    return { up, across, frames: stop(), index: window.player.index() }
  }, step)
  assert.deepEqual([run.up, run.across, run.index], [true, true, step + 1])
  assert.deepEqual(run.frames.filter((one) => one.flat), [], 'it never went flat on the way')
  t.diagnostic(`${run.frames.length} frames`)
})

seen('the editor plays a move again: back on the step before at once and on from there, both in 3D, with nothing flat between', {}, async (tab, t) => {
  const { step } = await tab.evaluate(() => window.play('system'))
  const run = await tab.evaluate(async (k) => {
    await window.player.goTo(k); await window.risen(); await window.player.goTo(k + 1); await window.risen()
    const stop = window.record(), from = performance.now()
    await window.player.scene.jump(k)
    const took = performance.now() - from, back = { index: window.player.index(), up: window.player.lifted() }
    await window.until(() => false, 350)
    await window.player.goTo(k + 1)
    return { took, back, up: await window.risen(), index: window.player.index(), frames: stop() }
  }, step)
  assert.deepEqual(run.back, { index: step, up: true })
  assert.deepEqual([run.up, run.index], [true, step + 1])
  assert.ok(run.took < 700, `${Math.round(run.took)} ms`)
  assert.deepEqual(run.frames.filter((one) => one.flat), [], 'nothing flat')
  t.diagnostic(`${run.frames.length} frames`)
})

seen('the window changes size on the way down: it lands flat, on its step', {}, async (tab, t) => {
  const { step } = await tab.evaluate(() => window.play('system'))
  await tab.evaluate(async (k) => { await window.player.goTo(k + 1); await window.risen(); window.stop = window.record(); window.going = window.player.goTo(k + 2); await window.until(() => false, 500) }, step)
  await tab.setViewportSize({ width: 1000, height: 760 })
  const run = await tab.evaluate(async () => { window.player.resize(); await window.going; const down = await window.settled(); return { down, index: window.player.index(), frames: window.stop() } })
  assert.deepEqual([run.down, run.index], [true, step + 2])
  never(run.frames, t)
})

seen('the page\'s controls come or go before a step rises: it rises all the same', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step)
    window.player.setInset(64)
    const first = await window.risen()
    window.player.setInset(0)
    await window.until(() => false, 600)
    return { first, still: window.player.lifted() }
  })
  assert.deepEqual(run, { first: true, still: true })
})

seen('nobody sees the page for a while: the move is over when they come back, and the next press works', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step); await window.risen(); await window.player.goTo(step - 1); await window.settled(); await window.until(() => false, 1200)
    const going = window.player.goTo(step)
    await window.until(() => window.look().tilt > 5)
    // a hidden page draws no frames
    const real = window.requestAnimationFrame.bind(window)
    const held = []
    window.requestAnimationFrame = (each) => { held.push(each); return 0 }
    await new Promise((r) => setTimeout(r, 4000))
    window.requestAnimationFrame = real
    held.splice(0).forEach((each) => real(each))
    const over = await Promise.race([going.then(() => true), new Promise((r) => { setTimeout(() => r(false), 3000) })])
    const up = await window.risen()
    await window.player.goTo(step + 2)
    return { over, up, down: await window.settled() }
  })
  assert.deepEqual(run, { over: true, up: true, down: true })
})

seen('a talk closed at any moment of a lift leaves nothing behind and says nothing', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const wrong = []
    window.addEventListener('unhandledrejection', (event) => wrong.push(String(event.reason?.message || event.reason)))
    for (const wait of [0, 30, 120, 400, 900, 1600]) {
      const { step } = await window.play('system')
      const going = window.player.goTo(step)
      if (wait > 400) await window.until(() => window.player.lifted())
      await window.until(() => false, wait)
      window.player.destroy()
      window.player = null
      let ended = false
      going.then(() => { ended = true }, (error) => wrong.push(`closed after ${wait}: ${error?.message}`))
      if (!await window.until(() => ended, 4000)) wrong.push(`closed after ${wait}: its press never ended`)
    }
    await window.until(() => false, 1500)
    return { wrong, layers: document.querySelectorAll('[data-lift], [data-lift-words]').length, canvases: document.querySelectorAll('canvas').length }
  })
  assert.deepEqual(run, { wrong: [], layers: 0, canvases: 0 })
})

for (const when of ['before it has risen', 'up', 'on the way down']) seen(`the graphics are lost ${when}: the flat step is there, and the next press works`, {}, async (tab) => {
  const run = await tab.evaluate(async (moment) => {
    const { step } = await window.play('system')
    const lose = () => document.querySelector('[data-lift] canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext()
    if (moment === 'before it has risen') {
      void window.player.goTo(step)
      await window.until(() => document.querySelector('[data-lift] canvas')); lose()
      await window.until(() => false, 2500)
    } else {
      await window.player.goTo(step); await window.risen()
      if (moment === 'on the way down') { void window.player.goTo(step - 1); await window.until(() => window.look().tilt < 20) }
      lose(); await window.until(() => window.look().flat, 3000)
    }
    const first = { ...window.look(), index: window.player.index() }, told = window.lifts.flatMap((one) => one.failed || [])
    await window.player.goTo(step + 1)
    return { first, told, then: { ...window.look(), index: window.player.index() }, step }
  }, when)
  assert.deepEqual([run.first.flat, run.first.solid, run.first.index], [true, 0, when === 'on the way down' ? run.step - 1 : run.step])
  assert.deepEqual(run.told, ['context_lost'])
  assert.deepEqual([run.then.flat, run.then.solid, run.then.index], [true, 0, run.step + 1])
})

seen('a browser that shows no 3D: the talk plays flat to its end, and whoever asks for 3D again is told again', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step, steps } = await window.play('system', { refused: true })
    const failures = () => window.lifts.flatMap((one) => one.failed || [])
    await window.player.goTo(step); await window.until(() => failures().length, 5000)
    const first = failures(), seen = []
    for (let k = step; k < steps; k += 1) { await window.player.goTo(k); await window.until(() => false, 300); seen.push({ ...window.look(), index: window.player.index() }) }
    await window.player.goTo(step)
    window.player.setLifts(Array.from({ length: steps }, (_, k) => (k === step ? { tilt: 30 } : null)))
    await window.until(() => failures().length > 1, 2000)
    return { first, again: failures(), seen, step, loads: window.loads, layers: document.querySelectorAll('[data-lift]').length }
  })
  assert.deepEqual([run.first, run.again, run.loads, run.layers], [['no_webgl'], ['no_webgl', 'no_webgl'], 1, 0])
  run.seen.forEach((at, k) => assert.deepEqual([at.flat, at.solid, at.index], [true, 0, run.step + k]))
})

seen('a picture from a site that lets no other page read it: that step stays flat, the talk goes on', {}, async (tab) => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  const other = createServer((_, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(png) }).listen(0, '127.0.0.1')
  await new Promise((done) => { other.once('listening', done) })
  try {
    const run = await tab.evaluate(async (src) => {
      const { step } = await window.play('pictures', { picture: src })
      await window.player.goTo(step)
      await window.until(() => window.lifts.some((one) => one.late || one.failed), 9000)
      const at = { ...window.look(), index: window.player.index() }
      await window.player.goTo(step + 1)
      return { at, step, lifts: window.lifts, then: window.player.index() }
    }, `http://127.0.0.1:${other.address().port}/p.png`)
    assert.deepEqual([run.at.flat, run.at.solid, run.at.index, run.then], [true, 0, run.step, run.step + 1])
  } finally { other.close() }
})

seen('lifts nobody sane would write play as 3D or flat, and never break the talk', {}, async (tab) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    const out = []
    for (const lift of [{ turn: 1e9, tilt: -1e9, lens: 1e300, spread: -5 }, { tilt: NaN, turn: 'x', lens: null }, { move: 'constructor', look: 'constructor' }, { move: 'nobody-knows', look: 'nobody-knows' }, JSON.parse('{"__proto__":{"move":"hold"},"tilt":1e9}'), { move: 'hold' }, { move: 'layers' }, { move: 'stand', tilt: 60 }, [], 'yes', 7]) {
      window.player.setLifts([null, lift, null, null])
      await window.player.goTo(step - 1); await window.settled()
      await window.player.goTo(step)
      const is = typeof lift === 'object' && !Array.isArray(lift)
      const ok = is ? await window.risen() || window.look().solid === 1 : (await window.until(() => false, 1500), window.look().flat)
      if (!ok) out.push(JSON.stringify(lift) + JSON.stringify(window.look()))
    }
    return { out, clean: ({}).move === undefined }
  })
  assert.deepEqual(run, { out: [], clean: true })
})

seen('somebody who joins in the middle lands on the flat step, which then rises', {}, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const stop = window.record()
    const { step } = await window.play('system', { start: 1 })
    const first = { ...window.look() }
    return { first, up: await window.risen(), step, index: window.player.index(), frames: stop().filter((one) => one.flat || one.solid) }
  })
  assert.equal(run.first.flat, true)
  assert.deepEqual([run.up, run.index], [true, run.step])
  never(run.frames, t)
})

seen('a phone held upright: up, across and down', { width: 390, height: 844, scale: 2 }, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step)
    const stop = window.record()
    const up = await window.risen()
    await window.player.goTo(step + 1); const across = await window.risen()
    await window.player.goTo(step + 2); const down = await window.settled()
    return { up, across, down, frames: stop() }
  })
  assert.deepEqual([run.up, run.across, run.down], [true, true, true])
  never(run.frames, t)
})

seen('its slate was changed while it stood in 3D: the new one is there in 3D at once, with no lift to watch again', {}, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('system')
    await window.player.goTo(step, { instant: true })
    const stop = window.record()
    const there = await window.player.raise()
    await window.until(() => false, 1500)
    const frames = stop(), seen = window.look()
    await window.player.goTo(step + 1)
    return { there, seen, moved: frames.filter((one) => one.solid > 0 && one.moving).length, leaning: frames.filter((one) => one.solid > 0 && one.tilt < 5).length, next: await window.risen(), frames }
  })
  assert.deepEqual([run.there, run.moved, run.leaning, run.next], [true, 0, 0, true])
  assert.ok(run.seen.solid === 1 && !run.seen.flat && run.seen.tilt > 5, JSON.stringify(run.seen))
  never(run.frames, t)
})

seen('1,000 notes: it rises, a press turns it, it settles', { from: async () => (big ||= await openHarness({ big: true })), timeout: 180000 }, async (tab, t) => {
  const run = await tab.evaluate(async () => {
    const { step } = await window.play('notes1000')
    await window.player.goTo(step)
    // more notes than a step has 4 seconds for: it may stay flat the first time, and is ready the next
    const first = await window.until(() => window.player.lifted(), 6000)
    if (!first) { await window.until(() => false, 8000); await window.player.goTo(step - 1); await window.until(() => false, 3000); await window.player.goTo(step) }
    const stop = window.record()
    const up = await window.risen()
    const going = window.player.goTo(step + 1)
    await window.until(() => false, 400)
    await Promise.all([going, window.player.goTo(step + 2)])
    return { up, down: await window.settled(), index: window.player.index(), step, first, told: window.lifts, frames: stop() }
  })
  t.diagnostic(`${run.first ? 'the first time' : 'the second time'}; ${JSON.stringify(run.told)}`)
  assert.deepEqual([run.up, run.down, run.index], [true, true, run.step + 2])
  never(run.frames, t)
})

test('no page failed on the way', { skip }, () => { if (!software()) assert.deepEqual([...harness.errors, ...(big?.errors || [])], []) })

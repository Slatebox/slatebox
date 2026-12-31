// The eight talks full of shapes, looked at in a real browser on the real engine, wide and on a phone:
//   the 3D picture of a step starts as the flat one: every shape, number, sign and road where the canvas has it
//   a line that a step hides leaves nothing behind on the flat step
// The pixels need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { flatOnPhone } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { compare, missing, openHarness } from './lib/lift-harness.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const talks = Object.fromEntries(LIBRARY_TALKS.map(({ slug, build }) => { const talk = build(applyPlanToJSON); return [slug, { ...talk, step: talk.deck.steps.findIndex((step) => step.lift) }] }))
let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks }) }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const keep = (name, picture) => { if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), picture) }
const rest = (tab) => tab.waitForTimeout(700)

const SCREENS = { wide: { width: 1440, height: 810 }, phone: { width: 390, height: 844 } }
for (const [screen, box] of Object.entries(SCREENS)) for (const name of Object.keys(talks)) {
  test(`${name}, ${screen}: the 3D picture starts as the flat one`, { skip, timeout: 60000 }, async (t) => {
    if (software()) return t.skip(software())
    const tab = await harness.page(box)
    try {
      // (the step as it stands before it rises: its 3D is still on its way. Turned to 2D, a phone shows it another way: flatOnPhone.)
      const { step } = await tab.evaluate((n) => window.play(n, { slow: 60000 }), name)
      await tab.evaluate((k) => window.player.goTo(k, { instant: true }), step)
      // the flat step with nothing dimmed: 3D dims with light, once it is on its way
      await tab.addStyleTag({ content: '[data-flat] g[data-node-id], [data-flat] [data-source-node-id]{transition:none!important}' })
      await tab.evaluate(() => { document.body.dataset.flat = ''; document.querySelectorAll('.sbp-canvas g[data-node-id], .sbp-canvas [data-source-node-id]').forEach((el) => { if (el.style.opacity !== '0') el.style.opacity = '1' }) })
      await rest(tab)
      const flat = await tab.screenshot(); keep(`${name}-${screen}-flat`, flat)
      const posed = await tab.evaluate(async ({ name, step }) => { await window.play(name); return Boolean(await window.player.still(step, { flat: true })) }, { name, step })
      assert.ok(posed, 'the step can be shown in 3D')
      await rest(tab)
      await tab.addStyleTag({ content: '[data-lift-words] g[data-node-id]{opacity:1!important}' })
      const start = await tab.screenshot(); keep(`${name}-${screen}-start`, start)
      const drawn = await compare(tab, flat, start)
      t.diagnostic(JSON.stringify(drawn))
      assert.ok(drawn.same >= 0.96, `${(drawn.same * 100).toFixed(2)}% of the pixels are the same`)
      assert.ok(drawn.far < 0.01, `${(drawn.far * 100).toFixed(2)}% are far off`)
    } finally { await tab.context().close() }
  })
}

test('a line a step hides leaves nothing behind on the flat step', { skip, timeout: 60000 }, async () => {
  const tab = await harness.page(SCREENS.wide), name = 'three-plans-one-station'
  try {
    await tab.evaluate((n) => window.play(n), name)
    await tab.evaluate(() => window.player.goTo(1, { instant: true }))
    await rest(tab)
    // The canvas has a band beside each line for the pointer, 24 wide and nearly clear: one of a hidden line was a pale stripe.
    const left = await tab.evaluate(() => { const shown = (el) => { for (let at = el; at && at.nodeType === 1; at = at.parentElement) { const { display, opacity, visibility } = getComputedStyle(at); if (display === 'none' || visibility === 'hidden' || Number(opacity) === 0) return false } return true }; const bands = [...document.querySelectorAll('.sbp-canvas [connectortype="hitarea"]')]; return { bands: bands.length, shown: bands.filter(shown).length } })
    assert.ok(left.bands > 0, 'the canvas has such bands')
    assert.equal(left.shown, 0)
  } finally { await tab.context().close() }
})

test('flat on a phone, the camera goes along a drawing too wide to be read, without the words it would cut, and comes back to them', { skip, timeout: 60000 }, async () => {
  const tab = await harness.page(SCREENS.phone), name = 'forty-seven-minutes', step = talks[name].deck.steps.findIndex(({ id }) => id === 'stack'), words = talks[name].deck.steps[step].own[0]
  // the last thing of the drawing, at its right end, and the step's words: where they are on the screen, and how strong
  const now = () => tab.evaluate((id) => {
    const at = (key) => { const el = document.querySelector(`.sbp-canvas g[data-node-id="${key}"]`), { left, right } = el.getBoundingClientRect(); return { left, right, seen: Number(getComputedStyle(el).opacity) } }
    const cards = [...document.querySelectorAll('.sbp-canvas g[data-node-id]')].filter((el) => Number(getComputedStyle(el).opacity) > 0.9).map((el) => el.getBoundingClientRect().right)
    return { words: at(id), end: Math.max(...cards) }
  }, words)
  try {
    await tab.evaluate((n) => window.play(n, { lift: false }), name)
    await tab.evaluate((k) => window.player.goTo(k, { instant: true }), step)
    await rest(tab)
    const first = await now()
    assert.ok(first.words.left >= 0 && first.words.right <= 390 && first.words.seen === 1, `the words are read first: ${JSON.stringify(first)}`)
    assert.ok(first.end > 400, 'the drawing goes on past the edge')
    await tab.waitForTimeout(4100)
    const far = await now()
    assert.ok(far.end <= 391, `its other end is on the screen: ${far.end}`)
    assert.equal(far.words.seen, 0, 'no words cut by the edge')
    await tab.waitForTimeout(3600)
    const back = await now()
    assert.ok(Math.abs(back.words.left - first.words.left) < 1 && back.words.seen === 1, `back at the words: ${JSON.stringify(back)}`)
    // on to another step while the camera is on its way: it does not come back to this one
    await tab.evaluate((k) => window.player.goTo(k, { instant: true }), step)
    await tab.waitForTimeout(2600)
    await tab.evaluate((k) => window.player.goTo(k, { instant: true }), step - 1)
    await rest(tab)
    const other = await tab.evaluate(() => window.player.index()), before = await tab.screenshot()
    await tab.waitForTimeout(3500)
    assert.equal(other, step - 1)
    assert.ok((await compare(tab, before, await tab.screenshot())).same > 0.999, 'the next step stands still')
    // with reduced motion it stands there whole
    await tab.evaluate((n) => window.play(n, { lift: false, reduced: true }), name)
    await tab.evaluate((k) => window.player.goTo(k, { instant: true }), step)
    await rest(tab)
    const still = await now()
    assert.ok(still.end <= 391 && still.words.seen === 1, `whole, with its words: ${JSON.stringify(still)}`)
    await tab.waitForTimeout(3000)
    assert.deepEqual(await now(), still)
  } finally { await tab.context().close() }
})

test('flat on a phone and playing by itself, every step shows both ends of its drawing in its own time, or stands there whole', { skip, timeout: 170000 }, async (t) => {
  const slides = [], kept = []
  await Promise.all(Object.entries(talks).map(async ([name, { slate, deck }]) => {
    const { boxes } = slateNoteBoxes(slate.nodes), wide = deck.steps.flatMap((step, k) => (flatOnPhone(step, boxes).phone?.across ? [k] : []))
    if (!wide.length) return
    const tab = await harness.page(SCREENS.phone)
    try {
      for (const k of wide) {
        const step = deck.steps[k], drawing = step.nodeIds.filter((id) => !step.own.includes(id) && !step.hide.includes(id))
        await tab.evaluate((n) => window.play(n, { lift: false }), name)
        if (k) await tab.evaluate((at) => window.player.goTo(at, { instant: true }), k - 1)
        const seen = await tab.evaluate(async ({ k, time, drawing, words }) => {
          const els = drawing.map((id) => document.querySelector(`.sbp-canvas g[data-node-id="${id}"]`)).filter(Boolean), said = document.querySelector(`.sbp-canvas g[data-node-id="${words}"]`)
          const began = performance.now(), out = { left: -Infinity, right: Infinity, cut: 0, moved: 0, whole: false, there: null, read: 0 }
          let last = null, at = began
          void window.player.goTo(k, { time })
          while (performance.now() - began < time - 60) {
            await new Promise((done) => requestAnimationFrame(done))
            const now = performance.now(), flying = window.events.at(-1)
            if (flying.index !== k || flying.flying) { at = now; continue }
            const rects = els.map((el) => el.getBoundingClientRect()), left = Math.min(...rects.map((r) => r.left)), right = Math.max(...rects.map((r) => r.right)), box = said.getBoundingClientRect(), strong = Number(getComputedStyle(said).opacity)
            out.left = Math.max(out.left, left); if (right < out.right - 0.5) { out.right = right; out.there = time - (now - began) }
            if (left > -4 && right < 394) out.whole = true
            if (strong > 0.5) out.read += now - at
            if (strong > 0.3 && box.left < -1) out.cut += 1
            if (last !== null && now > at) out.moved = Math.max(out.moved, Math.abs(left - last.left) / 390 / ((now - last.now) / 1000))
            if (last === null || now - last.now > 200) last = { left, now }
            at = now
          }
          return out
        }, { k, time: step.duration, drawing, words: step.own.at(-1) })
        const tag = `${name} ${step.id}: ${JSON.stringify(seen)}`
        kept.push(tag)
        assert.ok(seen.left > -4, `its left end is seen, ${tag}`)
        assert.ok(seen.right < 394, `and its right end, ${tag}`)
        assert.equal(seen.cut, 0, `no words cut by the edge, ${tag}`)
        assert.ok(seen.moved < 0.3, `and calmly, ${tag}`)
        if (!seen.whole) { slides.push(tag); assert.ok(seen.there > 1000, `there well before the step is over, ${tag}`) }
      }
    } finally { await tab.context().close() }
  }))
  for (const line of kept) t.diagnostic(line)
  assert.ok(kept.length > 10 && slides.length && slides.length < kept.length, `${slides.length} of ${kept.length} steps have the time for it`)
  // stopped on the way, the camera comes back to the words
  const name = 'one-door-sticks', { deck } = talks[name], k = deck.steps.findIndex(({ id }) => id === 'hall'), tab = await harness.page(SCREENS.phone)
  try {
    await tab.evaluate((n) => window.play(n, { lift: false }), name)
    await tab.evaluate(({ k, time }) => window.player.goTo(k, { time }), { k, time: deck.steps[k].duration })
    await tab.waitForTimeout(4500)
    const words = () => tab.evaluate((id) => { const el = document.querySelector(`.sbp-canvas g[data-node-id="${id}"]`); return [Math.round(el.getBoundingClientRect().left), Number(getComputedStyle(el).opacity)] }, deck.steps[k].own.at(-1))
    assert.equal((await words())[1], 0, 'the words went when the edge came to them')
    await tab.evaluate(() => window.player.byHand())
    await tab.waitForTimeout(2600)
    const [left, strong] = await words()
    assert.ok(left > 0 && strong === 1, `${left} ${strong}`)
  } finally { await tab.context().close() }
})

test('no page failed on the way', { skip }, () => { if (!software()) assert.deepEqual(harness.errors, []) })

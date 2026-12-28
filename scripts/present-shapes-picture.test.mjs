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

test('no page failed on the way', { skip }, () => { if (!software()) assert.deepEqual(harness.errors, []) })

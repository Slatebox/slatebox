// A presentation that goes into 3D, looked at in a real browser on the real engine:
//   1  the 3D picture starts as the flat one, so nobody sees one replace the other
//   6  a step's words stay on the same pixels while the slate rises behind them and goes flat again
// How it moves, what a press does in the middle of it and what happens where it cannot run: present-lift-moves.test.mjs.
// The pixels need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { browserSkip } from './lib/test-skips.mjs'
import { compare, missing, openHarness } from './lib/lift-harness.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
let harness = null
before(async () => { if (!skip) harness = await openHarness() }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const keep = (name, picture) => { if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), picture) }
const shot = async (tab, name) => { const picture = await tab.screenshot(); keep(name, picture); return picture }
const rest = (tab) => tab.waitForTimeout(700)

const SCREENS = { wide: { width: 1440, height: 810 }, phone: { width: 390, height: 844 } }
const NAMES = ['system', 'board', 'roadmap', 'part', 'longWords', 'pictures', 'gradient', 'stage', 'editorial', 'voyage']

for (const [screen, box] of Object.entries(SCREENS)) for (const name of NAMES) {
  test(`${name}, ${screen}: the 3D picture starts as the flat one`, { skip, timeout: 60000 }, async (t) => {
    if (software()) return t.skip(software())
    const tab = await harness.page(box)
    try {
      const { step } = await tab.evaluate((n) => window.play(n), name)
      // the flat step with nothing dimmed: 3D dims with light, once it is on its way
      await tab.evaluate(async (k) => { window.player.setLifts([]); await window.player.goTo(k, { instant: true }) }, step)
      await tab.addStyleTag({ content: '[data-flat] g[data-node-id], [data-flat] [data-source-node-id]{transition:none!important}' })
      await tab.evaluate(() => { document.body.dataset.flat = ''; document.querySelectorAll('.sbp-canvas g[data-node-id], .sbp-canvas [data-source-node-id]').forEach((el) => { if (el.style.opacity !== '0') el.style.opacity = '1' }) })
      await rest(tab)
      const flat = await shot(tab, `${name}-${screen}-flat`)
      const posed = await tab.evaluate(async ({ name, step }) => {
        await window.play(name)
        const layer = await window.player.still(step, { flat: true })
        return Boolean(layer)
      }, { name, step })
      assert.ok(posed, 'the step can be shown in 3D')
      await rest(tab)
      // nothing dimmed here either: a phone dims the words it cuts, on the flat step and over the 3D one
      await tab.addStyleTag({ content: '[data-lift-words] g[data-node-id]{opacity:1!important}' })
      const start = await shot(tab, `${name}-${screen}-start`)
      if (SHOTS) { await tab.evaluate((k) => window.player.still(k), step); await rest(tab); await shot(tab, `${name}-${screen}-risen`) }
      const drawn = await compare(tab, flat, start)
      t.diagnostic(JSON.stringify(drawn))
      assert.ok(drawn.same >= 0.96, `${(drawn.same * 100).toFixed(2)}% of the pixels are the same`)
      assert.ok(drawn.far < 0.01, `${(drawn.far * 100).toFixed(2)}% are far off`)
    } finally { await tab.context().close() }
  })
}

for (const name of ['stage', 'editorial', 'voyage']) for (const [screen, box] of Object.entries(SCREENS)) {
  test(`${name}, ${screen}: the words stay on the same pixels`, { skip, timeout: 60000 }, async (t) => {
    if (software()) return t.skip(software())
    const tab = await harness.page({ ...box, scale: 2 })
    try {
      const { step } = await tab.evaluate((n) => window.play(n), name)
      // only the words, on black: the canvas's own, then the ones over the 3D view
      const words = await tab.evaluate(async (k) => {
        window.player.setLifts([])
        await window.player.goTo(k, { instant: true })
        const slate = document.querySelector('.sbp-host').sbpSlate
        const roles = new Set(['kicker', 'caption', 'headline', 'title', 'subtitle', 'number', 'quote', 'attribution', 'label', 'cta', 'underline', 'quoteMark', 'brace'])
        const shown = slate.nodes.allNodes.filter((node) => roles.has(node.options.styleRole) && node.svgGroup.node.style.opacity !== '0').map((node) => String(node.options.id))
        window.only = (root) => root.querySelectorAll('g[data-node-id], [data-source-node-id]').forEach((el) => { el.style.transition = 'none'; if (!shown.includes(el.getAttribute('data-node-id'))) el.style.visibility = 'hidden' })
        window.only(document.querySelector('.sbp-canvas'))
        return shown
      }, step)
      assert.ok(words.length > 0, 'the step has words of its own')
      const black = await tab.addStyleTag({ content: '.sbp-host,.sbp-canvas,.sbp-canvas svg{background:#000!important}[data-lift],[data-lift]~div:not(:has([data-lift-words])){opacity:0!important}' })
      await rest(tab)
      const before = await shot(tab, `${name}-${screen}-words-before`)
      await black.evaluate((el) => el.remove())
      const during = await tab.evaluate(async ({ name, step }) => { await window.play(name); return Boolean(await window.player.still(step)) }, { name, step })
      assert.ok(during)
      await tab.addStyleTag({ content: '.sbp-host,.sbp-canvas,.sbp-canvas svg{background:#000!important}[data-lift]{opacity:0!important}[data-lift]~div>div:not([data-lift-words]){opacity:0!important}' })
      await rest(tab)
      const lifted = await shot(tab, `${name}-${screen}-words-lifted`)
      const drawn = await compare(tab, before, lifted, { near: 2, far: 24 })
      t.diagnostic(JSON.stringify(drawn))
      assert.ok(drawn.same >= 0.9999 && drawn.far === 0, `the words are drawn as they were: ${JSON.stringify(drawn)}`)
    } finally { await tab.context().close() }
  })
}

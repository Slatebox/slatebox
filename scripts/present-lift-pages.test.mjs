// The pages of a PDF, a PowerPoint and slides for another tool, of a talk with every step in 3D: each page is the step as the
// screen has it, its notes with it, however the camera leans (a style's camera rolls: presentationStyles.mjs rollMax).
// They need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { FIXTURES } from './lift-fixtures.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const talks = Object.fromEntries(['voyage', 'editorial', 'system'].map((name) => {
  const { slate, deck } = FIXTURES[name]()
  return [name, { slate, deck: { ...deck, steps: deck.steps.map((step) => ({ ...step, lift: step.lift || {} })) }, step: 0 }]
}))
const leans = ({ deck }) => deck.steps.filter((step) => step.camera?.roll).length
let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks }) }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const SCREEN = { width: 1920, height: 1080 } // (a page's own stage: liftStills.mjs)

test('these talks have steps whose camera leans, and steps whose camera is level', () => {
  assert.ok(leans(talks.voyage) >= 2); assert.ok(leans(talks.editorial) >= 1); assert.equal(leans(talks.system), 0)
})

/** How much of a page is as the step is on one of these screens, point by point, at the screen's size; and the page at that size. */
const alike = (tab, page, screens) => tab.evaluate(async ([src, shown]) => {
  const read = async (address) => {
    const drawn = await createImageBitmap(await (await fetch(address)).blob(), { resizeWidth: 1920, resizeHeight: 1080, resizeQuality: 'high' }), canvas = new OffscreenCanvas(1920, 1080), ink = canvas.getContext('2d')
    ink.drawImage(drawn, 0, 0)
    return ink.getImageData(0, 0, 1920, 1080).data
  }
  const [mine, ...theirs] = await Promise.all([src, ...shown.map((each) => `data:image/png;base64,${each}`)].map(read))
  let same = 0
  for (let i = 0; i < mine.length; i += 4) if (theirs.some((data) => [0, 1, 2].every((c) => Math.abs(data[i + c] - mine[i + c]) <= 8))) same += 1
  return (same * 4) / mine.length
}, [page, screens.map((each) => each.toString('base64'))])

// A page has the notes as a talk without motion has them (none held up), and its words lean with the camera as in one with
// motion: each point of it is the step's in one of the two. A page with no notes is neither.
for (const name of Object.keys(talks)) test(`${name}: every page is its step as on screen, the notes with the words`, { skip, timeout: 180000 }, async (t) => {
  if (software()) return t.skip(software())
  const tab = await harness.page(SCREEN)
  try {
    await reads(tab)
    await tab.addStyleTag({ content: '[data-lift]~div>div:not([data-lift-words]){opacity:0!important}' }) // (nothing of the page's own over the slate)
    const { steps } = talks[name].deck, screens = steps.map(() => [])
    for (const reduced of [false, true]) {
      await tab.evaluate(([n, calm]) => window.play(n, { reduced: calm }), [name, reduced])
      for (const k of steps.keys()) {
        assert.ok(await tab.evaluate(async (index) => Boolean(await window.player.still(index)), k), `step ${k + 1} goes into 3D`)
        await tab.waitForTimeout(400)
        screens[k].push(await tab.screenshot())
        if (SHOTS) writeFileSync(join(SHOTS, `pages-${name}-${k}-${reduced ? 'calm' : 'screen'}.png`), screens[k].at(-1))
      }
    }
    const { pictures } = await tab.evaluate((n) => window.pages(n), name)
    assert.equal(pictures.length, steps.length)
    const off = []
    for (const [k, picture] of pictures.entries()) {
      if (SHOTS) writeFileSync(join(SHOTS, `pages-${name}-${k}-page.png`), Buffer.from(picture.split(',')[1], 'base64'))
      const same = await alike(tab, picture, screens[k])
      t.diagnostic(`page ${k + 1}, camera at ${Math.round((steps[k].camera?.roll || 0) * 10) / 10} degrees: ${(same * 100).toFixed(2)}% as on screen`)
      if (same < 0.98) off.push(`page ${k + 1} (${(same * 100).toFixed(1)}%)`)
    }
    assert.deepEqual(off, [], 'pages that are not their step')
  } finally { await tab.context().close() }
})

test('no page failed on the way', { skip }, () => { if (!software()) assert.deepEqual(harness.errors, []) })

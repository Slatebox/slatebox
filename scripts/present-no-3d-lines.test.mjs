// A presentation with a step in 3D, played where there is no 3D (a browser without WebGL, a server that turned it off): the lines of the
// notes a step hides go with them there too, as they do in 3D. A presentation without a step in 3D plays as it always did.
// Real engine and presenter in Chromium. present-lift-moves.test.mjs has how 3D moves; the middle case here needs a graphics chip.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness, reads } from './lib/lift-harness.mjs'
import { doc, note, plain } from './lift-fixtures.mjs'

const skip = browserSkip(missing)
const slate = () => doc([note('gate', 'Gate', 0, 0, 240, 120), note('stair', 'Stair', 400, 0, 240, 120, {}, 'gate'), note('train', 'Train', 800, 0, 240, 120, {}, 'stair')])
const talk = (lift) => {
  const made = plain(slate(), [{ nodeIds: ['gate', 'stair', 'train'], narrative: 'All', duration: 3000 }, { nodeIds: ['gate', 'stair', 'train'], narrative: 'Up', duration: 3000, ...(lift && { lift: {} }) }, { nodeIds: ['gate', 'stair'], narrative: 'Two', duration: 3000 }])
  made.deck.steps[2].hide = ['train']
  return { ...made, step: 1 }
}
let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks: { risen: talk(true), flat: talk(false) } }) }, { timeout: 180000 })
after(async () => { await harness?.close() })

/** On the last step, which hides the train: whether each line is there, by the note it goes to, and the band beside it that a pointer hits. */
const lines = async (name, how) => {
  const tab = await harness.page()
  await reads(tab)
  const seen = await tab.evaluate(async ([deck, options]) => {
    await window.play(deck, options)
    await window.player.goTo(1, { instant: true })
    if (options.up) await window.risen()
    await window.player.goTo(2)
    if (options.up) await window.settled()
    const there = (el) => { for (let at = el; at && at.id !== 'host'; at = at.parentElement) { const { opacity, display } = getComputedStyle(at); if (display === 'none' || Number(opacity) < 0.02) return false } return true }
    await window.until(() => false, 1500)
    return Object.fromEntries(['stair', 'train'].map((id) => [id, [...document.querySelectorAll(`#host [data-target-node-id="${id}"]`)].some(there)]))
  }, [name, how])
  await tab.context().close()
  return seen
}

test('no 3D here: the line to a note the step hides goes with it, the others stay', { skip, timeout: 90000 }, async () => {
  assert.deepEqual(await lines('risen', { lift: false }), { stair: true, train: false })
  assert.deepEqual(harness.errors, [])
})

test('3D here: the same', { skip, timeout: 90000 }, async (t) => {
  if (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer) return t.skip(browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`))
  assert.deepEqual(await lines('risen', { up: true }), { stair: true, train: false })
})

test('a presentation without a step in 3D plays as it always did, with 3D here and without', { skip, timeout: 90000 }, async () => {
  assert.deepEqual([await lines('flat', { lift: false }), await lines('flat', {})], [{ stair: true, train: true }, { stair: true, train: true }])
})

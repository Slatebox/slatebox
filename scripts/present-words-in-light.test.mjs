// The words of a step can be read in every light of the 3D view, over the slate's own ground (docs/3d.md): measured on the
// letters themselves, against what the picture has behind them, in the talks of the library and on slates of other colors.
// And what liftMoves.mjs says a look leaves of that ground is what the engine draws.
// The pictures need a graphics chip: on a machine without one these say so and are skipped (SUITE_REQUIRE_BROWSER=1: fail).
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'
import { edgeIn, groundIn, inkIn } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'
import { doc, note, plain } from './lift-fixtures.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, openHarness } from './lib/lift-harness.mjs'

const skip = browserSkip(missing)
const SHOTS = process.env.LIFT_SHOTS
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const LOOKS = ['day', 'dusk', 'night', 'paper', 'drafting']
const SLATES = { beige: ['#f3eadd', '#3d2b24', false], white: ['#ffffff', '#111827', false], pink: ['#f6b4c4', '#6b0f1e', false], green: ['#12211b', '#ffffff', true] }

test('over what a look leaves of the ground, words read: where the light does not fall as they do on the slate, or at 4.5', () => {
  for (const look of LOOKS.slice(1)) for (const [surface, , dark] of Object.values(SLATES)) {
    const ground = groundIn(look, surface, dark)
    assert.ok(contrast(ground.high, '#000000') > contrast(ground.low, '#000000'), `${look} on ${surface}`)
    for (const ink of ['#111827', '#ffffff', '#3d2b24', '#6b0f1e', '#c2472a', '#e0b040']) {
      const own = contrast(ink, surface), other = inkIn(ink, ground, surface)
      if (own < 4.5) continue // not to be read on the slate itself
      const [low, high] = [ground.low, ground.high].map((color) => contrast(other ?? ink, color))
      // (on a middle tone the one that reads in the light and out of it, and its edge carries it)
      assert.ok(low >= 4.5 || (other ? Math.min(low, high) >= 3 : low >= own * 0.75), `${ink} on ${surface}, ${look}: ${other}`)
      if (contrast(ink, ground.low) >= 4.5) assert.equal(other, null, 'ink that reads is kept')
      assert.ok(contrast(edgeIn(other ?? ink, ground), other ?? ink) >= 4.4, `the edge of ${other ?? ink} on ${surface}, ${look}`)
    }
  }
  assert.equal(groundIn('day', '#ffffff'), null); assert.equal(groundIn('night', 'transparent'), null)
})

// ---- the pictures ----------------------------------------------------------------------------------------------------

/** A slate with a title that has no fill of its own, and three notes. */
const small = (surface, ink) => {
  const nodes = [note('t', 'What changes in the spring', 0, -230, 1000, 120, { backgroundColor: 'transparent', foregroundColor: ink, fontSize: 54 }),
    note('a', 'Now', 0, 0, 280, 160, { backgroundColor: '#8a8f98' }), note('b', 'Next', 360, 0, 280, 160, { backgroundColor: '#5b6470', foregroundColor: '#ffffff' }, 'a'), note('c', 'Later', 720, 0, 280, 160, { backgroundColor: '#d9dce1' }, 'b')]
  const ids = nodes.map(({ options }) => options.id), step = (narrative) => ({ nodeIds: ids, narrative, duration: 3000 })
  const { slate, deck } = plain(doc(nodes, { backgroundColor: surface }), [step('One'), step('Two'), step('Three')])
  return { slate, deck: { ...deck, steps: deck.steps.map((each) => ({ ...each, own: ['t'] })) }, step: 1 }
}
const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const talks = Object.fromEntries([
  ...LIBRARY_TALKS.map(({ slug, build }) => [slug, { ...build(applyPlanToJSON), step: 1 }]),
  ...Object.entries(SLATES).map(([name, [surface, ink]]) => [name, small(surface, ink)]),
])
let harness = null
before(async () => { if (!skip) harness = await openHarness({ talks }) }, { timeout: 180000 })
after(async () => { await harness?.close() })
const software = () => (/swiftshader|llvmpipe|software/i.test(harness.renderer) || !harness.renderer ? browserSkip(`this browser has no graphics chip (${harness.renderer || 'no WebGL2'})`) : false)
const SCREENS = { wide: { width: 1440, height: 810 }, full: { width: 1920, height: 1080 }, phone: { width: 390, height: 844 } }

/** Each line of the step's words: how its letters stand out from what the picture has behind them (the middle of them, and the worst tenth). */
async function read(tab, name) {
  const lines = await tab.evaluate(() => {
    window.wordStyle?.remove(); window.wordStyle = document.head.appendChild(document.createElement('style'))
    return [...document.querySelectorAll('[data-lift-words] text:not([data-lift-edge])')].filter((el) => el.textContent.trim()).map((el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); let shown = 1; for (let at = el; at?.style; at = at.parentElement) shown *= Number(getComputedStyle(at).opacity); return { words: el.textContent.trim(), box: [left, top, right, bottom], shown } }).filter(({ shown }) => shown > 0.6)
  })
  const as = async (css) => { await tab.evaluate((text) => { window.wordStyle.textContent = text }, css); await tab.waitForTimeout(80); return (await tab.screenshot()).toString('base64') }
  const own = '[data-lift-words] text:not([data-lift-edge]), [data-lift-words] text:not([data-lift-edge]) tspan'
  const shown = await as(''), behind = await as(`${own}{fill:none!important;stroke:none!important}`), letters = await as(`${own}{fill:#ff00ff!important;stroke:none!important}`)
  await as('')
  if (SHOTS) writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(shown, 'base64'))
  return tab.evaluate(async ({ pictures, list }) => {
    const [a, b, c] = await Promise.all(pictures.map(async (picture) => {
      const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob()), canvas = new OffscreenCanvas(bitmap.width, bitmap.height), pen = canvas.getContext('2d')
      pen.drawImage(bitmap, 0, 0); return pen.getImageData(0, 0, bitmap.width, bitmap.height)
    }))
    const light = ({ data }, i) => [0.2126, 0.7152, 0.0722].reduce((sum, part, k) => { const v = data[i + k] / 255; return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) }, 0)
    return list.flatMap(({ words, box: [left, top, right, bottom] }) => {
      const found = []
      for (let y = Math.max(0, Math.floor(top)); y < Math.min(c.height, bottom); y += 1) for (let x = Math.max(0, Math.floor(left)); x < Math.min(c.width, right); x += 1) {
        const i = (y * c.width + x) * 4
        if (c.data[i] < 235 || c.data[i + 1] > 20 || c.data[i + 2] < 235) continue
        const [one, two] = [light(a, i), light(b, i)]; found.push((Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05))
      }
      found.sort((x, y) => x - y)
      return found.length < 25 ? [] : [{ words: words.slice(0, 40), half: found[found.length >> 1], worst: found[Math.floor(found.length / 10)] }]
    })
  }, { pictures: [shown, behind, letters], list: lines })
}
/** A step in this light, as it stands. One talk is played once: its lights are set one after another, as with the panel open. */
const scened = (tab, name, step, lift) => tab.evaluate(async ([talk, at, scene]) => {
  if (window.talkPlayed !== talk) { await window.play(talk, { calm: true }); window.talkPlayed = talk }
  await window.player.goTo(0, { instant: true })
  const list = []; list[at] = scene; window.player.setLifts(list)
  await window.player.goTo(at)
  for (let k = 0; k < 200 && !(window.player.scene?.seen?.()); k += 1) await new Promise((go) => { setTimeout(go, 50) })
  await new Promise((go) => { setTimeout(go, 1200) })
}, [name, step, lift])
const picture = (name, run) => test(name, { skip, timeout: 420000 }, async (t) => { if (software()) return t.skip(software()); return run(t) })

for (const [screen, box] of Object.entries(SCREENS)) picture(`the words of a step read in every light, over the slate's own ground: ${screen}`, async (t) => {
  const tab = await harness.page(box), weak = []
  let lines = 0
  try {
    for (const [name, step, lifts] of [
      ['murmur-one', 2, LOOKS.map((look) => ({ move: 'rise', look, set: true }))], // (its words are on the slate itself)
      ['eight-blocks-by-the-water', 1, [{}, { look: 'night', set: true }]], ['eight-blocks-by-the-water', 4, LOOKS.map((look) => ({ move: 'rise', look, set: true }))],
      // (other colors on one screen: the ink does not follow its size)
      ...(screen === 'wide' ? Object.keys(SLATES) : []).map((slate) => [slate, 1, ['dusk', 'night'].map((look) => ({ move: 'rise', look, set: true }))]),
    ]) for (const lift of lifts) {
      await scened(tab, name, step, lift)
      const what = `${name} ${step} ${lift.look ?? 'automatic'}`, found = await read(tab, `light-${what.replace(/\s/g, '-')}-${screen}`)
      lines += found.length
      for (const { words, half, worst } of found) { t.diagnostic(`${what}: "${words}" ${half.toFixed(1)} (${worst.toFixed(1)})`); if (half < 4.5 || worst < 3) weak.push([what, words, half.toFixed(1), worst.toFixed(1)]) }
    }
  } finally { await tab.context().close() }
  assert.ok(lines >= (screen === 'wide' ? 24 : 16), `${lines} lines read`)
  assert.deepEqual(weak, [])
})

picture('what a look leaves of the ground is what is drawn: beside the notes nothing is darker or lighter than groundIn says', async (t) => {
  const tab = await harness.page(SCREENS.wide), wrong = []
  try {
    for (const [name, [surface, , dark]] of Object.entries(SLATES)) for (const look of LOOKS.slice(1)) {
      await scened(tab, name, 1, { move: 'rise', look, set: true })
      const shot = (await tab.screenshot()).toString('base64'), ground = groundIn(look, surface, dark)
      const [least, most] = await tab.evaluate(async (data) => {
        const bitmap = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob()), canvas = new OffscreenCanvas(bitmap.width, bitmap.height), pen = canvas.getContext('2d')
        pen.drawImage(bitmap, 0, 0)
        const { width, height } = bitmap, all = []
        for (const [x, y] of [[8, 8], [width - 9, 8], [8, height >> 1], [width - 9, height >> 1], [width >> 1, 8]]) all.push([...pen.getImageData(x, y, 1, 1).data.slice(0, 3)])
        const hex = (rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`, sum = (rgb) => rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
        all.sort((a, b) => sum(a) - sum(b)); return [hex(all[0]), hex(all.at(-1))]
      }, shot)
      t.diagnostic(`${name} ${look}: drawn ${least} to ${most}, said ${ground.low} to ${ground.high}`)
      // (the light falls off: the edge of the picture is somewhere between the two)
      const [low, high, a, b] = [ground.low, ground.high, least, most].map((color) => contrast(color, '#000000'))
      if (a < low * 0.88 || b > high * 1.12) wrong.push([name, look, least, most, ground])
    }
  } finally { await tab.context().close() }
  assert.deepEqual(wrong, [])
})

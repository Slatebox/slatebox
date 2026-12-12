// colors.buildColorPalette (web/app/server/methods/colors.js), run as Meteor runs it: the generated palettes
// behind the style bar, slate creation and agent slates. 'shades' is the one path through tinygradient, so a
// tinygradient major that changed its gradient math or its default export turns this red (Dependabot #91).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { meteor } from './meteor-stubs.mjs'

// colors.js gets tinycolor2's CommonJS copy, as Meteor's server gives app code (its resolver reads "main"), while
// tinygradient here loads whichever copy its own loader picks (the ES module copy for tinygradient 2). tinycolor()
// reads the other copy's object as no color (black), so the palette must not depend on the two copies matching.
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const cjsTinycolor = pathToFileURL(appRequire.resolve('tinycolor2')).href
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === 'tinycolor2' && context.parentURL?.includes('/web/app/server/')) return { url: cjsTinycolor, shortCircuit: true }
    return next(specifier, context)
  },
})
await import('../web/app/server/methods/colors.js')

const HEX = /^#[0-9a-f]{6}$/
const as = { userId: 'ana' }
const palette = (opts, who = as) => meteor.call('colors.buildColorPalette', who, opts)

test('shades: 18 colors from the base, through tinygradient', async () => {
  const out = await palette({ type: 'shades', base: '#FF6F61' })
  assert.equal(out.length, 18)
  for (const c of out) assert.match(c, HEX)
  assert.equal(out[0], '#ff6f61')
  // The steps the gradient lays down today (base to its far stop), pinned so a change in the library shows.
  assert.deepEqual(out.slice(0, 4), ['#ff6f61', '#f0685b', '#e16256', '#d25b50'])
  // Today the far stop reads as black: invertHex is handed '#rrggbb' and returns no color. A deliberate change
  // to the far stop updates this line.
  assert.equal(out[17], '#000000')
})

test('shades with no base start from one of the house colors', async () => {
  const out = await palette({ type: 'shades' })
  assert.equal(out.length, 18)
  for (const c of out) assert.match(c, HEX)
  assert.notEqual(out[0], '#000000')
})

test('palette: up to 18 distinct analogous colors; a gray base falls back to shades', async () => {
  const out = await palette({ type: 'palette', base: '#6B5B95' })
  assert.ok(out.length > 1 && out.length <= 18)
  assert.equal(new Set(out).size, out.length)
  for (const c of out) assert.match(c, HEX)
  const gray = await palette({ type: 'palette', base: '#808080' })
  assert.equal(gray.length, 18)
  assert.equal(gray[0], '#808080')
})

test('a guest, no options or an unknown type get nothing', async () => {
  assert.equal(await palette({ type: 'shades' }, {}), null)
  assert.equal(await palette(null), null)
  assert.equal(await palette({ type: 'viaImage' }), null)
  assert.equal(await palette({ type: 'other' }), null)
})

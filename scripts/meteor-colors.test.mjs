// colors.buildColorPalette (web/app/server/methods/colors.js), run as Meteor runs it: the generated palettes
// behind the style bar, slate creation and agent slates. 'shades' is the one path through tinygradient, so a
// tinygradient major that changed its gradient math or its default export turns this red (Dependabot #91).
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { readdirSync, readFileSync } from 'node:fs'
import { meteor, packages } from './meteor-stubs.mjs'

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
const rules = []
packages['ddp-rate-limiter'].DDPRateLimiter.addRule = (...rule) => { rules.push(rule); return 'rule' }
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
  assert.deepEqual(out.slice(0, 4), ['#ff6f61', '#f07165', '#e17368', '#d2756c'])
  // The far stop is the base's opposite color (each channel 255 - value), not black: invertHex once parsed '0x1#rrggbb',
  // no number, so every shade ran down to #000000.
  assert.equal(out[17], '#00909e')
  assert.ok(!out.includes('#000000'), 'no shade of a coral base is black')
})

test('the far stop flips each channel of the base: white to black, black to white, blue to yellow', async () => {
  assert.equal((await palette({ type: 'shades', base: '#ffffff' }))[17], '#000000')
  assert.equal((await palette({ type: 'shades', base: '#000000' }))[17], '#ffffff')
  assert.equal((await palette({ type: 'shades', base: '#0000ff' }))[17], '#ffff00')
  assert.equal((await palette({ type: 'shades', base: '#0f0' }))[17], '#ff00ff', 'a short hex base reads as tinycolor reads it')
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

test('a base is a text of at most 64 letters: anything else is no color, and is never read', async () => {
  const none = await palette({ type: 'shades', base: 'no color' })
  assert.equal(none[0], '#000000')
  const spaces = (n) => `#ff${' '.repeat(n)}6f61`
  let read = 0
  const watched = { toString() { read += 1; return '#ff6f61' }, get r() { read += 1; return 1 }, get h() { read += 1; return 1 } }
  const before = performance.now()
  for (const base of [spaces(59), spaces(80_000), spaces(1_000_000), 'rgb(' + '1'.repeat(1_000_000), ['#ff6f61'], 7, true, watched]) {
    for (const type of ['shades', 'palette']) assert.deepEqual(await palette({ type, base }), none, String(type))
  }
  assert.ok(performance.now() - before < 1000, `${Math.round(performance.now() - before)} ms`)
  assert.equal(read, 0, 'an object is not asked for its color')
  // the longest a color gets, and one of exactly 64 letters
  assert.equal((await palette({ type: 'shades', base: 'hsla(210.55, 100%, 47.25%, 0.875)' }))[0], '#0076f1')
  assert.equal((await palette({ type: 'shades', base: `${' '.repeat(57)}#ff6f61` }))[0], '#ff6f61')
  assert.deepEqual(await palette({ type: 'shades', base: `${' '.repeat(58)}#ff6f61` }), none)
})

test('the color picker asks at every step of a drag: each step gets its shades, however many there are', async () => {
  assert.equal(rules.length, 0)
  for (let i = 0; i < 300; i += 1) {
    const base = `#${(0x102030 + i * 257).toString(16)}`
    const out = await palette({ type: 'shades', base })
    assert.equal(out.length, 18)
    assert.equal(out[0], base)
  }
})

test('colors.js is the one place on the server that reads colors with tinycolor2, each through colorText or its own', () => {
  const app = new URL('../', import.meta.url)
  const users = ['web/app/server', 'web/app/imports', 'enterprise'].flatMap((dir) => readdirSync(new URL(dir, app), { recursive: true }).map((file) => `${dir}/${file}`))
    .filter((file) => /\.(js|jsx|mjs)$/.test(file) && !file.includes('node_modules') && /['"](tinycolor2|tinygradient)['"]/.test(readFileSync(new URL(file, app), 'utf8')))
  assert.deepEqual(users, ['web/app/server/methods/colors.js'])
  const calls = [...readFileSync(new URL('../web/app/server/methods/colors.js', import.meta.url), 'utf8').matchAll(/^(?!\s*\/\/).*?\btinycolor\(([^\n]*)/gm)].map((m) => m[1])
  assert.deepEqual(calls, ['colorText(from))', 'baseColors[Math.floor(Math.random() * baseColors.length)])', 'p)'])
})

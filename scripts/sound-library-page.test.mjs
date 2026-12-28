// A presentation of the library as its page plays it, in Chromium: silent until Play or the speaker, the score of ours at once and the made
// piece after it, muted for good by one press, and nothing of the new scores fetched before that.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { browserSkip } from './lib/test-skips.mjs'
import { missing } from './lib/sound-bank-render.mjs'
import { controlPage } from './lib/sound-control.mjs'
import { madePiece } from './lib/made-piece.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'

const skip = browserSkip(missing), text = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
let browser = null, html = '', piece = null
before(async () => {
  if (skip) return
  const one = madePiece({ bpm: 72, sections: [{ kind: 'calm', bars: 8 }, { kind: 'lift', bars: 8 }, { kind: 'full', bars: 8 }, { kind: 'end', bars: 6 }] }), { track, data } = madeTrack(one.wav, one.order), pieces = []
  for (let i = 0; i < data.length; i += 768 * 1024) pieces.push(Buffer.from(data.subarray(i, i + 768 * 1024)).toString('base64'))
  piece = { data: pieces, track: { id: 'bank-water', ...track, pieces: pieces.length } }
  html = controlPage(); browser = await createRequire(import.meta.url)('playwright').chromium.launch({ args: ['--mute-audio'] })
}, { timeout: 120000 })
after(() => browser?.close())
const TAP = `(() => { const real = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) { if (to === this.context.destination && !this.context.tap) { const tap = this.context.tap = this.context.createAnalyser(); tap.fftSize = 8192; real.call(this, tap); window.level = () => { const v = new Float32Array(8192); tap.getFloatTimeDomainData(v); return Math.sqrt(v.reduce((sum, one) => sum + one * one, 0) / v.length) } } return real.call(this, to, ...rest) } })()`
const OWN = { on: true, music: 'own', piece: 'long-dive', name: 'Long dive', level: 0, effects: { set: 'water', soft: 0, dark: 1, short: 0 }, made: null, track: null }
const MADE = () => ({ ...OWN, music: 'bank', piece: 'water', own: 'long-dive', name: 'Still water', by: 'Made with Google Lyria 4', track: piece.track })
async function open(context, sound, { slow = 0, partless = false } = {}) {
  const tab = await context.newPage(), errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.addInitScript(({ sound: starts, made, ...how }) => { Object.assign(window, { starts, piece: made, contexts: [] }, how); const Real = window.AudioContext; window.AudioContext = class extends Real { constructor(...args) { super(...args); window.contexts.push(this) } } }, { sound, made: piece, slow, partless })
  await tab.addInitScript(TAP)
  await tab.route('http://localhost:9/**', (route) => route.fulfill({ contentType: 'text/html', body: html }))
  await tab.goto('http://localhost:9/?viewer&library=how-deep-is-the-ocean'); await tab.waitForFunction(() => window.calls.length && window.listen)
  return Object.assign(tab, { errors, state: () => tab.getAttribute('[data-present-sound]', 'data-present-sound'), asked: () => tab.evaluate(() => window.calls.map(([name, input]) => [name, input.itemId])), engines: () => tab.evaluate(() => window.contexts.length), level: () => tab.evaluate(() => window.level?.() ?? 0) })
}
const press = async (tab) => { await tab.mouse.click(5, 5); await tab.evaluate(() => window.listen()) }
const heard = (tab) => tab.waitForSelector('[data-present-sound=on]', { timeout: 20000 })

test('silent before Play, heard from it, and the library is asked, never a slate', { skip, timeout: 90000 }, async () => {
  for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    const context = await browser.newContext({ viewport }), tab = await open(context, OWN)
    await tab.waitForTimeout(800); assert.equal(await tab.state(), 'waits'); assert.equal(await tab.engines(), 0); assert.ok(await tab.isVisible('[data-present-sound]'))
    await press(tab); await heard(tab); await tab.waitForTimeout(2500); assert.ok(await tab.level() > 0.0005, 'heard')
    assert.deepEqual(await tab.asked(), [['presentations.library.getSound', 'how-deep-is-the-ocean']], 'who may hear no made piece asks for none')
    assert.deepEqual(tab.errors, []); await context.close()
  }
})
test('somebody who heard it here before gets it silent again; a page that plays by itself stays silent until its speaker is pressed', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext(), tab = await open(context, OWN)
  await press(tab); await heard(tab); await tab.close()
  const again = await open(context, OWN); await again.mouse.click(5, 5); await again.waitForTimeout(800); assert.equal(await again.engines(), 0); assert.equal(await again.state(), 'waits')
  await again.click('[data-present-sound]'); await heard(again); assert.deepEqual([...tab.errors, ...again.errors], []); await context.close()
})
test('one press mutes, and that is remembered: Play is silent then, the speaker brings it back', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext(), tab = await open(context, OWN)
  await press(tab); await heard(tab); await tab.click('[data-present-sound]'); await tab.waitForTimeout(500); assert.ok(await tab.level() < 0.0002); await tab.close()
  const again = await open(context, OWN); await press(again); await again.waitForTimeout(1000); assert.equal(await again.state(), 'waits'); assert.equal(await again.engines(), 0)
  await again.keyboard.press('m'); await heard(again); assert.deepEqual([...tab.errors, ...again.errors], []); await context.close()
})
test('a made piece that takes long: our score is there first, the piece takes over later, and there is never a hole', { skip, timeout: 120000 }, async () => {
  const context = await browser.newContext(), tab = await open(context, MADE(), { slow: 3000 })
  await press(tab); await heard(tab)
  assert.equal(await tab.evaluate(() => window.calls.filter(([name]) => name === 'presentations.library.soundPart').length > 0), true)
  await tab.evaluate(() => window.hooks.onMove({ kind: 'lift', ms: 1450, at: performance.now(), size: 0.6, side: 0, up: true }))
  await tab.waitForTimeout(1900)
  const levels = []; for (let k = 0; k < 40; k += 1) { levels.push(await tab.level()); await tab.waitForTimeout(150) }
  assert.ok(Math.min(...levels) > 0.0003, `never silent: ${levels.map((v) => v.toFixed(4)).join(' ')}`)
  assert.equal(await tab.getAttribute('[data-present-sound]', 'aria-label'), 'Turn sound off'); assert.deepEqual(tab.errors, []); await context.close()
})
test('a made piece that can not be fetched: ours goes on and nobody is bothered with it', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext(), tab = await open(context, MADE(), { partless: true })
  await press(tab); await heard(tab); await tab.waitForTimeout(2500); assert.ok(await tab.level() > 0.0005); assert.equal(await tab.evaluate(() => window.talk.say), ''); assert.deepEqual(tab.errors, []); await context.close()
})
test('a presentation without sound has no speaker', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext(), tab = await open(context, { on: false })
  await press(tab); await tab.waitForTimeout(500); assert.equal(await tab.locator('[data-present-sound]').count(), 0); assert.equal(await tab.engines(), 0); assert.deepEqual(tab.errors, []); await context.close()
})
test('the page of a library presentation gives its name to the sound, and the scores come only with the sound', () => {
  assert.match(text('imports/ui/pages/Present.jsx'), /<PresentPublishedSlate slateShareId=\{slug\} library=\{slug\}/)
  assert.match(text('imports/ui/components/PresentPublishedSlate.jsx'), /useTalkSound\(\{ shareId: [^}]*, library: published\?\.timed \? null : library \}\)/, 'one that plays by its own clock has its sound from its timetable')
  assert.doesNotMatch(text('imports/ui/components/presentations/useTalkSound.js'), /scores\/|score\.mjs/)
  const index = text('imports/ui/components/presentations/sound/scores/index.mjs')
  assert.doesNotMatch(index, /^import [^\n]*from '\.\/(?!instruments)/m, 'each score is a file of its own that comes when it is played')
})

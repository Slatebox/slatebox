// The presenter's sound button and its sheet in Chromium, with the hook and the player behind them: off until turned on, lit and
// silent for a colleague, remembered, described, refused, and a talk that goes on whatever the sound does.
// SOUND_CONTROL_SHOTS=<folder>: pictures.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { browserSkip } from './lib/test-skips.mjs'
import { missing } from './lib/sound-bank-render.mjs'
import { controlPage } from './lib/sound-control.mjs'
import { madePiece } from './lib/made-piece.mjs'
import { sampleOf } from '../web/app/server/sound/sample.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'
import { PIECES } from '../web/app/imports/api/common/bank-pieces.mjs'

const skip = browserSkip(missing), SHOTS = process.env.SOUND_CONTROL_SHOTS
let browser = null, html = '', piece = null
before(async () => {
  if (skip) return
  const one = madePiece(), { track, data } = madeTrack(one.wav, one.order), pieces = []
  for (let i = 0; i < data.length; i += 768 * 1024) pieces.push(Buffer.from(data.subarray(i, i + 768 * 1024)).toString('base64'))
  piece = { data: pieces, sample: Buffer.from(sampleOf({ track, data })).toString('base64'), track: { id: 't1', ...track, pieces: pieces.length } }
  html = controlPage(); browser = await createRequire(import.meta.url)('playwright').chromium.launch({ args: ['--mute-audio'] })
}, { timeout: 120000 })
after(() => browser?.close())
async function open(context, { starts = {}, viewer = false, query = viewer ? '?viewer' : '', before: early = null, there = 'talk' } = {}) {
  const tab = await context.newPage(), errors = []
  tab.on('pageerror', (error) => errors.push(error.message))
  await tab.addInitScript(({ starts: how, piece: made }) => { window.starts = how; window.piece = made; const Real = window.AudioContext; window.contexts = []; window.AudioContext = class extends Real { constructor(...args) { super(...args); window.contexts.push(this) } } }, { starts, piece })
  if (early) await tab.addInitScript(early)
  await tab.route('http://localhost:9/**', (route) => route.fulfill({ contentType: 'text/html', body: html }))
  await tab.goto(`http://localhost:9/${query}`); await tab.waitForFunction((name) => window[name], there)
  return Object.assign(tab, { errors, state: () => tab.getAttribute('[data-present-sound]', 'data-present-sound'), set: () => tab.evaluate(() => window.calls.filter(([name]) => name === 'presentations.setSound').map(([, input]) => input)) })
}
/** How loud what goes to the speakers is, over a quarter of a second: tapped where the page connects to them. */
const TAP = `(() => { const real = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...rest) { if (to === this.context.destination && !this.context.tap) { const tap = this.context.tap = this.context.createAnalyser(); tap.fftSize = 8192; real.call(this, tap); window.level = () => { const v = new Float32Array(8192); tap.getFloatTimeDomainData(v); return Math.sqrt(v.reduce((sum, one) => sum + one * one, 0) / v.length) } } return real.call(this, to, ...rest) } })()`
const heard = (tab) => tab.waitForSelector('[data-present-sound=on]', { timeout: 20000 })

test('off until somebody who may edit turns it on; then the slate keeps it, and this browser remembers', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), tab = await open(context)
  assert.equal(await tab.state(), 'off'); assert.equal(await tab.evaluate(() => window.contexts.length), 0, 'no sound engine before a press')
  assert.equal(await tab.evaluate(() => window.hooks.timeFor('lift', 1450)), 1450)
  await tab.click('[data-present-sound]'); await heard(tab)
  assert.deepEqual(await tab.set(), [{ shareId: 'share1', on: true }])
  assert.equal(await tab.evaluate(() => window.contexts.length), 1)
  const long = await tab.evaluate(() => { const ms = window.hooks.timeFor('lift', 1450); window.hooks.onMove({ kind: 'lift', ms, at: performance.now(), size: 0.6, side: 0, up: true }); return ms })
  assert.ok(long >= 1450 * 0.85 - 1e-6 && long <= 1450 * 1.15 + 1e-6)
  await tab.keyboard.press('m'); await tab.waitForSelector('[data-present-sound=waits]')
  assert.deepEqual(await tab.set(), [{ shareId: 'share1', on: true }], 'muting is one person\'s own')
  await tab.close()
  const two = await open(context, { starts: { on: true } })
  await two.waitForTimeout(500); assert.equal(await two.state(), 'waits', 'muted here since the last time'); await two.keyboard.press('m'); await heard(two)
  assert.deepEqual([...tab.errors, ...two.errors], [])
  await context.close()
})
test('a page opened by a link: the slate is asked by the address the page has, with the project\'s link beside it, and remembered as the slate it is', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), tab = await open(context, { starts: { on: true }, query: '?viewer&by=link-key&key=p-key' })
  await tab.click('[data-present-sound]'); await heard(tab)
  assert.deepEqual(await tab.evaluate(() => window.calls), [['presentations.getSound', { shareId: 'link-key' }, { projectKey: 'p-key' }]])
  assert.deepEqual(await tab.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('slatebox:talk-sound')))), ['share1'])
  assert.deepEqual(tab.errors, [])
  await context.close()
})
test('a colleague\'s first presenting: muted, the button is lit; a press is only theirs; a slate without sound shows them nothing', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), tab = await open(context, { starts: { on: true }, viewer: true })
  await tab.waitForTimeout(500)
  assert.equal(await tab.state(), 'waits'); assert.equal(await tab.evaluate(() => window.contexts.length), 0, 'nothing sounds by itself')
  assert.notEqual(await tab.evaluate(() => getComputedStyle(document.querySelector('[data-present-sound]')).backgroundColor), 'rgba(0, 0, 0, 0)', 'lit')
  assert.equal(await tab.locator('[data-present-music]').count(), 0)
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'colleague.png') })
  await tab.click('[data-present-sound]'); await heard(tab); assert.deepEqual(await tab.set(), [])
  const none = await open(context, { viewer: true }); assert.equal(await none.locator('[data-present-sound]').count(), 0)
  assert.deepEqual([...tab.errors, ...none.errors], [])
  await context.close()
})
test('describe the music: made and heard, what was left out is said; refused, the slate keeps what it had', { skip, timeout: 120000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context)
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-sound-sheet]')
  await tab.fill('[data-music-wish]', 'warm with a singer, m'); await tab.keyboard.press('Enter')
  await tab.getByText('Making your music. It takes about a minute; you can go on.').waitFor()
  await tab.waitForFunction(() => document.querySelector('[data-present-sound]').dataset.presentSound === 'on' && /Voices stay out/.test(document.querySelector('[role=status]')?.textContent ?? ''), null, { timeout: 30000 })
  assert.deepEqual(await tab.set(), [{ shareId: 'share1', describe: 'warm with a singer, m' }], 'an M in the words does not mute')
  assert.equal(await tab.evaluate(() => window.calls.filter(([name]) => name === 'presentations.soundPart').length), piece.track.pieces)
  if (SHOTS) { await tab.waitForTimeout(500); await tab.screenshot({ path: join(SHOTS, 'sheet.png') }) }
  await tab.evaluate(() => { window.refuses = true }); await tab.getByRole('button', { name: 'Rainy night' }).click()
  await tab.getByText(/Your sound is as it was/).waitFor()
  assert.equal(await tab.state(), 'on'); assert.equal(await tab.getByRole('button', { name: 'Warm lo-fi', pressed: true }).count(), 1)
  await tab.click('button[aria-label="Play Glass"]'); await tab.locator('button[aria-label="Stop Glass"]').waitFor(); assert.equal((await tab.set()).length, 2, 'trying one changes nothing')
  assert.deepEqual(tab.errors, []); await context.close()
})
test('while a piece is made the speaker mutes, everything else goes on, and a muted room stays silent when it is there', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context, { starts: { on: true } }), loud = () => tab.evaluate(() => window.talk.heard)
  await tab.click('[data-present-sound]'); await heard(tab)
  await tab.evaluate(() => { window.slow = 2500 })
  await tab.click('[data-present-music]'); await tab.fill('[data-music-wish]', 'warm'); await tab.keyboard.press('Enter')
  await tab.getByText('Making your music. It takes about a minute; you can go on.').waitFor()
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'making.png') })
  assert.equal(await tab.evaluate(() => getComputedStyle(document.querySelector('[data-music-wish]')).webkitTextFillColor), 'rgba(255, 255, 255, 0.5)', 'the words that are being made can be read')
  assert.equal(await tab.isDisabled('[data-present-sound]'), false, 'the speaker can be pressed'); assert.equal(await tab.isDisabled('button[aria-label="Quieter music"]'), false); assert.equal(await tab.isDisabled('[data-sound-on] input'), false)
  await tab.evaluate(() => document.querySelector('[data-present-sound]').click()); assert.equal(await loud(), false, 'silent at once')
  await tab.getByText('Your music is ready. Turn the sound on to hear it.').waitFor({ timeout: 20000 })
  await tab.waitForTimeout(500); assert.equal(await loud(), false, 'and silent still'); assert.equal(await tab.state(), 'waits')
  assert.deepEqual(tab.errors, []); await context.close()
})
test('left before the sound was there: nothing plays on the slate, where no button could stop it, and coming back it is one player', { skip, timeout: 120000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), engines = (tab) => tab.evaluate(() => window.contexts.map(({ state }) => state)), left = (tab) => tab.evaluate(() => window.present(false))
  const quiet = async (tab, what) => { await tab.waitForTimeout(2500); assert.deepEqual(await engines(tab), [], what) }
  // a piece that is there after the presentation was left
  const made = await open(context); await made.evaluate(() => { window.slow = 1500 })
  await made.click('[data-present-music]'); await made.fill('[data-music-wish]', 'warm'); await made.keyboard.press('Enter'); await made.getByText(/Making your music/).waitFor()
  await left(made); await made.waitForFunction(() => window.sound.music === 'made'); await quiet(made, 'the piece is on the slate, and nothing plays')
  await made.evaluate(() => window.present(true)); await made.waitForSelector('[data-present-sound=waits]'); assert.deepEqual(await engines(made), [], 'silent until this person turns it on')
  await made.click('[data-present-sound]'); await heard(made); assert.deepEqual(await engines(made), ['running'], 'one player, not two')
  await made.evaluate(() => localStorage.clear())
  // sound that is turned on, while its code or the server's answer is on the way; and one transition sound that is tried
  for (const [what, starts, press] of [
    ['turned on', { on: true }, () => { document.querySelector('[data-present-sound]').click(); window.present(false) }],
    ['turned on for the slate', {}, () => { document.querySelector('[data-present-sound]').click(); window.present(false) }],
    ['tried', { on: true }, () => { window.talk.tryOut('glass'); window.present(false) }],
  ]) { const tab = await open(context, { starts }); await tab.evaluate(press); await quiet(tab, what); assert.deepEqual(tab.errors, []); await tab.close() }
  // left while the sound engine starts: it is closed
  const late = await open(context, { starts: { on: true }, before: () => { AudioContext.prototype.resume = () => new Promise(() => {}) } })
  await late.evaluate(() => { document.querySelector('[data-present-sound]').click() }); await late.waitForFunction(() => window.contexts.length === 1); await left(late)
  await late.waitForTimeout(3500); assert.deepEqual(await engines(late), ['closed'])
  assert.deepEqual([...made.errors, ...late.errors], []); await context.close()
})
test('one press of Make it is one request: it has a name of its own, and sent again by a lost connection it is waited for, not asked for twice', { skip, timeout: 120000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), named = (tab) => tab.evaluate(() => window.calls.filter(([name]) => name === 'presentations.setSound').map(([, , options]) => options)), wish = async (tab, words) => { await tab.fill('[data-music-wish]', words); await tab.keyboard.press('Enter') }
  const tab = await open(context, { query: '?by=link-key&key=p-key' })
  await tab.click('[data-present-music]'); await wish(tab, 'warm'); await heard(tab); await tab.waitForFunction(() => !window.talk.making)
  await wish(tab, 'calm'); await tab.waitForFunction(() => window.calls.filter(([name]) => name === 'presentations.setSound').length === 2 && !window.talk.making)
  const two = await named(tab); for (const one of two) { assert.equal(one.projectKey, 'p-key'); assert.match(one.idempotencyKey, /^[\w-]{20,128}$/) }
  assert.notEqual(two[0].idempotencyKey, two[1].idempotencyKey, 'another press is another piece')
  // what the page hears after a lost connection: the first one is still being made. says: the server's answer; ends: what becomes of it
  const again = async (says, ends) => {
    const page = await open(context); await page.evaluate(() => localStorage.clear())
    await page.evaluate(([code, later]) => { const usual = window.server, begun = Date.now.bind(Date); window.server = async (name, input) => { if (name === 'presentations.setSound' && input.describe) { window.sound = { ...window.sound, making: true }; if (later) Date.now = () => begun() + later; throw Object.assign(new Error('no'), { error: code, reason: 'The first request with this key is still running.' }) } return usual(name, input) } }, says)
    await page.click('[data-present-music]'); await wish(page, 'warm'); await page.waitForTimeout(4600); assert.equal(await page.evaluate(() => window.talk.say), ''); await page.getByText(/Making your music/).waitFor()
    await page.evaluate((made) => { window.sound = { ...window.sound, making: false, ...(made ? { on: true, music: 'made', made: { id: 't1', name: 'Warm lo-fi', wish: 'warm' }, track: window.piece.track } : {}) } }, ends)
    if (ends) await heard(page); else await page.getByText('The music could not be made just now. Your sound is as it was. You were not charged.').waitFor({ timeout: 20000 })
    assert.equal((await page.set()).length, 1, 'asked for once'); assert.deepEqual(page.errors, []); await page.close()
  }
  await again(['request_in_progress', 0], true); await again(['music_making', 61000], true); await again(['request_in_progress', 0], false)
  // somebody else's piece, a moment after the press: it is said, as before
  const other = await open(context); await other.evaluate(() => { window.server = async () => { throw Object.assign(new Error('no'), { error: 'music_making', reason: 'Music is being made for this slate already. It takes about a minute.' }) } })
  await other.click('[data-present-music]'); await wish(other, 'warm'); await other.getByText('Music is being made for this slate already. It takes about a minute.').waitFor()
  assert.deepEqual([...tab.errors, ...other.errors], []); await context.close()
})
test('the slate\'s sound turned off while a piece is made: it does not come on by itself', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context, { starts: { on: true } })
  await tab.click('[data-present-sound]'); await heard(tab); await tab.evaluate(() => { window.slow = 2000 })
  await tab.click('[data-present-music]'); await tab.fill('[data-music-wish]', 'warm'); await tab.keyboard.press('Enter'); await tab.getByText(/Making your music/).waitFor()
  await tab.click('[data-sound-on] input'); await tab.waitForSelector('[data-present-sound=off]')
  await tab.getByText(/Your music is ready/).waitFor({ timeout: 20000 }); assert.equal(await tab.state(), 'off')
  assert.deepEqual(tab.errors, []); await context.close()
})
test('somebody who comes while another person\'s piece is made can use everything, and hears it when it is there', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context, { starts: { on: true, making: true } })
  await tab.click('[data-present-sound]'); await heard(tab)
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-sound-sheet]')
  assert.equal(await tab.isDisabled('[data-sound-on] input'), false); assert.equal(await tab.isDisabled('[data-music-wish]'), true)
  await tab.evaluate(() => { window.sound = { ...window.sound, making: false, music: 'made', made: { id: 't1', name: 'Warm lo-fi', wish: 'warm' }, track: window.piece.track } })
  await tab.getByRole('button', { name: 'Warm lo-fi', pressed: true }).waitFor({ timeout: 20000 })
  await tab.waitForFunction(() => window.calls.some(([name]) => name === 'presentations.soundPart'))
  assert.equal(await tab.isDisabled('[data-music-wish]'), false); assert.deepEqual(tab.errors, []); await context.close()
})
test('quieter and louder in the sheet; words from the refine box only fill the field; it says who makes the music', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context)
  await tab.evaluate(() => window.talk.suggest('warm and slow')); await tab.waitForSelector('[data-sound-sheet]')
  assert.equal(await tab.inputValue('[data-music-wish]'), 'warm and slow'); assert.deepEqual(await tab.set(), [], 'nothing is made yet')
  assert.match(await tab.textContent('[data-sound-sheet]'), /Google makes it from your words about the mood/)
  for (let k = 1; k <= 3; k += 1) { await tab.click('button[aria-label="Quieter music"]'); await tab.waitForSelector(`[data-music-level="${-k}"]`) }
  assert.equal(await tab.isDisabled('button[aria-label="Quieter music"]'), true)
  await tab.click('button[aria-label="Louder music"]'); await tab.waitForSelector('[data-music-level="-2"]')
  assert.deepEqual(await tab.set(), [-1, -2, -3, -2].map((level) => ({ shareId: 'share1', level })))
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'sheet-volume.png') })
  assert.deepEqual(tab.errors, []); await context.close()
})
test('the sheet shows what it would be: both lists, or a question; what is not clear can not be made', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await open(context), make = tab.getByRole('button', { name: 'Make it' }), read = () => tab.textContent('[data-music-read]')
  await tab.click('[data-present-music]'); await tab.fill('[data-music-wish]', 'music without drums'); assert.equal(await read(), 'It will be: calm lo-fi, without drums.'); assert.equal(await make.isDisabled(), false)
  await tab.fill('[data-music-wish]', 'calm with no drums, piano'); assert.equal(await read(), 'Do you want piano in the music, or left out?'); assert.equal(await make.isDisabled(), true)
  await tab.keyboard.press('Enter'); assert.deepEqual(await tab.set(), [], 'Enter makes nothing either')
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'sheet-asks-phone.png') })
  await tab.getByRole('button', { name: 'Without piano' }).click(); assert.equal(await tab.inputValue('[data-music-wish]'), 'calm, without drums or piano'); assert.deepEqual(await tab.set(), [], 'an answer fills the field, no more')
  await tab.fill('[data-music-wish]', 'calm for Initech'); assert.match(await read(), /It will be: calm\./); await make.click()
  await tab.getByText(/Making your music/).waitFor(); assert.deepEqual(await tab.set(), [{ shareId: 'share1', describe: 'calm' }], 'only what it showed')
  assert.deepEqual(tab.errors, []); await context.close()
})
test('where music can\'t be described: no field, an honest line, and everything else works', { skip, timeout: 60000 }, async () => {
  const why = 'Music made from a description is not for classrooms. Slatebox\'s own music plays.', context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await open(context, { starts: { canDescribe: false, why } })
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-sound-sheet]'); await tab.waitForTimeout(500)
  assert.equal(await tab.locator('[data-music-wish]').count(), 0); assert.equal(await tab.textContent('[data-music-why]'), why)
  const said = await tab.evaluate(() => { const box = document.querySelector('.MuiPopover-paper').getBoundingClientRect(), all = [...document.querySelectorAll('[data-sound-sheet] button, [data-sound-sheet] p, [data-sound-sheet] h3')].map((el) => el.getBoundingClientRect()); return { top: box.top, under: window.innerHeight - box.bottom, left: box.left, right: window.innerWidth - box.right, out: all.filter((one) => one.right > box.right - 10 || one.left < box.left + 10).length, wide: document.documentElement.scrollWidth } })
  assert.ok(said.top >= 8 && said.under >= 8, `all of it is on the screen: ${JSON.stringify(said)}`); assert.ok(said.left >= 8 && Math.abs(said.left - said.right) <= 2 && said.out === 0 && said.wide <= 390, JSON.stringify(said))
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, 'sheet-school-phone.png') })
  await tab.locator('[role=dialog] [data-sound-set=wood] label').click(); await tab.waitForFunction(() => window.calls.some(([, input]) => input.effects?.set === 'wood'))
  assert.deepEqual(tab.errors, []); await context.close()
})
test('Music & sounds: found by its name in the bar, on a phone too, with the speaker beside it once the slate has sound', { skip, timeout: 90000 }, async () => {
  for (const [width, says] of [[1440, 'Music & sounds'], [390, ''], [360, ''], [768, '']]) {
    const context = await browser.newContext({ viewport: { width, height: 860 } }), tab = await open(context), button = tab.getByRole('button', { name: 'Music & sounds' })
    assert.equal(await button.isVisible(), true); assert.equal((await button.innerText()).trim(), says, String(width)); const box = await button.boundingBox(); assert.ok(box.x >= 0 && box.x + box.width <= width && box.y + box.height <= 860 && box.height >= 32)
    assert.equal(await tab.isVisible('[data-present-sound]'), width >= 600, 'an author on a phone needs no crossed out speaker')
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, `bar-off-${width}.png`) })
    await button.click(); await tab.getByRole('dialog', { name: 'Music & sounds' }).waitFor(); await tab.waitForSelector('[data-music-bank=all]')
    if (SHOTS) { await tab.waitForTimeout(500); await tab.screenshot({ path: join(SHOTS, `sheet-off-${width}.png`) }) }
    await tab.locator('[data-music-piece=low-tide] label').click(); await heard(tab); await tab.getByRole('button', { name: 'Close' }).click(); await tab.waitForSelector('[data-sound-sheet]', { state: 'detached' })
    assert.equal(await tab.isVisible('[data-present-sound]'), true, 'and now it is there, to mute'); assert.equal(await button.isVisible(), width >= 460, 'a phone has no room for both: it stands behind More')
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, `bar-on-${width}.png`) })
    assert.deepEqual(tab.errors, []); await context.close()
  }
})
test('on a phone the note is as round as the other tools and the bar stays one row, and with the speaker there it opens from More', { skip, timeout: 90000 }, async () => {
  const bar = (tab) => tab.evaluate(() => { const box = document.querySelector('.sb-presentation-controls').getBoundingClientRect(); return { height: box.height, left: box.left, right: box.right, tools: [...document.querySelectorAll('.sb-presentation-controls .MuiIconButton-root')].filter((el) => el.getClientRects().length).map((el) => { const at = el.getBoundingClientRect(); return { name: el.getAttribute('aria-label'), size: [at.width, at.height], round: getComputedStyle(el).borderTopLeftRadius, spills: [...el.children].some((child) => { const inside = child.getBoundingClientRect(); return inside.width > 0 && (inside.left < at.left || inside.right > at.right) }) } }) } })
  for (const width of [390, 414, 430]) {
    const context = await browser.newContext({ viewport: { width, height: 844 } }), tab = await open(context, { query: '?bar&menu' }), off = await bar(tab)
    assert.ok(off.tools.some(({ name }) => name === 'Music & sounds')); assert.ok(off.height <= 54 && off.left >= 0 && off.right <= width, JSON.stringify(off))
    for (const { name, size, spills } of off.tools) { assert.deepEqual(size, [44, 44], name); assert.equal(spills, false, `${name} at ${width}: its words run out of its circle`) }
    await tab.click('[data-present-music]'); await tab.locator('[data-music-piece=low-tide] label').click(); await heard(tab); await tab.keyboard.press('Escape'); await tab.waitForSelector('[data-sound-sheet]', { state: 'detached' })
    const on = await bar(tab); assert.ok(on.height <= 54 && on.left >= 0 && on.right <= width, `with sound one row too: ${JSON.stringify(on)}`)
    assert.deepEqual(on.tools.map(({ name }) => name).filter((name) => /ound/.test(name)).length, 1, 'the speaker alone')
    await tab.locator('[data-present-music-row]').click(); await tab.waitForSelector('[data-sound-sheet] [data-music-piece]'); await tab.waitForTimeout(400)
    const sheet = await tab.locator('.MuiPopover-paper').boundingBox(); assert.ok(sheet.x >= 8 && sheet.x + sheet.width <= width - 8 && sheet.y >= 8 && sheet.y + sheet.height <= 844, JSON.stringify(sheet))
    await tab.keyboard.press('Escape'); await tab.waitForSelector('[data-sound-sheet]', { state: 'detached' }); await tab.waitForFunction(() => document.activeElement?.hasAttribute('data-present-more'))
    assert.deepEqual(tab.errors, []); await context.close()
  }
})
test('from a menu: the menu goes, the bar\'s own sheet opens, and Escape comes back to the bar', { skip, timeout: 60000 }, async () => {
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 860 } }), tab = await open(context, { query: width < 460 ? '?menu&bar' : '?menu' })
    await tab.locator('[data-present-music-row]').click(); await tab.waitForSelector('[data-sound-sheet] [data-music-piece]')
    assert.equal(await tab.locator('[data-menu]').count(), 0, 'nothing lies under the sheet'); assert.equal(await tab.getByRole('dialog', { name: 'Music & sounds' }).count(), 1)
    assert.match(await tab.locator('[data-music-bank]').innerText(), /Press a name to use it\./); await tab.locator('[data-music-piece=low-tide] label').click(); await heard(tab); assert.doesNotMatch(await tab.locator('[data-music-bank]').innerText(), /Press a name to use it/)
    await tab.keyboard.press('Escape'); await tab.waitForSelector('[data-sound-sheet]', { state: 'detached' }); assert.equal(await tab.evaluate(() => document.activeElement.getAttribute('aria-label')), width < 460 ? 'More presenter options' : 'Music & sounds', 'with sound on, a phone has it behind More')
    assert.deepEqual(tab.errors, []); await context.close()
  }
})
test('sounds between steps: a switch of their own, without music where there never was any, and the same set when they come back', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } }), tab = await open(context), steps = tab.getByRole('switch', { name: 'Sounds between steps' }).or(tab.getByRole('checkbox', { name: 'Sounds between steps' }))
  await tab.click('[data-present-music]'); assert.equal(await steps.isChecked(), false)
  await steps.click(); await tab.waitForFunction(() => window.sound.on); assert.deepEqual((await tab.set()).at(-1), { shareId: 'share1', on: true, music: 'none', effects: { set: 'slatebox', soft: 0, dark: 0, short: 0 } })
  await tab.locator('[data-sound-set=wood] label').click(); await tab.waitForFunction(() => window.sound.effects.set === 'wood' && !window.talk.busy)
  await steps.click(); await tab.waitForFunction(() => window.sound.effects.set === 'none' && !window.talk.busy); assert.equal(await tab.locator('[data-sound-set]').count(), 0); assert.equal((await tab.evaluate(() => window.sound.on)), true)
  await steps.click(); await tab.waitForFunction(() => window.sound.effects.set === 'wood'); assert.deepEqual(tab.errors, []); await context.close()
})
test('Play on a published presentation: silent before it, heard from it, also when the slate answers later, and never for somebody who muted it', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await open(context, { starts: { on: true }, viewer: true, before: TAP })
  await tab.waitForTimeout(800); assert.equal(await tab.evaluate(() => window.contexts.length), 0, 'nothing by itself'); assert.equal(await tab.state(), 'waits'); assert.equal(await tab.isVisible('[data-present-sound]'), true)
  await tab.mouse.click(5, 5); await tab.evaluate(() => window.listen()); await heard(tab); await tab.waitForTimeout(1500); assert.ok(await tab.evaluate(() => window.level()) > 0.0005, 'heard'); assert.deepEqual(await tab.set(), [])
  await tab.click('[data-present-sound]'); await tab.waitForTimeout(500); assert.ok(await tab.evaluate(() => window.level()) < 0.0002, 'muted'); await tab.close()
  const again = await open(context, { starts: { on: true }, viewer: true }); await again.mouse.click(5, 5); await again.evaluate(() => window.listen()); await again.waitForTimeout(800); assert.equal(await again.state(), 'waits', 'who muted it stays silent'); await context.close()
  const other = await browser.newContext(), late = await open(other, { starts: { on: true }, viewer: true, query: '?viewer&late=1500', there: 'listen' }); assert.equal(await late.locator('[data-present-sound]').count(), 0); await late.mouse.click(5, 5); await late.evaluate(() => window.listen()); await heard(late)
  assert.deepEqual([...tab.errors, ...again.errors, ...late.errors], []); await other.close()
})
test('a browser that gives no sound: it is said once, and the talk is as it always was', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), tab = await open(context, { starts: { on: true }, before: () => { window.AudioContext = class { constructor() { throw new Error('refused') } } } })
  await tab.click('[data-present-sound]'); await tab.waitForFunction(() => /plays without it/.test(window.talk.say))
  assert.equal(await tab.state(), 'waits'); assert.equal(await tab.evaluate(() => { window.hooks.onMove({ kind: 'lift', ms: 1450, at: performance.now(), size: 1, side: 0 }); return window.hooks.timeFor('move', 1400) }), 1400)
  assert.deepEqual(tab.errors, []); await context.close()
})

/** A bank of thirty, and six made before. */
const GROUP = ['quiet', 'warm', 'bright', 'clear', 'wide'], OURS = PIECES.filter(({ by }) => by === 'ours')
const BANK = {
  fits: ['new-0', 'low-tide', 'new-7', 'new-12'],
  pieces: [...OURS.map(({ id, name, about, group }) => ({ id, name, about, tempo: 'Slow', group })), ...Array.from({ length: 26 }, (_, k) => ({ id: `new-${k}`, name: k ? `Piece number ${k}` : 'Strings in the open', about: 'An upright bass and brushes, late in the day', tempo: 'Medium', group: GROUP[k % 5], by: 'Made with Google Lyria 4', part: `bank-new-${k}` }))],
  before: Array.from({ length: 6 }, (_, k) => ({ id: `mine-${k}`, name: k ? `calm piano, ${k}` : 'late night', wish: 'x', tempo: 'Slow', at: '2026-12-20T10:00:00.000Z', by: 'Made with Google Lyria 4', part: `mine-${k}` })),
}
const banked = (bank = BANK) => `window.bank = ${JSON.stringify(bank)}`
const both = `${banked()};${TAP}`
test('the bank: what fits first, each heard with one press and taken with one, whole, even and calm at every size', { skip, timeout: 180000 }, async () => {
  for (const [width, height] of [[1440, 900], [390, 844], [320, 760]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 }), tab = await open(context, { before: both })
    await tab.click('[data-present-music]'); await tab.waitForSelector('[data-music-bank=fits]')
    assert.deepEqual(await tab.$$eval('[data-music-piece]', (all) => all.map((el) => el.dataset.musicPiece)), BANK.fits); assert.deepEqual(await tab.set(), [], 'looking changes nothing')
    const said = await tab.evaluate(() => { const box = (el) => el.getBoundingClientRect(), sheet = box(document.querySelector('[data-sound-sheet]')), rows = [...document.querySelectorAll('[data-music-piece], [data-music-again], [data-sound-set]')].map(box), all = [...document.querySelectorAll('[data-sound-sheet] button, [data-sound-sheet] p, [data-sound-sheet] label > span:not(.MuiSwitch-root)')], music = [...document.querySelectorAll('[data-music-piece]')].map(box), buttons = [...document.querySelectorAll('[data-sound-sheet] button')].map(box); return { out: all.filter((el) => box(el).right > sheet.right + 1 || box(el).left < sheet.left - 1).length, cut: all.filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow === 'hidden').length, low: Math.min(...buttons.map((one) => one.height)), even: Math.max(...music.map((one) => one.height)) - Math.min(...music.map((one) => one.height)), lefts: new Set(rows.map((one) => Math.round(one.left))).size, wide: document.documentElement.scrollWidth } })
    assert.ok(said.out === 0 && said.cut === 0 && said.low >= 38 && said.even <= 1 && said.lefts === (width >= 600 ? 2 : 1) && said.wide <= width, JSON.stringify(said))
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, `bank-${width}.png`) })
    await tab.click('button[aria-label="Play Strings in the open"]'); await tab.waitForSelector('button[aria-label="Stop Strings in the open"][aria-busy]', { state: 'attached' }).catch(() => {}); await tab.waitForFunction(() => window.talk.playing === 'music:new-0', null, { timeout: 20000 })
    await tab.waitForTimeout(1200); assert.ok(await tab.evaluate(() => window.level()) > 0.002, 'it is heard'); assert.deepEqual(await tab.set(), [], 'and nothing is taken')
    await tab.click('button[aria-label="Stop Strings in the open"]'); await tab.waitForTimeout(700); assert.ok(await tab.evaluate(() => window.level()) < 0.0005, 'stopped')
    await tab.click('[data-music-group=quiet]'); assert.ok((await tab.locator('[data-music-piece]').count()) <= 8, 'a group is short')
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, `bank-quiet-${width}.png`) })
    await tab.click('[data-music-group=fits]'); await tab.click('[data-music-piece=new-0] label'); await heard(tab)
    assert.deepEqual(await tab.set(), [{ shareId: 'share1', on: true, piece: 'new-0' }]); assert.equal(await tab.textContent('[data-music-now]'), 'Now: Strings in the open. Made with Google Lyria 4'); assert.equal(await tab.isChecked('[data-music-piece=new-0] input'), true)
    assert.deepEqual(tab.errors, []); await context.close()
  }
})
test('a piece of ours is heard from its score, a made one from its few seconds; the last press counts, and leaving stops it', { skip, timeout: 120000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }), tab = await open(context, { before: both }), parts = () => tab.evaluate(() => window.calls.filter(([name]) => name === 'presentations.soundPart').map(([, input]) => input))
  await tab.click('[data-present-music]'); await tab.click('button[aria-label="Play Low tide"]'); await tab.waitForFunction(() => window.talk.playing === 'music:low-tide', null, { timeout: 20000 })
  await tab.waitForTimeout(1500); const calm = await tab.evaluate(() => window.level()); assert.ok(calm > 0.001, String(calm)); assert.deepEqual(await parts(), [])
  await tab.waitForFunction(() => window.talk.playing === null, null, { timeout: 15000 }); await tab.waitForTimeout(600); assert.ok(await tab.evaluate(() => window.level()) < 0.0005, 'it ends by itself')
  await tab.evaluate(() => { window.slow = 1500 }); await tab.click('button[aria-label="Play Strings in the open"]'); await tab.click('button[aria-label="Play Low tide"]'); await tab.waitForFunction(() => window.talk.playing === 'music:low-tide', null, { timeout: 20000 })
  await tab.waitForTimeout(1800); assert.equal(await tab.evaluate(() => window.talk.playing), 'music:low-tide', 'the slow one does not come in later'); assert.deepEqual(await parts(), [{ shareId: 'share1', id: 'bank-new-0', index: 0, try: true }])
  await tab.click('button[aria-label="Play Wood"]'); await tab.waitForFunction(() => window.talk.playing === 'wood'); assert.equal(await tab.locator('button[aria-label^="Stop "]').count(), 1)
  await tab.evaluate(() => window.present(false)); await tab.waitForTimeout(1500); assert.deepEqual(await tab.evaluate(() => window.contexts.map(({ state }) => state)).then((all) => all.filter((one) => one === 'running')), [])
  assert.deepEqual(tab.errors, []); await context.close()
})
test('made before: a few, all on request, one press takes one; none, and it is not there', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), tab = await open(context, { before: both })
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-music-before]'); assert.equal(await tab.locator('[data-music-again]').count(), 4)
  await tab.getByRole('button', { name: 'Show all 6' }).click(); assert.equal(await tab.locator('[data-music-again]').count(), 6)
  if (SHOTS) { await tab.locator('[data-music-before]').scrollIntoViewIfNeeded(); await tab.screenshot({ path: join(SHOTS, 'before-390.png') }) }
  await tab.click('button[aria-label="Play late night"]'); await tab.waitForFunction(() => window.talk.playing === 'music:mine-0', null, { timeout: 20000 })
  await tab.click('[data-music-again=mine-0] label'); await heard(tab); assert.deepEqual(await tab.set(), [{ shareId: 'share1', reuse: 'mine-0' }]); assert.equal(await tab.textContent('[data-music-now]'), 'Now: late night')
  const none = await open(context, { before: banked({ ...BANK, before: [] }) }); await none.click('[data-present-music]'); await none.waitForSelector('[data-music-bank=fits]'); assert.equal(await none.locator('[data-music-before]').count(), 0)
  assert.deepEqual([...tab.errors, ...none.errors], []); await context.close()
})
test('with the keyboard: the focus stays on what was picked, the arrows go on from there, and Escape closes at any moment', { skip, timeout: 90000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }), tab = await open(context, { before: `${banked()};window.saves = 500` }), at = () => tab.evaluate(() => document.activeElement.value || document.activeElement.getAttribute('aria-label') || document.activeElement.tagName), kept = (text) => tab.waitForFunction((want) => !window.talk.busy && JSON.stringify(window.sound).includes(want), text, { timeout: 20000 })
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-music-bank=fits]'); await tab.focus('[data-music-piece=new-0] input'); await tab.keyboard.press('Space')
  await tab.waitForTimeout(100); assert.deepEqual([await tab.evaluate(() => window.talk.busy), await at()], ['save', 'new-0'], 'while it is saved'); await kept('"piece":"new-0"'); assert.equal(await at(), 'new-0', 'and after')
  await tab.keyboard.press('ArrowDown'); await kept('"piece":"low-tide"'); assert.equal(await at(), 'low-tide')
  // quicker than it is saved: the one they stop at is the one they get
  await tab.keyboard.press('ArrowDown'); await tab.waitForTimeout(60); await tab.keyboard.press('ArrowDown'); assert.equal(await at(), 'new-12'); await kept('"piece":"new-12"'); assert.equal(await at(), 'new-12'); assert.equal(await tab.isChecked('[data-music-piece=new-12] input'), true)
  assert.deepEqual((await tab.set()).map(({ piece }) => piece), ['new-0', 'low-tide', 'new-7', 'new-12'])
  await heard(tab); await tab.keyboard.press('m'); await tab.waitForSelector('[data-present-sound=waits]'); await tab.keyboard.press('m'); await heard(tab); assert.equal(await at(), 'new-12', 'M does what it always does')
  await tab.focus('[data-sound-set=wood] input'); await tab.keyboard.press('Space'); await tab.waitForTimeout(100); assert.equal(await at(), 'wood'); await kept('"set":"wood"'); assert.equal(await at(), 'wood')
  await tab.focus('button[aria-label="Quieter music"]'); for (const level of [-1, -2, -3]) { await tab.keyboard.press('Enter'); await kept(`"level":${level}`) } assert.equal(await at(), 'Quieter music'); assert.equal(await tab.isDisabled('button[aria-label="Quieter music"]'), true, 'as quiet as it gets, and the focus is still there')
  const were = (await tab.set()).length; await tab.keyboard.press('Enter'); await tab.waitForTimeout(100); assert.equal((await tab.set()).length, were)
  await tab.focus('[data-music-again=mine-0] input'); await tab.keyboard.press('Space'); await tab.waitForFunction(() => window.taken === 'mine-0' && document.activeElement.matches('[data-music-made]'), null, { timeout: 20000 }); await tab.waitForSelector('[data-music-again=mine-0]', { state: 'detached' }); assert.equal(await tab.evaluate(() => document.activeElement.textContent), 'late night', 'the piece left the list, and the focus went with it')
  await kept('"music":"made"'); await tab.focus('[data-music-piece=low-tide] input'); await tab.keyboard.press('Space'); await tab.waitForTimeout(60); await tab.keyboard.press('Escape'); await tab.waitForSelector('[data-sound-sheet]', { state: 'detached' })
  assert.deepEqual(tab.errors, []); await context.close()
})
test('before a new piece is asked for the sheet says what it counts as; two of one name are told apart by when they were made', { skip, timeout: 60000 }, async () => {
  const like = (id, at, name = 'Rainy night') => ({ ...BANK.before[0], id, part: id, name, at }), before = [like('r-1', '2026-12-20T10:14:05.000Z'), like('r-2', '2026-12-20T10:14:41.000Z'), like('r-3', '2026-12-20T08:02:00.000Z'), like('r-4', '2026-12-19T10:14:00.000Z', 'Warm')]
  for (const width of [1440, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 860 }, timezoneId: 'America/New_York' }), tab = await open(context, { before: banked({ ...BANK, before }) })
    await tab.click('[data-present-music]'); assert.equal(await tab.textContent('[data-music-counts]'), 'A new piece in about a minute. It counts like a generated picture.')
    assert.deepEqual(await tab.$$eval('[data-music-again] label', (all) => all.map((el) => el.innerText.replace(/\s+/g, ' '))), ['Rainy night Slow. Dec 20, 2026, 5:14:05 AM', 'Rainy night Slow. Dec 20, 2026, 5:14:41 AM', 'Rainy night Slow. Dec 20, 2026, 3:02 AM', 'Warm Slow. Dec 19, 2026'])
    if (SHOTS) await tab.screenshot({ path: join(SHOTS, `counts-${width}.png`) })
    assert.deepEqual(tab.errors, []); await context.close()
  }
  const none = await browser.newContext(), tab = await open(none, { starts: { canDescribe: false, why: 'Not here.' } }); await tab.click('[data-present-music]'); await tab.waitForSelector('[data-music-why]'); assert.equal(await tab.locator('[data-music-counts]').count(), 0); await none.close()
})
test('a server with no bank shows our four without groups, and so does a list that can not be read', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } }), tab = await open(context)
  await tab.click('[data-present-music]'); await tab.waitForSelector('[data-music-bank=all]'); assert.equal(await tab.locator('[data-music-piece]').count(), OURS.length); assert.equal(await tab.locator('[data-music-group]').count(), 0)
  assert.doesNotMatch(await tab.textContent('[data-music-bank]'), /Google/); await tab.getByRole('button', { name: 'No music' }).click(); await tab.waitForFunction(() => window.sound.music === 'none')
  assert.deepEqual(tab.errors, []); await context.close()
})
test('a talk that goes to each thing works with the sound off, and is heard with it on', { skip, timeout: 60000 }, async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } }), tab = await open(context), run = () => tab.evaluate(() => { window.hooks.onAir({ air: { name: 'rain' }, motions: [] }); window.hooks.onCall({ kind: 'pass', at: performance.now() + 300, seconds: 0.3, counts: true }); return window.hooks.runFor(8, 620, { first: 1000 }) })
  assert.deepEqual(await run(), { each: 620, first: 1000 }); assert.equal(await tab.evaluate(() => window.contexts.length), 0)
  await tab.click('[data-present-sound]'); await heard(tab)
  const { each, first } = await run(); assert.ok(each >= 480 && each <= 760 && first > 0, `${each} ${first}`)
  assert.deepEqual(tab.errors, []); await context.close()
})

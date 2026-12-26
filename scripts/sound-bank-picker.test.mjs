// The picker of transition sounds (presentations/SoundBank.jsx) in Chromium, on a phone and a computer: balanced, whole,
// and it can be used by keyboard. SOUND_BANK_SHOTS=<folder>: pictures of it, and the page itself.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { missing } from './lib/sound-bank-render.mjs'
import { pickerPage } from './lib/sound-bank-picker.mjs'

/** None of them is the switch above the list (SoundSheet.jsx), not one of its rows. */
const SETS = SOUND_SETS.filter(({ id }) => id !== 'none')
const skip = browserSkip(missing), SHOTS = process.env.SOUND_BANK_SHOTS
let browser = null, html = ''
before(async () => { if (skip) return; const { chromium } = createRequire(import.meta.url)('playwright'); html = pickerPage(); browser = await chromium.launch({ args: ['--mute-audio'] }); if (SHOTS) writeFileSync(join(SHOTS, 'picker.html'), html) }, { timeout: 120000 })
after(() => browser?.close())
async function open(width, height) {
  const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 }), errors = []
  tab.on('pageerror', (error) => errors.push(error.message)); tab.on('console', (one) => { if (one.type() === 'error') errors.push(one.text()) })
  await tab.setContent(html); await tab.waitForSelector('[data-sound-bank]')
  return Object.assign(tab, { errors })
}

for (const [width, height, columns] of [[320, 760, 1], [390, 844, 1], [768, 900, 2], [1280, 800, 2]]) test(`${width} px: every row alike, nothing cut off`, { skip, timeout: 60000 }, async () => {
  const tab = await open(width, height)
  await tab.click('[data-sound-set=wood] label')
  const said = await tab.evaluate(() => {
    const box = (el) => { const { left, top, right, bottom, width: w, height: h } = el.getBoundingClientRect(); return { left, top, right, bottom, w, h } }, bank = document.querySelector('[data-sound-bank]'), sheet = bank.parentElement
    return { sheet: box(sheet), bank: box(bank), wide: document.documentElement.scrollWidth, rows: [...bank.querySelectorAll('[data-sound-set]')].map((row) => ({ id: row.dataset.soundSet, ...box(row), words: box(row.querySelector('span')), about: box(row.querySelectorAll('span')[1]), play: row.querySelector('button') && box(row.querySelector('button')), cut: [...row.querySelectorAll('span')].some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline') })) }
  })
  assert.ok(said.wide <= width)
  assert.deepEqual(said.rows.map(({ id }) => id), SETS.map(({ id }) => id))
  assert.equal(new Set(said.rows.map(({ left }) => Math.round(left))).size, columns)
  const near = (list, by = 1) => Math.max(...list) - Math.min(...list) <= by
  assert.ok(near(said.rows.map(({ h }) => h)) && near(said.rows.map(({ w }) => w)), 'rows of one size')
  assert.ok(near(said.rows.map(({ left, words }) => words.left - left)), 'names on one line')
  const plays = said.rows.filter(({ play }) => play)
  assert.equal(plays.length, SETS.length)
  for (const { top, bottom, right, play, id, cut, about } of plays) { assert.ok(Math.abs(play.top - top - (bottom - play.bottom)) <= 1, `${id}: the button is in the middle`); assert.ok(Math.abs(right - play.right - 7) <= 1 && play.w >= 40 && play.h >= 40, id); assert.ok(!cut && about.right <= play.left + 1, `${id}: words under the button`) }
  assert.ok(Math.abs(said.bank.left - said.sheet.left - (said.sheet.right - said.bank.right)) <= 1 && Math.abs(said.bank.top - said.sheet.top - (said.sheet.bottom - said.bank.bottom)) <= 1, 'the same room on every side')
  if (SHOTS) await tab.screenshot({ path: join(SHOTS, `picker-${width}.png`) })
  assert.deepEqual(tab.errors, [])
  await tab.close()
})

test('it is used by keyboard and by touch: arrows choose, the button plays and stops, choosing is not playing', { skip, timeout: 60000 }, async () => {
  const tab = await open(390, 844)
  await tab.focus('input[value=slatebox]'); await tab.keyboard.press('ArrowDown'); await tab.keyboard.press('ArrowDown')
  assert.equal(await tab.evaluate(() => window.picked.set), 'paper')
  assert.equal(await tab.locator('button[aria-label^=Stop]').count(), 0)
  await tab.click('button[aria-label="Play Glass"]')
  assert.equal(await tab.locator('button[aria-label="Stop Glass"]').count(), 1)
  assert.equal(await tab.evaluate(() => window.picked.set), 'paper', 'playing one does not choose it')
  await tab.click('button[aria-label="Play Water"]')
  assert.deepEqual(await tab.locator('button[aria-label^=Stop]').evaluateAll((all) => all.map((one) => one.ariaLabel)), ['Stop Water'])
  await tab.click('button[aria-label="Stop Water"]')
  assert.equal(await tab.locator('button[aria-label^=Stop]').count(), 0)
  for (const { name } of SETS) assert.equal(await tab.getByRole('radio', { name, exact: true }).count(), 1, name)
  assert.deepEqual(tab.errors, [])
  await tab.close()
})

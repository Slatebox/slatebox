// Answering a course's boards by keyboard, in every look our own courses wear (each era's palette), at 1440 and 390, and
// every kind of row in its darkest and its lightest look at 720 by 450 (1440 zoomed to 200%) and 320 by 640: from
// the page's start by Tab, arrow keys and Enter alone to a graded answer. At every step the row can be read, measured in
// the picture and not in the CSS: the words of the chips, the columns and the keys' line at least 4.5:1 against what is
// behind them (the question over the row and the words that say why a key did nothing too), a chip's edge and the focus
// ring at least 3:1. In a small window the row scrolls in itself: what is scrolled away is not on the picture and is not
// measured there, the button with the focus always is. A badge check is then answered to its score the same way.
// Against a local app or TEST as a fresh guest (the library courses are seeded there):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-keys-read.spec.mjs
// PICTURES names a folder for a picture of each row.
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { eraPalette } from '../web/app/imports/api/common/learn/course-play.mjs'
import { contrastRatio } from '../web/app/imports/api/common/learn/course-script.mjs'
import { keyAnswerable } from '../web/app/imports/api/common/learn/key-focus.mjs'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { round2KeyMode } from '../web/app/imports/api/common/learn/round2-keyboard.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { CHIP, PLACE, answer, open, reasonFaults, said, status, tabTo } from './fixtures/course-by-keyboard.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
test.setTimeout(900000)
const PICTURES = process.env.PICTURES
const WORDS = 4.5, EDGE = 3, AT_ONCE = 5

// Every stop answered from the keyboard row, with the look it wears and its kind of row.
const stops = seededLibraryCourses('test').flatMap((entry) => {
  const { tour, slates } = compiledCourse(entry), boards = slates.flatMap((slate) => slate.boards || [])
  return tour.steps.map((step) => {
    const board = boards.find(({ id }) => id === (step.gate?.component ?? step.boards?.[0]))
    if (!board || !keyAnswerable(board.model)) return null
    const palette = eraPalette(entry.script, step), graded = (board.model.behaviour?.rules || []).some(({ kind }) => kind === 'answer')
    // one question of a check asked over several stops: its answer may be changed until the last one is in, so no key is refused
    const kept = tour.steps.some(({ id }) => id.startsWith(`${step.id.replace(/~q\d+$/, '')}~q`))
    return { slug: entry.slug, step: step.id, kept, palette, look: JSON.stringify(palette), row: graded ? round2KeyMode(board.model) || 'columns' : 'panel' }
  }).filter(Boolean)
})
const first = (list, key) => [...new Map(list.toReversed().map((one) => [key(one), one])).values()]
// each look once, on a board of columns where it has one; and every other kind of row in its darkest and its lightest look
const looks = first(stops.toSorted((a, b) => (a.row === 'columns' ? 0 : 1) - (b.row === 'columns' ? 0 : 1)), ({ look }) => look)
const light = ({ palette }) => contrastRatio(palette.bg2, '#000000')
const rows = [...new Set(stops.map(({ row }) => row))].flatMap((row) => { const list = stops.filter((one) => one.row === row).toSorted((a, b) => light(a) - light(b)); return [list[0], list.at(-1)] })
const chosen = first([...looks, ...rows], ({ slug, step }) => `${slug} ${step}`)

const hex = (rgb) => '#' + [...rgb].map((n) => n.toString(16).padStart(2, '0')).join('')

/** Where the row's words, chips and ring are, of those in sight. */
const placed = (page) => page.evaluate(([chip, place]) => {
  const row = document.querySelector('[data-check-keys], [data-round2-keys]'), said = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect() }
  const box = (el, words) => { const b = el.getBoundingClientRect(), w = words.getBoundingClientRect ? words.getBoundingClientRect() : words; return { what: el.textContent.trim().slice(0, 40), focused: el === document.activeElement, x: b.x, y: b.y, width: b.width, height: b.height, words: { x: w.x, y: w.y, width: w.width, height: w.height } } }
  const frame = row.getBoundingClientRect(), top = Math.max(0, frame.top), bottom = Math.min(innerHeight, frame.bottom)
  const seen = ({ y, height }) => y >= top && y + height <= bottom
  const lines = [['the keys\' line', row.querySelector('#check-keys-hint, #round2-keys-hint')], ['the question over the row', row.parentElement.querySelector('[data-keys-question]')], ['why the key did nothing', row.parentElement.querySelector('[data-check-keys-said], [data-round2-keys-said]')]]
    .filter(([, el]) => el?.textContent && el.getClientRects().length && getComputedStyle(el).position !== 'absolute').map(([what, el]) => ({ ...box(el, said(el)), what }))
  const items = [...row.querySelectorAll(`${chip}, ${place}`)].map((el) => box(el, said(el)))
  const held = items.find(({ focused }) => focused)
  // the keys' line scrolls with the row; the question and the reason stand outside of it and have to be in the window
  return {
    lines: lines.filter((line) => line.what !== 'the keys\' line' || seen(line)), items: items.filter(seen), all: items.length,
    cut: lines.filter((line) => line.what !== 'the keys\' line' && (line.words.y < 0 || line.words.y + line.words.height > innerHeight)).map(({ what }) => what),
    ringCut: Boolean(held && (held.y - 5 < top || held.y + held.height + 5 > bottom)),
  }
}, [CHIP, PLACE])

/** What the picture shows of the row: its words, edges and ring against the ground really behind them → faults. */
async function faults(page, name) {
  // a right answer's confetti falls over everything for three seconds: its pieces are no edge of ours
  await expect(page.locator('canvas[data-celebration]'), `${name}: the confetti is gone`).toHaveCount(0, { timeout: 15000 })
  // the row may still be moving as it opens: a picture counts only if everything stood still while it was taken
  let boxes = null, shot = null
  await expect.poll(async () => {
    boxes = await placed(page)
    shot = await page.screenshot()
    return JSON.stringify(boxes) === JSON.stringify(await placed(page))
  }, { message: `${name}: the row stands still`, timeout: 15000 }).toBe(true)
  if (PICTURES) writeFileSync(`${PICTURES}/keys-${name.replace(/\W+/g, '-')}.png`, shot)
  const { data, info } = await sharp(shot).removeAlpha().raw().toBuffer({ resolveWithObject: true }), scale = info.width / page.viewportSize().width
  const at = (x, y) => { const i = (Math.round(y) * info.width + Math.round(x)) * 3; return hex(data.subarray(i, i + 3)) }
  // the ground is the color there is most of; the words, the one furthest from it that is more than a speck
  const read = ({ x, y, width, height }) => {
    const seen = new Map()
    for (let v = Math.ceil(y * scale); v < (y + height) * scale; v++) for (let u = Math.ceil(x * scale); u < (x + width) * scale; u++) { const color = at(u, v); seen.set(color, (seen.get(color) || 0) + 1) }
    const ground = [...seen].toSorted((a, b) => b[1] - a[1])[0][0]
    const ratio = Math.max(...[...seen].filter(([, n]) => n >= 10).map(([color]) => contrastRatio(color, ground)))
    return { ground, ratio }
  }
  const out = [], tell = (what, ratio, least) => { if (ratio < least) out.push(`${name}: ${what} ${ratio.toFixed(2)}:1, at least ${least}:1`) }
  if (boxes.items.length < boxes.all) console.log(`${name}: ${boxes.items.length} of ${boxes.all} in sight`)
  for (const line of boxes.lines) tell(line.what, read(line.words).ratio, WORDS)
  for (const item of boxes.items) {
    tell(`the words "${item.what}"`, read(item.words).ratio, WORDS)
    const middle = (item.x + item.width / 2) * scale, up = (css) => at(middle, (item.y - css) * scale), ground = up(0.5)
    tell(`the edge of "${item.what}"`, contrastRatio(up(-0.5), ground), EDGE)
    if (item.focused) tell(`the focus ring of "${item.what}"`, contrastRatio(up(3.5), ground), EDGE)
  }
  for (const what of boxes.cut) out.push(`${name}: ${what} runs out of the window`)
  if (boxes.ringCut) out.push(`${name}: the focus ring is cut off`)
  if (!boxes.items.some(({ focused }) => focused)) out.push(`${name}: nothing in sight in the row has the focus`)
  return out
}

test('the measuring sees an edge and a word that really are missing', async ({ browser }) => {
  const [one] = chosen.filter(({ row }) => row === 'columns'), page = await open(browser, { width: 390, height: 844 }, one)
  await tabTo(page, CHIP)
  expect(await faults(page, 'as it is')).toEqual([])
  await page.addStyleTag({ content: '[data-check-key-chip] { border-color: transparent !important }' })
  expect((await faults(page, 'no edges')).filter((line) => line.includes('the edge of')).length).toBe(await page.locator(CHIP).count())
  await page.addStyleTag({ content: '[data-check-key-chip] { color: transparent !important }' })
  expect((await faults(page, 'no words')).filter((line) => line.includes('the words')).length).toBe(await page.locator(CHIP).count())
  await page.context().close()
})

test('the measuring sees a reason that really is hidden', async ({ browser }) => {
  // (a badge check whose questions stand on one board: once graded, a key does not answer it again)
  const one = stops.find(({ row, step }) => row === 'columns' && step === 'c-check-read-laterally'), page = await open(browser, { width: 390, height: 844 }, one)
  let seen = null
  expect(await answer(page, { look: async (when, reason) => { seen = reason ?? seen } }), 'the key did nothing').toBe(true)
  expect(seen).toEqual([])
  const line = '[data-check-keys-said], [data-round2-keys-said]'
  await page.addStyleTag({ content: `${line} { position: absolute !important; width: 1px !important; height: 1px !important; overflow: hidden !important; clip: rect(0 0 0 0) !important }` })
  expect((await reasonFaults(page)).join()).toContain('the reason is hidden')
  await page.addStyleTag({ content: `${line} { position: fixed !important; width: 200px !important; height: 20px !important; clip: auto !important; top: 840px !important }` })
  expect((await reasonFaults(page)).join()).toContain('runs out of the window')
  await page.context().close()
})

for (const [width, height, boards] of [[1440, 900, chosen], [390, 844, chosen], [720, 450, first(rows, ({ slug, step }) => `${slug} ${step}`)], [320, 640, first(rows, ({ slug, step }) => `${slug} ${step}`)]]) {
  test(`${width}: ${boards === chosen ? 'every look\'s boards' : 'every kind of row, dark and light,'} are answered by keyboard, and every word of it can be read`, async ({ browser }) => {
    expect(looks.length, 'our courses wear more than a few looks').toBeGreaterThan(4)
    console.log(`${looks.length} looks, ${boards.length} boards: ${[...new Set(boards.map(({ row }) => row))].join(', ')}`)
    const wrong = [], waiting = [...boards], reasons = {}
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let one = waiting.shift(); one; one = waiting.shift()) {
        const name = `${width} ${one.slug} ${one.step} (${one.row})`
        let page = null
        try {
          page = await open(browser, { width, height }, one)
          const said = await answer(page, { look: async (when, reason = [], named = []) => { wrong.push(...[...reason, ...named].map((what) => `${name}, ${when}: ${what}`), ...await faults(page, `${name}, ${when}`)) } })
          if (said) reasons[one.row] = (reasons[one.row] || 0) + 1
        } catch (error) {
          wrong.push(`${name}: ${String(error.message).split('\n')[0]}`)
          if (PICTURES && page) await page.screenshot({ path: `${PICTURES}/stopped-${name.replace(/\W+/g, '-')}.png` }).catch(() => {})
        }
        await page?.context().close()
      }
    }))
    if (PICTURES) writeFileSync(`${PICTURES}/faults-${width}.txt`, wrong.join('\n'))
    console.log(`${width}: the reason looked at: ${JSON.stringify(reasons)}`)
    expect(wrong).toEqual([])
    // (a panel's board is never graded: nothing there refuses a key)
    for (const kind of new Set(boards.filter(({ row, kept }) => row !== 'panel' && !kept).map(({ row }) => row))) expect(reasons[kind] || 0, `${kind}: the reason was looked at`).toBeGreaterThan(0)
  })

  if (boards !== chosen) continue
  // this check's right choices stand in the first column, and its estimate's slider starts near the truth: one step each passes
  for (const [result, further] of [['Passed', 0], ['Not passed', 1]]) test(`${width}: a badge check is answered to its score by keyboard, saying what is left in one short line: ${result}`, async ({ browser }) => {
    const page = await open(browser, { width, height }, { slug: 'gpt-from-scratch', step: 'check-scale-up' })
    const at = page.locator(status)
    for (const i of [0, 1, 2]) {
      await answer(page, { further: i ? 0 : further })
      if (i === 2) break
      await expect(at).toHaveText(`Question ${i + 1} of 3`)
      await expect(page.locator(said)).toHaveText('Answer sent. You can still change it.')
      // (a press right after the one that sent it is the same press, not a second one)
      await page.waitForTimeout(600)
      await tabTo(page, '[data-learn-next]')
      await page.keyboard.press('Enter')
      await expect(at).toContainText(`Question ${i + 2} of 3`, { timeout: 20000 })
      await page.waitForTimeout(2000)
    }
    await expect(page.locator(said)).toHaveText(new RegExp(`^${result}: \\d+%`))
    await page.context().close()
  })
}

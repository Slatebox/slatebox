// The explanation a board shows once it is answered can be read, for every board of our own courses that has one, at 390,
// 320 and 1440: answered as a fresh guest, its words stand inside their station, every line of them in sight and under
// nothing, Back and Next included (from the first line, where they are taller than the screen has room for;
// on a phone perhaps in a view of their own, one press of Next from the question). Come back to
// the stop, they stand there the same. One course again with the phone's text at 130 %: as a browser zooms a page (390
// px wide, 300 of them to lay out in), and as Android enlarges the words alone.
// Against a local app or TEST (the library courses are seeded there):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-every-explanation.spec.mjs
// PICTURES names a folder for a picture of each.
import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { answer, open, tabTo } from './fixtures/course-by-keyboard.mjs'

test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').hostname), 'Guest probes: a local app or test only.')
test.setTimeout(1800000)
const PICTURES = process.env.PICTURES, AT_ONCE = 5

const asked = seededLibraryCourses('test').flatMap((entry) => {
  const { slates, tour, releases } = compiledCourse(entry)
  return slates.flatMap((slate) => slate.boards.filter((board) => board.reveal && releases[board.id]?.reveal).map((board) => ({
    slug: entry.slug, plate: board.plate, note: board.reveal.note, words: releases[board.id].reveal,
    step: (tour.steps.find((step) => step.gate?.component === board.id) || tour.steps.find((step) => step.boards?.includes(board.id)))?.id,
  })))
}).toSorted((a, b) => b.words.length - a.words.length)

/** On a phone an explanation too long to stand under its question has a view of its own: Next shows it. → whether it had. */
async function toWords(page) {
  // the course says itself that the question has a second page: Next shows it
  if (!/page 1 of 2/.test(await page.locator('[data-learn-controls]').innerText())) return false
  await page.click('[data-learn-next]')
  // until the camera stands
  let was = ''
  for (let k = 0; k < 20; k += 1) { await page.waitForTimeout(300); const now = await page.evaluate(() => document.querySelector('[data-course-stage] svg g[data-node-id$="__plate"]')?.getScreenCTM().a + ' ' + document.querySelector('[data-course-stage] svg g[data-node-id$="__plate"]')?.getBoundingClientRect().top); if (now === was && k > 4) break; was = now }
  return true
}
/** Where the explanation's lines are on screen → faults, and how large its letters are. */
const looked = (page, one) => page.evaluate(({ note, plate, words }) => {
  const text = document.querySelector(`g[data-node-id="${note}"] text`), station = document.querySelector(`g[data-node-id="${plate}"]`)?.getBoundingClientRect(), out = []
  const lines = [...(text?.querySelectorAll('tspan') || [])].filter((line) => line.textContent.trim()), bare = (said) => said.replace(/\s/g, '')
  if (!lines.length || bare(lines.map((line) => line.textContent).join('')) !== bare(words)) return { faults: ['the explanation is not there, or not all of it'] }
  const size = Number.parseFloat(getComputedStyle(lines[0]).fontSize) * text.getScreenCTM().a, all = text.getBoundingClientRect()
  const foot = document.querySelector('[data-learn-controls]').getBoundingClientRect(), strip = document.querySelector('[data-check-bar]')?.getBoundingClientRect()
  const top = strip && strip.top < innerHeight / 2 ? strip.bottom : 0, bottom = innerWidth < 600 ? foot.top : innerHeight, fits = all.height <= bottom - top
  if (all.bottom > station.bottom + 0.5 || all.left < station.left || all.right > station.right) out.push(`over its station's edge by ${Math.round(all.bottom - station.bottom)} px`)
  for (const [i, line] of lines.entries()) {
    const { left, right, top: up, bottom: down } = line.getBoundingClientRect(), y = (up + down) / 2
    if (!fits && i > 1) break
    const over = new Set()
    for (const by of [-0.35, 0, 0.35]) for (let k = 0; k <= 12; k++) {
      const x = left + 1 + ((right - left - 2) * k) / 12, at = document.elementsFromPoint(x, y + by * size)[0]
      if (!at) over.add('the window\'s edge')
      else if (!at.closest('[data-course-stage]') || at.closest('[data-learn-controls]')) over.add(at.closest('[data-learn-controls]') ? 'Back and Next' : at.closest('[data-check-bar]') ? 'the strip' : (at.textContent || at.tagName).trim().slice(0, 30))
    }
    if (over.size) out.push(`line ${i + 1} of ${lines.length} lies under ${[...over].join(', ')}`)
  }
  return { faults: out, size, lines: lines.length, fits }
}, one)

const LARGE = asked.filter(({ slug }) => slug === 'ai-literacy-at-work')
for (const [size, width, height, boards, larger] of [['390', 390, 844, asked], ['320', 320, 640, asked], ['1440', 1440, 900, asked], ['390 zoomed to 130 percent', 300, 649, LARGE], ['390 with words at 130 percent', 390, 844, LARGE, true]]) {
  test(`${size}: every explanation can be read once its board is answered`, async ({ browser }) => {
    expect(asked.length).toBeGreaterThan(40)
    expect(boards.length).toBeGreaterThan(1)
    const wrong = [], waiting = boards.map((one, i) => ({ ...one, again: i < 6 }))
    await Promise.all(Array.from({ length: AT_ONCE }, async () => {
      for (let one = waiting.shift(); one; one = waiting.shift()) {
        const name = `${size} ${one.slug} ${one.step} (${one.words.length} letters)`
        let page = null
        const look = async (when) => {
          await expect(page.locator('canvas[data-celebration]')).toHaveCount(0, { timeout: 15000 })
          await page.waitForTimeout(900)
          const own = await toWords(page), seen = await looked(page, one)
          console.log(`${name}, ${when}: ${seen.lines} lines, letters ${seen.size?.toFixed(1)} px${own ? ', in a view of its own' : ''}${seen.fits === false ? ', taller than the screen has room for' : ''}`)
          wrong.push(...seen.faults.map((what) => `${name}, ${when}: ${what}`))
          if (PICTURES) await page.screenshot({ path: `${PICTURES}/explained-${`${name} ${when}`.replace(/\W+/g, '-')}.png` })
        }
        try {
          page = await open(browser, { width, height, larger }, one)
          await answer(page)
          await expect(page.locator(`g[data-node-id="${one.note}"] text`)).toContainText(one.words.split(' ')[0], { timeout: 20000 })
          await look('answered')
          if (one.again) {
            await page.reload()
            await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
            await expect(page.locator(`g[data-node-id="${one.note}"] text`)).toContainText(one.words.split(' ')[0], { timeout: 45000 })
            await page.waitForTimeout(1500)
            await look('come back')
          }
        } catch (error) {
          wrong.push(`${name}: ${String(error.message).split('\n')[0]}`)
          if (PICTURES && page) await page.screenshot({ path: `${PICTURES}/stopped-${name.replace(/\W+/g, '-')}.png` }).catch(() => {})
        }
        await page?.context().close()
      }
    }))
    if (PICTURES) writeFileSync(`${PICTURES}/explained-faults-${size.replace(/\W+/g, '-')}.txt`, wrong.join('\n'))
    expect(wrong).toEqual([])
  })
}

// answered not quite right, then again: the same words, the board no taller than after the first answer
test('320: answered again, the explanation stands there once and can be read as before', async ({ browser }) => {
  const wrong = []
  for (const one of asked.slice(0, 8)) {
    const page = await open(browser, { width: 320, height: 640 }, one), name = `320 ${one.slug} ${one.step}`
    const tall = () => page.evaluate((id) => document.querySelector(`g[data-node-id="${id}"]`).getBBox().height, one.plate)
    const read = () => expect(page.locator(`g[data-node-id="${one.note}"] text`)).toContainText(one.words.split(' ')[0], { timeout: 20000 })
    try {
      await answer(page, { further: 1 })
      await read()
      await page.waitForTimeout(1500)
      const first = await tall()
      if (PICTURES) await page.screenshot({ path: `${PICTURES}/again-${name.replace(/\W+/g, '-')}-first.png` })
      if (await page.locator('[data-check-again]').count()) { await tabTo(page, '[data-check-again]'); await page.keyboard.press('Enter'); await page.waitForTimeout(1500) }
      await answer(page).catch((error) => console.log(`${name}: not answered again (${String(error.message).split('\n')[0]})`))
      await read()
      await page.waitForTimeout(1500)
      if (Math.abs(await tall() - first) > 1) wrong.push(`${name}: the board is another height after the second answer`)
      await toWords(page)
      wrong.push(...(await looked(page, one)).faults.map((what) => `${name}, answered again: ${what}`))
      if (PICTURES) await page.screenshot({ path: `${PICTURES}/again-${name.replace(/\W+/g, '-')}-second.png` })
    } catch (error) { wrong.push(`${name}: ${String(error.message).split('\n')[0]}`) }
    await page.context().close()
  }
  expect(wrong).toEqual([])
})

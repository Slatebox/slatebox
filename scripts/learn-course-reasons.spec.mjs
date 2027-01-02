// Why an answer is right, under the result: every reason of our own courses, on the page, at 390, 320 and 1440 and with a
// phone's text at 130 %. Each course is answered right by a fresh guest, then each question is looked at: its reason
// stands there word for word, can be read to its end, and covers neither the board nor a button. And by hand: a practice
// question answered wrong keeps its reason back until the third try, a badge check until it is passed.
// Against a local app or TEST (the library courses are seeded there):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-reasons.spec.mjs
// PICTURES names a folder: a picture of the longest twelve at each size, and of every fault.
import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { rightAnswer } from './fixtures/course-right-answers.mjs'
import { answer, open, status, tabTo } from './fixtures/course-by-keyboard.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
test.setTimeout(3600000)
const PICTURES = process.env.PICTURES, AT_ONCE = 5, REASON = '[data-check-reason]'

const courses = seededLibraryCourses('test').map((entry) => {
  const { slates, tour, keys, releases } = compiledCourse(entry)
  const boards = slates.flatMap((slate) => slate.boards.map((board) => ({
    id: board.id, plate: board.plate, answer: rightAnswer(board.model, keys[slate.key]?.[board.id]), explain: releases[board.id]?.explain || {},
    badge: Boolean(board.pathStepId || board.checkStepId), qids: (board.model.quiz?.questions || []).map((q) => q.qid),
    step: (tour.steps.find((step) => step.gate?.component === board.id) || tour.steps.find((step) => step.boards?.includes(board.id)))?.id,
  }))).filter((board) => board.answer && board.step)
  return { slug: entry.slug, boards }
}).filter(({ boards }) => boards.some(({ explain }) => Object.keys(explain).length))
const count = (list) => list.reduce((sum, { boards }) => sum + boards.reduce((n, { explain }) => n + Object.keys(explain).length, 0), 0)
const longest = courses.flatMap(({ boards }) => boards.flatMap(({ explain }) => Object.values(explain))).map((words) => words.length).toSorted((a, b) => b - a)[11]

const call = async (page, method, input) => {
  await page.waitForFunction(() => typeof window.Package?.meteor?.Meteor?.callAsync === 'function', null, { timeout: 60000 })
  return page.evaluate(([m, i]) => window.Package.meteor.Meteor.callAsync(m, i, { idempotencyKey: `${Date.now()}${Math.random()}`.replace('.', '') }), [method, input])
}

/** The reason as it stands on the page → faults. */
const looked = (page, words, plate) => page.evaluate(([want, station]) => {
  const el = document.querySelector('[data-check-reason]'), out = [], bare = (said) => said.replace(/\s/g, '')
  if (!el) return { faults: ['the reason is not on the page'] }
  if (bare(el.textContent) !== bare(want)) out.push(`other words: ${el.textContent.slice(0, 60)}`)
  const strip = el.closest('[data-check-bar]'), box = el.getBoundingClientRect(), band = strip.getBoundingClientRect(), foot = document.querySelector('[data-learn-controls]').getBoundingClientRect()
  const size = Number.parseFloat(getComputedStyle(el).fontSize), scrolls = el.scrollHeight > el.clientHeight + 1
  if (size < 14) out.push(`${size} px`)
  if (box.left < 0 || box.right > innerWidth) out.push('cut at the side')
  if (box.bottom > foot.top && box.right > foot.left) out.push('under Back and Next')
  // to its end: a long one scrolls in itself, and Tab reaches it
  if (scrolls) { el.scrollTop = el.scrollHeight; if (el.scrollTop + el.clientHeight < el.scrollHeight - 1) out.push('its end cannot be reached'); if (el.tabIndex !== 0) out.push('Tab does not reach it'); el.scrollTop = 0 }
  for (const y of [box.top + size * 0.7, box.bottom - size * 0.7]) if (!el.contains(document.elementFromPoint((box.left + box.right) / 2, y))) out.push('something lies over it')
  // the buttons of the strip, and the board under it
  for (const button of strip.querySelectorAll('button')) { const b = button.getBoundingClientRect(); if (b.width && b.top < box.bottom && box.top < b.bottom && b.left < box.right && box.left < b.right) out.push(`over the button ${button.textContent.trim()}`) }
  const board = document.querySelector(`g[data-node-id="${station}"]`)?.getBoundingClientRect()
  if (!board) out.push('the board is not there')
  else { if (board.top < band.bottom - 1) out.push(`over the board by ${Math.round(band.bottom - board.top)} px`); if (board.bottom > foot.top + 1 && innerWidth < 600) out.push(`the board is under Back and Next by ${Math.round(board.bottom - foot.top)} px`) }
  // read out after the result: a region of its own that says itself, after the result in the page's order
  const said = el.closest('[role="status"][aria-live="polite"]'), result = strip.querySelector('[data-check-status]')
  if (!said || !(result.compareDocumentPosition(said) & Node.DOCUMENT_POSITION_FOLLOWING)) out.push('not said after the result')
  return { faults: out, size, scrolls, strip: Math.round(band.height), board: board && Math.round(board.width) }
}, [words, plate])

const SIZES = [['390', { width: 390, height: 844 }], ['320', { width: 320, height: 640 }], ['1440', { width: 1440, height: 900 }], ['390 zoomed to 130 percent', { width: 300, height: 649 }]]
test('every reason of our courses is on the page once its question is answered, and can be read', async ({ browser }) => {
  console.log(`${count(courses)} reasons in ${courses.length} courses`)
  expect(count(courses)).toBeGreaterThan(300)
  const wrong = [], waiting = [...courses], seen = {}
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let one = waiting.shift(); one; one = waiting.shift()) {
      const page = await open(browser, { width: 390, height: 844 }, { slug: one.slug, step: one.boards[0].step })
      try {
        const itemId = (await call(page, 'learn.enroll', { itemId: one.slug })).item.id
        for (const { id, step, answer: right } of one.boards) await call(page, 'learn.respond', { itemId, componentId: id, stepId: step, answer: right }).catch((error) => wrong.push(`${one.slug} ${id}: not answered (${String(error.message).split('\n')[0]})`))
        for (const [size, viewport] of SIZES) {
          await page.setViewportSize(viewport)
          for (const board of one.boards) {
            if (!Object.keys(board.explain).length) continue
            await page.goto(`${ORIGIN}/library/${one.slug}/play?step=${encodeURIComponent(board.step)}&probe=1`)
            await page.waitForSelector(REASON, { timeout: 45000 }).catch(() => {})
            await page.waitForTimeout(1800)
            for (const [i, qid] of (board.qids.length ? board.qids : Object.keys(board.explain)).entries()) {
              if (i) { await page.locator('[data-check-next]').click(); await page.waitForTimeout(900) }
              const words = board.explain[qid] ?? (board.qids.length ? null : Object.values(board.explain)[0])
              if (!words) continue
              const now = await looked(page, words, board.plate), name = `${size} ${one.slug} ${board.step} ${qid} (${words.length} letters)`
              const tell = (seen[size] ||= { reasons: 0, scroll: 0, tallest: 0, least: Infinity })
              tell.reasons += 1; tell.scroll += now.scrolls ? 1 : 0; tell.tallest = Math.max(tell.tallest, now.strip || 0); tell.least = Math.min(tell.least, now.board || Infinity)
              wrong.push(...now.faults.map((what) => `${name}: ${what}`))
              if (PICTURES && (now.faults.length || words.length >= longest)) await page.screenshot({ path: `${PICTURES}/reason-${name.replace(/\W+/g, '-')}.png` })
            }
          }
        }
      } catch (error) { wrong.push(`${one.slug}: ${String(error.message).split('\n')[0]}`) }
      await page.context().close()
    }
  }))
  console.log(JSON.stringify(seen))
  if (PICTURES) writeFileSync(`${PICTURES}/reason-faults.txt`, wrong.join('\n'))
  expect(wrong).toEqual([])
  for (const [size] of SIZES) expect(seen[size].reasons, size).toBe(count(courses))
})

test('a badge check says no reason before it is passed; then every question says its own at once', async ({ browser }) => {
  const page = await open(browser, { width: 390, height: 844 }, { slug: 'gpt-from-scratch', step: 'check-scale-up' }), at = page.locator(status)
  for (const i of [0, 1, 2]) {
    await answer(page)
    if (i === 2) break
    await page.waitForTimeout(1500)
    await expect(page.locator(REASON), `question ${i + 1}, the check not passed yet`).toHaveCount(0)
    await tabTo(page, '[data-learn-next]')
    await page.keyboard.press('Enter')
    await expect(at).toContainText(`Question ${i + 2} of 3`, { timeout: 20000 })
    await page.waitForTimeout(2000)
  }
  await expect(at).toContainText('Passed', { timeout: 20000 })
  await expect(page.locator(REASON)).toHaveText(/\w/, { timeout: 10000 })
  for (const i of [2, 1]) {
    await page.locator('[data-learn-back]').click()
    await expect(at).toContainText(`Question ${i} of 3`, { timeout: 20000 })
    await expect(page.locator(REASON), `question ${i}, without loading the page again`).toHaveText(/\w/, { timeout: 10000 })
  }
  await page.context().close()
})

test('a practice question answered wrong keeps its reason back until the last hint', async ({ browser }) => {
  const course = courses.find(({ boards }) => boards.some((b) => !b.badge && b.qids.length === 1 && b.answer.placements?.length === 1 && Object.keys(b.explain).length))
  const board = course.boards.find((b) => !b.badge && b.qids.length === 1 && b.answer.placements?.length === 1 && Object.keys(b.explain).length)
  const page = await open(browser, { width: 390, height: 844 }, { slug: course.slug, step: board.step }), words = Object.values(board.explain)[0].trim()
  const chip = page.locator('[data-check-key-chip]').first(), lanes = page.locator('[data-check-key-lane]')
  /** The one chip put down in the first column that is not the right one (or in the right one). */
  const put = async (right, nth) => {
    await tabTo(page, '[data-check-key-chip]')
    await page.keyboard.press('Enter')
    await expect(lanes.first()).toBeVisible()
    const ids = await lanes.evaluateAll((all) => all.map((el) => el.dataset.checkKeyLane)), aim = board.answer.placements[0].laneId, others = ids.filter((id) => id !== aim && id !== 'tray')
    const target = right ? aim : others[nth % others.length]
    for (let i = 0; i < ids.length && !(await page.evaluate((id) => document.activeElement?.dataset.checkKeyLane === id, target)); i++) await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await page.waitForTimeout(400)
    const check = page.locator('[data-check-submit]')
    if (await check.count()) await check.click()
    await page.waitForTimeout(2500)
  }
  await expect(chip).toBeAttached()
  for (const nth of [0, 1]) {
    await put(false, nth)
    await expect(page.locator('[data-check-hint]')).toHaveCount(1)
    await expect(page.locator(REASON), `wrong try ${nth + 1}`).toHaveCount(0)
  }
  await put(false, 2)
  await expect(page.locator(REASON), 'the third wrong try, with the last hint').toHaveText(words)
  await put(true)
  await expect(page.locator(REASON), 'answered right').toHaveText(words)
  await page.context().close()
})

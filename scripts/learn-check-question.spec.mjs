// A knowledge check opened from a course on a phone: the question is read whole, however many lines it takes and in
// either direction, and nothing lies over it, the board or the result: not while it is answered and not once it is graded.
// A board's name is cut to its room, so a long question must not stand in the name alone: on a wide screen neither.
// Its own account, course and check, on an app of its own:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-check-question.spec.mjs
// PICTURES names a folder for pictures of each step.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ viewport: { width: 390, height: 844 } })
test.setTimeout(240000)

const LONG = 'Which of these two came first in the shop on Mill Street: the bread oven that the baker built himself, or the blue door?'
const RIGHT_TO_LEFT = 'מה הגיע קודם לחנות ברחוב הטחנה: תנור הלחם שהאופה בנה במו ידיו, או הדלת הכחולה שכולם מכירים?'

const call = async (page, method, ...input) => {
  const answer = await page.evaluate(async ([m, a]) => {
    try { return { ok: true, value: await window.Meteor.callAsync(m, ...a) } } catch (e) { return { ok: false, error: `${e.error}: ${e.reason || e.message}` } }
  }, [method, input])
  if (!answer.ok) throw new Error(`${method} refused: ${answer.error}`)
  return answer.value
}
const rectOf = (page, selector) => page.evaluate((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return r?.width ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null }, selector)
const note = (id) => `#slateCanvas [data-node-id="${id}"]`
const over = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
// The lines a person can read of these words: null when nothing on the page says them whole; `free`: no line is off the
// screen or under something else.
const read = (page, words) => page.evaluate((whole) => {
  const plain = (text) => (text || '').replace(/\s+/g, ' ').trim()
  const found = [...document.querySelectorAll('body *')].filter((el) => plain(el.textContent) === whole && !['SCRIPT', 'STYLE', 'TITLE'].includes(el.tagName)).at(-1)
  if (!found) return null
  const range = document.createRange()
  range.selectNodeContents(found)
  const tops = new Map()
  for (const r of range.getClientRects()) if (r.width > 1) { const at = Math.round(r.top); const line = tops.get(at) ?? { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; tops.set(at, { ...line, left: Math.min(line.left, r.left), right: Math.max(line.right, r.right) }) }
  const lines = [...tops.values()]
  const seen = (x, y) => { const top = document.elementFromPoint(x, y); return Boolean(top && (found.contains(top) || top.contains(found))) }
  return { lines, direction: getComputedStyle(found).direction,
    free: lines.every((l) => l.left >= 0 && l.right <= innerWidth && l.top >= 0 && l.bottom <= innerHeight && [0.1, 0.5, 0.9].every((part) => seen(l.left + (l.right - l.left) * part, (l.top + l.bottom) / 2))) }
}, words)
async function drop(page, card, lane) {
  const from = await rectOf(page, note(card)), to = await rectOf(page, note(`column-${lane}`))
  const a = { x: (from.left + from.right) / 2, y: (from.top + from.bottom) / 2 }, b = { x: (to.left + to.right) / 2, y: to.top + (to.bottom - to.top) * 0.6 }
  await page.mouse.move(a.x, a.y)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(a.x + (b.x - a.x) * i / 10, a.y + (b.y - a.y) * i / 10)
  await page.mouse.up()
}

/** A person of its own, on `page`. */
async function signUp(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor?.status().connected), null, { timeout: 60000 })
  const email = `lp-question-${randomBytes(4).toString('hex')}@slatebox.invalid`
  await page.evaluate(({ e, p }) => new Promise((res, rej) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Question', lastName: 'Probe' } }, (err) => (err ? rej(err) : res()))), { e: email, p: randomBytes(12).toString('hex') + 'A1!' })
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()), null, { timeout: 30000 })
}
/** A course of one check with these questions → where it is played. */
async function checkOf(page, questions) {
  const choices = ['The bread oven', 'The blue door']
  const { workshop, keys } = buildQuizBoard({ title: 'A long question', mode: 'graded', questions: questions.map((prompt) => ({ type: 'single', prompt, choices, answer: choices[1] })) })
  const made = await call(page, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(workshop), randomBytes(9).toString('hex').slice(0, 17))
  const shareId = typeof made === 'string' ? made : made.shareId
  await call(page, 'learn.setKey', { shareId, keys })
  const project = await call(page, 'projects.create', { name: 'Question course' })
  const projectId = project.projectId ?? project.id ?? project._id
  await call(page, 'projects.moveSlate', { shareId, projectId })
  await call(page, 'learn.setCourse', { projectId, course: { title: 'Question course', path: [{ stepId: 'check-1', kind: 'check', shareId }] } })
  return `${ORIGIN}/canvas/${shareId}?learn=${projectId}&probe=1`
}
const pictured = (page) => async (name) => { if (process.env.PICTURES) await page.screenshot({ path: `${process.env.PICTURES}/${name}.png` }) }

test('a check opened from a course on a phone: its whole question is read, before and after the answer', async ({ page }) => {
  const picture = pictured(page)
  await signUp(page)
  try {
    const played = await checkOf(page, [LONG, RIGHT_TO_LEFT])
    await page.goto(played)
    await page.locator('[data-check-submit]').waitFor({ timeout: 90000 })
    await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {})
    await page.locator(note('card-q1-answer')).waitFor({ timeout: 60000 })
    const clear = async (when) => {
      const strip = await rectOf(page, '[data-check-bar]'), board = await rectOf(page, note('column-answers'))
      expect(board.top, `${when}: the board starts below the strip`).toBeGreaterThanOrEqual(strip.bottom - 1)
    }
    const asked = async (words, when) => {
      await expect.poll(async () => (await read(page, words))?.free ?? 'cut', { message: `${when}: the whole question is read`, timeout: 10000 }).toBe(true)
      return read(page, words)
    }

    // for a screen reader the board is named by its question, whole, and the words stand on the page once
    const named = async (words, when) => {
      await expect(page.locator('#slateCanvas').getByRole('group', { name: words, exact: true }), `${when}: the board's name for a screen reader`).toHaveCount(1)
      await expect(page.getByText(words, { exact: true }), `${when}: the question is there once`).toHaveCount(1)
    }

    // the first question, three lines or more
    await page.waitForTimeout(4000)
    await picture('1-asked')
    expect((await asked(LONG, 'as it opens')).lines.length).toBeGreaterThanOrEqual(3)
    await clear('as it opens')
    await named(LONG, 'as it opens')

    // answered, the next one comes by itself: right to left, its lines ending at one right edge
    await drop(page, 'card-q1-answer', 'c1')
    await page.locator(note('card-q2-answer')).waitFor({ timeout: 15000 })
    await page.waitForTimeout(1500)
    await picture('2-right-to-left')
    const other = await asked(RIGHT_TO_LEFT, 'the second question')
    expect(other.direction).toBe('rtl')
    expect(other.lines.length).toBeGreaterThanOrEqual(3)
    const rights = other.lines.map((line) => line.right)
    expect(Math.max(...rights) - Math.min(...rights), 'its lines start at one right edge').toBeLessThan(6)
    await clear('the second question')
    await named(RIGHT_TO_LEFT, 'the second question')

    // the chip just let go is picked: its Move button lies over neither strip, now and once graded
    await drop(page, 'card-q2-answer', 'c1')
    const move = page.locator('.sb-style-anchor[data-placement-ready="true"] .sb-style-bar').first()
    const apart = async (when) => {
      await expect(move, `${when}: the Move button shows`).toBeVisible()
      const button = await move.boundingBox(), box = { left: button.x, top: button.y, right: button.x + button.width, bottom: button.y + button.height }
      for (const strip of ['[data-learn-bar]', '[data-check-bar]']) expect(over(box, await rectOf(page, strip)), `${when}: the Move button over ${strip}`).toBe(false)
    }
    await page.waitForTimeout(1200)
    await picture('3-answered')
    await apart('answered')
    await page.locator('[data-check-submit]').click()
    await expect(page.locator('[data-check-status]')).toContainText('Score', { timeout: 30000 })
    await page.waitForTimeout(2500)
    await picture('4-graded')
    await asked(RIGHT_TO_LEFT, 'graded')
    await clear('graded')
    await named(RIGHT_TO_LEFT, 'graded')
    await apart('graded')
    await page.locator('[data-check-prev]').click()
    await page.waitForTimeout(1500)
    await picture('5-first-again')
    await asked(LONG, 'looked at again')
    await clear('looked at again')

    // the same check on a wide screen, both questions
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(played)
    await page.locator('[data-check-next]').waitFor({ timeout: 90000 })
    await page.waitForTimeout(4000)
    await picture('6-wide')
    await asked(LONG, 'on a wide screen')
    await clear('on a wide screen')
    await page.locator('[data-check-next]').click()
    await page.waitForTimeout(1500)
    await picture('7-wide-right-to-left')
    await asked(RIGHT_TO_LEFT, 'the second question on a wide screen')
    await clear('the second question on a wide screen')
    await named(RIGHT_TO_LEFT, 'the second question on a wide screen')
  } finally {
    await page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)
  }
})

test('a small phone with the text twice as large and a question of 300 letters: Submit stays on the screen, the question scrolls', async ({ page }) => {
  const picture = pictured(page), QUESTION = '[data-check-question]'
  await page.setViewportSize({ width: 390, height: 664 })
  await signUp(page)
  try {
    const longest = (LONG + ' ').repeat(3).slice(0, 299) + '?'
    const played = await checkOf(page, [longest, LONG])
    await page.goto(played)
    await page.locator('[data-check-submit]').waitFor({ timeout: 90000 })
    await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {})
    await page.locator(note('card-q1-answer')).waitFor({ timeout: 60000 })
    await page.waitForTimeout(3000)
    const size = () => page.locator(QUESTION).evaluate((el) => ({ all: el.scrollHeight, shown: el.clientHeight, tab: el.tabIndex }))
    const inReach = async (selector, when) => {
      const there = await page.locator(selector).evaluate((el) => {
        const r = el.getBoundingClientRect(), top = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2)
        return { whole: r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, free: Boolean(top && el.contains(top)), at: [r.top, r.bottom].map(Math.round) }
      })
      expect(there, `${when}: ${selector} on the screen`).toMatchObject({ whole: true, free: true })
    }
    // the usual size: all of it, nothing to scroll
    const usual = await size()
    await picture('8-300-letters')
    expect(usual.all, 'the usual size: nothing to scroll').toBeLessThanOrEqual(usual.shown + 1)
    expect(usual.tab, 'nor a stop for Tab').toBe(-1)
    await inReach('[data-check-submit]', 'the usual size')

    // twice as large, as a phone's own text size makes it: every word of the course's strips
    const twice = () => page.evaluate(() => {
      const all = [...document.querySelectorAll('[data-learn-bar], [data-learn-bar] *, [data-check-bar], [data-check-bar] *')].filter((el) => !el.dataset.twice)
      const sizes = all.map((el) => Number.parseFloat(getComputedStyle(el).fontSize))
      all.forEach((el, i) => { el.dataset.twice = '1'; el.style.fontSize = `${sizes[i] * 2}px` })
    })
    await twice()
    await page.waitForTimeout(1200)
    await picture('9-300-letters-twice')
    await inReach('[data-check-submit]', 'twice as large')
    const large = await size()
    expect(large.all, 'twice as large: it scrolls in itself').toBeGreaterThan(large.shown + 20)
    // by keyboard to its last words
    for (let i = 0; i < 80 && !(await page.evaluate((s) => document.activeElement?.matches(s), QUESTION)); i++) await page.keyboard.press('Tab')
    await expect(page.locator(QUESTION), 'Tab reaches it').toBeFocused()
    // Space and Page Up page through it, and take nobody anywhere else
    const scrolled = () => page.locator(QUESTION).evaluate((el) => Math.round(el.scrollTop)), where = page.url()
    await page.keyboard.press('Space')
    // (it glides: the next key is pressed once it stands still)
    let last = -1
    await expect.poll(async () => { const before = last; last = await scrolled(); return last > 10 && last === before }, { message: 'Space scrolls it', intervals: [250] }).toBe(true)
    await page.keyboard.press('PageUp')
    await expect.poll(scrolled, { message: 'Page Up scrolls it back' }).toBe(0)
    expect(page.url(), 'still at this check').toBe(where)
    await expect(page.locator(QUESTION)).toBeFocused()
    await page.keyboard.press('End')
    await expect.poll(() => page.locator(QUESTION).evaluate((el) => {
      const last = document.createRange(); last.setStart(el.lastChild, el.lastChild.length - 5); last.setEnd(el.lastChild, el.lastChild.length)
      const words = last.getBoundingClientRect(), box = el.getBoundingClientRect()
      return words.top >= box.top - 1 && words.bottom <= box.bottom + 1
    }), { message: 'its last words are read' }).toBe(true)
    await picture('10-300-letters-end')
  } finally {
    await page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)
  }
})

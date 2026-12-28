// A quiz that is shared can be taken: someone who opens its link signed out reads the question, turns all questions, and
// answers after one press; no notice lies over it on a phone; presenting it shows one question at a time.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs shared-quiz.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable. SLATEBOX_SHOTS=<dir> saves pictures.
import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(400000)

const QUESTIONS = [
  { type: 'single', prompt: 'Which came first in the shop on Mill Street?', choices: ['The bread oven', 'The blue door'], answer: 'The blue door' },
  { type: 'single', prompt: 'Who painted the door?', choices: ['The baker', 'The miller'], answer: 'The baker' },
]
const RAW = /API token/i
const say = (line) => { console.log(line); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, `${line}\n`) }
const picture = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null)

/**
 * Which of these words a person can read now: drawn on the screen, and at their middle and near both ends nothing opaque lies
 * over them. Words under a notice are not read. → [boolean]
 */
const read = (page, words) => page.evaluate((wanted) => {
  const flat = (text) => String(text).replace(/\s+/g, '').toLowerCase()
  const opaque = (el) => {
    const style = getComputedStyle(el), alpha = /rgba\([^)]*,\s*([\d.]+)\)/.exec(style.backgroundColor)
    return style.backgroundColor !== 'transparent' && Number(style.opacity) > 0.5 && (alpha ? Number(alpha[1]) > 0.5 : true)
  }
  const open = (el, x, y) => {
    for (const over of document.elementsFromPoint(x, y)) {
      if (over === el || el.contains(over) || over.contains(el)) return true
      if (opaque(over)) return false
    }
    return true
  }
  const shown = (el) => {
    const box = el.getBoundingClientRect(), y = box.top + box.height / 2
    if (box.width < 4 || box.height < 4 || box.left < -1 || box.right > innerWidth + 1 || box.top < -1 || box.bottom > innerHeight + 1 || box.height > innerHeight * 0.6) return false
    let seen = 1
    for (let up = el; up instanceof Element; up = up.parentElement) seen *= Number(getComputedStyle(up).opacity)
    return seen > 0.5 && getComputedStyle(el).visibility !== 'hidden' && [0.1, 0.5, 0.9].every((part) => open(el, box.left + box.width * part, y))
  }
  const all = [...document.querySelectorAll('p, span, div, h1, h2, h3, text, tspan, button')]
  // the line that says it, never a box round it: the strip's middle was free while a notice lay over its question
  const says = (el, one) => flat(el.textContent).includes(flat(one))
  return wanted.map((one) => all.some((el) => says(el, one) && ![...el.children].some((inner) => says(inner, one)) && shown(el)))
}, words)

async function sharedQuiz(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await context.newPage()
  await signUpDisposable(page, ORIGIN, 'sharedquiz')
  const { workshop, keys } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: QUESTIONS })
  const call = (method, ...input) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a), [method, input])
  const made = await call('creativeSlates.create', 'workshop', `draft:${JSON.stringify(workshop)}`, randomBytes(9).toString('hex').slice(0, 17))
  const shareId = typeof made === 'string' ? made : made.shareId
  await call('learn.setKey', { shareId, keys })
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.locator('#slateCanvas [data-node-id="column-answers"]').waitFor({ timeout: 90000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.options?.id), null, { timeout: 60000 })
  await page.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'public', permission: 'READ' }))
  return { page, shareId, end: async () => { try { await removeDisposable(page) } finally { await context.close() } } }
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`a visitor reads and answers it at ${width} by ${height}`, async ({ browser }) => {
    const quiz = await sharedQuiz(browser)
    const phone = width < 600, guest = await browser.newContext({ viewport: { width, height }, ...(phone && { isMobile: true, hasTouch: true }) }), view = await guest.newPage()
    try {
      const sent = []
      view.on('websocket', (socket) => socket.on('framesent', ({ payload }) => { if (/learn\.startAttempt|createAnonymous/.test(String(payload))) sent.push(String(payload).slice(0, 120)) }))
      await view.goto(`${ORIGIN}/canvas/${quiz.shareId}?probe=1`)
      await view.locator('#slateCanvas [data-node-id="column-answers"]').waitFor({ timeout: 90000 })
      await view.waitForTimeout(6000)
      await picture(view, `visitor-${width}-1`)
      const body = () => view.evaluate(() => document.body.innerText)
      const first = await read(view, [QUESTIONS[0].prompt, 'Next question', 'Question 1'])
      say(`SHARED visitor ${width} opened ${JSON.stringify({ question: first[0], next: first[1], raw: RAW.test(await body()), sent: sent.length })}`)
      expect.soft(RAW.test(await body()), 'no sentence meant for a program').toBe(false)
      expect.soft(first[0], 'the question is read, nothing over it').toBe(true)
      expect.soft(first[1], 'its Next question button is free').toBe(true)
      expect.soft(sent, 'opening it makes no guest and no attempt').toEqual([])
      const title = await view.evaluate(() => [...document.querySelectorAll('#slateCanvas text')].map((el) => el.textContent.trim()).filter((words) => /^Question \d+$/.test(words)))
      expect.soft(title, 'the heading is the question, not its number').toEqual([])
      const next = view.locator('[data-check-next]')
      expect.soft(await next.isEnabled(), 'the questions turn without an account').toBe(true)
      if (await next.isEnabled()) {
        await next.click()
        await view.waitForTimeout(1500)
        await picture(view, `visitor-${width}-2`)
        expect.soft((await read(view, [QUESTIONS[1].prompt]))[0], 'the second question is read').toBe(true)
        if (phone) await view.locator('[data-check-prev]').click()
      }
      const answer = view.getByRole('button', { name: 'Answer this quiz' })
      await expect(answer, 'one clear button to answer').toBeVisible({ timeout: 3000 })
      await answer.click()
      await expect(view.locator('[data-check-submit]')).toBeVisible({ timeout: 30000 })
      await picture(view, `visitor-${width}-3`)
      expect.soft(await view.evaluate(() => Boolean(window.Meteor.user()?.isAnonymous)), 'a guest now').toBe(true)
      await view.waitForTimeout(1500)
      expect.soft((await read(view, [QUESTIONS[phone ? 0 : 1].prompt]))[0], 'the question they were on still stands').toBe(true)
      expect.soft(RAW.test(await body())).toBe(false)
    } finally { try { await guest.close() } finally { await quiz.end() } }
  })
}

test('a visitor whose stored sign-in is out of date is told how to answer, and nothing else', async ({ browser }) => {
  // the browser holds the old sign-in once, as a person's does: put there again at every load, each refusal (which loads the
  // page again without it, sso.jsx) would meet it again, without end
  const old = { 'Meteor.loginToken': 'a-token-from-long-ago', 'Meteor.userId': 'nobodyNobody12345', 'Meteor.loginTokenExpires': new Date(Date.now() + 86400000).toString() }
  const quiz = await sharedQuiz(browser), guest = await browser.newContext({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [{ origin: new URL(ORIGIN).origin, localStorage: Object.entries(old).map(([name, value]) => ({ name, value })) }] } }), view = await guest.newPage()
  let loads = 0, refusals = 0
  view.on('domcontentloaded', () => { loads += 1 })
  view.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => { if (/logged out by the server/i.test(String(payload))) refusals += 1 }))
  try {
    await view.goto(`${ORIGIN}/canvas/${quiz.shareId}?probe=1`)
    await view.locator('#slateCanvas [data-node-id="column-answers"]').waitFor({ timeout: 90000 })
    await view.waitForTimeout(8000)
    await picture(view, 'visitor-old-sign-in')
    const bar = await view.locator('[data-check-bar]').innerText()
    say(`SHARED old sign-in ${JSON.stringify(bar)}`)
    await expect(view.getByRole('button', { name: 'Answer this quiz' })).toBeVisible({ timeout: 3000 })
    expect.soft(/sign in to do this|API token/i.test(bar), 'no refusal beside the button').toBe(false)
    say(`SHARED old sign-in: refused ${refusals}, loaded ${loads}`)
    expect.soft(refusals, 'the server refused it, so this is what it says it is').toBeGreaterThan(0)
    expect.soft(loads, 'the page loads again once at most, never in a circle').toBeLessThanOrEqual(2)
    expect.soft(await view.evaluate(() => localStorage.getItem('Meteor.loginToken')), 'and the old sign-in is gone from the browser').toBeNull()
  } finally { try { await guest.close() } finally { await quiz.end() } }
})

/** What eight steps of a presentation show, each read once it stands. */
async function played(page, name) {
  const steps = []
  for (let step = 0; step < 8; step += 1) {
    await page.waitForTimeout(4500)
    const [one, two, a1, b1, a2, b2] = await read(page, [...QUESTIONS.map(({ prompt }) => prompt), ...QUESTIONS.flatMap(({ choices }) => choices)])
    steps.push({ one, two, boardOne: a1 && b1, boardTwo: a2 && b2 })
    say(`SHARED ${name} step ${step} ${JSON.stringify(steps.at(-1))}`)
    await picture(page, `${name}-${step}`)
    await page.keyboard.press('ArrowRight')
  }
  expect.soft(steps.some((step) => step.one && step.boardOne && !step.two && !step.boardTwo), `${name}: a step with question 1 and its own board alone`).toBe(true)
  expect.soft(steps.some((step) => step.two && step.boardTwo && !step.one && !step.boardOne), `${name}: a step with question 2 and its own board alone`).toBe(true)
}

test('presenting it, and its published presentation, show one question at a time', async ({ browser }) => {
  const quiz = await sharedQuiz(browser), { page } = quiz
  try {
    await page.goto(`${ORIGIN}/canvas/${quiz.shareId}?present=1&probe=1`)
    await expect(page.getByRole('button', { name: 'Exit presentation' })).toBeVisible({ timeout: 90000 })
    await played(page, 'presenting')
    // on the bar itself where it is wide enough, else behind its More button
    const publish = page.getByRole('button', { name: 'Publish presentation' })
    if (!await publish.isVisible()) await page.getByRole('button', { name: 'More presenter options' }).click({ timeout: 60000 })
    await publish.click({ timeout: 60000 })
    await expect.poll(() => page.evaluate((slateShareId) => window.Meteor.callAsync('presentations.forPlayer', { slateShareId, asPublished: false }).then((all) => Boolean(all?.presentations?.some((row) => row.isPublished))), quiz.shareId), { timeout: 60000 }).toBe(true)
    const guest = await browser.newContext({ viewport: { width: 1440, height: 900 } }), view = await guest.newPage()
    try {
      await view.goto(`${ORIGIN}/present/${quiz.shareId}`)
      await view.waitForTimeout(6000)
      await played(view, 'published')
    } finally { await guest.close() }
  } finally { await quiz.end() }
})

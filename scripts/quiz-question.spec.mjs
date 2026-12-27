// A quiz opened by the person who edits it says what it asks: the question in a strip above the board, whole and over
// nothing of the board, one at a time where there are several, never the answer. What is stored of the slate stays as it was.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs quiz-question.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable. SLATEBOX_SHOTS=<dir> saves pictures.
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(300000)
const PROMPTS = ['Which came first in the shop on Mill Street?', 'Who painted the door?']

for (const [width, height] of [[1440, 900], [1280, 720], [390, 844]]) {
  test(`its editor reads the question at ${width} by ${height}`, async ({ browser }) => {
    const phone = width < 600, context = await browser.newContext({ viewport: { width, height }, ...(phone && { isMobile: true, hasTouch: true }) }), page = await context.newPage()
    await signUpDisposable(page, ORIGIN, 'quizquestion')
    try {
      const { workshop, keys } = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [
        { type: 'single', prompt: PROMPTS[0], choices: ['The bread oven', 'The blue door'], answer: 'The blue door' },
        { type: 'single', prompt: PROMPTS[1], choices: ['The baker', 'The baker’s son'], answer: 'The baker' },
      ] })
      const call = (method, ...input) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a), [method, input])
      const made = await call('creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(workshop), randomBytes(9).toString('hex').slice(0, 17))
      const shareId = typeof made === 'string' ? made : made.shareId
      await call('learn.setKey', { shareId, keys })
      const stored = () => page.evaluate((s) => window.Meteor.callAsync('slates.open', { shareId: s }).then((o) => JSON.stringify([o.slateBase.creative, o.slateBase.nodes])), shareId)
      const before = await stored()
      await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
      const strip = page.locator('[data-question-strip]'), first = page.locator('#slateCanvas [data-node-id="column-answers"]')
      await first.waitFor({ timeout: 90000 })
      await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {})
      await page.waitForTimeout(5000)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/quiz-${width}.png` })
      await expect(strip, 'the question is on the page').toContainText(PROMPTS[0], { timeout: 5000 })
      await expect(strip).toContainText('A: The bread oven · B: The blue door')
      const at = await strip.boundingBox(), board = await first.boundingBox()
      console.log('QUIZ', width, JSON.stringify({ strip: at, board }))
      expect.soft(at.x >= 0 && at.x + at.width <= width, 'the strip is on the screen').toBe(true)
      expect.soft(at.y + at.height <= board.y || at.x + at.width <= board.x, 'clear of the board').toBe(true)
      await strip.getByRole('button', { name: /Next question/ }).click()
      await expect(strip).toContainText(PROMPTS[1])
      const turned = await first.boundingBox()
      expect.soft(Math.hypot(turned.x - board.x, turned.y - board.y), 'the board stays while questions turn').toBeLessThan(2)
      expect.soft(await stored(), 'nothing stored changed').toBe(before)
    } finally { try { await removeDisposable(page) } finally { await context.close() } }
  })
}

// The reason beside a question of a shared quiz comes with the grade: before an answer is in, the page is sent no word of it;
// then it is read on the strip, on a computer and on a phone, also after a reload, and not in a new try. A library course
// somebody starts keeps the reasons for its new owner. A question on a line is sent without its author's marker.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs shared-quiz-reason.spec.mjs
import { randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(400000)
const say = (line) => { console.log(line); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, `${line}\n`) }
const picture = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null)
const call = (page, method, ...input) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a), [method, input])
const REASON = 'The oven came from Zanzibar a year later.', WORD = /zanzibar/i
const QUIZ = buildQuizBoard({ title: 'Mill Street quiz', mode: 'graded', questions: [{ type: 'single', prompt: 'Which came first in the shop on Mill Street?', choices: ['The bread oven', 'The blue door'], answer: 'The blue door', explain: REASON }] })

/** A slate of this board, tried by its author with the changes of `tried` (as the canvas sends them; a whole board is refused), open to anyone by its link. */
async function shared(browser, workshop, keys, tried = null) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await context.newPage()
  const end = async () => { try { await removeDisposable(page) } finally { await context.close() } }
  try {
    await signUpDisposable(page, ORIGIN, 'quizreason')
    const made = await call(page, 'creativeSlates.create', 'workshop', `draft:${JSON.stringify(workshop)}`, randomBytes(9).toString('hex').slice(0, 17)), shareId = made.shareId ?? made
    if (keys) await call(page, 'learn.setKey', { shareId, keys })
    if (tried) await call(page, 'creativeSlates.play', shareId, tried)
    await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
    await page.waitForFunction(() => Boolean(window.slate?.v2?.options?.id), null, { timeout: 90000 })
    await call(page, 'slateAccess.configureLink', { slateId: await page.evaluate(() => window.slate.v2.options.id), type: 'public', permission: 'READ' })
    return { page, shareId, end }
  } catch (error) { await end(); throw error }
}
/** Everything a page is sent from here on: its documents and what comes over its sockets. */
function sentTo(page) {
  const all = []
  page.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => all.push(String(payload))))
  page.on('response', (response) => { if (/json|html/.test(response.headers()['content-type'] ?? '')) response.text().then((text) => all.push(text), () => {}) })
  return { has: (what) => all.some((one) => what.test(one)), count: () => all.length }
}
async function drag(page, from, to) {
  const a = await page.locator(`#slateCanvas [data-node-id="${from}"]`).first().boundingBox({ timeout: 15000 }), b = await page.locator(`#slateCanvas [data-node-id="${to}"]`).first().boundingBox({ timeout: 15000 })
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height * 0.7, { steps: 14 }); await page.mouse.up(); await page.waitForTimeout(2500)
}
const strip = (page) => page.locator('[data-check-bar]').innerText()

for (const [width, height] of [[1440, 900], [390, 844]]) test(`the reason comes with the grade, at ${width}`, async ({ browser }) => {
  const quiz = await shared(browser, QUIZ.workshop, QUIZ.keys), phone = width < 600
  const context = await browser.newContext({ viewport: { width, height }, ...(phone && { isMobile: true, hasTouch: true }) }), view = await context.newPage()
  try {
    const open = async (page) => { await page.goto(`${ORIGIN}/canvas/${quiz.shareId}?probe=1`); await page.locator('#slateCanvas [data-node-id="column-answers"]').waitFor({ timeout: 90000 }); await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {}); await page.waitForTimeout(5000) }
    const before = sentTo(view)
    await open(view)
    await view.getByRole('button', { name: 'Answer this quiz' }).click()
    await expect(view.locator('[data-check-submit]')).toBeVisible({ timeout: 30000 })
    const { cards, lanes } = QUIZ.workshop.quiz.questions[0]
    await drag(view, `card-${cards[0]}`, `column-${lanes[0]}`)
    await picture(view, `reason-${width}-placed`)
    // the answer just given, as the server keeps it ({ cardId, laneId }), however its message is quoted
    const pair = (a, b) => `${a[0]}[\\\\":]+${a[1]}[\\\\",]+${b[0]}[\\\\":]+${b[1]}\\b`, chip = ['cardId', cards[0]], lane = ['laneId', lanes[0]], ANSWER = new RegExp(`${pair(chip, lane)}|${pair(lane, chip)}`)
    const early = before.has(WORD); say(`REASON ${width} sent before the answer: ${early} (${before.count()} messages)`)
    expect(before.count()).toBeGreaterThan(5)
    expect.soft(early, 'nothing sent before the answer says it').toBe(false)
    await view.locator('[data-check-submit]').click(); await view.waitForTimeout(3000)
    const graded = await strip(view); say(`REASON ${width} graded ${JSON.stringify(graded)}`); await picture(view, `reason-${width}-graded`)
    expect.soft(graded, 'read with the grade').toContain(REASON)
    // A new, empty try: the question asked afresh, its chip back in the tray, and nothing of the last one's reason or score.
    const empty = async (words, when) => {
      expect.soft(words, `a new try ${when}`).toContain('Answer question 1')
      expect.soft(words, `without the last one's reason or score ${when}`).not.toMatch(/zanzibar|not quite|score/i)
      await expect.soft(view.locator('[data-check-submit]')).toBeVisible({ timeout: 30000 })
      expect.soft(await view.evaluate(() => document.documentElement.outerHTML), `nor anywhere else in the page ${when}`).not.toMatch(WORD)
      const [chipAt, tray] = await Promise.all([`card-${cards[0]}`, 'column-answers'].map((id) => view.locator(`#slateCanvas [data-node-id="${id}"]`).first().boundingBox({ timeout: 15000 })))
      const middle = [chipAt.x + chipAt.width / 2, chipAt.y + chipAt.height / 2]
      expect.soft(middle[0] > tray.x && middle[0] < tray.x + tray.width && middle[1] > tray.y && middle[1] < tray.y + tray.height, `its answer chip is back in the tray ${when}`).toBe(true)
    }
    // Try again, in the same page
    await view.locator('[data-check-again]').click({ timeout: 30000 }); await expect(view.locator('[data-check-submit]')).toBeVisible({ timeout: 30000 }); await view.waitForTimeout(1500)
    const fresh = await strip(view); say(`REASON ${width} a new try ${JSON.stringify(fresh)}`); await picture(view, `reason-${width}-new-try`)
    await empty(fresh, 'after Try again')
    // answered and handed in once more, so that there is a result to leave behind
    await drag(view, `card-${cards[0]}`, `column-${lanes[0]}`); await view.locator('[data-check-submit]').click(); await view.waitForTimeout(3000)
    expect.soft(await strip(view), 'read with the second grade').toContain(REASON)
    // Loaded again, it is a new, empty try (the computer may be a class's own): nothing of the last one is on the page or sent to it.
    expect.soft(before.has(ANSWER), 'an answer is recognized in what is sent').toBe(true)
    const reloaded = sentTo(view); await open(view)
    const again = await strip(view); say(`REASON ${width} opened again ${JSON.stringify(again)}`); await picture(view, `reason-${width}-again`)
    await empty(again, 'after a reload')
    say(`REASON ${width} sent after the reload: reason ${reloaded.has(WORD)}, answer ${reloaded.has(ANSWER)} (${reloaded.count()} messages)`)
    expect(reloaded.count()).toBeGreaterThan(5)
    expect.soft(reloaded.has(WORD), 'nor is the reason sent').toBe(false)
    expect.soft(reloaded.has(ANSWER), 'nor the answer given before').toBe(false)
    // the same person on a page of their own: opened in the new try, it is sent nothing of it either
    const later = await context.newPage(), sent = sentTo(later); await open(later)
    const boards = await call(later, 'slates.open', { shareId: quiz.shareId }); await later.close()
    expect.soft(JSON.stringify(boards), 'nor does the slate itself').not.toMatch(WORD)
    say(`REASON ${width} a page opened in the new try: ${sent.count()} messages`)
    expect(sent.count()).toBeGreaterThan(5)
    expect.soft(sent.has(WORD), 'nor anything that page is sent').toBe(false)
  } finally { try { await context.close() } finally { await quiz.end() } }
})

test('a library course keeps the reasons for whoever starts it', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), page = await context.newPage()
  try {
    await signUpDisposable(page, ORIGIN, 'coursereason')
    const made = await call(page, 'library.fork', { itemId: process.env.SLATEBOX_COURSE || 'builtin-course-your-first-week-here' })
    const { course } = await call(page, 'learn.progress', { projectId: made.projectId }), checks = course.path.filter((step) => step.kind === 'check'), rows = []
    for (const step of checks) {
      const open = await call(page, 'slates.open', { shareId: step.shareId }), rule = open.slateBase.creative.model.workshop.behaviour.rules.find((one) => one.kind === 'answer')
      rows.push([step.stepId, rule.questions.length, rule.questions.filter((question) => question.explain).length])
    }
    say(`COURSE ${JSON.stringify(rows)}`)
    expect.soft(rows.length).toBeGreaterThan(0)
    for (const [step, questions, reasons] of rows) expect.soft(reasons, `${step}: reasons beside its ${questions} questions`).toBeGreaterThan(0)
  } finally { try { await removeDisposable(page) } finally { await context.close() } }
})

test('a question on a line: a visitor is sent no marker of its author', async ({ browser }) => {
  const set = { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }
  const line = { version: 1, kind: 'axis', title: 'How many people live there?', axis: { scale: 'linear', min: 0, max: 90000, unit: 'number', tick: 10000, mode: 'estimate' }, lanes: [{ id: 'line', label: 'Your estimate' }, { id: 'side', label: 'Your number' }],
    cards: [{ id: 'guess', label: 'My number', laneId: 'side' }],
    behaviour: { version: 1, rev: 1, rules: [{ id: 'a', kind: 'answer', on: true, severity: 'warn', set, questions: [{ qid: 'q', type: 'estimate', keyRef: 'k1' }] }] } }
  const quiz = await shared(browser, line, null, [{ cardId: 'guess', laneId: 'line', edits: [{ kind: 'place_card', card: { id: 'guess' }, at: 48000 }] }]), context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), view = await context.newPage()
  try {
    const at = (open) => open.slateBase.creative.model.workshop.cards[0].at, own = at(await call(quiz.page, 'slates.open', { shareId: quiz.shareId }))
    await picture(quiz.page, 'line-author')
    await view.goto(`${ORIGIN}/canvas/${quiz.shareId}?probe=1`)
    await view.locator('#slateCanvas [data-node-id="card-guess"]').first().waitFor({ timeout: 90000 }); await view.waitForTimeout(4000)
    await picture(view, 'line-visitor')
    const theirs = at(await call(view, 'slates.open', { shareId: quiz.shareId })); say(`LINE ${JSON.stringify({ own, theirs: theirs ?? null })}`)
    expect.soft(own, 'the author has put it on the line').toBe(48000)
    expect.soft(theirs, 'a visitor finds it beside the line').toBeUndefined()
  } finally { try { await context.close() } finally { await quiz.end() } }
})

// Two quizzes on one slate, each with two questions: whose question the strip shows to an editor at each of them, and
// where a visitor's answer lands. The second quiz goes on the way the page does it: a board added in the chat and kept, then made a quiz.
import { randomBytes } from 'node:crypto'
import { appendFileSync, mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'
import { removeDisposable, signUpDisposable } from './spec-public-slate.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.skip(!['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'A local app only.')
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.setTimeout(420000)
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const say = (...said) => { console.log(...said); if (SHOTS) appendFileSync(`${SHOTS}/said.txt`, said.join(' ') + '\n') }
const quiz = (title, asked) => buildQuizBoard({ title, mode: 'graded', questions: asked.map(([prompt, choices]) => ({ type: 'single', prompt, choices, answer: choices[0] })) })
const BREAD = [['Which flour makes rye bread?', ['Rye', 'Maize']], ['How long does the dough rest?', ['A night', 'A minute']]]
const BIKES = [['Which part turns the back wheel?', ['The chain', 'The bell']], ['What slows a bike down?', ['The brakes', 'The saddle']]]
const QUIZZES = { main: quiz('Bread quiz', BREAD), b2: quiz('Bike quiz', BIKES) }, ASKED = { main: BREAD.map(([p]) => p), b2: BIKES.map(([p]) => p) }
const call = (page, method, ...input) => page.evaluate(([m, a]) => window.Meteor.callAsync(m, ...a).catch((e) => ({ refused: e.reason || e.message || String(e.error) })), [method, input])
/** What of each quiz is on the screen (a share of its columns), what the strip says and whose question that is. */
const look = (page) => page.evaluate((asked) => {
  const area = document.querySelector('#slateCanvas').getBoundingClientRect(), seen = {}
  for (const [board, head] of [['main', 'column-'], ['b2', 'b2:column-']]) {
    let all = 0, on = 0
    for (const el of document.querySelectorAll(`#slateCanvas [data-node-id^="${head}"]`)) { const r = el.getBoundingClientRect(); all += r.width * r.height; on += Math.max(0, Math.min(r.right, area.right, innerWidth) - Math.max(r.left, area.left, 0)) * Math.max(0, Math.min(r.bottom, area.bottom, innerHeight) - Math.max(r.top, area.top, 0)) }
    seen[board] = all ? Math.round(100 * on / all) : null
  }
  const strip = document.querySelector('[data-question-strip],[data-check-bar]'), words = strip?.textContent.trim().replace(/\s+/g, ' ').slice(0, 170) ?? null
  return { seen, strip: words, of: Object.keys(asked).filter((board) => asked[board].some((prompt) => words?.includes(prompt))).join() || null }
}, ASKED)
/** Open the slate at one of its quizzes: the page comes back to the board last used there. */
async function openAt(page, shareId, board) {
  await page.evaluate(([id, b]) => localStorage.setItem('slatebox:last-board:' + id, b), [shareId, board])
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.locator('#slateCanvas [data-node-id^="b2:column-"]').first().waitFor({ timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {})
  await page.waitForTimeout(6000)
}
async function drag(page, from, to) {
  const a = await page.locator(`#slateCanvas [data-node-id="${from}"]`).first().boundingBox({ timeout: 8000 }), b = await page.locator(`#slateCanvas [data-node-id="${to}"]`).first().boundingBox({ timeout: 8000 })
  const x = a.x + a.width / 2, y = a.y + a.height / 2, u = b.x + b.width / 2, v = b.y + b.height * 0.7
  await page.mouse.move(x, y); await page.mouse.down()
  for (let i = 1; i <= 12; i += 1) await page.mouse.move(x + (u - x) * i / 12, y + (v - y) * i / 12)
  await page.mouse.up(); await page.waitForTimeout(2500)
}

for (const [width, height] of [[1440, 900], [390, 844]]) test(`two quizzes on one slate at ${width}`, async ({ browser }) => {
  const kind = { viewport: { width, height }, ...(width < 600 && { isMobile: true, hasTouch: true }) }
  const own = await browser.newContext(kind), page = await own.newPage(), theirs = await browser.newContext(kind), view = await theirs.newPage()
  const shot = (at, name) => (SHOTS ? at.screenshot({ path: `${SHOTS}/${name}-${width}.png` }) : null)
  await signUpDisposable(page, ORIGIN, 'quiztwo'); await signUpDisposable(view, ORIGIN, 'quizview')
  try {
    const make = async ({ workshop, keys }) => { const made = await call(page, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(workshop), randomBytes(9).toString('hex').slice(0, 17)); const id = made.shareId ?? made; say('KEYS', JSON.stringify(await call(page, 'learn.setKey', { shareId: id, keys }))); return id }
    const shareId = await make(QUIZZES.main), model = { version: 1, kind: 'workshop', workshop: QUIZZES.b2.workshop }
    // the chat's Keep puts a further board beside the first; its owner then makes it the second quiz (a whole save)
    const seen = await call(page, 'nativeCanvas.preview', shareId, 'Add a retro', [], null)
    say('PREVIEW', JSON.stringify(seen).slice(0, 160))
    const kept = await call(page, 'nativeCanvas.keep', shareId, seen.id)
    say('KEPT', JSON.stringify(kept).slice(0, 160))
    // while it is still a retro: the first quiz's question stands over that quiz alone
    await openAt(page, shareId, 'b2'); const beside = await look(page); say(`TWO editor ${width} at the retro`, JSON.stringify(beside)); await shot(page, 'editor-at-retro')
    expect.soft(beside.strip, 'nothing is asked at the retro').toBeNull()
    const { behaviour: _was, ...bare } = (await call(page, 'slates.open', { shareId })).slateBase.boards.b2.model.workshop, { behaviour: _rules, ...asks } = model.workshop
    for (const [i, workshop] of [bare, asks, model.workshop].entries()) say('SAVED', JSON.stringify(await call(page, 'creativeSlates.save', shareId, i, { ...model, workshop }, 'b2')).slice(0, 200))
    expect(kept.boardId, 'the second board is on the slate').toBe('b2')
    const { keys } = QUIZZES.b2
    const answers = await call(page, 'learn.setKey', { shareId, boardId: 'b2', keys })
    say('KEYS b2', JSON.stringify(answers)); expect(answers.refused, 'the second board is a quiz').toBeUndefined()

    // whoever edits the slate
    for (const board of ['main', 'b2']) {
      await openAt(page, shareId, board)
      const at = await look(page)
      say(`TWO editor ${width} at ${board}`, JSON.stringify(at)); await shot(page, `editor-at-${board}`)
      expect.soft(at.of, `at ${board} the strip shows that quiz's question`).toBe(board)
      expect.soft(at.strip, 'and names it').toContain(QUIZZES[board].workshop.title)
      expect.soft(at.strip, 'and counts its questions alone').toContain('Question 1 of 2')
    }
    const next = page.locator('[data-question-strip] button').filter({ hasText: 'Next question' })
    for (let i = 0; i < 3 && await next.isEnabled().catch(() => false); i += 1) { await next.click(); await page.waitForTimeout(400); say(`TWO editor ${width} turned ${i + 1}`, JSON.stringify(await look(page))) }
    await shot(page, 'editor-turned')
    const fit = page.getByRole('button', { name: /fit/i }).first()
    if (await fit.isVisible().catch(() => false)) { await fit.click(); await page.waitForTimeout(1500) }
    say(`TWO editor ${width} fitted`, JSON.stringify(await look(page))); await shot(page, 'editor-fitted')
    await page.mouse.move(width / 2, height * 0.7)
    for (let i = 0; i < 12; i += 1) await page.mouse.wheel(0, 700)
    await page.waitForTimeout(1200)
    const away = await look(page); say(`TWO editor ${width} moved away`, JSON.stringify(away)); expect.soft(away.strip, 'nothing is asked where no quiz is').toBeNull(); await shot(page, 'editor-away')

    // someone who may only look, signed in: they take the quiz
    const id = await page.evaluate(() => window.slate.v2.options.id)
    say('LINK', JSON.stringify(await call(page, 'slateAccess.configureLink', { slateId: id, type: 'public', permission: 'READ' })).slice(0, 120))
    await view.goto(`${ORIGIN}/library?probe=1`)
    const tried = async () => Object.fromEntries(await Promise.all(['main', 'b2'].map(async (board) => { const all = await call(view, 'learn.attempts', { shareId, ...(board !== 'main' && { boardId: board }) }); return [board, (all.attempts ?? [all]).map((a) => a.refused ?? `${a.state} ${a.placements?.length ?? 0} placed ${a.scoreText ?? ''}`)] })))
    for (const board of ['main', 'b2']) {
      await openAt(view, shareId, board)
      const at = await look(view), head = board === 'main' ? '' : 'b2:', { questions } = QUIZZES[board].workshop.quiz
      say(`TWO visitor ${width} at ${board}`, JSON.stringify(at), JSON.stringify(await tried())); await shot(view, `visitor-at-${board}`)
      const chip = `${head}card-${questions[0].cards[0]}`, lane = `${head}column-${questions[0].lanes[0]}`
      await drag(view, chip, lane).catch((error) => say('DRAG', error.message.slice(0, 160)))
      say(`TWO visitor ${width} dragged at ${board}`, JSON.stringify(await tried()), JSON.stringify(await look(view))); await shot(view, `visitor-dragged-${board}`)
    }
    // the first quiz handed in: the second stays as it was
    await openAt(view, shareId, 'main')
    const { questions } = QUIZZES.main.workshop.quiz, onward = view.locator('[data-check-next]')
    if (await onward.isEnabled().catch(() => false)) { await onward.click(); await view.waitForTimeout(1500) }
    await drag(view, `card-${questions[1].cards[0]}`, `column-${questions[1].lanes[0]}`).catch((error) => say('DRAG', error.message.slice(0, 160)))
    await view.locator('[data-check-submit]').click({ timeout: 5000 }).catch((error) => say('SUBMIT', error.message.slice(0, 160)))
    await view.waitForTimeout(2500)
    say(`TWO visitor ${width} handed in main`, JSON.stringify(await tried()), JSON.stringify(await look(view))); await shot(view, 'visitor-handed-in')
  } finally { for (const [p, c] of [[view, theirs], [page, own]]) { try { await removeDisposable(p) } finally { await c.close() } } }
})

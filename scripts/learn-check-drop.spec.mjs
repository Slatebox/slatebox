// A dropped answer chip stays where it was let go (owner report 2026-12-03 on TEST: "the nodes flip back to the answers
// column every time i drop them - and i think i got it right, but there was no feedback?"). On a slow connection the
// canvas redrew the check from the attempt before learn.answer had come back, so the chip went back to the tray, and a
// second drop made meanwhile was refused as stale and stayed there. The learner here is the course's owner (Start
// course copies it into a project of their own), the person who saw it. learn.answer is slowed to 1.5 s in the page.
//   1. drop q1's chip into the 1st column: still there 250 ms later, while its answer is on the way;
//   2. drop a second chip before the first answer is back: both stay, nothing is refused;
//   3. a redraw from the attempt (turn to question 2 and back): both still placed;
//   4. reload: placements come back from the attempt;
//   5. Submit: the strip says the score.
// Against a deployed app (a disposable .invalid account, removed at the end; ?probe=1 marks the traffic):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test learn-check-drop.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable accounts: a local app or test only.')
test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.setTimeout(240000)

const call = async (page, method, ...input) => {
  const answer = await page.evaluate(async ([m, a]) => {
    try { return { ok: true, value: await window.Meteor.callAsync(m, ...a) } } catch (e) { return { ok: false, error: `${e.error}: ${e.reason || e.message}` } }
  }, [method, input])
  if (!answer.ok) throw new Error(`${method} refused: ${answer.error}`)
  return answer.value
}
const box = (page, id) => page.evaluate((id) => {
  const el = document.querySelector(`#slateCanvas [data-node-id="${id}"]`)
  if (!el) return null
  const r = el.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, h: r.height, left: r.left, right: r.right }
}, id)
// Which column a chip is drawn in: the column note its centre sits over.
const columnOf = (page, id) => page.evaluate((id) => {
  const chip = document.querySelector(`#slateCanvas [data-node-id="${id}"]`)?.getBoundingClientRect()
  if (!chip) return null
  const x = chip.x + chip.width / 2
  for (const el of document.querySelectorAll('#slateCanvas [data-node-id^="column-"]')) {
    const r = el.getBoundingClientRect()
    if (x >= r.left && x <= r.right) return el.getAttribute('data-node-id').slice('column-'.length)
  }
  return null
}, id)
async function drag(page, from, to) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + (to.x - from.x) * i / 10, from.y + (to.y - from.y) * i / 10)
  await page.mouse.up()
}
const slowAnswers = (page, ms) => page.evaluate((ms) => {
  const real = window.Meteor.callAsync
  window.Meteor.callAsync = function (method, ...args) {
    return method === 'learn.answer' ? new Promise((resolve) => setTimeout(resolve, ms)).then(() => real.call(this, method, ...args)) : real.call(this, method, ...args)
  }
}, ms)
async function openStep(page, url) {
  await page.goto(url + '&probe=1')
  await page.waitForFunction(() => Boolean(window.Meteor?.callAsync), null, { timeout: 60000 })
  await page.waitForSelector('[data-check-bar]', { timeout: 90000 })
  await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id^="card-q1-"]').length > 0, null, { timeout: 60000 })
  await page.waitForFunction(() => !/Opening your attempt/.test(document.querySelector('[data-check-bar]')?.innerText || ''), null, { timeout: 30000 })
}

test('a dropped chip stays put: while its answer is on the way, after a redraw and after a reload', async ({ page }) => {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => Boolean(window.Accounts), null, { timeout: 60000 })
  const email = `lp-drop-${randomBytes(4).toString('hex')}@slatebox.invalid`
  await page.evaluate(({ e, p }) => new Promise((res, rej) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'drop', lastName: 'Probe' } }, (err) => (err ? rej(err) : res()))), { e: email, p: randomBytes(12).toString('hex') + 'A1!' })
  console.log('account:', email)
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()), null, { timeout: 30000 })
  try {
    // A course of one check step, made the way an author makes one (the library's own courses are held back until the
    // guided player ships): a check board on a slate of theirs with its answers kept apart, put in a project, the
    // project made a course. Its author takes it on the step, as the owner who reported it did.
    const { workshop, keys } = buildQuizBoard({ title: 'Drop check', mode: 'graded', questions: [
      { type: 'order', prompt: 'Put these in the order they happened, first to last.', items: ['Deep Blue beats Kasparov', 'AlexNet wins ImageNet', 'AlphaGo beats Lee Sedol'] },
      { type: 'truefalse', prompt: 'The transformer paper came out in 2017.', answer: true },
    ] })
    const made = await call(page, 'creativeSlates.create', 'workshop', 'draft:' + JSON.stringify(workshop), randomBytes(16).toString('hex').replace(/[^a-zA-Z0-9]/g, '').slice(0, 17).padEnd(17, 'a'))
    const draft = { shareId: typeof made === 'string' ? made : made.shareId }
    await call(page, 'learn.setKey', { shareId: draft.shareId, keys })
    const project = await call(page, 'projects.create', { name: 'Drop check course' })
    const projectId = project.projectId ?? project.id ?? project._id
    await call(page, 'projects.moveSlate', { shareId: draft.shareId, projectId })
    await call(page, 'learn.setCourse', { projectId, course: { title: 'Drop check course', path: [{ stepId: 'check-1', kind: 'check', shareId: draft.shareId }] } })
    const step = { url: `${ORIGIN}/canvas/${draft.shareId}?learn=${projectId}` }
    await openStep(page, step.url)
    await slowAnswers(page, 1500)
    const chips = await page.evaluate(() => [...document.querySelectorAll('#slateCanvas [data-node-id^="card-q1-"]')].map((e) => e.getAttribute('data-node-id')))
    expect(chips.length).toBeGreaterThan(1)
    const [first, second] = chips
    const target = async (lane) => { const c = await box(page, `column-${lane}`); return { x: c.x, y: c.top + c.h * 0.6 } }

    // 1. Let go in the 1st column: drawn there while learn.answer is on the way.
    await drag(page, await box(page, first), await target('c1'))
    await page.waitForTimeout(250)
    expect(await columnOf(page, first)).toBe('c1')
    // 2. A second chip before the first answer is back.
    await drag(page, await box(page, second), await target('c2'))
    await page.waitForTimeout(250)
    expect(await columnOf(page, first)).toBe('c1')
    expect(await columnOf(page, second)).toBe('c2')
    // Both answered, nothing refused.
    await expect(page.locator('[data-check-status]')).toContainText('1 of', { timeout: 10000 })
    await page.waitForTimeout(3500)
    expect(await columnOf(page, first)).toBe('c1')
    expect(await columnOf(page, second)).toBe('c2')
    // [data-check-said] is drawn only when there is something to say: absent, or present without a refusal.
    const said = page.locator('[data-check-said]')
    if (await said.count()) await expect(said).not.toContainText(/another tab|did not go through/)

    // 3. Redrawn from the attempt: question 2, then back.
    await page.locator('[data-check-next]').click()
    await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id^="card-q2-"]').length > 0, null, { timeout: 15000 })
    await page.locator('[data-check-prev]').click()
    await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id^="card-q1-"]').length > 0, null, { timeout: 15000 })
    await page.waitForTimeout(800)
    expect(await columnOf(page, first)).toBe('c1')
    expect(await columnOf(page, second)).toBe('c2')

    // 4. Reload: the placements come back from the attempt.
    await openStep(page, step.url)
    await page.waitForTimeout(1500)
    expect(await columnOf(page, first)).toBe('c1')
    expect(await columnOf(page, second)).toBe('c2')

    // 5. Submit with a question left: nothing is graded, the strip opens that question and says so.
    await page.locator('[data-check-submit]').click()
    await expect(page.locator('[data-check-status]')).toContainText('Answer question 2', { timeout: 30000 })
    await page.waitForFunction(() => document.querySelectorAll('#slateCanvas [data-node-id^="card-q2-"]').length > 0, null, { timeout: 15000 })
    await page.waitForTimeout(800)
    const [guess] = await page.evaluate(() => [...document.querySelectorAll('#slateCanvas [data-node-id^="card-q2-"]')].map((e) => e.getAttribute('data-node-id')))
    await drag(page, await box(page, guess), await target('c1'))
    await expect(page.locator('[data-check-status]')).not.toContainText('Answer question 2', { timeout: 15000 })
    expect(await columnOf(page, guess)).toBe('c1')
    // Everything answered: graded, the strip says the score.
    await page.locator('[data-check-submit]').click()
    await expect(page.locator('[data-check-status]')).toContainText('Score', { timeout: 30000 })
  } finally {
    await page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)
  }
})

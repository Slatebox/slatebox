// The finish line on a local build (2026-12-10: 77 starts, 0 completions ever; no learner had ever reached the end
// screen). A fresh browser, as a fresh guest who saves an account, on Security awareness (a short built-in course):
//   1. the course page offers "Full course" and "Quick run, about 10 minutes" side by side, at 1440 and at 390;
//   2. ?run=quick plays the quick run under "Quick run · Security awareness"; its stops are walked on the server's
//      clock (each lesson read, each board answered right, as the player sends them), and its finale shows "You
//      finished the quick run…" with Continue the full course: no badge yet;
//   3. Continue the full course opens the first stop the badge still needs; the rest of the course is walked the
//      same way, the finale says the course is done, and the certificate (the end screen) opens.
// The answers are worked out here from the course's own compile (the server compiles the same script the same way);
// they go through the app's real methods (learn.courseStep, learn.respond) from the page, as the player calls them.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-finish-line.spec.mjs
// SLATEBOX_SHOTS names a folder for the screenshots (desktop and 390). SLATEBOX_CHROMIUM names a Chromium executable
// (else the installed Chrome). A local app or TEST only: it makes an account.
import { expect, test } from '@playwright/test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { QUICK_WORDS, quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { savePoint } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { READ_DWELL_SECONDS } from '../web/app/imports/api/common/learn/course-model.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Makes an account: a local app or test only.')
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
// a whole course walked on the server's clock (each lesson read past its dwell, every stop opened): allow it the time
test.setTimeout(45 * 60_000)

const SHOTS = process.env.SLATEBOX_SHOTS || ''
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const SEC = LIBRARY_COURSES.find((entry) => entry.slug === 'security-awareness')
const COMPILED = compileCourse(SEC.script, { path: SEC.steps })
const BOARDS = new Map(COMPILED.slates.flatMap((s) => s.boards.map((b) => [b.id, b])))
const keysOf = (id) => { for (const slate of Object.values(COMPILED.keys)) if (slate[id]) return slate[id]; return null }

/** The right answer to a board, as the player sends it (learn-course-quick-run.test.mjs's). */
function rightAnswer(stop, model, keys) {
  if (stop.kind === 'reflect') return { text: 'I will check the sender before I click.' }
  const rule = model.behaviour?.rules?.find((r) => r.kind === 'answer')
  if (model.kind === 'axis' && !rule) return { t: 'values', at: { me: 72 } }
  if (model.rank && !rule) return { t: 'order', order: model.cards.map((c) => c.id) }
  const q = rule?.questions?.[0]
  const key = q && keys?.[q.keyRef]
  if (q?.type === 'place') return { t: 'values', at: { ...key.at } }
  if (q?.type === 'estimate') return model.axis.range ? { t: 'ranges', at: { guess: [key.value - 1, key.value + 1] } } : { t: 'values', at: { guess: key.value } }
  if (q?.type === 'tree') return { t: 'parents', parent: { ...key.parent } }
  if (q?.type === 'slot') return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  const out = []
  for (const qq of model.quiz.questions) {
    const k = keys[rule.questions.find((x) => x.qid === qq.qid).keyRef]
    if (k.lane) out.push({ cardId: qq.cards[0], laneId: k.lane, index: 0 })
    else if (k.lanes && Array.isArray(k.lanes)) k.lanes.forEach((laneId) => out.push({ cardId: qq.cards[qq.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (k.order) k.order.forEach((cardId, j) => out.push({ cardId, laneId: qq.lanes[j], index: 0 }))
    else Object.entries(k.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return { placements: out }
}

/** A Meteor method from the page (the app's own connection and login), with a fresh idempotency key. */
const call = async (page, method, input) => {
  // the page may be reloading (a login change hands the tab a new session): wait for the app's connection first
  await page.waitForFunction(() => typeof window.Package?.meteor?.Meteor?.callAsync === 'function', null, { timeout: 60_000 })
  return callNow(page, method, input)
}
const callNow = (page, method, input) => page.evaluate(([m, i]) => window.Package.meteor.Meteor.callAsync(m, i, { idempotencyKey: `${Date.now()}${Math.random()}`.replace('.', '') }), [method, input])

/** Walk `tour` on the server's clock: each stop opened, a lesson read past the dwell with heartbeats, each board right. */
async function walk(page, { itemId, tour, stepIds, answered, read }) {
  let progress = null
  for (let i = 0; i < tour.steps.length; i += 1) {
    const stop = tour.steps[i]
    if (stop.quickFinale) continue
    if (process.env.SLATEBOX_WALK_LOG) console.log(`${new Date().toISOString()} ${i + 1}/${tour.steps.length} ${stop.id}`)
    const { stopId, stepId } = savePoint(tour, i, new Set(stepIds))
    const open = await call(page, 'learn.courseStep', { itemId, stepId: stepId || stopId, stopId, event: 'open' })
    progress = open?.progress || progress
    const lesson = stop.pathStepId && SEC.steps.find((s) => s.stepId === stop.pathStepId)?.kind === 'read'
    if (lesson && !read.has(stop.pathStepId) && ['exhibit', 'chapter'].includes(stop.kind)) {
      // one heartbeat past the dwell: the server counts it from the stop's own open, on its clock
      for (let s = 0; s <= READ_DWELL_SECONDS + 7; s += 7) {
        await page.waitForTimeout(7_000)
        const stay = await call(page, 'learn.courseStep', { itemId, stepId: stepId || stopId, stopId, event: 'stay' })
        progress = stay?.progress || progress
      }
      read.add(stop.pathStepId)
    }
    const id = stopComponent(tour, i)
    if (!id || stop.kind === 'finale' || answered.has(id)) continue
    const board = BOARDS.get(id)
    expect(board, `${stop.id}: its board ${id}`).toBeTruthy()
    const out = await call(page, 'learn.respond', { itemId, componentId: id, stepId: stop.id, answer: rightAnswer(stop, board.model, keysOf(id)) })
    if (stop.gate?.need === 'passed') expect(out.correct, `${stop.id}: answered right`).not.toBe(false)
    answered.add(id)
    progress = out?.progress || progress
  }
  return progress
}

test('the course page offers Full course and Quick run side by side (1440 and 390)', async ({ browser }) => {
  for (const [name, viewport] of [['desktop', { width: 1440, height: 900 }], ['390', { width: 390, height: 844 }]]) {
    const context = await browser.newContext({ viewport })
    const page = await context.newPage()
    await page.goto(`${ORIGIN}/library/security-awareness`)
    const full = page.locator('[data-course-start]')
    const quick = page.locator('[data-course-quick]')
    await expect(full).toHaveText(QUICK_WORDS.full, { timeout: 60_000 })
    await expect(quick).toHaveText(QUICK_WORDS.offer)
    await expect(quick).toHaveAttribute('href', '/library/security-awareness/play?run=quick')
    await expect(quick).toBeInViewport()
    await shot(page, `quick-01-course-page-${name}`)
    await context.close()
  }
})

test('the quick run to its finish line, then the full course to the certificate: the end screen reached', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/library/security-awareness`)
  await page.locator('[data-course-quick]').click()
  await expect(page).toHaveURL(/\/library\/security-awareness\/play\?run=quick/)
  await expect(page.locator('body')).toContainText(`${QUICK_WORDS.title} · `, { timeout: 90_000 })
  await shot(page, 'quick-02-first-stop-desktop')
  // the guest saves an account (the certificate needs one; a guest's progress comes with them)
  const email = `quick-${Date.now()}@example.com`
  await call(page, 'users.identify', { firstName: 'Quick', lastName: 'Runner', email, password: 'finish-line-1210' })
  // saving the account may hand the tab its new session (a reload): the quick run comes back where it was
  await page.waitForTimeout(3_000)
  await expect(page.locator('body')).toContainText(`${QUICK_WORDS.title} · `, { timeout: 90_000 })
  const state = await call(page, 'learn.enroll', { itemId: 'security-awareness' })
  const itemId = state.item.id
  const stepIds = state.script.steps.map((s) => s.id)
  const quick = quickTour(state.slates.tour, state.script)
  expect(quick.steps.at(-1).quickFinale).toBe(true)
  expect(quick.steps.length).toBeLessThan(state.slates.tour.steps.length / 2)
  const answered = new Set(Object.keys(state.components || {}))
  // walk from the course page: a player left on screen opens and heartbeats its own stop, which would race the walk's
  await page.goto(`${ORIGIN}/library/security-awareness`)
  const read = new Set()
  const afterQuick = await walk(page, { itemId, tour: quick, stepIds, answered, read })
  expect(afterQuick?.complete).not.toBe(true)

  // the quick run's finale: the finish line, no badge
  await page.goto(`${ORIGIN}/library/security-awareness/play?run=quick&step=${quick.steps.at(-1).id}`)
  const done = page.locator('[data-course-quick-done]')
  await expect(done).toContainText(QUICK_WORDS.finale, { timeout: 90_000 })
  await shot(page, 'quick-03-quick-finale-desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(done).toBeInViewport()
  await shot(page, 'quick-03-quick-finale-390')
  await page.setViewportSize({ width: 1440, height: 900 })
  const course = await call(page, 'learn.course', { itemId })
  expect(course.progress.complete).not.toBe(true)
  expect(course.progress.percent).toBeGreaterThan(0)

  // Continue the full course: the first stop the badge still needs
  await page.locator('[data-course-quick-full]').click()
  await expect(page).toHaveURL(/\/library\/security-awareness\/play\?step=/)
  await expect(page).not.toHaveURL(/run=quick/)
  const full = state.slates.tour
  await page.goto(`${ORIGIN}/library/security-awareness`)
  const last = await walk(page, { itemId, tour: full, stepIds, answered, read })
  const finished = await call(page, 'learn.course', { itemId })
  expect(finished.progress.complete, `the course is complete (${JSON.stringify(last && { done: last.done, required: last.required })})`).toBe(true)
  // the finale says so, and the certificate opens: the end screen
  await page.goto(`${ORIGIN}/library/security-awareness/play?step=${full.steps.at(-1).id}`)
  await expect(page.locator('[data-course-stage]')).toContainText(/badge|certificate/i, { timeout: 90_000 })
  await shot(page, 'quick-04-full-finale-desktop')
  const verifyUrl = finished.progress.credential?.verifyUrl
  expect(verifyUrl, 'a certificate was issued').toMatch(/^https?:\/\//)
  await page.goto(verifyUrl.replace(/^https?:\/\/[^/]+/, ORIGIN))
  await expect(page.locator('body')).toContainText(SEC.course.badge.name, { timeout: 60_000 })
  await shot(page, 'quick-05-certificate-desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot(page, 'quick-05-certificate-390')
  await context.close()
})

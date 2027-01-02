// A missed badge check, what to look at again, the next attempt and the end of a course, on the page (owner, 2026-12-25:
// "this end is confusing ... would be nice to save the badge to my profile ... i don't know if i earned the badge ... i
// need more guidance during these courses on the things I got wrong ... if they can simply retry then there is no true
// testing of knowledge"). A learner misses the tabletop's first check, looks at its stops again there and back, takes the
// next attempt with other questions, passes, reads every answer, finishes, leaves and comes back; a guest makes an account
// and finds the badge there. At 1440 and at 390; then 320, large text, the keyboard alone, no motion and a light course.
// A picture of each state goes to SLATEBOX_SHOTS (a folder), when it is set.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs learn-course-guide.spec.mjs
// SLATEBOX_READ_MS: how long a stop to read is read (the course counts it after 15 seconds). SLATEBOX_HARNESS: the player over
// in-memory stores, where a sign-up can be played too. The answers come from the course as written here, never from the page.
import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
const HARNESS = Boolean(process.env.SLATEBOX_HARNESS)
const READ_MS = Number(process.env.SLATEBOX_READ_MS) || 15500
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.setTimeout(10 * 60000)

const WIDE = { viewport: { width: 1440, height: 900 } }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const TABLETOP = 'ransomware-tabletop', SHORT = 'check-before-you-share', CHECK = 'check-prepare'
const flat = (words) => String(words || '').toLowerCase().replace(/[^a-z0-9]+/g, '')

// ---- the course as written, with its answers ---------------------------------------------------------------------------------

const made = {}
function course(slug) {
  if (made[slug]) return made[slug]
  const entry = seededLibraryCourses('test').find((e) => e.slug === slug.replace('light-tabletop', TABLETOP))
  const c = compiledCourse(entry), keys = Object.assign({}, ...Object.values(c.keys))
  const boards = new Map(c.slates.flatMap((s) => s.boards || []).map((b) => [b.id, b]))
  const stops = c.tour.steps.map((step) => {
    const spec = boards.get(step.gate?.component || step.boards?.[0]) || null
    const rule = (spec?.model.behaviour?.rules || []).find((r) => r.kind === 'answer')
    return { id: step.id, kind: step.kind, spec, rule, key: rule && keys[spec.id]?.[rule.questions[0].keyRef], keys: rule && rule.questions.map((q) => keys[spec.id]?.[q.keyRef]) }
  })
  const questions = new Map(entry.steps.flatMap((s) => (s.questions || []).flatMap((q) => [q, ...(q.alternates || [])])).map((q) => [flat(q.prompt), q]))
  const answers = new Map(entry.steps.filter((s) => s.questions).flatMap((s) => s.questions.flatMap((q) => [q, ...(q.alternates || [])])).filter((q) => ['single', 'truefalse'].includes(q.type)).map((q) => [flat(q.prompt), q.type === 'truefalse' ? (q.answer ? 'True' : 'False') : q.answer]))
  for (const q of Object.values(JSON.parse(process.env.SLATEBOX_OTHERS || '{}'))) answers.set(flat(q.prompt), q.type === 'truefalse' ? (q.answer ? 'True' : 'False') : q.answer)
  const checks = (path) => stops.filter((s) => s.spec?.role === 'era-check' && s.spec.pathStepId === path)
  return (made[slug] = { slug, itemId: `builtin-course-${entry.slug}`, stops, answers, questions, checks, path: entry.steps, script: entry.script || scriptFromCourse(entry) })
}

/** An answer as the server takes it, from a board's own key. */
function answerOf({ spec, rule, key, keys }) {
  const { type } = rule.questions[0], m = spec.model
  if (key.at) return { t: 'values', at: key.at }
  if (type === 'estimate' || key.value !== undefined) return { t: 'values', at: { [m.cards[0].id]: key.value } }
  if (key.parent) return { t: 'parents', parent: key.parent }
  if (key.slot) return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ laneId, cardId, index: 0 })) }
  // a board may hold several questions: each one's cards by its own key
  if (rule.questions.length > 1) return { placements: rule.questions.flatMap((_q, i) => answerOf({ spec: { model: { ...m, quiz: { ...m.quiz, questions: [m.quiz.questions[i]] } } }, rule: { questions: [rule.questions[i]] }, key: keys[i] }).placements) }
  const q = m.quiz.questions[0]
  if (key.lane) return { placements: [{ cardId: q.cards[0], laneId: key.lane, index: 0 }] }
  if (key.lanes) return { placements: key.lanes.map((laneId, i) => ({ cardId: q.cards[i], laneId, index: 0 })) }
  return { placements: Object.entries(key.pairs).map(([cardId, laneId], index) => ({ cardId, laneId, index })) }
}

// ---- the page ----------------------------------------------------------------------------------------------------------------

const call = (page, method, input) => page.evaluate(([method, input]) => window.Package.meteor.Meteor.callAsync(method, input), [method, input])
const shoot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const id = (guest) => `${guest ? 'gst' : 'usr'}-${Math.random().toString(36).slice(2, 10)}`
const play = (slug, step, more = '') => `${ORIGIN}/library/${slug}/play?step=${encodeURIComponent(step)}&probe=1${more}`
const said = new WeakMap()
async function open(page, address) {
  if (!said.has(page)) { const list = []; said.set(page, list); page.on('pageerror', (e) => list.push(String(e.stack).slice(0, 700))); page.on('console', (m) => { if (m.type() === 'error') list.push(m.text().slice(0, 500)) }) }
  await page.goto(address)
  await page.waitForSelector('[data-learn-controls]', { timeout: HARNESS ? 30000 : 90000 }).catch(async (e) => { throw new Error(`${address}: no course on screen. ${JSON.stringify((await page.locator('body').innerText()).slice(0, 300))} ${(said.get(page) || []).slice(0, 6).join('\n')}`, { cause: e }) })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 800 }).catch(() => {})
}
const still = (page) => page.evaluate(async () => {
  const at = () => [...document.querySelectorAll('g[data-node-id$="__plate"], g[data-node-id*=":card-"]')].slice(0, 4).map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}` }).join()
  let was = at(), since = performance.now()
  for (const began = since; performance.now() - since < 400 && performance.now() - began < 9000;) { await new Promise((next) => setTimeout(next, 50)); const now = at(); if (now !== was) { was = now; since = performance.now() } }
})
const NEXT = '[data-learn-next]', CARD = '[data-course-card]'
const card = (page) => page.evaluate(() => document.querySelector('[data-course-card]')?.dataset.courseCard || null)
const waitCard = (page, state) => expect.poll(() => card(page), { message: `the card "${state}"`, timeout: 20000 }).toBe(state)
const stopOn = (page) => page.evaluate(() => new URL(location.href).searchParams.get('step'))
const boxOf = (page, scope, name) => page.evaluate(([scope, name]) => {
  const r = document.querySelector(`g[data-node-id="${scope}:${name}"]`)?.getBoundingClientRect()
  return r && r.width ? { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 } : null
}, [scope, name])
/** The question on screen: its words and, for a choice, what stands in each answer's lane (the words are notes of their own). */
const asked = (page, stop) => page.evaluate(([scope, promptId]) => {
  const words = (el) => [...el.querySelectorAll('tspan, text')].filter((t) => !t.children.length).map((t) => t.textContent).join(' ')
  const lanes = [...document.querySelectorAll(`g[data-node-id^="${scope}:column-"]`)].map((g) => ({ id: g.dataset.nodeId.split(':column-')[1], r: g.getBoundingClientRect() })).filter((l) => /^c\d+$/.test(l.id))
  const inside = (l, t) => { const r = t.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; return r.width && x > l.r.left && x < l.r.right && y > l.r.top && y < l.r.bottom }
  const texts = [...document.querySelectorAll('[data-course-stage] svg text')]
  return { lanes: lanes.map((l) => ({ id: l.id, words: texts.filter((t) => inside(l, t)).map((t) => t.textContent).join(' ') })), prompt: words(document.querySelector(`g[data-node-id="${promptId}"]`) || document.createElement('i')) }
}, [stop.spec.scope, stop.spec.id.replace('__board', '__prompt')])

/** One question answered on the slate, right or wrong, and sent with the one button. → its words */
async function answer(page, c, stop, right) {
  await expect.poll(() => stopOn(page), { timeout: 20000 }).toBe(stop.id)
  await page.waitForTimeout(700)
  await still(page)
  const { scope } = stop.spec, now = await asked(page, stop)
  const prompt = c.questions.has(flat(now.prompt)) || c.answers.has(flat(now.prompt)) ? flat(now.prompt) : null
  if (stop.key.slot) {
    // a flow: another attempt's has pieces of its own, found by their words
    const asks = c.questions.get(prompt), other = (await call(page, 'learn.checkCard', { itemId: c.itemId, pathStepId: stop.spec.pathStepId })).boards.find((b) => b.componentId === stop.spec.id && b.form)
    const idOf = (items, label) => items.find((one) => flat(one.label) === flat(label)).id
    const slots = other ? asks.slots.map((s) => [idOf(other.model.lanes, s.label), idOf(other.model.cards, asks.pieces.find((p) => p.slot === s.id).label)]) : Object.entries(stop.key.slot)
    for (const [i, [lane]] of slots.entries()) {
      const piece = right ? slots[i][1] : slots[(i + 1) % slots.length][1]
      const from = await boxOf(page, scope, 'card-' + piece), to = await boxOf(page, scope, 'column-' + lane)
      await page.mouse.move(from.cx, from.cy); await page.mouse.down()
      for (let k = 1; k <= 20; k++) await page.mouse.move(from.cx + (to.cx - from.cx) * k / 20, from.cy + (to.y + to.h * 0.6 - from.cy) * k / 20)
      await page.waitForTimeout(140); await page.mouse.up(); await page.waitForTimeout(900)
    }
  } else {
    expect(prompt, `${stop.id}: the question is one of the course's: ${JSON.stringify(now.prompt)}`).toBeTruthy()
    const lane = now.lanes.find((l) => flat(l.words).startsWith(flat(c.answers.get(prompt))) === right)
    expect(lane, `${stop.id}: ${right ? 'the right' : 'a wrong'} answer is there to press: ${c.answers.get(prompt)} of ${JSON.stringify(now.lanes)}`).toBeTruthy()
    const to = await boxOf(page, scope, 'column-' + lane.id)
    await page.mouse.click(to.cx, to.y + to.h * 0.6)
    await page.waitForTimeout(500)
  }
  await expect.poll(() => page.evaluate((s) => document.querySelector(s)?.dataset.learnWay, NEXT), { message: `${stop.id}: ready to send`, timeout: 15000 }).toBe('submit')
  await page.click(NEXT)
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-check-bar]')?.dataset.checkState), { timeout: 15000 }).toBe('submitted')
  return prompt
}
async function take(page, c, path, rights) {
  const stops = c.checks(path), said = []
  for (const [i, stop] of stops.entries()) {
    said.push(await answer(page, c, stop, rights[i]))
    if (i < stops.length - 1) { await page.waitForTimeout(600); await page.click(NEXT) }
  }
  return said
}
/** Everything the page was ever told (the methods' answers), to search for what must not get out. */
function listen(page) {
  const heard = []
  if (HARNESS) page.on('response', async (r) => { if (r.url().endsWith('/__call')) heard.push(await r.text().catch(() => '')) })
  else page.on('websocket', (ws) => ws.on('framereceived', (f) => heard.push(String(f.payload))))
  return heard
}
async function read(page, c, upTo) {
  for (const step of c.script.steps) {
    if (step.id === upTo || step.kind === 'finale') break
    if (['check', 'eraCheck', 'exercise'].includes(step.kind)) continue
    await call(page, 'learn.courseStep', { itemId: c.itemId, stepId: step.id })
    await page.waitForTimeout(READ_MS)
    await call(page, 'learn.courseStep', { itemId: c.itemId, stepId: step.id, event: 'stay' })
  }
}
async function pass(page, c, path) {
  let said = null
  for (const stop of c.checks(path)) said = await call(page, 'learn.respond', { itemId: c.itemId, componentId: stop.spec.id, answer: answerOf(stop) })
  const step = (await call(page, 'learn.course', { itemId: c.itemId })).progress.steps.find((x) => x.stepId === path)
  expect(step?.done, `${path} passed: ${JSON.stringify([step, said?.assessment ?? said]).slice(0, 700)}`).toBe(true)
}
const finale = (c) => c.stops.find((s) => s.kind === 'finale').id

/** What every card holds: its heading has the focus, nothing runs off the side, every button is a finger's size, the slate is out of reach. */
async function sound(page, where) {
  const look = () => page.evaluate((s) => {
    const room = document.querySelector(s), list = [...room.querySelectorAll('button, a[href], summary, label')].filter((b) => b.getClientRects().length)
    const r = room.getBoundingClientRect()
    return {
      wide: room.scrollWidth - room.clientWidth, out: list.filter((b) => { const x = b.getBoundingClientRect(); return x.left < r.left - 1 || x.right > r.right + 1 }).map((b) => b.textContent),
      small: list.filter((b) => b.getBoundingClientRect().height < 43 && !b.closest('[data-course-made-with], [data-add-to-linkedin]')).map((b) => `${b.textContent} ${b.getBoundingClientRect().height}`),
      focus: document.activeElement?.hasAttribute('data-card-heading'), stage: document.querySelector('[data-course-stage]').inert, named: Boolean(document.getElementById(room.querySelector('section').getAttribute('aria-labelledby'))?.textContent.trim()),
    }
  }, CARD)
  await expect.poll(look, { message: where, timeout: 4000 }).toEqual({ wide: 0, out: [], small: [], focus: true, stage: true, named: true })
}

/** The stops the card names, each there and back, with its short question. */
async function lookAgain(page, tag, pressWith = (selector) => page.click(selector)) {
  const rows = await page.locator('[data-card-take]').count()
  expect(rows).toBeGreaterThanOrEqual(1)
  expect(rows).toBeLessThanOrEqual(3)
  let hinted = false
  for (let i = 0; i < rows; i++) {
    const to = await page.locator('[data-card-row]').nth(i).getAttribute('data-card-row')
    await pressWith(`[data-card-take="${to}"]`)
    await expect(page.locator(`[data-course-look="${to}"]`)).toBeVisible()
    expect(await page.evaluate(() => document.querySelector('[data-course-stage]').inert), 'the stop itself is there to look at').toBe(false)
    await still(page)
    await expect.poll(() => stopOn(page)).toBe(to)
    if (!i) await shoot(page, `${tag}-stop-again`)
    if (await page.locator('[data-look-seen]').count()) await pressWith('[data-look-seen]')
    else {
      await pressWith('[data-look-ask]')
      await waitCard(page, 'look-question')
      if (!i) { await sound(page, `${tag} short question`); await shoot(page, `${tag}-short-question`) }
      for (let pick = 0; pick < 3; pick++) {
        await page.locator('input[name="look-again"]').nth(pick).check({ force: true })
        await pressWith('[data-look-check]')
        await page.waitForTimeout(700)
        if ((await card(page)) !== 'look-question') break
        await expect(page.locator('[data-look-hint]')).not.toBeEmpty()
        if (!hinted) { hinted = true; await shoot(page, `${tag}-short-question-not-yet`) }
      }
    }
    await waitCard(page, 'check-review')
    await expect(page.locator(`[data-card-row="${to}"] [data-row-mark="done"]`)).toHaveCount(1)
  }
}

test.afterEach(async ({ browser }, info) => {
  if (SHOTS && info.status !== info.expectedStatus) for (const [i, page] of browser.contexts().flatMap((x) => x.pages()).entries()) await page.screenshot({ path: `${SHOTS}/red-${info.title.slice(0, 24).replace(/\W+/g, '-')}-${i}.png` }).catch(() => {})
})

// ---- the whole way --------------------------------------------------------------------------------------------------------------

for (const [name, context] of [['1440', WIDE], ['390', PHONE]]) {
  test(`missed, looked at again, other questions, passed, the end, left and back again, at ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ ...context, permissions: ['clipboard-write'] }), page = await ctx.newPage(), faults = [], heard = listen(page), c = course(TABLETOP)
    page.on('pageerror', (e) => faults.push(e.message))
    const uid = id(false), first = c.checks(CHECK)[0]
    await open(page, play(TABLETOP, c.stops[0].id, `&uid=${uid}`))
    await read(page, c, first.spec.stepId)
    await open(page, play(TABLETOP, first.id))
    const once = await take(page, c, CHECK, [false, false, true])
    await waitCard(page, 'check-review')
    await sound(page, 'the card after a missed check')
    await shoot(page, `${name}-01-missed`)
    const words = await page.locator(CARD).innerText()
    expect(words).toMatch(/Not passed yet/)
    expect(words).not.toMatch(/fail|incorrect/i)
    // the next attempt says what it waits for
    await expect(page.locator('[data-card-start]')).toHaveAttribute('aria-disabled', 'true')
    // the answers have not reached the page: neither the reasons nor what was right (looked for again after the pass)
    const reasons = c.path.find((s) => s.stepId === CHECK).questions.map((q) => q.explain)
    for (const reason of reasons) expect(heard.join('\n'), `not told yet: ${reason}`).not.toContain(reason)
    // left and opened again: the card is still there
    await open(page, play(TABLETOP, first.id))
    await waitCard(page, 'check-review')
    await lookAgain(page, `${name}-02`)
    await expect(page.locator('[data-card-start]')).not.toHaveAttribute('aria-disabled', 'true')
    await shoot(page, `${name}-03-ready`)
    await page.click('[data-card-start]')
    await expect.poll(() => card(page)).toBe(null)
    // the next attempt: its first answer, then the page opened again, and the rest: the same other questions
    const stops = c.checks(CHECK)
    const again = [await answer(page, c, stops[0], true)]
    await page.waitForTimeout(500)
    await open(page, play(TABLETOP, stops[1].id))
    expect(await card(page)).toBe(null)
    await shoot(page, `${name}-04-other-question`)
    again.push(await answer(page, c, stops[1], true))
    await page.waitForTimeout(600); await page.click(NEXT)
    again.push(await answer(page, c, stops[2], true))
    expect([again[1] !== once[1], again[2] !== once[2]], 'other questions').toEqual([true, true])
    await waitCard(page, 'check-passed')
    await sound(page, 'the card after a pass')
    await shoot(page, `${name}-05-passed`)
    expect(await page.locator('[data-card-answer]').count()).toBeGreaterThanOrEqual(3)
    await page.waitForTimeout(500)
    expect(reasons.some((reason) => heard.join('\n').includes(reason)), 'control: the reasons are heard once passed').toBe(true)
    await page.click('[data-card-exit]')
    await expect.poll(() => stopOn(page)).not.toBe(stops[2].id)
    await page.goBack().catch(() => {})
    await open(page, play(TABLETOP, stops[2].id))
    await page.locator('[data-course-pill] button').click()
    await waitCard(page, 'check-passed')
    await page.click('[data-card-exit]')
    // to the end with things left
    await read(page, c)
    await open(page, play(TABLETOP, finale(c)))
    await waitCard(page, 'end-left')
    await sound(page, 'the end card')
    await shoot(page, `${name}-06-end-left`)
    const end = await page.locator(CARD).innerText()
    expect(end).toMatch(/Badge: not yet|not yet/i)
    expect(end).toMatch(/\d+ of \d+ steps/)
    expect(end).not.toMatch(/\d%/)
    expect(end).toMatch(/Saved\. Go on any time from My courses/)
    // the slate's own finale, its rating, and back
    await page.click('[data-card-rate]')
    await expect.poll(() => card(page)).toBe(null)
    await page.waitForTimeout(900); await still(page)
    await shoot(page, `${name}-07-rate`)
    await page.locator('[data-course-pill] button').click()
    await waitCard(page, 'end-left')
    await page.locator('[data-card-go="check"]').first().click()
    await expect.poll(() => stopOn(page)).toBe(c.checks('check-during')[0].id)
    await pass(page, c, 'check-during'); await pass(page, c, 'check-after')
    await open(page, play(TABLETOP, finale(c)))
    await waitCard(page, 'end-left')
    await expect(page.locator('[data-card-go="exercise"]')).toHaveCount(1)
    await shoot(page, `${name}-08-end-team-exercise`)
    await page.click('[data-card-later]')
    await page.waitForURL(/\/courses\/mine/)
    await expect(page.locator('[data-continue-steps]').first()).toContainText(/\d+ of \d+ steps/)
    await shoot(page, `${name}-09-my-courses`)
    expect(faults).toEqual([])
    await ctx.close()
  })

  test(`a guest finishes, makes an account and keeps the badge, at ${name}`, async ({ browser }) => {
    test.skip(!HARNESS, 'Makes an account: only over in-memory stores.')
    const ctx = await browser.newContext(context), page = await ctx.newPage(), faults = [], c = course(SHORT), guest = id(true), member = id(false)
    page.on('pageerror', (e) => faults.push(e.message))
    await open(page, play(SHORT, c.stops[0].id, `&uid=${guest}`))
    // the quick run's end first: honest about what it counts for
    await open(page, play(SHORT, finale(c), '&run=quick'))
    await waitCard(page, 'end-left')
    await sound(page, 'the end of the quick run')
    await shoot(page, `${name}-20-quick-end-guest`)
    await expect(page.locator('[data-card-account]')).toBeVisible()
    await read(page, c)
    for (const step of c.path.filter((s) => s.kind === 'check')) await pass(page, c, step.stepId)
    await open(page, play(SHORT, finale(c)))
    await waitCard(page, 'end-account')
    await sound(page, 'the end for a guest who has done it all')
    await shoot(page, `${name}-21-end-guest-done`)
    await expect(page.locator('[data-card-badge]')).toHaveCount(0)
    const to = new URL(await page.locator('[data-card-account]').getAttribute('href'), ORIGIN)
    expect([to.pathname, to.searchParams.get('course'), to.searchParams.get('step')]).toEqual(['/signup', SHORT, finale(c)])
    await page.goto(`${ORIGIN}/library/${SHORT}?uid=${member}`)
    await call(page, 'harness.claim', { from: guest })
    await open(page, play(SHORT, finale(c)))
    await waitCard(page, 'end-earned')
    await sound(page, 'the end, earned')
    await shoot(page, `${name}-22-end-earned`)
    // on a phone the card's buttons are one column, all as wide
    if (page.viewportSize().width < 600) {
      const wide = await page.evaluate(() => ['[data-card-badge]', '[data-card-share]', '[data-linkedin-add]'].map((one) => Math.round(document.querySelector(one).getBoundingClientRect().width)))
      expect(new Set(wide).size, `the buttons are ${wide.join(', ')} wide`).toBe(1)
    }
    await expect(page.locator('[data-card-badge]')).toHaveAttribute('href', '/profile?tab=badges')
    await page.click('[data-card-badge]')
    await expect(page.locator('[data-course-badge-earned]')).toHaveCount(1)
    await shoot(page, `${name}-23-profile-badges`)
    await page.goto(`${ORIGIN}/courses/mine`)
    await expect(page.locator('[data-course-badge-earned]')).toHaveCount(1)
    await shoot(page, `${name}-24-my-courses-badge`)
    expect(faults).toEqual([])
    await ctx.close()
  })
}

for (const [name, context] of [['1440', WIDE], ['390', PHONE]]) {
  test(`missed twice, passed the third time; three misses wait for a day, at ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext(context), page = await ctx.newPage(), faults = [], c = course(TABLETOP)
    page.on('pageerror', (e) => faults.push(e.message))
    await open(page, play(TABLETOP, c.stops[0].id, `&uid=${id(false)}`))
    await open(page, play(TABLETOP, c.checks(CHECK)[0].id))
    const asked = []
    for (const [n, rights] of [[1, [false, true, false]], [2, [true, false, false]]]) {
      asked.push(await take(page, c, CHECK, rights))
      await waitCard(page, 'check-review')
      await expect(page.locator(CARD)).toContainText(n === 1 ? '2 attempts left' : '1 attempt left')
      if (n === 2) { await sound(page, 'missed twice'); await shoot(page, `${name}-30-missed-twice`) }
      await lookAgain(page, `${name}-3${n}`)
      await expect(page.locator('[data-card-start]')).toHaveText(`Start attempt ${n + 1}`)
      await page.click('[data-card-start]')
      await expect.poll(() => card(page)).toBe(null)
    }
    asked.push(await take(page, c, CHECK, [true, true, true]))
    await waitCard(page, 'check-passed')
    // three attempts, three times other questions, and all that were missed are told now
    expect(new Set(asked.flat()).size).toBe(9)
    expect(await page.locator('[data-card-answer]').count()).toBe(3 + 4)
    expect((await page.locator('[data-card-answers]').innerText()).match(/Missed in attempt/g)).toHaveLength(4)
    // the way on is in sight however long the list is
    const foot = await page.locator('[data-card-exit]').boundingBox()
    expect(foot.y + foot.height).toBeLessThanOrEqual(context.viewport.height)
    await shoot(page, `${name}-33-passed-third`)
    // opened again: each question of that attempt with its own board on the slate, and its answers one press away, for a guest too
    await page.click('[data-card-exit]')
    for (const [i, stop] of c.checks(CHECK).entries()) {
      await open(page, play(TABLETOP, stop.id))
      await expect.poll(() => page.locator(`g[data-node-id^="${stop.spec.scope}:card-"]`).count(), { message: `question ${i + 1} is drawn again` }).toBeGreaterThan(0)
      await expect(page.locator('[data-course-guest-ask]')).toHaveCount(0)
      await shoot(page, `${name}-33-again-${i + 1}`)
    }
    await page.locator('[data-course-pill] button').click()
    await waitCard(page, 'check-passed')
    // someone else misses three times: the wait says when, and the course goes on
    await page.goto(`${ORIGIN}/library/${TABLETOP}?uid=${id(false)}`)
    await open(page, play(TABLETOP, c.checks(CHECK)[0].id))
    for (let n = 1; n <= 3; n++) {
      await take(page, c, CHECK, [false, false, false])
      await waitCard(page, 'check-review')
      if (n < 3) { await lookAgain(page, `${name}-34`); await page.click('[data-card-start]'); await expect.poll(() => card(page)).toBe(null) }
    }
    await expect(page.locator(CARD)).toContainText('You have used your 3 attempts')
    await expect(page.locator(CARD)).toContainText(/Attempt 4 opens (today|tomorrow|[A-Z][a-z]+ \d+)/)
    await expect(page.locator('[data-card-start]')).toHaveCount(0)
    await sound(page, 'the wait')
    await shoot(page, `${name}-35-wait`)
    await page.click('[data-card-exit]')
    await expect.poll(() => stopOn(page)).not.toBe(c.checks(CHECK)[2].id)
    await open(page, play(TABLETOP, finale(c)))
    await waitCard(page, 'end-left')
    await shoot(page, `${name}-36-end-waiting`)
    expect(faults).toEqual([])
    await ctx.close()
  })

  test(`ten minutes, then tomorrow, at ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext(context), page = await ctx.newPage(), faults = [], c = course(TABLETOP)
    page.on('pageerror', (e) => faults.push(e.message))
    await open(page, play(TABLETOP, c.stops[0].id, `&run=quick&uid=${id(false)}`))
    const quick = c.script.steps.filter((s) => s.quick && s.kind !== 'finale')
    for (const step of quick.filter((s) => !['check', 'eraCheck', 'exercise'].includes(s.kind))) {
      await call(page, 'learn.courseStep', { itemId: c.itemId, stepId: step.id }); await page.waitForTimeout(READ_MS)
      await call(page, 'learn.courseStep', { itemId: c.itemId, stepId: step.id, event: 'stay' })
    }
    for (const step of quick.filter((s) => s.kind === 'eraCheck')) await pass(page, c, step.pathStepId)
    await open(page, play(TABLETOP, finale(c), '&run=quick'))
    await waitCard(page, 'end-left')
    await sound(page, 'the end of ten minutes')
    await shoot(page, `${name}-50-ten-minutes`)
    await expect(page.locator(CARD)).toContainText('Badge: not yet')
    await expect(page.locator(CARD)).toContainText('You finished the quick run, and all of it counts')
    const next = await page.locator('[data-card-row]').first().getAttribute('data-card-row')
    await page.click('[data-card-later]')
    await page.waitForURL(/\/courses\/mine/)
    await expect(page.locator('[data-continue-steps]').first()).toContainText(/\d+ of \d+ steps/)
    await shoot(page, `${name}-51-kept`)
    // tomorrow: from My courses, back to where it says it goes on
    await page.locator('[data-continue-steps]').first().locator('xpath=ancestor::a[1]').click()
    await page.waitForURL(/\/library\//)
    await page.waitForSelector('[data-learn-controls]')
    await page.waitForTimeout(1500)
    await shoot(page, `${name}-52-tomorrow`)
    console.log(`${name}: ten minutes left ${next} first; tomorrow opens at ${page.url()}`)
    expect(faults).toEqual([])
    await ctx.close()
  })
}

// ---- other hands and eyes --------------------------------------------------------------------------------------------------------

test('the same cards at 320, with large text, without motion, in a light course and with the keyboard alone', async ({ browser }) => {
  for (const [tag, slug, context, text] of [['320', TABLETOP, { viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' }, 100], ['200', TABLETOP, { viewport: { width: 390, height: 844 } }, 200], ['wide-200', TABLETOP, WIDE, 200], ['light', HARNESS ? 'light-tabletop' : TABLETOP, WIDE, 100]]) {
    const ctx = await browser.newContext(context), page = await ctx.newPage(), c = course(slug)
    const itemId = c.itemId.replace(TABLETOP, slug)
    await open(page, play(slug, c.stops[0].id, `&uid=${id(false)}`))
    if (text !== 100) await page.addInitScript((size) => { document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = size + '%' }) }, text)
    for (const stop of c.checks(CHECK)) {
      const wrong = answerOf(stop)
      if (stop.key.slot) { const list = Object.values(stop.key.slot); wrong.placements.forEach((p, i) => { p.cardId = list[(i + 1) % list.length] }) } else wrong.placements[0].laneId = stop.spec.model.quiz.questions[0].lanes.find((l) => l !== stop.key.lane)
      await call(page, 'learn.respond', { itemId, componentId: stop.spec.id.replace(TABLETOP, slug), answer: wrong })
    }
    await open(page, play(slug, c.checks(CHECK)[0].id))
    await waitCard(page, 'check-review')
    await sound(page, `${tag}: the card after a missed check`)
    await shoot(page, `${tag}-40-missed`)
    // the keyboard alone: Tab to each button, Enter, and the heading or the line has the focus after
    const keys = async (selector) => {
      for (let i = 0; i < 60 && !(await page.evaluate((s) => document.activeElement?.matches(s), selector)); i++) await page.keyboard.press('Tab')
      expect(await page.evaluate((s) => document.activeElement?.matches(s), selector), `Tab reaches ${selector}`).toBe(true)
      await page.keyboard.press('Enter')
    }
    await lookAgain(page, `${tag}-41`, keys)
    await sound(page, `${tag}: back at the card`)
    await keys('[data-card-start]')
    await expect.poll(() => card(page)).toBe(null)
    await open(page, play(slug, finale(c)))
    await waitCard(page, 'end-left')
    await sound(page, `${tag}: the end card`)
    await shoot(page, `${tag}-42-end-left`)
    await ctx.close()
  }
})

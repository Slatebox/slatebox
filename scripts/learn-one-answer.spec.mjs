// One way to answer (owner, 2026-12-25, in a tabletop: "there are two ways to answer? i think the submit above is the
// way?"). A question of a course has one button, at the lower right: quiet words while something is missing ("Choose an
// answer"), then Submit (Check in practice), then Next in the same place; the strip on top only says things. An answer to
// choose is a circle that turns into a check mark. Here a whole tabletop and a whole course are played from their first
// question to the badge, with a mouse, with the keyboard alone, and with a finger at 390, and at every question:
//   - the button waits in words, sends the answer, and then leads on: nothing else on the page sends it;
//   - an answer placed is not sent until the button is pressed (a poll and a scale send theirs as they are given);
//   - a picture of each state goes to SLATEBOX_SHOTS (a folder), when it is set.
// Then what a learner began before, a wrong answer, another attempt, a light course, 320 wide, large text, no motion.
// Against a local app or TEST, as a fresh guest:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs learn-one-answer.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page ({slug}, {step}, {uid}); SLATEBOX_READ_MS is how long a stop to read is read (the
// course counts it after 15 seconds). The right answers come from the compiled course here, never from the page.
import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import 'slateboxjs/workshops/behaviour'
import { answerKind } from '../web/app/imports/api/common/learn/answer-view.mjs'
import { isGraded, writeRule } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { isAssessment } from '../web/app/imports/api/common/learn/assessment.mjs'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Guest probes: a local app or test only.')
const PLAY = process.env.SLATEBOX_PLAY_PATH || '/library/{slug}/play?step={step}'
const READ_MS = Number(process.env.SLATEBOX_READ_MS) || 15500
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const LEARNER = process.env.SLATEBOX_LEARNER || 'gst-'
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })

const BUTTON = '[data-learn-next]', CHIP = '[data-check-key-chip], [data-round2-key-chip]', PLACE = '[data-check-key-lane], [data-round2-key-target], [data-round2-key-slider]'

// ---- the course, with its answers --------------------------------------------------------------------------------------------

const made = {}
function course(slug) {
  if (made[slug]) return made[slug]
  const c = compiledCourse(seededLibraryCourses('test').find((e) => e.slug === slug.replace(/^light-tabletop$/, 'ransomware-tabletop')))
  const boards = new Map(c.slates.flatMap((s) => s.boards || []).map((b) => [b.id, b]))
  const keys = Object.assign({}, ...Object.values(c.keys))
  const stops = c.tour.steps.map((step) => {
    const spec = boards.get(step.gate?.component || step.boards?.[0])
    if (!spec) return { id: step.id, spec: null }
    const rule = (spec.model.behaviour?.rules || []).find((r) => r.kind === 'answer')
    const key = Object.fromEntries((rule?.questions || []).map((q) => [q.qid, keys[spec.id]?.[q.keyRef]]))
    return { id: step.id, spec, m: spec.model, key, graded: isGraded(spec.model), writes: Boolean(writeRule(spec.model)) }
  })
  // the last question of each badge check: the card with its answers comes after it
  for (const [i, stop] of stops.entries()) stop.ends = isAssessment(stop.spec) && !stops.slice(i + 1).some((one) => isAssessment(one.spec) && one.spec.pathStepId === stop.spec.pathStepId)
  return (made[slug] = { stops, at: (id) => stops.find((s) => s.id === id) })
}

/** The moves that answer a board's question: [{ chip, lane }], [{ chip, parent }] or [{ chip, value }], right or (wrong) not. */
function moves(stop, qid, { wrong = false } = {}) {
  const { m } = stop
  const key = stop.key[qid] ?? Object.values(stop.key)[0]
  if (m.kind === 'axis') {
    const { min, max } = m.axis
    const chips = m.cards.map((c) => c.id)
    if (key?.at) return Object.entries(key.at).map(([chip, value]) => ({ chip, value }))
    const value = key?.value ?? min + (max - min) * 0.75
    return chips.map((chip) => ({ chip, value: wrong ? (value - min > (max - min) / 2 ? min : max) : value }))
  }
  if (key?.parent) {
    const list = Object.entries(key.parent), own = new Set(list.map(([chip]) => chip))
    return list.sort((a, b) => Number(own.has(a[1])) - Number(own.has(b[1]))).map(([chip, parent]) => ({ chip, parent }))
  }
  if (key?.slot) return Object.entries(key.slot).map(([lane, chip]) => ({ chip, lane }))
  const question = m.quiz.questions.find((q) => q.qid === qid) || m.quiz.questions[0]
  if (key?.pairs) return Object.entries(key.pairs).map(([chip, lane]) => ({ chip, lane }))
  if (key?.lanes) return key.lanes.map((lane, i) => ({ chip: question.cards[i], lane }))
  const lane = key?.lane || question.lanes[0]
  return [{ chip: question.cards[0], lane: wrong ? question.lanes.find((id) => id !== lane) : lane }]
}

// ---- three hands -----------------------------------------------------------------------------------------------------------

const boxOf = (page, stop, name) => page.evaluate(([scope, name]) => {
  const r = document.querySelector(`g[data-node-id="${scope}:${name}"]`)?.getBoundingClientRect()
  return r && r.width ? { x: r.x, y: r.y, w: r.width, h: r.height, cx: r.x + r.width / 2, cy: r.y + r.height / 2 } : null
}, [stop.spec.scope, name])
async function lineOf(page, stop, near) {
  return page.evaluate(([y]) => {
    let best = null
    for (const el of document.querySelectorAll('[data-board-layer="axis-line"]')) {
      const r = el.getBoundingClientRect()
      if (!(r.width > 60 && r.x > -5 && r.right < innerWidth + 5 && r.y > 40 && r.y < innerHeight)) continue
      if (!best || Math.abs(r.y - y) < best.d) best = { x: r.x, w: r.width, y: r.y + r.height / 2, d: Math.abs(r.y - y) }
    }
    return best
  }, [near])
}
async function target(page, stop, move, narrow) {
  if (move.lane) { const b = await boxOf(page, stop, 'column-' + move.lane); return b && { x: b.cx, y: b.y + b.h * 0.6 } }
  if (move.parent) { const b = await boxOf(page, stop, 'card-' + move.parent); return b && (narrow ? { x: b.cx + 4, y: b.cy + b.h * 0.25 } : { x: b.cx + 10, y: b.y + b.h + 22 }) }
  const chip = await boxOf(page, stop, 'card-' + move.chip)
  const line = chip && await lineOf(page, stop, chip.y - 100), { axis } = stop.m
  const part = axis.scale === 'log' ? (Math.log10(move.value) - Math.log10(axis.min)) / (Math.log10(axis.max) - Math.log10(axis.min)) : (move.value - axis.min) / (axis.max - axis.min)
  return line && { x: line.x + part * line.w, y: line.y - 34 }
}
const pressed = (move, stop, qid) => Boolean(move.lane && answerKind(stop.m, qid))
/** A mouse, or a finger: an answer is pressed, a piece is dragged. */
const pointer = (page, { touch = false, narrow = false } = {}) => {
  let cdp = null
  const finger = async (type, at) => { cdp ||= await page.context().newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] }) }
  return {
    name: touch ? 'finger' : 'mouse',
    async place(stop, qid, move) {
      const to = await target(page, stop, move, narrow)
      expect(to, `${stop.id}: where ${move.chip} goes is on screen`).toBeTruthy()
      if (pressed(move, stop, qid)) { if (touch) await page.touchscreen.tap(to.x, to.y); else await page.mouse.click(to.x, to.y); await page.waitForTimeout(500); return }
      const chip = await boxOf(page, stop, 'card-' + move.chip), from = { x: chip.cx, y: chip.cy }
      const at = (i, n) => ({ x: from.x + (to.x - from.x) * i / n, y: from.y + (to.y - from.y) * i / n })
      if (touch) {
        await finger('touchStart', from); await page.waitForTimeout(60)
        for (let i = 1; i <= 18; i++) { await finger('touchMove', at(i, 18)); await page.waitForTimeout(12) }
        await page.waitForTimeout(140); await finger('touchEnd')
      } else {
        await page.mouse.move(from.x, from.y); await page.mouse.down()
        for (let i = 1; i <= 22; i++) await page.mouse.move(at(i, 22).x, at(i, 22).y)
        await page.waitForTimeout(140); await page.mouse.up()
      }
      await page.waitForTimeout(900)
    },
    async press(what = BUTTON) { if (touch) await page.tap(what); else await page.click(what) },
  }
}
/** The keyboard alone: Tab, the arrows, Enter. */
const keyboard = (page) => {
  const on = (selector) => page.evaluate((s) => Boolean(document.activeElement?.matches(s)), selector)
  const tabTo = async (selector) => {
    for (let i = 0; i < 90; i++) { if (await on(selector)) return; await page.keyboard.press('Tab') }
    throw new Error(`Tab never reaches ${selector}`)
  }
  const arrowTo = async (selector) => { for (let i = 0; i < 14 && !(await on(selector)); i++) await page.keyboard.press('ArrowRight'); expect(await on(selector), `the arrows reach ${selector}`).toBe(true) }
  return {
    name: 'keys', tabTo,
    async place(stop, _qid, move) {
      await tabTo(CHIP)
      await arrowTo(`[data-check-key-chip="${move.chip}"], [data-round2-key-chip="${move.chip}"]`)
      await page.keyboard.press('Enter')
      await expect.poll(() => on(PLACE), { message: `${move.chip} is picked up` }).toBe(true)
      if (move.value === undefined) await arrowTo(`[data-check-key-lane="${move.lane}"], [data-round2-key-target="${move.lane ?? move.parent}"]`)
      else for (let i = 0; i < 400; i++) {
        const now = Number(await page.evaluate(() => document.activeElement.getAttribute('aria-valuenow'))), left = move.value - now
        const key = left > 0 ? 'ArrowRight' : 'ArrowLeft'
        await page.keyboard.press(key)
        const after = Number(await page.evaluate(() => document.activeElement.getAttribute('aria-valuenow')))
        if (after === now || Math.sign(move.value - after) !== Math.sign(left)) break
      }
      await page.keyboard.press('Enter')
      await expect.poll(() => on(CHIP), { message: `one Enter puts ${move.chip} down`, timeout: 3000 }).toBe(true)
      await page.waitForTimeout(600)
    },
    async press(what = BUTTON) { await tabTo(what); await page.keyboard.press('Enter') },
  }
}

// ---- what is on the page -----------------------------------------------------------------------------------------------------

const button = (page) => page.evaluate(() => {
  const el = document.querySelector('[data-learn-next]')
  if (!el) return null
  const r = el.getBoundingClientRect(), look = getComputedStyle(el), top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
  return { way: el.dataset.learnWay || null, words: el.textContent.trim(), off: el.getAttribute('aria-disabled') === 'true', name: el.getAttribute('aria-label') || el.textContent.trim(), right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), inside: r.x >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, tall: Math.round(r.height), clear: el.contains(top), bg: look.backgroundColor }
})
const stopOn = (page) => page.evaluate(() => document.querySelector('[data-bar-segment][data-state="current"]')?.dataset.barSegment)
const strip = (page) => page.evaluate(() => { const el = document.querySelector('[data-check-bar]'); return el && { qid: el.dataset.checkBar, state: el.dataset.checkState || null, place: el.querySelector('[data-check-status]')?.textContent, said: el.querySelector('[data-check-said]')?.textContent.trim(), acts: [...el.querySelectorAll('button')].filter((b) => !b.closest('[data-check-keys], [data-round2-keys]')).map((b) => b.textContent.trim()).filter((w) => /^(Submit|Check|Try|Start|Change|Next)\b/i.test(w)) } })
// what of a choice's board is drawn behind its station's plate, out of sight: its answers, its line of words
const hiddenBehind = (page, stop) => page.evaluate(([scope, board]) => {
  const plate = document.querySelector(`g[data-node-id="${board.replace(/__board$/, '__plate')}"]`)
  const parts = [...document.querySelectorAll(`g[data-node-id^="${scope}:column-"], [data-board-chrome][data-board-scope="${scope}"]`)]
  return plate ? parts.filter((g) => g.compareDocumentPosition(plate) & 4).map((g) => g.dataset.nodeId || 'its words') : ['no plate']
}, [stop.spec.scope, stop.spec.id])
// something else on the page that answers or leads on: none, ever
async function oneWay(page, where) {
  const s = await strip(page), b = await button(page)
  expect(s?.acts || [], `${where}: the strip only says things`).toEqual([])
  expect(b.inside && b.clear && b.tall >= 36, `${where}: the button is whole and clear ${JSON.stringify(b)}`).toBe(true)
  return b
}

async function open(page, slug, step, more = '') {
  const path = PLAY.replace('{slug}', slug).replace('{step}', encodeURIComponent(step)).replace('{uid}', LEARNER + Math.random().toString(36).slice(2, 10))
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + 'probe=1' + more)
  await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 1500 }).catch(() => {})
}
/** The camera has come to rest: the slate has not moved for a third of a second. */
const still = (page) => page.evaluate(async () => {
  const at = () => [...document.querySelectorAll('g[data-node-id$="__plate"]')].slice(0, 3).map((g) => { const r = g.getBoundingClientRect(); return `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}` }).join()
  let was = at(), since = performance.now()
  for (const began = since; performance.now() - since < 350 && performance.now() - began < 9000;) { await new Promise((next) => setTimeout(next, 50)); const now = at(); if (now !== was) { was = now; since = performance.now() } }
})
// the stop's approach beats pressed through, to where its board takes answers
async function rest(page, hand) {
  await page.waitForTimeout(900)
  for (let k = 0; k < 6; k++) {
    if (!(await page.evaluate(() => { const b = document.querySelector('[data-learn-skip]'); return Boolean(b && !b.hidden) }))) break
    await hand.press()
    await page.waitForTimeout(500)
    await still(page)
  }
  await still(page)
}
const shoot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name.replace(/[^\w.-]+/g, '_')}.png` }) }
const wayIs = (page, want, where) => expect.poll(async () => (await button(page))?.way, { message: `${where}: the button is at "${want}"`, timeout: 15000 }).toMatch(new RegExp(`^(${want})$`))

/** One stop's question answered: waiting, whole, sent, and the way on in the same place. */
async function answer(page, hand, stop, tag, { wrong = false, card = false } = {}) {
  const several = (stop.m.quiz?.questions.length || 1) > 1
  const questions = several ? stop.m.quiz.questions.map((q) => q.qid) : [stop.m.quiz?.questions[0]?.qid ?? null]
  await expect(page.locator('[data-check-bar], [data-learn-way]').first()).toBeAttached()
  for (const [i, qid] of questions.entries()) {
    if (several) await expect.poll(async () => (await strip(page))?.qid, { message: `${stop.id}: question ${i + 1} is asked`, timeout: 8000 }).toBe(qid)
    if (several && i) await page.waitForTimeout(900)
    const list = moves(stop, qid, { wrong })
    const before = await oneWay(page, `${tag} waiting`)
    if (!i) await shoot(page, `${tag}-1-waiting`)
    if (answerKind(stop.m, qid)) expect(await hiddenBehind(page, stop), `${tag}: drawn over its plate`).toEqual([])
    const soft = before.way === 'next' && !stop.graded
    if (!soft) expect([before.way, before.off], `${tag}: it waits for an answer, in words`).toEqual(['held', true])
    for (const [n, move] of list.entries()) {
      await still(page)
      await hand.place(stop, qid, move)
      if (n < list.length - 1 && stop.graded) expect((await button(page)).way, `${tag}: ${n + 1} of ${list.length} placed`).toBe('held')
    }
    if (several && i < questions.length - 1) continue
    if (!stop.graded) { await wayIs(page, 'next', `${tag} given`); await shoot(page, `${tag}-3-sent`); return }
    await wayIs(page, 'submit', `${tag} placed`)
    const ready = await oneWay(page, `${tag} placed`)
    expect((await strip(page)).state, `${tag}: nothing is sent before the button is pressed`).not.toBe('submitted')
    expect([ready.words, ready.right, ready.bottom], `${tag}: in the same corner`).toEqual([/^(Submit|Check)/.exec(ready.words)?.input, before.right, before.bottom])
    if (answerKind(stop.m, qid)) {
      const chip = await boxOf(page, stop, 'card-' + list[0].chip), lane = await boxOf(page, stop, 'column-' + list[0].lane)
      expect(chip.cx > lane.x && chip.cx < lane.x + lane.w && chip.cy > lane.y && chip.cy < lane.y + lane.h, `${tag}: the check mark is on the answer`).toBe(true)
    }
    await still(page)
    await shoot(page, `${tag}-2-placed`)
    await hand.press()
    await expect.poll(async () => (await strip(page))?.state, { message: `${tag}: sent`, timeout: 15000 }).toBe('submitted')
    // the card stands over the stage, with the way on in it (CourseCards.jsx CheckCard)
    if (card) { await expect(page.locator('[data-course-card]')).toHaveAttribute('data-course-card', 'check-passed', { timeout: 15000 }); await still(page); await shoot(page, `${tag}-3-sent`); return }
    await page.waitForTimeout(900)
    await shoot(page, `${tag}-3-sent`)
    await oneWay(page, `${tag} sent`)
  }
}
async function write(page, hand, stop) {
  const card = await boxOf(page, stop, 'card-' + stop.m.cards[0].id)
  if (hand.name === 'keys') { await hand.tabTo(`g[data-node-id="${stop.spec.scope}:card-${stop.m.cards[0].id}"]`); await page.keyboard.press('Enter') } else if (hand.name === 'finger') await page.touchscreen.tap(card.cx, card.cy); else await page.mouse.dblclick(card.cx, card.cy)
  await page.waitForTimeout(700)
  await page.keyboard.type('Call the on-call lead first.')
  if (hand.name === 'keys') await page.keyboard.press('Control+Enter'); else await page.mouse.click(8, 420)
  await wayIs(page, 'next', `${stop.id} written`)
}

/** From the stop on screen to the badge. → the questions answered. */
async function play(page, hand, slug) {
  const { stops, at } = course(slug), last = stops.at(-1).id
  const done = new Set()
  for (let presses = 0; presses < 400; presses++) {
    const id = await stopOn(page), stop = at(id), tag = `${slug}-${hand.name}-${id}`
    if (id === last) break
    if (!done.has(id)) {
      done.add(id)
      if (stop.spec) await rest(page, hand); else await page.waitForTimeout(READ_MS)
      // (a guest is asked to sign in once on the way: they go on as they are)
      const ask = page.locator('[data-course-guest-continue]')
      if (await ask.count()) {
        // (by keyboard the card steps aside while an answer is chosen, so it is answered only where Tab comes to it)
        if (hand.name === 'keys') await hand.tabTo('[data-course-guest-continue]').then(() => page.keyboard.press('Enter'), async (fault) => { if (await ask.count()) throw fault })
        else await ask.first().click()
        await page.waitForTimeout(900)
      }
      if (stop.spec && stop.writes) await write(page, hand, stop)
      else if (stop.spec) await answer(page, hand, stop, tag, { card: stop.ends })
      if (stop.ends) {
        await hand.press('[data-card-exit]')
        await expect(page.locator('[data-course-card="check-passed"]'), `${tag}: Go on closes the card`).toHaveCount(0)
        await expect.poll(() => stopOn(page), { message: `${tag}: and goes on`, timeout: 15000 }).not.toBe(id)
        await page.waitForTimeout(700)
        await still(page)
        continue
      }
      if (stop.spec) await wayIs(page, 'next', `${tag} may go on`)
    }
    await hand.press()
    await page.waitForTimeout(700)
    await still(page)
  }
  expect(await stopOn(page), 'the last stop').toBe(last)
  return [...done].filter((id) => at(id).spec).length
}

const HANDS = [['mouse', { viewport: { width: 1440, height: 900 } }, (page) => pointer(page)], ['keys', { viewport: { width: 1440, height: 900 } }, keyboard],
  ['finger', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }, (page) => pointer(page, { touch: true, narrow: true })]]
for (const slug of ['ransomware-tabletop', 'check-before-you-share']) for (const [name, context, hold] of HANDS) {
  test(`${slug} from its first question to the badge with ${name === 'keys' ? 'the keyboard alone' : 'a ' + name}`, async ({ browser }) => {
    test.setTimeout(30 * 60000)
    const ctx = await browser.newContext(context), page = await ctx.newPage(), faults = []
    page.on('pageerror', (e) => faults.push(e.message))
    await open(page, slug, course(slug).stops[0].id)
    const answered = await play(page, hold(page), slug)
    expect(answered).toBeGreaterThan(10)
    await page.waitForTimeout(2500)
    // the badge: everything a learner does alone is done (the tabletop's own exercise is played by a team, in a room)
    const left = await page.evaluate(() => [...document.querySelectorAll('[data-bar-segment][data-state="todo"]')].map((el) => el.dataset.barSegment))
    expect(left, 'what the badge still needs').toEqual(slug === 'ransomware-tabletop' ? ['e-tabletop'] : [])
    if (!left.length && name !== 'finger') await expect(page.locator('[data-bar-progress]')).toHaveText(/^(\d+) of \1 steps$/)
    // a guest: the badge waits for a name, or for a team (learn-course-guide.spec.mjs has the end card in all its states)
    await expect(page.locator('[data-course-card]')).toHaveAttribute('data-course-card', left.length ? 'end-left' : /end-(account|earned)/)
    await shoot(page, `${slug}-${name}-badge`)
    expect(await hiddenBehind(page, course(slug).stops.at(-1)), 'the last rating is drawn over its plate').toEqual([])
    // the learner's next course, under the rating, is read and pressed there: never under Back and Done
    const [foot, bar] = await page.evaluate(() => [document.querySelector('g[data-node-id$="__next"]')?.getBoundingClientRect().bottom, Math.min(...[...document.querySelectorAll('[data-learn-controls] button')].filter((el) => el.offsetWidth).map((el) => el.getBoundingClientRect().top))])
    if (page.viewportSize().width < 600 && foot) expect(foot, 'the next course stands over the buttons').toBeLessThanOrEqual(bar)
    expect(faults).toEqual([])
    await ctx.close()
  })
}

// ---- one question at a time ----------------------------------------------------------------------------------------------------

const TABLETOP = 'ransomware-tabletop'
const WIDE = { viewport: { width: 1440, height: 900 } }, PHONE = HANDS[2][1]
const markOn = (page, stop) => page.evaluate(([scope, chip]) => document.querySelector(`g[data-node-id="${scope}:card-${chip}"] text`)?.textContent.trim(), [stop.spec.scope, stop.m.quiz.questions[0].cards[0]])
const at = async (browser, context, slug, step, narrow = context === PHONE) => {
  const ctx = await browser.newContext(context), page = await ctx.newPage(), hand = pointer(page, { touch: Boolean(context.hasTouch), narrow })
  await open(page, slug, step)
  await rest(page, hand)
  const ask = page.locator('[data-course-guest-continue]')
  if (await ask.count()) { await ask.first().click(); await page.waitForTimeout(700); await still(page) }
  return { ctx, page, hand, stop: course(slug).at(step) }
}

for (const [w, context] of [[1440, WIDE], [390, PHONE]]) {
  test(`${w}: a practice answer not right says so on the answer, the question stays in sight, and another press answers again`, async ({ browser }) => {
    test.setTimeout(180000)
    const { ctx, page, hand, stop } = await at(browser, context, TABLETOP, 'q-first-move')
    await answer(page, hand, stop, `wrong-${w}`, { wrong: true })
    await still(page)
    expect(await markOn(page, stop)).toBe('✗ Not quite')
    await expect(page.locator('[data-check-said]')).toHaveText('Not quite. Choose another answer, or go on.')
    const under = await page.evaluate((id) => document.querySelector(`g[data-node-id="${id}"] text`).getBoundingClientRect().top - document.querySelector('[data-check-bar]').getBoundingClientRect().bottom, 'q-first-move__prompt')
    expect(under, 'the question is not under the strip').toBeGreaterThan(-2)
    expect((await button(page)).way).toBe('next')
    const [right] = moves(stop, stop.m.quiz.questions[0].qid)
    await hand.place(stop, stop.m.quiz.questions[0].qid, right)
    await wayIs(page, 'submit', 'another answer chosen')
    expect(await markOn(page, stop)).toBe('✓')
    await hand.press()
    await expect(page.locator('[data-check-said]')).toHaveText(/^Right\./)
    expect(await markOn(page, stop)).toBe('✓ Right')
    await wayIs(page, 'next', 'answered right')
    await ctx.close()
  })

  test(`${w}: a badge check not passed leads to what to look at again from the same place, never past it`, async ({ browser }) => {
    test.setTimeout(240000)
    const { ctx, page, hand } = await at(browser, context, TABLETOP, 'c-check-prepare')
    for (const id of ['c-check-prepare', 'c-check-prepare~q2', 'c-check-prepare~q3']) {
      const stop = course(TABLETOP).at(id)
      await expect.poll(() => stopOn(page)).toBe(id)
      await rest(page, hand)
      if (id === 'c-check-prepare') {
        const list = moves(stop, null)
        for (const [i, move] of list.entries()) { await still(page); await hand.place(stop, null, { chip: list[(i + 1) % list.length].chip, lane: move.lane }) }
        await wayIs(page, 'submit', 'placed'); await hand.press(); await wayIs(page, 'next', 'sent')
        // (a second press right after the first is the same press, never Next)
        await page.waitForTimeout(900)
      } else await answer(page, hand, stop, `failed-${w}-${id}`, { wrong: true })
      if (id !== 'c-check-prepare~q3') await hand.press()
    }
    await wayIs(page, 'start', 'not passed')
    await expect(page.locator('[data-check-said]')).toHaveText(/^Not passed: \d+%\. You need 80%\. 2 attempts left\./)
    const start = await oneWay(page, 'not passed')
    expect(start.words).toBe('See where you stand')
    // pressed at once, before the card has come by itself: the card, not an empty board (learn-course-guide.spec.mjs goes on from it)
    await hand.press()
    await expect(page.locator('[data-course-card="check-review"]')).toBeVisible({ timeout: 900 })
    await expect(page.locator('[data-card-start]')).toHaveText('Start attempt 2')
    await expect(page.locator('[data-card-start]')).toHaveAttribute('aria-disabled', 'true')
    expect(await stopOn(page)).toBe('c-check-prepare~q3')
    await shoot(page, `failed-${w}-look-again`)
    await ctx.close()
  })
}

test('an answer sent before comes back as a check mark, and may still be changed', async ({ browser }) => {
  test.setTimeout(180000)
  const { ctx, page, hand, stop } = await at(browser, WIDE, TABLETOP, 'c-check-prepare~q2')
  await answer(page, hand, stop, 'before')
  await page.reload()
  await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
  await rest(page, hand)
  const { chip, lane } = moves(stop, stop.m.quiz.questions[0].qid)[0]
  expect(await markOn(page, stop)).toBe('✓')
  const card = await boxOf(page, stop, 'card-' + chip), column = await boxOf(page, stop, 'column-' + lane)
  expect(card.cx > column.x && card.cx < column.x + column.w).toBe(true)
  await expect(page.locator('[data-check-said]')).toHaveText('Answer sent. You can still change it.')
  await hand.place(stop, stop.m.quiz.questions[0].qid, moves(stop, stop.m.quiz.questions[0].qid, { wrong: true })[0])
  await wayIs(page, 'submit', 'changed')
  await ctx.close()
})

test('two quick presses send one answer and stay at the question', async ({ browser }) => {
  test.setTimeout(180000)
  const { ctx, page, hand, stop } = await at(browser, WIDE, TABLETOP, 'c-check-prepare~q2')
  const qid = stop.m.quiz.questions[0].qid
  await hand.place(stop, qid, moves(stop, qid)[0])
  await wayIs(page, 'submit', 'placed')
  await page.dblclick(BUTTON)
  await page.waitForTimeout(1500)
  expect(await stopOn(page)).toBe('c-check-prepare~q2')
  expect((await strip(page)).state).toBe('submitted')
  await ctx.close()
})

const SIZES = [['320 wide', { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }], ['1024 wide', { viewport: { width: 1024, height: 768 } }],
  ['a 1440 window at 200 percent', { viewport: { width: 720, height: 450 }, deviceScaleFactor: 2 }], ['no motion', { ...WIDE, reducedMotion: 'reduce' }], ['large text', { ...PHONE }]]
for (const [what, context] of SIZES) for (const step of ['c-check-prepare~q3', 'q-who-hears']) test(`${what}: ${step} is answered with the one button, whole and in reach`, async ({ browser }) => {
  test.setTimeout(180000)
  const { ctx, page, hand, stop } = await at(browser, context, TABLETOP, step, context.viewport.width < 600)
  if (what === 'large text') { await page.addStyleTag({ content: 'html{font-size:200%!important}' }); await page.waitForTimeout(500); await still(page) }
  await answer(page, hand, stop, `${what}-${step}`)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs past the side').toBe(true)
  await ctx.close()
})

// (a page of its own on the test harness: the library has dark courses only)
if (process.env.SLATEBOX_LIGHT) for (const [w, context] of [[1440, WIDE], [390, PHONE]]) test(`${w}: a light course is answered the same way`, async ({ browser }) => {
  test.setTimeout(180000)
  for (const step of ['c-check-prepare~q3', 'q-first-move']) {
    const { ctx, page, hand, stop } = await at(browser, context, 'light-tabletop', step)
    await answer(page, hand, stop, `light-${w}-${step}`, { wrong: step === 'q-first-move' })
    await ctx.close()
  }
})

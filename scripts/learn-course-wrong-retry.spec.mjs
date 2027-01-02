// A course question answered wrong is simply answered again (owner, 2026-12-05 on TEST, Incident response, "…signs in to
// the team's app at 2 a.m. Is that an incident?"): after "My guess" was dropped in a wrong column the card showed "✗ My
// guess", the strip said "You answered this one. Choose Try again to answer again." and every drag snapped back until
// Try again was pressed. "It should shake the message or something saying wrong, and then auto let the user try again."
// In the same screenshot the question and its reveal were cut off on both sides: the learner had zoomed in (a pinch),
// and the answer left the camera there.
//   1. a wrong answer, checked, says "Not quite. Choose another answer." (shaken once, said to screen readers), no Try
//      again button; the check mark is dragged on to the right answer and checked right (one button answers, 2026-12-25);
//   2. with reduced motion the line appears without the shake;
//   3. at 1440 and 390 the question and the reveal sit inside the stop's frame and on screen at rest, and after an
//      answer given zoomed in, the camera comes back so both are seen whole: clear of the strip over them and of Back
//      and Next under them, the explanation at 14 px or more (2026-12-31: its last lines lay under the buttons at 390,
//      and after a wrong answer the strip lay over the question).
//   4. on a phone too small for all of it, Next shows the explanation before the next stop, and Back the question again.
// Against a local app or TEST, as a fresh guest (the library course is seeded on test, dev and stage, held on prod):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-course-wrong-retry.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page (default /library/incident-response/play?step=q-predict-login); {uid} in it is
// a fresh guest id per test (the player harness names its guest in the address; the app makes one per browser context).
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'
import { boardScope } from '../web/app/imports/api/common/learn/course-layout.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const STEP = 'q-predict-login'
const PLAY = process.env.SLATEBOX_PLAY_PATH || `/library/incident-response/play?step=${STEP}`
const SCOPE = boardScope(STEP)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.setTimeout(180000)

const rectOf = (page, id) => page.evaluate((id) => {
  const g = document.querySelector(`g[data-node-id="${id}"]`)
  if (!g) return null
  const r = (g.querySelector('text') && id.endsWith('__prompt') ? g.querySelector('text') : g).getBoundingClientRect()
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, cx: r.left + r.width / 2, cy: r.top + r.height / 2, width: r.width, height: r.height }
}, id)
const textRect = (page, id) => page.evaluate((id) => {
  const t = document.querySelector(`g[data-node-id="${id}"] text`)
  if (!t || !t.textContent.trim()) return null
  const r = t.getBoundingClientRect()
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
}, id)
// which column the chip's middle is over
async function laneOf(page) {
  const chip = await rectOf(page, `${SCOPE}:card-guess`)
  for (const lane of ['tray', 'c1', 'c2', 'c3']) {
    const col = await rectOf(page, `${SCOPE}:column-${lane}`)
    if (chip && col && chip.cx > col.left && chip.cx < col.right && chip.cy > col.top && chip.cy < col.bottom) return lane
  }
  return null
}
// an answer chosen: the first by a press on it (its open mark becomes the check mark), then the check mark is dragged on
async function drag(page, lane) {
  const col = await rectOf(page, `${SCOPE}:column-${lane}`)
  if (await laneOf(page) === 'tray') { await page.mouse.click(col.cx, col.top + col.height * 0.62); await page.waitForTimeout(1200); return }
  const chip = await rectOf(page, `${SCOPE}:card-guess`)
  const to = { x: col.cx, y: col.top + col.height * 0.62 }
  await page.mouse.move(chip.cx, chip.cy)
  await page.mouse.down()
  for (let i = 1; i <= 24; i++) await page.mouse.move(chip.cx + (to.x - chip.cx) * i / 24, chip.cy + (to.y - chip.cy) * i / 24)
  await page.waitForTimeout(140)
  await page.mouse.up()
  await page.waitForTimeout(1200)
}
// the one button at the lower right, once it offers to check
async function check(page) {
  await expect(page.locator('[data-learn-next]')).toHaveAttribute('data-learn-way', 'submit')
  await expect(page.locator('[data-learn-next]')).toHaveText('Check')
  await page.click('[data-learn-next]')
  await page.waitForTimeout(1200)
}
async function open(page) {
  const path = PLAY.replace('{uid}', 'gst-' + Math.random().toString(36).slice(2, 10))
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + 'probe=1')
  await page.waitForSelector('[data-learn-controls]', { timeout: 90000 })
  await page.waitForFunction((id) => Boolean(document.querySelector(`g[data-node-id="${id}"]`)), `${SCOPE}:card-guess`, { timeout: 60000 })
  // the stop's approach beats, pressed through to its rest (where the board takes answers)
  for (let k = 0; k < 6; k++) {
    if (!(await page.evaluate(() => { const b = document.querySelector('[data-learn-skip]'); return Boolean(b && !b.hidden) }))) break
    await page.click('[data-learn-next]', { force: true })
    await page.waitForTimeout(1600)
  }
  await page.waitForSelector('[data-check-bar]', { timeout: 30000 })
  await page.waitForTimeout(1200)
}
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' }) : null)
const inside = (inner, outer, slack = 2) => inner.left >= outer.left - slack && inner.right <= outer.right + slack && inner.top >= outer.top - slack && inner.bottom <= outer.bottom + slack
/** What the course's own bars leave free of the screen. */
const freeView = (page) => page.evaluate(() => {
  const at = (selector) => document.querySelector(selector)?.getBoundingClientRect()
  return { left: 0, top: at('[data-check-docked]')?.bottom ?? 0, right: innerWidth, bottom: innerWidth < 600 ? at('[data-learn-controls]').top : innerHeight }
})
/** How large note `id`'s letters are on the screen, in CSS px. */
const lettersOf = (page, id) => page.evaluate((id) => {
  const words = document.querySelector(`g[data-node-id="${id}"] text`)
  return parseFloat(getComputedStyle(words).fontSize) * words.getScreenCTM().a
}, id)
async function contained(page, label, ids = ['prompt', 'reveal']) {
  const view = await freeView(page)
  const plate = await rectOf(page, `${STEP}__plate`)
  for (const id of ids.map((part) => `${STEP}__${part}`)) {
    const t = await textRect(page, id)
    expect(t, `${label}: ${id} drawn`).not.toBeNull()
    expect(inside(t, plate), `${label}: ${id} inside its frame ${JSON.stringify({ t, plate })}`).toBe(true)
    expect(inside(t, view), `${label}: ${id} on screen ${JSON.stringify({ t, view })}`).toBe(true)
  }
}

test('a wrong answer says not quite, and the check mark is dragged on to the right answer with no Try again', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await ctx.newPage()
  await open(page)
  await drag(page, 'c1')
  expect(await laneOf(page)).toBe('c1')
  await check(page)
  await expect(page.locator('[data-check-said]')).toHaveText(/^Not quite\. Choose another answer(\.|, or go on\.)/)
  await expect(page.locator('[data-check-wrong-said]')).toHaveText('Not quite. Choose another answer.')
  await expect(page.locator('[data-check-again]')).toHaveCount(0)
  // the line shakes once (an animation is set on it)
  expect(await page.locator('[data-check-wrong]').evaluate((el) => getComputedStyle(el).animationName)).not.toBe('none')
  await drag(page, 'c2')
  expect(await laneOf(page), 'the card moved on, not snapped back').toBe('c2')
  await check(page)
  await expect(page.locator('[data-check-said]')).toHaveText(/^Right\./)
  await expect(page.locator('[data-check-wrong]')).toHaveCount(0)
  await ctx.close()
})

test('with reduced motion the not-quite line appears without the shake', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  await open(page)
  await drag(page, 'c3')
  await check(page)
  await expect(page.locator('[data-check-wrong]')).toHaveText(/^Not quite\./)
  expect(await page.locator('[data-check-wrong]').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  await ctx.close()
})

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`the question and its reveal are seen whole at ${w}, also after an answer given zoomed in`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...(w < 600 && { deviceScaleFactor: 2, hasTouch: false }) })
    const page = await ctx.newPage()
    await open(page)
    await contained(page, `${w} at rest`)
    await drag(page, 'c1')
    await check(page)
    await contained(page, `${w} after a wrong answer`)
    expect(await lettersOf(page, `${STEP}__reveal`), `${w}: the explanation's letters`).toBeGreaterThanOrEqual(14)
    // the explanation says more than a nudge would: Review stands by itself beside the score
    await expect(page.locator('[data-check-hint]')).toHaveCount(0)
    await shot(page, `wrong-${w}`)
    // zoomed in over the board (a pinch on a trackpad is a ctrl+wheel), then answered again
    const chip = await rectOf(page, `${SCOPE}:card-guess`)
    await page.mouse.move(chip.cx, chip.cy - 40)
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -300)
    await page.keyboard.up('Control')
    await page.waitForTimeout(900)
    await drag(page, 'c2')
    await page.waitForTimeout(1800)
    expect(await laneOf(page)).toBe('c2')
    await check(page)
    await contained(page, `${w} after an answer given zoomed in`)
    await shot(page, `right-${w}`)
    await ctx.close()
  })
}

test('on a small phone the explanation has a page of its own behind Next, and Back shows the question again', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 })
  const page = await ctx.newPage()
  await open(page)
  await drag(page, 'c2')
  await page.waitForTimeout(900)
  await check(page)
  await page.waitForTimeout(1500)
  await contained(page, 'the question', ['prompt'])
  await shot(page, 'small-question')
  await page.locator('[data-learn-next]').click()
  await page.waitForTimeout(2600)
  await contained(page, 'the explanation', ['reveal'])
  expect(await lettersOf(page, `${STEP}__reveal`)).toBeGreaterThanOrEqual(14)
  await shot(page, 'small-explanation')
  await page.locator('[data-learn-back]').click()
  await page.waitForTimeout(2600)
  await contained(page, 'the question again', ['prompt'])
  await ctx.close()
})

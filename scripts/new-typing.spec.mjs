// Typing on /new while the app is still on its way (server/first-load/new-shell.mjs, pages/shellHandover.mjs): the served
// page's question shows first, and the start page takes it over once it has drawn. Every letter typed at any moment
// arrives, in order; the cursor (and a selection) stays where the person had it, mid-text too; an Enter pressed while the
// app is on its way sends the whole text once; a paste, a word in an input method and a phone keyboard each arrive; and
// the box takes the focus only from someone who was in the served one. Real key presses, a fresh visitor each time, the
// processor four times slower, typing started at many moments so the switch comes before, during and after.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test new-typing.spec.mjs
// A local app (or test): each Enter makes a guest and a slate.
import { expect, test } from '@playwright/test'

const ORIGIN = (process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911').replace(/\/$/, '')
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Makes guests and slates: a local app or test.')
test.use({
  ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }),
  viewport: { width: 1440, height: 900 },
})
// up to 22 fresh visitors a test, each loading /new at a quarter of the speed: a busy machine may need more (SLATEBOX_TYPING_TEST_MS)
test.setTimeout(Number(process.env.SLATEBOX_TYPING_TEST_MS || 600000))
/** One line for each visitor as it ends, so a run cut short still says what each one saw. */
const said = (what, detail) => console.log(`  ${test.info().title.slice(0, 40)} | ${what} ${JSON.stringify(detail)}`)

const SLOWER = Number(process.env.SLATEBOX_TYPING_CPU || 4)
const MOMENTS = [0, 200, 400, 700, 1000, 1400, 1900, 2500, 3200, 4000]
const KEY_DELAY = 55
// a click or tap on a box that never comes is a failure, never a wait to the end of the test
const ACT_MS = 20000
const SENTENCE = 'plan a school fair with my neighbors'

const shellInput = '#sb-new-say'
const appBox = '[data-first-text]'

/** A fresh visitor on /new with a slower processor, waiting until the served question shows. */
async function arrive(browser, { phone = false, before = null } = {}) {
  const context = await browser.newContext({
    ...(phone ? { viewport: typeof phone === 'object' ? phone : { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } }),
    reducedMotion: 'reduce',
  })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: ORIGIN })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: SLOWER })
  const sent = []
  const loads = []
  page.on('websocket', (ws) => ws.on('framesent', ({ payload }) => {
    const text = String(payload)
    if (/firstSlate\.(create|open)/.test(text)) sent.push(text)
  }))
  page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) loads.push(frame.url()) })
  if (before) await before(page)
  await page.goto(`${ORIGIN}/new?probe=1`, { waitUntil: 'commit' })
  await page.locator(shellInput).waitFor({ state: 'visible', timeout: 60000 })
  return { context, page, cdp, sent, loads }
}

/** Whether the served question is still what the person sees. */
const shellShown = (page) => page.evaluate(() => { const el = document.getElementById('sb-new'); return Boolean(el && !el.hidden && getComputedStyle(el).display !== 'none') })
/** Until the start page has taken over: the served question gone and the app's box drawn. */
const tookOver = (page) => page.waitForFunction(() => {
  const el = document.getElementById('sb-new')
  return Boolean(document.querySelector('[data-first-text]')) && (!el || el.hidden || getComputedStyle(el).display === 'none')
}, null, { timeout: 120000 })
/** The app's box as it is: its words, its selection, and whether it has the focus. */
const boxNow = (page) => page.evaluate(() => {
  const box = document.querySelector('[data-first-text]')
  return { value: box?.value, start: box?.selectionStart, end: box?.selectionEnd, focused: document.activeElement === box, active: document.activeElement?.tagName }
})
/** The box the person can see: the served one while it shows, else the app's. */
const visibleBox = (page) => page.locator(`${shellInput}:visible, ${appBox}:visible`).first()
// A click or tap on whichever box shows. The app can put its box in place of the served one while the press is under way;
// a person's press then lands in the box that shows, so the press is made again on the box that shows now.
async function press(page, how = 'click') {
  const until = Date.now() + ACT_MS
  for (;;) {
    try { return await visibleBox(page)[how]({ timeout: 1500 }) } catch (error) { if (Date.now() > until) throw error }
  }
}

test('every letter typed at any moment arrives in order, and the cursor stays at the end', async ({ browser }) => {
  let during = 0
  const wrong = []
  for (const moment of MOMENTS) {
    const { context, page } = await arrive(browser)
    await page.waitForTimeout(moment)
    const before = await shellShown(page)
    await press(page)
    await page.keyboard.type(SENTENCE, { delay: KEY_DELAY })
    const after = await shellShown(page)
    if (before && !after) during += 1
    await tookOver(page)
    const box = await boxNow(page)
    if (box.value !== SENTENCE || box.start !== SENTENCE.length || box.end !== SENTENCE.length || !box.focused) wrong.push({ moment, before, after, ...box })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong, 'typed at these moments, the words or the cursor came out wrong').toEqual([])
  expect(during, 'the switch came while typing at least twice (else nothing here tried it)').toBeGreaterThanOrEqual(2)
})

test('mid-text: letters typed after moving the cursor back land there, across the switch', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 400, 1000, 1900, 3200]) {
    const { context, page } = await arrive(browser)
    await page.waitForTimeout(moment)
    await press(page)
    await page.keyboard.type('plan a fair', { delay: KEY_DELAY })
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft', { delay: 20 })
    await page.keyboard.type('school ', { delay: KEY_DELAY })
    await page.keyboard.type('fun ', { delay: KEY_DELAY })
    await tookOver(page)
    const box = await boxNow(page)
    const want = 'plan a school fun fair'
    if (box.value !== want || box.start !== 'plan a school fun '.length || !box.focused) wrong.push({ moment, ...box })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('a fast typist on a phone, from the moment the box shows: every letter, in order', async ({ browser }) => {
  const words = 'plan a school fair with my neighbors and a budget'
  const wrong = []
  for (let round = 0; round < 2; round++) {
    for (const moment of [0, 60, 130, 220, 320, 450, 600, 800, 1000, 1300, 1700]) {
      const { context, page } = await arrive(browser, { phone: { width: 412, height: 823 } })
      await page.waitForTimeout(moment)
      await press(page, 'tap')
      await page.keyboard.type(words, { delay: 25 })
      await tookOver(page)
      await page.waitForTimeout(600)
      const box = await boxNow(page)
      if (box.value !== words || box.start !== words.length) wrong.push({ round, moment, ...box })
      said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
      await context.close()
    }
  }
  expect(wrong).toEqual([])
})

test('deleting, and a word put in place of another (as a phone corrects one), across the switch', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 400, 1000, 1900, 3200]) {
    const { context, page } = await arrive(browser, { phone: true })
    await page.waitForTimeout(moment)
    await press(page, 'tap')
    await page.keyboard.type('plan a scool', { delay: KEY_DELAY })
    for (let i = 0; i < 5; i++) await page.keyboard.press('Backspace', { delay: 30 })
    await page.keyboard.type('school fiar', { delay: KEY_DELAY })
    // the last word selected and put in at once, as a phone's correction does
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft')
    await page.keyboard.insertText('fair')
    await page.keyboard.type(' soon', { delay: KEY_DELAY })
    await tookOver(page)
    const box = await boxNow(page)
    const want = 'plan a school fair soon'
    if (box.value !== want || box.start !== want.length || !box.focused) wrong.push({ moment, ...box })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('a selection made before the switch is the selection after it, and typing replaces it', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 300, 700]) {
    const { context, page } = await arrive(browser)
    await page.waitForTimeout(moment)
    await press(page)
    await page.keyboard.type('plan a school fair', { delay: 30 })
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowLeft')
    const selectedInShell = await shellShown(page)
    await tookOver(page)
    const box = await boxNow(page)
    if (selectedInShell && (box.start !== 14 || box.end !== 18 || !box.focused)) wrong.push({ moment, ...box })
    await page.keyboard.type('party', { delay: 30 })
    const typed = await boxNow(page)
    if (typed.value !== 'plan a school party') wrong.push({ moment, typed })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('an Enter pressed while the app is on its way sends the whole text, once, without loading the page again', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 500, 1200, 2200, 3600]) {
    const { context, page, sent, loads } = await arrive(browser)
    await page.waitForTimeout(moment)
    await press(page)
    await page.keyboard.type(SENTENCE, { delay: 25 })
    await page.keyboard.press('Enter')
    await expect.poll(() => sent.length, { timeout: 120000 }).toBeGreaterThanOrEqual(1)
    await page.waitForTimeout(3000)
    const whole = sent.filter((frame) => frame.includes(SENTENCE)).length
    const again = loads.filter((url) => /[?&]say=/.test(url))
    if (sent.length !== 1 || whole !== 1 || again.length) wrong.push({ moment, sends: sent.length, whole, again })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('a paste and a word in an input method arrive whole, across the switch', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 700, 1900]) {
    const { context, page, cdp } = await arrive(browser)
    await page.waitForTimeout(moment)
    await press(page)
    await page.evaluate((t) => navigator.clipboard.writeText(t), 'plan a school fair')
    await page.keyboard.press('ControlOrMeta+V')
    await page.keyboard.type(' in ', { delay: KEY_DELAY })
    // a word composed in an input method, its steps spread over the switch, then put in
    for (const step of ['と', 'とう', 'とうき', 'とうきょ', 'とうきょう']) {
      await cdp.send('Input.imeSetComposition', { text: step, selectionStart: step.length, selectionEnd: step.length })
      await page.waitForTimeout(250)
    }
    await cdp.send('Input.insertText', { text: '東京' })
    await page.keyboard.type(' soon', { delay: KEY_DELAY })
    await tookOver(page)
    const box = await boxNow(page)
    const want = 'plan a school fair in 東京 soon'
    if (box.value !== want || box.start !== want.length || !box.focused) wrong.push({ moment, ...box })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('on a phone: a tap and the keyboard arrive whole, the cursor at the end', async ({ browser }) => {
  const wrong = []
  for (const moment of [0, 700, 1900, 3200]) {
    const { context, page } = await arrive(browser, { phone: true })
    await page.waitForTimeout(moment)
    await press(page, 'tap')
    await page.keyboard.type(SENTENCE, { delay: KEY_DELAY })
    await tookOver(page)
    const box = await boxNow(page)
    if (box.value !== SENTENCE || box.start !== SENTENCE.length || !box.focused) wrong.push({ moment, ...box })
    said(wrong.length ? 'so far wrong ' + wrong.length : 'ok so far', wrong[wrong.length - 1] ?? {})
    await context.close()
  }
  expect(wrong).toEqual([])
})

test('nothing on the page moves when the app takes over: the box stays where it was, and nothing shifts', async ({ browser }) => {
  for (const phone of [false, true]) {
    const { context, page } = await arrive(browser, { phone })
    await page.evaluate(() => {
      window.__shifts = 0
      new PerformanceObserver((list) => { for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.__shifts += entry.value }).observe({ type: 'layout-shift', buffered: true })
    })
    // the box a person sees: where "What should we make?" is asked, the whole form on both pages (its paperclip and its button
    // with it), to the pixel; on the page of jobs the served input, and around the app's text area the field's box
    const where = (sel) => page.evaluate((s) => {
      const el = [...document.querySelectorAll(s)].find((one) => one.offsetParent !== null), box = (one) => { const r = one?.getBoundingClientRect(); return r && [Math.round(r.x), Math.round(r.y), Math.round(r.width)] }
      return { form: box(el?.closest('form')), field: box(el?.closest('.MuiInputBase-root') ?? el), door: Boolean(document.querySelector('[data-make-tiles]')) }
    }, sel)
    const before = await where(shellInput)
    await press(page)
    await page.keyboard.type(SENTENCE, { delay: KEY_DELAY })
    await tookOver(page)
    await page.waitForTimeout(600)
    const after = await where(appBox)
    const shifts = await page.evaluate(() => window.__shifts)
    const part = after.door ? 'form' : 'field', most = after.door ? 1 : 2
    expect(before[part], 'the served box was there').toBeTruthy()
    expect(after[part].map((n, i) => Math.abs(n - before[part][i]) <= most), JSON.stringify({ phone, before, after })).toEqual([true, true, true])
    expect(shifts, 'layout shift').toBeLessThan(0.01)
    await context.close()
  }
})

test('Try again after the page stalled brings back the words typed before it, with the cursor at their end', async ({ browser }) => {
  // (the start page's own code is held back on the first visit until the page offers Try again: CODE_MS, 90 s)
  let holding = true, release
  const held = new Promise((done) => { release = done })
  const { context, page, loads } = await arrive(browser, {
    before: (p) => p.route('**/__meteor__/dynamic-import/**', async (route) => { if (holding) await held; await route.continue().catch(() => {}) }),
  })
  await page.locator(shellInput).click({ timeout: ACT_MS })
  await page.keyboard.type(SENTENCE, { delay: KEY_DELAY })
  const again = page.getByRole('button', { name: 'Try again' })
  await again.waitFor({ state: 'visible', timeout: 200000 })
  await page.screenshot({ path: test.info().outputPath('try-again-offered.png') })
  // pressed while the first visit's code is still held, as on a page that stalled; the load it starts is let through
  holding = false
  await again.click({ timeout: ACT_MS })
  release()
  await expect.poll(() => loads.length, { timeout: 60000 }).toBeGreaterThan(1)
  await tookOver(page)
  await page.waitForTimeout(600)
  await page.screenshot({ path: test.info().outputPath('try-again-words-back.png') })
  const box = await boxNow(page)
  expect(box.value, 'the words typed before Try again').toBe(SENTENCE)
  expect([box.start, box.end], 'the cursor at the end of the words').toEqual([SENTENCE.length, SENTENCE.length])
  await context.close()
})

test('the app box takes the focus only from someone who was in the served one', async ({ browser }) => {
  // typed, then left (a click on the heading): the words come along, the focus does not
  const left = await arrive(browser)
  await left.page.locator(shellInput).click({ timeout: ACT_MS })
  await left.page.keyboard.type('plan a fair', { delay: 30 })
  // the heading of whichever page shows: the app can put its own in place of the served one while the click is under way
  for (const until = Date.now() + ACT_MS; ;) {
    try { await left.page.getByRole('heading', { level: 1 }).filter({ visible: true }).first().click({ timeout: 1500 }); break } catch (error) { if (Date.now() > until) throw error }
  }
  await tookOver(left.page)
  const leftBox = await boxNow(left.page)
  expect(leftBox.value).toBe('plan a fair')
  expect(leftBox.focused).toBe(false)
  await left.context.close()
  // never touched: nothing is focused for them
  const untouched = await arrive(browser)
  await tookOver(untouched.page)
  await untouched.page.waitForTimeout(500)
  const box = await boxNow(untouched.page)
  expect(box.value).toBe('')
  expect(box.focused).toBe(false)
  await untouched.context.close()
})

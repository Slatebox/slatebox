// A crash takes away what broke and nothing else, and a page that is gone says so (2026-12-21: one starter card broke,
// React took the whole app off the page, and a guest looked at "Opening your slate…" for good).
//
// Each case makes one of the app's own components throw on its next draw, in the built app: its fiber's function is put
// aside for one that throws, and its own state setter asks for the draw. From there it is React's and the app's doing.
//   - a nudge (the cookie notice): it goes, the slate stays and still works; a part a person needs (Undo and Redo): a line
//     in its place, Try again brings it back, and the + menu beside it stays;
//   - Export pressed with the connection gone: a line says so, and Try again opens it once back;
//   - Ask Slatebox: a line in its place, Try again brings it back;
//   - the canvas page itself: the card with Reload, at 1440 and 390, light and dark; the note added just before is on the
//     slate after Reload; one report of five words, none of them the person's; none with Do Not Track;
//   - the app's script does not come: the card, never the splash for good.
//
//   SLATEBOX_ORIGIN=http://127.0.0.1:4310 npx playwright test -c scripts/playwright.config.mjs crash-guard.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps a picture of each card.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(150000)
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }) : null)

/** The nearest component above `selector` that has state throws (with `whole`, the nearest that no guard is above: the page). */
const crash = (page, selector, whole = false) => page.evaluate(([at, outermost]) => {
  const node = document.querySelector(at)
  if (!node) throw new Error(`nothing at ${at}`)
  const isGuard = (one) => Boolean(one.stateNode && typeof one.type === 'function' && one.type.getDerivedStateFromError)
  const setter = (one) => {
    if (typeof one.type !== 'function' || one.type.prototype?.isReactComponent) return null
    for (let hook = one.memoizedState; hook; hook = hook.next) if (typeof hook?.queue?.dispatch === 'function') return hook.queue.dispatch
    return null
  }
  const guarded = (one) => { for (let up = one; up; up = up.return) if (isGuard(up)) return true; return false }
  let fiber = node[Object.keys(node).find((key) => key.startsWith('__reactFiber$'))]
  while (fiber && (!setter(fiber) || (outermost && guarded(fiber)))) fiber = fiber.return
  if (!fiber) throw new Error('no component with state here')
  const set = setter(fiber)
  const broken = () => { throw new Error('Minified React error #299; visit https://react.dev/errors/299?args[]=private%20words for the full message') }
  fiber.type = broken
  if (fiber.alternate) fiber.alternate.type = broken
  set({ any: 'value' })
}, [selector, whole])

async function openSlate(browser, { width = 1440, height = 900, mode, dnt = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...(width < 600 && { hasTouch: true, isMobile: true }) })
  await context.addInitScript(([chosen, asks]) => {
    if (chosen) localStorage.setItem('mui-mode', chosen)
    if (asks) Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' })
  }, [mode, dnt])
  const page = await context.newPage()
  const reports = []
  page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => { if (/connection\.report/.test(String(payload)) && /broke/.test(String(payload))) reports.push(String(payload)) }))
  await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
  await page.waitForURL(/\/canvas\//, { timeout: 60000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas) && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  return { context, page, reports }
}
const addNote = (page, id) => page.evaluate((nid) => { window.slate.v2.addNode({ id: nid, text: 'A note', x: 220, y: 220, width: 160, height: 90 }) }, id)
const noteCount = (page) => page.evaluate(() => window.slate.v2.nodes.allNodes.length)
const card = (page) => page.getByRole('alertdialog', { name: 'This page stopped working' })
const reportOf = (raw) => JSON.parse(/\{\\*"how.*?\}/.exec(raw)[0].replaceAll('\\', ''))

test('a nudge that breaks goes by itself, and the slate goes on', async ({ browser }) => {
  const { context, page, reports } = await openSlate(browser)
  await expect(page.locator('[data-cookie-notice]')).toBeVisible()
  await crash(page, '[data-cookie-notice]')
  await expect(page.locator('[data-cookie-notice]')).toHaveCount(0)
  await crash(page, '.sb-undo-redo')
  await expect(page.locator('.sb-undo-redo')).toHaveCount(0)
  const line = page.locator('[data-part-stopped]')
  await expect(line).toContainText('Undo and Redo stopped working. Try again, or reload the page.')
  await line.getByRole('button', { name: 'Try again' }).click()
  await expect(page.locator('.sb-undo-redo').first()).toBeVisible()
  await expect(line).toHaveCount(0)
  await expect(card(page)).toHaveCount(0)
  await expect(page.locator('#sb-boot')).toBeHidden()
  // the slate is still there, takes a note, and the page still answers
  const before = await noteCount(page)
  await addNote(page, 'still-here')
  await expect.poll(() => noteCount(page)).toBe(before + 1)
  await expect.poll(() => reports.length).toBe(2)
  expect(reports.map((one) => reportOf(one).how)).toEqual(reports.map(() => 'part'))
  expect(reports.map((one) => reportOf(one).file).join(' '), 'what broke, never its guard').not.toMatch(/Beside|guarded/)
  await context.close()
})

test('Ask Slatebox that breaks says so beside the slate, and Try again brings it back', async ({ browser }) => {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const { context, page } = await openSlate(browser, { width, height })
    const panel = page.locator('aside[aria-label="Ask Slatebox"]').first()
    if (!await panel.isVisible()) await page.getByRole('button', { name: /Ask Slatebox/ }).first().click()
    await expect(panel).toBeVisible({ timeout: 30000 })
    await crash(page, 'aside[aria-label="Ask Slatebox"]')
    const stopped = page.locator('[data-ask-stopped]')
    await expect(stopped.getByRole('alert')).toHaveText('Ask Slatebox stopped working. Your slate is still open.')
    expect(await page.evaluate(() => Boolean(window.slate?.v2?.canvas))).toBe(true)
    await shot(page, `ask-stopped-${width}`)
    await stopped.getByRole('button', { name: 'Try again' }).click()
    await expect(stopped).toHaveCount(0)
    await expect(panel).toBeVisible({ timeout: 30000 })
    await context.close()
  }
})

for (const [width, height] of [[1440, 900], [390, 844]]) {
  for (const mode of ['light', 'dark']) {
    test(`the page itself breaks: a card with Reload, and the note added just before is kept (${width}, ${mode})`, async ({ browser }) => {
      const { context, page, reports } = await openSlate(browser, { width, height, mode })
      const path = new URL(page.url()).pathname
      await addNote(page, 'just-before')
      await crash(page, '.sb-undo-redo', true)
      await expect(card(page)).toBeVisible()
      await expect(card(page)).toBeFocused()
      await expect(card(page)).toContainText('Slatebox saves a slate as you work. Check your last changes when it opens again.')
      const reload = card(page).getByRole('button', { name: 'Reload' })
      const [box, button] = [await card(page).boundingBox(), await reload.boundingBox()]
      expect(button.height).toBeGreaterThanOrEqual(44)
      // in the middle, and no wider than the screen
      expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThan(1)
      expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThan(1)
      expect(box.x).toBeGreaterThanOrEqual(16)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
      await shot(page, `page-stopped-${width}-${mode}`)
      await expect.poll(() => reports.length).toBe(1)
      const told = reportOf(reports[0])
      expect(Object.keys(told).sort()).toEqual(['build', 'error', 'file', 'how', 'route'])
      expect(told).toMatchObject({ how: 'page', error: 'React 299', route: '/canvas/:id' })
      expect(told.build).toMatch(/^\d+\.\d+\.\d+\+[0-9a-f]{8}$/)
      expect(told.file, 'the app\'s file').toMatch(/\.(jsx?|mjs)$/)
      expect(reports[0]).not.toContain('private words')
      expect(reports[0]).not.toContain(path.split('/').pop())
      await reload.click()
      await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
      await expect(card(page)).toHaveCount(0)
      expect(new URL(page.url()).pathname).toBe(path)
      await expect.poll(() => page.evaluate(() => Boolean(window.slate.v2.nodes.one('just-before'))), { timeout: 30000, message: 'the note added just before the crash' }).toBe(true)
      const kept = await page.evaluate((shareId) => window.Meteor.callAsync('slates.open', { shareId }).then((v) => (v?.slateBase?.nodes ?? []).some((n) => n.options?.id === 'just-before')), path.split('/').pop())
      expect(kept, 'on the server too').toBe(true)
      await context.close()
    })
  }
}

for (const mode of ['light', 'dark']) {
  test(`the boards row in the + menu breaks: its line can be read on the dark menu, and the shapes stay (${mode})`, async ({ browser }) => {
    const { context, page } = await openSlate(browser, { mode })
    await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
    await expect(page.locator('[data-boards-dock]')).toBeVisible({ timeout: 30000 })
    await crash(page, '[data-boards-dock]')
    const line = page.locator('.sb-add-dock [data-part-stopped]')
    await expect(line).toBeVisible()
    await expect(page.locator('.sb-undo-redo').first()).toBeVisible()
    const ratios = await line.evaluate((at) => {
      const light = (css) => { const [r, g, b] = css.match(/[\d.]+/g).map(Number).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
      let under = at
      while (/^(rgba\(.*, 0\)|transparent)$/.test(getComputedStyle(under).backgroundColor)) under = under.parentElement
      const back = light(getComputedStyle(under).backgroundColor)
      return [at, at.querySelector('button')].map((one) => { const ink = light(getComputedStyle(one).color); return (Math.max(ink, back) + 0.05) / (Math.min(ink, back) + 0.05) })
    })
    for (const ratio of ratios) expect(ratio).toBeGreaterThan(4.5)
    await shot(page, `boards-row-stopped-${mode}`)
    await context.close()
  })
}

for (const [width, height, mode] of [[1440, 900, 'light'], [390, 844, 'dark']]) {
  test(`Export pressed with the connection gone: a line says so, the slate stays, and Try again opens it (${width}, ${mode})`, async ({ browser }) => {
    const { context, page, reports } = await openSlate(browser, { width, height, mode })
    let refused = 0
    // what is asked for from here on does not come; the slate's own socket stays, so the report can be read
    await page.route(/dynamic-import/, (route) => { refused += 1; return route.abort('internetdisconnected') })
    await page.getByRole('button', { name: 'Slate settings and actions' }).first().click()
    await page.getByText('Export', { exact: true }).first().click()
    const line = page.locator('[data-part-stopped]')
    await expect(line).toHaveText(/^Export did not load\. Check your connection, then try again\./, { timeout: 60000 })
    expect(refused).toBeGreaterThan(0)
    await expect(card(page)).toHaveCount(0)
    expect(await page.evaluate(() => Boolean(window.slate?.v2?.canvas))).toBe(true)
    const box = await line.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(16)
    expect(box.x + box.width).toBeLessThanOrEqual(width - 16)
    await shot(page, `export-not-loaded-${width}`)
    await expect.poll(() => reports.length).toBe(1)
    expect(reportOf(reports[0])).toMatchObject({ how: 'part', error: 'Unreached' })
    await page.unroute(/dynamic-import/)
    await line.getByRole('button', { name: 'Try again' }).click()
    await expect(line).toHaveCount(0, { timeout: 30000 })
    await expect(page.getByRole('dialog').first()).toBeVisible({ timeout: 30000 })
    await context.close()
  })
}

test('nothing is sent with Do Not Track on; the card comes all the same', async ({ browser }) => {
  const { context, page, reports } = await openSlate(browser, { dnt: true })
  await crash(page, '.sb-undo-redo', true)
  await expect(card(page)).toBeVisible()
  await page.waitForTimeout(3000)
  expect(reports).toEqual([])
  await context.close()
})

test('the app\'s script does not come: the page says so', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  await page.route(/meteor_js_resource=true/, (route) => route.abort())
  await page.goto(`${ORIGIN}/canvas/abc123`)
  await expect(page.getByRole('alertdialog', { name: 'Slatebox did not finish loading' })).toBeVisible()
  await context.close()
})

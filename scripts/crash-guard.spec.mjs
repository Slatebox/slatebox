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
//   - the app's script does not come: the card, never the splash for good;
//   - three parts at once with the cookie notice up: one line at a time; Listen to a call while it listens; two people on one
//     slate (SLATEBOX_RELAY=1, with the relay beside the app); a slow phone never sees the card; the keyboard alone.
//
//   SLATEBOX_ORIGIN=http://127.0.0.1:4310 npx playwright test -c scripts/playwright.config.mjs crash-guard.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps a picture of each card.
import { randomUUID } from 'node:crypto'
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

async function openSlate(browser, { width = 1440, height = 900, mode, dnt = false, account = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, ...(width < 600 && { hasTouch: true, isMobile: true }) })
  await context.addInitScript(([chosen, asks]) => {
    if (chosen) localStorage.setItem('mui-mode', chosen)
    if (asks) Object.defineProperty(navigator, 'doNotTrack', { get: () => '1' })
  }, [mode, dnt])
  const page = await context.newPage()
  const reports = []
  page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => { if (/connection\.report/.test(String(payload)) && /broke/.test(String(payload))) reports.push(String(payload)) }))
  if (account) {
    await page.goto(`${ORIGIN}/login?probe=1`)
    await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
    await page.evaluate(([email, password]) => new Promise((ok, no) => {
      window.Accounts.createUser({ email, password, profile: { firstName: 'Crash', lastName: 'Guard' } }, (error) => (error ? no(error) : ok()))
    }), [`crash-guard-${randomUUID()}@qa.slatebox.invalid`, randomUUID()])
    await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  }
  await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
  await page.waitForURL(/\/canvas\//, { timeout: 60000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas) && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  return { context, page, reports }
}
const addNote = (page, id) => page.evaluate((nid) => { window.slate.v2.addNode({ id: nid, text: 'A note', x: 220, y: 220, width: 160, height: 90 }) }, id)
const noteCount = (page) => page.evaluate(() => window.slate.v2.nodes.allNodes.length)
const boxOf = async (at) => (await at.count() && await at.first().isVisible() ? at.first().boundingBox() : null)
const overlap = (a, b) => Boolean(a && b && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height)
const CONTROLS = ['[data-cookie-notice]', 'header', '.sb-undo-redo', '[aria-label="Zoom in"]', '[aria-label="Zoom out"]', '[aria-label="Fit to screen"]', '.sb-add-dock .MuiSpeedDial-fab', 'aside[aria-label="Ask Slatebox"] textarea']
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

for (const [width, height] of [[1440, 900], [390, 844], [360, 740]]) {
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
    // nothing over it is see-through once the menu stands
    await expect.poll(() => line.evaluate((at) => { let all = 1; for (let up = at; up; up = up.parentElement) all *= Number(getComputedStyle(up).opacity); return all }), { timeout: 5000 }).toBe(1)
    await shot(page, `boards-row-stopped-${mode}`)
    await context.close()
  })
}

// (Export's window opens, and the line stands in it. A guest is asked to save their work first: it is the account form that does
// not come, so that is what the line names, over the slate)
for (const [width, height, mode, account] of [[1440, 900, 'light', true], [390, 844, 'dark', true], [390, 844, 'light', false], [360, 740, 'light', true], [360, 740, 'dark', false]]) {
  test(`Export pressed with the connection gone: a line says so, the slate stays, and Try again opens it (${width}, ${mode}, ${account ? 'an account' : 'a guest'})`, async ({ browser }) => {
    const { context, page, reports } = await openSlate(browser, { width, height, mode, account })
    let refused = 0
    // (what tells us of it comes after the page; without it the report would go a minute later)
    await page.waitForFunction(() => Boolean(window.sbPage.send), null, { timeout: 30000 })
    // what is asked for from here on does not come; the slate's own socket stays, so the report can be read
    await page.route(/dynamic-import/, (route) => { refused += 1; return route.abort('internetdisconnected') })
    await page.getByRole('button', { name: 'Slate settings and actions' }).first().click()
    await page.getByRole('menuitem', { name: 'Import and export' }).click()
    await page.getByText('Export', { exact: true }).first().click()
    const line = page.locator('[data-part-stopped]')
    await expect(line).toHaveText(account ? /^Export did not load\. Check your connection, then try again\./ : /^The account form did not load\. Check your connection, then try again\./, { timeout: 60000 })
    expect(refused).toBeGreaterThan(0)
    await expect(card(page)).toHaveCount(0)
    expect(await page.evaluate(() => Boolean(window.slate?.v2?.canvas))).toBe(true)
    const box = await line.boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(16)
    expect(box.x + box.width).toBeLessThanOrEqual(width - 16)
    const inWindow = page.getByRole('dialog').locator('[data-part-stopped]')
    await expect(inWindow).toHaveCount(account ? 1 : 0)
    // the longest line there is, on as many rows as it takes: over no control
    if (!account) for (const under of CONTROLS) expect(overlap(box, await boxOf(page.locator(under))), `over ${under}`).toBe(false)
    await shot(page, `export-not-loaded-${width}-${account ? 'account' : 'guest'}`)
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

test('the app\'s script is lost once: the page asks for it again and opens, with nothing said', async ({ browser }) => {
  // (no copy of it kept by the page's worker)
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })
  const page = await context.newPage()
  let asked = 0
  await page.route(/meteor_js_resource=true/, (route) => { asked += 1; return asked === 1 ? route.abort() : route.continue() })
  await page.goto(`${ORIGIN}/login`)
  await expect(page.locator('#sb-auth')).toHaveCount(0, { timeout: 60000 })
  await expect(page.locator('#email')).toBeVisible()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  expect(asked).toBe(2)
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

// ---- more than one at a time, a call, two people, a slow phone, the keyboard (review of 2026-12-21) ----

for (const [width, height] of [[1440, 900], [390, 844], [360, 740]]) {
  test(`three parts break at once with the cookie notice up: one line at a time, over nothing (${width})`, async ({ browser }) => {
    const { context, page } = await openSlate(browser, { width, height })
    const cookie = page.locator('[data-cookie-notice]')
    await expect(cookie).toBeVisible()
    const parts = ['.sb-undo-redo', 'button[aria-label="Slate settings and actions"]', '.sb-add-dock .MuiSpeedDial-fab, .sb-add-bar button']
    const here = []
    for (const part of parts) if (await page.locator(part).count()) here.push(part)
    expect(here.length, 'parts to break').toBeGreaterThan(1)
    for (const part of here) await crash(page, part)
    const line = page.locator('[data-part-stopped]')
    // whichever of the two is up, the other waits its turn
    await page.waitForTimeout(1000)
    expect((await line.count()) + (await cookie.isVisible() ? 1 : 0), 'one thing at the foot of the screen').toBe(1)
    await shot(page, `three-stopped-with-cookies-${width}`)
    if (await cookie.isVisible()) await cookie.getByRole('button').first().click()
    const said = []
    for (let left = here.length; left; left -= 1) {
      await expect(line).toHaveCount(1)
      said.push(await line.innerText())
      const at = await line.boundingBox()
      expect(at.x).toBeGreaterThanOrEqual(16)
      expect(at.x + at.width).toBeLessThanOrEqual(width - 16)
      for (const under of CONTROLS) expect(overlap(at, await boxOf(page.locator(under))), `over ${under}`).toBe(false)
      if (left === here.length) await shot(page, `three-stopped-${width}`)
      await line.getByRole('button', { name: 'Try again' }).click()
    }
    expect(new Set(said).size, said.join(' | ')).toBe(here.length)
    await expect(line).toHaveCount(0)
    for (const part of here) await expect(page.locator(part).first()).toBeAttached()
    await expect(card(page)).toHaveCount(0)
    await context.close()
  })
}

test('Listen to a call breaks while it listens: it says that listening stopped, with Listen again and Close', async ({ browser }) => {
  const { context, page } = await openSlate(browser)
  // The call's own state, found by its shape (a call needs a microphone and a provider): 'live' is set, or the part breaks.
  const listen = (how) => page.evaluate((what) => {
    const root = document.getElementById('react-target')
    const all = [root[Object.keys(root).find((key) => key.startsWith('__reactContainer$'))].stateNode.current]
    while (all.length) {
      const one = all.pop()
      if (one.sibling) all.push(one.sibling)
      if (one.child) all.push(one.child)
      if (typeof one.type !== 'function') continue
      for (let hook = one.memoizedState; hook; hook = hook.next) {
        const state = hook.memoizedState
        if (!state || typeof state !== 'object' || !('phase' in state && 'optoutPath' in state) || !hook.queue?.dispatch) continue
        if (what === 'live') { hook.queue.dispatch({ ...state, phase: 'live', listen: 'listening', startedAt: Date.now() - 65000 }); return true }
        const broken = () => { throw new Error('private words from the call') }
        one.type = broken
        if (one.alternate) one.alternate.type = broken
        hook.queue.dispatch({ ...state })
        return true
      }
    }
    return false
  }, how)
  const bar = page.getByRole('region', { name: 'Slatebox agent listening' })
  await expect.poll(() => listen('live'), { timeout: 30000, message: 'Listen to a call is on the slate' }).toBe(true)
  await expect(bar).toBeVisible()
  await shot(page, 'listening-before')
  await listen('break')
  const stopped = page.locator('[data-live-stopped="listening"]')
  await expect(stopped).toContainText('Listening stopped, because something in Slatebox broke. Nothing more from the call reaches this slate.')
  await expect(stopped).toHaveAttribute('role', 'alert')
  await shot(page, 'listening-stopped')
  await stopped.getByRole('button', { name: 'Listen again' }).click()
  await expect(stopped).toHaveCount(0)
  // it is there again, not listening; and a second time, Close puts the line away
  await expect.poll(() => listen('live'), { timeout: 30000 }).toBe(true)
  await expect(bar).toBeVisible()
  await listen('break')
  await stopped.getByRole('button', { name: 'Close' }).click()
  await expect(stopped).toHaveCount(0)
  expect(await page.evaluate(() => Boolean(window.slate?.v2?.canvas))).toBe(true)
  await expect(card(page)).toHaveCount(0)
  await context.close()
})

// Needs the relay beside the app (settings.public.wsUrl and slateboxAPI): SLATEBOX_RELAY=1 says that it is there.
test('two people on one slate: a part breaks for one, both go on, and Undo works', async ({ browser }) => {
  test.skip(!process.env.SLATEBOX_RELAY, 'no relay beside this app')
  const { context, page: owner } = await openSlate(browser)
  await addNote(owner, 'first')
  const shareId = new URL(owner.url()).pathname.split('/').pop()
  await expect.poll(() => owner.evaluate((id) => window.Meteor.callAsync('slates.open', { shareId: id }).then((v) => v?.slateBase?.nodes?.length ?? 0).catch(() => 0), shareId), { timeout: 30000 }).toBeGreaterThan(0)
  const accessKey = await owner.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'unlisted', permission: 'EDIT' }).then((v) => v.accessKey))
  const other = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const visitor = await other.newPage()
  await visitor.goto(`${ORIGIN}/canvas/${accessKey}`)
  await visitor.waitForFunction(() => Boolean(window.slate?.v2?.nodes.one('first')), null, { timeout: 90000 })
  const join = visitor.getByRole('button', { name: 'Join to edit' })
  if (await join.count()) await join.first().click()
  await expect.poll(() => visitor.evaluate(() => window.slate.v2.collab?.getRole?.()), { timeout: 30000 }).toBe('write')
  const has = (page, id) => page.evaluate((nid) => Boolean(window.slate.v2.nodes.one(nid)), id)
  const quickNote = async (page) => {
    const ids = () => page.evaluate(() => window.slate.v2.nodes.allNodes.map((n) => n.options?.id ?? n.id))
    const before = await ids()
    await page.locator('.sb-add-dock .MuiSpeedDial-fab').click()
    await page.locator('[aria-label="stickyNote"],[title="stickyNote"]').first().click()
    await expect.poll(async () => (await ids()).length).toBeGreaterThan(before.length)
    return (await ids()).find((id) => !before.includes(id))
  }
  await visitor.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await owner.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})

  await crash(visitor, '.sb-undo-redo')
  const line = visitor.locator('[data-part-stopped]')
  await expect(line).toContainText('Undo and Redo stopped working.')
  await expect(owner.locator('[data-part-stopped]'), 'nothing happened to the owner').toHaveCount(0)
  const theirs = await quickNote(visitor)
  await expect.poll(() => has(owner, theirs), { timeout: 15000, message: 'the visitor\'s note, on the owner\'s screen' }).toBe(true)
  const mine = await quickNote(owner)
  await expect.poll(() => has(visitor, mine), { timeout: 15000, message: 'the owner\'s note, on the visitor\'s screen' }).toBe(true)
  await shot(visitor, 'two-people-visitor')
  await shot(owner, 'two-people-owner')

  await line.getByRole('button', { name: 'Try again' }).click()
  const undo = visitor.locator('.sb-undo-redo').getByRole('button', { name: /undo/i }).first()
  await expect(undo).toBeEnabled()
  await undo.click()
  await expect.poll(() => has(visitor, theirs), { timeout: 15000, message: 'Undo takes the visitor\'s own note back' }).toBe(false)
  await expect.poll(() => has(owner, theirs), { timeout: 15000, message: 'on the owner\'s screen too' }).toBe(false)
  expect(await has(owner, mine), 'and leaves the owner\'s').toBe(true)
  await other.close()
  await context.close()
})

test('a slow phone: the slate opens, and the card is never shown on the way', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })
  await context.addInitScript(() => {
    window.sawStopped = false
    new MutationObserver(() => { if (document.getElementById('sb-stopped') || document.querySelector('[data-part-stopped]')) window.sawStopped = true }).observe(document, { childList: true, subtree: true })
  })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  // Lighthouse's slow phone: 1.6 Mbps, 150 ms, a processor four times slower
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 750e3 / 8 })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const from = Date.now()
  await page.goto(`${ORIGIN}/new?empty=1&probe=1`, { timeout: 120000 })
  await page.waitForURL(/\/canvas\//, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 120000 })
  console.log(`slow phone: the slate was there after ${Date.now() - from} ms`)
  await page.waitForTimeout(5000)
  expect(await page.evaluate(() => window.sawStopped)).toBe(false)
  await context.close()
})

test('with the keyboard alone: a line\'s Try again and Close, and the card\'s Reload', async ({ browser }) => {
  const { context, page } = await openSlate(browser)
  await page.locator('[data-cookie-notice] button').first().click()
  const line = page.locator('[data-part-stopped]')
  const tabTo = async (button) => {
    for (let i = 0; i < 80; i += 1) {
      if (await button.evaluate((at) => at === document.activeElement)) return i
      await page.keyboard.press('Tab')
    }
    throw new Error('80 presses of Tab did not reach it')
  }
  await crash(page, '.sb-undo-redo')
  await tabTo(line.getByRole('button', { name: 'Try again' }))
  await shot(page, 'keyboard-line')
  await page.keyboard.press('Enter')
  await expect(line).toHaveCount(0)
  await crash(page, '.sb-undo-redo')
  await tabTo(line.getByRole('button', { name: 'Close' }))
  await page.keyboard.press('Enter')
  await expect(line).toHaveCount(0)

  await crash(page, 'button[aria-label="Slate settings and actions"]', true)
  await expect(card(page)).toBeFocused()
  await page.keyboard.press('Tab')
  const reload = card(page).getByRole('button', { name: 'Reload' })
  await expect(reload).toBeFocused()
  await shot(page, 'keyboard-card')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await expect(card(page)).toHaveCount(0)
  await context.close()
})

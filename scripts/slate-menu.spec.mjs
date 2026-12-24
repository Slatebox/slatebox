// The slate menu in the running app (imports/ui/common/slateMenu.mjs, HeaderSubmenu.jsx): the short first level and its
// submenus by mouse, keyboard and touch, and the tools for a group with two people. Alone, Vote and timer, Private ideas and
// Present to everyone here are off and say why; someone comes and they turn on, also with the menu open; they leave while a
// round runs and the round can still be ended. Who sees which line, person by person: slate-menu.test.mjs.
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs slate-menu.spec.mjs
// Needs the app's own relay (settings.public.wsUrl). SLATEBOX_SHOTS names a folder for screenshots.
import { randomBytes } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const shot = async (page, name) => { if (SHOTS) { await page.waitForTimeout(350); await page.screenshot({ path: `${SHOTS}/${name}.png` }) } }
const window_ = (width, height, more = {}) => ({ viewport: { width, height }, ...more })
const touch = (width, height) => window_(width, height, { screen: { width, height }, hasTouch: true, isMobile: true })
const ALONE = 'Needs someone else on this slate. Share it first.'
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas) && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 1500 }).catch(() => {})
  await page.waitForFunction(() => { const live = window.slate.v2.collab; return live?.isCollabConnected?.() && live.synced !== false }, null, { timeout: 30000 })
}
/** Someone with an account and a board of their own (a retro), open. */
async function owner(browser, size, { room = true } = {}) {
  const context = await browser.newContext(size)
  if (!room) await context.routeWebSocket((url) => url.port !== new URL(ORIGIN).port, (socket) => socket.close())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))),
    { email: `menu-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Mina', lastName: 'Owner' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const { shareId } = await call(page, 'library.fork', { itemId: 'builtin-retro' })
  const open = async (id = shareId) => { await page.goto(`${ORIGIN}/canvas/${id}?probe=1`); if (room) await ready(page); else await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 }) }
  await open()
  return { context, page, shareId, errors, open }
}
/** A second person, by the slate's edit link (the slate becomes unlisted). */
async function joins(browser, one, size = window_(1280, 800)) {
  const slateId = await one.page.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await call(one.page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
  const context = await browser.newContext(size)
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/canvas/${accessKey}?probe=1`)
  await ready(page)
  return { context, page }
}
const cog = (page) => page.getByRole('button', { name: 'Slate settings and actions', exact: true }).first()
const title = (page) => page.getByRole('button', { name: /, slate menu$/ })
const menu = (page) => page.getByRole('menu', { name: 'Slate', exact: true })
const sub = (page, name) => page.getByRole('menu', { name, exact: true })
// (a line that is on reads its small print after its name; one that is off reads its reason as its description)
const HINTED = new Set(['Vote and timer', 'Private ideas', 'Mark as reviewed', 'Import a diagram', 'Mermaid', 'Linear cards', 'Present to everyone here', 'Present on this screen'])
const line = (page, name) => page.getByRole('menuitem', { name: HINTED.has(name) ? new RegExp(`^${name}`) : name, exact: true })
const lines = (list) => list.getByRole('menuitem').evaluateAll((all) => all.map((one) => one.querySelector('.MuiListItemText-primary').textContent))
const smallPrint = (list) => list.locator('.MuiListItemText-secondary')
const FIRST = ['Rename', 'Slate style', 'Slate settings', 'Run a session', 'Versions and sign-off', 'Import and export', 'Connect', 'Make a copy or course', 'Delete slate…']
// (below 1000 the header has no room for the credit of a library copy, which this board is: it stands in the menu)
const CREDIT = 'Retro by Slatebox, from the library'
const FIRST_NARROW = [...FIRST.slice(0, 3), CREDIT, ...FIRST.slice(3)]
const GROUPS = { 'Run a session': ['Vote and timer', 'Private ideas'], 'Versions and sign-off': ['Versions', 'Mark as reviewed'], 'Import and export': ['Export', 'Import a diagram', 'Mermaid', 'Embed'],
  Connect: ['Connect your agent (MCP)', 'Linear cards'], 'Make a copy or course': ['Make a copy', 'Make a course from this slate'] }
async function isOff(at, why) {
  await expect(at).toHaveAttribute('aria-disabled', 'true')
  await expect(at).toHaveAccessibleDescription(why)
}
const isOn = (at) => expect(at).not.toHaveAttribute('aria-disabled', 'true')
/** All of it is on the screen, and nothing lies on its middle. */
async function inSight(page, at) {
  const box = await at.boundingBox()
  const { width, height } = page.viewportSize()
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(width)
  expect(box.y + box.height).toBeLessThanOrEqual(height)
  expect(await at.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) })).toBe(true)
  return box
}
const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2]
/** A press where it stands: Playwright's own click may first scroll the page behind the header, which a person's never does.
 *  Nothing may lie on it: a menu that closes covers the page until it has faded, 2 s at most. */
async function pressAt(page, at) {
  await expect.poll(() => at.evaluate((el) => { const b = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) }), { timeout: 2000 }).toBe(true)
  await page.mouse.click(...middle(await at.boundingBox()))
}

for (const [width, height] of [[1440, 900], [1024, 768]]) {
  test(`by mouse at ${width}: nine lines, submenus on hover and on press, alone, then with someone, then alone with a round running`, async ({ browser }) => {
    const one = await owner(browser, window_(width, height))
    const { page } = one
    await cog(page).click()
    await expect(line(page, 'Connect')).toBeVisible({ timeout: 15000 })
    expect(await lines(menu(page))).toEqual(FIRST)
    await expect(smallPrint(menu(page))).toHaveCount(0)
    await inSight(page, menu(page))
    await shot(page, `${width}-1-menu`)

    // every submenu, on hover; its parent says so, and another line closes it
    for (const [name, inside] of Object.entries(GROUPS)) {
      const parent = line(page, name)
      await expect(parent).toHaveAttribute('aria-haspopup', 'menu')
      await expect(parent).toHaveAttribute('aria-expanded', 'false')
      await parent.hover()
      await expect(sub(page, name)).toBeVisible()
      await expect(parent).toHaveAttribute('aria-expanded', 'true')
      expect(await lines(sub(page, name))).toEqual(inside)
      const [panel, first] = [await inSight(page, sub(page, name)), await menu(page).boundingBox()]
      expect(Math.abs(panel.x - (first.x + first.width)), 'beside the menu').toBeLessThan(12)
      await expect(page.getByRole('menu')).toHaveCount(2)
      await shot(page, `${width}-2-${name.toLowerCase().replaceAll(' ', '-')}`)
    }
    await line(page, 'Rename').hover()
    await expect(page.getByRole('menu')).toHaveCount(1)

    // the way from a line to its submenu may cross other lines
    await line(page, 'Import and export').hover()
    await expect(sub(page, 'Import and export')).toBeVisible()
    const from = middle(await line(page, 'Import and export').boundingBox())
    const to = middle(await line(page, 'Embed').boundingBox())
    await page.mouse.move(...from)
    for (let i = 1; i <= 12; i += 1) { await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12); await page.waitForTimeout(45) }
    await expect(sub(page, 'Import and export')).toBeVisible()
    await page.waitForTimeout(500)
    await expect(sub(page, 'Import and export')).toBeVisible()
    // leaving it closes it, and the menu stays
    await page.mouse.move(width - 60, height - 60, { steps: 4 })
    await expect(page.getByRole('menu')).toHaveCount(1)

    // alone: off, with the reason; a press does nothing
    await line(page, 'Run a session').click()
    for (const name of GROUPS['Run a session']) await isOff(line(page, name), ALONE)
    await line(page, 'Private ideas').hover()
    await expect(page.getByRole('tooltip')).toHaveText(ALONE)
    await inSight(page, sub(page, 'Run a session'))
    await shot(page, `${width}-3-alone`)
    await line(page, 'Private ideas').click({ force: true }) // (Playwright would wait for a line that is off to turn on)
    await page.waitForTimeout(400)
    await expect(sub(page, 'Run a session')).toBeVisible()
    await expect(page.locator('[data-ideas-setup-panel]')).toHaveCount(0)

    // someone comes: on by itself, with the menu open
    const other = await joins(browser, one)
    await expect(page.getByRole('button', { name: /^People on this slate: you and 1 other$/, includeHidden: true })).toHaveCount(1, { timeout: 30000 })
    for (const name of GROUPS['Run a session']) await isOn(line(page, name))
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await shot(page, `${width}-4-someone-came`)
    await line(page, 'Private ideas').click()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('[data-ideas-setup-panel]')).toBeVisible()
    await pressAt(page, page.locator('[data-ideas-start]'))
    await expect(page.locator('[data-ideas-turnout]')).toBeVisible({ timeout: 15000 })
    await expect(other.page.locator('[data-ideas-bar]')).toBeVisible({ timeout: 15000 })

    // Present, with someone here
    await page.getByRole('button', { name: 'Presentation options' }).click()
    await isOn(line(page, 'Present to everyone here'))
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)

    // they leave: the round is still in reach, and can be ended; what does not run waits again
    await other.context.close()
    await expect(page.getByRole('button', { name: /^People on this slate/ })).toHaveCount(0, { timeout: 60000 })
    await cog(page).click()
    await line(page, 'Run a session').click()
    await isOn(line(page, 'Private ideas'))
    await isOff(line(page, 'Vote and timer'), ALONE)
    await shot(page, `${width}-5-left-with-a-round`)
    await line(page, 'Private ideas').click()
    await expect(page.locator('[data-ideas-setup-panel]')).toBeVisible()
    await pressAt(page, page.locator('[data-ideas-setup-close]'))
    await pressAt(page, page.locator('[data-ideas-clear]'))
    await pressAt(page, page.locator('[data-ideas-confirm="clear"]').getByRole('button', { name: 'Clear round' }))
    await expect(page.locator('[data-ideas-bar]')).toHaveCount(0, { timeout: 15000 })
    await cog(page).click()
    await line(page, 'Run a session').click()
    for (const name of GROUPS['Run a session']) await isOff(line(page, name), ALONE)
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')

    // Present to everyone here waits too; how people come does not
    await page.getByRole('button', { name: 'Presentation options' }).click()
    const everyone = line(page, 'Present to everyone here')
    await isOff(everyone, ALONE)
    await everyone.hover()
    await expect(page.getByRole('tooltip')).toHaveText(ALONE)
    await inSight(page, page.getByRole('tooltip'))
    await isOn(line(page, 'Present on this screen'))
    await shot(page, `${width}-6-present-alone`)
    expect(one.errors).toEqual([])
    await one.context.close()
  })
}

test('by keyboard: Right goes in, Left and Escape come back, letters find a line, an off line says why, and the focus ends on the name', async ({ browser }) => {
  const one = await owner(browser, window_(1440, 900))
  const { page } = one
  const key = (...keys) => keys.reduce((before, k) => before.then(() => page.keyboard.press(k)), Promise.resolve())
  await title(page).focus()
  await key('Enter')
  await expect(line(page, 'Rename')).toBeFocused({ timeout: 15000 })
  await key('ArrowDown', 'ArrowDown', 'ArrowDown')
  await expect(line(page, 'Run a session')).toBeFocused()
  await key('ArrowRight')
  // the first line, off as it is, has the focus and shows its reason
  await expect(line(page, 'Vote and timer')).toBeFocused()
  await expect(page.getByRole('tooltip')).toHaveText(ALONE)
  // beside the menu, also when the keys were quicker than the menu's opening
  await expect.poll(async () => { const [panel, first] = [await sub(page, 'Run a session').boundingBox(), await menu(page).boundingBox()]; return Math.abs(panel.x - (first.x + first.width)) }).toBeLessThan(12)
  // and the reason stands beside its line, not where the line was while the menu grew
  await expect.poll(async () => { const [tip, off] = [await page.getByRole('tooltip').boundingBox(), await line(page, 'Vote and timer').boundingBox()]; return Math.abs(middle(tip)[1] - middle(off)[1]) }).toBeLessThan(8)
  await shot(page, 'keyboard-off-line')
  await key('Enter')
  await expect(line(page, 'Vote and timer')).toBeFocused()
  await expect(page.locator('[data-vote-setup-panel]')).toHaveCount(0)
  await key('ArrowDown')
  await expect(line(page, 'Private ideas')).toBeFocused()
  await key('ArrowDown')
  await expect(line(page, 'Vote and timer')).toBeFocused()
  await key('ArrowLeft')
  await expect(line(page, 'Run a session')).toBeFocused()
  await expect(page.getByRole('menu')).toHaveCount(1)
  // letters, on both levels
  await page.keyboard.type('imp')
  await expect(line(page, 'Import and export')).toBeFocused()
  await key('Enter')
  await expect(line(page, 'Export')).toBeFocused()
  await key('m')
  await expect(line(page, 'Mermaid')).toBeFocused()
  await key('End')
  await expect(line(page, 'Embed')).toBeFocused()
  await key('Home')
  await expect(line(page, 'Export')).toBeFocused()
  await key('Escape')
  await expect(line(page, 'Import and export')).toBeFocused()
  await expect(line(page, 'Import and export')).toHaveAttribute('aria-expanded', 'false')
  await key('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(title(page)).toBeFocused()
  // Tab closes all of it from inside a submenu
  await key('Enter')
  await expect(line(page, 'Rename')).toBeFocused()
  await key('End', 'ArrowUp', 'ArrowRight')
  await expect(page.getByRole('menuitem', { name: /^Make a copy/ }).last()).toBeFocused()
  await key('Tab')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(title(page)).toBeFocused()
  // a line of a submenu opens its window, and closing that comes back to the name
  await key('Enter')
  await expect(line(page, 'Rename')).toBeFocused()
  // (letters within half a second of each other are one word, also across a quick close and open: a person's pause)
  await page.waitForTimeout(600)
  await key('i')
  await expect(line(page, 'Import and export')).toBeFocused()
  await key('ArrowRight', 'ArrowDown', 'ArrowDown', 'Enter')
  const mermaid = page.getByRole('dialog').filter({ hasText: 'Mermaid' })
  await expect(mermaid).toBeVisible({ timeout: 15000 })
  await expect(page.getByRole('menu')).toHaveCount(0)
  await key('Escape')
  await expect(mermaid).toHaveCount(0)
  await expect(title(page)).toBeFocused()
  // Rename still takes the keyboard once the menu is gone
  await key('Enter')
  await expect(line(page, 'Rename')).toBeFocused()
  await key('Enter')
  await expect(page.getByRole('textbox', { name: 'Slate name' })).toBeFocused()
  await key('Escape')

  // the focus stays on a line that turns on under it
  await title(page).focus()
  await key('Enter')
  await expect(line(page, 'Rename')).toBeFocused()
  await key('r', 'ArrowRight')
  await expect(line(page, 'Vote and timer')).toBeFocused()
  await key('ArrowDown')
  await isOff(line(page, 'Private ideas'), ALONE)
  await expect(line(page, 'Private ideas')).toBeFocused()
  const other = await joins(browser, one)
  await isOn(line(page, 'Private ideas'))
  await expect(line(page, 'Private ideas')).toBeFocused()
  // and the others leaving does not take it away while the menu is open
  await other.context.close()
  await expect(page.getByRole('button', { name: /^People on this slate/, includeHidden: true })).toHaveCount(0, { timeout: 60000 })
  await isOn(line(page, 'Private ideas'))
  await key('Enter')
  await expect(page.locator('[data-ideas-setup-panel]')).toBeVisible()
  expect(one.errors).toEqual([])
  await one.context.close()
})

test('a short window at 1000: the submenu moves up and stays on the screen', async ({ browser }) => {
  const one = await owner(browser, window_(1000, 460))
  const { page } = one
  await cog(page).click()
  for (const name of ['Import and export', 'Make a copy or course']) {
    await line(page, name).scrollIntoViewIfNeeded()
    await line(page, name).click()
    await inSight(page, sub(page, name))
    await shot(page, `1000-short-${name.toLowerCase().replaceAll(' ', '-')}`)
  }
  await one.context.close()
})

test('a slate whose live connection is not there: nobody knows who is here, so nothing is locked', async ({ browser }) => {
  const one = await owner(browser, window_(1440, 900), { room: false })
  const { page } = one
  expect(await page.evaluate(() => Boolean(window.slate.v2.collab?.isCollabConnected?.()))).toBe(false)
  await cog(page).click()
  await line(page, 'Run a session').click()
  for (const name of GROUPS['Run a session']) await isOn(line(page, name))
  await one.context.close()
})

test('the people of the slate before are not taken for people here', async ({ browser }) => {
  const one = await owner(browser, window_(1440, 900))
  const { page } = one
  const { shareId } = await call(page, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Next one' })
  const other = await joins(browser, one)
  await expect(page.getByRole('button', { name: /^People on this slate: you and 1 other$/ })).toBeVisible({ timeout: 30000 })
  // to the other slate in the same page, as a link in the app does it
  await page.evaluate((id) => { window.__samePage = true; window.history.pushState({}, '', `/canvas/${id}`); window.dispatchEvent(new PopStateEvent('popstate', { state: {} })) }, shareId)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.some((n) => n.options?.text === 'One'), null, { timeout: 60000 })
  await ready(page)
  expect(await page.evaluate(() => window.__samePage)).toBe(true)
  await expect(page.getByRole('button', { name: /^People on this slate/ })).toHaveCount(0)
  await cog(page).click()
  await line(page, 'Run a session').click()
  await isOff(line(page, 'Vote and timer'), ALONE)
  await other.context.close()
  await one.context.close()
})

test('a slate\'s link: the owner\'s Private chip opens Share at its copy step; anyone else has Copy link, once', async ({ browser }) => {
  const one = await owner(browser, window_(1440, 900))
  await expect(one.page.getByRole('button', { name: 'Copy link', exact: true })).toHaveCount(0)
  await one.page.getByRole('button', { name: /^Private\. Change who can see this slate$/ }).click()
  await expect(one.page.locator('[data-share-copy-edit]')).toBeVisible({ timeout: 15000 })
  await shot(one.page, '1440-7-private-chip')
  await one.page.getByRole('button', { name: 'Done' }).click()
  const wide = await joins(browser, one)
  await expect(wide.page.getByRole('button', { name: 'Copy link', exact: true })).toBeVisible({ timeout: 15000 })
  await cog(wide.page).click()
  await expect(menu(wide.page)).toBeVisible()
  await expect(line(wide.page, 'Copy link')).toHaveCount(0)
  await shot(wide.page, '1280-visitor')
  await wide.context.close()
  const phone = await joins(browser, one, touch(390, 844))
  await cog(phone.page).tap()
  await expect(line(phone.page, 'Copy link')).toBeVisible()
  await shot(phone.page, '390-visitor')
  await phone.context.close()
  await one.context.close()
})

// Why the menu has no line for 3D: its switch is on the screen wherever the menu is. Needs the app with SLATEBOX_3D=1.
for (const [who, size, press] of [['1440', window_(1440, 900), 'click'], ['a window of 1000', window_(1000, 700), 'click'], ['a window of 390', window_(390, 844), 'click'], ['a phone', touch(390, 844), 'tap'], ['a phone on its side', touch(844, 390), 'tap']]) {
  test(`3D on ${who}: the switch is on the screen, and no line of the menu stands for it`, async ({ browser }) => {
    const one = await owner(browser, size)
    const { page } = one
    test.skip(!await page.evaluate(() => window.Meteor.settings.public.solids?.on), 'this app runs with 3D off')
    const here = async (name) => {
      const to3d = page.locator('[data-solid-switch]').getByRole('button', { name: '3D', exact: true })
      await expect(to3d).toBeVisible({ timeout: 30000 })
      await inSight(page, to3d)
      await cog(page)[press]()
      await expect(line(page, 'Connect your agent (MCP)').or(line(page, 'Connect'))).toBeVisible({ timeout: 15000 })
      const first = await lines(menu(page))
      expect(first.filter((each) => /3D/.test(each))).toEqual([])
      expect(first.filter((each) => each !== CREDIT).length).toBeLessThanOrEqual(9)
      await page.keyboard.press('Escape')
      await expect(page.getByRole('menu')).toHaveCount(0)
      await shot(page, `3d-${who.replaceAll(' ', '-')}-${name}`)
    }
    await here('edit')
    if (press === 'tap') {
      await page.locator('[data-phone-mode="edit"]').tap()
      await expect(page.locator('[data-phone-mode="view"]')).toBeVisible()
      await here('view')
    }
    expect(one.errors).toEqual([])
    await one.context.close()
  })
}

// Below 1000 the menu is a sheet, and a submenu takes its lines' place. A window of 390 (a mouse), a tablet, and a phone.
for (const [who, size, press] of [['a window of 390', window_(390, 844), 'click'], ['a tablet', touch(820, 1180), 'tap']]) {
  test(`the sheet on ${who}: in, back, and the reason as small print; it turns on when someone comes`, async ({ browser }) => {
    const one = await owner(browser, size)
    const { page } = one
    const at = who.replaceAll(' ', '-')
    await cog(page)[press]()
    await expect(line(page, 'Connect')).toBeVisible({ timeout: 15000 })
    expect(await lines(menu(page))).toEqual(FIRST_NARROW)
    await expect(smallPrint(menu(page))).toHaveCount(0)
    await shot(page, `${at}-1-sheet`)
    await line(page, 'Run a session')[press]()
    await expect(page.getByRole('menu')).toHaveCount(1)
    expect(await lines(sub(page, 'Run a session'))).toEqual(['Run a session', 'Vote and timer', 'Private ideas'])
    const back = page.getByRole('menuitem', { name: 'Run a session, back to the slate menu' })
    for (const each of await sub(page, 'Run a session').getByRole('menuitem').all()) expect((await each.boundingBox()).height).toBeGreaterThanOrEqual(48)
    await expect(smallPrint(sub(page, 'Run a session'))).toHaveText([ALONE, ALONE])
    for (const name of GROUPS['Run a session']) await isOff(line(page, name), ALONE)
    await shot(page, `${at}-2-alone`)
    await line(page, 'Private ideas')[press]({ force: true })
    await expect(sub(page, 'Run a session')).toBeVisible()
    await back[press]()
    expect(await lines(menu(page))).toEqual(FIRST_NARROW)
    await expect(line(page, 'Run a session')).toBeFocused()
    await line(page, 'Run a session')[press]()
    const other = await joins(browser, one)
    await isOn(line(page, 'Private ideas'))
    await expect(smallPrint(sub(page, 'Run a session'))).toHaveText(['Dot vote with a shared timer', 'Everyone adds ideas unseen, then you reveal them'])
    await shot(page, `${at}-3-someone-came`)
    await line(page, 'Private ideas')[press]()
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(page.locator('[data-ideas-setup-panel]')).toBeVisible()
    await other.context.close()
    expect(one.errors).toEqual([])
    await one.context.close()
  })
}

test('a tablet on its side: the submenu beside the menu by a tap, the reason as small print', async ({ browser }) => {
  const one = await owner(browser, touch(1180, 820))
  const { page } = one
  await cog(page).tap()
  await line(page, 'Run a session').tap()
  await expect(page.getByRole('menu')).toHaveCount(2)
  await expect(smallPrint(sub(page, 'Run a session'))).toHaveText([ALONE, ALONE])
  await inSight(page, sub(page, 'Run a session'))
  await shot(page, '1180-tablet')
  await line(page, 'Import and export').tap()
  expect(await lines(sub(page, 'Import and export'))).toEqual(GROUPS['Import and export'])
  await one.context.close()
})

test('a phone: the short sheet, no session tools, "More tools" once at its foot, and Export two taps in', async ({ browser }) => {
  const one = await owner(browser, touch(390, 844))
  const { page } = one
  // the owner's own slate opens editing (phoneView.mjs)
  await expect(page.locator('[data-phone-mode="edit"]')).toBeVisible({ timeout: 30000 })
  await cog(page).tap()
  await expect(line(page, 'Rename')).toBeVisible({ timeout: 15000 })
  expect(await lines(menu(page))).toEqual(['Rename', 'Slate style', 'Slate settings', CREDIT, 'Versions and sign-off', 'Import and export', 'Connect your agent (MCP)', 'Make a copy or course', 'Delete slate…'])
  const foot = page.locator('[data-menu-footer]')
  await expect(foot).toHaveText('More tools on a larger screen.')
  await expect(foot).toBeVisible()
  for (const each of await menu(page).getByRole('menuitem').all()) expect((await each.boundingBox()).height).toBeGreaterThanOrEqual(48)
  await shot(page, 'phone-2-sheet')
  await line(page, 'Import and export').tap()
  expect(await lines(sub(page, 'Import and export'))).toEqual(['Import and export', 'Export', 'Mermaid'])
  await expect(foot).toBeHidden()
  await shot(page, 'phone-3-submenu')
  await line(page, 'Export').tap()
  await expect(page.getByRole('button', { name: 'Download PNG' })).toBeVisible({ timeout: 30000 })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Download PNG' })).toHaveCount(0)
  // Done: only what looks at the slate or copies it
  await page.locator('[data-phone-mode="edit"]').tap()
  await expect(page.locator('[data-phone-mode="view"]')).toBeVisible()
  await cog(page).tap()
  await expect(line(page, 'Mermaid')).toBeVisible({ timeout: 15000 })
  expect(await lines(menu(page))).toEqual([CREDIT, 'Versions', 'Mermaid', 'Connect your agent (MCP)', 'Make a copy or course'])
  await shot(page, 'phone-1-view')
  await one.context.close()
})

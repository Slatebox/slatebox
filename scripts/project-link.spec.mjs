// Someone who reaches a project only through its link (/p/<key>), in the running app: a guest and a signed-in person who is
// not a member, at 1440 and on a phone. Until 2026-12-22 no folder opened for either: the folder's address dropped the
// link's key (?p=), and the key alone gives them their role. Here they go into folders and out again (tree or the phone's
// folder panel, breadcrumbs, Back), sort, turn pages, reload, open a slate and come back; the address they copy
// opens the same folder for someone new; the key opens nothing in the owner's other project; and once the owner turns the
// link off, the next step is refused.
// The accounts and their projects are deleted when the pages close (spec-cleanup.mjs), so it is safe on staging:
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs project-link.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.PROJECT_LINK_SHOTS || ''
// a page holds 12
const SLATES = 14
const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const confirmed = (page, method, input) => page.evaluate(async ([m, i]) => {
  try { return await window.Meteor.callAsync(m, i) } catch (error) {
    if (error.error !== 'confirmation_required') throw error
    return window.Meteor.callAsync(m, { ...i, confirm: true })
  }
}, [method, input])

async function signUp(page, name) {
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(new Error(e.reason || e.message)) : resolve()))),
    { email: `link-${name}-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Link', lastName: name } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}
const desk = { viewport: { width: 1440, height: 900 } }
const phone = { viewport: { width: 390, height: 844 }, screen: { width: 390, height: 844 }, hasTouch: true }

let owner = null
let made = null
async function project(browser) {
  owner = await (await browser.newContext(desk)).newPage()
  await signUp(owner, 'owner')
  const drive = (await call(owner, 'projects.create', { name: 'Field school' })).projectId
  const labs = (await call(owner, 'projects.create', { name: 'Labs', parentId: drive })).projectId
  const week = (await call(owner, 'projects.create', { name: 'Week 1', parentId: labs })).projectId
  await call(owner, 'projects.create', { name: 'Readings', parentId: drive })
  const other = (await call(owner, 'projects.create', { name: 'Private plans' })).projectId
  const add = (name, projectId) => call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name, projectId })
  await add('Welcome', drive)
  await add('Osmosis', week)
  await add('Secret', other)
  for (let i = 1; i <= SLATES; i += 1) await add(`Lab ${String(i).padStart(2, '0')}`, labs)
  const key = (await confirmed(owner, 'projects.share', { projectId: drive, link: 'viewer' })).link.url.split('/p/')[1]
  made = { drive, labs, week, other, key }
}

const place = (page) => { const { pathname, search } = new URL(page.url()); return pathname + search }
const card = (page, name) => page.locator('[data-slate-card]').filter({ hasText: name })
const missing = (page) => page.getByRole('heading', { name: 'This project isn’t here', exact: true })
/** Presses a folder in the tree, opening the closed ones first when it is inside one. */
async function pressRow(tree, name) {
  await expect(tree.getByRole('tree')).toBeVisible()
  const closed = tree.locator('[role="treeitem"][aria-expanded="false"] button').first()
  while (!await tree.getByText(name, { exact: true }).count() && await closed.count()) await closed.click()
  await tree.getByText(name, { exact: true }).click()
}
const quiet = async (page) => { await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {}) }
async function goTo(page, wide, name) {
  if (wide) return pressRow(page.locator('[data-project-tree]'), name)
  await page.locator('[data-project-folder-button]').click()
  return pressRow(page.locator('[data-project-folder-panel]'), name)
}

for (const [size, wide] of [[desk, true], [phone, false]]) for (const who of ['a guest', 'a signed-in non-member']) {
  const width = size.viewport.width
  test(`${width}px, ${who}: the project's folders open by its link, and only while the link does`, async ({ browser }) => {
    await project(browser)
    const { drive, labs, week, other, key } = made
    const context = await browser.newContext(size)
    const page = await context.newPage()
    if (who !== 'a guest') await signUp(page, 'visitor')
    await page.goto(`${ORIGIN}/p/${key}`)
    await expect(card(page, 'Welcome')).toBeVisible({ timeout: 60000 })
    await quiet(page)
    expect(place(page)).toBe(`/projects/${drive}?p=${key}`)

    await goTo(page, wide, 'Labs')
    await page.waitForTimeout(2000)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/labs-${width}-${who.replaceAll(' ', '-')}-${test.info().project.use.browserName || 'browser'}.png` })
    await expect(missing(page), 'the folder opens').toHaveCount(0)
    await expect(card(page, 'Lab').first()).toBeVisible()
    const inLabs = `/projects/${drive}/${labs}?p=${key}`
    expect(place(page)).toBe(inLabs)

    // sort by name, turn the page: the folder stays, and so does its address
    await page.locator('[role="combobox"]').filter({ hasText: 'Sort:' }).click()
    await page.getByRole('option', { name: 'Name', exact: true }).click()
    await expect(card(page, 'Lab').first()).toBeVisible()
    await page.getByRole('button', { name: 'Go to page 2' }).first().click()
    await expect(page.locator('[data-slate-card]')).toHaveCount(SLATES - 12)
    expect(place(page)).toBe(inLabs)
    await page.reload()
    await expect(card(page, 'Lab').first()).toBeVisible({ timeout: 60000 })
    expect(place(page)).toBe(inLabs)

    // a slate from the folder, and Back
    await card(page, 'Lab').first().getByText(/^Lab \d\d$/).click()
    await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 60000 })
    expect(place(page)).toMatch(new RegExp(`^/canvas/[^?]+\\?p=${key}$`))
    await page.goBack()
    await expect(card(page, 'Lab').first()).toBeVisible({ timeout: 60000 })
    expect(place(page)).toBe(inLabs)

    // a folder in the folder; up again by the breadcrumb (on a phone, the panel); Back
    await goTo(page, wide, 'Week 1')
    await expect(card(page, 'Osmosis')).toBeVisible()
    expect(place(page)).toBe(`/projects/${drive}/${week}?p=${key}`)
    if (wide) await page.locator(`[data-crumb="${drive}"]`).click()
    else await goTo(page, wide, 'Field school')
    await expect(card(page, 'Welcome')).toBeVisible()
    expect(place(page)).toBe(`/projects/${drive}?p=${key}`)
    await page.goBack()
    await expect(card(page, 'Osmosis')).toBeVisible()

    // the address copied from the folder, opened by someone new: a guest there, on the same folder
    const fresh = await (await browser.newContext(size)).newPage()
    await fresh.goto(ORIGIN + inLabs)
    await expect(card(fresh, 'Lab').first()).toBeVisible({ timeout: 60000 })
    expect(place(fresh)).toBe(inLabs)

    // a slate's address copied while there: a guest there too, on the same slate
    await card(fresh, 'Lab').first().getByText(/^Lab \d\d$/).click()
    await fresh.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 60000 })
    const inSlate = place(fresh)
    const newer = await (await browser.newContext(size)).newPage()
    await newer.goto(ORIGIN + inSlate)
    await newer.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 60000 })
    expect(await newer.evaluate(() => window.Meteor.user()?.isAnonymous)).toBe(true)
    expect(place(newer)).toBe(inSlate)

    // the key gives nothing in the owner's other project, and nothing without it here
    const refused = (input) => page.evaluate((i) => window.Meteor.callAsync('projects.get', i).then(() => 'opened', (e) => e.error), input)
    expect(await refused({ projectId: other, linkKey: key })).toBe('not_found')
    expect(await refused({ projectId: labs })).toBe('not_found')
    expect((await call(page, 'projects.get', { projectId: labs, linkKey: key })).role).toBe('viewer')

    // the owner turns the link off: the next step, and an address kept from before, are refused
    await confirmed(owner, 'projects.share', { projectId: drive, link: 'none' })
    await fresh.goto(ORIGIN + inLabs)
    await expect(missing(fresh)).toBeVisible({ timeout: 60000 })
    await expect(card(fresh, 'Lab')).toHaveCount(0)
    await expect(missing(page), 'the open page too').toBeVisible({ timeout: 30000 })
  })
}

// The guest a slate's own address makes for someone with no account (/canvas/<slate>?p=<key>), by a server slow to make one:
// the slate opens for viewing after 3 seconds at most, and what the link lets them do arrives with the guest, on the page as
// it is. One that never answers leaves them viewing.
/** Holds back the page's asking for a guest. release() lets it through. */
async function holdGuest(page) {
  const waiting = []
  let held = true
  let at = null
  await page.routeWebSocket(/websocket/, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      if (held && /createAnonymous|createGuestFromLink/.test(String(message))) { at ??= Date.now(); waiting.push(() => server.send(message)) }
      else server.send(message)
    })
    server.onMessage((message) => socket.send(message))
  })
  return { asked: () => waiting.length, since: () => Date.now() - at, release: () => { held = false; for (const send of waiting.splice(0)) send() } }
}
const drawn = (page) => page.waitForFunction(() => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= 2 && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 60000 })
const mayEdit = (page) => page.evaluate(() => !window.slate.v2.isReadOnly())

for (const answers of [true, false]) {
  test(`a slate by a project's edit link, and a server that ${answers ? 'is late to make' : 'never makes'} the guest`, async ({ browser }) => {
    owner = await (await browser.newContext(desk)).newPage()
    await signUp(owner, 'owner')
    const { projectId } = await call(owner, 'projects.create', { name: 'Field school' })
    const { shareId } = await call(owner, 'slates.importMermaid', { mermaid: 'flowchart LR\n  a[One] --> b[Two]', name: 'Plan', projectId })
    const key = (await confirmed(owner, 'projects.share', { projectId, link: 'editor' })).link.url.split('/p/')[1]
    const page = await (await browser.newContext(desk)).newPage()
    const errors = []
    page.on('pageerror', (error) => errors.push(error.message))
    const guest = await holdGuest(page)
    await page.goto(`${ORIGIN}/canvas/${shareId}?p=${key}`)
    await expect.poll(guest.asked, { timeout: 60000 }).toBeGreaterThan(0)
    await drawn(page)
    const waited = guest.since()
    console.log(`drawn ${waited} ms after the guest was asked for`)
    expect(waited).toBeGreaterThan(2500)
    expect(waited).toBeLessThan(9000)
    await quiet(page)
    expect([await mayEdit(page), await page.evaluate(() => window.Meteor.userId())]).toEqual([false, null])
    const picked = await page.evaluate(() => {
      window.sameLoad = true
      const [node] = window.slate.v2.nodes.allNodes
      window.slate.v2.selectNodes([node])
      return window.slate.v2.getSelectedNodes().map((one) => one.options.id)
    })
    expect(picked).toHaveLength(1)
    // where the picked note is on the screen, and how tall the canvas is: it grows when the cookie notice has gone, so what
    // is compared is taken once both have been the same for a while
    const place = () => page.evaluate((id) => {
      const { node } = window.slate.v2.nodes.one(id).svgGroup
      const { x, y, width } = node.querySelector('path, rect').getBoundingClientRect()
      return [x, y, width, node.ownerSVGElement.getBoundingClientRect().height].map(Math.round).join(' ')
    }, picked[0])
    await expect(page.locator('[data-cookie-notice]')).toHaveCount(0)
    let before = ''
    let same = 0
    await expect.poll(async () => { const now = await place(); same = now === before ? same + 1 : 0; before = now; return same }, { intervals: [400], timeout: 20000 }).toBeGreaterThan(3)
    // viewing, as the link lets anyone: nothing says it is not theirs to open
    const refused = page.getByText('not shared with you', { exact: false })
    await expect(refused).toHaveCount(0)
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/late-guest-before.png` })
    if (answers) {
      guest.release()
      await expect.poll(() => mayEdit(page), { timeout: 20000 }).toBe(true)
      expect(await page.evaluate(() => [window.sameLoad, window.Meteor.user()?.isAnonymous])).toEqual([true, true])
      expect(await page.evaluate(() => window.slate.v2.getSelectedNodes().map((one) => one.options.id))).toEqual(picked)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/late-guest-after.png` })
      await page.waitForTimeout(1500)
      expect(await place()).toBe(before)
      await expect(refused).toHaveCount(0)
      // and it is a real right: the owner gets what they write, live and saved
      await owner.goto(`${ORIGIN}/canvas/${shareId}`)
      await drawn(owner)
      await page.evaluate(() => { window.slate.v2.addNode({ id: 'late', text: 'By a late guest', x: 160, y: 420, width: 220, height: 80 }) })
      await expect.poll(() => owner.evaluate(() => Boolean(window.slate.v2.nodes.allNodes.some((node) => node.options.id === 'late'))), { timeout: 15000 }).toBe(true)
      await expect.poll(async () => (await call(owner, 'slates.open', { shareId })).slateBase.nodes.some((node) => String(node.options.text).includes('By a late guest')), { timeout: 30000 }).toBe(true)
    } else {
      // past every limit of the wait for a guest (start-wait.mjs)
      await page.waitForTimeout(45000)
      expect(await page.evaluate(() => [window.sameLoad, window.Meteor.userId()])).toEqual([true, null])
      expect(await mayEdit(page)).toBe(false)
      await expect(refused).toHaveCount(0)
      expect(new URL(page.url()).pathname).toBe(`/canvas/${shareId}`)
      expect(await page.evaluate(() => window.slate.v2.nodes.allNodes.length)).toBeGreaterThanOrEqual(2)
    }
    expect(errors).toEqual([])
    await page.context().close()
    await owner.context().close()
  })
}

// Every folder reachable while dragging (owner, 2026-11-30: "there is a 'move slates here' button that
// seems like it should go away if we have drag and drop? but also drag and drop in some views won't work
// because some slates won't be droppable because they're too far down the page"). In a real browser at
// a laptop's 1280x720, a throwaway account with a project of 40 slates on one page:
//   - no "Move slates here" on the page; a slate's menu still has Move to folder… (the keyboard way);
//   - scrolled to the bottom, the breadcrumbs and the folder tree are still in view (pinned);
//   - grid: the last slate, dragged onto the tree, rests 600 ms on a closed folder, which opens, and
//     drops into the folder inside it, with the drop highlight on while it is over it;
//   - grid: the last slate, dragged to the top edge of the list, scrolls the page up by itself until a
//     folder tile at the top shows, and drops on it;
//   - list: the last row drops on a crumb.
// The account and its project are deleted when the page closes (spec-cleanup.mjs), so it is safe on staging:
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs project-drag-reach.spec.mjs
import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({
  viewport: { width: 1280, height: 720 },
  ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }),
})
test.setTimeout(300000)

const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const box = async (locator) => locator.boundingBox()
const inFolder = async (page, projectId) => (await call(page, 'projects.slates', { projectId, nested: false, limit: 100 })).slates.map((s) => s.shareId)

async function setUp(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 60000 })
  const email = `drag-${randomBytes(6).toString('hex')}@probe.invalid`
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(e) : resolve()))),
    { email, password: randomBytes(18).toString('hex'), profile: { firstName: 'Drag', lastName: 'Reach' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  const driveId = (await call(page, 'projects.create', { name: 'Drag reach' })).projectId
  const ids = { driveId }
  for (const name of ['Archive', 'Design', 'Inbox']) ids[name] = (await call(page, 'projects.create', { name, parentId: driveId })).projectId
  ids.Later = (await call(page, 'projects.create', { name: 'Later', parentId: ids.Inbox })).projectId
  ids.Notes = (await call(page, 'projects.create', { name: 'Notes', parentId: ids.Inbox })).projectId
  for (let i = 1; i <= 40; i += 1) {
    await call(page, 'slates.importMermaid', { mermaid: `flowchart LR\n  a[Step ${i}] --> b[Next]`, name: `Slate ${String(i).padStart(2, '0')}`, projectId: driveId })
  }
  await page.goto(`${ORIGIN}/projects/${driveId}`)
  await page.waitForSelector('[data-project-tree]', { timeout: 30000 })
  await page.waitForSelector('[data-slate-card]', { timeout: 30000 })
  // all 40 on one page
  await page.locator('#rpp-select').click()
  await page.getByRole('option', { name: '50', exact: true }).click()
  await expect(page.locator('[data-slate-card]')).toHaveCount(40, { timeout: 30000 })
  return ids
}

/** Press on the element and move a little, so the browser starts a drag. */
async function pickUp(page, locator) {
  await locator.scrollIntoViewIfNeeded()
  const b = await box(locator)
  const x = b.x + b.width / 2
  const y = b.y + Math.min(40, b.height / 2)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 8, y - 8, { steps: 4 })
  return { x: x + 8, y: y - 8 }
}

test('no Move slates here; pinned crumbs and tree; the last slate reaches folders at the top in grid and list', async ({ page }) => {
  const ids = await setUp(page)
  const column = page.locator('[data-slates-scroll]')
  const crumbs = page.locator('[data-project-crumbs]')
  const tree = page.locator('[data-project-tree]')

  // 1. the button is gone; Move to… stays on a slate
  await expect(page.getByRole('button', { name: 'Move slates here' })).toHaveCount(0)
  await expect(page.getByText('Move slates here')).toHaveCount(0)
  await page.locator('[data-slate-card]').first().getByRole('button', { name: /^Options for / }).click()
  await expect(page.getByRole('menuitem', { name: 'Move to folder…' })).toBeVisible()
  await page.keyboard.press('Escape')

  // 2. pinned: at the bottom of 40 slates, the crumbs sit at the column's top and the tree is where it was
  const treeTop = (await box(tree)).y
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const columnBox = await box(column)
  const crumbsBox = await box(crumbs)
  expect(Math.abs(crumbsBox.y - columnBox.y)).toBeLessThan(2)
  expect(Math.abs((await box(tree)).y - treeTop)).toBeLessThan(2)
  await expect(page.locator(`[data-tree-folder="${ids.Inbox}"]`)).toBeInViewport()
  await page.screenshot({ path: test.info().outputPath('1-bottom-pinned.png') })

  // 3. grid: the last slate onto the tree; resting on the closed Inbox opens it; drop into Later
  const cards = page.locator('[data-slate-card]')
  const last = cards.last()
  const lastId = await last.getAttribute('data-slate-card')
  await expect(last).toHaveAttribute('draggable', 'true')
  await pickUp(page, last)
  const inbox = page.locator(`[data-tree-folder="${ids.Inbox}"]`)
  await expect(page.locator(`[data-tree-folder="${ids.Later}"]`)).toHaveCount(0)
  const ib = await box(inbox)
  await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 6 })
  await expect(inbox).toHaveAttribute('data-drop-ok', 'true')
  await page.screenshot({ path: test.info().outputPath('2-hover-highlight.png') })
  // hold still about 600 ms (small moves keep the browser's drag events coming, as a resting pointer does)
  for (let i = 0; i < 8; i += 1) { await page.waitForTimeout(100); await page.mouse.move(ib.x + ib.width / 2 + (i % 2), ib.y + ib.height / 2) }
  const later = page.locator(`[data-tree-folder="${ids.Later}"]`)
  await expect(later).toBeVisible()
  await expect(inbox).toHaveAttribute('aria-expanded', 'true')
  const lb = await box(later)
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2, { steps: 6 })
  await expect(later).toHaveAttribute('data-drop-ok', 'true')
  await page.mouse.up()
  await expect(page.locator('[data-project-notice]')).toContainText('Moved', { timeout: 15000 })
  await expect.poll(async () => (await inFolder(page, ids.Later)).includes(lastId), { timeout: 15000 }).toBe(true)
  await page.screenshot({ path: test.info().outputPath('3-dropped-in-later.png') })

  // 4. grid: the (new) last slate to the top edge; the page scrolls by itself until the Design tile shows; drop on it
  await expect(cards).toHaveCount(39, { timeout: 15000 })
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const next = cards.last()
  const nextId = await next.getAttribute('data-slate-card')
  const tile = page.locator(`[data-folder-tile="${ids.Design}"]`)
  await expect(tile).not.toBeInViewport()
  const start = await pickUp(page, next)
  const top = (await box(crumbs)).y + (await box(crumbs)).height + 6
  await page.mouse.move(start.x, top, { steps: 10 })
  const before = await column.evaluate((el) => el.scrollTop)
  for (let i = 0; i < 60 && !(await tile.isVisible() && (await box(tile)).y > top); i += 1) {
    await page.waitForTimeout(100)
    await page.mouse.move(start.x + (i % 2), top)
  }
  const after = await column.evaluate((el) => el.scrollTop)
  expect(after).toBeLessThan(before - 300)
  const tb = await box(tile)
  await page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 })
  await expect(tile).toHaveAttribute('data-drop-ok', 'true')
  await page.screenshot({ path: test.info().outputPath('4-autoscrolled-to-tile.png') })
  await page.mouse.up()
  await expect.poll(async () => (await inFolder(page, ids.Design)).includes(nextId), { timeout: 15000 }).toBe(true)

  // 5. list: the last row onto the Archive tree row, from the bottom of the list
  await page.locator('[data-project-view="list"]').click()
  await page.waitForSelector('[data-slate-row]')
  await expect(page.locator('[data-slate-row]')).toHaveCount(38, { timeout: 15000 })
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const row = page.locator('[data-slate-row]').last()
  const rowId = await row.getAttribute('data-slate-row')
  await pickUp(page, row)
  const archive = page.locator(`[data-tree-folder="${ids.Archive}"]`)
  const ab = await box(archive)
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2, { steps: 8 })
  await expect(archive).toHaveAttribute('data-drop-ok', 'true')
  await page.mouse.up()
  await expect.poll(async () => (await inFolder(page, ids.Archive)).includes(rowId), { timeout: 15000 }).toBe(true)
  await page.screenshot({ path: test.info().outputPath('5-list-dropped.png') })

  // clean up the project (the account goes with spec-cleanup)
  await call(page, 'projects.delete', { projectId: ids.driveId }).catch(() => null)
})

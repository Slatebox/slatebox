// Every folder reachable while dragging, and plain where to drop (owner, 2026-11-30: "there is a 'move
// slates here' button that seems like it should go away if we have drag and drop? but also drag and drop
// in some views won't work because some slates won't be droppable because they're too far down the page";
// "no where do i know that i can drag and drop these until i start, and once i start i don't know where
// to drop it?"). In a real browser at a laptop's 1280x720, a throwaway account with a project of 40 slates:
//   - no "Move slates here", no folder tiles beside the tree (New folder is in its header), one toolbar row;
//   - before dragging: the hint, a grab cursor and a handle on a card, Move to folder… that says you can drag;
//   - scrolled to the bottom, the breadcrumbs and the folder tree are still in view (pinned);
//   - while dragging: the Move to… strip, every tree row that takes it outlined, the slate's own folder
//     dimmed, the start said to screen readers; resting 600 ms on a closed folder opens it;
//   - after the drop: "Moved “X” to Later." with Undo, which puts it back; the hint is gone, for good;
//   - the last slate drops on the strip; held at the top edge, the page scrolls up by itself;
//   - list: the last row drops on a tree row.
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
  await page.mouse.move(x + 16, y - 16, { steps: 4 })
  return { x: x + 16, y: y - 16 }
}

test('drag and drop is plain before and during a drag, and the last of 40 slates reaches every folder', async ({ page }) => {
  const ids = await setUp(page)
  const column = page.locator('[data-slates-scroll]')
  const crumbs = page.locator('[data-project-crumbs]')
  const tree = page.locator('[data-project-tree]')
  const strip = page.locator('[data-drop-strip]')
  const live = page.locator('[data-project-live]')

  // 1. the page: no Move slates here, no tiles beside the tree, New folder in the tree, one toolbar row
  await expect(page.getByText('Move slates here')).toHaveCount(0)
  await expect(page.locator('[data-folder-tile]')).toHaveCount(0)
  await expect(tree.locator('[data-tree-new-folder]')).toHaveCount(1)
  expect((await box(page.locator('[data-project-toolbar]'))).height).toBeLessThan(60)

  // 2. before dragging: the hint, a grab cursor and a handle, and Move to folder… says you can drag
  await expect(page.locator('[data-drag-hint]')).toHaveText(/Drag slates onto a folder to move them/)
  const first = page.locator('[data-slate-card]').first()
  await first.hover()
  expect(await first.evaluate((el) => getComputedStyle(el).cursor)).toBe('grab')
  await expect.poll(() => first.locator('[data-drag-handle]').evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.5)
  await page.screenshot({ path: test.info().outputPath('1-before-drag-hint.png') })
  await first.getByRole('button', { name: /^Options for / }).click()
  await expect(page.getByRole('menuitem', { name: /Move to folder…/ })).toContainText('or drag it onto a folder')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)

  // 3. pinned: at the bottom of 40 slates, the crumbs sit at the column's top and the tree is where it was
  const treeTop = (await box(tree)).y
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  expect(Math.abs((await box(crumbs)).y - (await box(column)).y)).toBeLessThan(2)
  expect(Math.abs((await box(tree)).y - treeTop)).toBeLessThan(2)

  // 4. during a drag of the last slate: the strip, lit rows, the own folder dimmed, the start said aloud;
  //    resting on the closed Inbox opens it; drop into Later; the toast names it; Undo puts it back
  const cards = page.locator('[data-slate-card]')
  const last = cards.last()
  const lastId = await last.getAttribute('data-slate-card')
  const lastName = await last.locator('button[title]').first().getAttribute('title')
  await pickUp(page, last)
  await expect(strip).toBeVisible()
  await expect(strip.locator(`[data-strip-target="${ids.driveId}"]`)).toContainText('Project root')
  await expect(page.locator(`[data-tree-folder="${ids.Inbox}"]`)).toHaveAttribute('data-drop-armed', 'ok')
  await expect(page.locator(`[data-tree-folder="${ids.driveId}"]`)).toHaveAttribute('data-drop-armed', 'no')
  await expect(live).toContainText(`Dragging “${lastName}”`)
  await page.screenshot({ path: test.info().outputPath('2-during-drag-targets.png') })
  const inbox = page.locator(`[data-tree-folder="${ids.Inbox}"]`)
  const ib = await box(inbox)
  await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2, { steps: 6 })
  await expect(inbox).toHaveAttribute('data-drop-ok', 'true')
  await expect(inbox.locator('[data-drop-here]')).toBeVisible()
  for (let i = 0; i < 8; i += 1) { await page.waitForTimeout(100); await page.mouse.move(ib.x + ib.width / 2 + (i % 2), ib.y + ib.height / 2) }
  const later = page.locator(`[data-tree-folder="${ids.Later}"]`)
  await expect(later).toBeVisible()
  await expect(inbox).toHaveAttribute('aria-expanded', 'true')
  const lb = await box(later)
  await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2, { steps: 6 })
  await expect(later).toHaveAttribute('data-drop-ok', 'true')
  await page.mouse.up()
  const notice = page.locator('[data-project-notice]')
  await expect(notice).toContainText(`Moved “${lastName}” to Later.`, { timeout: 15000 })
  await expect.poll(async () => (await inFolder(page, ids.Later)).includes(lastId), { timeout: 15000 }).toBe(true)
  await expect(strip).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('3-dropped-toast.png') })
  await notice.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await inFolder(page, ids.Later)).includes(lastId), { timeout: 15000 }).toBe(false)
  await expect(page.locator('[data-drag-hint]')).toHaveCount(0)
  expect(await page.evaluate(() => window.Meteor.user()?.profile?.projectsDragLearned)).toBe(true)

  // 5. from the bottom of the list onto the strip (Design), then held at the top edge the page scrolls up
  await expect(cards).toHaveCount(40, { timeout: 15000 })
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const next = cards.last()
  const nextId = await next.getAttribute('data-slate-card')
  await pickUp(page, next)
  const design = strip.locator(`[data-strip-target="${ids.Design}"]`)
  await expect(design).toBeInViewport()
  const db = await box(design)
  await page.mouse.move(db.x + db.width / 2, db.y + db.height / 2, { steps: 8 })
  await expect(design).toHaveAttribute('data-drop-ok', 'true')
  await page.mouse.up()
  await expect.poll(async () => (await inFolder(page, ids.Design)).includes(nextId), { timeout: 15000 }).toBe(true)

  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const before = await column.evaluate((el) => el.scrollTop)
  const start = await pickUp(page, cards.last())
  await expect(strip).toBeVisible()
  const edge = await page.evaluate(() => Math.max(...[...document.querySelectorAll('[data-project-pinned], [data-drop-strip]')].map((e) => e.getBoundingClientRect().bottom)))
  for (let i = 0; i < 20; i += 1) { await page.mouse.move(start.x + (i % 2), edge + 8); await page.waitForTimeout(100) }
  expect(await column.evaluate((el) => el.scrollTop)).toBeLessThan(before - 200)
  await page.keyboard.press('Escape')
  await page.mouse.up()

  // 6. list: the last row onto the Archive tree row, from the bottom of the list
  await page.locator('[data-project-view="list"]').click()
  await page.waitForSelector('[data-slate-row]')
  await column.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await page.waitForTimeout(400)
  const row = page.locator('[data-slate-row]').last()
  const rowId = await row.getAttribute('data-slate-row')
  expect(await row.evaluate((el) => getComputedStyle(el).cursor)).toBe('grab')
  await pickUp(page, row)
  const archive = page.locator(`[data-tree-folder="${ids.Archive}"]`)
  const ab = await box(archive)
  await page.mouse.move(ab.x + ab.width / 2, ab.y + ab.height / 2, { steps: 8 })
  await expect(archive).toHaveAttribute('data-drop-ok', 'true')
  await page.mouse.up()
  await expect.poll(async () => (await inFolder(page, ids.Archive)).includes(rowId), { timeout: 15000 }).toBe(true)

  await call(page, 'projects.delete', { projectId: ids.driveId }).catch(() => null)
})

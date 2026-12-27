// Every dialog that says a name says it as it was typed, as words: the slates to delete on My slates, a slate in the
// trash, Delete for good, a folder's delete, a step taken out of its course, a new email. A name made of markup reads
// as that markup, letter by letter, and no element is made from it. Long names wrap; a long list scrolls inside the
// dialog with its buttons in view, on a computer and on a phone, light and dark. The presenter's drawing and a note's
// link keep to the same rule: only drawing is put into the page, only a web address opens.
//
// Throwaway accounts, deleted when their page closes (spec-cleanup.mjs), so it is safe on staging:
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs plain-text-dialogs.spec.mjs
// SLATEBOX_SHOTS: a folder for a screenshot of each dialog.
import { expect, test } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.use({
  viewport: { width: 1280, height: 800 },
  ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }),
})
test.setTimeout(240000)

const id = (n = 10) => randomBytes(n).toString('hex')
// A name made of markup; were it read as markup, it would leave an element and set the page's marker.
const marked = (what) => `<img src="x-${what}" onerror="window.__marked='${what}'"> & <b>${what}</b> &amp; "plain"`
const LONG = `Roadmap-${'abcdefghij'.repeat(14)}`

const call = (page, method, input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, i), [method, input])
const shot = async (page, name) => {
  if (!process.env.SLATEBOX_SHOTS) return
  await page.waitForTimeout(400)
  await page.screenshot({ path: `${process.env.SLATEBOX_SHOTS}/${name}.png` })
}

async function member(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((resolve, reject) => window.Accounts.createUser(c, (e) => (e ? reject(e) : resolve()))),
    { email: `words-${id(6)}@probe.invalid`, password: id(18), profile: { firstName: 'Plain', lastName: 'Words' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}
const note = (options = {}) => ({
  options: { id: id(), text: 'Note', xPos: 5100, yPos: 5100, width: 160, height: 90, backgroundColor: '#ffeecc', foregroundColor: '#111111', vectorPath: 'roundedrectangle', fontSize: 16, fontFamily: 'Roboto', opacity: 1, ...options },
  relationships: { associations: [], parents: [], children: [] },
})
async function slate(page, name, nodes = [note()]) {
  const made = { id: id(), shareId: id(5) }
  await call(page, 'slates.update', { slate: { shareId: made.shareId, options: { id: made.id, name }, nodes } })
  return made
}

/** The open dialog: its name shown letter by letter, nothing made from it, everything inside the dialog. */
async function says(page, { title, text, name, strong = false }) {
  const dialog = page.getByRole('dialog').filter({ has: page.locator('[data-confirm-title]') })
  await expect(dialog).toBeVisible({ timeout: 30000 })
  if (title) await expect(dialog.locator('[data-confirm-title]')).toContainText(title)
  const message = dialog.locator('[data-confirm-message]')
  if (text) await expect(message).toContainText(text)
  if (name) await expect(message).toContainText(name)
  await expect(dialog.locator('img, b, script, iframe')).toHaveCount(0)
  if (!strong) await expect(message.locator('strong')).toHaveCount(0)
  expect(await page.evaluate(() => window.__marked ?? null)).toBeNull()
  const fits = await dialog.evaluate((el) => {
    const wide = [el, ...el.querySelectorAll('[data-confirm-title], .MuiDialogContent-root, [data-confirm-message], [data-confirm-names]')].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.className || n.tagName)
    const r = el.getBoundingClientRect()
    const buttons = [...el.querySelectorAll('.MuiDialogActions-root button')].map((b) => b.getBoundingClientRect())
    return { wide, inside: r.left >= 0 && r.right <= window.innerWidth && r.top >= 0 && r.bottom <= window.innerHeight, buttons: buttons.length > 0 && buttons.every((b) => b.bottom <= window.innerHeight && b.top >= r.top) }
  })
  expect(fits).toEqual({ wide: [], inside: true, buttons: true })
  return dialog
}

async function deleteSelected(page, count) {
  await page.goto(ORIGIN + '/')
  const boxes = page.locator('input[type=checkbox][aria-label^="Select"]')
  await expect.poll(() => boxes.count(), { timeout: 60000 }).toBeGreaterThanOrEqual(count)
  // by the keyboard: a box at the bottom may be under the cookie note
  for (let i = 0; i < count; i += 1) {
    await boxes.nth(i).focus()
    await page.keyboard.press('Space')
  }
  await page.getByRole('button', { name: /^Delete/ }).first().click()
}

test('My slates, the trash and Delete for good say a slate’s name as it was typed', async ({ page }) => {
  await member(page)
  const made = await slate(page, marked('mine'))
  await deleteSelected(page, 1)
  const ask = await says(page, { title: 'Delete 1 slate(s)?', text: 'These slates go to the trash. You can restore them there for 30 days.', name: marked('mine') })
  await expect(ask.locator('[data-confirm-names] li')).toHaveText([marked('mine')])
  await shot(page, 'delete-one')
  await ask.getByRole('button', { name: 'Yes', exact: true }).click()
  await expect(ask).toHaveCount(0)
  await expect.poll(() => call(page, 'trash.list', {}).then((list) => list.slates.length), { timeout: 30000 }).toBe(1)

  // its address, now that it is in the trash
  await page.goto(`${ORIGIN}/canvas/${made.shareId}`)
  const told = await says(page, { title: 'This slate is in the trash', text: 'was deleted. Restore it here to open it again.', name: marked('mine') })
  await shot(page, 'in-trash')
  await told.getByRole('button', { name: 'OK' }).click()
  await expect(told).toHaveCount(0)

  await page.locator('[data-trash-row]').getByRole('button', { name: /^Delete/ }).click()
  await says(page, { title: marked('mine'), text: 'This cannot be undone.' })
  await shot(page, 'delete-for-good')
})

for (const [size, viewport] of [['computer', { width: 1280, height: 800 }], ['phone', { width: 390, height: 844 }]]) {
  for (const colorScheme of ['light', 'dark']) {
    test(`long names wrap and many names scroll (${size}, ${colorScheme})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme })
      const page = await context.newPage()
      await member(page)
      await slate(page, LONG)
      await page.evaluate((mode) => localStorage.setItem('mui-mode', mode), colorScheme)
      for (let i = 1; i <= 8; i += 1) await slate(page, `${LONG} ${i}`)
      for (let i = 1; i <= 6; i += 1) await slate(page, `Plan ${i}`)
      await deleteSelected(page, 10)
      await page.setViewportSize(viewport)
      const dialog = await says(page, { title: 'Delete 10 slate(s)?', text: 'You can restore them there for 30 days.' })
      const names = dialog.locator('[data-confirm-names]')
      await expect(names.locator('li')).toHaveCount(10)
      expect(await names.evaluate((el) => el.scrollHeight > el.clientHeight + 20)).toBe(true)
      await shot(page, `many-${size}-${colorScheme}`)
      // the list scrolls by the keyboard too, to its last name
      await names.focus()
      await page.keyboard.press('End')
      await expect.poll(() => names.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2)).toBe(true)
      await expect(dialog.getByText('These slates go to the trash.')).toBeInViewport()
      await context.close()
    })
  }
}

test('a project’s folder and a course’s step are named as they were typed', async ({ page }) => {
  await member(page)
  const drive = (await call(page, 'projects.create', { name: 'Names' })).projectId
  const outer = (await call(page, 'projects.create', { name: '<u>Outer</u> & co', parentId: drive })).projectId
  const inner = (await call(page, 'projects.create', { name: 'Inner', parentId: outer })).projectId
  await call(page, 'slates.importMermaid', { mermaid: 'flowchart LR\n a --> b', name: 'Inside', projectId: inner })
  await page.goto(`${ORIGIN}/projects/${drive}/${inner}`)
  await page.getByRole('button', { name: 'This folder…' }).click({ timeout: 60000 })
  await page.getByRole('menuitem', { name: 'Delete folder' }).click()
  const folder = await says(page, { title: 'Delete this folder?', text: 'move to “<u>Outer</u> & co”. No slate is deleted.' })
  await expect(folder.locator('u')).toHaveCount(0)
  await shot(page, 'folder')
  await folder.getByRole('button', { name: 'No', exact: true }).click()

  // the server's own answer for a step of a course, given here (a course is not needed to read the dialog)
  await slate(page, marked('step'))
  await page.goto(ORIGIN + '/')
  // (the page is up before its code is)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.()), null, { timeout: 60000 })
  await page.evaluate((course) => {
    const real = window.Meteor.callAsync.bind(window.Meteor)
    window.Meteor.callAsync = (method, ...rest) => (method === 'projects.moveSlate' && !rest[0]?.removeCourseStep
      ? Promise.reject(Object.assign(new window.Meteor.Error('course_step', 'A step of a course.'), { details: { details: { course } } }))
      : real(method, ...rest))
  }, '<u>Course</u>')
  await page.getByRole('button', { name: `Options for ${marked('step')}` }).click({ timeout: 60000 })
  await page.getByRole('menuitem', { name: /Move to/ }).click()
  await page.locator('[data-move-target]').filter({ hasText: 'Names' }).first().click()
  const step = await says(page, { title: 'Take it out of the course?', text: 'is a step of the course “<u>Course</u>”. Moving it out of the project takes it out of the course too.', name: marked('step') })
  await expect(step.locator('u')).toHaveCount(0)
  await shot(page, 'course-step')
})

test('a new email is said as it was typed, in bold', async ({ page }) => {
  await member(page)
  await page.goto(ORIGIN + '/profile')
  const field = page.locator('#email')
  await field.fill('<u>new</u>@probe.invalid', { timeout: 60000 })
  await field.locator('xpath=ancestor::*[.//button][1]').getByRole('button').first().click()
  const dialog = await says(page, { title: 'Confirm Email Change', text: 'You are changing your email to <u>new</u>@probe.invalid. We send a link to it, and your current address stays in use until you open that link.', strong: true })
  await expect(dialog.locator('strong')).toHaveText('<u>new</u>@probe.invalid')
  await expect(dialog.locator('u')).toHaveCount(0)
  await shot(page, 'email')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
})

test('a presentation’s drawing is only drawing, and a note’s link opens only a web address', async ({ page }) => {
  // the published deck the server answers with, given here
  await page.addInitScript(() => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="400" height="300"><g data-node-id="a"><rect width="400" height="300" fill="#ffddee"/><text x="40" y="90">Drawn</text>'
      + '<image/href="x"/onerror="window.__marked=1"/><foreignObject><img src="x" onerror="window.__marked=2"></foreignObject></g></svg>'
    const view = { nodeIds: [], narrative: 'One', x: 0, y: 0, width: 400, height: 300, duration: 2000 }
    const timer = setInterval(() => {
      if (!window.Meteor?.callAsync) return
      clearInterval(timer)
      const real = window.Meteor.callAsync.bind(window.Meteor)
      window.Meteor.callAsync = (method, ...rest) => (method === 'presentations.forPlayer' && rest[0]?.slateShareId === 'drawn-here'
        ? Promise.resolve({ presentation: { _id: 'p', slateShareId: 'drawn-here', name: 'Drawn', isPublished: true, svg, background: '#fff', orientData: { width: 400, height: 300, left: 0, top: 0 }, viewpoints: [view] } })
        : real(method, ...rest))
    }, 1)
  })
  await page.goto(ORIGIN + '/present/drawn-here?probe=1')
  const stage = page.locator('.sb-presentation-camera')
  await expect(stage.locator('[data-node-id="a"] rect')).toHaveCount(1, { timeout: 60000 })
  await expect(stage.locator('text')).toHaveText('Drawn')
  await expect(stage.locator('img, foreignObject, [onerror]')).toHaveCount(0)
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => window.__marked ?? null)).toBeNull()
  await shot(page, 'presentation')

  await member(page)
  for (const [data, opens] of [["javascript:(opener||window).__marked='link'", false], ['data:text/html,words', false], [`${ORIGIN}/healthz`, true]]) {
    const made = await slate(page, 'Links', [note({ link: { show: true, type: 'url', data } })])
    await page.goto(`${ORIGIN}/canvas/${made.shareId}`)
    const badge = page.locator('.node-link-badge').first()
    await badge.waitFor({ timeout: 90000 })
    const popup = page.waitForEvent('popup', { timeout: opens ? 20000 : 3000 }).catch(() => null)
    await badge.dispatchEvent('click')
    const tab = await popup
    expect(Boolean(tab), data).toBe(opens)
    if (tab) expect(await tab.evaluate(() => window.opener)).toBeNull()
    await tab?.close()
    expect(await page.evaluate(() => window.__marked ?? null)).toBeNull()
  }
})

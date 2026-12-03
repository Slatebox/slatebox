// Owner report 2026-12-02 ("couple issues here with google drive - the messages on the left are
// obscuring? and google drive can't save my slate?"), proved against a deployed app after a TEST ship:
//
// 1. The bottom-left corner: Undo/Redo, who's here, the corner dock (CanvasCornerDock.jsx: Listen to
//    a call, its Action items, the guest save card, the recipes' chips), the Pen and an agent's
//    resting pointer, tag and step list never overlap, at 1280x720, 1440x900 and 1920x1080, with Ask
//    Slatebox closed and open. A disposable signed-in probe account (so Listen to a call shows where
//    Live is on), removed at the end ("cleanup:" line).
// 2. Saving the slate to Drive from Ask Slatebox: "@Google Drive save this slate to my drive" makes a
//    "Save to Google Drive" approval card (nothing saved before Approve); Approve saves it and the card
//    shows the drive.google.com link. Needs a person whose Google is connected and a slate with the
//    Google Drive agent on it, so it runs only with SLATEBOX_DRIVE_STATE (a Playwright storageState
//    file of that person's session, never committed) and SLATEBOX_DRIVE_SLATE (the slate's shareId);
//    skipped otherwise. It saves one PDF into that person's Drive "Slatebox" folder.
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com SLATEBOX_SHOTS=<dir> npx playwright test -c playwright.config.mjs drive-save-overlay.spec.mjs
// Marked as a probe (?probe=1); the user agent stays the browser's own. SLATEBOX_CHROMIUM names a
// Chromium executable (else the installed Chrome).
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const VIEWPORTS = [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]

test.use({ ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }) })
test.setTimeout(300000)

const panel = (page) => page.locator('aside[aria-label="Ask Slatebox"]')
const messageBox = (page) => panel(page).getByRole('combobox', { name: 'Message Slatebox' }).or(panel(page).getByRole('textbox', { name: 'Message Slatebox' })).first()
const call = (page, method, args) => page.evaluate(async ([m, a]) => {
  try { return await window.Meteor.callAsync(m, ...(a === undefined ? [] : [a])) } catch (e) { return { thrown: true, error: e.error, reason: e.reason || e.message } }
}, [method, args])

// Every visible box in the corner (and the Pen, and any agent pointer drawn), in viewport px.
function cornerBoxes(page) {
  return page.evaluate(() => {
    const out = []
    const add = (name, element) => {
      if (!element) return
      const r = element.getBoundingClientRect()
      const style = element instanceof HTMLElement ? getComputedStyle(element) : null
      if (r.width < 1 || r.height < 1 || style?.visibility === 'hidden' || style?.display === 'none') return
      out.push({ name, left: r.left, top: r.top, right: r.right, bottom: r.bottom })
    }
    add('undo', document.querySelector('.sb-undo-redo'))
    add('presence', document.querySelector('[data-corner-presence]'))
    add('pen', document.querySelector('.sb-ink'))
    // a huddle's row of call tiles, while one is on (the dock stacks above it)
    add('huddle', document.querySelector('section[aria-label="Huddle"][data-canvas-chrome]'))
    document.querySelectorAll('[data-corner-dock-item]').forEach((item, i) => add(`dock-item-${i}:${item.firstElementChild?.getAttribute('data-live') !== null ? 'live' : item.firstElementChild?.tagName}`, item.firstElementChild))
    document.querySelectorAll('[data-agent-presence] [data-agent-tag]').forEach((el, i) => add(`agent-tag-${i}`, el))
    document.querySelectorAll('[data-agent-presence] [data-agent-plan]').forEach((el, i) => add(`agent-steps-${i}`, el))
    const dock = document.querySelector('[data-corner-dock]')
    return { boxes: out, dock: dock ? (({ top, bottom, left }) => ({ top, bottom, left }))(dock.getBoundingClientRect()) : null }
  })
}

const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1

async function assertNoOverlap(page, label) {
  const { boxes, dock } = await cornerBoxes(page)
  expect(dock, `${label}: the canvas mounts the corner dock`).not.toBeNull()
  const clashes = []
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      // An agent pointing at a note may pass the Pen (drawn over the canvas); the corner never.
      if (overlap(boxes[i], boxes[j]) && !([boxes[i].name, boxes[j].name].includes('pen') && [boxes[i].name, boxes[j].name].some((n) => n.startsWith('agent-')))) clashes.push(`${boxes[i].name} x ${boxes[j].name}`)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/corner-${label}.png` })
  expect(clashes, `${label}: ${JSON.stringify(boxes)}`).toEqual([])
  // the dock's items sit above the Undo/Redo and who's-here row
  const undo = boxes.find((b) => b.name === 'undo')
  for (const item of boxes.filter((b) => b.name.startsWith('dock-item'))) if (undo) expect(item.bottom, `${label}: ${item.name}`).toBeLessThanOrEqual(undo.top)
  return boxes
}

test('the bottom-left corner stacks cleanly: no overlap at any size, with Ask Slatebox closed or open, while an agent works', async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORTS[1] })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  let signedIn = false
  try {
    await page.goto(`${ORIGIN}/login?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor && window.Accounts), null, { timeout: 90000 })
    // a fresh session: never a login resumed from another test (the session-reuse hazard)
    await page.evaluate(() => { for (const key of Object.keys(localStorage)) if (/meteor/i.test(key)) localStorage.removeItem(key) })
    const email = `corner-dock-${randomBytes(4).toString('hex')}@example.com`
    const password = randomBytes(18).toString('base64url')
    await page.evaluate(({ e, p }) => new Promise((resolve, reject) => window.Accounts.createUser({ email: e, password: p, profile: { firstName: 'Probe', lastName: 'Corner' } }, (err) => (err ? reject(err) : resolve()))), { e: email, p: password })
    await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
    signedIn = true
    console.log('probe:', await page.evaluate(() => window.Meteor.userId()))
    await page.goto(`${ORIGIN}/new?empty=1&probe=1`)
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
    await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
    await expect(page.locator('[data-corner-dock]')).toHaveCount(1, { timeout: 30000 })
    await expect(page.locator('.sb-undo-redo')).toBeVisible({ timeout: 30000 })

    // Ask Slatebox for something, so an agent pointer, its tag and its steps are drawn while it works.
    if (!(await panel(page).isVisible().catch(() => false))) await page.locator('[data-conversation-toggle]').first().click()
    await expect(panel(page)).toBeVisible()
    await messageBox(page).fill('Add a launch plan with five steps')
    await messageBox(page).press('Enter')
    // sample while it works, then after
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(1500)
      await assertNoOverlap(page, `working-${i}`)
    }
    await panel(page).getByRole('button', { name: 'Keep changes' }).click({ timeout: 120000 }).catch(() => {})

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport)
      for (const open of [true, false]) {
        const visible = await panel(page).isVisible().catch(() => false)
        if (visible !== open) await page.locator('[data-conversation-toggle]').first().click()
        await page.waitForTimeout(800)
        await assertNoOverlap(page, `${viewport.width}x${viewport.height}-${open ? 'chat' : 'nochat'}`)
      }
    }
    // the Pen opened stays above the corner too
    await page.setViewportSize(VIEWPORTS[0])
    const pen = page.locator('.sb-ink button').first()
    if (await pen.isVisible().catch(() => false)) {
      await pen.click()
      await page.waitForTimeout(500)
      await assertNoOverlap(page, 'pen-open-1280x720')
      await page.keyboard.press('Escape')
    }
    expect(errors).toEqual([])
  } finally {
    if (signedIn) console.log('cleanup:', JSON.stringify(await call(page, 'users.delete', {})))
    await context.close().catch(() => {})
  }
})

test('Google Drive saves the slate: an approval card first, then the Drive link on it', async ({ browser }) => {
  test.skip(!process.env.SLATEBOX_DRIVE_STATE || !process.env.SLATEBOX_DRIVE_SLATE, 'needs a session with Google connected (SLATEBOX_DRIVE_STATE) and a slate with the Google Drive agent (SLATEBOX_DRIVE_SLATE)')
  const context = await browser.newContext({ viewport: VIEWPORTS[1], storageState: process.env.SLATEBOX_DRIVE_STATE })
  const page = await context.newPage()
  try {
    await page.goto(`${ORIGIN}/canvas/${process.env.SLATEBOX_DRIVE_SLATE}?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
    if (!(await panel(page).isVisible().catch(() => false))) await page.locator('[data-conversation-toggle]').first().click()
    await expect(panel(page)).toBeVisible()
    await messageBox(page).fill('@Google Drive save this slate to my drive')
    await messageBox(page).press('Enter')
    // never the old dead end
    await expect(panel(page).getByText(/don't have a tool/i)).toHaveCount(0, { timeout: 5000 })
    const card = page.getByText(/Save to Google Drive/).first()
    await expect(card).toBeVisible({ timeout: 120000 })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/drive-card.png` })
    await page.getByRole('button', { name: /^Approve/ }).first().click({ timeout: 30000 })
    await expect(page.getByText(/drive\.google\.com\/file\/d\//).first()).toBeVisible({ timeout: 120000 })
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/drive-done.png` })
  } finally {
    await context.close().catch(() => {})
  }
})

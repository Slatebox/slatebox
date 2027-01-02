// What an author and an administrator each see of one library item, from published to taken out, sent again, taken back and listed
// again, in a real browser: My library and the review pages, at 1440 and 390.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3630 SLATEBOX_PROMOTE=<cmd> npx playwright test library-states.spec.mjs
// SLATEBOX_PROMOTE and SLATEBOX_SHOTS as in library-journey.spec.mjs.
import { execFileSync } from 'node:child_process'
import { expect, test } from '@playwright/test'
import { onSlate } from './on-slate.mjs'
import { askBox } from './ask-box.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3630'
const SHOTS = process.env.SLATEBOX_SHOTS || '', PROMOTE = process.env.SLATEBOX_PROMOTE || ''
test.skip(!PROMOTE, 'needs SLATEBOX_PROMOTE: publishing and reviewing need signed-in accounts')
test.setTimeout(480000)
test.use({ screenshot: 'only-on-failure', ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })

const DESK = { width: 1440, height: 900 }, PHONE = { width: 390, height: 844 }
const DECK = `Release walkthrough ${Date.now().toString(36).slice(-5)}`
const REASON = 'Two of the names on step 3 are customers. Please leave them out.'
const panel = page => page.locator('aside[aria-label="Ask Slatebox"]')
async function both(page, name) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, animations: 'disabled' })
  await page.setViewportSize(PHONE)
  await page.waitForTimeout(400)
  // nothing runs out of a phone's page
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name} at 390`).toBeLessThanOrEqual(0)
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-phone.png`, animations: 'disabled' })
  await page.setViewportSize(DESK)
}
async function person(browser, first, last, ...role) {
  const page = await (await browser.newContext({ viewport: DESK })).newPage()
  await page.goto(ORIGIN + '/new?empty=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  expect(await page.evaluate(() => window.Meteor?.user()?.isAnonymous ?? true)).toBe(true)
  execFileSync(PROMOTE, [await page.evaluate(() => window.Meteor.userId()), first, last, ...role], { stdio: 'inherit' })
  await page.reload()
  await expect.poll(() => page.evaluate(() => window.Meteor?.user()?.isAnonymous === false), { timeout: 30000 }).toBe(true)
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
  return page
}

test('one presentation, from published to taken out and back, as its author and an administrator see it', async ({ browser, playwright }) => {
  const visitor = await playwright.request.newContext()
  const found = async () => ((await (await visitor.get(`${ORIGIN}/api/v1/library?kind=presentation&q=${encodeURIComponent(DECK)}`)).json()).items || []).filter(row => row.title === DECK)
  const page = await person(browser, 'Ada', 'Author'), admin = await person(browser, 'Rae', 'Reviewer', 'reviewer')

  // Published from the presentation's settings: public at once.
  if (!(await panel(page).isVisible().catch(() => false))) await page.locator('[data-conversation-toggle]').first().click()
  await askBox(panel(page)).fill('Add a launch plan')
  await askBox(panel(page)).press('Enter')
  await onSlate(panel(page), { timeout: 90000 })
  await page.waitForTimeout(1500)
  await page.getByRole('button', { name: 'Present', exact: true }).click()
  await page.getByRole('button', { name: 'Presentation Settings' }).click({ timeout: 120000 })
  const library = page.getByTestId('present-library')
  await expect(library.getByTestId('library-publish-open')).toBeEnabled({ timeout: 120000 })
  await library.getByTestId('library-publish-open').click()
  const dialog = page.getByRole('dialog', { name: /Publish this presentation to the library/ })
  await dialog.getByRole('textbox', { name: 'Title' }).fill(DECK)
  await dialog.getByRole('textbox', { name: 'One line about it' }).fill('The release checklist, step by step')
  await dialog.getByTestId('publish-submit').click()
  await expect(library.getByTestId('publish-done')).toBeVisible({ timeout: 30000 })
  await expect.poll(async () => (await found()).length, { timeout: 30000 }).toBe(1)

  const mine = page.getByTestId('mine-row').filter({ hasText: DECK }), status = mine.getByTestId('mine-status')
  const queued = admin.getByTestId('queue-row').filter({ hasText: DECK })
  const seeMine = async (label) => {
    await page.goto(ORIGIN + '/library/mine')
    // the word Drawing… never stands over a picture that has begun to come up
    const over = await page.evaluate(() => new Promise((done) => {
      const began = performance.now(), stills = () => [...document.querySelectorAll('[data-library-still]')]
      const look = () => {
        const seen = stills()
        if (seen.some((el) => el.querySelector('svg') && el.dataset.state === 'waiting' && [...el.children].slice(1).some((word) => getComputedStyle(word).visibility !== 'hidden'))) return done(true)
        if ((seen.length && seen.every((el) => el.dataset.state !== 'waiting')) || performance.now() - began > 20000) return done(false)
        return requestAnimationFrame(look)
      }
      look()
    }))
    expect(over).toBe(false)
    await expect(status).toHaveText(label, { timeout: 30000 })
  }
  const takeOut = async () => {
    await admin.goto(ORIGIN + '/admin/library')
    await admin.getByTestId('queue-tab-published').click()
    await queued.getByRole('button', { name: 'Unpublish' }).click()
    const ask = admin.getByRole('dialog', { name: /out of the library\?/ })
    await ask.getByRole('textbox').first().fill(REASON)
    await both(admin, '01-administrator-takes-it-out')
    await ask.getByRole('button', { name: 'Unpublish' }).click()
    await expect(ask).toBeHidden({ timeout: 30000 })
    await expect.poll(async () => (await found()).length, { timeout: 30000 }).toBe(0)
  }
  const openInQueue = async () => {
    await admin.goto(ORIGIN + '/admin/library')
    await queued.getByTestId('queue-open').click({ timeout: 30000 })
    await expect(admin.getByTestId('review-state')).toHaveText('In review', { timeout: 60000 })
  }
  await takeOut()

  // Its author reads who took it out and why, once, and sends it again: it waits, nobody finds it.
  await seeMine('An administrator took this out')
  await expect(mine.getByText(REASON)).toHaveCount(1)
  await both(page, '02-author-sees-it-taken-out')
  await mine.getByTestId('mine-submit').click()
  await expect(status).toHaveText('Submitted for review', { timeout: 30000 })
  await both(page, '03-sent-again')
  expect(await found()).toHaveLength(0)

  // Its author takes it back while it still stands in an administrator's list: opened from there, the page says so instead.
  await admin.goto(ORIGIN + '/admin/library')
  await expect(queued.getByTestId('queue-open')).toBeVisible({ timeout: 30000 })
  await mine.getByTestId('mine-take-back').click()
  await expect(status).toHaveText('An administrator took this out', { timeout: 30000 })
  await both(page, '04-taken-back')
  await queued.getByTestId('queue-open').click()
  await expect(admin.locator('.MuiAlert-root').filter({ hasText: /\w/ }).first()).toBeVisible({ timeout: 30000 })
  await both(admin, '05-administrator-after-it-was-taken-back')
  expect(await found()).toHaveLength(0)

  // Sent once more it waits again; the administrator's yes lists it, and only that.
  await mine.getByTestId('mine-submit').click()
  await expect(status).toHaveText('Submitted for review', { timeout: 30000 })
  expect(await found()).toHaveLength(0)
  await openInQueue()
  await seeMine('Being reviewed')
  await both(page, '06-being-reviewed')
  await expect(mine.getByTestId('mine-take-back')).toHaveCount(0)
  await admin.getByTestId('review-approve').click()
  await admin.getByTestId('decision-confirm').click()
  await expect(admin.getByTestId('review-done')).toContainText('Published as version', { timeout: 60000 })
  await both(admin, '07-approved')
  await expect.poll(async () => (await found()).length, { timeout: 30000 }).toBe(1)
  await seeMine('Published')

  // Its author's own: asked once, then out, and it says so in their words.
  await mine.getByTestId('mine-take-back').click()
  await both(page, '08-author-is-asked')
  await page.getByTestId('mine-out-yes').click()
  await expect(status).toHaveText('Taken out of the library', { timeout: 30000 })
  await both(page, '09-taken-out-by-its-author')
  expect(await found()).toHaveLength(0)
  await visitor.dispose()
})

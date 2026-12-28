// Present pressed again keeps your speaker notes, and two tabs on the same notes, wide (1440) and on a phone (390):
//   1. a slate's automatic deck: notes written on a step are there when Present is pressed again, and after publishing too
//      (before, a published automatic deck got a new version with no notes at all)
//   2. presenter view counts steps as the player's counter does ("Step 1 of 3" beside "1 / 3")
//   3. the same step's notes changed in another tab meanwhile: this tab is told, keeps what it typed, and Open it again
//      keeps it too (before, the last save won without a word)
// Disposable accounts, removed at the end. Against a local app or TEST:
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs present-again.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
deleteDisposableAccounts(test)
test.setTimeout(300000)

const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input)
  .catch((e) => ({ failed: `${e.error} ${e.reason || e.message}` })), [name, args])

async function account(browser, viewport) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block', ...(viewport.width < 500 && { isMobile: true, hasTouch: true }) })
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `present-again-${randomBytes(5).toString('hex')}@probe.invalid`, password: randomBytes(12).toString('hex'), profile: { firstName: 'Probe', lastName: 'Again' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  return { context, page }
}

const box = (page) => page.locator('[data-speaker-notes-text]')
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}) : null)

// Present on the slate, the notes open on the first step after the start, ready to write.
async function present(page, shareId) {
  // (the presentation's link starts Present as the button does, on any screen: CanvasToolbar)
  await page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
  await expect(page.getByRole('button', { name: 'Exit presentation' })).toBeVisible({ timeout: 60000 })
  await page.locator('[data-present-notes-button]').first().click({ timeout: 30000 })
  await expect(page.locator('[data-speaker-notes]')).toBeVisible()
  // the first step after the start: its notes can be written once the deck is saved
  await page.locator('[data-speaker-notes]').click({ position: { x: 10, y: 10 } })
  await page.keyboard.press('ArrowRight')
  await expect(box(page)).toBeVisible({ timeout: 60000 })
}
async function exit(page) {
  await page.getByRole('button', { name: 'Exit presentation' }).click()
  await expect(page.getByRole('button', { name: 'Exit presentation' })).toHaveCount(0)
}
async function writeNotes(page, text) {
  await box(page).fill(text)
  await box(page).blur()
}
const counter = (page) => page.evaluate(() => [...document.querySelectorAll('div, span')].map((el) => el.textContent.trim()).find((t) => /^\d+ \/ \d+$/.test(t)) ?? null)
const heading = (page) => page.locator('[data-speaker-notes] p, [data-speaker-notes] .MuiTypography-body2').filter({ hasText: /^(Step \d+ of \d+|The whole slate)/ }).first().innerText()

for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
  test(`pressing Present again keeps your speaker notes; two tabs on one step's notes (${viewport.width})`, async ({ browser }) => {
    const { page } = await account(browser, viewport)
    const made = await call(page, 'slates.importMermaid', { mermaid: 'flowchart LR\n a[Why we do it] --> b[What it costs] --> c[Who helps]', name: 'Plan' })
    expect(made?.shareId, JSON.stringify(made)).toBeTruthy()
    const { shareId } = made

    // 1 and 2: notes on a step, and the step counted as the player counts it
    await present(page, shareId)
    const [step, total] = (await counter(page)).split(' / ')
    expect(await heading(page)).toMatch(new RegExp(`^Step ${step} of ${total}`))
    await writeNotes(page, 'Mine on this step')
    await expect(page.locator('[data-speaker-notes]')).toContainText('Saved when you click away', { timeout: 15000 })
    await exit(page)
    await present(page, shareId)
    await expect(box(page)).toHaveValue('Mine on this step', { timeout: 30000 })
    await shot(page, `again-${viewport.width}`)
    // published, and pressed again: the same version, with its notes
    const publish = page.getByRole('button', { name: 'Publish to anyone with the link' })
    await page.getByRole('button', { name: 'More presenter options' }).click()
    await expect(publish).toBeEnabled({ timeout: 60000 })
    await publish.click()
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await call(page, 'presentations.forPlayer', { slateShareId: shareId, asPublished: false }))?.presentations?.some((row) => row.isPublished), { timeout: 30000 }).toBe(true)
    await exit(page)
    await present(page, shareId)
    await expect(box(page)).toHaveValue('Mine on this step', { timeout: 30000 })
    const rows = (await call(page, 'presentations.forPlayer', { slateShareId: shareId, asPublished: false }))?.presentations ?? []
    expect(rows.map((row) => row.version), 'no new version').toEqual([1])
    await shot(page, `published-again-${viewport.width}`)

    // 3: another tab changes the same step's notes meanwhile
    const other = await page.context().newPage()
    await present(other, shareId)
    await writeNotes(other, 'From the other tab')
    await expect(other.locator('[data-speaker-notes]')).toContainText('Saved when you click away', { timeout: 15000 })
    await box(page).fill('From this tab')
    await box(page).blur()
    await expect(page.locator('[data-speaker-notes]')).toContainText('changed in the meantime', { timeout: 15000 })
    await expect(box(page)).toHaveValue('From this tab')
    await shot(page, `two-tabs-${viewport.width}`)
    await page.locator('[data-speaker-notes-changed]').getByRole('button', { name: 'Open it again' }).click()
    await expect(page.locator('[data-speaker-notes-changed]')).toHaveCount(0)
    await expect(box(page)).toHaveValue('From this tab')
    // the other tab's words were not saved over
    const stored = (await call(page, 'presentations.forPlayer', { slateShareId: shareId, asPublished: false }))?.presentations?.[0]
    expect(JSON.stringify(stored?.speakerNotes ?? [])).toContain('From the other tab')
    await other.close()
  })
}

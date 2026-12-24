// A retro board's dot vote, end to end (posture-1214 coverage: "Retro board, private ideas, dot voting, timer" is a
// public promise; nothing voted end to end in the promise set). In real browsers at 1440:
//   1. a fresh guest's slate takes the retro board from the library (builtin-retro: its cards are notes on the canvas)
//   2. alone, Vote and timer (slate menu, Run a session) is off and says why; a teammate opens the board's edit link in a
//      fresh browser and it turns on in the open menu
//   3. the owner starts a vote (3 dots each, at most 1 on one card); the teammate presses Join to edit and has the bar too
//   4. both vote on the cards with the bar's Add a dot: the dots left count down, a second dot on the same card is
//      refused with the rule's own words, the turnout counts both, and nobody sees a tally before the reveal
//   5. the owner reveals: both screens list the cards by dots, the card with two dots first, and a reload keeps it
//   6. the owner clears the vote: its rules and results leave both screens (the shared timer runs on)
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs retro-dot-vote.spec.mjs
// Against test.slatebox.com add SLATEBOX_PROBE=1 (?probe=1 pages and the slatebox-probe user agent).
// SLATEBOX_SHOTS names a folder for screenshots; SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const PROBE = process.env.SLATEBOX_PROBE === '1' || /test\.slatebox\.com|app\.slatebox\.com/.test(ORIGIN)
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36' + (PROBE ? ' slatebox-probe' : '')
const q = PROBE ? '?probe=1' : ''
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
const desktop = { viewport: { width: 1440, height: 900 }, userAgent: UA }
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(300000)

const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 1500 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 1500 }).catch(() => {})
}

/** The board's cards, as notes on the canvas: their ids and words. */
const cardsOn = (page) => page.evaluate(() => (window.slate.v2.nodes.allNodes || [])
  .map((n) => ({ id: n.options?.id, text: String(n.options?.text || '').trim() }))
  .filter((n) => typeof n.id === 'string' && n.id.startsWith('card-') && n.text))

/** Select one card the way the canvas does (the vote bar reads the canvas's selection). */
async function select(page, id) {
  await page.evaluate((id) => { const v2 = window.slate.v2; v2.selectNodes([v2.nodes.one(id)]) }, id)
  await expect(page.locator(`[data-vote-note="${id}"]`)).toBeVisible({ timeout: 15000 })
}

async function addDot(page, id) {
  await select(page, id)
  const add = page.locator(`[data-vote-note="${id}"] [data-vote-add]`)
  await expect(add).toBeEnabled({ timeout: 10000 })
  await add.click()
}

const bar = (page) => page.locator('[data-voting-bar]')

test('a retro board: start a vote, two people vote with dots, reveal, the results stay, clear', async ({ browser }) => {
  const errors = []
  // 1. The owner's retro board.
  const ownerContext = await browser.newContext(desktop)
  const owner = await ownerContext.newPage()
  owner.on('pageerror', (e) => errors.push('owner: ' + e.message))
  await owner.goto(ORIGIN + '/new?empty=1' + (PROBE ? '&probe=1' : ''))
  await owner.getByRole('button', { name: 'Start with an empty slate' }).click({ timeout: 15000 }).catch(() => {})
  await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await ready(owner)
  const made = await owner.evaluate(() => window.Meteor.callAsync('library.fork', { itemId: 'builtin-retro' }))
  expect(made?.shareId).toBeTruthy()
  await owner.goto(ORIGIN + '/canvas/' + made.shareId + q)
  await ready(owner)
  await expect.poll(async () => (await cardsOn(owner)).length, { timeout: 60000 }).toBeGreaterThanOrEqual(2)
  const [first, second] = await cardsOn(owner)

  // 2. Vote and timer, from the slate menu: it waits for someone else on the slate.
  await expect(bar(owner)).toHaveCount(0)
  await owner.getByRole('button', { name: 'Slate settings and actions' }).first().click()
  await owner.getByRole('menuitem', { name: 'Run a session' }).click({ timeout: 10000 })
  const vote = owner.getByRole('menuitem', { name: /^Vote and timer/ })
  await expect(vote).toHaveAttribute('aria-disabled', 'true')
  await expect(vote).toHaveAccessibleDescription('Needs someone else on this slate. Share it first.')
  // A teammate on the edit link.
  const slateId = await owner.evaluate(() => window.slate.v2.options.id)
  const { accessKey } = await owner.evaluate((id) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT' }), slateId)
  const visitorContext = await browser.newContext(desktop)
  const visitor = await visitorContext.newPage()
  visitor.on('pageerror', (e) => errors.push('visitor: ' + e.message))
  await visitor.goto(ORIGIN + '/canvas/' + accessKey + q)
  await ready(visitor)
  // It turns on in the open menu: the setup, then Start vote.
  await expect(vote).not.toHaveAttribute('aria-disabled', 'true', { timeout: 30000 })
  await vote.click()
  await expect(owner.locator('[data-vote-setup-panel]')).toBeVisible({ timeout: 15000 })
  await owner.locator('[data-vote-start]').click()
  await expect(owner.locator('[data-vote-setup-panel]')).toHaveCount(0, { timeout: 15000 })
  await expect(bar(owner)).toBeVisible()
  await expect(owner.locator('[data-vote-rules]')).toContainText('3 dots')
  await expect(owner.locator('[data-vote-left]')).toHaveText('3 of 3 dots left')
  await expect(owner.locator('[data-vote-turnout]')).toHaveText('0 people voted')
  await shot(owner, 'started')

  // 3. The teammate, joined.
  await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
  await visitor.getByRole('button', { name: 'Join to edit' }).click()
  await visitor.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  await expect(bar(visitor)).toBeVisible({ timeout: 30000 })
  await expect(visitor.locator('[data-vote-left]')).toHaveText('3 of 3 dots left', { timeout: 15000 })
  // a joined teammate edits the board, so they may run the vote too (server/voting/meteor.js: canRun is canEdit)
  await expect(visitor.locator('[data-vote-reveal]')).toBeVisible()

  // 4. Dots. The owner: one on each card; a second on the same card is refused with the rule's words.
  await addDot(owner, first.id)
  await expect(owner.locator('[data-vote-left]')).toHaveText('2 of 3 dots left', { timeout: 15000 })
  await expect(owner.locator(`[data-vote-note="${first.id}"] [data-vote-add]`)).toBeDisabled()
  await expect(owner.locator(`[data-vote-note="${first.id}"] [data-vote-why]`)).not.toBeEmpty()
  await expect(owner.locator(`[data-vote-note="${first.id}"] [data-vote-remove]`)).toBeVisible()
  await addDot(owner, second.id)
  await expect(owner.locator('[data-vote-left]')).toHaveText('1 of 3 dots left', { timeout: 15000 })
  // The teammate: one on the first card.
  await addDot(visitor, first.id)
  await expect(visitor.locator('[data-vote-left]')).toHaveText('2 of 3 dots left', { timeout: 15000 })
  await expect(owner.locator('[data-vote-turnout]')).toHaveText('2 people voted', { timeout: 15000 })
  await expect(visitor.locator('[data-vote-turnout]')).toHaveText('2 people voted', { timeout: 15000 })
  // no tallies before the reveal, on either screen
  for (const page of [owner, visitor]) await expect(page.locator('[data-vote-results]')).toHaveCount(0)
  await shot(visitor, 'voted')

  // 5. Reveal: both screens list the cards by dots, the card with two first.
  // The card stays selected, its bar (Edit, Move to, Ask Slatebox) showing: that bar keeps clear of the vote bar,
  // so Reveal results takes the click (TEST 2026-12-14 before the fix: the card's bar covered it, the click never landed).
  await select(owner, second.id)
  // (the anchor is a 0x0 positioned box: its bar is what shows and what could cover Reveal)
  await expect(owner.locator('.sb-style-anchor[data-placement-ready="true"] .sb-style-bar').first()).toBeVisible({ timeout: 10000 })
  const clear = await owner.evaluate(() => {
    const reveal = document.querySelector('[data-vote-reveal]')
    const r = reveal.getBoundingClientRect()
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    const a = document.querySelector('.sb-style-anchor .sb-style-bar').getBoundingClientRect()
    const v = document.querySelector('[data-voting-bar]').getBoundingClientRect()
    const overlaps = a.left < v.right && a.right > v.left && a.top < v.bottom && a.bottom > v.top
    return { revealOnTop: Boolean(hit && reveal.contains(hit)), overlaps }
  })
  expect(clear).toEqual({ revealOnTop: true, overlaps: false })
  await owner.locator('[data-vote-reveal]').click({ timeout: 15000 })
  for (const page of [owner, visitor]) {
    const results = page.locator('[data-vote-results] [data-vote-result]')
    await expect(results).toHaveCount(2, { timeout: 15000 })
    await expect(results.nth(0)).toHaveAttribute('data-vote-result', first.id)
    await expect(results.nth(0)).toContainText('2 dots')
    await expect(results.nth(1)).toHaveAttribute('data-vote-result', second.id)
    await expect(results.nth(1)).toContainText('1 dot')
    // no more dots once revealed
    await expect(page.locator('[data-vote-left]')).toHaveCount(0)
  }
  await shot(owner, 'revealed')
  // the results are the slate's: a reload shows them again
  await owner.reload()
  await ready(owner)
  await expect(owner.locator('[data-vote-results] [data-vote-result]').first()).toHaveAttribute('data-vote-result', first.id, { timeout: 30000 })

  // 6. Clear: the vote (its rules, dots and results) leaves both screens; the shared timer it started keeps running.
  await owner.locator('[data-vote-clear]').click({ timeout: 15000 })
  await owner.locator('[data-vote-confirm-yes="clear"]').click({ timeout: 15000 })
  for (const page of [owner, visitor]) {
    await expect(page.locator('[data-vote-rules]')).toHaveCount(0, { timeout: 15000 })
    await expect(page.locator('[data-vote-results]')).toHaveCount(0)
    await expect(page.locator('[data-vote-title]')).toHaveCount(0)
  }

  expect(errors).toEqual([])
  await visitorContext.close()
  await ownerContext.close()
})

// The slate stays empty while Slatebox and a person talk (owner, 2026-12-26: "should never put this on the slate - it's just
// in the convo now"). Every way in that starts with their words, walked against the built app with a stand-in for the agent
// that thinks, asks, fails, or is out of turns.
//   SLATEBOX_START_TEXT_TALK=1 [SLATEBOX_DESIGN=1] <the app>; cd scripts && SLATEBOX_ORIGIN=... npx playwright test empty-while-asking.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { HELD, refuse, standIn } from './spec-agent.mjs'

deleteDisposableAccounts(test)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', SHOTS = process.env.SLATEBOX_SHOTS
test.setTimeout(180000)
const WORDS = 'a newsletter for my church'
const TURN = 'start.interview.turn'
const ANSWERS = {
  asks: () => ({ reply: 'Who is it for?', suggestions: ['The whole church', 'New families'] }),
  thinks: () => HELD,
  fails: () => refuse('unavailable', 'The talk could not continue. Try again.'),
  'is out of turns': () => refuse('ai-today', 'You have used today’s free agent requests.'),
}
const VIEWS = { 1440: { viewport: { width: 1440, height: 900 } }, 390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } }

/** What the slate holds: on the page, as drawn, and as the server stored it. */
async function empty(page) {
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 60000 })
  await page.waitForFunction(() => window.slate?.v2?.getAllNodes, null, { timeout: 60000 })
  await page.waitForTimeout(2500)
  expect(await page.evaluate(() => window.slate.v2.getAllNodes().length), 'notes on the page').toBe(0)
  await expect(page.locator('g[data-node-id]')).toHaveCount(0)
  await expect(page.locator('[data-slate-welcome]'), 'nothing is asked over it').toHaveCount(0)
  const key = new URL(page.url()).pathname.split('/').pop()
  const kept = await page.evaluate(async (shareId) => (await window.Meteor.callAsync('slates.open', { shareId }))?.slateBase, key)
  expect(kept.nodes ?? [], 'notes the server holds').toEqual([])
  return kept
}
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }) }
const said = (page) => page.locator('[data-chat-turn="you"]')

for (const [width, view] of Object.entries(VIEWS)) test.describe(`${width} wide`, () => {
  test.use(view)
  for (const [state, answer] of Object.entries(ANSWERS)) test(`typed on the start page, the agent ${state}`, async ({ page }) => {
    await standIn(page, { [TURN]: answer })
    await page.goto(`${ORIGIN}/new?again=1`)
    await page.locator('[data-first-text]').first().fill(WORDS)
    await page.locator('[data-first-text]').first().press('Enter')
    const kept = await empty(page)
    expect(kept.options.name).toBe(WORDS)
    expect(kept.options.creationBrief).toBe(WORDS)
    await expect(said(page).filter({ hasText: WORDS })).toHaveCount(1)
    await shot(page, `door-typed-${state.replaceAll(' ', '-')}-${width}`)
    // again from the address, as a reload opens it
    await page.reload()
    await empty(page)
  })

  test('a link with words from somewhere else waits in the box', async ({ page }) => {
    await standIn(page, { [TURN]: () => HELD })
    await page.goto(`${ORIGIN}/new#brief=${encodeURIComponent('What can still ship on Friday?')}`)
    await empty(page)
    await expect(page.locator('form[aria-label="Message Slatebox"] textarea:not([aria-hidden])').first()).toHaveValue('What can still ship on Friday?')
    await shot(page, `door-link-${width}`)
  })

  test('its picture in My slates is its name, not a note', async ({ page }) => {
    await standIn(page, { [TURN]: ANSWERS.asks })
    await page.goto(`${ORIGIN}/new?again=1`)
    await page.locator('[data-first-text]').first().fill(WORDS)
    await page.locator('[data-first-text]').first().press('Enter')
    await empty(page)
    await page.goto(`${ORIGIN}/`)
    await expect(page.locator('[data-blank-slate]').filter({ hasText: WORDS })).toBeVisible({ timeout: 30000 })
    await shot(page, `door-list-${width}`)
  })
})

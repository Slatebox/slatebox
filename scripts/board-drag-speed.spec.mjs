// How a drag feels on the fullest board there can be (24 cards), and how soon the server has it: ten drags of one card to the
// next column and back, by a person with the mouse. Prints one line of numbers and judges none, so two builds can be run by
// turns and compared (who moved what is written on every save since board-changes).
//   SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c scripts/playwright.config.mjs board-drag-speed.spec.mjs
import { randomBytes } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { TEAM_CARD, TEAM_CARD_ID, TEAM_LANE, TEAM_LANES_BESIDE } from './team-board-card.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const MOST = 24
const call = (page, method, ...input) => page.evaluate(([m, i]) => window.Meteor.callAsync(m, ...i), [method, input])
const center = (page, id) => page.evaluate((one) => { const r = window.slate.v2.nodes.one(one).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, id)
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)]

test('ten drags on a board of 24 cards', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(new Error(e.reason || e.message)) : ok()))),
    { email: `drags-${randomBytes(6).toString('hex')}@probe.invalid`, password: randomBytes(18).toString('hex'), profile: { firstName: 'Dana', lastName: 'Reyes' } })
  const { shareId } = await call(page, 'library.fork', { itemId: 'builtin-team-board' })
  // the board as the server has it, then as full as a board can be
  const { revision, model } = await call(page, 'creativeSlates.play', shareId, [{ rename: { cardId: TEAM_CARD_ID, label: 'Check the import' } }])
  const { cards } = model.workshop
  for (let n = cards.length; n < MOST; n += 1) cards.push({ id: `more-${n}`, label: `Customer ${n}: send the user list`, laneId: TEAM_LANES_BESIDE[0] })
  await call(page, 'creativeSlates.save', shareId, revision, model)
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.waitForFunction(() => Boolean(window.slate?.v2?.nodes?.one?.('card-more-23')) && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 1500 }).catch(() => {})
  await page.waitForTimeout(3000)
  await page.evaluate(() => {
    const was = window.Meteor.callAsync
    window.__answers = []
    window.Meteor.callAsync = function timed(name, ...rest) {
      const at = performance.now()
      const out = was.call(this, name, ...rest)
      if (name === 'creativeSlates.play') out.then(() => window.__answers.push(performance.now() - at), () => window.__answers.push(NaN))
      return out
    }
  })
  const worst = []
  const typical = []
  for (let k = 0; k < 10; k += 1) {
    const from = await center(page, TEAM_CARD)
    const lane = await center(page, 'column-' + (k % 2 ? TEAM_LANE : TEAM_LANES_BESIDE[0])).catch(() => null)
    expect(lane, 'the column is on the canvas').toBeTruthy()
    await page.evaluate(() => {
      const frames = []
      let last = performance.now()
      let on = true
      const step = (now) => { frames.push(now - last); last = now; if (on) requestAnimationFrame(step) }
      requestAnimationFrame(step)
      window.__frames = () => { on = false; return frames.slice(1) }
    })
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    for (let i = 1; i <= 24; i += 1) { await page.mouse.move(from.x + (lane.x - from.x) * i / 24, from.y + (lane.y - from.y) * i / 24); await page.waitForTimeout(16) }
    await page.mouse.up()
    await expect.poll(() => page.evaluate(() => window.__answers.length), { timeout: 15000 }).toBe(k + 1)
    const frames = await page.evaluate(() => window.__frames())
    worst.push(Math.max(...frames))
    typical.push(middle(frames))
    await page.waitForTimeout(700)
  }
  const answers = await page.evaluate(() => window.__answers)
  expect(answers.every(Number.isFinite), 'every drag was saved').toBe(true)
  const round = (n) => Math.round(n * 10) / 10
  console.log('DRAG SPEED', JSON.stringify({ drags: answers.length, frame: round(middle(typical)), worstFrame: round(middle(worst)), saved: round(middle(answers)), savedWorst: round(Math.max(...answers)), all: answers.map(round) }))
})

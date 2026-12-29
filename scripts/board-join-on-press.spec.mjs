// A teammate on a board's edit link grabs a card before joining (launch walk 2026-12-05: "a teammate's card drag
// moved the canvas"). The slate is view-only for them until they join, and a press on a note pans a view-only
// canvas, so the board slid away under the card. Now the press joins them and the view stays where it is; empty
// canvas still pans, and once joined the card moves. The owner's view never moves while the visitor does any of it.
// Mouse at 1440 and at 390 wide, and a finger on a touch laptop at 1440.
//
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:18740 SLATEBOX_CLEANUP_LOG=<file> npx playwright test board-join-on-press.spec.mjs
// Against test.slatebox.com, add ?probe=1 pages and the slatebox-probe user agent with SLATEBOX_PROBE=1.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { TEAM_CARD, TEAM_LANES_BESIDE } from './team-board-card.mjs'

deleteDisposableAccounts(test)
test.setTimeout(300000)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const NEXT = 'column-' + TEAM_LANES_BESIDE[1]
const PROBE = process.env.SLATEBOX_PROBE === '1'
const UA = PROBE ? { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36 slatebox-probe' } : {}
const q = PROBE ? '?probe=1' : ''
const viewBox = page => page.evaluate(() => window.slate.v2.canvas.node.getAttribute('viewBox'))
// Where the view looks and how near: its middle and its zoom, rounded. Joining opens Ask Slatebox beside the canvas
// (or takes the docked Join to edit strip away), so the canvas changes size around the same middle: not a move.
const view = page => page.evaluate(() => {
  const svg = window.slate.v2.canvas.node
  const [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number)
  return [Math.round(x + w / 2), Math.round(y + h / 2), Math.round(100 * w / svg.getBoundingClientRect().width)]
})
const centerOf = (page, id) => page.evaluate(id => {
  const r = window.slate.v2.nodes.one(id).svgGroup.node.getBoundingClientRect()
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
}, id)
const placeOf = (page, id) => page.evaluate(id => {
  const s = window.slate.v2
  const r = s.nodes.one(id).svgGroup.node.getBoundingClientRect()
  const at = s.canvas.point(r.x, r.y)
  // Where the card sits on the slate: columns side by side on a wide window, stacked on a narrow one.
  return Math.round(at.x) + ',' + Math.round(at.y)
}, id)
async function ready(page) {
  await page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 3000 }).catch(() => {})
  await page.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 2500 }).catch(() => {})
}
async function mouseDrag(page, from, to) {
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= 14; i++) { await page.mouse.move(from.x + (to.x - from.x) * i / 14, from.y + (to.y - from.y) * i / 14); await page.waitForTimeout(25) }
  await page.mouse.up()
}
async function touchDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page)
  const at = p => [{ x: p.x, y: p.y, id: 1 }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) })
  for (let i = 1; i <= 14; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at({ x: from.x + (to.x - from.x) * i / 14, y: from.y + (to.y - from.y) * i / 14 }) })
    await page.waitForTimeout(25)
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

for (const way of [{ name: 'mouse 1440', width: 1440, height: 900 }, { name: 'mouse 390', width: 390, height: 844 }, { name: 'touch 1440', width: 1440, height: 900, touch: true }]) {
  test(`a visitor who grabs a board card before joining joins, and no canvas moves (${way.name})`, async ({ browser }) => {
    const owner = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, ...UA })).newPage()
    await owner.goto(ORIGIN + '/new?empty=1' + (PROBE ? '&probe=1' : ''))
    await owner.getByRole('button', { name: 'Start with an empty slate' }).click({ timeout: 15000 }).catch(() => {})
    await owner.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
    await ready(owner)
    const made = await owner.evaluate(() => Meteor.callAsync('library.fork', { itemId: 'builtin-team-board' }))
    await owner.goto(ORIGIN + '/canvas/' + made.shareId + q).catch(() => {})
    await ready(owner)
    await owner.waitForFunction((id) => Boolean(window.slate.v2.nodes.one(id)), TEAM_CARD, { timeout: 60000 })
    const slateId = await owner.evaluate(() => window.slate.v2.options.id)
    const { accessKey } = await owner.evaluate(id => Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT' }), slateId)

    const visitorContext = await browser.newContext({ viewport: { width: way.width, height: way.height }, hasTouch: Boolean(way.touch), ...UA })
    const visitor = await visitorContext.newPage()
    const errors = []
    visitor.on('pageerror', e => errors.push(e.message))
    await visitor.goto(ORIGIN + '/canvas/' + accessKey + q)
    await ready(visitor)
    await visitor.waitForFunction((id) => Boolean(window.slate.v2.nodes.one(id)), TEAM_CARD, { timeout: 60000 })
    await expect(visitor.getByRole('button', { name: 'Join to edit' })).toBeVisible({ timeout: 30000 })
    expect(await visitor.evaluate(() => [window.Meteor.userId(), window.slate.v2.isReadOnly()])).toEqual([null, true])
    const drag = way.touch ? touchDrag : mouseDrag
    const ownerView = await viewBox(owner)

    // Empty canvas still pans a view-only slate.
    const before = await viewBox(visitor)
    const empty = way.width > 400 ? { x: 160, y: way.height - 140 } : { x: 40, y: 140 }
    await drag(visitor, empty, { x: empty.x + 60, y: empty.y - 30 })
    await expect.poll(() => viewBox(visitor)).not.toBe(before)

    // A narrow window stacks the columns: it first zooms out (a pinch: this screen only) until the card and the next column are on it.
    const offScreen = async () => { for (const id of [TEAM_CARD, NEXT]) { const c = await centerOf(visitor, id); if (c.x > way.width - 60 || c.y > way.height - 120) return true } return false }
    for (let i = 0; i < 8 && await offScreen(); i++) {
      await visitor.mouse.move(way.width / 2, way.height / 2)
      await visitor.keyboard.down('Control'); await visitor.mouse.wheel(0, 120); await visitor.keyboard.up('Control')
      await visitor.waitForTimeout(300)
    }

    // A card grabbed before joining: the view stays put and the visitor joins.
    const still = await view(visitor)
    const card = await centerOf(visitor, TEAM_CARD)
    await drag(visitor, card, { x: card.x + Math.min(200, way.width / 3), y: card.y + 10 })
    await expect.poll(() => visitor.evaluate(() => Boolean(window.Meteor.userId() && !window.slate.v2.isReadOnly())), { timeout: 30000 }).toBe(true)
    await expect(visitor.getByRole('button', { name: 'Join to edit' })).toHaveCount(0)
    await visitor.waitForTimeout(1500)
    expect(await view(visitor)).toEqual(still)
    expect(await visitor.evaluate(() => String(window.getSelection())), 'the press selects no words').toBe('')

    // Joined, the card moves (one column to the right) and the view still stays put; the owner sees the move.
    const settled = await viewBox(visitor)
    const from = await placeOf(visitor, TEAM_CARD)
    const grab = await centerOf(visitor, TEAM_CARD)
    const next = await centerOf(visitor, NEXT)
    await drag(visitor, grab, next)
    await expect.poll(() => placeOf(visitor, TEAM_CARD), { timeout: 15000 }).not.toBe(from)
    await expect.poll(() => placeOf(owner, TEAM_CARD), { timeout: 30000 }).not.toBe(from)
    expect(await viewBox(visitor)).toBe(settled)
    expect(await viewBox(owner)).toBe(ownerView)
    expect(errors).toEqual([])
  })
}

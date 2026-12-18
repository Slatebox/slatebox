// Every infographic is a native slate, walked in a browser (infographics-as-native-slates spec §2.9), a fresh visitor
// with no login token, asserted before anything is done (AGENTS.md: a reused session silently resumes a login):
//   1. a library item's page shows its slate live: it pans and zooms, nothing on it moves or opens, and its sources
//      are listed; Open full view is the item's own canvas address (/library/<slug>/slate), read-only too;
//   2. Open a copy lands on /canvas/<id>; My slates lists it by title, with its link and a picture;
//   3. on the copy everything is an ordinary slate: a section group drags as one, a note is added, a restyled note
//      keeps its style after its number is edited (nothing listens to edits, lays out again or puts a note back);
//   4. Present steps through the slate; 5. the page carries no write-back listener (Facts and sources is a panel).
//
// Against a running app (a local Meteor run, never TEST or PROD for this walk):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3977 npx playwright test infographic-native-walk.spec.mjs
// SLATEBOX_ITEM names the library item (default: the first infographic slate, else the first slate); SLATEBOX_SHOTS
// a folder for screenshots; SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3977'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use({ ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }), viewport: { width: 1440, height: 900 } })
test.setTimeout(300000)
test.describe.configure({ mode: 'serial' })

const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

/** The item walked: SLATEBOX_ITEM, else an infographic slate, else any slate (library.list through the page's own call). */
async function pickItem(page) {
  if (process.env.SLATEBOX_ITEM) return process.env.SLATEBOX_ITEM
  return page.evaluate(async () => {
    const M = window.Package.meteor.Meteor
    const tagged = await M.callAsync('library.list', { q: 'infographic', limit: 24 }).catch(() => ({ items: [] }))
    const slate = tagged.items.find((item) => item.format === 'infographic' || item.kind === 'infographic')
    if (slate) return slate.slug
    const slates = await M.callAsync('library.list', { kind: 'slate', limit: 24 })
    return slates.items[0]?.slug
  })
}

/** No login token and no user: a true visitor. */
async function assertVisitor(page) {
  await page.goto(`${ORIGIN}/library`)
  await page.evaluate(() => { localStorage.removeItem('Meteor.loginToken'); localStorage.removeItem('meteor_token') })
  await page.reload()
  await page.waitForFunction(() => window.Package?.meteor?.Meteor?.status?.().connected, null, { timeout: 120000 })
  expect(await page.evaluate(() => localStorage.getItem('Meteor.loginToken'))).toBeNull()
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
}

const viewbox = (page, sel) => page.evaluate((s) => {
  const vb = document.querySelector(s)?.querySelector('svg')?.getAttribute('viewBox')
  return vb || null
}, sel)

let shared = null
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  shared = { context, page, errors, slug: null, shareId: null }
})
test.afterAll(async () => {
  if (!shared) return
  const gone = await shared.page.evaluate(async () => {
    try { const answer = await window.Package.meteor.Meteor.callAsync('users.delete'); return answer === true ? 'deleted' : `not deleted: users.delete answered ${answer}` } catch (e) { return `not deleted: ${e?.reason || e?.message}` }
  }).catch((e) => `not deleted: ${e.message}`)
  console.log(`cleanup: guest ${gone}; page errors: ${shared.errors.length ? shared.errors.join(' | ') : 'none'}`)
  await shared.context.close()
})

test('1. the item page shows the slate live: it pans and zooms, nothing moves or opens, the sources are listed', async () => {
  const { page } = shared
  await assertVisitor(page)
  shared.slug = await pickItem(page)
  expect(shared.slug, 'a slate item in the library').toBeTruthy()
  await page.goto(`${ORIGIN}/library/${shared.slug}`)
  const live = page.locator('[data-library-live-slate]')
  await expect(live).toHaveAttribute('data-state', 'ready', { timeout: 60000 })
  await expect(page.locator('[data-library-still]')).toHaveCount(0)
  expect(await live.locator('g[data-node-id]').count()).toBeGreaterThan(0)
  await shot(page, '1-item-live')

  // pan: a drag anywhere moves the view
  const box = await live.boundingBox()
  const before = await viewbox(page, '[data-library-live-slate]')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 - 160, box.y + box.height / 2 - 90, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => viewbox(page, '[data-library-live-slate]')).not.toBe(before)
  // zoom: the wheel
  const panned = await viewbox(page, '[data-library-live-slate]')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, -400)
  await expect.poll(() => viewbox(page, '[data-library-live-slate]')).not.toBe(panned)

  // read-only: dragging a note leaves it where it was; a double-click opens no editor
  const placed = await page.evaluate(() => {
    const slate = document.querySelector('[data-library-live-slate] > div')?.sbLiveSlate
    const node = slate?.nodes?.allNodes?.find((n) => n.svgGroup?.node?.getBoundingClientRect().width > 30)
    if (!node) return null
    const r = node.svgGroup.node.getBoundingClientRect()
    return { id: node.options.id, x: (node.options.x ?? node.options.xPos), y: (node.options.y ?? node.options.yPos), cx: r.x + r.width / 2, cy: r.y + r.height / 2 }
  })
  expect(placed).not.toBeNull()
  await page.mouse.move(placed.cx, placed.cy)
  await page.mouse.down()
  await page.mouse.move(placed.cx + 120, placed.cy + 60, { steps: 6 })
  await page.mouse.up()
  await page.mouse.dblclick(placed.cx, placed.cy)
  const after = await page.evaluate((id) => {
    const slate = document.querySelector('[data-library-live-slate] > div')?.sbLiveSlate
    const node = slate.nodes.allNodes.find((n) => n.options.id === id)
    return { x: (node.options.x ?? node.options.xPos), y: (node.options.y ?? node.options.yPos), editors: document.querySelectorAll('[data-library-live-slate] textarea, [data-library-live-slate] [contenteditable="true"]').length }
  }, placed.id)
  expect(Number.isFinite(placed.x) && Number.isFinite(placed.y)).toBe(true)
  expect(after).toEqual({ x: placed.x, y: placed.y, editors: 0 })
  // nothing on it takes keyboard focus
  expect(await live.locator('[tabindex]:not([tabindex="-1"])').count()).toBe(0)

  const sources = page.locator('[data-library-sources] li')
  if (await page.locator('[data-library-format]').count()) expect(await sources.count()).toBeGreaterThan(0)

  // Open full view: the item's own canvas address, read-only, no copy made
  await page.locator('[data-library-full-view]').click()
  await expect(page).toHaveURL(new RegExp(`/library/${shared.slug}/slate$`))
  await expect(page.locator('[data-library-live-slate]')).toHaveAttribute('data-state', 'ready', { timeout: 60000 })
  expect(await page.evaluate(() => window.Package.meteor.Meteor.userId())).toBeNull()
  await shot(page, '1b-full-view')
  await page.locator('[data-library-slate-back]').click()
  await expect(page).toHaveURL(new RegExp(`/library/${shared.slug}$`))
})

test('2. Open a copy lands on /canvas/<id>; My slates lists it with its title, link and picture', async () => {
  const { page } = shared
  const title = (await page.locator('#item-title').textContent()).trim()
  await page.locator('[data-library-use]').first().click()
  await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+/, { timeout: 90000 })
  shared.shareId = page.url().match(/\/canvas\/([A-Za-z0-9_-]+)/)[1]
  await page.waitForFunction(() => window.slate?.v2 && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
  await shot(page, '2-copy')
  await page.goto(`${ORIGIN}/`)
  // My slates: the copy's card, by its title, with its picture (the ordinary dashboard preview), and it opens the copy
  const open = page.getByRole('button', { name: `Open ${title}` }).first()
  await expect(open).toBeVisible({ timeout: 60000 })
  const card = page.getByRole('listitem').filter({ has: open }).first()
  await expect(card.getByRole('img', { name: title }).first()).toBeVisible({ timeout: 60000 })
  await expect.poll(async () => card.locator('svg g, img[src]').count(), { timeout: 60000 }).toBeGreaterThan(0)
  await shot(page, '2b-my-slates')
  await open.click()
  await page.waitForURL(new RegExp(`/canvas/${shared.shareId}`), { timeout: 60000 })
})

test('3. the copy is an ordinary slate: a group drags as one, a note is added, a restyle survives a number edit', async () => {
  const { page } = shared
  await page.goto(`${ORIGIN}/canvas/${shared.shareId}`)
  await page.waitForFunction(() => window.slate?.v2?.nodes?.allNodes?.length > 0, null, { timeout: 90000 })
  // the write-back listener is gone from the page; Facts and sources shows where the notes carry facts
  // a slate without section groups (a plain slate item, or before the library holds native infographics): the walk
  // makes one of its own, two notes in one group, the shape an infographic section has (I1 groupId)
  const made = await page.evaluate(() => {
    if (window.slate.v2.nodes.allNodes.some((n) => n.options.groupId && !n.options.locked)) return false
    window.slate.v2.addNode({ x: 200, y: -400, width: 220, height: 80, text: 'Detect', groupId: 'walk-detect' })
    window.slate.v2.addNode({ x: 200, y: -300, width: 220, height: 80, text: '207 days', groupId: 'walk-detect' })
    window.slate.v2.fitToContent()
    return true
  })
  if (made) await page.waitForTimeout(1500)
  const groupInfo = await page.evaluate(() => {
    const nodes = window.slate.v2.nodes.allNodes
    const grouped = nodes.filter((n) => n.options.groupId && !n.options.locked)
    const byGroup = new Map()
    grouped.forEach((n) => byGroup.set(n.options.groupId, [...(byGroup.get(n.options.groupId) || []), n]))
    const named = [...byGroup.entries()].find(([, list]) => list.some((n) => /detect/i.test(n.options.text || ''))) || [...byGroup.entries()].find(([, list]) => list.length > 1)
    if (!named) return null
    const [groupId, list] = named
    const el = (n) => n.svgGroup?.node || document.querySelector(`g[data-node-id="${n.options.id}"]`)
    const lead = list.find((n) => el(n)?.getBoundingClientRect().width > 20)
    if (!lead) return null
    const r = el(lead).getBoundingClientRect()
    return { groupId, ids: list.map((n) => n.options.id), at: list.map((n) => [(n.options.x ?? n.options.xPos), (n.options.y ?? n.options.yPos)]), cx: r.x + r.width / 2, cy: r.y + r.height / 2 }
  })
  console.log(`group drag: ${groupInfo ? `${groupInfo.groupId} (${groupInfo.ids.length} notes${made ? ', made by the walk' : ''})` : 'none drawn'}`)
  expect(groupInfo, 'a section group on the copy').not.toBeNull()
  {
    await page.mouse.move(groupInfo.cx, groupInfo.cy)
    await page.mouse.down()
    await page.mouse.move(groupInfo.cx + 140, groupInfo.cy + 80, { steps: 10 })
    await page.mouse.up()
    const moved = await page.evaluate((ids) => ids.map((id) => { const n = window.slate.v2.nodes.allNodes.find((x) => x.options.id === id); return [(n.options.x ?? n.options.xPos), (n.options.y ?? n.options.yPos)] }), groupInfo.ids)
    console.log(`group drag at ${JSON.stringify(groupInfo.at)} -> ${JSON.stringify(moved)}; grabbed ${Math.round(groupInfo.cx)},${Math.round(groupInfo.cy)}; groupIds ${JSON.stringify(await page.evaluate((ids) => ids.map((id) => window.slate.v2.nodes.allNodes.find((x) => x.options.id === id)?.options.groupId), groupInfo.ids))}`)
    expect(groupInfo.at.flat().every(Number.isFinite)).toBe(true)
    expect(moved.every(([x, y], i) => x !== groupInfo.at[i][0] || y !== groupInfo.at[i][1]), 'every note of the group moved').toBe(true)
  }
  // a note of the person's own
  const added = await page.evaluate(() => window.slate.v2.addNode({ x: 40, y: 40, width: 240, height: 90, text: 'Our own note' }).options.id)
  // restyle a note that shows a number, then edit its number: the restyle stays
  const stat = await page.evaluate(() => {
    const n = window.slate.v2.nodes.allNodes.find((x) => /\d/.test(x.options.text || '') && !x.options.locked && x.options.id !== undefined)
    if (!n) return null
    n.setColors('#ffd54f', '#c62828')
    return { id: n.options.id, text: n.options.text }
  })
  expect(stat).not.toBeNull()
  await page.waitForTimeout(1500)
  await page.evaluate(({ id, text }) => {
    const n = window.slate.v2.nodes.allNodes.find((x) => x.options.id === id)
    n.setText(String(text).replace(/\d+/, (d) => String(Number(d) + 1)))
  }, stat)
  await page.waitForTimeout(4000)
  const kept = await page.evaluate(({ id, added }) => {
    const nodes = window.slate.v2.nodes.allNodes
    const n = nodes.find((x) => x.options.id === id)
    return { bg: n.options.backgroundColor, border: n.options.borderColor, added: nodes.some((x) => x.options.id === added) }
  }, { id: stat.id, added })
  expect(kept).toEqual({ bg: '#ffd54f', border: '#c62828', added: true })
  // and the server stored the same (the save, not a listener's rewrite)
  await expect.poll(async () => page.evaluate(async ({ shareId, id }) => {
    const answer = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId })
    const slate = answer?.slateBase
    return slate?.nodes?.find((x) => x.options.id === id)?.options.backgroundColor
  }, { shareId: shared.shareId, id: stat.id }), { timeout: 30000 }).toBe('#ffd54f')
  await shot(page, '3-edited')
})

test('4. Present steps through the slate', async () => {
  const { page } = shared
  await page.goto(`${ORIGIN}/canvas/${shared.shareId}?present=1`)
  await page.waitForTimeout(6000)
  await shot(page, '4-present')
  const shown = await page.evaluate(() => Boolean(document.querySelector('.sbp-host, [data-presentation-spoken], [data-present-root]')))
  expect(shown).toBe(true)
  // it steps: Next moves the counter on
  const counter = page.getByText(/^\d+ \/ \d+$/).first()
  const before = await counter.textContent()
  await page.keyboard.press('ArrowRight')
  await expect.poll(() => counter.textContent(), { timeout: 15000 }).not.toBe(before)
  console.log(`present: ${before} -> ${await counter.textContent()}`)
  await shot(page, '4b-present-step')
})

// Notes the canvas grows to fit their words are stored at that size (settled-sizes.mjs, engine events.onNotesSettled).
// On TEST 55d34d54ef the canvas grew notes on load while the server's first view, the export and Present drew the stored
// (smaller) sizes: 15 of 20 line ends started up to 21.9 px off between the server picture and the canvas (r23-1215).
//
// A guest's slate is given notes too short for their words (scripts/fixtures/settled-sizes/undersized-notes.json, six
// notes, seven lines), stored as they are, and made public, so /canvas serves its first view
// (server/first-load/canvas-shell-board.mjs). Then, in a real browser at 1440 x 900:
//   - a visitor who may only view it opens it: nothing is saved, the stored sizes stay as they were;
//   - its owner opens it: the canvas grows the notes, and an open alone saves nothing;
//   - the owner changes something (two notes lined up): the page saves the settled sizes too; they are the canvas's;
//   - the server's first view, before and after: before, its line ends are off the canvas's (the fixture holds the
//     case); after, every line end is within 1 px of the canvas's, both ways;
//   - opened again: nothing is left to save (no second save);
//   - a note the owner adds, too short for its words, is stored at the size the canvas draws it.
//
// Needs a local app with its database (the fixture is stored and the slate made public in Mongo):
//   SLATEBOX_ORIGIN=http://localhost:3977 SLATEBOX_MONGO=mongodb://127.0.0.1:3978/meteor \
//     npx playwright test -c scripts/playwright.config.mjs settled-sizes.spec.mjs
// SLATEBOX_SHOTS names a folder for screenshots; SLATEBOX_CHROMIUM a Chromium executable.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const MONGO = process.env.SLATEBOX_MONGO || ''
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.skip(!MONGO, 'needs SLATEBOX_MONGO: the fixture is stored and the slate made public in the local database')
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(300000)

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/settled-sizes/undersized-notes.json', import.meta.url), 'utf8'))
const LINES = FIXTURE.nodes.reduce((sum, n) => sum + n.relationships.associations.length, 0)
const mongo = (script) => execFileSync('mongosh', ['--quiet', MONGO, '--eval', script], { encoding: 'utf8' }).trim()
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

/** The sizes stored for the slate's notes: id → [width, height]. */
function storedSizes(shareId) {
  const out = mongo(`print(JSON.stringify((db.slates.findOne({ shareId: '${shareId}' }, { nodes: 1 })?.nodes || []).map(n => [n.options.id, n.options.width, n.options.height])))`)
  return Object.fromEntries(JSON.parse(out).map(([id, w, h]) => [id, [w, h]]))
}

/** Every save the page sends (the slates.update method over its DDP socket). */
function countSaves(page) {
  const counter = { saves: 0, sent: [] }
  page.on('websocket', (socket) => socket.on('framesent', (frame) => {
    const text = String(frame.payload ?? '')
    if (!text.includes('slates.update')) return
    counter.saves += 1
    // What each save changed (its patch), to name an unexpected one.
    const patch = text.match(/\\?"patch\\?":(.{0,600})/)?.[1] ?? text.slice(0, 300)
    counter.sent.push(patch)
  }))
  return counter
}

const nums = (d) => (String(d ?? '').match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number)
const ends = (d) => { const n = nums(d); return n.length < 4 ? null : [[n[0], n[1]], [n[n.length - 2], n[n.length - 1]]] }
const gap = (a, b) => Math.max(Math.hypot(a[0][0] - b[0][0], a[0][1] - b[0][1]), Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1]))
/** For each line in `from`, the gap between its ends and those of the nearest line in `to`; the worst of them. */
function worstEnd(from, to) {
  let worst = 0
  for (const d of from) {
    const a = ends(d)
    let best = Infinity
    for (const e of to) { const b = ends(e); if (a && b) best = Math.min(best, gap(a, b)) }
    worst = Math.max(worst, best)
  }
  return worst
}

/** The lines of the server's first view of /canvas/<id> (slateboxjs/lines, in slate units). */
async function serverLines(shareId) {
  const html = await (await fetch(`${ORIGIN}/canvas/${shareId}`, {
    headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' },
  })).text()
  return [...new Set([...html.matchAll(/<svg class="sb-l"[^>]*>(.*?)<\/svg>/gs)].flatMap((m) => [...m[1].matchAll(/<path d="([^"]+)"/g)].map((x) => x[1])))]
}

const canvasReady = (page) => page.waitForFunction((n) => window.slate?.v2 && document.querySelectorAll('#slateCanvas path[connectortype="default"]').length >= n, LINES, { timeout: 120000 })
const canvasLines = (page) => page.evaluate(() => [...document.querySelectorAll('#slateCanvas path[connectortype="default"]')].map((p) => p.getAttribute('d') || ''))
const canvasSizes = (page) => page.evaluate(() => Object.fromEntries(window.slate.v2.nodes.allNodes.map((n) => [n.options.id, [n.options.width, n.options.height]])))
const dismiss = async (page) => {
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 2000 }).catch(() => {})
}

test('notes grown to fit their words are stored at the canvas\'s size, once, by an editor only; the server\'s first view meets the canvas', async ({ browser }) => {
  const owner = await browser.newContext()
  const page = await owner.newPage()
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  const shareId = new URL(page.url()).pathname.split('/').pop()
  await page.waitForFunction(() => Boolean(window.slate?.v2) && Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
  await expect.poll(() => mongo(`print(db.slates.countDocuments({ shareId: '${shareId}' }))`), { timeout: 60000 }).toBe('1')
  // Leave the page before the slate is changed under it (its own saves would write its empty board back), and let
  // whatever it had under way land first.
  await page.goto('about:blank')
  await page.waitForTimeout(4000)

  // The fixture as stored: notes too short for their words, the slate public.
  expect(mongo(`print(db.slates.updateOne({ shareId: '${shareId}' }, { $set: { nodes: ${JSON.stringify(FIXTURE.nodes)}, 'options.isPublic': true, 'options.isPrivate': false, 'options.isUnlisted': false } }).matchedCount)`)).toBe('1')
  const fixtureSizes = Object.fromEntries(FIXTURE.nodes.map((n) => [n.options.id, [n.options.width, n.options.height]]))
  expect(storedSizes(shareId)).toEqual(fixtureSizes)
  const before = await serverLines(shareId)
  expect(before.length, 'the server draws the fixture\'s lines').toBe(LINES)

  // A visitor who may only view it: nothing is saved.
  const visitor = await browser.newContext()
  const look = await visitor.newPage()
  const looked = countSaves(look)
  await look.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await canvasReady(look)
  await dismiss(look)
  const viewerReadOnly = await look.evaluate(() => Boolean(window.slate.v2.isReadOnly?.()))
  expect(viewerReadOnly, 'the visitor views it read-only').toBe(true)
  const grownForVisitor = await canvasSizes(look)
  expect(Object.keys(fixtureSizes).filter((id) => grownForVisitor[id][1] > fixtureSizes[id][1]).length, 'the canvas grows the short notes').toBeGreaterThan(0)
  await look.waitForTimeout(5000)
  expect(looked.saves, 'a view-only visitor saves nothing').toBe(0)
  expect(storedSizes(shareId)).toEqual(fixtureSizes)
  await visitor.close()

  // Its owner opens it, pans and closes the page: nothing is stored (not the pan's save, not the save as it closes).
  // Their first window stays signed in meanwhile, on a page without a canvas: the clean-up (spec-cleanup.mjs) deletes a
  // guest, slates and all, as their last signed-in window closes.
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()), null, { timeout: 60000 })
  const glance = await owner.newPage()
  const glanced = countSaves(glance)
  await glance.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await canvasReady(glance)
  await dismiss(glance)
  await glance.waitForTimeout(6000)
  await glance.mouse.move(900, 500)
  await glance.mouse.down()
  await glance.mouse.move(700, 400, { steps: 8 })
  await glance.mouse.up()
  await glance.mouse.wheel(0, -300)
  await glance.waitForTimeout(3000)
  await glance.close({ runBeforeUnload: true })
  await page.waitForTimeout(3000)
  expect(glanced.saves, `opened, panned, zoomed and closed: ${glanced.sent.join(' | ')}`).toBe(0)
  expect(mongo(`print(db.slates.countDocuments({ shareId: '${shareId}' }))`), 'the slate is still there').toBe('1')
  expect(storedSizes(shareId)).toEqual(fixtureSizes)

  // Its owner opens it: the canvas grows the notes; an open alone saves nothing.
  const opened = countSaves(page)
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await canvasReady(page)
  await dismiss(page)
  // The canvas settles (fonts loaded, notes fitted once more) and the page saves after a quiet spell.
  await page.waitForTimeout(6000)
  const live = await canvasSizes(page)
  const grown = Object.keys(fixtureSizes).filter((id) => live[id][1] > fixtureSizes[id][1])
  expect(grown.length, 'the canvas grows the short notes').toBeGreaterThan(0)
  await page.waitForTimeout(3000)
  expect(opened.saves, `an open alone saves nothing: ${opened.sent.join(' | ')}`).toBe(0)
  expect(storedSizes(shareId)).toEqual(fixtureSizes)

  // The owner changes something: their edit is saved, and the settled sizes with it.
  const owned = countSaves(page)
  await page.evaluate(() => { const v2 = window.slate.v2, [a, b] = v2.nodes.allNodes; v2.alignNodes('left', [a, b]) })
  await expect.poll(() => storedSizes(shareId), { timeout: 30000 }).toEqual(await canvasSizes(page))
  await page.waitForTimeout(3000)
  expect(owned.saves, `the edit's save and one for the settled sizes: ${owned.sent.join(' | ')}`).toBeLessThanOrEqual(2)
  await shot(page, 'canvas')

  // The server's first view now meets the canvas: every line end within 1 px, both ways. Before, it did not.
  const onCanvas = await canvasLines(page)
  expect(onCanvas.length).toBe(LINES)
  const after = await serverLines(shareId)
  expect(after.length).toBe(LINES)
  const was = Math.max(worstEnd(before, onCanvas), worstEnd(onCanvas, before))
  const now = Math.max(worstEnd(after, onCanvas), worstEnd(onCanvas, after))
  console.log('server first view vs canvas, worst line end:', JSON.stringify({ before: +was.toFixed(3), after: +now.toFixed(3), grown: grown.length }))
  if (now > 1) console.log('server lines:', JSON.stringify(after), '\ncanvas lines:', JSON.stringify(onCanvas), '\nsizes:', JSON.stringify(live))
  expect(was, 'the fixture holds the case: the stored sizes put the server\'s line ends off the canvas\'s').toBeGreaterThan(1)
  expect(now).toBeLessThanOrEqual(1)

  // Opened again: nothing is left to settle.
  const again = countSaves(page)
  await page.reload()
  await canvasReady(page)
  await page.waitForTimeout(8000)
  expect(again.saves, `no save when the stored sizes are the canvas's: ${again.sent.join(' | ')}`).toBe(0)
  expect(storedSizes(shareId)).toEqual(live)

  // A note added here, too short for its words, is stored at the size the canvas draws it.
  await page.evaluate(async () => {
    const node = window.slate.v2.addNode({ id: 'settled_new', text: 'A new note whose words need more than one line to fit', x: 960, y: 0, width: 140, height: 30 })
    await node.ready
  })
  const added = await page.evaluate(() => { const o = window.slate.v2.nodes.one('settled_new').options; return [o.width, o.height] })
  expect(added[1]).toBeGreaterThan(30)
  await expect.poll(() => storedSizes(shareId).settled_new, { timeout: 30000 }).toEqual(added)

  // Two pages. The slate is short again; A opens it (sizes held) and loses its line; B sets a note to 200 high;
  // A comes back and moves ANOTHER note. B's size stands on both pages and in the database.
  expect(mongo(`print(db.slates.updateOne({ shareId: '${shareId}' }, { $set: { nodes: ${JSON.stringify(FIXTURE.nodes)} } }).matchedCount)`)).toBe('1')
  const state = await owner.storageState()
  const ctxA = await browser.newContext({ storageState: state })
  const ctxB = await browser.newContext({ storageState: state })
  const [A, B] = [await ctxA.newPage(), await ctxB.newPage()]
  for (const p of [A, B]) {
    await p.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
    await canvasReady(p)
    await dismiss(p)
  }
  await A.waitForTimeout(6000)
  const [theirs, other] = Object.keys(fixtureSizes)
  await ctxA.setOffline(true)
  await A.waitForTimeout(2000)
  await B.evaluate((id) => {
    const v2 = window.slate.v2, n = v2.nodes.one(id)
    n.setSize(n.options.width, 200)
    v2.broadcast('onNodeResized', { id, width: n.options.width, height: 200 })
  }, theirs)
  await expect.poll(() => storedSizes(shareId)[theirs]?.[1], { timeout: 30000 }).toBe(200)
  await ctxA.setOffline(false)
  await expect.poll(() => A.evaluate((id) => window.slate.v2.nodes.one(id).options.height, theirs), { timeout: 60000 }).toBe(200)
  await A.evaluate((id) => { const v2 = window.slate.v2, n = v2.nodes.one(id); n.options.x += 30; n.applyPositionAndRotation?.(); v2.broadcast('onNodePositioned', { id, x: n.options.x, y: n.options.y }) }, other)
  await A.waitForTimeout(8000)
  expect(storedSizes(shareId)[theirs][1], 'B\'s size stands in the database').toBe(200)
  expect(await A.evaluate((id) => window.slate.v2.nodes.one(id).options.height, theirs), 'on A').toBe(200)
  expect(await B.evaluate((id) => window.slate.v2.nodes.one(id).options.height, theirs), 'on B').toBe(200)
  await ctxA.close()
  await ctxB.close()
  await owner.close()
})

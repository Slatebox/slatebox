// Lines in Present (owner 2026-12-02, the Living architecture's Containers view in present mode: "connecting lines
// still move over the top of nodes and should go under"). A fresh guest's slate takes the Containers view
// (scripts/fixtures/present-lines/containers-slate.json: two boundaries, parts each with its icon note in its group,
// twelve labelled lines), then in a real browser, at 1440 x 900:
//   - on the canvas, in Present (the live stage the deck plays on) and in the slate's SVG export (what the presenter
//     plays over for a board or a slate of one or two notes, and what a published presentation keeps), it counts the
//     lines painted above a note that is not a frame (a boundary), and the line segments that pass through a note
//     that is not one of their ends (or an end's own icon). Both must be 0 everywhere.
//   - the Present stage draws the very paths the canvas draws.
//
// Against a deployed app (fresh guests, marked as probes; the user agent stays the browser's own):
//   SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c scripts/playwright.config.mjs present-lines.spec.mjs
// SLATEBOX_SHOTS names a folder for the screenshots; SLATEBOX_CHROMIUM a Chromium executable.
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
test.use({ viewport: { width: 1440, height: 900 }, ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(300000)

const FIXTURE = readFileSync(new URL('./fixtures/present-lines/containers-slate.json', import.meta.url), 'utf8')
const shot = (page, name) => (SHOTS ? page.screenshot({ path: join(SHOTS, `${name}.png`) }) : null)

/**
 * In the page: for the svg holding a slate's notes and lines, the lines painted above a note that is not a frame
 * (slateboxjs core/lineLayer.ts: a note holding a later note that is not its own unlinked same-group decoration),
 * and the lines passing through a note that is not one of their ends, not a frame and not an icon on a box.
 * `boxes`: note id → { x, y, width, height, groupId } in the svg's user units.
 */
function measureLines([svgSelector, boxes]) {
  const svg = typeof svgSelector === 'string' ? document.querySelector(svgSelector) : svgSelector
  if (!svg) return null
  const groups = [...svg.querySelectorAll('g[data-node-id]')].filter((g) => !g.parentElement.closest('g[data-node-id]'))
  const lines = [...svg.querySelectorAll('path[data-source-node-id]')].filter((p) => p.getAttribute('connectortype') !== 'hitarea')
  const linked = new Set(lines.flatMap((l) => [l.getAttribute('data-source-node-id'), l.getAttribute('data-target-node-id')]))
  const notes = groups.map((g) => ({ id: g.getAttribute('data-node-id'), el: g, ...(boxes[g.getAttribute('data-node-id')] || {}) })).filter((n) => n.width > 0 && n.height > 0)
  const deco = (o, i) => o.groupId && i.groupId === o.groupId && !linked.has(i.id)
  const inside = (o, i) => o.x <= i.x && o.y <= i.y && o.x + o.width >= i.x + i.width && o.y + o.height >= i.y + i.height
  const holds = (o, i) => o !== i && !deco(o, i) && o.width * o.height > i.width * i.height && inside(o, i)
  const frame = new Set()
  notes.forEach((n, k) => { if (notes.slice(k + 1).some((m) => holds(n, m))) frame.add(n.id) })
  const isIcon = (n) => notes.some((o) => o !== n && deco(o, n) && inside(o, n))
  const toUser = svg.getScreenCTM().inverse()
  const over = [], through = []
  for (const l of lines) {
    const s = l.getAttribute('data-source-node-id'), t = l.getAttribute('data-target-node-id')
    for (const n of notes) {
      if (frame.has(n.id) || isIcon(n)) continue
      if (n.el.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING) over.push(`${s}->${t} over ${n.id}`)
    }
    // the drawn path, sampled every 2 units, in the svg's user units
    const m = toUser.multiply(l.getScreenCTM())
    const len = l.getTotalLength()
    const pts = []
    for (let d = 0; d <= len; d += 2) { const p = l.getPointAtLength(d); pts.push(new DOMPoint(p.x, p.y).matrixTransform(m)) }
    for (const n of notes) {
      if (n.id === s || n.id === t || frame.has(n.id) || isIcon(n)) continue
      if (pts.some((p) => p.x > n.x + 3 && p.x < n.x + n.width - 3 && p.y > n.y + 3 && p.y < n.y + n.height - 3)) through.push(`${s}->${t} through ${n.id}`)
    }
  }
  const paths = Object.fromEntries(lines.map((l) => [l.getAttribute('data-connection-id'), l.getAttribute('d')]))
  return { notes: notes.length, frames: frame.size, lines: lines.length, over, through, paths }
}

const boxesOf = (page, expr) => page.evaluate((expr) => {
  // eslint-disable-next-line no-new-func
  const slate = new Function(`return (${expr})`)()
  const out = {}
  for (const n of slate?.nodes?.allNodes ?? []) { const o = n.options; out[o.id] = { x: o.x, y: o.y, width: o.width, height: o.height, groupId: o.groupId } }
  return out
}, expr)

test('Present draws the lines as the canvas does: under the notes, around the boxes, the same paths', async ({ page }) => {
  // A fresh guest's empty slate takes the Containers view as one step of its own (the way a worn style replaces it).
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  const shareId = new URL(page.url()).pathname.split('/').pop()
  await page.waitForFunction(() => Boolean(window.slate?.v2?.ownStep) && Boolean(window.Meteor?.userId()), null, { timeout: 90000 })
  console.log('guest:', await page.evaluate(() => window.Meteor.userId()))
  await page.evaluate(async (snapshot) => {
    const engine = window.slate.v2
    const json = JSON.parse(snapshot)
    // the slate's own settings (its id, its owner's choices), with the view's name and background
    json.options = { ...JSON.parse(engine.exportJSON()).options, ...json.options, name: 'Containers: Slatebox' }
    const replaced = JSON.stringify(json)
    await engine.ownStep(() => engine.invoker.onSlateReplaced({ type: 'onSlateReplaced', data: { snapshot: replaced } }))
    engine.broadcast?.('onSlateReplaced', { action: 'style', snapshot: replaced })
  }, FIXTURE)
  const held = () => page.evaluate((key) => window.Meteor.callAsync('slates.open', { shareId: key }).then((v) => v?.slateBase?.nodes?.length ?? 0), shareId)
  await expect.poll(held, { timeout: 60000 }).toBe(JSON.parse(FIXTURE).nodes.length)

  // The canvas, opened fresh.
  await page.goto(`${ORIGIN}/canvas/${shareId}?probe=1`)
  await page.waitForFunction(() => document.querySelectorAll('svg path[data-source-node-id]').length >= 12 && window.slate?.v2, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await page.getByRole('button', { name: 'Close conversation' }).click({ timeout: 3000 }).catch(() => {})
  await page.waitForTimeout(2500)
  await shot(page, 'canvas')
  const canvasBoxes = await boxesOf(page, 'window.slate.v2')
  const canvas = await page.evaluate(measureLines, ['#slateCanvas svg', canvasBoxes])
  expect(canvas.lines).toBe(12)
  expect(canvas.over).toEqual([])
  expect(canvas.through).toEqual([])

  // The slate's SVG export (the presenter's picture for a board or a tiny slate; a published presentation keeps it).
  const exported = await page.evaluate((boxes) => {
    const holder = document.createElement('div')
    holder.style.cssText = 'position:fixed;left:0;top:0;width:1440px;height:900px;background:#fff;z-index:99999'
    holder.innerHTML = window.slate.v2.svg({}).replace(/^<\?xml[^>]*>\s*/, '')
    const svg = holder.querySelector('svg')
    svg.setAttribute('width', '1440')
    svg.setAttribute('height', '900')
    document.body.appendChild(holder)
    return true
  }, canvasBoxes)
  expect(exported).toBe(true)
  await shot(page, 'export')
  const exportResult = await page.evaluate(measureLines, ['body > div:last-child > svg', canvasBoxes])
  expect(exportResult.lines).toBe(12)
  expect(exportResult.over).toEqual([])
  expect(exportResult.through).toEqual([])

  // Present.
  await page.goto(`${ORIGIN}/canvas/${shareId}?present=1&probe=1`)
  await page.waitForFunction(() => document.querySelector('.sbp-host svg path[data-source-node-id], .sb-presentation-camera svg path[data-source-node-id]'), null, { timeout: 90000 })
  await page.waitForTimeout(5000)
  await shot(page, 'present')
  const present = await page.evaluate(() => {
    const host = document.querySelector('.sbp-host')
    const slate = host ? host.sbpSlate : window.slate?.v2
    const boxes = {}
    for (const n of slate?.nodes?.allNodes ?? []) { const o = n.options; boxes[o.id] = { x: o.x, y: o.y, width: o.width, height: o.height, groupId: o.groupId } }
    return { mode: host ? 'live stage' : 'svg', boxes, selector: host ? '.sbp-host svg' : '.sb-presentation-camera svg' }
  })
  const presented = await page.evaluate(measureLines, [present.selector, present.boxes])
  console.log('present:', present.mode, JSON.stringify({ lines: presented.lines, over: presented.over.length, through: presented.through.length }))
  expect(presented.lines).toBe(12)
  expect(presented.over).toEqual([])
  expect(presented.through).toEqual([])
  // the stage draws the canvas's paths
  const numbers = (d) => (String(d ?? '').match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number)
  for (const [id, d] of Object.entries(canvas.paths)) {
    const a = numbers(d), b = numbers(presented.paths[id])
    expect(b.length, id).toBe(a.length)
    expect(Math.max(0, ...a.map((v, i) => Math.abs(v - b[i]))), `${id}: canvas ${d} | stage ${presented.paths[id]}`).toBeLessThan(1)
  }
})

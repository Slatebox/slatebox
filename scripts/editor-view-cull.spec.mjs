// The editor's view cull in the app, flag ON (perf/editor-viewcull-flag, 2026-12-06): a guest's 400-note slate in the
// editor at 1440 with the cull in its editor mode (Meteor.settings.public.editorViewCull, or this browser's override
// localStorage slatebox:editorViewCull = '1', which this spec sets). Each editing path checked with notes set aside:
// a mouse drag of a note whose line runs to a set-aside note, rotate and resize by the handles, a line drawn from a plug
// to a note, a marquee, export (SVG and PNG through the engine's export, as the Export panel calls it), Tab, undo and
// redo, a collaborator's edit (a second tab), and an agent's edit (a token's slates.applyOperations, shown as
// suggestions and kept). After each: every note in the view is laid out, and lines to set-aside notes end where they
// end with every note laid out. SLATEBOX_EDITOR_CULL=off runs the same steps with the override '0' (the flag off: the
// editor must not cull at all).
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs editor-view-cull.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own Chromium).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const ON = process.env.SLATEBOX_EDITOR_CULL !== 'off'
if (process.env.SLATEBOX_CHROMIUM) test.use({ launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } })
test.use({ viewport: { width: 1440, height: 900 } })
test.describe.configure({ mode: 'serial' })
test.setTimeout(420000)

const CULLED = 'data-sb-culled'
const N = 400, COLS = 25, GX = 300, GY = 180, W = 160, H = 80
const P = (u) => u + (u.includes('?') ? '&' : '?') + 'probe=1'
let context = null
let page = null
let shareId = null

const stored = (p, id) => p.evaluate(async (id) => {
  const found = await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: id }).catch(() => null)
  return found?.slateBase?.nodes ?? []
}, id)

async function canvasReady(p) {
  await p.waitForFunction(() => window.slate?.v2?.addNode && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 120000 })
  await p.getByRole('button', { name: 'Got it' }).click({ timeout: 3000 }).catch(() => {})
}

async function cullReady(p) {
  await p.waitForFunction((n) => (window.slate?.v2?.nodes?.allNodes?.length || 0) >= n, N, { timeout: 120000 })
  // (A slate opens fitted to the view, every note in it: nothing is set aside until the view comes closer.)
  if (ON) await p.waitForFunction(() => window.slate.v2.viewCull.enabled(), null, { timeout: 30000 })
  else await p.waitForTimeout(1500)
}

/** Look at the note grid's top left corner, at zoom 1 (the canvas element's own size). */
async function home(p) {
  await p.evaluate(() => {
    const v2 = window.slate.v2
    const r = v2.canvas.node.getBoundingClientRect()
    v2.canvas.viewbox(-40, -40, r.width, r.height)
  })
  await p.waitForTimeout(400)
}

const culledIds = (p) => p.evaluate((C) =>
  Array.from(document.querySelectorAll(`#slateCanvas [data-node-id][${C}]`)).map((g) => g.getAttribute('data-node-id')), CULLED)

const viewWhole = (p) => p.evaluate((C) => {
  const v2 = window.slate.v2
  const vb = v2.canvas.viewbox()
  const bad = []
  for (const n of v2.nodes.allNodes) {
    const o = n.options
    if (!(o.x < vb.x + vb.width && o.x + o.width > vb.x && o.y < vb.y + vb.height && o.y + o.height > vb.y)) continue
    const g = n.svgGroup?.node
    if (!g || g.hasAttribute(C) || !(g.getBoundingClientRect().width > 0)) bad.push(o.id)
  }
  return bad
}, CULLED)

const lineEnd = (p, a, b) => p.evaluate(([a, b]) => {
  const el = document.querySelector(`#slateCanvas [data-source-node-id="${a}"][data-target-node-id="${b}"]`)
  const path = el?.matches?.('path[connectortype="default"]') ? el : el?.querySelector?.('path[connectortype="default"]')
  const nums = (path?.getAttribute('d') || '').match(/-?\d+(\.\d+)?(e-?\d+)?/g)?.map(Number) ?? []
  return { x: nums[nums.length - 2], y: nums[nums.length - 1] }
}, [a, b])

/** The largest gap between the lines' ends as drawn now and drawn again with every note laid out (cull off). */
async function gapToLaidOut(p, pairs) {
  const before = []
  for (const [a, b] of pairs) before.push(await lineEnd(p, a, b))
  const after = await p.evaluate(async (pairs) => {
    const v2 = window.slate.v2
    const was = v2.viewCull.enabled()
    v2.viewCull.disable()
    for (const [a, b] of pairs) { v2.nodes.one(a).svgGroup.fire('dragmove'); v2.nodes.one(b).svgGroup.fire('dragmove') }
    const ends = pairs.map(([a, b]) => {
      const el = document.querySelector(`#slateCanvas [data-source-node-id="${a}"][data-target-node-id="${b}"]`)
      const path = el?.matches?.('path[connectortype="default"]') ? el : el?.querySelector?.('path[connectortype="default"]')
      const nums = (path?.getAttribute('d') || '').match(/-?\d+(\.\d+)?(e-?\d+)?/g)?.map(Number) ?? []
      return { x: nums[nums.length - 2], y: nums[nums.length - 1] }
    })
    if (was) await v2.viewCull.enable({ minNotes: 150, editor: true, keyboard: 'hold' })
    return ends
  }, pairs)
  return Math.max(...after.map((e, i) => Math.hypot(e.x - before[i].x, e.y - before[i].y)))
}

async function grip(p, selector) {
  const handle = p.locator('#slateCanvas').locator(selector).filter({ visible: true }).first()
  await expect(handle).toBeVisible()
  const b = await handle.boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

async function selectNote(p, id) {
  await p.evaluate((id) => { const v2 = window.slate.v2; v2.selectNodes([v2.nodes.one(id)]) }, id)
  await p.waitForTimeout(250)
}

test.beforeAll(async ({ browser }, info) => {
  info.setTimeout(600000)
  context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  await context.addInitScript((on) => { try { localStorage.setItem('slatebox:editorViewCull', on ? '1' : '0') } catch {} }, ON)
  page = await context.newPage()
  // A signed-up person (local or test only), so the agent step can mint a token: a guest cannot.
  await page.goto(P(ORIGIN + '/login'), { timeout: 180000 })
  await page.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 120000 })
  const email = `editor-cull-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}@qa.slatebox.invalid`
  await page.evaluate(({ email, password }) => new Promise((resolve, reject) =>
    window.Accounts.createUser({ email, password, profile: { firstName: 'Probe', lastName: 'Cull' } }, (e) => (e ? reject(e) : resolve()))),
  { email, password: Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
  await page.goto(P(ORIGIN + '/new?empty=1'), { timeout: 180000 })
  await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 120000 })
  await canvasReady(page)
  shareId = new URL(page.url()).pathname.split('/')[2]
  await page.evaluate(async ({ N, COLS, GX, GY, W, H }) => {
    const v2 = window.slate.v2
    for (let i = 0; i < N; i++) {
      v2.addNode({ id: `n${i}`, x: (i % COLS) * GX, y: Math.floor(i / COLS) * GY, width: W, height: H, text: `Note ${i}`, shape: 'rectangle' })
      if (i % 50 === 49) await new Promise((r) => setTimeout(r, 50))
    }
    await new Promise((r) => setTimeout(r, 800))
    const one = (id) => v2.nodes.one(id)
    one('n0').relationships.addAssociation(one('n24'))
    one('n1').relationships.addAssociation(one(`n${N - 1}`))
    one('n26').relationships.addAssociation(one('n27'))
  }, { N, COLS, GX, GY, W, H })
  await expect.poll(async () => (await stored(page, shareId)).length, { timeout: 180000, intervals: [1000] }).toBe(N)
  // A fresh load of the 400-note slate in the editor.
  await page.reload()
  await canvasReady(page)
  await cullReady(page)
  await home(page)
})

test.afterAll(async () => { await context?.close() })

test('the editor culls behind the flag (editor mode), and only behind it', async () => {
  const state = await page.evaluate(() => ({ on: window.slate.v2.viewCull.enabled(), stats: window.slate.v2.viewCull.stats(), held: Array.isArray(window.slate.v2.viewCull.held?.()) }))
  if (!ON) {
    expect(state.on).toBe(false)
    expect(await culledIds(page)).toEqual([])
    return
  }
  expect(state.on).toBe(true)
  expect(state.held).toBe(true)
  expect(state.stats.culled).toBeGreaterThan(250)
  expect(await viewWhole(page)).toEqual([])
})

test('drag: a note whose line runs to a set-aside note, by the mouse', async () => {
  await home(page)
  if (ON) expect(await culledIds(page)).toContain('n24')
  const box = await page.locator('#slateCanvas [data-node-id="n0"]').boundingBox()
  await page.mouse.move(box.x + 40, box.y + 40)
  await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(box.x + 40 + i * 15, box.y + 40 + i * 9)
  await page.mouse.up()
  await page.waitForTimeout(400)
  const x = await page.evaluate(() => window.slate.v2.nodes.one('n0').options.x)
  expect(x).toBeGreaterThan(100)
  expect(await viewWhole(page)).toEqual([])
  expect(await gapToLaidOut(page, [['n0', 'n24']])).toBeLessThan(1)
  await expect.poll(async () => Math.round((await stored(page, shareId)).find((n) => n.options?.id === 'n0')?.options?.xPos ?? -1), { timeout: 20000 }).toBe(Math.round(x))
})

test('rotate and resize by the handles; the line to a set-aside note follows', async () => {
  await home(page)
  await selectNote(page, 'n1')
  const before = await page.evaluate(() => { const o = window.slate.v2.nodes.one('n1').options; return { w: o.width, angle: o.rotate?.rotationAngle || 0 } })
  const node = await page.locator('#slateCanvas [data-node-id="n1"]').boundingBox()
  const c = { x: node.x + node.width / 2, y: node.y + node.height / 2 }
  const rot = await grip(page, '.svg_select_handle_rot circle')
  const r = Math.hypot(rot.x - c.x, rot.y - c.y)
  const a0 = Math.atan2(rot.y - c.y, rot.x - c.x)
  await page.mouse.move(rot.x, rot.y)
  await page.mouse.down()
  for (let k = 1; k <= 8; k++) { const a = a0 + (k * 4 * Math.PI) / 180; await page.mouse.move(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r) }
  await page.mouse.up()
  await page.waitForTimeout(400)
  const angle = await page.evaluate(() => window.slate.v2.nodes.one('n1').options.rotate?.rotationAngle || 0)
  expect(Math.abs(angle - before.angle)).toBeGreaterThan(10)
  await selectNote(page, 'n1')
  const rb = await grip(page, '.svg_select_handle_rb')
  await page.mouse.move(rb.x, rb.y)
  await page.mouse.down()
  for (let k = 1; k <= 8; k++) await page.mouse.move(rb.x + k * 8, rb.y + k * 5)
  await page.mouse.up()
  await page.waitForTimeout(400)
  const w = await page.evaluate(() => window.slate.v2.nodes.one('n1').options.width)
  expect(w).toBeGreaterThan(before.w + 20)
  expect(await viewWhole(page)).toEqual([])
  expect(await gapToLaidOut(page, [['n1', `n${N - 1}`]])).toBeLessThan(1)
})

test('a line drawn from a plug to a note', async () => {
  await home(page)
  await page.locator('#slateCanvas [data-node-id="n52"]').hover()
  await page.waitForTimeout(300)
  await selectNote(page, 'n52')
  const plug = await grip(page, '[data-node-id="n52"] .connection-handle-right, .connection-handle-right')
  const to = await page.locator('#slateCanvas [data-node-id="n54"]').boundingBox()
  await page.mouse.move(plug.x, plug.y)
  await page.mouse.down()
  for (let k = 1; k <= 12; k++) await page.mouse.move(plug.x + ((to.x + to.width / 2 - plug.x) * k) / 12, plug.y + ((to.y + to.height / 2 - plug.y) * k) / 12)
  await page.mouse.up()
  await page.waitForTimeout(500)
  const linked = await page.evaluate(() => Boolean(document.querySelector('#slateCanvas [data-source-node-id="n52"][data-target-node-id="n54"]')))
  expect(linked).toBe(true)
  expect(await viewWhole(page)).toEqual([])
})

test('marquee: a drag over empty canvas selects the notes in it', async () => {
  await home(page)
  await page.evaluate(() => window.slate.v2.selectNodes([]))
  const a = await page.locator('#slateCanvas [data-node-id="n50"]').boundingBox()
  const start = { x: a.x - 30, y: a.y - 40 }
  await page.keyboard.down('Shift')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (let k = 1; k <= 10; k++) await page.mouse.move(start.x + k * 60, start.y + k * 22)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await page.waitForTimeout(300)
  const picked = await page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))
  expect(picked.length).toBeGreaterThan(1)
  expect(await viewWhole(page)).toEqual([])
  await page.evaluate(() => window.slate.v2.selectNodes([]))
})

test('export: SVG and PNG hold every note, with notes set aside', async () => {
  const out = await page.evaluate(async () => {
    const v2 = window.slate.v2
    const svg = typeof v2.exportSVG === 'function' ? v2.exportSVG() : v2.svg()
    // PNG as the Export panel asks for it (the engine's png), with the cull on and then off: the same picture.
    const pixels = async (png) => {
      const url = typeof png === 'string' ? png : URL.createObjectURL(png)
      const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url })
      const c = new OffscreenCanvas(img.width, img.height)
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      return { w: img.width, h: img.height, data: g.getImageData(0, 0, img.width, img.height).data }
    }
    const on = await pixels(await v2.png({ scale: 0.25 }))
    const svgOn = String(svg)
    const was = v2.viewCull.enabled()
    v2.viewCull.disable()
    const off = await pixels(await v2.png({ scale: 0.25 }))
    const svgOff = String(typeof v2.exportSVG === 'function' ? v2.exportSVG() : v2.svg())
    if (was) await v2.viewCull.enable({ minNotes: 150, editor: true, keyboard: 'hold' })
    let differ = 0
    if (on.w === off.w && on.h === off.h) for (let i = 0; i < on.data.length; i += 4) if (Math.abs(on.data[i] - off.data[i]) + Math.abs(on.data[i + 1] - off.data[i + 1]) + Math.abs(on.data[i + 2] - off.data[i + 2]) > 24) differ++
    return { notes: (svgOn.match(/data-node-id="/g) || []).length, culled: svgOn.includes('data-sb-culled'), sameSvg: svgOn === svgOff,
      png: [on.w, on.h, off.w, off.h], differ: differ / Math.max(1, on.w * on.h) }
  })
  expect(out.notes).toBe(N)
  expect(out.culled).toBe(false)
  expect(out.sameSvg).toBe(true)
  expect(out.png[0]).toBeGreaterThan(100)
  expect(out.png.slice(0, 2)).toEqual(out.png.slice(2))
  expect(out.differ).toBeLessThan(0.001)
})

test('Tab: the cull stays on and the next note is laid out and focused', async () => {
  test.skip(!ON, 'flag off: nothing set aside')
  await home(page)
  const pair = await page.evaluate((C) => {
    const gs = Array.from(document.querySelectorAll('#slateCanvas g[data-node-id]'))
    const i = gs.findIndex((g, k) => !g.hasAttribute(C) && gs[k + 1]?.hasAttribute(C))
    return i < 0 ? null : [gs[i].getAttribute('data-node-id'), gs[i + 1].getAttribute('data-node-id')]
  }, CULLED)
  expect(pair).not.toBeNull()
  await page.evaluate((id) => document.querySelector(`#slateCanvas g[data-node-id="${id}"]`).focus(), pair[0])
  await page.keyboard.press('Tab')
  await page.waitForTimeout(200)
  const now = await page.evaluate(() => document.activeElement?.closest?.('[data-node-id]')?.getAttribute('data-node-id'))
  expect(now).toBe(pair[1])
  expect(await page.evaluate(() => window.slate.v2.viewCull.enabled())).toBe(true)
  expect(await culledIds(page)).not.toContain(pair[1])
  await page.evaluate(() => document.activeElement?.blur?.())
})

test('undo and redo of a move into and out of the view', async () => {
  await home(page)
  await page.evaluate(() => { const v2 = window.slate.v2; v2.alignNodes('top', [v2.nodes.one('n100'), v2.nodes.one('n5')]) })
  await page.waitForTimeout(500)
  // n100 (row 4) moved up to row 0, still beside the view; now bring n24 in with a left align.
  await page.evaluate(() => { const v2 = window.slate.v2; v2.alignNodes('left', [v2.nodes.one('n0'), v2.nodes.one('n24')]) })
  await page.waitForTimeout(500)
  expect(await culledIds(page)).not.toContain('n24')
  await page.evaluate(() => window.slate.v2.undo())
  await page.evaluate(() => window.slate.v2.undoRedo?.whenRestored?.())
  await page.waitForTimeout(500)
  if (ON) expect(await culledIds(page)).toContain('n24')
  await page.evaluate(() => window.slate.v2.redo())
  await page.evaluate(() => window.slate.v2.undoRedo?.whenRestored?.())
  await page.waitForTimeout(500)
  expect(await culledIds(page)).not.toContain('n24')
  expect(await viewWhole(page)).toEqual([])
})

test('a collaborator (a second tab) edits and moves a set-aside note', async () => {
  await home(page)
  const other = await context.newPage()
  try {
    await other.goto(P(`${ORIGIN}/canvas/${shareId}`))
    await canvasReady(other)
    await cullReady(other)
    await other.waitForTimeout(1500)
    const far = 'n310'
    if (ON) expect(await culledIds(page)).toContain(far)
    const long = 'A collaborator wrote a much longer label here, long enough to wrap over several lines'
    await other.evaluate(([id, t]) => window.slate.v2.nodes.one(id).setText(t), [far, long])
    await page.waitForFunction(([id, t]) => window.slate.v2.nodes.one(id).options.text === t, [far, long], { timeout: 30000 })
    await page.waitForTimeout(500)
    const fit = (p) => p.evaluate((id) => { const n = window.slate.v2.nodes.one(id); return { lines: n.svgGroup.node.querySelectorAll('tspan').length, h: Math.round(n.options.height) } }, far)
    expect(await fit(page)).toEqual(await fit(other))
    await other.evaluate((id) => { const v2 = window.slate.v2; v2.alignNodes('left', [v2.nodes.one('n0'), v2.nodes.one(id)]); v2.alignNodes('top', [v2.nodes.one('n50'), v2.nodes.one(id)]) }, far)
    await page.bringToFront()
    await page.waitForFunction((id) => { const n = window.slate.v2.nodes.one(id); return n.options.y < 500 }, far, { timeout: 30000 })
    await page.waitForFunction((id) => !window.slate.v2.nodes.one(id).svgGroup.node.hasAttribute('data-sb-culled'), far, { timeout: 5000 })
    expect(await viewWhole(page)).toEqual([])
  } finally {
    await other.close()
  }
})

test("an agent's edit (a token's slates.applyOperations): suggested, kept, drawn", async () => {
  await home(page)
  const token = await page.evaluate(async () => {
    try { return (await window.Package.meteor.Meteor.callAsync('apiTokens.create', { name: 'editor cull probe', scopes: ['slates:read', 'slates:write'] }, { teamId: window.Package.meteor.Meteor.user()?.orgId ?? null })).token } catch (e) { return 'refused:' + (e?.error || e?.message) }
  })
  test.skip(!String(token).startsWith('sbx_'), `no token for a guest here (${token})`)
  const before = await page.evaluate(() => window.slate.v2.nodes.allNodes.length)
  const read = await page.request.get(`${ORIGIN}/api/v1/slates/${shareId}`, { headers: { authorization: `Bearer ${token}` }, timeout: 60000 })
  const body = await read.json().catch(() => null)
  const revision = body?.revision ?? body?.slate?.revision ?? 0
  const res = await page.request.post(`${ORIGIN}/api/v1/slates/${shareId}/operations`, {
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    data: { expectedRevision: revision, plan: { message: 'Probe', operations: [{ kind: 'add_nodes', count: 2, shape: 'rectangle', text: 'From an agent' }] } },
    timeout: 120000,
  })
  expect([200, 201, 202]).toContain(res.status())
  // Suggested on the slate, drawn live beside the notes (off this view: the cull may set them aside like any note).
  await expect(page.getByRole('group', { name: /Suggested by .*From an agent/ })).toHaveCount(2, { timeout: 30000 })
  // The person looks at the whole slate (fitted: every note in the view, nothing set aside) and keeps them all.
  await page.evaluate(() => {
    const v2 = window.slate.v2
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const n of v2.nodes.allNodes) { const o = n.options; x0 = Math.min(x0, o.x); y0 = Math.min(y0, o.y); x1 = Math.max(x1, o.x + o.width); y1 = Math.max(y1, o.y + o.height) }
    const r = v2.canvas.node.getBoundingClientRect()
    const k = Math.max((x1 - x0 + 1200) / r.width, (y1 - y0 + 800) / r.height)
    v2.canvas.viewbox(x0 - 600, y0 - 400, r.width * k, r.height * k)
  })
  await page.waitForTimeout(500)
  expect(await viewWhole(page)).toEqual([])
  await page.getByRole('button', { name: /keep all/i }).first().click({ timeout: 15000 })
  // Kept (or saved directly): the agent's notes are on the slate, drawn.
  await expect.poll(() => page.evaluate(() => window.slate.v2.nodes.allNodes.filter((n) => n.options.text === 'From an agent' && n.svgGroup?.node?.isConnected).length), { timeout: 30000 }).toBe(2)
  expect(await page.evaluate(() => window.slate.v2.nodes.allNodes.length)).toBe(before + 2)
  expect(await viewWhole(page)).toEqual([])
  await page.evaluate(async () => { try { await window.Package.meteor.Meteor.callAsync('apiTokens.revokeAll') } catch {} })
})

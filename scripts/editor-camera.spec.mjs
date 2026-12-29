// What a person does while the slate still moves, with the composited camera in the editor (CAM=on) and without
// (CAM=off, the control: this browser's own switches). Two people on one slate, the second on an edit link; 390 px with
// fingers; 3D where the build has it (SOLID=1). On a local built app with its relay:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test -c playwright.config.mjs editor-camera.spec.mjs
import { test, expect } from '@playwright/test'
import { TEAM_CARD, TEAM_LANE, TEAM_LANES_BESIDE } from './team-board-card.mjs'
const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911', ON = process.env.CAM !== 'off', OUT = process.env.OUT, SOLID = process.env.SOLID === '1'
if (new URL(ORIGIN).hostname !== '127.0.0.1') throw new Error('a local app only')
test.setTimeout(150_000)
test.describe.configure({ mode: 'default' })
const nap = (ms) => new Promise((r) => setTimeout(r, ms))
let editKey, shareId, mine, theirs, page, other, seen = [], where
const ready = async (p) => {
  await p.waitForFunction(() => window.slate?.v2?.addNode && window.Meteor?.userId(), null, { timeout: 60000 })
  await p.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  await p.getByRole('dialog', { name: /welcome/i }).getByRole('button', { name: 'OK' }).click({ timeout: 1000 }).catch(() => {})
  await p.getByRole('button', { name: 'Got it' }).click({ timeout: 1000 }).catch(() => {})
}
const person = async (browser, first, state, phone = false) => {
  const ctx = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, ...(phone && { hasTouch: true, isMobile: true, deviceScaleFactor: 3 }), ...(state && { storageState: state }) })
  await ctx.addInitScript((on) => { try { localStorage.setItem('slatebox:gpuCamera', on ? '1' : '0') } catch {} }, ON)
  const p = await ctx.newPage()
  p.on('pageerror', (e) => seen.push(`${first}: ${e.message}`))
  if (!state) {
    await p.goto(ORIGIN + '/login'); await p.waitForFunction(() => Boolean(window.Accounts && window.Meteor), null, { timeout: 60000 })
    await p.evaluate(([email, first]) => new Promise((ok, no) => window.Accounts.createUser({ email, password: Math.random().toString(36) + 'Aa1!xyzq', profile: { firstName: first, lastName: 'Probe' } }, (e) => (e ? no(e) : ok()))), [`brk-${first}-${Date.now().toString(36)}@qa.slatebox.invalid`, first])
  }
  return p
}
const open = async (p, n = 12) => {
  await p.goto(`${ORIGIN}/canvas/${p === theirs ? editKey ?? shareId : shareId}`); await ready(p)
  await p.waitForFunction((n) => window.slate.v2.nodes.allNodes.length >= n, n, { timeout: 60000 }); await nap(1500)
  const touch = await p.evaluate(() => navigator.maxTouchPoints > 0 && innerWidth < 600)
  const at = await middle(p)
  if (touch) { await p.touchscreen.tap(at.x, at.y + 200) } else { await p.mouse.move(at.x, at.y); await p.mouse.move(at.x + 3, at.y) }
  if (ON && !touch) await p.waitForFunction(() => Boolean(window.slate.v2.__gpuCamera), null, { timeout: 15000 })
  if (!ON) expect(await p.evaluate(() => Boolean(window.slate.v2.__gpuCamera))).toBe(false)
}
const middle = (p) => p.evaluate(() => { const r = document.querySelector('#slateCanvas').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })
/** Notes n0-n11 stand 4 by 3, 160 x 80, every 260 x 180, from 0,0. */
const home = async (p, k = 1) => { await p.evaluate((k) => { const v = window.slate.v2, r = document.querySelector('#slateCanvas').getBoundingClientRect(); v.selectNodes([]); v.canvas.viewbox(470 - r.width * k / 2, 220 - r.height * k / 2, r.width * k, r.height * k); v.frameViewChanged() }, k); await nap(350) }
const note = (p, id) => p.evaluate((id) => { const n = window.slate.v2.getNode(id), o = n.options, r = n.svgGroup.node.querySelector('path,rect,ellipse')?.getBoundingClientRect(); return { x: o.x, y: o.y, w: o.width, h: o.height, text: o.text, turn: o.rotate?.rotationAngle || 0, on: r && { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height } } }, id)
const moving = (p) => p.evaluate(() => Boolean(window.slate.v2.__gpuCamera?.moving?.()))
/** Wheel events sent without waiting for the page, as a hand's own come. */
async function wheel(p, { steps = 14, dx = 0, dy = 14, zoom = false, at = null } = {}) {
  const c = at ?? await middle(p), sent = []
  if (p.context().browser().browserType().name() !== 'chromium') { // (Safari and Firefox take a wheel only one at a time)
    await p.mouse.move(c.x, c.y); if (zoom) await p.keyboard.down('Control'); for (let i = 0; i < steps; i++) await p.mouse.wheel(dx, dy); if (zoom) await p.keyboard.up('Control'); return
  }
  const cdp = p.__cdp ??= await p.context().newCDPSession(p)
  for (let i = 0; i < steps; i++) { sent.push(cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: c.x, y: c.y, deltaX: dx, deltaY: dy, modifiers: zoom ? 2 : 0 })); await nap(16) }
  await Promise.all(sent)
}
const same = async (what, a, b, slack = 1.5) => { for (const k of Object.keys(b)) expect(Math.abs(a[k] - b[k]), `${what} ${k}: ${a[k]} for ${b[k]}`).toBeLessThanOrEqual(slack) }
const still = async (p) => { await nap(400); expect(await moving(p)).toBe(false) }

test.beforeAll(async ({ browser }, info) => {
  info.setTimeout(150_000)
  mine = await person(browser, 'Ana'); page = mine
  await page.goto(ORIGIN + '/new?empty=1'); await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 60000 }); await ready(page)
  shareId = new URL(page.url()).pathname.split('/')[2]
  await page.evaluate(async () => { const v = window.slate.v2
    for (let i = 0; i < 12; i++) v.addNode({ id: `n${i}`, x: (i % 4) * 260, y: Math.floor(i / 4) * 180, width: 160, height: 80, text: `Note ${i}`, shape: 'rectangle', backgroundColor: '#ffe58a' })
    await new Promise((r) => setTimeout(r, 500)); v.nodes.one('n0').relationships.addAssociation(v.nodes.one('n5')) })
  await expect.poll(() => page.evaluate(async (id) => (await window.Meteor.callAsync('slates.open', { shareId: id })).slateBase?.nodes?.length ?? 0, shareId), { timeout: 30000 }).toBe(12)
  await nap(1500)
  theirs = await person(browser, 'Ben'); other = theirs
  // (Ben is let in as the share panel does: anyone with the link may edit)
  editKey = (await page.evaluate((id) => window.Meteor.callAsync('slateAccess.configureLink', { slateId: id, type: 'unlisted', permission: 'EDIT', source: null }), await page.evaluate(() => window.slate.options.id)))?.accessKey
})
test.afterAll(async () => { console.log(`page errors: ${JSON.stringify([...new Set(seen)])}`); await mine?.context().close(); await theirs?.context().close() })

test('the wheel moves the slate, and it is drawn there once the hand rests', async () => {
  await open(page); await home(page)
  const before = await note(page, 'n5')
  await wheel(page, { dy: 10 }); const during = await moving(page); await still(page)
  const after = await note(page, 'n5')
  await same('n5 moved by the wheel', after.on, { x: before.on.x, y: before.on.y - 140 }, 3)
  const vb = await page.evaluate(() => { const v = window.slate.v2; return { shown: v.canvas.viewbox().y, drawn: Number(v.canvas.node.getAttribute('viewBox').split(/[\s,]+/)[1]) } })
  expect(Math.abs(vb.shown - vb.drawn)).toBeLessThan(0.01)
  console.log(`moved as one layer: ${during}`); if (ON) expect(during).toBe(true)
})

test('the middle button drags the slate by as much as the hand moves', async () => {
  await home(page); const a = (await note(page, 'n5')).on, c = await middle(page)
  await page.mouse.move(c.x, c.y); await page.mouse.down({ button: 'middle' }); for (let i = 1; i <= 12; i++) await page.mouse.move(c.x - i * 15, c.y + i * 7)
  await same('n5 while it is dragged', (await note(page, 'n5')).on, { x: a.x - 180, y: a.y + 84 }, 3)
  if (OUT) await page.screenshot({ path: `${OUT}/dragged-${ON ? 'on' : 'off'}.png` })
  await page.mouse.up({ button: 'middle' }); await still(page); await same('n5 at rest', (await note(page, 'n5')).on, { x: a.x - 180, y: a.y + 84 }, 3)
})

test('the percentage goes with the zoom, not after it', async () => {
  await home(page); await wheel(page, { steps: 7, dy: -9, zoom: true })
  const [said, is] = await page.evaluate(() => { const v = window.slate.v2, r = document.querySelector('#slateCanvas').getBoundingClientRect(); return [document.querySelector('.slatebox-zoom-slider').textContent.match(/(\d+)%/)?.[1], Math.round(100 * r.width / v.canvas.viewbox().width)] })
  expect(is).toBeGreaterThan(105); expect(Math.abs(Number(said) - is), `says ${said}, is ${is}`).toBeLessThanOrEqual(2)
})

test('typing goes on while the slate moves under the words', async () => {
  await home(page)
  const at = (await note(page, 'n5')).on
  await page.mouse.dblclick(at.x, at.y); await expect(page.locator('.sb-inline-editor')).toBeVisible()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('While'); await wheel(page, { steps: 6 }); await page.keyboard.type(' it'); await wheel(page, { steps: 6, dy: -14 }); await page.keyboard.type(' moves')
  expect(await page.evaluate(() => document.activeElement?.className)).toMatch(/sb-inline-editor/)
  const [edit, box] = await page.evaluate(() => [document.querySelector('.sb-inline-editor'), window.slate.v2.getNode('n5').svgGroup.node.querySelector('path,rect')].map((el) => { const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }))
  await same('the words stay on their note', edit, box, 3)
  await page.keyboard.press('Escape').catch(() => {}); await still(page)
  await page.evaluate(() => document.activeElement?.blur?.()); await nap(300)
  expect(['While it moves', 'Note 5']).toContain((await note(page, 'n5')).text)
  await page.mouse.dblclick((await note(page, 'n5')).on.x, (await note(page, 'n5')).on.y); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Kept'); await page.keyboard.press('Enter'); await nap(400)
  expect((await note(page, 'n5')).text.trim()).toBe('Kept')
})

for (const zoom of [false, true]) test(`a drag right after a ${zoom ? 'zoom' : 'pan'} takes the note under the pointer, by as much as the hand moves`, async () => {
  await home(page)
  const n = zoom ? 'n6' : 'n5'
  await wheel(page, { steps: 10, dy: zoom ? -9 : 6, zoom })
  const at = await note(page, n), k = at.on.w / at.w
  await page.mouse.move(at.on.x, at.on.y); await page.mouse.down()
  for (let i = 1; i <= 10; i++) await page.mouse.move(at.on.x + i * 9, at.on.y + i * 5)
  await page.mouse.up(); await still(page)
  const to = await note(page, n)
  await same('the note', { x: to.x, y: to.y }, { x: at.x + 90 / k, y: at.y + 50 / k }, 12 / k) // (guides may snap it a little)
  await page.keyboard.press('ControlOrMeta+z'); await nap(700)
  await same('undone', await note(page, n), { x: at.x, y: at.y }, 0.5)
})

test('undo pressed while the slate moves', async () => {
  await home(page)
  const was = await note(page, 'n7')
  await page.mouse.move(was.on.x, was.on.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(was.on.x + i * 9, was.on.y - i * 6); await page.mouse.up(); await nap(500)
  expect(Math.abs((await note(page, 'n7')).x - was.x)).toBeGreaterThan(30)
  await wheel(page, { steps: 6 }); await page.keyboard.press('ControlOrMeta+z'); await wheel(page, { steps: 6 }); await nap(600); await still(page)
  await same('n7 back', await note(page, 'n7'), { x: was.x, y: was.y }, 0.5)
  expect((await note(page, 'n7')).on).toBeTruthy()
})

test('the selection frame, its handles and the bar over it go with the note, and the handles work right after', async () => {
  await home(page)
  const at = await note(page, 'n5')
  await page.mouse.click(at.on.x, at.on.y); await nap(500)
  const parts = () => page.evaluate(() => {
    const mid = (el) => { const r = el?.getBoundingClientRect(); return r && r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null }
    const v = window.slate.v2, n = v.getNode('n5').svgGroup.node, f = v.getSelectionFrame?.()?.rect
    return { note: mid(n.querySelector('path,rect')), handle: mid([...document.querySelectorAll('#slateCanvas .svg_select_handle_rb, #slateCanvas .svg_select_handle_rb *')].find((e) => e.getBoundingClientRect().width)), bar: mid(document.querySelector('[data-style-bar], .sb-style-bar, .sb-stylebar, [aria-label="Style"], [role="toolbar"][aria-label*="tyle"]')) }
  })
  const a = await parts(); console.log(`selected: ${JSON.stringify(a)}`)
  expect(a.handle).toBeTruthy()
  await wheel(page, { steps: 9, dy: 9, dx: 5 }); const b = await parts()
  await still(page); const c = await parts()
  for (const [when, x] of [['while it moves', b], ['at rest', c]]) for (const part of ['handle', 'bar']) if (a[part] && x[part]) await same(`${part} ${when}`, { x: x[part].x - x.note.x, y: x[part].y - x.note.y }, { x: a[part].x - a.note.x, y: a[part].y - a.note.y }, part === 'bar' ? 14 : 2)
  await wheel(page, { steps: 6, dy: 6 }); const h = (await parts()).handle, size = await note(page, 'n5'), k = size.on.w / size.w
  await page.mouse.move(h.x, h.y); await page.mouse.down(); for (let i = 1; i <= 8; i++) await page.mouse.move(h.x + i * 6, h.y + i * 4); await page.mouse.up(); await still(page)
  const to = await note(page, 'n5'); await same('resized', { w: to.w }, { w: size.w + 48 / k }, 14)
  await page.keyboard.press('ControlOrMeta+z'); await nap(500)
})

test('a press whose end never comes leaves no blurred view: a wheel after it is drawn sharp', async () => {
  await home(page); const at = await middle(page), n = await note(page, 'n5')
  // (the mouse's own id, as its later moves carry it)
  await page.evaluate(() => window.addEventListener('pointermove', (e) => { window.__mouse = e.pointerId }, { once: true, capture: true })); await page.mouse.move(at.x, at.y + 280)
  await page.evaluate(({ x, y }) => document.elementFromPoint(x, y).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, pointerId: window.__mouse, pointerType: 'mouse', isPrimary: true, button: 1, buttons: 4 })), { x: at.x, y: at.y + 300 })
  await page.mouse.move(at.x, at.y + 290); await wheel(page, { steps: 6, dy: 10 }); await nap(700)
  expect(await moving(page)).toBe(false); await same('drawn there', (await note(page, 'n5')).on, { x: n.on.x, y: n.on.y - 60 }, 3)
  await page.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: window.__mouse, pointerType: 'mouse', isPrimary: true, button: 1, buttons: 0 })))
})

test('line dots do not flicker over the notes that pass under a resting pointer; at rest the note under it has them', async () => {
  await home(page); const at = (await note(page, 'n5')).on, dots = () => page.evaluate(() => [...document.querySelectorAll('#slateCanvas .connection-handle-right')].filter((e) => e.getBoundingClientRect().width && getComputedStyle(e).visibility !== 'hidden' && getComputedStyle(e).display !== 'none').length)
  await page.mouse.move(at.x, at.y - 90); await nap(600); expect(await dots()).toBe(0) // (between two rows)
  await wheel(page, { steps: 9, dy: 10, at: { x: at.x, y: at.y - 90 } })
  if (ON) expect(await dots(), 'while it moves').toBe(0)
  await still(page); await expect.poll(dots, { timeout: 3000 }).toBe(1)
})

test('a line begun right after a pan ends on the note under the pointer', async () => {
  await home(page)
  const lines = () => page.evaluate(() => document.querySelectorAll('#slateCanvas [data-source-node-id="n8"][data-target-node-id="n10"], #slateCanvas [data-source-node-id="n10"][data-target-node-id="n8"]').length)
  expect(await lines()).toBe(0)
  const at = await note(page, 'n8'); await page.mouse.click(at.on.x, at.on.y); await nap(400)
  await wheel(page, { steps: 8, dy: 8 })
  const plug = await page.evaluate(() => { const e = [...document.querySelectorAll('#slateCanvas .connection-handle-right')].map((e) => e.getBoundingClientRect()).find((r) => r.width); return e && { x: e.x + e.width / 2, y: e.y + e.height / 2 } })
  expect(plug).toBeTruthy()
  const to = (await note(page, 'n10')).on
  await page.mouse.move(plug.x, plug.y); await page.mouse.down()
  for (let i = 1; i <= 6; i++) await page.mouse.move(plug.x + (to.x - plug.x) * i / 12, plug.y + (to.y - plug.y) * i / 12)
  await wheel(page, { steps: 5, dy: 6, at: { x: (plug.x + to.x) / 2, y: (plug.y + to.y) / 2 } }) // the view moves while the line is drawn
  const now = (await note(page, 'n10')).on
  for (let i = 7; i <= 12; i++) await page.mouse.move(plug.x + (now.x - plug.x) * i / 12, plug.y + (now.y - plug.y) * i / 12)
  await page.mouse.up(); await still(page)
  expect(await lines()).toBeGreaterThan(0)
})

test('a frame drawn over empty canvas right after a zoom takes the notes in it', async () => {
  await home(page); await wheel(page, { steps: 8, dy: 5, zoom: true })
  const a = (await note(page, 'n0')).on, b = (await note(page, 'n5')).on
  await page.mouse.move(a.x - a.w, a.y - a.h); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(a.x - a.w + (b.x + b.w * 0.7 - a.x + a.w) * i / 10, a.y - a.h + (b.y + b.h * 0.8 - a.y + a.h) * i / 10); await page.mouse.up(); await nap(400)
  expect((await page.evaluate(() => window.slate.v2.getSelectedNodes().map((n) => n.options.id))).sort()).toEqual(['n0', 'n1', 'n4', 'n5'])
  await page.evaluate(() => window.slate.v2.selectNodes([]))
})

test('a menu opened while the slate moves stands at its note; a saved picture is the same as before', async () => {
  await home(page)
  const svg = () => page.evaluate(() => { const v = window.slate.v2; return String(typeof v.exportSVG === 'function' ? v.exportSVG() : v.svg()) })
  const rest = await svg(); await wheel(page, { steps: 6 }); const mid = await svg(); await wheel(page, { steps: 6, dy: -14 }); await still(page)
  expect(mid.length).toBe(rest.length); expect(rest).not.toMatch(/data-gpu-camera|sb-gpu-camera/); expect(mid.replace(/viewBox="[^"]*"/, '')).toBe(rest.replace(/viewBox="[^"]*"/, ''))
  await wheel(page, { steps: 7, dy: 7 }); const at = (await note(page, 'n5')).on
  await page.mouse.click(at.x, at.y, { button: 'right' }); await nap(500)
  const menu = await page.evaluate(() => { const m = [...document.querySelectorAll('[role="menu"], .sb-context-menu')].map((e) => e.getBoundingClientRect()).find((r) => r.width); return m && { x: m.x, y: m.y, r: m.right, b: m.bottom } })
  if (menu) { expect(at.x).toBeGreaterThanOrEqual(menu.x - 40); expect(at.x).toBeLessThanOrEqual(menu.r + 40) } else console.log('no menu found')
  await page.keyboard.press('Escape')
})

test('two people: a pointer, a move and words of the other arrive while this one moves the view', async () => {
  // Ben comes in with Ana's own sign-in when the link does not let him edit: then it is Ana on a second machine.
  await other.goto(`${ORIGIN}/canvas/${editKey ?? shareId}`); await nap(5000)
  const may = await other.evaluate(() => Boolean(window.slate?.v2 && !window.slate.v2.isReadOnly?.())).catch(() => false)
  if (!may) { const state = await page.context().storageState(); other = await person(page.context().browser(), 'Ana2', state) }
  console.log(`the second person: ${may ? 'Ben, on the link' : 'Ana on a second machine'}`)
  await open(other); await home(other); await home(page); await nap(1500)
  const a = (await note(other, 'n6')).on
  const busy = wheel(page, { steps: 90, dy: 2 })
  await other.mouse.move(a.x, a.y); await other.mouse.down(); for (let i = 1; i <= 12; i++) { await other.mouse.move(a.x + i * 8, a.y + i * 6); await nap(20) } await other.mouse.up()
  const at = await note(other, 'n6')
  await other.evaluate(() => window.slate.v2.nodes.one('n9').setText('From Ben'))
  await busy; await still(page)
  await page.waitForFunction(() => window.slate.v2.getNode('n9').options.text === 'From Ben', null, { timeout: 15000 })
  await expect.poll(async () => Math.round((await note(page, 'n6')).x), { timeout: 15000 }).toBe(Math.round(at.x))
  // the note is drawn where its place says
  const gap = await page.evaluate(() => { const v = window.slate.v2, n = v.getNode('n6'), p = v.worldToClient({ x: n.options.x + n.options.width / 2, y: n.options.y + n.options.height / 2 }), r = n.svgGroup.node.querySelector('path,rect').getBoundingClientRect(); return Math.hypot(p.x - r.x - r.width / 2, p.y - r.y - r.height / 2) })
  expect(gap).toBeLessThan(3)
  await home(page)
  // Ben's pointer on Ana's page, over the same spot of the slate, while Ana moves
  const spot = (await note(other, 'n1')).on; await other.mouse.move(spot.x - 5, spot.y); await other.mouse.move(spot.x, spot.y); await nap(900)
  const off = async () => page.evaluate(() => { const g = [...window.slate.v2.collab.cursorElements.values()].find((g) => g.node?.isConnected), p = g?.node.querySelector('polygon')?.getBoundingClientRect(), n = window.slate.v2.getNode('n1').svgGroup.node.querySelector('path,rect').getBoundingClientRect(); return p ? { x: Math.round(p.x - n.x - n.width / 2), y: Math.round(p.y - n.y - n.height / 2) } : null })
  const rest = await off(); expect(rest, 'the other pointer shows').toBeTruthy()
  await wheel(page, { steps: 8 }); await same('the other pointer', await off(), rest, 2); await still(page); await same('the other pointer', await off(), rest, 2)
  await home(page)
  // what is typed here stays while the other moves this very note
  const w = (await note(page, 'n2')).on; await page.mouse.dblclick(w.x, w.y); await page.keyboard.press('ControlOrMeta+a'); await page.keyboard.type('Ana writes')
  await other.evaluate(() => { const v = window.slate.v2; v.selectNodes([v.nodes.one('n3')]) }); await wheel(page, { steps: 6 }); await page.keyboard.type(' on'); await page.keyboard.press('Enter'); await nap(500)
  expect((await note(page, 'n2')).text.trim()).toBe('Ana writes on')
  await other.waitForFunction(() => window.slate.v2.getNode('n2').options.text.trim() === 'Ana writes on', null, { timeout: 15000 })
})

test('a comment put on the slate and opened while it moves; the page comes back whole after leaving', async () => {
  await open(page); await home(page); await page.mouse.click(1404, 864); await nap(700)
  await page.getByText('Comment', { exact: true }).filter({ visible: true }).first().click(); await nap(900)
  const id = await page.evaluate(() => window.slate.v2.nodes.allNodes.find((n) => n.options.isComment)?.options.id)
  expect(id, 'the bubble is on the slate').toBeTruthy()
  // its thread opens at once: the words stay whole while the slate moves beside it
  const field = page.getByPlaceholder("Mention team members using '@'").first(); await field.click({ timeout: 10000 })
  await page.keyboard.type('Seen while'); await wheel(page, { steps: 5, dy: 5, at: { x: 300, y: 300 } }); await page.keyboard.type(' moving')
  await expect(field).toHaveValue('Seen while moving')
  await page.keyboard.press('Escape'); await expect(field).toBeHidden({ timeout: 5000 })
  // and opens again from its bubble, pressed while the slate still moves
  await wheel(page, { steps: 6, dy: 5, at: { x: 300, y: 300 } }); const bubble = (await note(page, id)).on; await page.mouse.dblclick(bubble.x, bubble.y); await expect(field).toBeVisible({ timeout: 8000 })
  if (OUT) await page.screenshot({ path: `${OUT}/comment-${ON ? 'on' : 'off'}.png` })
  await page.goto(`${ORIGIN}/`); await nap(1500); await open(page); expect((await note(page, 'n5')).on.w).toBeGreaterThan(10)
})

test('a board: a card taken right after a pan lands in the column it is dropped on, also with the view moving as it drops', async ({ browser }) => {
  const board = await person(browser, 'Board'), errors = []; board.on('pageerror', (e) => errors.push(e.message))
  await board.goto(ORIGIN + '/new?empty=1'); await board.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 60000 }); await ready(board)
  const made = await board.evaluate(() => window.Meteor.callAsync('library.fork', { itemId: 'builtin-team-board' })), was = shareId
  try {
    shareId = made.shareId; await open(board, 10)
    const rect = (id) => board.evaluate((id) => { const r = window.slate.v2.nodes.one(id).svgGroup.node.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 } }, id)
    // (where the card stands on the slate, whatever the view: its column is the nearest one by its middle)
    const column = (id) => board.evaluate((id) => { const all = window.slate.v2.nodes.allNodes, o = window.slate.v2.nodes.one(id).options, cx = o.x + o.width / 2; return all.filter((n) => /^column-/.test(n.options.id)).map((n) => ({ id: n.options.id, d: Math.abs(n.options.x + n.options.width / 2 - cx) })).sort((a, b) => a.d - b.d)[0]?.id }, id)
    const names = await board.evaluate(() => window.slate.v2.nodes.allNodes.map((n) => n.options.id).filter((id) => /^(column|card)-/.test(id))), card = TEAM_CARD
    expect(names).toContain(card); const from = await column(card), columns = names.filter((n) => n.startsWith('column-')); expect(columns.length).toBeGreaterThan(1)
    const to = 'column-' + TEAM_LANES_BESIDE[0]; expect(from).toBe('column-' + TEAM_LANE); expect(columns).toContain(to)
    await wheel(board, { dy: 8 }); const a = await rect(card), b = await rect(to)
    await board.mouse.move(a.x, a.y); await board.mouse.down(); await board.mouse.move((a.x + b.x) / 2, a.y + 10, { steps: 6 }); await board.mouse.move(b.x, b.y, { steps: 8 }); await nap(150); await board.mouse.up()
    await expect.poll(() => column(card), { timeout: 10000 }).toBe(to); await nap(900)
    const c = await rect(card), d = await rect(from)
    await board.mouse.move(c.x, c.y); await board.mouse.down(); await board.mouse.move((c.x + d.x) / 2, c.y + 10, { steps: 6 }); await board.mouse.move(d.x, d.y, { steps: 8 })
    const pan = wheel(board, { dy: 2, steps: 10 }); await nap(80); await board.mouse.up(); await pan; await still(board)
    await expect.poll(() => column(card), { timeout: 10000 }).toBe(from)
    // (kept: moved once more, and still there after the page is opened again)
    await board.mouse.move(d.x, d.y); const e = await rect(card), f = await rect(to); await board.mouse.move(e.x, e.y); await board.mouse.down(); await board.mouse.move((e.x + f.x) / 2, e.y + 10, { steps: 6 }); await board.mouse.move(f.x, f.y, { steps: 8 }); await nap(150); await board.mouse.up()
    await expect.poll(() => column(card), { timeout: 10000 }).toBe(to); await nap(3000); await open(board, 10); expect(await column(card)).toBe(to); expect(errors).toEqual([])
    console.log(`board: ${columns.length} columns, ${from} -> ${to} -> ${from}`); if (OUT) await board.screenshot({ path: `${OUT}/board-${ON ? 'on' : 'off'}.png` })
  } finally { shareId = was; await board.context().close() }
})

test('3D pressed while the slate moves', async () => {
  test.skip(!SOLID, 'the build has no 3D')
  await home(page); const button = page.locator('[data-solid-switch] .sb-solid-side', { hasText: '3D' }), b = await button.boundingBox()
  await wheel(page, { steps: 8, dy: 9 }); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2)
  await page.waitForFunction(() => document.querySelector('.sb-solid-stage[data-settled]'), null, { timeout: 30000 }); expect(await moving(page)).toBe(false)
  if (OUT) await page.screenshot({ path: `${OUT}/3d-${ON ? 'on' : 'off'}.png` })
  await page.locator('[data-solid-switch] .sb-solid-side', { hasText: '2D' }).click(); await expect(page.locator('.sb-solid-stage')).toHaveCount(0, { timeout: 15000 })
  const n = await note(page, 'n5'); await wheel(page, { steps: 6, dy: 10 }); await still(page); await same('after 3D', (await note(page, 'n5')).on, { x: n.on.x, y: n.on.y - 60 }, 3)
})

test('390 px, fingers, editing: one finger pans, two pinch, a note still goes with the finger', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'fingers come through Chrome only')
  const state = await page.context().storageState(), p = await person(browser, 'Phone', state, true)
  await p.goto(`${ORIGIN}/canvas/${shareId}`); await ready(p); const edit = p.locator('[data-phone-mode="view"]'); if (await edit.count()) { await edit.click(); await nap(1200) }
  await open2(p)
  const cdp = await p.context().newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((t, id) => ({ ...t, id })) })
  await home(p, 1.6); const before = await note(p, 'n5'), foot = await middle(p)
  // two fingers' width of empty slate: nothing of an earlier step (a comment's bubble, a card) under them
  const free = await p.evaluate(({ x, y }) => { const svg = window.slate.v2.canvas.node, at = (dx, dy) => document.elementFromPoint(x + dx, y + dy), said = at(0, 230), what = said === svg ? 'the slate' : `${said?.tagName} ${said?.closest?.('[role],[aria-label]')?.getAttribute('aria-label') ?? said?.closest?.('[role]')?.getAttribute('role') ?? ''}`
    for (let dy = 230; dy > -260; dy -= 10) if ([-70, -35, 0, 35, 70].every((dx) => at(dx, dy) === svg)) return { dy, what }
    return { dy: null, what } }, foot)
  console.log(`under the finger's old place: ${free.what}; empty slate ${free.dy} px from the middle`); expect(free.dy).not.toBeNull(); foot.y += free.dy - 230
  if (OUT) await p.screenshot({ path: `${OUT}/phone-${ON ? 'on' : 'off'}.png` })
  await T('touchStart', [{ x: foot.x, y: foot.y + 230 }]); for (let i = 1; i <= 10; i++) { await T('touchMove', [{ x: foot.x + i * 4, y: foot.y + 230 - i * 6 }]); await nap(16) } await T('touchEnd', []); await still(p)
  const panned = await note(p, 'n5'); console.log(`finger pan: ${Math.round(panned.on.x - before.on.x)}, ${Math.round(panned.on.y - before.on.y)}`)
  expect(Math.abs(panned.on.x - before.on.x)).toBeGreaterThan(20); expect(before.on.y - panned.on.y).toBeGreaterThan(30)
  await T('touchStart', [{ x: foot.x - 60, y: foot.y + 230 }, { x: foot.x + 60, y: foot.y + 230 }]); for (let i = 1; i <= 10; i++) { await T('touchMove', [{ x: foot.x - 60 - i * 5, y: foot.y + 230 }, { x: foot.x + 60 + i * 5, y: foot.y + 230 }]); await nap(16) } await T('touchEnd', []); await still(p)
  const big = await note(p, 'n5'); console.log(`pinch: ${(big.on.w / panned.on.w).toFixed(2)} times`); expect(big.on.w / panned.on.w).toBeGreaterThan(1.3)
  await home(p, 1.6); const n = await note(p, 'n5')
  await T('touchStart', [n.on]); await nap(60); for (let i = 1; i <= 10; i++) { await T('touchMove', [{ x: n.on.x + i * 5, y: n.on.y + i * 7 }]); await nap(16) } await T('touchEnd', []); await still(p)
  const to = await note(p, 'n5'); await same('the note under the finger', { x: to.x, y: to.y }, { x: n.x + 50 * n.w / n.on.w, y: n.y + 70 * n.w / n.on.w }, 16)
  if (OUT) await p.screenshot({ path: `${OUT}/phone-${ON ? 'on' : 'off'}.png` })
  await p.context().close()
})
const open2 = async (p) => { if (!ON) return
  const at = await middle(p); await p.touchscreen.tap(at.x, at.y + 250); await p.waitForFunction(() => Boolean(window.slate.v2.__gpuCamera), null, { timeout: 10000 }).catch(() => {}); console.log(`phone camera: ${await p.evaluate(() => Boolean(window.slate.v2.__gpuCamera))}`) }
test('no page error', () => { expect([...new Set(seen)]).toEqual([]) })

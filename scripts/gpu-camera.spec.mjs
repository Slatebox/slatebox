// The composited camera (web/app/imports/ui/common/gpuCamera.mjs, the engine's gpuCamera) on a big course: while the
// camera flies or the learner pans, the viewBox stays where it was and one HTML layer around the <svg> moves on the GPU;
// once it settles the viewBox takes the view and the layer is still (course-perf 2026-12-07: gpt-from-scratch flights at
// 19-31 fps at 4x CPU, each frame a whole-SVG relayout). This spec holds it to its promises:
//   1. a flight moves the layer, never the viewBox, and lands where the viewBox camera lands, with the layer still;
//   2. it looks the same at rest: a stop, composited and not (this browser's switch, localStorage slatebox:gpuCamera
//      '0'), differs on at most 0.5% of pixels;
//   3. frame rate: flights between stops at 4x CPU throttling at or above SLATEBOX_FPS_FLOOR (default 40; measured on
//      the player harness 2026-12-07: 50-52 composited, 15-18 not);
//   4. pointer maths while moving: a wheel pan moves the view by the same amount as without it, and a point on screen
//      hits the note drawn there mid-move (the browser maps it through the layer); after it settles a note still takes
//      the pointer where it shows.
// Against a local app or TEST as a fresh guest, or the player harness (SLATEBOX_PLAY_PATH with {uid}):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test gpu-camera.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page (default /library/gpt-from-scratch/play; `step` is added).
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const PLAY = process.env.SLATEBOX_PLAY_PATH || '/library/gpt-from-scratch/play'
const STEP = process.env.SLATEBOX_GPU_STEP || 'x-next-character'
const FLOOR = Number(process.env.SLATEBOX_FPS_FLOOR || 40)
const GPU_ARGS = ['--enable-gpu-rasterization', '--ignore-gpu-blocklist']
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM, args: GPU_ARGS } } : { channel: 'chrome', launchOptions: { args: GPU_ARGS } })
test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(420000)
test.describe.configure({ mode: 'serial' })

async function open(page, { gpu = true, step = STEP } = {}) {
  await page.addInitScript((on) => { try { localStorage.setItem('slatebox:gpuCamera', on ? '1' : '0') } catch { /* blocked */ } }, gpu)
  const path = PLAY.replace('{uid}', 'gc-' + Math.random().toString(36).slice(2, 10))
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + `step=${encodeURIComponent(step)}&probe=1`, { timeout: 240000 })
  await page.waitForFunction(() => {
    const h = document.querySelector('.sbp-host')
    return (h?.sbpSlate?.nodes?.allNodes?.length || 0) > 500 && h.sbpSlate.viewCull?.enabled?.() && h.querySelector('.sbp-roll')?.style.visibility !== 'hidden'
  }, null, { timeout: 240000, polling: 200 })
  await rest(page)
  expect(await page.evaluate(() => Boolean(document.querySelector('.sbp-host .sb-gpu-camera')))).toBe(gpu)
}

/** Wait until the view has been still for a second (viewBox and layer). */
async function rest(page) {
  // Still from now on: a stillness counted before (the open's own rest) would end the wait before a flight just asked for has begun.
  await page.evaluate(() => { window.__gcRest = null })
  await page.waitForFunction(() => {
    const svg = document.querySelector('.sbp-host .sbp-canvas svg')
    const v = (svg?.getAttribute('viewBox') || '') + '|' + (svg?.parentNode?.style?.transform || '')
    const w = window.__gcRest || (window.__gcRest = { v: '', since: 0 })
    if (v !== w.v) { w.v = v; w.since = performance.now(); return false }
    return Boolean(svg?.getAttribute('viewBox')) && performance.now() - w.since > 1200
  }, null, { timeout: 60000, polling: 200 })
  await page.waitForTimeout(900)
}

const next = (page) => page.locator('[data-learn-next]').first().click({ force: true })
const viewBox = (page) => page.evaluate(() => document.querySelector('.sbp-host .sbp-canvas svg').getAttribute('viewBox').split(/\s+/).map(Number))

/** Record, every frame for `ms`, the viewBox and the layer's transform. */
const record = (page, ms) => page.evaluate((ms) => new Promise((done) => {
  const svg = document.querySelector('.sbp-host .sbp-canvas svg')
  const frames = []
  const t0 = performance.now()
  const tick = (t) => {
    frames.push([t, svg.getAttribute('viewBox'), svg.parentNode?.style?.transform || ''])
    if (t - t0 < ms) requestAnimationFrame(tick)
    else done(frames)
  }
  requestAnimationFrame(tick)
}), ms)

/** Frames in which the view moved (viewBox or layer), over `fn`: fps over the moving time and the p95 frame. */
async function movingFps(page, fn) {
  await page.evaluate(() => {
    const svg = document.querySelector('.sbp-host .sbp-canvas svg')
    const P = (window.__gcFps = { on: true, f: [] })
    let last = null
    const loop = (t) => {
      const v = svg.getAttribute('viewBox') + '|' + (svg.parentNode?.style?.transform || '')
      if (P.on) { P.f.push([t, v !== last]); last = v; requestAnimationFrame(loop) }
    }
    requestAnimationFrame(loop)
  })
  await fn()
  const f = await page.evaluate(() => { window.__gcFps.on = false; return window.__gcFps.f })
  const iv = []
  for (let i = 1; i < f.length; i++) if (f[i][1]) iv.push(f[i][0] - f[i - 1][0])
  iv.sort((a, b) => a - b)
  const moving = iv.reduce((s, x) => s + x, 0) || 1
  return { frames: iv.length, fps: +(iv.length / (moving / 1000)).toFixed(1), p95: iv.length ? +iv[Math.floor(0.95 * (iv.length - 1))].toFixed(1) : null }
}

const diffShare = (page, a, b, tol = 24) => page.evaluate(async ({ a, b, tol }) => {
  const px = async (b64) => {
    const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob())
    const c = new OffscreenCanvas(bmp.width, bmp.height)
    const x = c.getContext('2d')
    x.drawImage(bmp, 0, 0)
    return x.getImageData(0, 0, bmp.width, bmp.height).data
  }
  const [p, q] = [await px(a), await px(b)]
  if (p.length !== q.length) return 1
  let off = 0
  for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > tol || Math.abs(p[i + 1] - q[i + 1]) > tol || Math.abs(p[i + 2] - q[i + 2]) > tol) off++
  return off / (p.length / 4)
}, { a, b, tol })
const shot = async (page) => (await page.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64')

let landedOff = null
let restOff = null

test('without it (the switch off): the viewBox camera, for comparison', async ({ page }) => {
  await open(page, { gpu: false })
  await next(page)
  await rest(page)
  landedOff = await viewBox(page)
  restOff = await shot(page)
})

test('a flight moves the layer, never the viewBox, and lands where the viewBox camera lands, the layer still', async ({ page }) => {
  await open(page)
  const before = await viewBox(page)
  const clicked = next(page)
  const frames = await record(page, 2600)
  await clicked
  await rest(page)
  const moved = frames.filter(([, , t]) => t)
  expect(moved.length).toBeGreaterThan(10)
  // while the layer moved, the viewBox stayed where the flight started
  for (const [, vb] of moved) expect(vb.split(/\s+/).map(Number)).toEqual(before)
  const landed = await viewBox(page)
  expect(await page.evaluate(() => document.querySelector('.sbp-host .sbp-canvas svg').parentNode.style.transform)).toBe('')
  for (let i = 0; i < 4; i++) expect(Math.abs(landed[i] - landedOff[i])).toBeLessThanOrEqual(Math.abs(landedOff[2]) * 0.005)
  const stats = await page.evaluate(() => document.querySelector('.sbp-host').sbpSlate.__gpuCamera.stats())
  expect(stats.commits).toBeGreaterThanOrEqual(1)
  // it looks the same at rest as without it
  expect(await diffShare(page, restOff, await shot(page))).toBeLessThanOrEqual(0.005)
})

test(`flights between stops at 4x CPU throttling run at ${FLOOR} fps or more`, async ({ page }, info) => {
  await open(page)
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  const r = await movingFps(page, async () => {
    for (let i = 0; i < 3; i++) { await next(page); await page.waitForTimeout(3200) }
  })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  info.annotations.push({ type: 'fps', description: JSON.stringify(r) })
  expect(r.frames).toBeGreaterThan(30)
  expect(r.fps).toBeGreaterThanOrEqual(FLOOR)
})

test('a wheel pan moves the view as without it; mid-move a point hits the note drawn there; after it settles too', async ({ page }) => {
  await open(page)
  const box = await page.evaluate(() => document.querySelector('.sbp-host .sbp-canvas svg').getBoundingClientRect().toJSON())
  const at = { x: box.left + box.width / 2, y: Math.min(box.top + box.height / 2, 450) }
  const vb0 = await page.evaluate(() => document.querySelector('.sbp-host').sbpSlate.canvas.viewbox())
  const unitsPerPx = vb0.width / box.width
  await page.mouse.move(at.x, at.y)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(40, 0)
  // mid-move: the layer is transformed, the viewBox has not moved, and a note's middle on screen hits that note
  const mid = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const svg = s.canvas.node
    const vb = s.canvas.viewbox()
    const real = svg.getAttribute('viewBox').split(/\s+/).map(Number)
    // notes whose middle shows well inside the stage: does the point hit that note (or one drawn over it)?
    let tried = 0
    let inside = 0
    for (const n of s.nodes.allNodes) {
      const g = n.svgGroup?.node
      if (!g || g.hasAttribute('data-sb-culled')) continue
      const r = g.getBoundingClientRect()
      if (r.width < 40 || r.height < 40 || r.left < 40 || r.top < 140 || r.right > innerWidth - 40 || r.bottom > innerHeight - 120) continue
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      tried++
      if (hit && g.contains(hit)) inside++
      if (tried >= 20) break
    }
    const probe = { tried, inside }
    return { moving: s.__gpuCamera.moving(), transform: svg.parentNode.style.transform, vb, real, probe }
  })
  expect(mid.moving).toBe(true)
  expect(mid.transform).toMatch(/translate3d/)
  expect(mid.real[0]).toBeCloseTo(vb0.x, 3)
  expect(mid.vb.x).toBeGreaterThan(vb0.x)
  expect(mid.probe.tried, JSON.stringify(mid.probe)).toBeGreaterThan(2)
  expect(mid.probe.inside / mid.probe.tried, JSON.stringify(mid.probe)).toBeGreaterThanOrEqual(0.5)
  await rest(page)
  const after = await page.evaluate(() => document.querySelector('.sbp-host').sbpSlate.canvas.viewbox())
  // the wheel's 160 px (an explore box may hold it at its edge: never past it, never the other way)
  expect(after.x - vb0.x).toBeGreaterThan(0)
  expect(after.x - vb0.x).toBeLessThanOrEqual(160 * unitsPerPx * 1.02)
  const settled = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    let tried = 0
    let inside = 0
    for (const n of s.nodes.allNodes) {
      const g = n.svgGroup?.node
      if (!g || g.hasAttribute('data-sb-culled')) continue
      const r = g.getBoundingClientRect()
      if (r.width < 40 || r.height < 40 || r.left < 40 || r.top < 140 || r.right > innerWidth - 40 || r.bottom > innerHeight - 120) continue
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      tried++
      if (hit && g.contains(hit)) inside++
      if (tried >= 20) break
    }
    return { transform: s.canvas.node.parentNode.style.transform, ok: tried > 2 && inside / tried >= 0.5 }
  })
  expect(settled).toEqual({ transform: '', ok: true })
})

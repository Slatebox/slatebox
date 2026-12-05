// The camera a drill-chain slate opens at, in a real browser on a deployed app (owner 2026-12-04: "i loaded this
// one and it got wide fast on the canvas - why? should have stayed zoomed in?"). A Living architecture slate with
// the trail bar (top left) and the recipe chips + Listen to a call (bottom left) opened at 29%: the fit merged
// every docked panel into one box covering the left half and squeezed the diagram into the strip beside it.
//
// One disposable guest (marked as a probe) makes B (the slate above) and A (prod's note boxes, generic words),
// sets A's parent to B (the trail shows), stands in the recipe answers (the chips show), then opens A afresh at
// 1288x762 and checks, once the view settles and again after Fit to screen:
//   - the diagram fills the canvas's width (at least 80% of it) and is not shrunk past the plain fit;
//   - no note sits under the trail, the chips or Listen to a call;
//   - the diagram is centred across the canvas (within 4% of its width).
// The same slate with no parent (no trail) opens as large against its own canvas (zoom over its plain fit; the
// free width can differ when Ask Slatebox is docked). Its slates, then the guest, are deleted at the end.
//
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test -c playwright.config.mjs open-camera-fit.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome). SLATEBOX_SHOTS=<dir> saves pictures.
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS
const P = (u) => u + (u.includes('?') ? '&' : '?') + 'probe=1'
const launch = process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }
test.use(launch)
test.setTimeout(600000)

const VIEWPORT = { width: 1288, height: 762 }
// Prod slate 5a0e8f5c6f's notes: a title note, the diagram frame with its parts and icons, and a "Synced with" note.
const BOXES = [
  [64, 136, 1417, 572, 'Platform Security and Admin'], [879, 188, 250, 146, 'Audit'], [103, 188, 250, 146, 'Team export'],
  [456, 188, 320, 146, 'Attestations'], [1232, 192, 210, 138, 'Mobile app links'], [804, 424, 320, 260, 'Updates'],
  [431, 481, 270, 146, 'Instance identity'], [88, 481, 240, 146, 'Link protection'], [1227, 485, 230, 138, 'Self-host setup'],
  [984, 202, 40, 36, ''], [208, 202, 40, 36, ''], [596, 202, 40, 36, ''], [188, 495, 40, 36, ''],
  [-486, 136, 460, 329, 'Modules: Platform Security and Admin'], [1602, 136, 320, 166, 'Synced with probe docs'],
  [944, 488, 40, 25, ''], [546, 495, 40, 36, ''], [1317, 202, 40, 36, ''], [1322, 495, 40, 36, ''],
]
const CONTENT = { x: -486, y: 136, width: 2408, height: 572 }

async function newSlate(page) {
  await page.goto(P(ORIGIN + '/new?empty=1'))
  await page.waitForURL(/\/canvas\/[A-Za-z0-9_-]+$/, { timeout: 90000 })
  await page.waitForFunction(() => window.slate?.v2?.addNode && window.Package?.meteor?.Meteor?.userId(), null, { timeout: 90000 })
  await page.getByRole('button', { name: 'Got it' }).click({ timeout: 4000 }).catch(() => {})
  return new URL(page.url()).pathname.split('/')[2]
}
const stored = (page, id) => page.evaluate(async (s) => (await window.Package.meteor.Meteor.callAsync('slates.open', { shareId: s }).catch(() => null))?.slateBase?.nodes?.length ?? 0, id)

// The recipe answers a kept slate gets (the chips), stood in so no real recipe is needed.
async function standIn(page, kept) {
  await page.addInitScript((k) => {
    const hook = () => {
      const M = window.Package?.meteor?.Meteor
      if (!M?.callAsync) return setTimeout(hook, 20)
      if (M.__real) return
      M.__real = M.callAsync
      M.callAsync = function (name, ...args) {
        if (name === 'recipes.syncedOn') return Promise.resolve({ synced: [{ instanceId: 'p-sync', repo: 'probe/probe', path: 'docs/architecture/c4/modules/probe.mmd', commit: 'eff5b6e000', state: 'active', pending: false, canSave: true }] })
        if (name === 'recipes.notesOn') return Promise.resolve({ recipes: [{ instanceId: 'p1', agentName: 'GitHub architect', integration: 'github', noteIds: k, lastRunAt: Date.now() - 60000, state: 'active' }] })
        return M.__real.call(this, name, ...args)
      }
    }
    hook()
  }, kept)
}

// The view now: zoom, the diagram's box on screen (canvas pixels) and the docked panels' boxes.
const measure = (page, content) => page.evaluate((c) => {
  const v = window.slate.v2.canvas.viewbox()
  const box = document.querySelector('#slateCanvas').getBoundingClientRect()
  const zoom = box.width / v.width
  const on = { x: (c.x - v.x) * zoom, y: (c.y - v.y) * zoom, width: c.width * zoom, height: c.height * zoom }
  const panels = [...document.querySelectorAll('[data-slate-trail], [data-recipes-dock], [data-live]')]
    .map((e) => e.getBoundingClientRect()).filter((b) => b.width > 0 && b.height > 0)
    .map((b) => ({ x: b.left - box.left, y: b.top - box.top, width: b.width, height: b.height }))
  return { zoom, on, panels, w: box.width, h: box.height }
}, content)
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

// The plain fit (the engine's: padding 50, never past 100%) for this canvas's free size.
const plainFit = (m) => Math.min(m.w / (CONTENT.width + 100), m.h / (CONTENT.height + 100), 1)

function expectFilled(m, label) {
  const plain = plainFit(m)
  expect(m.zoom, `${label}: zoom ${m.zoom.toFixed(3)} vs the plain fit ${plain.toFixed(3)}`).toBeGreaterThan(plain * 0.9)
  expect(m.on.width / m.w, `${label}: the diagram fills the width`).toBeGreaterThan(0.8)
  expect(Math.abs(m.on.x + m.on.width / 2 - m.w / 2) / m.w, `${label}: centred`).toBeLessThan(0.04)
  for (const p of m.panels) expect(overlaps(m.on, p), `${label}: clear of the panel at ${JSON.stringify(p)}`).toBe(false)
}

test('a drill-chain slate with the trail and the recipe chips opens fitted to its diagram', async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()
  await page.goto(P(ORIGIN + '/login'))
  const made = []
  try {
    const B = await newSlate(page)
    made.push(B)
    await page.evaluate(() => window.slate.v2.addNode({ x: 0, y: 0, width: 240, height: 90, text: 'Above', shape: 'rectangle' }))
    const A = await newSlate(page)
    made.push(A)
    const ids = await page.evaluate((boxes) => boxes.map(([x, y, width, height, text]) => window.slate.v2.addNode({ x, y, width, height, text, shape: 'rectangle' }).options.id), BOXES)
    const C = await newSlate(page)
    made.push(C)
    await page.evaluate((boxes) => boxes.forEach(([x, y, width, height, text]) => window.slate.v2.addNode({ x, y, width, height, text, shape: 'rectangle' })), BOXES)
    for (const [s, n] of [[B, 1], [A, BOXES.length], [C, BOXES.length]]) {
      for (let i = 0; i < 60 && (await stored(page, s)) < n; i++) await page.waitForTimeout(500)
    }
    await page.evaluate(async ([a, b]) => window.Package.meteor.Meteor.callAsync('trail.setParent', { shareId: a, parent: b }), [A, B])
    const storage = await context.storageState()

    const open = async (shareId, kept) => {
      const ctx = await browser.newContext({ viewport: VIEWPORT, storageState: storage })
      const p = await ctx.newPage()
      if (kept) await standIn(p, kept)
      await p.goto(P(`${ORIGIN}/canvas/${shareId}`))
      await p.waitForFunction((n) => (window.slate?.v2?.nodes?.allNodes?.length ?? 0) >= n, BOXES.length, { timeout: 90000 })
      await p.waitForTimeout(4000)
      return { ctx, p }
    }

    const a = await open(A, [ids[13], ids[14]])
    await expect(a.p.locator('[data-slate-trail]').first()).toBeVisible()
    const opened = await measure(a.p, CONTENT)
    expect(opened.panels.length, 'the trail and the chips are docked').toBeGreaterThanOrEqual(2)
    if (SHOTS) await a.p.screenshot({ path: `${SHOTS}/open-camera-fit-trail-chips.png` })
    expectFilled(opened, 'opened')

    await a.p.evaluate(() => window.slate.v2.canvas.viewbox(-2000, -2000, 8000, 4000))
    await a.p.getByRole('button', { name: 'Fit to screen' }).first().click()
    await a.p.waitForTimeout(800)
    const refit = await measure(a.p, CONTENT)
    if (SHOTS) await a.p.screenshot({ path: `${SHOTS}/open-camera-fit-fit-button.png` })
    expectFilled(refit, 'Fit to screen')
    await a.ctx.close()

    const c = await open(C, null)
    const plain = await measure(c.p, CONTENT)
    if (SHOTS) await c.p.screenshot({ path: `${SHOTS}/open-camera-fit-plain.png` })
    expectFilled(plain, 'no trail')
    // As large as the plain one, each against its own canvas: the two can open with different free widths (Ask
    // Slatebox docked on one shrinks its canvas), so raw zooms are not comparable; each zoom over its own plain fit is.
    const rel = (m) => m.zoom / plainFit(m)
    expect(Math.abs(rel(opened) - rel(plain)) / rel(plain), `the trail slate opens as large as the plain one (opened ${rel(opened).toFixed(3)} x its plain fit, plain ${rel(plain).toFixed(3)} x)`).toBeLessThan(0.1)
    await c.ctx.close()
  } finally {
    // The probe's slates go first (a guest deletes its own, slates.remove), then the probe guest itself.
    await page.evaluate(async (shareIds) => {
      const M = window.Package.meteor.Meteor
      for (const shareId of shareIds) {
        try {
          const id = (await M.callAsync('slates.open', { shareId }))?.slateBase?._id
          if (id) await M.callAsync('slates.remove', { slateIds: [id] })
        } catch {}
      }
      try { await M.callAsync('users.delete') } catch {}
    }, made).catch(() => {})
    await context.close()
  }
})

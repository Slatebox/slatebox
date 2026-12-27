// The view cull on a big course (perf-panzoom 2026-12-05: the AI course, 1,275 notes, flew at 7-8 fps at 4x CPU
// throttling; every viewBox write re-laid out the whole slate). The live presenter turns slate.viewCull on once its
// fonts are ready and every note's words are centred (viewCull.mjs). This spec holds it to its promises:
//   1. it is on for the course (a large slate only looked at): most notes are set aside at a stop (the perf smoke);
//   2. a culled view looks the same at rest: the overview and three stops at 1440 and 390, culled and not, differ on at
//      most 0.1% of pixels, and the camera frames each stop the same with the cull off;
//   3. measuring after it is on: a set-aside note measures through slate.viewCull.measure, a set-aside note whose words
//      change gets the same text fit and height as a laid-out one, and the stop's question and reveal stay measurable
//      when the learner looks far away (the player's answer guard, course-play answerCutOff, reads them on screen and
//      finds them cut off, so the camera comes back);
//   4. accessibility: every note in view is laid out (in the accessibility tree), and a Tab in the canvas turns the cull
//      off so a keyboard user reaches every note;
//   5. (player harness only, SLATEBOX_HARNESS=1) presenting with a phone following: a present-mode presenter and a
//      390-wide follower of the same slate, driven step by step as LiveStage drives a follower, both culled, each
//      showing every note in its own view.
// Against a local app or TEST as a fresh guest, or the player harness (SLATEBOX_PLAY_PATH with {uid}):
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3911 npx playwright test learn-view-cull.spec.mjs
// SLATEBOX_PLAY_PATH overrides the page (default /library/ai-2010-2026/play; `step` is added per stop).
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'
import { boardAhead, courseNotes, courseSlug, expectDrawnOnTheWay } from './lib/course-notes.mjs'
import { answerCutOff } from '../web/app/imports/api/common/learn/course-play.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Guest probes: a local app or test only.')
const PLAY = process.env.SLATEBOX_PLAY_PATH || '/library/ai-2010-2026/play'
const HARNESS = process.env.SLATEBOX_HARNESS === '1'
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' })
test.use({ viewport: { width: 1440, height: 900 } })
test.setTimeout(420000)
test.describe.configure({ mode: 'serial' })

const CULLED = 'data-sb-culled'
const COURSE = courseNotes(courseSlug(PLAY, 'ai-2010-2026'))

async function open(page, step = null) {
  const path = PLAY.replace('{uid}', 'vc-' + Math.random().toString(36).slice(2, 10))
  const q = [step ? `step=${encodeURIComponent(step)}` : '', 'probe=1'].filter(Boolean).join('&')
  await page.goto(ORIGIN + path + (path.includes('?') ? '&' : '?') + q, { timeout: 240000 })
  await page.waitForFunction(() => (document.querySelector('.sbp-host')?.sbpSlate?.nodes?.allNodes?.length || 0) > 500, null, { timeout: 240000 })
  await page.waitForFunction(() => document.querySelector('.sbp-host')?.sbpSlate?.viewCull?.enabled?.(), null, { timeout: 60000 })
  await rest(page)
}

/** Wait until the camera has been still for a second (the view at rest). */
async function rest(page) {
  await page.waitForFunction(() => {
    const svg = document.querySelector('.sbp-host svg')
    const vb = svg?.getAttribute('viewBox') || ''
    const w = window.__vcRest || (window.__vcRest = { vb: '', since: 0 })
    if (vb !== w.vb) { w.vb = vb; w.since = performance.now(); return false }
    return Boolean(vb) && performance.now() - w.since > 1200
  }, null, { timeout: 60000, polling: 200 })
  await page.waitForTimeout(400)
}

/** Share of pixels (0..1) whose color differs by more than `tol` on any channel between two PNG screenshots. */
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
const cull = (page, how) => page.evaluate(async (how) => {
  const vc = document.querySelector('.sbp-host').sbpSlate.viewCull
  if (how === 'off') vc.disable()
  else await vc.enable()
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  return vc.stats()
}, how)

/** Every note whose model box meets the view (slate units) is laid out: none set aside, none display:none. */
const viewWhole = (page, sel = '.sbp-host') => page.evaluate((sel) => {
  const root = document.querySelector(sel)
  const s = root.sbpSlate
  const vb = s.canvas.viewbox()
  let inView = 0
  const missing = []
  for (const n of s.nodes.allNodes) {
    const o = n.options
    if (!(o.x < vb.x + vb.width && o.x + o.width > vb.x && o.y < vb.y + vb.height && o.y + o.height > vb.y)) continue
    inView++
    const g = n.svgGroup?.node
    if (g && (g.hasAttribute('data-sb-culled') || getComputedStyle(g).display === 'none')) missing.push(String(o.id))
  }
  return { inView, missing }
}, sel)

let tour = null

test('the course is culled at a stop: most notes set aside, every note in view laid out (perf smoke)', async ({ page }) => {
  await open(page)
  const at = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    return { notes: s.nodes.allNodes.length, enabled: s.viewCull.enabled(), stats: s.viewCull.stats(), marked: document.querySelectorAll('[data-sb-culled]').length }
  })
  // The course is a really big one, read from its own data: until 2026-12-13 every board was drawn at the start and its notes
  // counted here. Since then (0a2c190024, a quicker first stop) a board is drawn when a move needs it, so the page holds
  // every note of the slate's own from the start, and the boards' only as they are reached (the test after this one). For
  // the same reason what must be set aside, here and below, is a share of the notes that are there and not a count.
  expect(COURSE.notes, 'the notes of the whole course').toBeGreaterThan(1000)
  expect(at.notes, 'every note of the slate\'s own is on the page').toBeGreaterThanOrEqual(COURSE.own)
  expect(at.enabled).toBe(true)
  expect(at.stats.culled).toBeGreaterThan(at.notes * 0.8)
  expect(at.marked).toBeGreaterThan(at.notes * 0.8)
  const whole = await viewWhole(page)
  expect(whole.inView).toBeGreaterThan(0)
  expect(whole.missing).toEqual([])
  // the stops, from the player's own tour (the step ids the address takes)
  tour = await page.evaluate(() => {
    const steps = window.__h?.state?.slates?.tour?.steps
    return steps ? steps.map((s) => ({ id: s.id, box: s.box, gate: s.gate?.component || null })) : null
  })
})

test('a board not yet reached is drawn when its move needs it', async ({ page }) => {
  await open(page, boardAhead(COURSE).before)
  await expectDrawnOnTheWay(page, COURSE)
})

for (const [vw, vh] of [[1440, 900], [390, 844]]) for (const pick of ['overview', 'first-board', 'predict', 'late']) {
  test(`looks the same at rest, culled or not, and frames the same: ${pick} at ${vw}`, async ({ page }) => {
    await page.setViewportSize({ width: vw, height: vh })
    const step = pick === 'overview' ? null
      : pick === 'first-board' ? (tour?.find((s) => s.gate)?.id ?? 'q-start-spectrum')
        : pick === 'predict' ? (tour?.find((s) => /^q-predict/.test(s.id))?.id ?? 'q-predict-alphago')
          : (tour ? tour[Math.floor(tour.length * 0.75)].id : null)
    test.skip(pick === 'late' && !step, 'the tour is read from the player harness')
    await open(page, step)
    const on = await page.evaluate(() => document.querySelectorAll('[data-sb-culled]').length)
    expect(on).toBeGreaterThan(500)
    const a = await shot(page)
    const a2 = await shot(page)
    const noise = await diffShare(page, a, a2)
    expect(await cull(page, 'off')).toMatchObject({ culled: 0 })
    const b = await shot(page)
    const share = await diffShare(page, a, b)
    console.log(`${pick} at ${vw} (${step || 'start'}): ${on} set aside; ${(share * 100).toFixed(3)}% of pixels differ (noise ${(noise * 100).toFixed(3)}%)`)
    expect(share).toBeLessThanOrEqual(0.001)
    // the camera frames the stop from the deck's boxes, not from what is drawn: refitted (a resize there and back)
    // with every note laid out and again culled, it comes to the same view
    const refit = async () => {
      await page.setViewportSize({ width: vw + 1, height: vh })
      await page.waitForTimeout(600)
      await page.setViewportSize({ width: vw, height: vh })
      await rest(page)
      return page.evaluate(() => document.querySelector('.sbp-host svg').getAttribute('viewBox'))
    }
    const vbOff = await refit()
    await cull(page, 'on')
    const vbOn = await refit()
    expect(await page.evaluate(() => document.querySelectorAll('[data-sb-culled]').length)).toBeGreaterThan(500)
    const nums = (s) => s.split(/[ ,]+/).map(Number)
    nums(vbOff).forEach((v, k) => expect(Math.abs(v - nums(vbOn)[k])).toBeLessThan(0.5))
  })
}

test('measuring after the cull is on: measure(), a text fit on a set-aside note, the stop held for the answer guard', async ({ page }) => {
  const step = tour?.find((s) => /^q-predict/.test(s.id))?.id ?? 'q-predict-alphago'
  await open(page, step)
  // a. a set-aside note measures as nothing, and as itself through measure()
  const m = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const far = s.nodes.allNodes.find((n) => n.svgGroup?.node?.hasAttribute('data-sb-culled') && n.textElement && n.options.width > 80)
    const g = far.svgGroup.node
    const plain = g.getBoundingClientRect()
    const through = s.viewCull.measure(() => g.getBoundingClientRect())
    return { id: far.options.id, plain: plain.width + plain.height, through: through.width, after: g.hasAttribute('data-sb-culled') }
  })
  expect(m.plain).toBe(0)
  expect(m.through).toBeGreaterThan(0)
  expect(m.after).toBe(true)

  // b. words changed on a set-aside note: the same fit and height as when it is laid out
  const fit = await page.evaluate(async () => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const n = s.nodes.allNodes.find((x) => x.svgGroup?.node?.hasAttribute('data-sb-culled') && x.textElement && !x.nestedSvg && !x.isCustomShape?.() && x.options.text && x.options.width >= 160 && x.options.width <= 600 && x.options.height >= 40 && x.options.height < 200)
    const o = { text: n.options.text, width: n.options.width, height: n.options.height }
    const long = Array.from({ length: 240 }, (_, k) => `word${k}`).join(' ')
    const read = () => ({ height: Math.round(n.options.height), transform: n.textElement.node.getAttribute('transform') || '', culled: n.svgGroup.node.hasAttribute('data-sb-culled') })
    n.setText(long)
    const culledFit = read()
    n.setText(o.text)
    n.setSize(o.width, o.height)
    s.viewCull.disable()
    n.setText(long)
    const shownFit = read()
    n.setText(o.text)
    n.setSize(o.width, o.height)
    await s.viewCull.enable()
    return { id: n.options.id, culledFit, shownFit, before: o.height }
  })
  console.log('text fit on a set-aside note', JSON.stringify(fit))
  expect(fit.culledFit.culled).toBe(true)
  expect(fit.culledFit.height).toBe(fit.shownFit.height)
  expect(fit.culledFit.transform).toBe(fit.shownFit.transform)
  expect(fit.culledFit.height > fit.before || fit.culledFit.transform !== '').toBe(true)

  // c. the stop's question and reveal stay laid out wherever the learner looks: far away, they measure as themselves
  //    and read as cut off (the player's guard then brings the camera back to the stop)
  const ids = { prompt: `${step}__prompt`, reveal: `${step}__reveal` }
  const guard = await page.evaluate(async (ids) => {
    const root = document.querySelector('.sbp-host')
    const s = root.sbpSlate
    const vb = s.canvas.viewbox()
    s.canvas.viewbox(vb.x + 30000, vb.y + 9000, vb.width / 4, vb.height / 4)
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    const frame = root.getBoundingClientRect()
    const box = (id) => {
      const g = document.querySelector(`g[data-node-id="${id}"]`)
      if (!g) return null
      const r = g.getBoundingClientRect()
      return { culled: g.hasAttribute('data-sb-culled'), left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: r.width, h: r.height }
    }
    const rects = [box(ids.prompt), box(ids.reveal)].filter(Boolean)
    const stats = s.viewCull.stats(), notes = s.nodes.allNodes.length
    s.canvas.viewbox(vb.x, vb.y, vb.width, vb.height)
    return { rects, frame: { left: frame.left, right: frame.right, top: frame.top, bottom: frame.bottom }, stats, notes }
  }, ids)
  expect(guard.rects.length).toBeGreaterThanOrEqual(1)
  for (const r of guard.rects) {
    expect(r.culled).toBe(false)
    expect(r.w).toBeGreaterThan(0)
  }
  // the player's own guard, on what it reads (CourseSlatePlayer frameAnswer: the notes' and the host's screen rects)
  expect(answerCutOff(guard.rects, guard.frame)).toBe(true)
  expect(guard.stats.culled).toBeGreaterThan(guard.notes * 0.8)
})

test('accessibility: every note in view is laid out; a Tab in the canvas turns the cull off for keyboard users', async ({ page }) => {
  const step = tour?.find((s) => s.gate)?.id ?? 'q-start-spectrum'
  await open(page, step)
  const whole = await viewWhole(page)
  expect(whole.inView).toBeGreaterThan(3)
  expect(whole.missing).toEqual([])
  // what is on screen keeps its name for a screen reader
  const named = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const vb = s.canvas.viewbox()
    const n = s.nodes.allNodes.find((x) => x.options.text && x.options.x > vb.x && x.options.x + x.options.width < vb.x + vb.width && x.options.y > vb.y && x.options.y + x.options.height < vb.y + vb.height)
    const g = n?.svgGroup?.node
    return g ? { label: g.getAttribute('aria-label'), shown: getComputedStyle(g).display !== 'none' } : null
  })
  expect(named?.shown).toBe(true)
  expect(named?.label || '').not.toBe('')
  await expect(page.getByRole('group', { name: 'Answer by keyboard' }).getByRole('button').first(), 'the way to answer with the keyboard').toBeVisible()
  // (a course board is answered from its keyboard row, so its notes leave the tab order; one still takes the focus)
  const id = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const vb = s.canvas.viewbox()
    const n = s.nodes.allNodes.find((x) => x.options.x > vb.x && x.options.x + x.options.width < vb.x + vb.width && x.options.y > vb.y && x.options.y + x.options.height < vb.y + vb.height && x.svgGroup?.node?.hasAttribute('tabindex'))
    return n ? String(n.options.id) : null
  })
  expect(id).not.toBeNull()
  await page.evaluate((id) => document.querySelector(`g[data-node-id="${id}"]`).focus({ preventScroll: true }), id)
  await page.keyboard.press('Tab')
  const after = await page.evaluate(() => {
    const s = document.querySelector('.sbp-host').sbpSlate
    return { enabled: s.viewCull.enabled(), marked: document.querySelectorAll('[data-sb-culled]').length }
  })
  expect(after).toEqual({ enabled: false, marked: 0 })
})

test('presenting with a phone following: presenter and 390-wide follower both culled, each view whole (player harness)', async ({ page }) => {
  test.skip(!HARNESS, 'mounts the live presenter directly: the player harness serves its modules')
  await open(page)
  const presenterPath = '/@fs' + new URL('../web/app/imports/ui/components/presentations/livePresenter.mjs', import.meta.url).pathname
  const out = await page.evaluate(async (presenterPath) => {
    const s = document.querySelector('.sbp-host').sbpSlate
    const slateJSON = s.exportJSON ? s.exportJSON() : s.toJSON()
    const steps = window.__h.state.slates.tour.steps.filter((x) => x.box).slice(0, 12).map((x) => ({ box: x.box, lit: 'all', own: [], camera: x.camera }))
    const deck = { version: 5, steps }
    const { mountLiveDeck } = await import(presenterPath)
    const { Slatebox } = window
    const mk = (w, h) => { const d = document.createElement('div'); Object.assign(d.style, { position: 'fixed', left: '0', top: '0', width: w + 'px', height: h + 'px', zIndex: 10 }); document.body.appendChild(d); return d }
    const presenter = await mountLiveDeck({ host: mk(1200, 700), Slatebox, slateJSON: JSON.parse(JSON.stringify(slateJSON)), deck, reduced: true })
    const follower = await mountLiveDeck({ host: mk(390, 700), Slatebox, slateJSON: JSON.parse(JSON.stringify(slateJSON)), deck, reduced: true })
    const tick = () => new Promise((r) => setTimeout(r, 400))
    for (let k = 0; k < 40 && !(presenter.slate.viewCull.enabled() && follower.slate.viewCull.enabled()); k++) await tick()
    const whole = (sl) => {
      const vb = sl.canvas.viewbox()
      let inView = 0; let missing = 0
      for (const n of sl.nodes.allNodes) {
        const o = n.options
        if (!(o.x < vb.x + vb.width && o.x + o.width > vb.x && o.y < vb.y + vb.height && o.y + o.height > vb.y)) continue
        inView++
        if (n.svgGroup?.node?.hasAttribute('data-sb-culled')) missing++
      }
      return { inView, missing, culled: sl.viewCull.stats().culled }
    }
    const seen = []
    for (const i of [0, 3, 7, 11]) {
      await presenter.goTo(i)
      await follower.goTo(i)
      await tick()
      seen.push({ i, p: whole(presenter.slate), f: whole(follower.slate), pi: presenter.index(), fi: follower.index() })
    }
    presenter.destroy(); follower.destroy()
    return seen
  }, presenterPath)
  for (const s of out) {
    expect(s.fi).toBe(s.pi)
    expect(s.p.inView).toBeGreaterThan(0)
    expect(s.f.inView).toBeGreaterThan(0)
    expect(s.p.missing).toBe(0)
    expect(s.f.missing).toBe(0)
    expect(s.p.culled).toBeGreaterThan(500)
    expect(s.f.culled).toBeGreaterThan(500)
  }
})

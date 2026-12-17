// The hand-off from the server's picture of a slate to the live canvas, in a real browser (canvas hand-off CLS,
// 2026-12-16). PROD v2.51.0 read Lighthouse mobile CLS 0.029 on /canvas/4a3f28d306 in one run of 13. A layout-shift
// probe with sources (slow 4G, CPU 4x, a phone) read it in every run: the server's architecture viewer bar laid out in a
// stand-in face, then 52 px taller once Manrope came (arch-bar-shell.mjs), and at the swap itself the header's name
// going from 'Untitled slate' to the slate's name and its 'Public' line, moving Sign in (shell-header.mjs).
//
// Each run opens the slate in a fresh phone context (no cache, no session) on a slow link with the CPU 4x slower and
// checks, at the swap (the frame before html.sb-drawn and the frame after):
//   - the server's picture (#sb-canvas .sb-canvas-view) and the live canvas (#slateCanvas) have the same box;
//   - the header's name, its line and every header button keep their boxes;
//   - the server's viewer bar (#sb-arch-bar), where the slate has one, keeps its box, and was never seen at another;
//   - the page's layout shift (not after input) stays at or under 0.005, the CLS gate.
//
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3000 SLATEBOX_HANDOFF_SLATES=4a3f28d306 \
//     npx playwright test -c playwright.config.mjs canvas-handoff-cls.spec.mjs
// SLATEBOX_HANDOFF_SLATES: public (or Living architecture) slates' share ids, comma separated; SLATEBOX_HANDOFF_RUNS
// (default 10) runs each. SLATEBOX_CHROMIUM names a Chromium executable. Read only: it makes nothing.
import { devices, expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SLATES = String(process.env.SLATEBOX_HANDOFF_SLATES || '').split(',').map((s) => s.trim()).filter(Boolean)
const RUNS = Math.max(1, Number(process.env.SLATEBOX_HANDOFF_RUNS) || 10)
test.use(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : {})
test.setTimeout(60000 + RUNS * 60000)

// A mid-range phone, as Lighthouse's mobile run sizes it.
const { defaultBrowserType, ...pixel } = devices['Pixel 7'] // eslint-disable-line no-unused-vars
const PHONE = { ...pixel, viewport: { width: 412, height: 823 }, deviceScaleFactor: 1.75 }
const CLS_GATE = 0.005

// Watches from the first byte: layout shift with what moved, and every frame's boxes until the frame after the swap.
const watch = () => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.width || r.height ? [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 10) / 10) : null }
  const headerBoxes = () => {
    const bar = document.querySelector('.sb-board-toolbar')
    if (!bar) return null
    const out = {}
    const name = bar.querySelector('.sb-board-title strong')
    out.name = box(name)
    out.nameText = name?.textContent ?? null
    out.line = box(bar.querySelector('.sb-board-presence'))
    bar.querySelectorAll('button, a').forEach((el, i) => { out['b' + i + ':' + (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)] = box(el) })
    return out
  }
  const take = () => {
    const bar = document.getElementById('sb-arch-bar')
    const shown = bar && !bar.hidden && getComputedStyle(bar).visibility === 'visible' && getComputedStyle(bar).display !== 'none'
    return { at: Math.round(performance.now()), hasBar: Boolean(bar), view: box(document.querySelector('#sb-canvas .sb-canvas-view')), canvas: box(document.getElementById('slateCanvas')), header: headerBoxes(), bar: shown ? box(bar) : null }
  }
  window.__handoff = { shift: 0, shifted: [], before: null, after: null, bars: [] }
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue
        window.__handoff.shift += e.value
        for (const { node, previousRect: a, currentRect: b } of e.sources || []) {
          const what = node?.nodeType === 1 ? node.nodeName + (node.id ? '#' + node.id : '') + (typeof node.className === 'string' && node.className ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.') : '') : String(node?.nodeName || '?')
          window.__handoff.shifted.push(`${e.value.toFixed(4)} at ${Math.round(e.startTime)} ms ${what} ${Math.round(a.x)},${Math.round(a.y)} ${Math.round(a.width)}x${Math.round(a.height)} -> ${Math.round(b.x)},${Math.round(b.y)} ${Math.round(b.width)}x${Math.round(b.height)}`)
        }
      }
    }).observe({ type: 'layout-shift', buffered: true })
  } catch { /* no layout-shift entries in this browser */ }
  const frame = () => {
    const h = window.__handoff
    const drawn = document.documentElement?.classList.contains('sb-drawn')
    const now = take()
    if (now.bar && !h.bars.some((b) => String(b) === String(now.bar))) h.bars.push(now.bar)
    if (!drawn) { h.before = now; requestAnimationFrame(frame); return }
    h.after = now
  }
  requestAnimationFrame(frame)
}

const same = (a, b) => Boolean(a && b) && a.every((v, i) => Math.abs(v - b[i]) <= 0.5)

for (const shareId of SLATES) {
  test(`/canvas/${shareId}: the server's picture hands off to the live canvas with nothing moving (${RUNS} slow phone runs)`, async ({ browser }) => {
    const problems = []
    const shifts = []
    for (let run = 0; run < RUNS; run++) {
      const context = await browser.newContext(PHONE)
      // every other run as a return visit (the cookie notice answered): the server's viewer bar shows from the first
      // paint then; on a first visit it waits, unseen, for the notice (owner 2026-12-17, arch-bar-shell.mjs)
      const answered = run % 2 === 1
      if (answered) await context.addCookies([{ name: 'CookieConsent', value: 'true', url: ORIGIN }])
      try {
        const page = await context.newPage()
        const cdp = await context.newCDPSession(page)
        await cdp.send('Network.enable')
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
        // Lighthouse's slow 4G (150 ms, 1.6 Mbps down) and its 4x CPU
        await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6 * 1024 * 1024 / 8, uploadThroughput: 750 * 1024 / 8 })
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        await page.addInitScript(watch)
        await page.goto(`${ORIGIN}/canvas/${shareId}`, { waitUntil: 'load', timeout: 90000 })
        await page.waitForFunction(() => Boolean(window.__handoff?.after), null, { timeout: 60000 })
        await page.waitForTimeout(1500)
        const h = await page.evaluate(() => window.__handoff)
        const say = (what) => problems.push(`run ${run + 1}: ${what}`)
        shifts.push(Number(h.shift.toFixed(4)))
        if (!h.before?.view) say('no server picture before the swap (is the slate public?)')
        else if (!same(h.before.view, h.after.canvas)) say(`server picture ${h.before.view} vs live canvas ${h.after.canvas}`)
        const hb = h.before?.header
        const ha = h.after?.header
        if (hb && ha) {
          if (hb.nameText !== ha.nameText) say(`header name '${hb.nameText}' -> '${ha.nameText}'`)
          for (const key of new Set([...Object.keys(hb), ...Object.keys(ha)])) {
            if (key === 'nameText') continue
            if (String(hb[key]) !== String(ha[key]) && !same(hb[key], ha[key])) say(`header ${key} ${hb[key]} -> ${ha[key]}`)
          }
        }
        if (h.bars.length > 1) say(`viewer bar seen at ${h.bars.length} boxes: ${h.bars.map(String).join(' | ')}`)
        if (h.before?.hasBar && answered && h.bars.length === 0) say('a return visit saw no viewer bar')
        if (!answered && h.bars.length > 0) say('a first visit saw the viewer bar beside the cookie notice')
        if (h.shift > CLS_GATE) say(`layout shift ${h.shift.toFixed(4)} > ${CLS_GATE}: ${h.shifted.join('; ')}`)
      } finally {
        await context.close()
      }
    }
    console.log(`/canvas/${shareId} layout shift per run: ${shifts.join(' ')}`)
    expect(problems, problems.join('\n')).toEqual([])
  })
}

test('names a slate to measure', () => {
  test.skip(SLATES.length > 0, 'slates named')
  test.skip(true, 'SLATEBOX_HANDOFF_SLATES names none: nothing measured')
})

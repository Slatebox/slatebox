// Connect to… on a phone (wave-9 walk, 2026-12-12: a phone at 390 could not connect two notes). Needs no running app:
// it serves the app's own files and the engine it bundles (web/app/node_modules/slateboxjs) from this checkout.
//   1. The real engine at 390 with a touch screen: every note answers canConnect false (PHONE_NOTE_LIMITS, as
//      Canvas.jsx's nodeCapabilities does on a phone), so a plain add is refused; connectNotes (phoneConnect.mjs) with
//      the page's lift makes one line, sent like any line (onSlateChanged addRelationship), and the limit is back after.
//   2. The 390 layout: the simple note bar with Connect (Text, Color, Style, Ask, Connect, Delete) fits the screen with
//      thumb-sized buttons, and the "Connecting." chip with its Cancel sits inside the screen, from bar.css itself.
// Run: npx playwright test -c scripts/playwright.config.mjs phone-connect.spec.mjs
import { test, expect } from '@playwright/test'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const TYPES = { '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.json': 'application/json' }
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }

let server
let origin
test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([/\\])+/, '')
    if (path === '' || path === 'index.html') {
      res.writeHead(200, { 'content-type': 'text/html' })
      res.end('<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0"><div id="slate" style="width:390px;height:700px"></div></body></html>')
      return
    }
    const file = join(root, path)
    if (!file.startsWith(root)) { res.writeHead(403); res.end(); return }
    try {
      const body = await readFile(file)
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(() => new Promise((done) => server.close(done)))

test('the real engine at 390: the phone refuses a plain line, Connect to… makes one, sent and saved like any line', async ({ browser }) => {
  const context = await browser.newContext(PHONE)
  const page = await context.newPage()
  await page.goto(`${origin}/`)
  const result = await page.evaluate(async () => {
    const { default: SlateboxJS } = await import('/web/app/node_modules/slateboxjs/dist/slateboxjs.mjs')
    const { PHONE_NOTE_LIMITS } = await import('/web/app/imports/ui/common/phoneView.mjs')
    const { connectNotes, phoneConnectStep } = await import('/web/app/imports/ui/common/phoneConnect.mjs')
    const sent = []
    let lifted = false
    const slate = SlateboxJS('#slate', {
      viewPort: { originalWidth: 390, originalHeight: 700 },
      events: {
        // Canvas.jsx: mergeNoteLimits(roleNoteLimits(node), onPhone && !phoneLineLifted.current && PHONE_NOTE_LIMITS, ...)
        nodeCapabilities: () => (lifted ? null : PHONE_NOTE_LIMITS),
        onSlateChanged: (pkg) => sent.push(pkg?.type),
      },
    })
    // the engine's Slate (the page's slate.current.v2)
    const v2 = slate
    const a = v2.addNode({ id: 'a', x: 20, y: 40, width: 140, height: 70, text: 'Idea' })
    const b = v2.addNode({ id: 'b', x: 200, y: 300, width: 140, height: 70, text: 'Next step' })
    // a note builds its parts asynchronously (Node.ready)
    await Promise.all([a.ready, b.ready])
    const lift = (add) => { lifted = true; try { return add() } finally { lifted = false } }
    const before = { canConnect: v2.capabilitiesOf(a).canConnect, ids: [a?.id, b?.id], rel: typeof a?.relationships?.addAssociation }
    const plain = connectNotes(v2, a, b)
    // the tap on note B is the selection the page reads: another single note connects
    const step = phoneConnectStep({ fromId: 'a' }, { kind: 'node', ids: ['b'] })
    const made = connectNotes(v2, a, b, { lift })
    return {
      before,
      plain,
      step,
      made,
      has: a.relationships.hasAssociationId(made.associationId),
      after: v2.capabilitiesOf(a).canConnect,
      drawn: Boolean(document.querySelector('#slate svg path')),
      sent,
    }
  })
  expect(result.before.canConnect).toBe(false)
  expect(result.plain).toEqual({ ok: false, why: 'refused' })
  expect(result.step).toEqual({ action: 'connect', toId: 'b' })
  expect(result.made.ok).toBe(true)
  expect(result.has).toBe(true)
  expect(result.after).toBe(false)
  expect(result.drawn).toBe(true)
  expect(result.sent).toContain('addRelationship')
  await context.close()
})

test('the 390 layout: the simple bar with Connect fits with thumb-sized buttons, and the chip and its Cancel sit on screen', async ({ browser }) => {
  const context = await browser.newContext(PHONE)
  const page = await context.newPage()
  await page.goto(`${origin}/`)
  const css = await readFile(join(root, 'web/app/imports/ui/components/stylebar/bar.css'), 'utf8')
  const icon = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>'
  const button = (label, words, extra = '') => `<button type="button" class="sb-btn sb-phone-btn${extra}" aria-label="${label}">${icon}<span>${words}</span></button>`
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head>
    <body style="margin:0;font-family:system-ui">
      <div class="sb-style-layer" style="position:fixed;inset:0;--sb-surface:#fff;--sb-ink:#1b1f1d;--sb-border:#c6d1bf">
        <div class="sb-style-anchor" style="position:absolute;left:8px;top:300px">
          <div class="sb-style-bar" data-mode="phone" data-simple="true" role="toolbar" aria-label="Note">
            ${button('Edit text', 'Text')}${button('Color', 'Color')}${button('Style', 'Style')}${button('Ask Slatebox about this note', 'Ask')}${button('Connect to another note', 'Connect')}${button('Delete', 'Delete', ' sb-danger')}
          </div>
        </div>
        <div class="sb-line-tool-status" role="status" aria-label="Connecting notes" data-mode="phone">
          <span class="sb-line-tool-status__text"><strong>Connecting.</strong> Tap the note to connect to.</span>
          <button type="button" class="sb-line-tool-status__cancel">Cancel</button>
        </div>
      </div>
    </body></html>`)
  const bar = await page.getByRole('toolbar', { name: 'Note' }).boundingBox()
  // six buttons at their full width: only a bar of seven makes them narrower on this screen
  for (const width of await page.locator('.sb-phone-btn').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width))) expect(width).toBeGreaterThanOrEqual(56)
  expect(bar.x).toBeGreaterThanOrEqual(0)
  expect(bar.x + bar.width).toBeLessThanOrEqual(390)
  for (const name of ['Edit text', 'Color', 'Style', 'Ask Slatebox about this note', 'Connect to another note', 'Delete']) {
    const box = await page.getByRole('button', { name, exact: true }).boundingBox()
    expect(box.width, name).toBeGreaterThanOrEqual(44)
    expect(box.height, name).toBeGreaterThanOrEqual(44)
    expect(box.x + box.width, name).toBeLessThanOrEqual(390)
  }
  // one row: every button on the bar's line
  const tops = await page.locator('.sb-phone-btn').evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)))
  expect(new Set(tops).size).toBe(1)
  const chip = await page.getByRole('status', { name: 'Connecting notes' }).boundingBox()
  expect(chip.x).toBeGreaterThanOrEqual(0)
  expect(chip.x + chip.width).toBeLessThanOrEqual(390)
  expect(chip.y + chip.height).toBeLessThanOrEqual(844)
  // above the floating undo/redo pill and zoom slider, which reach about 166px up from the canvas's foot (r2w2-1213 walk:
  // at bottom 52px they covered "Connecting." and Cancel)
  expect(844 - (chip.y + chip.height), 'clear of the floating controls').toBeGreaterThanOrEqual(166)
  const cancel = await page.getByRole('button', { name: 'Cancel' }).boundingBox()
  expect(cancel.height).toBeGreaterThanOrEqual(44)
  expect(cancel.width).toBeGreaterThanOrEqual(44)
  await context.close()
})

for (const width of [390, 360, 320]) test(`the note bar with Replace, on a note that shows a picture, keeps all seven buttons on a ${width}-wide screen`, async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE, viewport: { width, height: 640 } })
  const page = await context.newPage()
  await page.goto(`${origin}/`)
  const css = await readFile(join(root, 'web/app/imports/ui/components/stylebar/bar.css'), 'utf8')
  const words = ['Text', 'Color', 'Style', 'Replace', 'Ask', 'Connect', 'Delete']
  await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head>
    <body style="margin:0"><div class="sb-style-layer" style="position:fixed;inset:0">
      <div class="sb-style-bar" data-mode="phone" data-simple="true" role="toolbar" aria-label="Note" style="left:8px;top:300px">
        ${words.map((word) => `<button type="button" class="sb-btn sb-phone-btn"><svg viewBox="0 0 24 24"></svg><span>${word}</span></button>`).join('')}
      </div></div></body></html>`)
  const at = await page.locator('.sb-phone-btn').evaluateAll((els) => els.map((el) => { const box = el.getBoundingClientRect(), text = el.querySelector('span').getBoundingClientRect(); return { left: box.left, right: box.right, top: box.top, width: box.width, from: text.left, to: text.right } }))
  expect(at.at(-1).right).toBeLessThanOrEqual(width - 8)
  expect(new Set(at.map((box) => Math.round(box.top))).size).toBe(1)
  for (const [i, box] of at.entries()) {
    expect(box.width, words[i]).toBeGreaterThanOrEqual(width < 360 ? 40 : 44)
    if (i) expect(box.from, `${words[i - 1]} and ${words[i]} apart`).toBeGreaterThan(at[i - 1].to)
  }
  await context.close()
})

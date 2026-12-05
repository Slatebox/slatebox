// The course player's end-of-course notes laid out in a real browser, on a phone (390 by 844, touch) and a desktop
// (1440 by 900), from the components themselves (bundled with esbuild, drawn by React and MUI in Chromium):
//   - the claim box (CourseClaimSaid.jsx: a guest's "Make a free account to claim your badge"): its width is set, so on a
//     phone it spans the screen less 12 px a side (it had shrunk to half the screen, a word a line, and its button
//     spilled over the badge card); centered; its button inside it; its words a few lines, not one word a line.
//   - the certificate note (CertificateToast.jsx): above the course's Back and Next (the learn controls, laid out with the
//     presenter's own CSS), never over them; View certificate and a close button; Close takes it away.
//
//   node --test scripts/course-player-phone.test.mjs
// Needs Playwright's Chromium (or SLATEBOX_CHROMIUM) and esbuild (ESBUILD, else the engine's own, else npx esbuild).
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const APP = join(REPO, 'web/app')
const learn = join(APP, 'imports/ui/components/learn')

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }

function bundle(work) {
  writeFileSync(join(work, 'entry.jsx'), `
import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import CourseClaimSaid from ${JSON.stringify(join(learn, 'CourseClaimSaid.jsx'))}
import CertificateToast from ${JSON.stringify(join(learn, 'CertificateToast.jsx'))}
import { CSS } from ${JSON.stringify(join(APP, 'imports/ui/components/presentations/livePresenter.mjs'))}
import { LEARN_WORDS } from ${JSON.stringify(join(APP, 'imports/ui/components/presentations/learnMode.mjs'))}
import { claimAction, eraPalette } from ${JSON.stringify(join(APP, 'imports/api/common/learn/course-play.mjs'))}

// the learn controls as the presenter makes them (livePresenter.mjs), under its own CSS
const style = document.createElement('style')
style.textContent = CSS
document.head.append(style)
const host = document.createElement('div')
host.className = 'sbp-host sbp-learn'
const controls = document.createElement('div')
controls.className = 'sbp-learn-controls'
controls.setAttribute('data-learn-controls', '')
const button = (attr, words) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute(attr, ''); b.textContent = words; return b }
const where = document.createElement('span')
where.className = 'sbp-learn-where'
where.textContent = '80 / 80'
controls.append(button('data-learn-back', LEARN_WORDS.back), where, button('data-learn-next', LEARN_WORDS.next))
host.append(controls)
document.getElementById('stage').append(host)

const palette = eraPalette(null, null)
const said = claimAction({ guest: true })
function Notes() {
  const [earned, setEarned] = useState({ verifyUrl: 'https://example.test/verify/c1', certificateId: 'c1' })
  window.toastClosed = !earned
  return (
    <>
      <CourseClaimSaid said={said} top={160} palette={palette} signupHref="/signup?course=ai-2010-2026" onGo={() => {}} />
      {earned && <CertificateToast credential={earned} title="AI history: 2010 to 2026" onClose={() => setEarned(null)} />}
    </>
  )
}
createRoot(document.getElementById('notes')).render(<Notes />)
window.harnessReady = true
`)
  writeFileSync(join(work, 'index.html'), '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><style>html,body{margin:0;height:100%;background:#15110e}#stage,#notes{position:fixed;inset:0}#notes{pointer-events:none}#notes>*{pointer-events:auto}</style></head><body><div id="stage"></div><div id="notes"></div><script type="module" src="entry.js"></script></body></html>')
  const engineDir = realpathSync(join(APP, 'node_modules/slateboxjs'))
  const esbuild = process.env.ESBUILD || [join(REPO, 'node_modules/.bin/esbuild'), join(engineDir, 'node_modules/.bin/esbuild')].find((p) => existsSync(p))
  const args = ['entry.jsx', '--bundle', '--format=esm', '--outfile=entry.js', '--log-level=warning', '--jsx=automatic', '--define:process.env.NODE_ENV="production"']
  const env = { ...process.env, NODE_PATH: join(APP, 'node_modules') }
  if (esbuild) execFileSync(esbuild, args, { cwd: work, env, stdio: 'inherit' })
  else execFileSync('npx', ['--yes', 'esbuild', ...args], { cwd: work, env, stdio: 'inherit' })
}

const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom

test('the claim box and the certificate note at 390 and 1440: full width, centered, and never over Back and Next', { timeout: 180000 }, async (t) => {
  const work = mkdtempSync(join(tmpdir(), 'course-player-phone-'))
  t.after(() => rmSync(work, { recursive: true, force: true }))
  bundle(work)
  const TYPES = { '.html': 'text/html', '.js': 'text/javascript' }
  const server = createServer((req, res) => {
    const path = join(work, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '') || 'index.html')
    if (!path.startsWith(work) || !existsSync(path)) { res.writeHead(404); res.end(); return }
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' })
    res.end(readFileSync(path))
  }).listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  t.after(() => new Promise((r) => server.close(r)))
  const origin = `http://127.0.0.1:${server.address().port}`

  const { chromium } = createRequire(import.meta.url)('playwright')
  const browser = await chromium.launch(process.env.SLATEBOX_CHROMIUM ? { executablePath: process.env.SLATEBOX_CHROMIUM } : {})
  t.after(() => browser.close())

  for (const [name, device] of [['phone 390', PHONE], ['desktop 1440', DESKTOP]]) {
    const context = await browser.newContext(device)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto(`${origin}/index.html`)
    await page.waitForFunction(() => window.harnessReady)
    await page.locator('[data-certificate-toast]').waitFor({ state: 'visible' })
    await page.waitForTimeout(400) // the Snackbar's grow-in
    const vw = device.viewport.width

    const claim = await page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
      const box = document.querySelector('[data-course-claim-said]')
      const words = box.querySelector('[data-course-claim-words]')
      const signup = box.querySelector('[data-course-claim-signup]')
      return { box: rect(box), words: rect(words), signup: rect(signup), lineHeight: parseFloat(getComputedStyle(words).lineHeight), href: signup.getAttribute('href'), text: words.textContent }
    })
    const want = Math.min(560, vw - 24)
    assert.ok(Math.abs(claim.box.width - want) <= 1, `${name}: the claim box is ${claim.box.width}px wide, not ${want}px`)
    assert.ok(Math.abs(claim.box.left - (vw - want) / 2) <= 1, `${name}: the claim box is centered (left ${claim.box.left})`)
    assert.ok(claim.box.left >= 0 && claim.box.right <= vw, `${name}: the claim box is on screen`)
    assert.ok(claim.signup.left >= claim.box.left && claim.signup.right <= claim.box.right && claim.signup.top >= claim.box.top && claim.signup.bottom <= claim.box.bottom,
      `${name}: Make a free account stays inside the claim box`)
    assert.ok(claim.words.width >= 240, `${name}: the words have room (${claim.words.width}px), not a word a line`)
    assert.ok(claim.words.height <= claim.lineHeight * 3 + 1, `${name}: the words take at most three lines (${claim.words.height}px at ${claim.lineHeight}px a line)`)
    assert.match(claim.text, /Make a free account to claim your badge/)
    assert.equal(claim.href, '/signup?course=ai-2010-2026')

    const toast = await page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height } }
      const note = document.querySelector('[data-certificate-toast]')
      return {
        note: rect(note),
        controls: rect(document.querySelector('[data-learn-controls]')),
        buttons: [...document.querySelectorAll('[data-learn-controls] button, [data-learn-controls] .sbp-learn-where')].map((el) => ({ name: el.textContent, ...rect(el) })),
        view: note.querySelector('a[href="https://example.test/verify/c1"]')?.textContent || '',
        close: Boolean(note.querySelector('[data-certificate-close][aria-label="Close"]')),
      }
    })
    assert.equal(toast.buttons.length, 3)
    for (const control of toast.buttons) assert.ok(!overlaps(toast.note, control), `${name}: the certificate note covers ${control.name}`)
    assert.ok(toast.note.bottom <= toast.controls.top, `${name}: the note (foot ${toast.note.bottom}) sits above the learn controls (top ${toast.controls.top})`)
    assert.ok(toast.note.left >= 0 && toast.note.right <= vw && toast.note.top >= 0, `${name}: the note is on screen`)
    assert.equal(toast.view, 'View certificate')
    assert.ok(toast.close, `${name}: the note has a close button`)

    // Back and Next take a press while the note is up (nothing lies over them)
    for (const attr of ['data-learn-back', 'data-learn-next']) {
      const hit = await page.evaluate((a) => { const b = document.querySelector(`[${a}]`).getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return Boolean(el?.closest(`[${a}]`)) }, attr)
      assert.ok(hit, `${name}: ${attr} is reachable while the note is up`)
    }
    await page.locator('[data-certificate-close]').click()
    await page.waitForFunction(() => window.toastClosed === true)
    await page.locator('[data-certificate-toast]').waitFor({ state: 'detached' })
    assert.deepEqual(errors, [], `${name}: no page errors`)
    await context.close()
  }
})

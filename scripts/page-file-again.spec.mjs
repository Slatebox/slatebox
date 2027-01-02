// The app's main file lost on its way (TEST, 2026-12-23: one lost request, and the card "Slatebox did not finish loading"):
// the page asks for it once more by itself. A real browser, the page as the server sends it (client/main.html, the sign-in
// form and the bundle's loader), and a server here that loses the file; a few lines stand for the app. The real app:
// crash-guard.spec.mjs and auth-shell.spec.mjs, against a server.
//   npx playwright test -c scripts/playwright.config.mjs page-file-again.spec.mjs
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { expect, test } from '@playwright/test'
import { authShellHead, authShellHtml } from '../web/app/server/first-load/auth-shell.mjs'
import { BUNDLE_LOADER, bundleTag } from '../web/app/server/first-load/bundle-after-paint.mjs'

const html = readFileSync(new URL('../web/app/client/main.html', import.meta.url), 'utf8')
const APP = `/* ${'x'.repeat(200000)} */
window.ran = (window.ran || 0) + 1; window.config = __meteor_runtime_config__.ROOT
document.getElementById('react-target').textContent = 'The app'; window.sbPage.up()`
const sri = createHash('sha512').update(APP).digest('base64')
const card = (page) => page.getByRole('alertdialog', { name: 'Slatebox did not finish loading' })

let server, origin, faults = [], asked = [], held = []
test.beforeAll(async () => {
  server = createServer((request, response) => {
    const url = new URL(request.url, 'http://x')
    if (!url.searchParams.has('meteor_js_resource')) {
      if (!['/login', '/canvas/a1'].includes(url.pathname)) { response.writeHead(404).end(); return }
      const login = url.pathname === '/login'
      const page = html.replace('</head>', `${login ? authShellHead() : ''}</head>`).replace('<body>', `<body>${login ? authShellHtml('login', {}) : ''}`)
        .replace('</body>', `<script>__meteor_runtime_config__ = { ROOT: 'here' }</script>${bundleTag({ url: '/3aed.js?meteor_js_resource=true', sri }, { sriMode: 'anonymous' })}${BUNDLE_LOADER}</body>`)
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(`<!DOCTYPE html><html>${page}</html>`)
      return
    }
    asked.push(Date.now())
    const fault = faults.shift()
    // (an answer that has begun: one that never does, on a connection used before, Chromium asks for again by itself)
    if (['hangs', 'dropped', 'cut'].includes(fault)) {
      response.writeHead(200, { 'content-type': 'text/javascript', 'content-length': APP.length })
      response.write(APP.slice(0, fault === 'cut' ? 90000 : 1))
      if (fault === 'hangs') held.push(response); else setTimeout(() => response.destroy(), 100)
      return
    }
    if (fault) { response.writeHead(fault, { 'content-type': 'text/html', 'cache-control': 'no-cache' }).end('<h1>no</h1>'); return }
    response.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'public, max-age=31536000' }).end(APP)
  })
  await new Promise((done) => { server.listen(0, '127.0.0.1', done) })
  origin = `http://127.0.0.1:${server.address().port}`
})
test.afterAll(() => { server.closeAllConnections(); server.close() })
test.beforeEach(() => { faults = []; asked = []; held = [] })

for (const fault of ['dropped', 'cut', 502, 404]) {
  test(`lost once (${fault}): the page asks again after a second and opens, with nothing said`, async ({ page }) => {
    faults = [fault]
    await page.addInitScript(() => {
      window.said = []
      document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => { if (document.getElementById('sb-stopped')) window.said.push('card') }).observe(document.body, { childList: true }))
    })
    await page.goto(`${origin}/canvas/a1`)
    await expect(page.getByText('The app', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => [window.ran, window.config, window.said, document.querySelectorAll('script[src*="meteor_js_resource"]').length])).toEqual([1, 'here', [], 1])
    expect(asked.length).toBe(2)
    expect(asked[1] - asked[0]).toBeGreaterThanOrEqual(950)
  })
}

test('lost twice: the card, and the file is not asked for again; Reload opens the app', async ({ page }) => {
  faults = [502, 502]
  await page.goto(`${origin}/canvas/a1`)
  await expect(card(page)).toBeVisible()
  await page.waitForTimeout(3000)
  expect(asked.length).toBe(2)
  await card(page).getByRole('button', { name: 'Reload' }).click()
  await expect(page.getByText('The app', { exact: true })).toBeVisible()
})

test('nothing comes at all: the card after 90 seconds; a file that then arrives still opens the app, once', async ({ page }) => {
  faults = ['hangs']
  await page.clock.install()
  await page.goto(`${origin}/canvas/a1`, { waitUntil: 'commit' })
  await expect.poll(() => asked.length).toBe(1)
  await page.clock.runFor(88000)
  await expect(page.getByText('Opening your slate…')).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await page.clock.runFor(3000)
  await expect(card(page)).toBeVisible()
  expect(asked.length).toBe(1)
  held[0].end(APP.slice(1))
  await expect(page.getByText('The app', { exact: true })).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.ran)).toBe(1)
})

test('offline as it is lost: said at once', async ({ page, context }) => {
  faults = ['hangs', 502]
  await page.goto(`${origin}/canvas/a1`, { waitUntil: 'commit' })
  await expect.poll(() => asked.length).toBe(1)
  await context.setOffline(true)
  held[0].destroy()
  await expect(card(page)).toBeVisible({ timeout: 900 })
  expect(asked.length).toBe(1)
})

test('the sign-in form: what is typed stays, the cursor too, and the app gets the page as it was', async ({ page }) => {
  faults = ['hangs']
  await page.goto(`${origin}/login`, { waitUntil: 'commit' })
  await expect.poll(() => asked.length).toBe(1)
  const email = page.locator('#sb-auth [name=email]')
  await email.fill('ana@example')
  held[0].destroy()
  await email.press('End')
  for (const key of '.com') { await page.keyboard.type(key); await page.waitForTimeout(150) }
  expect(await page.evaluate(() => window.ran)).toBeUndefined() // (typed while it was being asked for)
  await expect.poll(() => page.evaluate(() => window.ran)).toBe(1)
  await expect(email).toHaveValue('ana@example.com')
  await expect(email).toBeFocused()
  await expect(page.locator('[data-auth-again]')).toBeHidden()
  expect(asked.length).toBe(2)
})

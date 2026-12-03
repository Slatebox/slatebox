// Probe: a sign-in popup that loses its opener still ends "Connected" (owner 2026-12-02 on test: Gamma's
// popup said "Signed in" while the Connect dialog said "Sign-in was canceled"). Self-contained, no app:
//   - "Slatebox" (http://127.0.0.1:<a>): an opener page that runs the real enterprise/client/signin-watch.mjs
//     exactly as signin.js wires it (window.open, then the server's status by flow id, the callback's
//     BroadcastChannel/storage message, win.closed only as a hint), a status route answered only to the
//     flow's own browser, and a callback that takes the state once and answers with the real
//     resultPage() from enterprise/server/routes.mjs;
//   - "the provider" (http://localhost:<b>, another origin): a sign-in page sent with
//     Cross-Origin-Opener-Policy: same-origin, as auth.gamma.app's is, so the browser really cuts the
//     popup off from the opener (win.closed reads true while the person is still on that page).
// Case 1 asserts the cut is real, the dialog keeps waiting through it, and Allow ends in "Connected".
// Case 2 closes the popup and opens the callback in a new tab with noopener (no opener at all): "Connected".
// Case 4: a real close on a page with no hint of its own ends "Sign-in was canceled." within seconds.
// Case 6: a provider with no opener policy (the window stays reachable) ends Connected, no hint shown.
// Case 5: another tab of the same origin posting a forged "ok" for this flow does not connect it.
// Run (roscoe or any machine with Chrome):
//   cd scripts && NODE_OPTIONS="--import $PWD/enterprise-resolve.mjs" npx playwright test -c playwright.config.mjs signin-popup-severed.spec.mjs
// (the resolver lets it import the real resultPage). Checked: with the old cancel-on-closed behavior
// (closed grace 0) case 1 fails with "Sign-in was canceled.", the owner's screenshot.
// SLATEBOX_CHROMIUM names a Chromium executable (else Playwright's own). SLATEBOX_SHOTS: a folder for screenshots.
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { resultPage } from '../enterprise/server/routes.mjs'

const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

const WATCH = readFileSync(new URL('../enterprise/client/signin-watch.mjs', import.meta.url), 'utf8')
const token = () => randomBytes(24).toString('base64url')
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }).catch(() => {}) }

// The opener page: the walkthrough's waiting step, reduced to what decides it.
const OPENER = `<!DOCTYPE html><meta charset="utf-8"><title>Connect</title>
<button id="go">Sign in</button> <button id="cancel">Cancel</button>
<p id="status" data-status="idle">Idle</p><p id="hint" hidden>Still waiting. Closed its window before finishing?</p>
<script type="module">
import { watchSignIn } from '/signin-watch.mjs'
window.__closedSeen = false
document.getElementById('go').addEventListener('click', async () => {
  const win = window.open('about:blank', 'slatebox-agent-sign-in', 'popup,width=520,height=720')
  window.__popupOpened = Boolean(win)
  const status = document.getElementById('status')
  status.dataset.status = 'waiting'
  status.textContent = 'Finish signing in in the window that opened.'
  const started = await (await fetch('/start' + (new URLSearchParams(location.search).has('nocoop') ? '?nocoop' : ''), { method: 'POST' })).json()
  window.__flowId = started.flowId
  // ?focus: as signin.js wires pages with no hint of their own (Slack, Linear, Miro, ...): a real close
  // hands focus back here, and that ends it soon.
  const focusMode = new URLSearchParams(location.search).has('focus')
  const listen = (deliver) => {
    let channel = null
    try { channel = new BroadcastChannel('slatebox-agent-sign-in'); channel.onmessage = (event) => { window.__messages = (window.__messages || 0) + 1; deliver(event.data) } } catch {}
    const onStorage = (event) => { if (event.key === 'slatebox-agent-sign-in' && event.newValue) { try { deliver(JSON.parse(event.newValue)) } catch {} } }
    window.addEventListener('storage', onStorage)
    return () => { try { channel?.close() } catch {}; window.removeEventListener('storage', onStorage) }
  }
  const watch = watchSignIn({
    flowId: started.flowId,
    check: async () => { const r = await fetch('/status?flow=' + encodeURIComponent(started.flowId)); window.__lastStatus = (await r.clone().json()).status; return r.json() },
    isClosed: () => { const closed = win.closed; if (closed && window.__lastStatus !== 'done') window.__closedSeen = true; return closed },
    listen,
    ...(focusMode
      ? { isFocused: () => document.visibilityState !== 'hidden' && document.hasFocus() }
      : { onWindowClosed: () => { document.getElementById('hint').hidden = false } }),
  })
  document.getElementById('cancel').onclick = () => watch.cancel()
  window.addEventListener('focus', () => watch.poke())
  win.opener = null
  win.location.replace(started.authorizeUrl)
  const outcome = await watch.promise
  status.dataset.status = outcome.ok ? 'connected' : 'failed'
  status.textContent = outcome.ok ? 'Connected' : outcome.message
})
</script>`

async function listen(server, host) {
  await new Promise((resolve) => server.listen(0, host, resolve))
  return server.address().port
}

// "Slatebox" and "the provider", on two origins.
async function servers() {
  const flows = new Map() // flowId -> { user, stateHash, status }
  const states = new Map() // state -> flowId (taken once)
  const seen = { authorize: 0, callbacks: 0, statusAsked: 0 }
  let a = ''
  let b = ''
  const slatebox = http.createServer((req, res) => {
    const url = new URL(req.url, a)
    const user = /(?:^|;\s*)sb_user=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '')?.[1] || null
    if (url.pathname === '/opener') {
      const fresh = user || token()
      return res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': `sb_user=${fresh}; Path=/; HttpOnly; SameSite=Lax` }).end(OPENER)
    }
    if (url.pathname === '/signin-watch.mjs') return res.writeHead(200, { 'content-type': 'text/javascript' }).end(WATCH)
    if (url.pathname === '/start' && req.method === 'POST' && user) {
      const flowId = 'f' + token()
      const state = token()
      flows.set(flowId, { user, status: 'pending' })
      states.set(state, flowId)
      const authorizeUrl = `${b}/authorize?state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(a + '/connectors/oauth/callback')}${url.searchParams.has('nocoop') ? '&nocoop=1' : ''}`
      return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ flowId, authorizeUrl }))
    }
    if (url.pathname === '/status') {
      seen.statusAsked++
      const flow = flows.get(url.searchParams.get('flow'))
      const body = !flow || flow.user !== user ? { status: 'unknown', message: 'Start the sign-in again.' } : { status: flow.status }
      return res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(body))
    }
    if (url.pathname === '/connectors/oauth/callback') {
      seen.callbacks++
      const state = url.searchParams.get('state')
      const flowId = states.get(state)
      states.delete(state) // single use
      const flow = flowId && flows.get(flowId)
      const ok = Boolean(flow && flow.user === user && url.searchParams.get('code'))
      if (flow) flow.status = ok ? 'done' : 'failed'
      const page = ok
        ? resultPage({ ok: true, title: 'Signed in', message: 'You\'re signed in to the test provider. You can close this window and go back to your slate.', flowId })
        : resultPage({ ok: false, title: 'Sign-in didn\'t finish', message: 'Sign-in couldn\'t be verified. Try again.', flowId: flowId || null, code: 'unverified' })
      return res.writeHead(ok ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': page.csp }).end(page.html)
    }
    res.writeHead(404).end()
  })
  const provider = http.createServer((req, res) => {
    const url = new URL(req.url, b)
    if (url.pathname !== '/authorize') return res.writeHead(404).end()
    seen.authorize++
    const back = new URL(url.searchParams.get('redirect_uri'))
    back.searchParams.set('code', 'code_' + token())
    back.searchParams.set('state', url.searchParams.get('state'))
    back.searchParams.set('iss', b)
    // What cuts the popup off: the provider's own opener policy (auth.gamma.app, Cloudflare-fronted, sends one).
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', ...(!url.searchParams.has('nocoop') && { 'cross-origin-opener-policy': 'same-origin' }) })
    res.end(`<!DOCTYPE html><title>Provider sign-in</title><h1>Test provider wants access</h1><a id="allow" href="${back.href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">Allow</a>`)
  })
  a = `http://127.0.0.1:${await listen(slatebox, '127.0.0.1')}`
  b = `http://localhost:${await listen(provider, 'localhost')}`
  return { a, b, seen, flows, close: () => { slatebox.close(); provider.close() } }
}

let world
test.beforeAll(async () => { world = await servers() })
test.afterAll(() => world?.close())

test('probe: the provider page cuts the popup off (COOP); the dialog keeps waiting and ends Connected', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(world.a + '/opener')
  const popupOpened = context.waitForEvent('page')
  await page.click('#go')
  const popup = await popupOpened
  await popup.waitForURL(/\/authorize\?/)
  await expect(popup.locator('#allow')).toBeVisible()
  // The cut is real: the opener's handle reads closed while the server still says pending.
  await expect.poll(() => page.evaluate(() => window.__closedSeen), { timeout: 10000, message: 'win.closed read true while the person is on the provider page' }).toBe(true)
  // The old watcher gave up within a second of that. Several seconds later this one is still waiting.
  await page.waitForTimeout(4000)
  await expect(page.locator('#status')).toHaveAttribute('data-status', 'waiting')
  await expect(page.locator('#hint')).toBeVisible()
  await shot(page, 'severed-1-still-waiting')
  // Allow on the provider: the callback finishes the flow on the server and tells the opener by channel.
  await popup.click('#allow')
  await expect(page.locator('#status')).toHaveText('Connected', { timeout: 15000 })
  await expect(page.locator('#status')).toHaveAttribute('data-status', 'connected')
  expect(world.seen.callbacks).toBe(1)
  await shot(page, 'severed-2-connected')
  await context.close()
})

test('probe: the popup is gone and the callback opens in a new tab with noopener; the dialog still ends Connected', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(world.a + '/opener')
  const popupOpened = context.waitForEvent('page')
  await page.click('#go')
  const popup = await popupOpened
  await popup.waitForURL(/\/authorize\?/)
  const allow = await popup.locator('#allow').getAttribute('href')
  await popup.close()
  await expect(page.locator('#hint')).toBeVisible({ timeout: 10000 })
  // Finish in a tab that has no opener at all, as when the browser hands the callback to a new window.
  const tabOpened = context.waitForEvent('page')
  await page.evaluate((href) => { window.open(href, '_blank', 'noopener') }, allow)
  const tab = await tabOpened
  await expect(tab.locator('main[data-agent-sign-in="done"]')).toBeVisible()
  expect(await tab.evaluate(() => window.opener)).toBe(null)
  await expect(page.locator('#status')).toHaveText('Connected', { timeout: 15000 })
  await context.close()
})

test('probe: the status route answers only the flow\'s own browser (another person\'s cookie gets unknown)', async ({ browser }) => {
  const [flowId] = [...world.flows.keys()]
  const stranger = await browser.newContext()
  const page = await stranger.newPage()
  await page.goto(world.a + '/opener')
  const answer = await page.evaluate(async (id) => (await fetch('/status?flow=' + encodeURIComponent(id))).json(), flowId)
  expect(answer.status).toBe('unknown')
  await stranger.close()
})

test('probe: a real close, where the page shows no hint of its own, is said as canceled within seconds', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(world.a + '/opener?focus')
  const popupOpened = context.waitForEvent('page')
  await page.click('#go')
  const popup = await popupOpened
  await popup.waitForURL(/\/authorize\?/)
  const closedAt = Date.now()
  await popup.close()
  await page.bringToFront()
  await expect(page.locator('#status')).toHaveText('Sign-in was canceled.', { timeout: 20000 })
  const took = Date.now() - closedAt
  expect(took, `canceled ${took} ms after the close`).toBeLessThan(20000)
  await context.close()
})

test('probe: a forged "ok" for this flow from another same-origin tab does not connect it', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(world.a + '/opener')
  const popupOpened = context.waitForEvent('page')
  await page.click('#go')
  const popup = await popupOpened
  await popup.waitForURL(/\/authorize\?/)
  const flowId = await page.evaluate(() => window.__flowId)
  const other = await context.newPage()
  await other.goto(world.a + '/opener')
  await other.evaluate((id) => {
    const m = { type: 'agent-sign-in', ok: true, flowId: id, code: null }
    const c = new BroadcastChannel('slatebox-agent-sign-in'); c.postMessage(m); c.close()
    localStorage.setItem('slatebox-agent-sign-in', JSON.stringify({ at: Date.now(), ...m }))
  }, flowId)
  await expect.poll(() => page.evaluate(() => window.__messages || 0), { timeout: 5000 }).toBeGreaterThan(0)
  await page.waitForTimeout(3000)
  await expect(page.locator('#status')).toHaveAttribute('data-status', 'waiting')
  // The real Allow still finishes it.
  await popup.click('#allow')
  await expect(page.locator('#status')).toHaveText('Connected', { timeout: 15000 })
  await context.close()
})

test('probe: a provider with no opener policy: the window stays open to us, no hint, and Allow ends Connected', async ({ browser }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(world.a + '/opener?nocoop')
  const popupOpened = context.waitForEvent('page')
  await page.click('#go')
  const popup = await popupOpened
  await popup.waitForURL(/\/authorize\?.*nocoop=1/)
  await page.waitForTimeout(2000)
  expect(await page.evaluate(() => window.__closedSeen)).toBe(false)
  await expect(page.locator('#hint')).toBeHidden()
  await popup.click('#allow')
  await expect(page.locator('#status')).toHaveText('Connected', { timeout: 15000 })
  await context.close()
})

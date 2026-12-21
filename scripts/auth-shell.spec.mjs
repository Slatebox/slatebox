// /login and /signup painted by the server, then taken over by the app (server/first-load/auth-shell.mjs,
// imports/api/common/auth-hand-off.mjs). Every check holds the app's bundle back, does something on the first page, lets the
// bundle go, and looks at what the app's own form has:
//   - the form is there, usable, with nothing but the HTML and its fonts;
//   - what was typed, the field and the caret, and an early press (by Enter, a button, a link of the form) reach the app;
//   - an address or a password is never in the page's address, a request's address, or a log of the console;
//   - the app's form stands where the first one stood (1280 and 390, light and dark);
//   - sent early and then typed on, it is not sent; the app lost on the way, it says so; a device without passkeys is told
//     only when asked; two presses sign in once; Back closes the sign-up form;
//   - someone with a session sees no form; a query goes on to Create an account; another address shows nothing;
//   - it runs under a content security policy that lets a page's own inline parts run and nothing else in.
// Disposable accounts on .invalid addresses, removed at the end; a local app or TEST only.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:4751 npx playwright test auth-shell.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps pictures of both forms. Heavy (browsers): through scripts/heavy-lock.sh where agents share.
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(120000)

const SHELL = '#sb-auth'
const address = () => `auth-shell-${randomUUID()}@qa.slatebox.invalid`
const remove = (page) => page.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)

/** Opens a page with its bundle held back. → { release, seen }: seen holds every address asked for and every console line. */
async function heldBack(page, path, { headers = null } = {}) {
  const seen = []
  const waiting = []
  let open = false
  page.on('request', (request) => seen.push(request.url()))
  page.on('console', (message) => seen.push(message.text()))
  page.on('framenavigated', (frame) => seen.push(frame.url()))
  await page.route(/meteor_js_resource=true|\/packages\/.*\.js|\/app\/.*\.js/, async (route) => { if (!open) await new Promise((go) => waiting.push(go)); await route.continue() })
  if (headers) await page.route((url) => url.pathname === path.split('?')[0], async (route) => { const response = await route.fetch(); await route.fulfill({ response, headers: { ...response.headers(), ...headers } }) })
  await page.goto(ORIGIN + path, { waitUntil: 'commit' })
  return { seen, release: () => { open = true; for (const go of waiting.splice(0)) go() } }
}
const tookOver = (page) => expect(page.locator(SHELL)).toHaveCount(0, { timeout: 60000 })
// each part's place, by what it is, on either form
const places = (page, root) => page.evaluate((within) => {
  const box = (el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round) }
  const out = {}
  const top = document.querySelector(within)
  out.heading = box(top.querySelector('h1'))
  for (const type of ['email', 'password']) out[type] = box([...top.querySelectorAll('input')].find((el) => (type === 'password') === (el.type === 'password')))
  for (const el of top.querySelectorAll('button, a')) if (el.getClientRects().length) out[el.textContent.trim() || el.getAttribute('aria-label')] = box(el)
  return out
}, root)

for (const [path, root] of [['/login', '[data-auth-root]'], ['/signup', '[role=dialog]']]) {
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    for (const mode of ['light', 'dark']) {
      test(`${path} ${width}px ${mode}: the form is there before the app, and the app's stands in its place`, async ({ browser, browserName }) => {
        const context = await browser.newContext({ viewport: { width, height }, ...(browserName !== 'firefox' && { isMobile: width < 600 }), hasTouch: width < 600 })
        await context.addInitScript((value) => { try { localStorage.setItem('mui-mode', value) } catch { /* not this page */ } }, mode)
        const page = await context.newPage()
        const { release } = await heldBack(page, path)
        const shell = page.locator(SHELL)
        await expect(shell.getByRole('heading', { level: 1 })).toBeVisible()
        await expect(shell.getByLabel('Email address')).toBeEditable()
        await expect(shell.getByLabel('Password')).toBeEditable()
        await expect(page.locator('#sb-boot')).toHaveCount(0)
        expect(await shell.evaluate((el) => el.classList.contains('sb-dark'))).toBe(mode === 'dark')
        await page.evaluate(() => document.fonts.ready)
        const name = `${SHOTS}/auth${path.replace('/', '-')}-${width}-${mode}`
        if (SHOTS) await page.screenshot({ path: `${name}-first.png` })
        const before = await places(page, SHELL)
        release()
        await tookOver(page)
        await page.waitForTimeout(700)
        if (SHOTS) await page.screenshot({ path: `${name}-app.png` })
        const after = await places(page, root)
        expect(Object.keys(before).sort()).toEqual(Object.keys(after).sort())
        for (const [part, at] of Object.entries(before)) at.forEach((n, i) => expect(Math.abs(n - after[part][i]), `${part}: ${at} then ${after[part]}`).toBeLessThanOrEqual(1))
        if (path === '/signup') await remove(page)
        await context.close()
      })
    }
  }
}

test('the app says it knows this server\'s providers before it does: their buttons stay where the first page had them', async ({ page }) => {
  // (a server just started did this on TEST, 2026-12-20: the buttons went, then came back and moved the form down)
  await page.routeWebSocket(/websocket/, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((data) => server.send(data))
    server.onMessage((data) => { if (String(data).includes('meteor_accounts_loginServiceConfiguration')) setTimeout(() => ws.send(data), 5000); else ws.send(data) })
  })
  await page.addInitScript(() => {
    window.__counts = []
    window.__shift = 0
    new PerformanceObserver((list) => { for (const entry of list.getEntries()) window.__shift += entry.value }).observe({ type: 'layout-shift', buffered: true })
    const look = () => {
      if (document.querySelector('[data-auth-root]') && !document.getElementById('sb-auth')) window.__counts.push(document.querySelectorAll('[data-social-provider]').length)
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  const { release } = await heldBack(page, '/login')
  await expect(page.locator(SHELL).getByLabel('Password')).toBeEditable()
  const painted = await page.locator(`${SHELL} [data-auth^="social:"]`).count()
  test.skip(!painted, 'this server has no provider set up')
  release()
  await tookOver(page)
  const app = page.locator('[data-social-provider]')
  for (let i = 0; i < painted; i += 1) await expect(app.nth(i)).toBeEnabled({ timeout: 15000 })
  expect([...new Set(await page.evaluate(() => window.__counts))]).toEqual([painted])
  expect(await page.evaluate(() => window.__shift)).toBeLessThanOrEqual(0.005)
})

test('typed before the app: the words, the field and the caret are the app\'s in the same place, and typing goes on', async ({ page }) => {
  const { release } = await heldBack(page, '/login')
  await page.locator(`${SHELL} [name=email]`).pressSequentially('ada@example.invalid')
  for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowLeft')
  release()
  await tookOver(page)
  await page.keyboard.type('X')
  await expect(page.locator('#email')).toBeFocused()
  await expect(page.locator('#email')).toHaveValue('ada@example.invXalid')
  // and by Tab into the password, whichever page it is
  await page.keyboard.press('Tab')
  await expect(page.locator('#password')).toBeFocused()
})

test('keys keep coming while the app takes over: none is lost', async ({ page }) => {
  const { release } = await heldBack(page, '/login')
  await page.locator(`${SHELL} [name=password]`).click()
  release()
  const words = 'correct horse battery staple '.repeat(6).trim()
  await page.keyboard.type(words, { delay: 20 })
  await tookOver(page)
  await expect(page.locator('#password')).toHaveValue(words)
})

test('an account made and signed in from the first page, sent before the app was here: nothing of it in any address', async ({ browser }) => {
  const email = address()
  const password = randomBytes(18).toString('hex')
  const context = await browser.newContext()
  const page = await context.newPage()
  const first = await heldBack(page, '/signup')
  await page.locator(`${SHELL} [name=email]`).fill(email)
  await page.locator(`${SHELL} [name=password]`).fill(password)
  await page.locator(`${SHELL} [name=password]`).press('Enter')
  await expect(page.locator(`${SHELL} [data-auth=submit]`)).toHaveAttribute('aria-busy', 'true')
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/signup')
  first.release()
  await page.waitForFunction((at) => window.Meteor?.user?.()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === at, email, { timeout: 60000 })
  await page.waitForURL(/\/new$/, { timeout: 30000 })

  const other = await browser.newContext()
  const again = await other.newPage()
  const second = await heldBack(again, '/login?to=profile')
  await again.locator(`${SHELL} [name=email]`).fill(email)
  await again.locator(`${SHELL} [name=password]`).fill(password)
  await again.locator(SHELL).getByRole('button', { name: 'Sign in', exact: true }).click()
  second.release()
  await again.waitForFunction((at) => window.Meteor?.user?.()?.emails?.[0]?.address === at, email, { timeout: 60000 })
  // where the link asked to go
  await again.waitForURL(/\/profile$/, { timeout: 30000 })
  for (const line of [...first.seen, ...second.seen]) {
    for (const secret of [email, encodeURIComponent(email), password]) expect(line.includes(secret), 'an address or a password in an address or the console').toBe(false)
  }
  expect(await remove(again)).toBe(true)
  await other.close()
  await context.close()
})

test('the guest\'s account arrives before its guest flag: what was typed and sent is still there', async ({ page }) => {
  await page.routeWebSocket(/websocket/, (ws) => {
    const server = ws.connectToServer()
    const frame = (message) => `a[${JSON.stringify(JSON.stringify(message))}]`
    let done = false
    ws.onMessage((data) => server.send(data))
    server.onMessage((data) => {
      const text = String(data)
      const message = !done && text.startsWith('a[') && text.includes('isAnonymous') ? JSON.parse(JSON.parse(text.slice(1))[0]) : null
      if (message?.collection !== 'users' || typeof message.fields?.isAnonymous !== 'boolean') { ws.send(data); return }
      done = true
      const { isAnonymous, ...fields } = message.fields
      ws.send(frame({ ...message, fields }))
      setTimeout(() => ws.send(frame({ msg: 'changed', collection: 'users', id: message.id, fields: { isAnonymous } })), 1000)
    })
  })
  const email = address()
  const { release } = await heldBack(page, '/signup')
  await page.locator(`${SHELL} [name=email]`).fill(email)
  await page.locator(`${SHELL} [name=password]`).fill(randomBytes(18).toString('hex'))
  await page.locator(`${SHELL} [name=password]`).press('Enter')
  release()
  await page.waitForFunction((at) => window.Meteor?.user?.()?.isAnonymous === false && window.Meteor.user().emails?.[0]?.address === at, email, { timeout: 60000 })
  expect(await remove(page)).toBe(true)
})

test('sent early and typed on: it is not sent by itself; then two presses send it once', async ({ page }) => {
  let sent = 0
  page.on('websocket', (socket) => socket.on('framesent', ({ payload }) => { if (String(payload).includes('digest')) sent += 1 }))
  const { release } = await heldBack(page, '/login')
  await page.locator(`${SHELL} [name=email]`).fill(address())
  await page.locator(`${SHELL} [name=email]`).press('Enter')
  await page.locator(`${SHELL} [name=password]`).click()
  await page.keyboard.type('half')
  release()
  await tookOver(page)
  await page.waitForTimeout(800)
  expect(sent).toBe(0)
  await page.keyboard.type(' and the rest')
  await expect(page.locator('#password')).toHaveValue('half and the rest')
  // (both before the answer: a local server can answer between the two halves of a double click)
  await page.locator('form button[type=submit]').evaluate((button) => { button.click(); button.click() })
  await expect(page.getByText(/don’t match/)).toBeVisible()
  expect(sent).toBe(1)
})

test('the app lost on the way: the form says so, with Try again; sent without the script, it comes back', async ({ page, browser }) => {
  for (const part of [/meteor_js_resource=true/, /dynamic-import\/fetch/]) {
    // (a browser that kept nothing of the app: its offline worker would answer for the part that is lost)
    const fresh = await browser.newContext({ serviceWorkers: 'block' })
    const lost = await fresh.newPage()
    await lost.route(part, (route) => route.abort())
    await lost.goto(`${ORIGIN}/login?to=profile`)
    await expect(lost.locator(SHELL).getByText(/did not finish loading/)).toBeVisible({ timeout: 30000 })
    await lost.unroute(part)
    await lost.getByRole('button', { name: 'Try again' }).click()
    await tookOver(lost)
    await expect(lost.locator('#email')).toBeVisible()
    expect(new URL(lost.url()).search).toBe('?to=profile')
    await fresh.close()
  }
  await heldBack(page, '/login')
  await page.locator(`${SHELL} [name=password]`).fill('never read')
  const answer = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/login')
  await page.evaluate(() => document.querySelector('#sb-auth form').submit())
  expect((await answer).status()).toBe(303)
  await expect(page.locator(SHELL).getByLabel('Password')).toHaveValue('')
  expect(page.url()).toBe(`${ORIGIN}/login`)
})

test('a device that cannot use passkeys is told when its person asks, not as the page opens', async ({ page }) => {
  await page.addInitScript(() => {
    window.PublicKeyCredential ||= function PublicKeyCredential() {}
    window.PublicKeyCredential.isConditionalMediationAvailable = async () => true
    const refuse = async (options) => { (window.__asked ||= []).push(options.mediation || 'prompt'); throw new DOMException('no', 'NotSupportedError') }
    Object.defineProperty(navigator, 'credentials', { configurable: true, value: { get: refuse, create: refuse } })
  })
  await page.goto(`${ORIGIN}/login`)
  await tookOver(page)
  const button = page.locator('#passkeySignIn')
  test.skip(!await button.count(), 'this server has no passkeys (a plain IP address): open it by a name')
  await page.waitForFunction(() => window.__asked?.length === 1)
  await page.waitForTimeout(500)
  await expect(page.getByText(/cannot make a passkey/)).toHaveCount(0)
  await button.click()
  await expect(page.getByText(/cannot make a passkey/)).toBeVisible()
  expect(await page.evaluate(() => window.__asked)).toEqual(['conditional', 'prompt'])
})

test('a browser without passkeys is shown no passkey button on the first page, nor Try again while nothing is wrong', async ({ page }) => {
  await page.addInitScript(() => { delete window.PublicKeyCredential })
  for (const path of ['/login', '/signup']) {
    await heldBack(page, path)
    await expect(page.locator(SHELL).getByLabel('Password')).toBeVisible()
    for (const name of [/passkey/i, 'Try again']) await expect(page.locator(SHELL).getByRole('button', { name })).toHaveCount(0)
    await page.unrouteAll({ behavior: 'ignoreErrors' })
  }
})

test('Back from the sign-up form closes it: it does not open again over the next page', async ({ page }) => {
  await page.goto(`${ORIGIN}/login`)
  await tookOver(page)
  await page.getByRole('link', { name: 'Create an account' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.locator('[data-auth-root]')).toBeVisible()
  await page.getByRole('link', { name: 'Start a slate, no account needed' }).click()
  await page.waitForURL(/\/new$/)
  await page.waitForTimeout(1500)
  await expect(page.getByRole('dialog', { name: 'Create your account' })).toHaveCount(0)
  await remove(page)
})

test('other presses made early are the app\'s: the sign-in link, single sign-on by address, Not now', async ({ browser }) => {
  for (const [path, press, then] of [
    ['/login', 'Email me a sign-in link', (page) => expect(page.getByText(/Enter your email address and we’ll send you a sign-in link/)).toBeVisible()],
    ['/login', 'Sign in with SSO', (page) => expect(page.getByLabel('Work email')).toBeVisible()],
    ['/signup', 'Not now', async (page) => { await page.waitForURL((url) => url.pathname === '/', { timeout: 30000 }); await expect(page.locator('[role=dialog]')).toHaveCount(0); await remove(page) }],
  ]) {
    const context = await browser.newContext()
    const page = await context.newPage()
    const { release } = await heldBack(page, path)
    await page.locator(SHELL).getByRole('button', { name: press }).click()
    release()
    await tookOver(page)
    await then(page)
    await context.close()
  }
})

test('light or dark chosen on the first page stays chosen', async ({ page }) => {
  const { release } = await heldBack(page, '/login')
  await page.locator(SHELL).getByRole('button', { name: 'Dark mode' }).click()
  await expect(page.locator(SHELL)).toHaveClass('sb-dark')
  release()
  await tookOver(page)
  await expect(page.getByRole('button', { name: 'Light mode' })).toBeVisible()
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(23, 37, 31)')
})

test('a link\'s query goes on to Create an account; a page that starts with something else keeps the splash', async ({ page, context }) => {
  const request = 'a'.repeat(32)
  await heldBack(page, `/login?oauth=${request}`)
  await expect(page.locator(SHELL).getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', `/signup?oauth=${request}`)
  for (const path of ['/login?pay=business&plan=yearly', '/login?sso=denied']) {
    const other = await context.newPage()
    await heldBack(other, path)
    await expect(other.locator('#sb-boot')).toBeVisible()
    await expect(other.locator(SHELL)).toHaveCount(0)
    await other.close()
  }
})

test('someone with a session never sees the form', async ({ browser }) => {
  const context = await browser.newContext()
  await context.addInitScript(() => { try { localStorage.setItem('Meteor.loginToken', 'x'.repeat(43)) } catch { /* not this page */ } })
  for (const path of ['/login', '/signup']) {
    const page = await context.newPage()
    await page.addInitScript(() => {
      const look = () => { const el = document.getElementById('sb-auth'); if (el && !el.hidden && el.getClientRects().length) window.__formShown = true; requestAnimationFrame(look) }
      requestAnimationFrame(look)
    })
    await heldBack(page, path)
    await expect(page.locator('#sb-boot')).toBeVisible()
    await page.waitForTimeout(300)
    expect(await page.evaluate(() => window.__formShown ?? false)).toBe(false)
    await page.close()
  }
  await context.close()
})

test('no person, no key and nothing of the address in the page the server sends', async ({ request }) => {
  const mark = `mark${randomBytes(6).toString('hex')}`
  for (const path of ['/login', '/signup']) {
    const plain = await (await request.get(ORIGIN + path)).text()
    const asked = await (await request.get(`${ORIGIN}${path}?oauth=${mark}&email=${mark}%40example.invalid`, { headers: { cookie: `sb_known=1; x=${mark}` } })).text()
    const form = (html) => html.slice(html.indexOf('<div id="sb-auth"'), html.indexOf('id="react-target"'))
    expect(form(plain).length).toBeGreaterThan(3000)
    expect(form(asked)).toBe(form(plain))
    expect(form(asked)).not.toContain(mark)
    expect(form(plain)).not.toMatch(/secret|clientId|@/)
    expect(form(plain)).toMatch(new RegExp(`<form method="post" action="${path}"`))
  }
})

test('a strict content security policy: the page\'s own parts run, with nothing refused', async ({ page }) => {
  const refused = []
  await page.addInitScript(() => { window.__refused = []; document.addEventListener('securitypolicyviolation', (event) => window.__refused.push(`${event.violatedDirective} ${event.blockedURI}`)) })
  await heldBack(page, '/login', { headers: { 'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; form-action 'self'; connect-src 'self' ws: wss:" } })
  await page.locator(`${SHELL} [name=email]`).fill('ada@example.invalid')
  await page.locator(`${SHELL} [name=email]`).press('Enter')
  await expect(page.locator(`${SHELL} [data-auth=submit]`)).toHaveAttribute('aria-busy', 'true')
  refused.push(...await page.evaluate(() => window.__refused))
  // (on TEST, Cloudflare's edge adds its beacon to the page it passes on: no part of ours, so the refusal of that one host is not the page's)
  const edge = /^\S+ https:\/\/static\.cloudflareinsights\.com(?:\/|$)/
  expect(refused.filter((line) => !edge.test(line) && !/chatwoot|posthog|googletagmanager/i.test(line))).toEqual([])
})

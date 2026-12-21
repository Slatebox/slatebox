// A private slate's name painted at once on its own person's device (server/first-load/own-name-shell.mjs,
// imports/api/common/own-slate-names.mjs), with the app and a real browser. The first page is looked at with the app's
// bundle held back, then let go:
//   - the owner's second opening shows the name (1280 and 390, light and dark), and the app takes over with nothing moving;
//   - a private, a missing, a deleted, a password-protected and an ended address get the same page, byte for byte;
//   - someone else, a guest and a signed-out browser get the splash; signing out (here, in another tab, by the server),
//     another account, a deleted and a renamed slate, and a server's "no" take the name away;
//   - markup in a name is words; offline, the kept page names only the slate asked for.
// Disposable accounts on .invalid addresses, removed at the end; a local app or TEST only.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:4751 npx playwright test own-name.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps pictures. Heavy (browsers): through scripts/heavy-lock.sh where agents share.
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(240000)
deleteDisposableAccounts(test)

const KEY = 'slatebox:own-names'
const SHELL = '#sb-canvas[data-own]'
const PASSWORD = randomBytes(12).toString('hex')
const stored = (page) => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || 'null'), KEY)
const connected = (page) => page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2?.addNode) && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
const call = (page, name, ...args) => page.evaluate(([method, list]) => window.Meteor.callAsync(method, ...list).catch((error) => { throw new Error(`${method}: ${error.reason || error.message}`) }), [name, args])
/** Closes a browser that shares its account with another one still in use: the clean-up deletes whoever is signed in. */
const leave = async (context) => { for (const page of context.pages()) { await page.unrouteAll({ behavior: 'ignoreErrors' }); await page.goto('about:blank') } await context.close() }

async function member(page) {
  const email = `own-name-${randomUUID()}@qa.slatebox.invalid`
  await page.goto(`${ORIGIN}/login?probe=1`)
  await connected(page)
  await page.evaluate(([address, password]) => new Promise((ok, no) => {
    window.Accounts.createUser({ email: address, password, profile: { firstName: 'Ada', lastName: 'L' } }, (error) => (error ? no(error) : ok()))
  }), [email, PASSWORD])
  return email
}

/** A private board of this page's person, named, and opened again so that its copy and its name are kept here. */
async function board(page, name = 'Q3 hiring plan') {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await ready(page)
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await page.evaluate(() => window.slate.v2.addNode({ id: 'note-1', text: 'A note', x: 160, y: 160, width: 220, height: 90 }))
  await expect.poll(() => call(page, 'slates.open', { shareId: key }).then((v) => (v?.slateBase?.nodes ?? []).length), { timeout: 30000 }).toBeGreaterThan(0)
  await rename(page, name)
  await expect.poll(() => call(page, 'slates.open', { shareId: key }).then((v) => v?.slateBase?.options?.name), { timeout: 30000 }).toBe(name)
  await again(page, key)
  return key
}
async function rename(page, name) {
  await page.getByRole('button', { name: /, slate menu$/ }).click()
  await page.getByRole('menuitem', { name: 'Rename' }).click()
  const field = page.getByRole('textbox', { name: 'Slate name' })
  await field.fill(name)
  await field.press('Enter')
}
/** Opens it with the app, and waits until the name is kept. */
async function again(page, key) {
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await ready(page)
  await expect.poll(() => stored(page).then((r) => r?.slates.some((one) => one.key === key) ?? false), { timeout: 30000 }).toBe(true)
}

/** Opens a page with the app's bundle held back. → release() */
async function heldBack(page, path) {
  const waiting = []
  let open = false
  await page.route(/meteor_js_resource=true|\/packages\/.*\.js|\/app\/.*\.js/, async (route) => { if (!open) await new Promise((go) => waiting.push(go)); await route.continue() })
  await page.goto(ORIGIN + path, { waitUntil: 'commit' })
  await expect(page.locator('script[data-sb-bundle], script[src*="meteor_js_resource"]').first()).toBeAttached()
  return () => { open = true; for (const go of waiting.splice(0)) go() }
}
const splash = async (page, label) => {
  await expect(page.locator('#sb-boot'), label).toBeVisible()
  await expect(page.locator(SHELL), label).toHaveCount(0)
}
// the service worker would answer for the held-back bundle: these look at the page alone
const noWorker = { serviceWorkers: 'block' }

test('its own person sees the name at once, at 1280 and 390, light and dark, and the app takes over in place', async ({ browser, browserName }) => {
  const context = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await member(page)
  const key = await board(page)
  const state = await context.storageState()
  for (const [width, height] of [[1280, 800], [390, 844]]) {
    for (const mode of ['light', 'dark']) {
      const device = await browser.newContext({ ...noWorker, storageState: state, viewport: { width, height }, ...(browserName !== 'firefox' && { isMobile: width < 600 }), hasTouch: width < 600 })
      await device.addInitScript((value) => {
        try { localStorage.setItem('mui-mode', value) } catch { /* not this page */ }
        window.__shift = []
        new PerformanceObserver((list) => { for (const e of list.getEntries()) if (!e.hadRecentInput) window.__shift.push(e.value) }).observe({ type: 'layout-shift', buffered: true })
        // every name and live line a screen reader could meet, frame by frame
        window.__twice = 0
        const look = () => {
          const own = document.querySelector('#sb-canvas[data-own]:not([aria-hidden])')
          const header = [...document.querySelectorAll('#react-target button')].some((b) => /, slate menu$/.test(b.getAttribute('aria-label') || ''))
          if (own && header && !document.documentElement.classList.contains('sb-drawn')) window.__twice += 1
          requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      }, mode)
      const again2 = await device.newPage()
      const release = await heldBack(again2, `/canvas/${key}`)
      const shell = again2.locator(SHELL)
      await expect(shell.getByRole('heading', { level: 1, name: 'Q3 hiring plan' })).toBeVisible()
      await expect(again2.locator('#sb-boot')).toBeHidden()
      expect(await shell.evaluate((el) => el.classList.contains('sb-dark'))).toBe(mode === 'dark')
      expect(await again2.locator('[role=status]:visible').count()).toBe(0)
      await again2.evaluate(() => document.fonts.ready)
      if (SHOTS) await again2.screenshot({ path: `${SHOTS}/own-name-${width}-${mode}-first.png` })
      release()
      await ready(again2)
      await expect(shell).toBeHidden()
      await again2.waitForTimeout(2500)
      if (SHOTS) await again2.screenshot({ path: `${SHOTS}/own-name-${width}-${mode}-app.png` })
      const shift = await again2.evaluate(() => window.__shift.reduce((a, v) => a + v, 0))
      console.log(`${width} ${mode} CLS ${shift.toFixed(5)}`)
      expect(shift).toBeLessThanOrEqual(0.005)
      expect(await again2.evaluate(() => window.__twice)).toBe(0)
      await leave(device)
    }
  }
  await page.close()
})

test('a private, a missing, a deleted, a password-protected and an ended address get one page, byte for byte', async ({ browser }) => {
  const context = await browser.newContext(noWorker)
  const page = await context.newPage()
  await member(page)
  const hidden = await board(page, 'Nobody else reads this name')
  // (a browser of its own with no account; the same kind of browser, since the server names the bundle for it)
  const stranger = await browser.newContext(noWorker)
  const id = (key) => call(page, 'slates.open', { shareId: key }).then((v) => v.slateBase._id)
  const deleted = await board(page, 'A deleted name')
  await call(page, 'slates.remove', { slateIds: [await id(deleted)] })
  const protect = async (name, protection) => {
    const key = await board(page, name)
    const slateId = await id(key)
    const link = await call(page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'READ' })
    await call(page, 'invites.protect', { shareId: key, ...protection() })
    return [key, link.accessKey]
  }
  const locked = await protect('A locked name', () => ({ password: randomBytes(9).toString('hex') }))
  const ended = await protect('An ended name', () => ({ expiresAt: new Date(Date.now() + 4000).toISOString() }))
  await page.waitForTimeout(5000)
  const missing = [randomBytes(5).toString('hex'), randomBytes(5).toString('hex')]
  const pages = []
  for (const key of [hidden, ...missing, deleted, ...locked, ...ended]) {
    const answer = await stranger.request.get(`${ORIGIN}/canvas/${key}`)
    const headers = { ...answer.headers() }
    const text = await answer.text()
    // the address itself is in the page: its length is the only difference there may be
    expect(headers.etag ?? '').toBe('')
    if (headers['content-length']) headers['content-length'] = String(Number(headers['content-length']) - (text.split(key).length - 1) * key.length)
    // numbered per request by Cloudflare, whatever the address; and the load balancer's cookie on a first request
    for (const edge of ['date', 'cf-ray', 'report-to', 'server-timing']) delete headers[edge]
    if (/^sticky=[0-9a-f]+; Path=\/; HttpOnly; Secure$/.test(headers['set-cookie'] ?? '')) delete headers['set-cookie']
    pages.push({ key, status: answer.status(), headers, text: text.replaceAll(key, '<address>') })
    expect(text).not.toMatch(/Nobody else reads|A deleted name|A locked name|An ended name/)
  }
  for (const one of pages) {
    expect(one.text, `${one.key} against a missing one`).toBe(pages[1].text)
    expect(one.status).toBe(pages[1].status)
    expect(one.headers).toEqual(pages[1].headers)
  }
  // a signed-in browser is sent the same page: it carries nothing that says who it is
  const mine = await (await context.request.get(`${ORIGIN}/canvas/${hidden}`)).text()
  expect(mine.replaceAll(hidden, '<address>')).toBe(pages[1].text)
  await stranger.close()
  await context.close()
})

test('someone else on this browser, a guest and a first opening get the splash; a guest keeps no name', async ({ browser }) => {
  const context = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await member(page)
  const key = await board(page)
  const state = await context.storageState()
  const open = async (label, change, path = `/canvas/${key}`) => {
    const other = await browser.newContext({ ...noWorker, ...(change !== null && { storageState: state }) })
    if (change) await other.addInitScript(change)
    const tab = await other.newPage()
    await heldBack(tab, path)
    await splash(tab, label)
    await leave(other)
  }
  await open('a new device', null)
  await open('signed out', () => { localStorage.removeItem('Meteor.loginToken') })
  await open('another account', () => { localStorage.setItem('Meteor.userId', 'someoneelse') })
  await open('an expired session', () => { localStorage.setItem('Meteor.loginTokenExpires', new Date(Date.now() - 1000).toString()) })
  await open('a damaged record', () => { localStorage.setItem('slatebox:own-names', '{"userId"') })
  await open('blocked storage', () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('SecurityError') } }) })
  await open('another address', undefined, `/canvas/${randomBytes(5).toString('hex')}`)
  // a guest, as before
  const guest = await browser.newContext(noWorker)
  const tab = await guest.newPage()
  await tab.goto(`${ORIGIN}/new?empty=1&probe=1`)
  await tab.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  await ready(tab)
  await tab.evaluate(() => window.slate.v2.addNode({ id: 'note-1', text: 'A note', x: 160, y: 160, width: 220, height: 90 }))
  await tab.waitForTimeout(4000)
  await tab.reload()
  await ready(tab)
  await tab.waitForTimeout(2000)
  expect(await stored(tab)).toBe(null)
  await guest.close()
  await context.close()
})

test('signing out here, in another tab, by the server, and another account signing in, each take the names away', async ({ browser }) => {
  for (const way of ['here', 'another tab', 'the server', 'another account']) {
    const context = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const email = await member(page)
    const key = await board(page)
    // a second tab of the same slate, still on its first page
    const early = await context.newPage()
    const release = await heldBack(early, `/canvas/${key}`)
    await expect(early.locator(SHELL)).toBeVisible()
    let back = page
    if (way === 'here') {
      await page.goto(ORIGIN + '/')
      await connected(page)
      // (the menu's Sign out comes after the session has resumed; one asked for while it still resumes can be undone by it)
      await page.waitForFunction(() => window.Meteor.userId() && !window.Meteor.loggingIn())
      await page.evaluate(() => new Promise((done) => { window.Meteor.logout(done) }))
    } else if (way === 'another tab') {
      const tab = await context.newPage()
      await tab.goto(ORIGIN + '/')
      await connected(tab)
      await tab.waitForFunction(() => window.Meteor.userId())
      await tab.evaluate(() => new Promise((done) => { window.Meteor.logout(done) }))
      back = tab
    } else if (way === 'the server') {
      // every other session of the account is ended, from another browser
      const other = await browser.newContext(noWorker)
      const there = await other.newPage()
      await there.goto(`${ORIGIN}/login?probe=1`)
      await connected(there)
      await there.evaluate(([address, password]) => new Promise((ok, no) => { window.Meteor.loginWithPassword(address, password, (error) => (error ? no(error) : ok())) }), [email, PASSWORD])
      await there.evaluate(() => new Promise((ok, no) => { window.Meteor.logoutOtherClients((error) => (error ? no(error) : ok())) }))
      await page.waitForFunction(() => !window.localStorage.getItem('Meteor.loginToken'), null, { timeout: 60000 })
      await there.evaluate(() => window.Meteor.callAsync('users.delete')).catch(() => null)
      await other.close()
    } else {
      const second = `own-name-${randomUUID()}@qa.slatebox.invalid`
      await page.evaluate(([address, password]) => new Promise((ok, no) => {
        window.Accounts.createUser({ email: address, password, profile: { firstName: 'Bob', lastName: 'L' } }, (error) => (error ? no(error) : ok()))
      }), [second, PASSWORD])
    }
    await expect.poll(() => stored(back).catch(() => 'moving'), { timeout: 20000, message: way }).toBe(null)
    await expect(early.locator(SHELL), `${way}: the page still loading`).toHaveCount(0)
    const next = await context.newPage()
    await heldBack(next, `/canvas/${key}`)
    await splash(next, way)
    release()
    await context.close()
  }
})

/** The slates kept in this browser's database, and those with changes waiting: [address, whose]. */
const copies = (page) => page.evaluate(() => new Promise((done, no) => {
  const open = indexedDB.open('slatebox-offline')
  open.onerror = () => no(open.error)
  open.onsuccess = () => {
    const tx = open.result.transaction(['slates', 'pending'], 'readonly')
    const slates = tx.objectStore('slates').getAll(), pending = tx.objectStore('pending').getAll()
    tx.oncomplete = () => { open.result.close(); done({ slates: slates.result.map((one) => [one.key, one.userId]), pending: pending.result.map((one) => [one.key, one.userId]) }) }
  }
}))
/** A change to a kept slate that waits to be saved: made with no connection, and the page closed. */
async function leaveWaiting(page, key) {
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await ready(page)
  await page.evaluate(() => window.Meteor.disconnect())
  await page.evaluate(() => window.slate.v2.addNode({ id: 'note-offline', text: 'Written offline', x: 460, y: 160, width: 220, height: 90 }))
  await expect.poll(() => copies(page).then((c) => c.pending.map(([k]) => k)), { timeout: 20000 }).toContain(key)
  await page.goto('about:blank')
}
const account = (page, email) => page.evaluate(([address, password]) => new Promise((ok, no) => {
  window.Accounts.createUser({ email: address, password, profile: { firstName: 'Bob', lastName: 'L' } }, (error) => (error ? no(error) : ok()))
}), [email, PASSWORD])

test('a shared computer: the next person finds no copy of the last one\'s slates, and no change that waits is lost', async ({ browser }) => {
  const context = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await member(page)
  const ada = await page.evaluate(() => window.Meteor.userId())
  const plain = await board(page, 'Ada\'s plan')
  const waits = await board(page, 'Ada\'s other plan')
  await leaveWaiting(page, waits)
  await page.goto(ORIGIN + '/')
  await connected(page)
  expect((await copies(page)).slates.map(([key]) => key).sort()).toEqual([plain, waits].sort())
  // Bob signs in over her session: nobody signed out
  await account(page, `own-name-${randomUUID()}@qa.slatebox.invalid`)
  await expect.poll(() => copies(page), { timeout: 20000 }).toEqual({ slates: [[waits, ada]], pending: [[waits, ada]] })
  await context.close()
})

test('a sign-out with no connection, or closed before it is done, still forgets this device', async ({ browser, browserName }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  const email = await member(page)
  const key = await board(page)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 60000 }).toBe(true)
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await ready(page)
  // (Playwright's WebKit stops with an internal error when a page with a worker is opened offline: there, only the server is gone)
  if (browserName !== 'webkit') await context.setOffline(true)
  await page.evaluate(() => window.Meteor.disconnect())
  await page.getByRole('button', { name: /^Account, / }).first().click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
  await expect.poll(() => page.evaluate((at) => window.localStorage.getItem(at), KEY).catch(() => 'moving'), { timeout: 2000 }).toBe(null)
  await page.waitForURL(/\/login/, { timeout: 30000 })
  await context.setOffline(false)
  // (the worker's own connection can come back a moment after the page's)
  await expect(async () => { expect((await page.goto(`${ORIGIN}/login?probe=1`)).status()).toBe(200) }).toPass({ timeout: 15000 })
  await connected(page)
  expect(await page.evaluate(() => window.localStorage.getItem('Meteor.loginToken'))).toBe(null)
  expect(await copies(page)).toEqual({ slates: [], pending: [] })
  // closed half way: the mark is there and the copies still are
  await page.evaluate(([address, password]) => new Promise((ok, no) => { window.Meteor.loginWithPassword(address, password, (error) => (error ? no(error) : ok())) }), [email, PASSWORD])
  await again(page, key)
  await leaveWaiting(page, key)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await connected(page)
  expect((await copies(page)).pending.map(([k]) => k)).toEqual([key])
  await page.evaluate(() => window.localStorage.setItem('slatebox:forget-device', '1'))
  await page.goto(ORIGIN + '/')
  await connected(page)
  await expect.poll(() => copies(page), { timeout: 20000 }).toEqual({ slates: [], pending: [] })
  expect(await page.evaluate(() => window.localStorage.getItem('slatebox:forget-device'))).toBe(null)
  await context.close()
})

test('a server with offline use off: the next visit removes the worker, its copies and the slates kept; none is made; what waits is saved first', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  let page = await context.newPage()
  await member(page)
  const plain = await board(page, 'Kept before')
  const waits = await board(page, 'Waits to be saved')
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 60000 }).toBe(true)
  await leaveWaiting(page, waits)
  await page.close()
  // the same browser, after the setting: the page says so
  await context.addInitScript(() => {
    let config
    Object.defineProperty(window, '__meteor_runtime_config__', { configurable: true, get: () => config, set: (value) => { config = value; if (value?.PUBLIC_SETTINGS) value.PUBLIC_SETTINGS.offline = false } })
  })
  page = await context.newPage()
  await page.goto(ORIGIN + '/')
  await connected(page)
  expect(await page.evaluate(() => window.Meteor.settings.public.offline)).toBe(false)
  await expect.poll(() => copies(page).then((c) => [c.slates.map(([k]) => k), c.pending.map(([k]) => k)]), { timeout: 20000 }).toEqual([[waits], [waits]])
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.getRegistrations().then((all) => all.length)), { timeout: 20000 }).toBe(0)
  await page.goto(`${ORIGIN}/canvas/${plain}`)
  await ready(page)
  await page.waitForTimeout(2500)
  expect(await stored(page)).toBe(null)
  expect((await copies(page)).slates.map(([k]) => k)).toEqual([waits])
  expect(await page.evaluate(() => caches.keys())).toEqual([])
  // the waiting change goes to the server as its slate opens, and then nothing of it is left here
  await page.goto(`${ORIGIN}/canvas/${waits}`)
  await ready(page)
  await expect.poll(() => call(page, 'slates.open', { shareId: waits }).then((v) => v.slateBase.nodes.map((n) => n.options.text)), { timeout: 30000 }).toContain('Written offline')
  await expect.poll(() => copies(page), { timeout: 20000 }).toEqual({ slates: [], pending: [] })
  await context.close()
})

test('renamed, deleted or refused elsewhere: the old name lasts only until the server answers; markup in a name is words', async ({ browser }) => {
  const context = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await member(page)
  const name = '<img src=x onerror=window.__ran=1> & "Q3"'
  const key = await board(page, name)
  const state = await context.storageState()
  const device = async () => {
    const other = await browser.newContext({ ...noWorker, storageState: state, viewport: { width: 1280, height: 800 } })
    const tab = await other.newPage()
    await tab.addInitScript(() => { window.__names = []; const look = () => { const t = document.querySelector('#sb-canvas[data-own] h1')?.textContent ?? null; if (window.__names.at(-1) !== t) window.__names.push(t); requestAnimationFrame(look) }; requestAnimationFrame(look) })
    return { other, tab, release: await heldBack(tab, `/canvas/${key}`) }
  }
  const first = await device()
  await expect(first.tab.locator(`${SHELL} h1`)).toHaveText(name)
  expect(await first.tab.locator(`${SHELL} img`).count()).toBe(0)
  expect(await first.tab.evaluate(() => window.__ran)).toBe(undefined)
  // renamed on another device
  await rename(page, 'Renamed elsewhere')
  await expect.poll(() => call(page, 'slates.open', { shareId: key }).then((v) => v?.slateBase?.options?.name), { timeout: 30000 }).toBe('Renamed elsewhere')
  first.release()
  await ready(first.tab)
  expect(await first.tab.evaluate(() => window.__names.filter(Boolean))).toEqual([name, 'Renamed elsewhere'])
  await expect.poll(() => stored(first.tab).then((r) => r.slates.find((one) => one.key === key).name)).toBe('Renamed elsewhere')
  // deleted on another device
  const second = await device()
  await expect(second.tab.locator(SHELL)).toBeVisible()
  const id = await call(page, 'slates.open', { shareId: key }).then((v) => v.slateBase._id)
  await call(page, 'slates.remove', { slateIds: [id] })
  second.release()
  await expect(second.tab.locator(SHELL)).toHaveCount(0, { timeout: 60000 })
  expect((await stored(second.tab))?.slates?.some((one) => one.key === key) ?? false).toBe(false)
  await leave(first.other)
  await leave(second.other)
  // refused: the copy of a name this person may no longer open (here another account's address, planted in the record)
  const stranger = await browser.newContext({ ...noWorker, viewport: { width: 1280, height: 800 } })
  const theirs = await stranger.newPage()
  await member(theirs)
  const closed = await board(page, 'Closed to them')
  await theirs.evaluate(([at, slate]) => window.localStorage.setItem(at, JSON.stringify({ userId: window.Meteor.userId(), slates: [{ key: slate, name: 'Closed to them', visibility: 'private', at: Date.now() }] })), [KEY, closed])
  await theirs.goto(`${ORIGIN}/canvas/${closed}`)
  await expect(theirs.locator(SHELL)).toHaveCount(0, { timeout: 60000 })
  expect(await stored(theirs)).toBe(null)
  await expect(theirs.getByText('Closed to them')).toHaveCount(0)
  await stranger.close()
  await context.close()
})

test('offline, the kept page shows the name of the slate asked for and of no other, then opens its copy', async ({ browser, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright\'s WebKit stops with an internal error when a page with a worker is opened offline')
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  const page = await context.newPage()
  await member(page)
  const one = await board(page, 'First board')
  const two = await board(page, 'Second board')
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 60000 }).toBe(true)
  await page.goto(`${ORIGIN}/canvas/${two}`)
  await ready(page)
  // what the worker keeps names nothing
  const kept = await page.evaluate(async () => {
    let text = ''
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) if (/__slatebox_app_shell__/.test(request.url)) text += await (await (await caches.open(name)).match(request)).text()
    return text
  })
  expect(kept.length).toBeGreaterThan(1000)
  expect(kept).not.toMatch(/First board|Second board/)
  await context.setOffline(true)
  await page.addInitScript(() => { window.__names = []; const look = () => { const t = document.querySelector('#sb-canvas[data-own] h1')?.textContent ?? null; if (t && window.__names.at(-1) !== t) window.__names.push(t); requestAnimationFrame(look) }; requestAnimationFrame(look) })
  await page.goto(`${ORIGIN}/canvas/${one}`, { waitUntil: 'domcontentloaded' })
  await ready(page)
  expect(await page.evaluate(() => window.__names)).toEqual(['First board'])
  await page.goto(`${ORIGIN}/canvas/${randomBytes(5).toString('hex')}`, { waitUntil: 'domcontentloaded' })
  await page.waitForTimeout(1500)
  expect(await page.evaluate(() => window.__names)).toEqual([])
  await context.setOffline(false)
  await context.close()
})

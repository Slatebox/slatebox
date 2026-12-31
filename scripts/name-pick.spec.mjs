// Runtime proof (fix/recipe name-pick-1225): picking a name from a class link follows the same rule as a sign-in
// card. A class link is /c/<code>#k=<secret>; a 13-and-over class shows a list of names to tap (an under-13 class is
// card-only). The tap is treated as a scan — the same gate and the same two minutes:
//
//  Q. An ordinary tap on a good connection signs the student in quickly, as before (no regression).
//  P1. Tapped while offline, NOTHING is sent to the server (Meteor would otherwise queue it with no time limit); the
//      page says "You're offline. Pick your name again when you're back online." A login-method spy proves nothing
//      left. Tapping again once back online signs the student in — the list is still there, its buttons work again.
//  O. BEFORE THE NAMES — a class code typed with no connection, or a class link opened with none, says "You're offline"
//     at once, keeps the code in its field, and shows the names within 5 s of the connection coming back, by itself.
//     Next pressed several times asks the server once, for the code that stands there now.
//  P2. HELD ANSWER — the tap reaches the server, but its answer comes back after the two minutes. The page cannot
//      promise the name is still free (the server gives a name out once), so it says "We couldn't finish signing you
//      in. Ask your teacher for a sign-in card." and the late, valid answer signs NOBODY in. RED if validateResult
//      doesn't refuse a given-up scan, or _reconnectStopper isn't stopped (the held login would resume on reconnect).
//  P3. HELD, THEN REFUSED AS AN ERROR past the two minutes (the name was handed out meanwhile). The child is online, so
//      the "couldn't finish" sentence must stand — never "You're offline", never a red box, and nobody signed in.
import { chromium, expect, test } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import { ddp } from './disposable-account.mjs'
import { holdLogin, installTestClock } from './hold-answer.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const SHOTS = process.env.SLATEBOX_SHOTS || ''
const WINDOW_MS = 2 * 60 * 1000
const pw = () => ({ digest: createHash('sha256').update(randomBytes(16)).digest('hex'), algorithm: 'sha-256' })
const toApp = (link) => link.replace(/^https?:\/\/[^/]+/, ORIGIN)
const DDP = ['**/sockjs/**', '**/websocket']
const offline = async (ctx) => { for (const pat of DDP) await ctx.route(pat, (r) => r.abort()) }
const online = async (ctx, page) => {
  for (const pat of DDP) await ctx.unroute(pat)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
}
const status = (page) => page.evaluate(() => (window.Meteor?.status?.().status || 'none'))
const userId = (page) => page.evaluate(() => (window.Meteor?.userId?.() || null))
const firstName = (page) => page.evaluate(() => (window.Meteor?.user?.()?.profile?.firstName || null))
const alertText = (page) => page.evaluate(() => (document.querySelector('[data-class-rescan]')?.textContent || '').trim())
const errorBoxes = (page) => page.evaluate(() => document.querySelectorAll('.MuiAlert-standardError').length) // red problem box
const spyLogins = (page) => page.evaluate(() => {
  const conn = window.Meteor && window.Meteor.connection
  if (!conn || conn.__loginSpy) return Boolean(conn)
  conn.__loginCount = 0
  const orig = conn._send.bind(conn)
  conn._send = (...args) => { try { const m = args[0]; if (m && m.msg === 'method' && m.method === 'login' && m.params && m.params[0] && m.params[0].slateboxClass) conn.__loginCount += 1 } catch (e) { /* ignore */ } return orig(...args) }
  conn.__loginSpy = true
  return true
})
const logins = (page) => page.evaluate(() => (window.Meteor?.connection?.__loginCount ?? -1))

let browser
let classLink // /c/<code>#k=<secret> for a 13-17 class with a child for every case: a picked name leaves the list

test.beforeAll(async () => {
  test.setTimeout(120000)
  const n = Date.now()
  const T = await ddp(ORIGIN)
  await T.call('createUser', { email: `t-${n}@qa.slatebox.invalid`, password: pw(), profile: { firstName: 'Dana', lastName: 'Lee' } })
  const made = await T.call('classes.create', { name: 'History', people: [{ first: 'Ava', last: 'Ng' }, { first: 'Ben', last: 'Ortiz' }, { first: 'Cal', last: 'Reed' }, { first: 'Dee', last: 'Sato' }], ages: '13+', attest: false })
  classLink = made?.link
  if (!classLink) throw new Error(`classes.create gave no class link: ${JSON.stringify(made).slice(0, 200)}`)
  browser = await chromium.launch()
})
test.afterAll(async () => { await browser?.close() })
test.beforeEach(() => { test.setTimeout(240000) })

// Q — an ordinary name tap on a good connection stays quick.
test('an ordinary name pick signs in quickly', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    await p.goto(toApp(classLink), { waitUntil: 'domcontentloaded' })
    const ava = p.getByRole('button', { name: /Ava/ })
    await ava.waitFor({ timeout: 40000 }) // the name list has loaded
    const t0 = Date.now()
    await ava.click()
    await p.waitForURL(/\/classes/, { timeout: 30000 })
    const ms = Date.now() - t0
    expect(await firstName(p), 'signed in as Ava').toBe('Ava')
    console.log(`[name] tap→/classes: ${ms}ms`)
    expect(ms, 'an ordinary name pick is quick').toBeLessThan(15000)
  } finally { await p.close(); await ctx.close() }
})

// P1 — tapped offline: nothing is sent, the page asks the child to pick again once back online, and a tap after the
// connection returns signs them in. The login spy proves nothing left the page while offline.
test('a name tapped offline → "pick again when back online", no login, then online tap signs in', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const net = await holdLogin(p, { hold: false }) // owns the route so it can drop() the socket; holds nothing
    await p.goto(toApp(classLink), { waitUntil: 'domcontentloaded' })
    const ava = p.getByRole('button', { name: /Ben/ })
    await ava.waitFor({ timeout: 40000 }) // loaded while online
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await spyLogins(p)
    net.drop() // the tablet loses Wi-Fi: the open socket closes (code 3001), reconnects are refused
    await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected')
    await ava.click()
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    expect(await alertText(p), 'the offline sentence').toMatch(/offline/i)
    await p.waitForTimeout(1500)
    expect(await logins(p), 'no login left the page while offline').toBe(0)
    expect(await userId(p), 'nobody signed in while offline').toBeNull()
    expect(p.url(), 'did not navigate').not.toMatch(/\/classes/)
    // back online and tap again: the buttons work again (busy freed by the sentence)
    net.undrop()
    await p.evaluate(() => window.Meteor?.reconnect?.()) // nudge DDP to redial at once
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await ava.click()
    await p.waitForURL(/\/classes/, { timeout: 30000 })
    expect(await firstName(p), 'the second tap signed Ben in').toBe('Ben')
  } finally { await p.close(); await ctx.close() }
})

// O — the code page with no connection, at a phone's and a computer's size.
const lookups = (page) => page.evaluate(() => {
  const conn = window.Meteor.connection, orig = conn._send.bind(conn); window.__asked = []
  conn._send = (...args) => { if (args[0]?.msg === 'method' && args[0].method === 'classes.lookupCode') window.__asked.push(args[0].params[0]); return orig(...args) }
})
for (const { how, width, height } of [{ how: 'typed', width: 390, height: 780 }, { how: 'link', width: 390, height: 780 }, { how: 'typed', width: 1280, height: 800 }, { how: 'link', width: 1280, height: 800 }]) {
  test(`a class ${how === 'typed' ? 'code typed' : 'link opened'} offline says so and goes on by itself, ${width} wide`, async () => {
    const ctx = await browser.newContext({ viewport: { width, height } })
    await offline(ctx)
    const p = await ctx.newPage()
    try {
      const code = new URL(classLink).pathname.split('/').pop()
      await p.goto(how === 'typed' ? `${ORIGIN}/c` : toApp(classLink), { waitUntil: 'domcontentloaded' })
      const field = p.getByLabel('Class code'), said = p.locator('[data-class-join-offline]')
      await field.waitFor({ timeout: 40000 })
      await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected')
      if (how === 'typed') {
        await expect(said, 'nothing is asked yet, so nothing is said').toHaveCount(0)
        await lookups(p)
        const next = p.getByRole('button', { name: 'Next' })
        await field.fill('WRONG1'); await next.click(); await next.click()
        await expect(said).toBeVisible({ timeout: 2000 })
        await field.fill(code)
        await expect(said, 'a changed code waits for Next').toHaveCount(0)
        await next.click()
      }
      await expect(said).toHaveText('You’re offline. We’ll find your class as soon as you’re back online.', { timeout: 2000 })
      await expect(field, 'the code stays').toHaveValue(code)
      expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing runs out of the page').toBe(true)
      await p.waitForTimeout(3000)
      await expect(said, 'it stays while the page tries again').toBeVisible()
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/code-${how}-${width}.png` })
      const t0 = Date.now()
      await online(ctx, p)
      await p.getByRole('button', { name: /Dee/ }).waitFor({ timeout: 30000 })
      const ms = Date.now() - t0
      console.log(`[code ${how} ${width}] online→names: ${ms}ms`)
      expect(ms, 'the names are there within 5 s').toBeLessThan(5000)
      await expect(said).toHaveCount(0)
      if (how === 'typed') expect(await p.evaluate(() => window.__asked), 'asked once, for the last code').toEqual([code])
    } finally { await p.close(); await ctx.close() }
  })
}

// P2 — the tap's answer is held past the two minutes: the client's deadline shows the "couldn't finish" sentence, and
// the late, valid answer must be refused so nobody is signed in. RED if validateResult doesn't throw on a given-up
// scan, or _reconnectStopper isn't stopped (the held login would resume on the reconnect endLateLogin makes).
test('the name answer held past the window → "couldn\'t finish", the late valid answer signs nobody in', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    const clk = await installTestClock(p) // heartbeats + the 100s socket watchdog stay real; only the app's name deadline is on the clock
    await p.goto(toApp(classLink), { waitUntil: 'domcontentloaded' })
    const ava = p.getByRole('button', { name: /Cal/ })
    await ava.waitFor({ timeout: 40000 })
    await ava.click()
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // the login left the page; its answer is held
    expect(await status(p), 'still connected while the answer is held (heartbeats are real)').toBe('connected')
    expect(held.sockets(), 'one socket, not replaced').toBe(1)
    expect(held.logins(), 'one name login reached the server').toBe(1)
    await clk.pass() // the client's deadline fires while the answer is still held
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    expect(await alertText(p), 'the couldn\'t-finish sentence').toMatch(/couldn.t finish/i)
    expect(await status(p), 'the socket never dropped: still connected past the window').toBe('connected')
    expect(held.sockets(), 'the clock did not replace the socket — the held answer is still on the original one').toBe(1)
    held.release() // the valid answer arrives late
    await p.waitForTimeout(3000)
    expect(await userId(p), 'the late, valid answer signs nobody in').toBeNull()
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
    expect(held.logins(), 'no further login was sent (no _reconnectStopper replay)').toBe(1)
    expect(held.sockets(), 'endLateLogin dropped and remade the socket').toBeGreaterThanOrEqual(2)
  } finally { await p.close(); await ctx.close() }
})

// P3 — the late answer comes back as a SERVER ERROR (the name was handed out while we waited), not a valid login. The
// scan was given up by the deadline, so the child is ONLINE and sees "We couldn't finish…". That sentence must stand:
// never flip to "You're offline" (the child is not) and never raise a red error box. Nobody is signed in.
// RED with the old `error.error === 'card-not-ready' || scan.givenUp → setRescan(msgOffline)` line (it would say "offline").
test('a late server error on a given-up name keeps "couldn\'t finish", never "offline" or a red box', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    const clk = await installTestClock(p) // heartbeats stay real, so the child stays genuinely connected
    await p.goto(toApp(classLink), { waitUntil: 'domcontentloaded' })
    const ava = p.getByRole('button', { name: /Dee/ })
    await ava.waitFor({ timeout: 40000 })
    await ava.click()
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // the login left; its answer is held
    await clk.pass() // the deadline fires: "We couldn't finish…"
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    // the child never went offline — the message, not the connection state, is what this proves. With real heartbeats
    // the socket stays open, so the status is a genuine "connected": this is NOT an offline case, and must not say so.
    expect(await status(p), 'the child is online the whole time (not offline)').toBe('connected')
    held.release({ error: 'claimed', reason: 'Someone already joined with that name. Ask your teacher.' }) // late refusal
    await p.waitForTimeout(3000)
    const alert = await alertText(p)
    console.log(`[name late-error] alert=${JSON.stringify(alert)} userId=${await userId(p)} errBoxes=${await errorBoxes(p)}`)
    expect(alert, 'still the couldn\'t-finish sentence').toMatch(/couldn.t finish/i)
    expect(alert, 'not the offline sentence — the child is online').not.toMatch(/offline/i)
    expect(await errorBoxes(p), 'no red error box from the late refusal').toBe(0)
    expect(await userId(p), 'the refused answer signs nobody in').toBeNull()
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
  } finally { await p.close(); await ctx.close() }
})

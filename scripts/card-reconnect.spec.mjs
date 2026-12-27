// Runtime proof (fix/card-reconnect-1225). The card page (ClassJoin) is a TOP-LEVEL route outside the app shell.
// A sign-in card link is /c/card/<id>#s=<secret>; the page takes the secret out of the address on mount. Nothing
// stores it, so a sign-in is only ever sent while the scan is fresh. The rules this proves:
//
//  F. An ordinary scan on a good connection signs the student in quickly, as it always did (no regression).
//  A. POINT 1 — a reload drops the secret, so a card page with no secret asks NOTHING of the server, signs nobody
//     in, and says "Scan your card again." — never "ask your teacher for a new one" (only a server-REFUSED secret
//     says that). RED before the fix: the page called the server with an empty secret, was refused, and showed the
//     "new card" error; the rescan note never appeared (this test logs the old page's words to show the cause).
//  D. POINT 1 (re-scan) — scanning again in the SAME tab (the camera reopens /c/card/<id>#s=… over the page, which
//     only changes the hash) picks up the new secret and signs the student in.
//  C/E. POINT 2 — the sign-in is NEVER queued in Meteor while offline (Meteor would hold it with no time limit and
//     send it on some much later reconnect). The page holds the secret in memory and sends it only once
//     connected, within 2 minutes of the scan, checked on the CLOCK (a sleeping tablet stops timers). Past that it
//     drops the secret and says "Scan your card again.", and coming back online after that sends no login at all.
//  H. HELD ANSWER — the login really reaches the server, but its answer comes back AFTER the two minutes. The
//     page refuses it (in validateResult, before the client is logged in) and ends the connection's login, so the
//     valid, late answer signs nobody in. RED if validateResult doesn't refuse, or _reconnectStopper isn't stopped.
//  G. HELD ANSWER + RE-SCAN — a second scan while the first answer is still held signs the student in on the second;
//     the first scan's late answer then leaves that child signed in (it does not sign them out). RED if an older
//     scan's answer isn't kept off the newer scan's page (the atCurrent guard), or a full logout is used in place of
//     endLateLogin.
//
// "Offline" blocks DDP at the socket so the page still loads but cannot connect; "back online" unblocks it AND fires
// the browser's own 'online' event, as a real network return does. A login-method spy proves "no login was sent".
// holdLogin keeps a chosen card/name login ANSWER back (the login still reaches the server) until released.
import { chromium, expect, test } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import os from 'node:os'
import { ddp } from './disposable-account.mjs'
import { holdLogin } from './hold-answer.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const RUNS = 5
const WINDOW_MS = 2 * 60 * 1000
const pw = () => ({ digest: createHash('sha256').update(randomBytes(16)).digest('hex'), algorithm: 'sha-256' })
const toApp = (link) => link.replace(/^https?:\/\/[^/]+/, ORIGIN)
const hashOf = (link) => new URL(link).hash // '#s=<secret>'
const DDP = ['**/sockjs/**', '**/websocket']
const offline = async (ctx) => { for (const pat of DDP) await ctx.route(pat, (r) => r.abort()) }
const online = async (ctx, page) => {
  for (const pat of DDP) await ctx.unroute(pat)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
}
const status = (page) => page.evaluate(() => (window.Meteor?.status?.().status || 'none'))
const userId = (page) => page.evaluate(() => (window.Meteor?.userId?.() || null))
const firstName = (page) => page.evaluate(() => (window.Meteor?.user?.()?.profile?.firstName || null))
const alertText = (page) => page.evaluate(() => (document.querySelector('[role="alert"]')?.textContent || '').trim())
// count the 'login' methods that actually LEAVE the page, by wrapping the DDP connection's send
const spyLogins = (page) => page.evaluate(() => {
  const conn = window.Meteor && window.Meteor.connection
  if (!conn || conn.__loginSpy) return Boolean(conn)
  conn.__loginCount = 0
  const orig = conn._send.bind(conn)
  // _send takes more than one argument here; pass them all through
  conn._send = (...args) => { try { const m = args[0]; if (m && m.msg === 'method' && m.method === 'login') conn.__loginCount += 1 } catch (e) { /* ignore */ } return orig(...args) }
  conn.__loginSpy = true
  return true
})
const logins = (page) => page.evaluate(() => (window.Meteor?.connection?.__loginCount ?? -1))

let browser
let cards // cards[0] = Ava

test.beforeAll(async () => {
  test.setTimeout(120000)
  const n = Date.now()
  const T = await ddp(ORIGIN)
  await T.call('createUser', { email: `t-${n}@qa.slatebox.invalid`, password: pw(), profile: { firstName: 'Dana', lastName: 'Lee' } })
  await T.call('classes.create', { name: 'Biology', people: [{ first: 'Ava', last: 'Ng' }, { first: 'Ben', last: 'Ortiz' }], ages: 'under13', attest: true })
  const cls = (await T.call('classes.list', {})).classes.find((c) => /Biology/.test(c.name))
  cards = (await T.call('classes.cards', { classId: cls.classId })).cards
  if (cards.length < 2) throw new Error(`need >=2 cards (Ava, Ben), got ${cards.length}`) // J uses a second tab/child
  browser = await chromium.launch()
})
test.afterAll(async () => { await browser?.close() })
test.beforeEach(() => { test.setTimeout(240000) })

const settleOffline = async (p) => {
  await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
  await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected')
}

// F — an ordinary scan on a good connection stays quick.
test('ordinary scan, good connection → /classes quickly', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const t0 = Date.now()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.waitForURL(/\/classes/, { timeout: 30000 })
    const ms = Date.now() - t0
    expect(await firstName(p), "signed in as THAT card's child (Ava)").toBe('Ava')
    console.log(`[ordinary] scan→/classes: ${ms}ms`)
    expect(ms, 'an ordinary scan is quick').toBeLessThan(15000)
  } finally { await p.close(); await ctx.close() }
})

// A — POINT 1: a reload while offline loses the secret → "Scan your card again", no login sent, nobody signed in,
// even once the connection returns.
test('after a reload while offline: "Scan your card again", no sign-in, 5 times', async () => {
  for (let i = 0; i < RUNS; i += 1) {
    console.log(`[reload ${i + 1}/${RUNS}] load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`)
    const ctx = await browser.newContext()
    await offline(ctx)
    const p = await ctx.newPage()
    try {
      await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
      await settleOffline(p)
      await p.reload({ waitUntil: 'domcontentloaded' })
      await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
      await spyLogins(p)
      await online(ctx, p)
      await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
      // show the cause on a RED-before run: the old page is connected yet shows the "new card" refusal here
      console.log(`[reload ${i + 1}/${RUNS}] after reload+online: status=${await status(p)} alert=${JSON.stringify(await alertText(p))}`)
      await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
      await p.waitForTimeout(2000)
      expect(await logins(p), 'no login method left the page').toBe(0)
      expect(await userId(p), 'no one is signed in after a secretless reload').toBeNull()
      expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
    } finally { await p.close(); await ctx.close() }
  }
})

// D — POINT 1 (re-scan): after a secretless reload shows the rescan note, scanning again in the SAME tab signs in.
test('a fresh scan in the same tab after a secretless reload → /classes', async () => {
  const ctx = await browser.newContext()
  await offline(ctx)
  const p = await ctx.newPage()
  try {
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await settleOffline(p)
    await p.reload({ waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await online(ctx, p)
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await spyLogins(p) // count from here: the re-scan should send exactly one login (counter-proof for the 0-expectations)
    // the camera reopens the same URL with the fragment: only the hash changes, so it fires 'hashchange'
    await p.evaluate((h) => { window.location.hash = h }, hashOf(cards[0].link))
    await p.waitForURL(/\/classes/, { timeout: 30000 })
    expect(await firstName(p), "signed in as THAT card's child (Ava)").toBe('Ava')
    expect(await logins(p), 'exactly one login left the page on the re-scan').toBe(1)
  } finally { await p.close(); await ctx.close() }
})

// C — POINT 2: offline past the 2 minute window, the page asks for a fresh scan; and coming back online AFTER that
// sends no login and signs nobody in (so this would fail if the login had merely been queued). A virtual clock
// advances past the window with no real wait.
test('offline past the 2 minute window → rescan, and no queued login on return', async () => {
  const ctx = await browser.newContext()
  await offline(ctx)
  const p = await ctx.newPage()
  try {
    await p.clock.install()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.clock.runFor(1500) // flush the short boot timers so the page renders under the virtual clock
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await spyLogins(p)
    await expect(p.locator('[data-class-rescan]'), 'no rescan note before the window runs out').toHaveCount(0)
    await p.clock.fastForward(WINDOW_MS + 5000) // past 2 minutes from the scan
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await online(ctx, p)
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await p.clock.runFor(3000)
    expect(await logins(p), 'nothing was queued: no login left the page').toBe(0)
    expect(await userId(p), 'no one is signed in after the window runs out').toBeNull()
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
  } finally { await p.close(); await ctx.close() }
})

// E — POINT 2 (sleeping tablet): only the clock moves past the window (setSystemTime, timers do NOT fire), then the
// device comes back online. The clock check — not the timer — must still refuse: rescan, no login.
test('a tablet that slept past the window → rescan, no sign-in', async () => {
  const ctx = await browser.newContext()
  await offline(ctx)
  const p = await ctx.newPage()
  try {
    await p.clock.install()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.clock.runFor(1500)
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await spyLogins(p)
    // jump the wall clock forward without running the pending timers, as a sleeping device does
    await p.clock.setSystemTime(Date.now() + WINDOW_MS + 10000)
    await online(ctx, p)
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await p.waitForTimeout(1000)
    expect(await logins(p), 'no login left the page after a slept-through window').toBe(0)
    expect(await userId(p), 'no one is signed in after a slept-through window').toBeNull()
  } finally { await p.close(); await ctx.close() }
})

// H — HELD ANSWER past the window: the card login reaches the server, but the answer is kept back until the clock is
// past the two minutes. The client's deadline shows the rescan note; the valid answer then arrives late and must be
// REFUSED. Checked so it cannot pass for the wrong reason (a socket the clock jump replaced): the answer is still held
// on the one, still-connected socket BEFORE release; AFTER it, endLateLogin made a second socket and NO further login
// left. RED without _reconnectStopper (a login replays: logins > 1), RED without disconnect (no second socket).
test('a card answer held past the window → refused late, nobody signed in (not by a lost socket)', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    await p.clock.install()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.clock.runFor(1500) // flush boot timers so the page renders and connects under the virtual clock
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // the card login left; its answer is held
    expect(held.logins(), 'one card login reached the server').toBe(1)
    await p.clock.fastForward(WINDOW_MS + 5000) // the client's own deadline fires while the answer is still held
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    expect(held.sockets(), 'still one socket before release — the clock jump did not replace it').toBe(1)
    expect(await status(p), 'still connected before release').toBe('connected')
    held.release() // let the valid answer through, late
    await p.clock.runFor(5000)
    await p.waitForTimeout(2000)
    console.log(`[held] sockets=${held.sockets()} logins=${held.logins()} userId=${await userId(p)} url=${p.url()}`)
    expect(await userId(p), 'the late, valid answer signs nobody in').toBeNull()
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
    expect(held.logins(), 'no further login was sent (no _reconnectStopper replay)').toBe(1)
    expect(held.sockets(), 'endLateLogin dropped and remade the socket').toBeGreaterThanOrEqual(2)
  } finally { await p.close(); await ctx.close() }
})

// I — DROP RIGHT AFTER A LATE REFUSAL: once the late answer is refused and the login ended, a connection drop and
// return must bring nobody back. RED if endLateLogin didn't end the login — a reconnect would resume this tab's child.
test('a drop right after a late refusal brings nobody back', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    await p.clock.install()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.clock.runFor(1500)
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true)
    await p.clock.fastForward(WINDOW_MS + 5000)
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    held.release() // refused late; the login is ended
    await p.clock.runFor(5000)
    expect(await userId(p), 'nobody signed in by the refused answer').toBeNull()
    await offline(ctx) // now a real drop and return
    await p.clock.runFor(2000)
    await online(ctx, p)
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await p.clock.runFor(3000)
    await p.waitForTimeout(2000)
    expect(await userId(p), 'the drop brought nobody back').toBeNull()
    expect(p.url(), 'did not land on /classes').not.toMatch(/\/classes/)
  } finally { await p.close(); await ctx.close() }
})

// G — RE-SCAN while the first answer is held. Meteor sends a login as a "wait": it will not send the second until the
// first is answered, and the page waits too (loggingIn stays true). So while held the page says "Signing you in…",
// NOT the sentence, and only one login has gone. Releasing the first answer refuses it (given up) and the second then
// signs in — and stays, a reload later. RED if an older scan's answer reaches the newer scan's page.
test('a second scan while the first answer is held → "Signing you in…", then the second signs in and stays', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // first card login sent, its answer held
    await p.evaluate((h) => { window.location.hash = h }, hashOf(cards[0].link)) // scan again (hashchange)
    await p.waitForTimeout(1500)
    expect(await p.locator('[role="status"]').textContent().catch(() => ''), 'still signing in, not the sentence').toMatch(/Signing you in/)
    await expect(p.locator('[data-class-rescan]'), 'no rescan sentence while it waits').toHaveCount(0)
    expect(held.logins(), 'only the first login has gone; the second waits on the first').toBe(1)
    held.release() // first answer lands and is refused (given up); the second login then goes and signs in
    await p.waitForURL(/\/classes/, { timeout: 30000 })
    expect(await firstName(p), 'signed in as Ava on the second scan').toBe('Ava')
    await p.waitForTimeout(3000)
    await p.reload({ waitUntil: 'domcontentloaded' })
    await expect.poll(() => firstName(p), { timeout: 30000 }).toBe('Ava') // still Ava a reload later
  } finally { await p.close(); await ctx.close() }
})

// J — ANOTHER TAB signs in while this one is held: tab A holds Ava's answer and its window runs out; tab B (same
// browser) scans Ben's card and signs in. Releasing A's answer refuses it late — and ending A's login must leave Ben
// signed in, in BOTH tabs, a reload later. This is what proves endLateLogin does NOT clear the shared sign-in. RED if
// A ends with a full logout (Ben is signed out).
test('another tab signs in while this one is held → that child stays in both tabs, after reload', async () => {
  const ctx = await browser.newContext()
  const a = await ctx.newPage()
  const b = await ctx.newPage()
  try {
    const held = await holdLogin(a)
    await a.clock.install()
    await a.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // A: Ava, answer held
    await a.clock.runFor(1500)
    await a.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true)
    await b.goto(toApp(cards[1].link), { waitUntil: 'domcontentloaded' }) // B: Ben, another tab, real clock
    await b.waitForURL(/\/classes/, { timeout: 30000 })
    expect(await firstName(b), 'tab B signed in as Ben').toBe('Ben')
    await a.clock.fastForward(WINDOW_MS + 5000) // A's scan runs out, so its held answer will be refused as late
    await a.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    held.release() // A's answer refused late → endLateLogin, which keeps the shared sign-in (Ben)
    await a.clock.runFor(5000)
    await a.waitForTimeout(3000)
    await b.reload({ waitUntil: 'domcontentloaded' })
    await expect.poll(() => firstName(b), { timeout: 30000 }).toBe('Ben') // B still Ben after a reload
    await expect.poll(() => firstName(a), { timeout: 30000 }).toBe('Ben') // A resumed the shared sign-in — also Ben
  } finally { await a.close(); await b.close(); await ctx.close() }
})

// K — "Sign in as … instead?" pressed offline, and pressed after the window: no login leaves the page either way. Ben
// is signed in first; Ava's card then shows the switch button. The same gate guards the button as the automatic road.
test('"Sign in as … instead?" pressed offline, or after the window, sends no login', async () => {
  const ctx = await browser.newContext()
  const seed = await ctx.newPage()
  await seed.goto(toApp(cards[1].link), { waitUntil: 'domcontentloaded' }) // sign in as Ben in this browser first
  await seed.waitForURL(/\/classes/, { timeout: 30000 })
  await seed.close()
  // offline press
  const off = await ctx.newPage()
  try {
    await off.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // Ava's card, with Ben signed in → the question
    await off.locator('[data-class-card-switch]').waitFor({ timeout: 40000 })
    await spyLogins(off)
    await offline(ctx)
    await expect.poll(() => status(off), { timeout: 40000 }).not.toBe('connected')
    await off.locator('[data-class-card-switch]').click()
    await off.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await off.waitForTimeout(1000)
    expect(await logins(off), 'the offline switch sent no login').toBe(0)
    expect(await firstName(off), 'still Ben; the switch offline signed nobody new in').toBe('Ben')
    await online(ctx, off)
  } finally { await off.close() }
  // after-the-window press (virtual clock), fresh page
  const late = await ctx.newPage()
  try {
    await late.clock.install()
    await late.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await late.clock.runFor(1500)
    await late.locator('[data-class-card-switch]').waitFor({ timeout: 40000 })
    await spyLogins(late)
    await late.clock.fastForward(WINDOW_MS + 5000) // the scan is now past its two minutes
    await late.locator('[data-class-card-switch]').click()
    await late.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await late.clock.runFor(1000)
    expect(await logins(late), 'a switch after the window sent no login').toBe(0)
  } finally { await late.close(); await ctx.close() }
})

// L — a first scan's answer must not clear the SECOND scan's two-minute timer. Hold the first answer; scan again (the
// second waits); release the first (refused, given up) and hold the second too; move the clock past the SECOND scan's
// window → the sentence. RED without the `if (cur) clearDeadline()` guard in the answer handler (the first answer
// would clear the second's timer, so the sentence never comes).
test("a first scan's answer does not clear the second scan's timer", async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p) // holds the first answer
    await p.clock.install()
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.clock.runFor(1500)
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // first login held
    await p.evaluate((h) => { window.location.hash = h }, hashOf(cards[0].link)) // scan again; second waits on the first
    await p.clock.runFor(500)
    held.rearm() // hold the SECOND answer too
    held.release() // first answer lands, is refused (given up); the second login then goes and ITS answer is held
    await expect.poll(() => held.logins(), { timeout: 30000 }).toBe(2) // the second login went
    await expect.poll(() => held.caught(), { timeout: 30000 }).toBe(true) // and its answer is now held
    await p.clock.fastForward(WINDOW_MS + 5000) // past the SECOND scan's window
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 }) // the sentence: the second's timer survived
    expect(await userId(p), 'nobody signed in; the second scan timed out').toBeNull()
  } finally { await p.close(); await ctx.close() }
})

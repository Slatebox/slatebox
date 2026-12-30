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
//  B. BACK IN TIME — a card opened offline signs its student in within 5 s of the connection coming back (the page
//     connects again at once on the browser's 'online'): the page left as it is, and the page loaded again while
//     offline and the card scanned again, still offline, as the page asks. And on a weak network, where the browser
//     never says 'online': the page tries about every second by itself (quick-reconnect.mjs). RED without that helper:
//     the connection's own waits grow to 8 to 13 s by then, and to minutes later.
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
import { holdLogin, installTestClock } from './hold-answer.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const RUNS = 5
const WINDOW_MS = 2 * 60 * 1000
const BACK_MS = 5000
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
// count the FRESH card/name 'login' methods (methodArguments[0].slateboxClass) that LEAVE the page, by wrapping the
// DDP connection's send. Only fresh logins — NOT Meteor's own {resume: token} login, which it replays whenever it
// reconnects (e.g. after a clock jump trips the heartbeat); a resume is not a card sign-in and must not be counted.
const spyLogins = (page) => page.evaluate(() => {
  const conn = window.Meteor && window.Meteor.connection
  if (!conn || conn.__loginSpy) return Boolean(conn)
  conn.__loginCount = 0
  const orig = conn._send.bind(conn)
  // _send takes more than one argument here; pass them all through
  conn._send = (...args) => { try { const m = args[0]; if (m && m.msg === 'method' && m.method === 'login' && m.params && m.params[0] && m.params[0].slateboxClass) conn.__loginCount += 1 } catch (e) { /* ignore */ } return orig(...args) }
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

// B — BACK IN TIME: the connection returns inside the window, and the student is in within 5 s without touching anything.
for (const { how, again, silent } of [
  { how: 'without a reload' },
  { how: 'after a reload while offline and a new scan', again: true },
  { how: "when the browser never says 'online'", silent: true },
]) {
  test(`back online → /classes within 5 s, ${how}, 5 times`, async () => {
    const times = []
    for (let i = 0; i < RUNS; i += 1) {
      const ctx = await browser.newContext()
      await offline(ctx)
      const p = await ctx.newPage()
      try {
        await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
        await settleOffline(p)
        if (again) {
          await p.reload({ waitUntil: 'domcontentloaded' })
          await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 }) // said offline too, not only once it is connected
          await settleOffline(p)
          expect(await userId(p), 'nobody is signed in by a page without a card').toBeNull()
          await p.evaluate((h) => { window.location.hash = h }, hashOf(cards[0].link))
        }
        await p.locator('[data-class-join-offline]').waitFor({ timeout: 40000 }) // it waits with the card in hand
        await expect(p.locator('[data-class-rescan]')).toHaveCount(0)
        expect(await status(p), 'still offline until here').not.toBe('connected')
        await spyLogins(p)
        if (silent) await p.waitForTimeout(6500) // long enough offline that the connection's own next try is far off
        const t0 = Date.now()
        if (silent) for (const pat of DDP) await ctx.unroute(pat)
        else await online(ctx, p)
        await p.waitForURL(/\/classes/, { timeout: 60000 })
        times.push(Date.now() - t0)
        expect(await firstName(p), "signed in as THAT card's child (Ava)").toBe('Ava')
        expect(await logins(p), 'exactly one login left the page').toBe(1)
      } finally { await p.close(); await ctx.close() }
    }
    console.log(`[back in time, ${how}] online→/classes: ${times.join(', ')}ms (load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')})`)
    for (const ms of times) expect(ms, 'back online → /classes within 5 s').toBeLessThan(BACK_MS)
  })
}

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

// H — HELD ANSWER past the window, line NOT cut: the card login reaches the server, but the answer is kept back until
// the deadline passes. A test clock advances only the two-minute deadline and leaves DDP's heartbeats real, so the
// socket stays open and connected — nothing reconnects of its own accord. The client's deadline shows the rescan note;
// the valid answer then arrives late and must be REFUSED. Before release: connected, ONE socket, ONE login. After it:
// still exactly one login — no _reconnectStopper replay — and endLateLogin made a second socket. If a second login
// ever appears here (on real heartbeats, with no cut), that is a product fault (a replayed login), not test noise.
test('a card answer held past the window → refused late, nobody signed in (not by a lost socket)', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    const clk = await installTestClock(p) // heartbeats + the 100s socket watchdog stay real; only the app's card deadline is on the clock
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // the card login left; its answer is held
    expect(await status(p), 'still connected while the answer is held (heartbeats are real)').toBe('connected')
    expect(held.sockets(), 'one socket, not replaced').toBe(1)
    expect(held.logins(), 'one card login reached the server').toBe(1)
    await clk.pass() // the client's own card deadline fires while the answer is still held (exactly one timer)
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 }) // the window ran out: "Scan your card again"
    // Right before release: the socket must still be genuinely up — firing the deadline did not lose it.
    expect(await status(p), 'still connected after the deadline fired (the socket was not lost)').toBe('connected')
    expect(held.sockets(), 'the clock did not replace the socket — the held answer is still on the original one').toBe(1)
    held.release() // let the valid answer through, late
    await p.waitForTimeout(3000) // endLateLogin ends the login and remakes the socket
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
    const clk = await installTestClock(p)
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true)
    await clk.pass()
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    // the deadline fired but the socket is still genuinely up: the late answer is refused by the APP, not lost to a dead socket
    expect(await status(p), 'still connected right before the late answer is released').toBe('connected')
    expect(held.sockets(), 'the socket was not replaced since the answer was caught').toBe(1)
    held.release() // refused late; the login is ended
    await p.waitForTimeout(3000)
    expect(await userId(p), 'nobody signed in by the refused answer').toBeNull()
    const before = held.sockets()
    held.drop() // a REAL drop: the open socket closes (code 3001) and reconnects are refused
    await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected') // the connection really went down
    held.undrop()
    await p.evaluate(() => window.Meteor?.reconnect?.())
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected') // ...and came back
    expect(held.sockets(), 'the drop really made a new socket on return').toBeGreaterThan(before)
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
    // while the first answer is held the page keeps saying "Signing you in…", never the give-up sentence
    await expect(p.getByText(/Signing you in/), 'the page says it is signing in while the first answer is held').toBeVisible({ timeout: 20000 })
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
    const clk = await installTestClock(a)
    await a.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // A: Ava, answer held
    await a.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true)
    await b.goto(toApp(cards[1].link), { waitUntil: 'domcontentloaded' }) // B: Ben, another tab, real clock
    await b.waitForURL(/\/classes/, { timeout: 30000 })
    expect(await firstName(b), 'tab B signed in as Ben').toBe('Ben')
    await clk.pass() // A's scan runs out, so its held answer will be refused as late
    await a.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    // A's socket is still up after the deadline fired: its held answer is refused late by the APP, not lost to a dead socket
    expect(await status(a), 'tab A still connected right before its late answer is released').toBe('connected')
    expect(held.sockets(), 'tab A socket not replaced since the answer was caught').toBe(1)
    held.release() // A's answer refused late → endLateLogin, which keeps the shared sign-in (Ben)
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
  const net = await holdLogin(off, { hold: false }) // owns off's route so it can drop the socket (holds nothing)
  try {
    await off.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // Ava's card, with Ben signed in → the question
    await off.locator('[data-class-card-switch]').waitFor({ timeout: 40000 })
    // the question names the signed-in student by their REAL first name (signedInName(current)), never the class-xxxx username
    expect(((await off.locator('[data-class-card-stay]').textContent()) || ''), 'the question names the signed-in student (Ben), not a username').toMatch(/Ben/)
    await spyLogins(off)
    net.drop() // a real network drop, so the OPEN socket closes (code 3001) and DDP leaves "connected"
    await expect.poll(() => status(off), { timeout: 40000 }).not.toBe('connected')
    await off.locator('[data-class-card-switch]').click()
    await off.locator('[data-class-rescan]').waitFor({ timeout: 20000 })
    await off.waitForTimeout(1000)
    expect(await logins(off), 'the offline switch sent no login').toBe(0)
    expect(await firstName(off), 'still Ben; the switch offline signed nobody new in').toBe('Ben')
    net.undrop()
  } finally { await off.close() }
  // after-the-window press, fresh page. This is a Date.now-ran-on case, not a fired-deadline one: the switch reuses the
  // ORIGINAL scan and the confirm question already cleared that scan's deadline (ClassJoin line 171), so scan.givenUp
  // is never set here — only canSend's `Date.now()-scan.at >= window` can gate the press. So it stays on page.clock
  // (moving the wall clock is the whole point); the heartbeat going "waiting" is irrelevant, this asserts only logins.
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
    const clk = await installTestClock(p)
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // first login held
    await p.evaluate((h) => { window.location.hash = h }, hashOf(cards[0].link)) // scan again; second waits on the first
    await p.waitForTimeout(500)
    held.rearm() // hold the SECOND answer too
    held.release() // first answer lands, is refused (given up); the second login then goes and ITS answer is held
    await expect.poll(() => held.logins(), { timeout: 30000 }).toBe(2) // the second login went
    await expect.poll(() => held.caught(), { timeout: 30000 }).toBe(true) // and its answer is now held
    await clk.pass() // past the SECOND scan's window
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 }) // the sentence: the second's timer survived
    expect(await userId(p), 'nobody signed in; the second scan timed out').toBeNull()
  } finally { await p.close(); await ctx.close() }
})

// M — the SAME student scanning their own card again (already signed in as them) goes straight to /classes with no
// question. Proves `if (out?.mine) { navigate('/classes') }`. RED without it: the page raises the switch question
// about the student themselves and never navigates.
test('the same student scanning their own card again goes straight on, no question', async () => {
  const ctx = await browser.newContext()
  const seed = await ctx.newPage()
  await seed.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // sign in as Ava first
  await seed.waitForURL(/\/classes/, { timeout: 30000 })
  await seed.close()
  const p = await ctx.newPage()
  try {
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' }) // Ava's OWN card again, Ava already signed in
    await p.waitForURL(/\/classes/, { timeout: 30000 }) // straight on
    expect(await firstName(p), 'still Ava').toBe('Ava')
    await expect(p.locator('[data-class-card-switch]'), 'no switch question for your own card').toHaveCount(0)
  } finally { await p.close(); await ctx.close() }
})

// N — a card whose lookup FAILS while someone is signed in shows a problem and KEEPS them signed in; it never offers a
// switch (which would sign them out first, only to find the card does not work). Proves the .catch → setProblem path
// RED if a failed lookup signs the person out or offers the switch button.
test('a bad card while signed in shows a problem, keeps the person signed in, offers no switch', async () => {
  const ctx = await browser.newContext()
  const seed = await ctx.newPage()
  await seed.goto(toApp(cards[1].link), { waitUntil: 'domcontentloaded' }) // sign in as Ben first
  await seed.waitForURL(/\/classes/, { timeout: 30000 })
  await seed.close()
  const p = await ctx.newPage()
  try {
    const bad = cards[0].link.replace(/#s=.+$/, '#s=0000000000000000000000000000000000000000000000000000000000000000') // Ava's cardId, a wrong secret
    await p.goto(toApp(bad), { waitUntil: 'domcontentloaded' })
    await p.locator('.MuiAlert-standardError').waitFor({ timeout: 40000 }) // the red problem box
    await p.waitForTimeout(1500)
    expect(await firstName(p), 'still Ben; a bad card signed nobody out').toBe('Ben')
    await expect(p.locator('[data-class-card-switch]'), 'a bad card offers no switch').toHaveCount(0)
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
  } finally { await p.close(); await ctx.close() }
})

// O — FORCED CUT, replay landing AFTER the window (the companion to H, where the line is NOT cut). Hold the card
// answer; pass the window WHILE STILL CONNECTED so "Scan your card again." is already there; THEN drop the line so the
// held answer is lost and the login is left outstanding; bring the line back. Meteor redials and REPLAYS the
// outstanding login — so a SECOND login really goes (logins()===2, checked BEFORE userId, else the test passes when
// nothing replayed). The replay's answer lands after the two minutes, so validateResult refuses it too: the APP (not
// the test — we do NOT re-hold) refuses it, nobody is signed in, nothing of the earlier child shows. RED if a login
// replayed after the window signs the child in. (A cut INSIDE the window is a different, correct case — not this one.)
test('a forced cut mid-sign-in, replay after the window → refused too, nobody signed in', async () => {
  const ctx = await browser.newContext()
  const p = await ctx.newPage()
  try {
    const held = await holdLogin(p)
    const clk = await installTestClock(p)
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => held.caught(), { timeout: 40000 }).toBe(true) // the card login left; its answer is held
    expect(held.logins(), 'one login so far').toBe(1)
    expect(await status(p), 'connected while the answer is held').toBe('connected')
    await clk.pass() // run the scan out while STILL connected
    await p.locator('[data-class-rescan]').waitFor({ timeout: 20000 }) // "Scan your card again." is already there
    expect(await userId(p), 'nobody in at the window').toBeNull()
    held.drop() // NOW force the cut: the held answer is lost, the login stays outstanding in Meteor
    await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected')
    held.undrop()
    await p.evaluate(() => window.Meteor?.reconnect?.()) // Meteor redials and replays the outstanding login, after the window
    await expect.poll(() => status(p), { timeout: 40000 }).toBe('connected')
    await p.waitForTimeout(2500)
    console.log(`[forced-cut] logins=${held.logins()} sockets=${held.sockets()} userId=${await userId(p)} url=${p.url()}`)
    expect(held.logins(), 'the login really replayed after the cut — a SECOND login went').toBe(2) // BEFORE userId
    expect(await userId(p), 'the replay, landing after the window, is refused too: nobody signed in').toBeNull()
    expect(await firstName(p), 'nothing of the earlier child shows').toBeNull()
    expect(p.url(), 'did not navigate to /classes').not.toMatch(/\/classes/)
  } finally { await p.close(); await ctx.close() }
})

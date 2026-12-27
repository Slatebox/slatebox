// Runtime proof (fix/card-reconnect-1225): a sign-in card opened with NO connection signs the student in within 5 s
// of the device coming back online — with AND without a reload while offline, five times each. The card page
// (ClassJoin) is a TOP-LEVEL route outside the app shell, so it has no ConnectionStatus and never ran
// startConnectionWatch; without the fix it falls back to Meteor's DEFAULT backoff (2.4-7.3 s, 10 s, 23 s, up to
// 5 MIN) and does nothing when the browser fires 'online', so the sign-in arrives late — worst after a reload,
// which piles up failed attempts and pushes the next retry out. startQuickReconnect (connectionWatch.js) installs
// the tamed RETRY backoff and reconnects at once on 'online'.
//
// "Offline" blocks DDP at the socket so the page still loads but cannot connect; "back online" unblocks it AND
// fires the browser's own 'online' event — exactly what a real network return does (a route-unblock alone fires no
// such event). Without the fix the event is ignored, so this stays RED; with the fix it reconnects at once (GREEN).
// This is faithful, not rigged: the only thing that changes between red and green is whether the page acts on the
// 'online' the browser already fires.
import { chromium, expect, test } from '@playwright/test'
import { createHash, randomBytes } from 'node:crypto'
import os from 'node:os'
import { ddp } from './disposable-account.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const WITHIN_MS = 5000
const RUNS = 5
const pw = () => ({ digest: createHash('sha256').update(randomBytes(16)).digest('hex'), algorithm: 'sha-256' })
const toApp = (link) => link.replace(/^https?:\/\/[^/]+/, ORIGIN)
const DDP = ['**/sockjs/**', '**/websocket']
const offline = async (ctx) => { for (const pat of DDP) await ctx.route(pat, (r) => r.abort()) }
// back online: restore the socket AND fire the browser's own 'online' event, as a real network return does.
const online = async (ctx, page) => {
  for (const pat of DDP) await ctx.unroute(pat)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
}
const status = (page) => page.evaluate(() => (window.Meteor?.status?.().status || 'none'))
const firstName = (page) => page.evaluate(() => (window.Meteor?.user?.()?.profile?.firstName || null))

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
  if (cards.length < 1) throw new Error(`need >=1 card, got ${cards.length}`)
  browser = await chromium.launch()
})
test.afterAll(async () => { await browser?.close() })
// Five iterations of up-to-WITHIN_MS waits plus loads; the per-test lifetime must fit them or the test is cut off
// mid-wait (a config bug, not the app). The WITHIN_MS assertion below is what judges the actual sign-in speed.
test.beforeEach(() => { test.setTimeout(180000) })

// One offline-open → back-online → /classes cycle, in a FRESH guest context. Returns the online→/classes ms.
async function cycle({ reload }) {
  const ctx = await browser.newContext()
  await offline(ctx)
  const p = await ctx.newPage()
  try {
    await p.goto(toApp(cards[0].link), { waitUntil: 'domcontentloaded' })
    await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
    await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected') // loaded but not connected
    if (reload) {
      await p.reload({ waitUntil: 'domcontentloaded' })
      await p.locator('[data-class-join]').waitFor({ timeout: 40000 })
      await expect.poll(() => status(p), { timeout: 40000 }).not.toBe('connected')
    }
    const t0 = Date.now()
    await online(ctx, p)
    await p.waitForURL(/\/classes/, { timeout: 60000 })
    const ms = Date.now() - t0
    expect(await firstName(p), "signed in as THAT card's child (Ava)").toBe('Ava')
    return ms
  } finally {
    await p.close(); await ctx.close()
  }
}

test('back online → /classes within 5 s, WITHOUT a reload, 5 times', async () => {
  const times = []
  for (let i = 0; i < RUNS; i += 1) {
    console.log(`[no-reload ${i + 1}/${RUNS}] load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`)
    const ms = await cycle({ reload: false })
    console.log(`[no-reload ${i + 1}/${RUNS}] online→/classes: ${ms}ms`)
    times.push(ms)
  }
  console.log(`[no-reload] all: ${times.join(', ')}ms`)
  for (const ms of times) expect(ms, 'back online → /classes within 5 s (no reload)').toBeLessThan(WITHIN_MS)
})

test('back online → /classes within 5 s, AFTER a reload while offline, 5 times', async () => {
  const times = []
  for (let i = 0; i < RUNS; i += 1) {
    console.log(`[reload ${i + 1}/${RUNS}] load ${os.loadavg().map((x) => x.toFixed(2)).join(' ')}`)
    const ms = await cycle({ reload: true })
    console.log(`[reload ${i + 1}/${RUNS}] online→/classes: ${ms}ms`)
    times.push(ms)
  }
  console.log(`[reload] all: ${times.join(', ')}ms`)
  for (const ms of times) expect(ms, 'back online → /classes within 5 s (after a reload while offline)').toBeLessThan(WITHIN_MS)
})

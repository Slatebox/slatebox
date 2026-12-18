// A change the person made is never lost on a reload (imports/api/common/leave-save.mjs). r32 TEST walk 2026-12-16: on
// a phone, a marker dropped on a course stop came back empty after a reload in 2 of 7 runs, while TEST pods were being
// replaced: the answer was waiting on a connection that had dropped, and Meteor keeps such a call in memory until it
// reconnects, which a reload never lets it do. A canvas edit has a second window: its save waits 500 ms.
//
// Each case runs SLATEBOX_LEAVE_REPEAT times (20 by default), each in a fresh phone browser (390x844, touch):
//   - a course stop (the quick run's first stop, a marker on a scale), as a guest and as a signed-in member: the
//     connection drops (Meteor.disconnect, as when a pod goes away), the marker is dropped with a finger, the page
//     reloads at once; after the reload the marker reads the same value;
//   - a normal slate (/new?empty=1), as a guest and as a member: a note is dragged with a finger and the page reloads
//     at once, inside the save's 500 ms wait; the server holds the note where it was dropped.
// On TEST v2.57.0 (before the fix) every run of every case lost the change: 80 of 80. With the fix, on a local build:
// 80 of 80 kept.
//
// And SLATEBOX_LEAVE_LOST_REPEAT times (10 by default), as a guest and as a member: a course stop where the request the
// page sends as it goes is lost too (the network is down, not only the app's connection). r34/r35 TEST walks
// 2026-12-17: 3 course drops in 160 came back empty after the reload: that request never got out, or reached the server
// after the next page had read the course. The tab keeps the answer until it is answered, and the next course page
// settles it before it reads the course (leave-save.mjs keptAnswers, settleKeptAnswers). Before that fix every run of
// this lane lost the marker.
// The same, with that request held and sent only once the next page has read the course and drawn the stop.
//   npx playwright test -c scripts/playwright.config.mjs leave-save.spec.mjs -g "request as the page goes"
//
// Against a running app (local or TEST; every account it makes is deleted at the end of its run):
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test leave-save.spec.mjs --workers=1
// SLATEBOX_LEAVE_COURSE names a library course with a scale on its quick run's first stop (security-awareness).
import { randomBytes } from 'node:crypto'
import { devices, expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

deleteDisposableAccounts(test)

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const COURSE = process.env.SLATEBOX_LEAVE_COURSE || 'security-awareness'
const REPEAT = Number(process.env.SLATEBOX_LEAVE_REPEAT || 20)
const LOST_REPEAT = Number(process.env.SLATEBOX_LEAVE_LOST_REPEAT || 10)
const PHONE = { ...devices['iPhone 13'], viewport: { width: 390, height: 844 } }
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)

/** A finger drag, as a phone sends it (CDP touch events). */
async function fingerDrag(page, from, to) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y, id: 1 }] : [] })
  await touch('touchStart', from)
  for (let i = 1; i <= 16; i++) await touch('touchMove', { x: from.x + (to.x - from.x) * i / 16, y: from.y + (to.y - from.y) * i / 16 })
  await touch('touchEnd')
}

async function signUp(page) {
  await page.goto(ORIGIN + '/login?probe=1')
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await page.evaluate((c) => new Promise((ok, no) => window.Accounts.createUser(c, (e) => (e ? no(e) : ok()))),
    { email: `leave-save-${randomBytes(6).toString('hex')}@slatebox.invalid`, password: randomBytes(20).toString('hex'), profile: { firstName: 'Leave', lastName: 'Save' } })
  await page.waitForFunction(() => Boolean(window.Meteor.userId()))
}

// ---------------------------------------------------------------- a course stop
const findMarker = () => {
  const s = [...(window.__slateboxInstances || []), window.slate].filter(Boolean).find((x) => x?.nodes?.allNodes?.some((n) => /(^|:)card-me$/.test(n.options.id)))
  if (!s) return null
  const me = s.nodes.allNodes.find((n) => /(^|:)card-me$/.test(n.options.id))
  const board = me.options.id.slice(0, -'card-me'.length)
  const col = s.nodes.allNodes.find((n) => n.options.id === board + 'column-line')?.svgGroup?.node?.getBoundingClientRect()
  const r = me.svgGroup.node.getBoundingClientRect()
  const ticks = col ? [...document.querySelectorAll('svg text')].map((t) => ({ v: t.textContent.trim(), b: t.getBoundingClientRect() }))
    .filter((t) => /^-?\d+(\.\d+)?%?$/.test(t.v) && t.b.width > 0 && t.b.x >= col.x - 5 && t.b.right <= col.right + 5 && t.b.y > col.y && t.b.bottom < col.bottom)
    .map((t) => ({ v: parseFloat(t.v), x: t.b.x + t.b.width / 2, y: t.b.y })) : []
  return { text: me.options.text, box: { x: r.x, y: r.y, w: r.width, h: r.height }, col: col && { x: col.x, y: col.y, w: col.width, h: col.height }, ticks }
}
const valueOf = (text) => { const m = String(text ?? '').match(/(-?\d+(\.\d+)?)\s*%?\s*$/); return m ? Number(m[1]) : null }

async function courseCase(browser, member, { lost = false, late = false } = {}) {
  const context = await browser.newContext(PHONE)
  const page = await context.newPage()
  if (member) await signUp(page)
  const url = `${ORIGIN}/library/${COURSE}/play?run=quick`
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.waitForFunction(findMarker, null, { timeout: 90000 })
  await page.waitForTimeout(3000)
  const m = await page.evaluate(findMarker)
  expect(valueOf(m.text), 'the marker waits, unplaced').toBe(null)
  const lo = m.ticks.reduce((p, t) => (t.v < p.v ? t : p), m.ticks[0])
  const hi = m.ticks.reduce((p, t) => (t.v > p.v ? t : p), m.ticks[0])
  const toX = m.ticks.length >= 2 ? lo.x + (hi.x - lo.x) * (37 - lo.v) / (hi.v - lo.v) : m.col.x + m.col.w * 0.37
  const line = m.ticks.length ? Math.min(...m.ticks.map((t) => t.y)) : m.col.y + m.col.h / 2
  // the network is down: the request the page sends as it goes never gets out (the next page has the network back); or
  // late: it is held here and reaches the server only after the next page has read the course (a slow pod)
  if (lost || late) {
    await page.evaluate(() => {
      const real = window.fetch
      window.__leaveLost = []
      window.fetch = (url, init) => {
        if (String(url).includes('/sb/leave-save')) { window.__leaveLost.push({ body: init?.body, headers: init?.headers }); return Promise.reject(new TypeError('Failed to fetch')) }
        return real(url, init)
      }
      navigator.sendBeacon = () => { window.__leaveLost.push(null); return false }
    })
  }
  // the connection drops (a pod replaced, a phone between networks), then the finger drops the marker
  await page.evaluate(() => window.Meteor.disconnect())
  await fingerDrag(page, { x: m.box.x + m.box.w / 2, y: m.box.y + m.box.h / 2 }, { x: toX, y: line - m.box.h / 2 - 6 })
  await expect.poll(async () => valueOf((await page.evaluate(findMarker))?.text), { timeout: 5000 }).not.toBe(null)
  const placed = valueOf((await page.evaluate(findMarker)).text)
  let held = []
  if (lost || late) {
    // the page is hidden (pagehide, as the reload fires it): its request goes, and is lost (or held)
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })))
    held = await page.evaluate(() => window.__leaveLost)
    expect(held.length, 'the page sent its answer as it went, and it was lost').toBeGreaterThan(0)
  }
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(findMarker, null, { timeout: 90000 })
  if (late) {
    // the next page has read the course and drawn the stop: only now does the held request reach the server
    await page.waitForTimeout(1500)
    const statuses = await page.evaluate((list) => Promise.all(list.filter(Boolean).map((r) => fetch('/sb/leave-save', { method: 'POST', credentials: 'omit', headers: r.headers, body: r.body }).then((x) => x.status))), held)
    expect(statuses.length, 'the held request went late').toBeGreaterThan(0)
  }
  await expect.poll(async () => valueOf((await page.evaluate(findMarker))?.text), { timeout: 15000, message: 'the dropped marker after the reload' }).toBe(placed)
  return context
}

// ---------------------------------------------------------------- a normal slate
async function slateCase(browser, member) {
  const context = await browser.newContext(PHONE)
  const page = await context.newPage()
  if (member) await signUp(page)
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => Boolean(window.Meteor?.userId()) && Boolean(window.slate?.v2?.addNode), null, { timeout: 120000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  const shareId = new URL(page.url()).pathname.split('/').pop()
  const id = `leave-${randomBytes(4).toString('hex')}`
  await page.evaluate((nid) => window.slate.v2.addNode({ id: nid, text: 'Drag me', x: 60, y: 160, width: 160, height: 90 }), id)
  const stored = (key, nid) => page.evaluate(([k, n]) => window.Meteor.callAsync('slates.open', { shareId: k })
    .then((v) => (v?.slateBase?.nodes ?? []).find((x) => x.options?.id === n)?.options ?? null), [key, nid])
  await expect.poll(async () => Boolean(await stored(shareId, id)), { timeout: 30000 }).toBe(true)
  const before = await stored(shareId, id)
  // a point on the note that nothing covers, on screen
  const from = await page.evaluate((nid) => {
    const node = window.slate.v2.nodes.allNodes.find((n) => n.options.id === nid)
    const r = node.svgGroup.node.getBoundingClientRect()
    for (let fy = 0.2; fy < 1; fy += 0.1) for (let fx = 0.2; fx < 1; fx += 0.1) {
      const x = r.x + r.width * fx; const y = r.y + r.height * fy
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue
      if (document.elementFromPoint(x, y)?.closest?.('[data-node-id]')?.getAttribute('data-node-id') === nid) return { x, y }
    }
    return null
  }, id)
  expect(from, 'the new note is on screen').not.toBe(null)
  await fingerDrag(page, from, { x: Math.min(from.x + 120, 330), y: from.y + 140 })
  const moved = await page.evaluate((nid) => ({ ...window.slate.v2.nodes.allNodes.find((n) => n.options.id === nid).options }), id)
  expect(Math.abs(moved.x - before.x) + Math.abs(moved.y - before.y), 'the finger moved the note').toBeGreaterThan(40)
  // at once: inside the save's 500 ms wait
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.waitForFunction(() => Boolean(window.Meteor?.status().connected) && Boolean(window.Meteor.userId()), null, { timeout: 90000 })
  await expect.poll(async () => {
    const now = await stored(shareId, id)
    return now ? Math.round(Math.abs(now.x - moved.x) + Math.abs(now.y - moved.y)) : -1
  }, { timeout: 15000, message: 'the server holds the note where the finger left it' }).toBeLessThan(2)
  return context
}

for (const member of [false, true]) {
  const who = member ? 'a member' : 'a guest'
  for (let run = 1; run <= LOST_REPEAT; run++) {
    test(`course stop, ${who}, phone: the marker dropped while the network is down is kept after a reload, though the request as the page goes is lost (${run}/${LOST_REPEAT})`, async ({ browser }) => {
      const context = await courseCase(browser, member, { lost: true })
      await context.close()
    })
  }
  for (let run = 1; run <= LOST_REPEAT; run++) {
    test(`course stop, ${who}, phone: the marker dropped while the connection is down is kept after a reload, though the request as the page goes arrives late (${run}/${LOST_REPEAT})`, async ({ browser }) => {
      const context = await courseCase(browser, member, { late: true })
      await context.close()
    })
  }
  for (let run = 1; run <= REPEAT; run++) {
    test(`course stop, ${who}, phone: the marker dropped as the connection drops is kept after a reload (${run}/${REPEAT})`, async ({ browser }) => {
      const context = await courseCase(browser, member)
      await context.close()
    })
    test(`normal slate, ${who}, phone: a note dragged just before a reload is saved (${run}/${REPEAT})`, async ({ browser }) => {
      const context = await slateCase(browser, member)
      await context.close()
    })
  }
}

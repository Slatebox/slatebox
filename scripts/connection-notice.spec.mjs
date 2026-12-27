// The connection notice, in a real browser against a deployed app (owner report 2026-12-02: "You are
// offline. Keep working…" showed "quite often" on a good network: every deploy restarted the app's server).
// The page's DDP socket goes through Playwright's routeWebSocket, so the spec can cut it mid-edit and
// refuse new ones for a while, as a server restart does, while the browser's network stays up:
//   1. a restart that is back within 3 s: nothing is shown at all, never "offline"; the note made while cut
//      off is saved and is there after a reload;
//   2. a restart that takes 12 s: nothing for 5 s, then "Reconnecting…", never "offline"; then
//      "All changes saved"; the note is there after a reload;
//   3. the browser really offline (context.setOffline): "You are offline"; back online, "All changes
//      saved"; the note is there after a reload.
// A fresh guest each run (?probe=1 marks the traffic), removed at the end. Disposable: a local app or test only.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test connection-notice.spec.mjs
// SLATEBOX_CHROMIUM names a Chromium executable (else the installed Chrome).
import { expect, test } from '@playwright/test'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const host = new URL(ORIGIN).hostname
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(host), 'Disposable guests: a local app or test only.')

test.use({
  ...(process.env.SLATEBOX_CHROMIUM ? { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } } : { channel: 'chrome' }),
  viewport: { width: 1440, height: 900 },
})
test.describe.configure({ mode: 'serial' })
test.setTimeout(240000)

// The app's own DDP socket (SockJS's websocket transport, or Meteor's plain /websocket), not the
// live-collaboration relay's.
const DDP = url => url.origin === new URL(ORIGIN).origin.replace(/^http/, 'ws') && /\/(sockjs\/[^/]+\/[^/]+\/)?websocket$/.test(url.pathname)

// Every text the notice showed, with when (ms since the page started), from the first paint on.
function recordNotices() {
  window.__notices = []
  const seen = new WeakMap()
  const look = () => {
    for (const el of document.querySelectorAll('[data-connection-status], [data-offline-status]')) {
      const text = `${el.getAttribute('data-connection-status') ?? 'offline-status'}: ${el.textContent.trim()}`
      if (seen.get(el) !== text) { seen.set(el, text); window.__notices.push({ at: performance.now(), text }) }
    }
  }
  new MutationObserver(look).observe(document, { subtree: true, childList: true, characterData: true, attributes: true })
}

async function cuttable(page) {
  const line = { down: false, sockets: [] }
  await page.routeWebSocket(DDP, (ws) => {
    if (line.down) { ws.close({ code: 1001, reason: 'server restarting' }); return }
    const server = ws.connectToServer()
    line.sockets.push({ ws, server })
  })
  // SockJS falls back to HTTP streaming when its websocket fails: a restarting server refuses that too.
  await page.route(url => new URL(url).origin === new URL(ORIGIN).origin && new URL(url).pathname.startsWith('/sockjs/'),
    route => (line.down ? route.abort('connectionrefused') : route.continue()))
  line.cut = () => {
    line.down = true
    for (const { ws, server } of line.sockets.splice(0)) { ws.close({ code: 1001, reason: 'server restarting' }); server.close() }
  }
  line.restore = () => { line.down = false }
  return line
}

const notices = page => page.evaluate(() => window.__notices)
const sawOffline = list => list.some(n => /offline/i.test(n.text))
const connected = page => page.waitForFunction(() => window.Meteor?.status().connected, null, { timeout: 60000 })
const stored = (page, key, id) => page.evaluate(async ({ k, n }) => {
  const slate = await window.Meteor.callAsync('slates.open', { shareId: k })
  return (slate?.slateBase?.nodes ?? []).some(node => node.options?.id === n)
}, { k: key, n: id })

async function newGuestSlate(page) {
  await page.addInitScript(recordNotices)
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+$/, { timeout: 120000 })
  await page.waitForFunction(() => window.Meteor?.user()?.isAnonymous === true && window.slate?.v2?.addNode && window.Meteor.status().connected, null, { timeout: 90000 })
  await page.locator('[data-cookie-notice] button').click({ timeout: 2000 }).catch(() => {})
  return new URL(page.url()).pathname.split('/').pop()
}

const addNote = (page, id, text, x) => page.evaluate(o => window.slate.v2.addNode({ id: o.id, text: o.text, x: o.x, y: 0, width: 200, height: 100 }).options.id, { id, text, x })

async function persistsAfterReload(page, key, id) {
  await expect.poll(() => stored(page, key, id), { timeout: 30000 }).toBe(true)
  await page.reload()
  await page.waitForFunction(n => (window.slate?.v2?.nodes?.allNodes ?? []).some(node => node.options?.id === n), id, { timeout: 90000 })
}

// Each test's guest is removed with its page.
test.afterEach(async ({ page }) => {
  await page.evaluate(() => window.Meteor?.userId() && window.Meteor.callAsync('users.delete')).catch(() => null)
})

test('a server restart back within 3 s: nothing shown, never "offline"; the note made meanwhile is saved', async ({ page }) => {
  const line = await cuttable(page)
  const key = await newGuestSlate(page)
  await addNote(page, 'before-cut', 'Before the restart', 0)
  await expect.poll(() => stored(page, key, 'before-cut'), { timeout: 30000 }).toBe(true)
  const from = (await notices(page)).length

  line.cut()
  await page.waitForFunction(() => !window.Meteor.status().connected)
  await addNote(page, 'during-cut', 'Made while the server restarted', 260)
  await page.waitForTimeout(3000)
  line.restore()
  await connected(page)
  await page.waitForTimeout(3000)

  const shown = (await notices(page)).slice(from)
  expect(sawOffline(shown), JSON.stringify(shown)).toBe(false)
  expect(shown, 'a restart under 5 s shows nothing').toEqual([])
  await persistsAfterReload(page, key, 'during-cut')
})

test('a restart that takes 12 s: "Reconnecting…" only after 5 s, never "offline", then "All changes saved"', async ({ page }) => {
  const line = await cuttable(page)
  const key = await newGuestSlate(page)
  const from = (await notices(page)).length

  // the moment the page itself lost its connection, waited for from before the cut
  const down = page.waitForFunction(() => !window.Meteor.status().connected && performance.now())
  line.cut()
  const cutAt = await (await down).jsonValue()
  await addNote(page, 'long-cut', 'Made during a long restart', 0)
  await expect(page.locator('[data-connection-status="reconnecting"]')).toBeVisible({ timeout: 9000 })
  await expect(page.locator('[data-connection-status="reconnecting"]')).toHaveText(/^Reconnecting…/)
  await page.waitForTimeout(12000 - (await page.evaluate(() => performance.now())) + cutAt)
  line.restore()
  await connected(page)
  await expect(page.locator('[data-connection-status="saved"]')).toHaveText('All changes saved', { timeout: 20000 })

  const shown = (await notices(page)).slice(from)
  expect(sawOffline(shown), JSON.stringify(shown)).toBe(false)
  const firstReconnecting = shown.find(n => n.text.startsWith('reconnecting'))
  expect(firstReconnecting.at - cutAt, 'quiet for the first 5 s').toBeGreaterThanOrEqual(4900)
  await persistsAfterReload(page, key, 'long-cut')
})

test('the browser offline: "You are offline"; back online, "All changes saved"; the note is kept', async ({ page, context }) => {
  const line = await cuttable(page)
  const key = await newGuestSlate(page)

  await context.setOffline(true)
  line.cut()
  await page.waitForFunction(() => !window.Meteor.status().connected && navigator.onLine === false)
  await expect(page.locator('[data-offline-status]')).toHaveText(/You are offline\. Keep working: your changes are saved when you are back online\./, { timeout: 5000 })
  await addNote(page, 'offline-note', 'Made offline', 0)
  await page.waitForTimeout(3000)
  line.restore()
  await context.setOffline(false)
  await connected(page)
  await expect(page.locator('[data-connection-status="saved"]')).toHaveText('All changes saved', { timeout: 20000 })
  await persistsAfterReload(page, key, 'offline-note')
})

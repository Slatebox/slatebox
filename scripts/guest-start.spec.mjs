// A new guest's start in a running app, with one answer lost (a guest's page on TEST, 2026-12-18 08:13Z, waited forever
// after its account was made). The page's own socket is held here: from the answer named on, nothing the server sends on
// that socket reaches the page, as when a connection stops without closing. The page must connect afresh by itself and
// open the slate, as the same guest. scripts/guest-start.test.mjs has the same on a stand-in, with the second loss.
//   cd scripts && SLATEBOX_ORIGIN=https://test.slatebox.com npx playwright test guest-start.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable guests: a local app or test only.')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }), viewport: { width: 1280, height: 800 } })
test.setTimeout(120000)
deleteDisposableAccounts(test)

// SockJS frames: the page sends ["<ddp>", …], the server a["<ddp>", …].
const ddp = (frame) => {
  const text = String(frame)
  if (text[0] !== 'a' && text[0] !== '[') return []
  try { return JSON.parse(text[0] === 'a' ? text.slice(1) : text).map(each => JSON.parse(each)) } catch { return [] }
}

/** Hold the page's sockets: on the first `losses` of them, nothing arrives from the answer to `method` on. */
async function hold(page, method, losses = 1) {
  const seen = { sockets: 0, lost: 0, guests: new Set(), asked: [] }
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    if (!/sockjs/.test(socket.url())) return
    const nth = seen.sockets += 1
    const names = new Map()
    let stuck = false
    socket.onMessage((frame) => {
      for (const message of ddp(frame)) if (message.msg === 'method') { names.set(message.id, message.method); seen.asked.push(message.method) }
      server.send(frame)
    })
    server.onMessage((frame) => {
      for (const message of ddp(frame)) {
        if (message.msg !== 'result') continue
        const name = names.get(message.id)
        if (['users.createAnonymous', 'users.createGuestFromLink'].includes(name) && message.result) seen.guests.add(message.result.email)
        if (name === method && nth <= losses) { if (!stuck) seen.lost += 1; stuck = true }
      }
      if (!stuck) socket.send(frame)
    })
  })
  return seen
}
const opened = (page) => page.waitForFunction(() => /^\/canvas\/[A-Za-z0-9]+$/.test(location.pathname) && Boolean(window.slate?.shareId), null, { timeout: 60000 })

test('nothing lost: the slate opens on the first connection, well inside the limit', async ({ page }) => {
  const seen = await hold(page, null)
  const from = Date.now()
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await opened(page)
  expect(Date.now() - from).toBeLessThan(15000)
  expect(seen.sockets).toBe(1)
  expect(seen.guests.size).toBe(1)
  expect(seen.asked).not.toContain('connection.report')
})

// (collaborators.init is asked once the slate is drawn: it holds nothing back)
for (const method of ['users.createAnonymous', 'login', 'slates.generateShareId', 'slates.open']) {
  test(`the answer to ${method} is lost: the page connects afresh by itself and the slate opens, one guest`, async ({ page }) => {
    const seen = await hold(page, method)
    await page.goto(ORIGIN + '/new?empty=1&probe=1')
    await opened(page)
    expect(seen.lost).toBe(1)
    expect(seen.sockets).toBe(2)
    expect(seen.guests.size, 'asked twice, the same guest').toBe(1)
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0)
    await expect.poll(() => seen.asked.filter(name => name === 'connection.report').length).toBeGreaterThan(0)
  })
}

for (const [method, job] of [['firstSlate.create', true], ['users.createAnonymous', false]]) {
  test(`the start page: the answer to ${method} is lost: connected afresh by itself, one guest, one slate`, async ({ page }) => {
    const seen = await hold(page, method)
    await page.goto(ORIGIN + '/new?probe=1')
    if (job) await page.locator('[data-start-example]').click()
    else {
      // the app's own field and button, not the served page's (it shows the same question first)
      const app = page.locator('#react-target')
      await app.getByRole('textbox', { name: 'Tell Slatebox what you need' }).fill('columns: to do, doing, done')
      await app.getByRole('button', { name: 'Make it' }).click()
    }
    await opened(page)
    expect(seen.lost).toBe(1)
    expect(seen.sockets).toBe(2)
    expect(seen.guests.size).toBe(1)
    const mine = await page.evaluate(() => window.Meteor.callAsync('slates.open', { type: 'mine', limit: 10, skip: 0 }))
    expect(mine.counts.total, 'asked twice, one slate').toBe(1)
  })
}

test('a slate that is refused says why, with Try again, not that it took too long', async ({ page }) => {
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    const names = new Map()
    socket.onMessage((frame) => { for (const message of ddp(frame)) if (message.msg === 'method') names.set(message.id, message.method); server.send(frame) })
    server.onMessage((frame) => {
      const refused = ddp(frame).find(message => message.msg === 'result' && names.get(message.id) === 'slates.open')
      if (refused) socket.send('a' + JSON.stringify([JSON.stringify({ msg: 'result', id: refused.id, error: { error: 'refused', reason: 'Sign in with your company to open this.', errorType: 'Meteor.Error', message: 'x' } }), JSON.stringify({ msg: 'updated', methods: [refused.id] })]))
      else socket.send(frame)
    })
  })
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await expect(page.getByRole('alert').filter({ hasText: 'Sign in with your company to open this.' })).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
})

test('lost twice: Try again, in plain words; pressed, the page starts over as the same guest', async ({ page }) => {
  const seen = await hold(page, 'users.createAnonymous', 2)
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  const again = page.getByRole('button', { name: 'Try again' })
  await expect(again).toBeVisible({ timeout: 60000 })
  await expect(page.getByRole('alert')).toHaveText('Slatebox is taking too long to answer. Check your connection and try again.')
  await again.click()
  await opened(page)
  expect(seen.lost).toBe(2)
  expect(seen.guests.size).toBe(1)
})

test('a returning guest whose saved login is never answered: the page connects afresh and opens a new slate', async ({ page }) => {
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await opened(page)
  const guest = await page.evaluate(() => window.Meteor.userId())
  const seen = await hold(page, 'login')
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await opened(page)
  expect(seen.lost).toBe(1)
  expect(await page.evaluate(() => window.Meteor.userId())).toBe(guest)
  expect(seen.guests.size).toBe(0)
})

test('the canvas\'s code is never answered: asked once more, and the slate opens', async ({ page }) => {
  let held = 0
  let first = null
  await page.route('**/__meteor__/dynamic-import/fetch**', (route) => {
    const body = route.request().postData() || ''
    if (body.includes('"Canvas.jsx"') && !held) { held += 1; first = route; return undefined }
    return route.continue()
  })
  await page.goto(ORIGIN + '/new?empty=1&probe=1')
  await opened(page)
  expect(held).toBe(1)
  await first.abort().catch(() => null)
})

// Someone who comes by a shared link is a guest of that link (server/methods/link-guest.js), here a Slatebox course.
const COURSE = '/library/security-awareness/play?run=quick&probe=1'
const someone = (page) => page.waitForFunction(() => Boolean(window.Meteor?.userId?.()) && !window.Meteor.loggingIn(), null, { timeout: 60000 })
const starts = (seen) => seen.asked.filter((name) => /^users\.create/.test(name))

test('a course from its link: the answer to users.createGuestFromLink is lost: connected afresh by itself, one guest', async ({ page }) => {
  const seen = await hold(page, 'users.createGuestFromLink')
  await page.goto(ORIGIN + COURSE)
  await someone(page)
  expect(seen.lost).toBe(1)
  expect(seen.sockets).toBe(2)
  expect(seen.guests.size, 'asked twice, the same guest').toBe(1)
  expect(starts(seen)).toEqual(['users.createGuestFromLink', 'users.createGuestFromLink'])
  await expect.poll(() => seen.asked.includes('learn.enroll')).toBe(true)
})

test('a server from before users.createGuestFromLink: the page asks for an ordinary guest', async ({ page }) => {
  const asked = []
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    if (!/sockjs/.test(socket.url())) return
    socket.onMessage((frame) => {
      for (const message of ddp(frame)) if (message.msg === 'method') asked.push(message.method)
      // a name no server has: the real "method not found"
      server.send(String(frame).replaceAll('users.createGuestFromLink', 'users.notOnThisServer'))
    })
  })
  await page.goto(ORIGIN + COURSE)
  await someone(page)
  expect(asked.filter((name) => /^users\.create/.test(name))).toEqual(['users.createGuestFromLink', 'users.createAnonymous'])
})

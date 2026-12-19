// Changes made offline are never lost without a word (docs/offline.md "When a change cannot be saved yet"), with the app,
// its relay and a real browser. The app's connection passes through the test, which answers a save as a server in trouble would:
//   - a fault, a limit or a lost answer while saving: the change is drawn and waits here, and is saved by itself, once;
//   - a save that fails while the page is open is kept too, and tried again;
//   - a right to edit that is gone: the person is told, and can download what they wrote;
//   - a session the server ended: the change stays for its own person, opens for nobody else, and is saved when they are back;
//   - two tabs offline keep both changes; what the live room puts back over a saved change is put right.
// Disposable accounts on .invalid addresses, removed at the end; a local app or TEST only.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:4751 npx playwright test offline-edits.spec.mjs
// Heavy (browsers): through scripts/heavy-lock.sh where agents share.
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(240000)
deleteDisposableAccounts(test)

const PASSWORD = randomBytes(12).toString('hex')
const DDP = /sockjs|\/websocket/
const FAULT = { isClientSafe: true, error: 500, reason: 'Internal server error', message: 'Internal server error [500]', errorType: 'Meteor.Error' }
const LIMIT = { isClientSafe: true, error: 'too-many-requests', reason: 'Error, too many requests.', message: 'too many [too-many-requests]', errorType: 'Meteor.Error', details: { timeToReset: 3000 } }
const DENIED = { isClientSafe: true, error: 'save-denied', reason: 'Access denied', message: 'Access denied [save-denied]', errorType: 'Meteor.Error' }

const connected = (page) => page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2?.addNode) && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
const call = (page, name, ...args) => page.evaluate(([method, list]) => window.Meteor.callAsync(method, ...list), [name, args])
const words = (nodes) => Object.fromEntries(nodes.map((note) => [note.options.id, note.options.text]))
const stored = async (page, key) => words((await call(page, 'slates.open', { shareId: key }))?.slateBase?.nodes ?? [])
const drawn = async (page) => words(await page.evaluate(() => JSON.parse(window.slate.exportJSON()).nodes))
const waiting = (page) => page.evaluate(() => new Promise((resolve, reject) => {
  const open = indexedDB.open('slatebox-offline')
  open.onerror = () => reject(open.error)
  open.onsuccess = () => {
    const db = open.result
    if (!db.objectStoreNames.contains('pending')) { db.close(); resolve([]); return }
    const all = db.transaction('pending', 'readonly').objectStore('pending').getAll()
    all.onsuccess = () => { db.close(); resolve(all.result.filter((entry) => !entry.sent).map((entry) => ({ userId: entry.userId, refused: Boolean(entry.refused), words: entry.slate.nodes.map((note) => note.options.text) }))) }
    all.onerror = () => { db.close(); reject(all.error) }
  }
}))
const add = (page, id, text, y = 320) => page.evaluate(([name, says, top]) => { window.slate.v2.addNode({ id: name, text: says, x: 160, y: top, width: 220, height: 90 }) }, [id, text, y])
const reword = (page, id, text) => page.evaluate(([name, says]) => { window.slate.v2.getNode(name).setText(says) }, [id, text])
const toast = (page) => page.locator('#sbGlobalMessage')

/**
 * The browser's two live connections, in the test's hands. `server.on(method)` says what becomes of a method: an error to
 * answer in the server's place, 'lost' (the server does it, the answer is a fault), { result } to change its answer, or
 * nothing. `relay.down` cuts the slate's live room.
 */
async function wires(context) {
  const server = { on: () => null, down: false }
  const relay = { down: false }
  await context.routeWebSocket((url) => !DDP.test(url.href), (socket) => {
    if (relay.down) { socket.close(); return }
    const there = socket.connectToServer()
    socket.onMessage((message) => { if (!relay.down) there.send(message) })
    there.onMessage((message) => { if (!relay.down) socket.send(message) })
  })
  await context.routeWebSocket(DDP, (socket) => {
    if (server.down) { socket.close(); return }
    const there = socket.connectToServer()
    const changed = new Map()
    const pack = (one, raw) => (raw ? JSON.stringify(one) : JSON.stringify([JSON.stringify(one)]))
    const each = (message, mark, send, take) => {
      const text = String(message)
      let list = null
      try { list = JSON.parse(mark && text.startsWith(mark) ? text.slice(1) : text) } catch { /* Not a message: an open or a heartbeat. */ }
      if (!list || typeof list !== 'object') { send(message); return }
      const raw = !Array.isArray(list)
      for (const one of raw ? [list] : list.map((part) => JSON.parse(part))) {
        const next = take(one, raw)
        if (next) send(`${raw ? '' : mark}${pack(next, raw)}`)
      }
    }
    socket.onMessage((message) => each(message, '', (out) => there.send(out), (one, raw) => {
      if (one.msg !== 'method') return one
      const then = server.on(one)
      if (!then) return one
      if (then === 'lost' || then.result) { changed.set(one.id, then); return one }
      const back = (answer) => socket.send(`${raw ? '' : 'a'}${pack(answer, raw)}`)
      back({ msg: 'result', id: one.id, error: then })
      back({ msg: 'updated', methods: [one.id] })
      return null
    }))
    there.onMessage((message) => each(message, 'a', (out) => socket.send(out), (one) => {
      const then = one.msg === 'result' && changed.get(one.id)
      if (!then) return one
      changed.delete(one.id)
      return then === 'lost' ? { msg: 'result', id: one.id, error: FAULT } : { ...one, result: then.result(one.result) }
    }))
  })
  return { server, relay }
}
const failing = (error) => (method) => (method.method === 'slates.update' ? error : null)

async function member(page) {
  const email = `offline-edits-${randomUUID()}@qa.slatebox.invalid`
  await page.goto(`${ORIGIN}/login?probe=1`)
  await connected(page)
  await page.evaluate(([address, password]) => new Promise((ok, no) => {
    window.Accounts.createUser({ email: address, password, profile: { firstName: 'Ada', lastName: 'L' } }, (error) => (error ? no(error) : ok()))
  }), [email, PASSWORD])
  return email
}
async function signIn(page, email) {
  const inside = () => page.waitForFunction(() => Boolean(window.Meteor?.userId?.() && window.Meteor.user()), null, { timeout: 10000 }).then(() => true, () => false)
  for (let i = 0; i < 3; i += 1) {
    await connected(page)
    // The sign-in page goes on to the app the moment someone is signed in, and a page still on its way to it takes the
    // script with it (Firefox and WebKit): asked again only when nobody is signed in afterwards.
    await page.evaluate(([address, password]) => new Promise((ok, no) => {
      window.Meteor.loginWithPassword(address, password, (error) => (error ? no(error) : ok()))
    }), [email, PASSWORD]).catch((error) => { if (!/context|navigat/i.test(error.message)) throw error; console.log('sign-in: the page moved on', i) })
    if (await inside()) return
  }
  throw new Error('nobody is signed in')
}

const joined = (page) => page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 30000 })
async function open(page, key) {
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await ready(page)
}
/** A board with one note, open, joined to its room, and kept on this device. */
async function board(page) {
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await ready(page)
  await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await joined(page)
  await add(page, 'note-1', 'A note', 160)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note' })
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(1500)
  return key
}
// A page that closes also sends what waits by a keepalive request (leave-save.mjs), which outlives the page and, with it,
// the test's network settings: it fails here as it does with no network.
const cutOff = (page) => page.evaluate(() => {
  window.fetch = () => Promise.reject(new TypeError('Failed to fetch'))
  Object.defineProperty(navigator, 'sendBeacon', { value: () => false })
  window.Meteor.disconnect()
})
/** The network goes, `edit` is made, and the page is closed once it waits on the device. */
async function offline(page, { server, relay }, edit, says) {
  relay.down = true
  server.down = true
  await page.context().setOffline(true)
  await cutOff(page)
  await edit()
  await expect.poll(() => waiting(page).then((all) => all.some((entry) => entry.words.includes(says))), { timeout: 20000 }).toBe(true)
  await page.goto('about:blank')
  await page.context().setOffline(false)
  server.down = false
  relay.down = false
}
async function start(browser, options = { serviceWorkers: 'block' }) {
  const context = await browser.newContext(options)
  const live = await wires(context)
  const page = await context.newPage()
  const email = await member(page)
  const key = await board(page)
  return { context, page, email, key, ...live }
}
const WRITTEN = { 'note-1': 'A note', 'note-off': 'Written offline' }

for (const [name, error] of [['a server fault', FAULT], ['a rate limit', LIMIT]]) {
  test(`${name} while saving: the change is drawn, waits, and is saved by itself`, async ({ browser }) => {
    const { context, page, key, server, relay } = await start(browser)
    await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
    server.on = failing(error)
    await open(page, key)
    expect(await drawn(page)).toEqual(WRITTEN)
    await expect(toast(page)).toContainText('Slatebox keeps trying', { timeout: 40000 })
    expect(await stored(page, key)).toEqual({ 'note-1': 'A note' })
    expect((await waiting(page)).length).toBeGreaterThan(0)
    server.on = () => null
    await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual(WRITTEN)
    await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
    await context.close()
  })
}

test('an answer that was lost: the change is in once, and a later change by someone else stays', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => reword(page, 'note-1', 'Offline words'), 'Offline words')
  server.on = (method) => (method.method === 'slates.update' && method.params[0].saveId ? 'lost' : null)
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Offline words' })
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  server.on = () => null
  await page.waitForTimeout(4000)
  await reword(page, 'note-1', 'Newer words')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Newer words' })
  await open(page, key)
  await page.waitForTimeout(6000)
  expect(await stored(page, key)).toEqual({ 'note-1': 'Newer words' })
  expect(await drawn(page)).toEqual({ 'note-1': 'Newer words' })
  await context.close()
})

test('a save that fails while the page is open is kept on the device, and tried again', async ({ browser }) => {
  const { context, page, key, server } = await start(browser)
  server.on = failing(FAULT)
  await add(page, 'note-off', 'Written offline')
  await expect.poll(() => waiting(page).then((all) => all.flatMap((entry) => entry.words)), { timeout: 30000 }).toContain('Written offline')
  server.on = () => null
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await context.close()
})

test('no right to edit any more: the person is told, can download what they wrote, and it is saved if the right comes back', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  server.on = (method) => {
    if (method.method === 'slates.update') return DENIED
    return method.method === 'slates.open' ? { result: (answer) => ({ ...answer, accessLevel: 'READ' }) } : null
  }
  await open(page, key)
  await expect(toast(page)).toContainText('can no longer edit it', { timeout: 30000 })
  expect(await drawn(page)).toEqual({ 'note-1': 'A note' })
  expect((await waiting(page)).map((entry) => [entry.refused, entry.words])).toEqual([[true, ['A note', 'Written offline']]])
  const [file] = await Promise.all([page.waitForEvent('download'), toast(page).getByRole('button', { name: 'Download' }).click()])
  expect(await readFile(await file.path(), 'utf8')).toContain('Notes you added\n- Written offline')
  server.on = () => null
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await context.close()
})

test('the server ends the session: the change stays, only its own person opens it, and it is saved when they are back', async ({ browser }) => {
  const { context, page, email, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  await page.goto(`${ORIGIN}/`)
  await connected(page)
  await page.waitForFunction(() => window.Meteor.user())
  const other = await browser.newContext({ serviceWorkers: 'block' })
  const elsewhere = await other.newPage()
  await elsewhere.goto(`${ORIGIN}/login?probe=1`)
  await connected(elsewhere)
  await signIn(elsewhere, email)
  await elsewhere.evaluate(() => new Promise((ok, no) => { window.Meteor.logoutOtherClients((error) => (error ? no(error) : ok())) }))
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 60000 }).toBe('/login')
  await page.waitForTimeout(2000)
  expect((await waiting(page)).map((entry) => entry.words)).toEqual([['A note', 'Written offline']])
  // someone else on this browser is not given it
  await page.goto(`${ORIGIN}/login?probe=1`)
  await member(page)
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await page.waitForTimeout(6000)
  expect(await page.locator('body').innerText()).not.toContain('Written offline')
  const kept = await waiting(page)
  expect(kept.map((entry) => entry.words)).toEqual([['A note', 'Written offline']])
  await page.goto(`${ORIGIN}/`)
  await connected(page)
  await page.waitForFunction(() => window.Meteor.user())
  await call(page, 'users.delete').catch(() => {})
  await page.waitForTimeout(3000)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await connected(page)
  await signIn(page, email)
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await elsewhere.goto('about:blank')
  await other.close()
  await context.close()
})

test('two tabs offline keep both changes, and both are saved', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  const second = await context.newPage()
  await open(second, key)
  await joined(second)
  await second.waitForTimeout(1500)
  relay.down = true
  server.down = true
  await context.setOffline(true)
  for (const tab of [page, second]) await cutOff(tab)
  await add(page, 'tab-a', 'From tab one', 320)
  await add(second, 'tab-b', 'From tab two', 480)
  await expect.poll(() => waiting(page).then((all) => all.flatMap((entry) => entry.words).filter((text) => text.startsWith('From'))).then((all) => [...new Set(all)].sort()), { timeout: 20000 }).toEqual(['From tab one', 'From tab two'])
  await page.goto('about:blank')
  await second.goto('about:blank')
  await context.setOffline(false)
  server.down = false
  relay.down = false
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note', 'tab-a': 'From tab one', 'tab-b': 'From tab two' })
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await second.close()
  await context.close()
})

test('the live room replays what it held before: reworded and deleted notes stay as they were left offline', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await add(page, 'note-2', 'To delete', 320)
  await reword(page, 'note-1', 'Online words')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Online words', 'note-2': 'To delete' })
  await page.waitForTimeout(1500)
  await offline(page, { server, relay }, async () => {
    await reword(page, 'note-1', 'Offline words')
    await page.evaluate(() => { window.slate.v2.selectNodes([window.slate.v2.getNode('note-2')]) })
    await page.keyboard.press('Delete')
  }, 'Offline words')
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(6000)
  expect(await drawn(page)).toEqual({ 'note-1': 'Offline words' })
  // the next change saves the whole page as it is
  await add(page, 'note-3', 'Next', 480)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Offline words', 'note-3': 'Next' })
  // and another opening of it, replayed again, agrees
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(5000)
  expect(await drawn(page)).toEqual({ 'note-1': 'Offline words', 'note-3': 'Next' })
  expect(await stored(page, key)).toEqual({ 'note-1': 'Offline words', 'note-3': 'Next' })
  await context.close()
})

test('opened and changed with no connection at all: saved by itself once there is one, with nothing more to do', async ({ browser, browserName }) => {
  test.skip(browserName !== 'chromium', 'Playwright cuts the network under a service worker in Chromium only.')
  const { context, page, key, server, relay } = await start(browser, {})
  await page.reload()
  await ready(page)
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker?.controller)), { timeout: 60000 }).toBe(true)
  await joined(page)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  server.down = true
  relay.down = true
  await context.setOffline(true)
  await open(page, key)
  expect(await drawn(page)).toEqual(WRITTEN)
  await add(page, 'note-more', 'And more', 480)
  await page.waitForTimeout(5000)
  server.down = false
  relay.down = false
  await context.setOffline(false)
  const all = { ...WRITTEN, 'note-more': 'And more' }
  await expect.poll(() => waiting(page), { timeout: 90000 }).toEqual([])
  expect(await stored(page, key)).toEqual(all)
  expect(await drawn(page)).toEqual(all)
  await context.close()
})

test('a slate moved to the trash meanwhile: the page says the changes wait, and they are saved once it is restored', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  await page.goto(`${ORIGIN}/`)
  await connected(page)
  await page.waitForFunction(() => window.Meteor.user())
  const { slateBase } = await call(page, 'slates.open', { shareId: key })
  await call(page, 'slates.remove', { slateIds: [slateBase.options.id] })
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await expect(page.getByText('Changes you made to it offline are kept in this browser')).toBeVisible({ timeout: 60000 })
  expect((await waiting(page)).map((entry) => entry.words)).toEqual([['A note', 'Written offline']])
  await call(page, 'trash.restore', { shareId: key })
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await context.close()
})

test('a slate deleted for good, its address now a new one: the person is told, can download their changes, and the new slate does not get them', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  await page.goto(`${ORIGIN}/`)
  await connected(page)
  await page.waitForFunction(() => window.Meteor.user())
  const { slateBase } = await call(page, 'slates.open', { shareId: key })
  await call(page, 'slates.remove', { slateIds: [slateBase.options.id] })
  await call(page, 'trash.purge', { shareId: key })
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await expect(toast(page)).toContainText('it was deleted, or is no longer shared with you', { timeout: 60000 })
  const [file] = await Promise.all([page.waitForEvent('download'), toast(page).getByRole('button', { name: 'Download' }).click()])
  expect(await readFile(await file.path(), 'utf8')).toContain('- Written offline')
  await ready(page)
  await add(page, 'note-new', 'Another slate')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-new': 'Another slate' })
  await open(page, key)
  await page.waitForTimeout(4000)
  expect(await stored(page, key)).toEqual({ 'note-new': 'Another slate' })
  await context.close()
})

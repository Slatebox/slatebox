// Changes made offline are never lost without a word (docs/offline.md "When a change cannot be saved yet"), with the app,
// its relay and a real browser. The app's connection passes through the test, which answers a save as a server in trouble would:
//   - a fault, a limit or a lost answer while saving: the change is drawn and waits here, and is saved by itself, once;
//   - a save that fails while the page is open is kept too, and tried again;
//   - a right to edit that is gone: the person is told, and can download what they wrote; with the page open and connected,
//     it also stops editing there and then; a new slate its project does not take is made in My slates, and they are told;
//   - a session the server ended: the change stays for its own person, opens for nobody else, and is saved when they are back;
//   - two tabs offline keep both changes; what the live room puts back over a saved change is put right, beside a teammate
//     who is editing, and never over what they did since;
//   - a save sent twice (as the page closes, over a dropped connection) is taken once;
//   - a browser with no room asks before the page closes; a guest's changes go along into their account; Sign out asks first.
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
const HELD = { held: true }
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
 * nothing. `relay.down` cuts the slate's live room; while `relay.held` is a list, what the room says waits in it.
 */
async function wires(context, worker = false) {
  const server = { on: () => null, down: false }
  const relay = { down: false }
  await context.routeWebSocket((url) => !DDP.test(url.href), (socket) => {
    if (relay.down) { socket.close(); return }
    const there = socket.connectToServer()
    socket.onMessage((message) => { if (!relay.down) there.send(message) })
    there.onMessage((message) => {
      if (relay.held) relay.held.push(() => socket.send(message))
      else if (!relay.down) socket.send(message)
    })
  })
  // (DDP goes on over plain requests when its socket does not open: those would go past `server`. Not under a service
  // worker: a route there keeps the worker from answering with no network.)
  if (!worker) await context.route(/\/sockjs\/(?!info)/, (route) => route.abort())
  await context.routeWebSocket(DDP, (socket) => {
    if (server.down) { socket.close(); return }
    const there = socket.connectToServer()
    const changed = new Map()
    const dropped = new Set()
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
      // no answer at all, and the server never hears of it
      if (then === HELD) return null
      // the server does it, and the connection drops before its answer
      if (then === 'dropped') { dropped.add(one.id); return one }
      if (then === 'lost' || then.result) { changed.set(one.id, then); return one }
      const back = (answer) => socket.send(`${raw ? '' : 'a'}${pack(answer, raw)}`)
      back({ msg: 'result', id: one.id, error: then })
      back({ msg: 'updated', methods: [one.id] })
      return null
    }))
    there.onMessage((message) => each(message, 'a', (out) => socket.send(out), (one) => {
      if (one.msg === 'result' && dropped.has(one.id)) { socket.close(); there.close(); return null }
      const then = one.msg === 'result' && changed.get(one.id)
      if (!then) return one
      changed.delete(one.id)
      return then === 'lost' ? { msg: 'result', id: one.id, error: FAULT } : { ...one, result: then.result(one.result) }
    }))
  })
  return { server, relay }
}
/** Someone else with the slate's edit link, in a browser of their own. */
const editLink = (page) => page.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'unlisted', permission: 'EDIT' })).then(({ accessKey }) => accessKey)
async function teammate(browser, page, accessKey = null) {
  accessKey ??= await editLink(page) // eslint-disable-line no-param-reassign
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const live = await wires(context)
  const other = await context.newPage()
  await open(other, accessKey)
  await joined(other)
  await other.waitForTimeout(1000)
  return { context, page: other, key: accessKey, ...live }
}
const remove = async (page, id) => {
  await page.evaluate((name) => { window.slate.v2.selectNodes([window.slate.v2.getNode(name)]) }, id)
  await page.keyboard.press('Delete')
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
  const live = await wires(context, !options.serviceWorkers)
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

test('no right to edit any more, with the slate open and connected: the person is told at once, the notice stays, and the page is view only', async ({ browser }) => {
  const { context, page, key, server } = await start(browser)
  server.on = (method) => {
    if (method.method === 'slates.update') return DENIED
    return method.method === 'slates.open' ? { result: (answer) => ({ ...answer, accessLevel: 'READ' }) } : null
  }
  await add(page, 'note-off', 'Written online')
  await expect(toast(page)).toContainText('You can now only view this slate.', { timeout: 30000 })
  expect(await page.evaluate(() => window.slate.v2.isReadOnly())).toBe(true)
  // a click on the canvas leaves it there: it holds the words
  await page.mouse.click(600, 700)
  await page.waitForTimeout(500)
  const [file] = await Promise.all([page.waitForEvent('download'), toast(page).getByRole('button', { name: 'Download' }).click()])
  expect(await readFile(await file.path(), 'utf8')).toContain('Written online')
  server.on = () => null
  expect(await stored(page, key)).toEqual({ 'note-1': 'A note' })
  await context.close()
})

test('a save refused because the drawing moved on, by someone who may still edit, is not called a lost right', async ({ browser }) => {
  const { context, page, server } = await start(browser)
  let refused = 0
  server.on = (method) => (method.method === 'slates.update' ? (refused += 1, DENIED) : null)
  await add(page, 'note-off', 'Written online')
  await expect.poll(() => refused, { timeout: 30000 }).toBeGreaterThan(0)
  await page.waitForTimeout(3000)
  await expect(toast(page).getByText('can no longer edit it')).toHaveCount(0)
  await context.close()
})

test('a new slate its project does not take is made in My slates, and the person is told', async ({ browser }) => {
  const { context, page } = await start(browser)
  await page.goto(`${ORIGIN}/new?empty=1&projectId=not-a-project-of-theirs`)
  await page.waitForURL(/\/canvas\/[a-z0-9]{6,}/, { timeout: 60000 })
  await expect(toast(page)).toContainText('This slate is in My slates', { timeout: 60000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  const made = await call(page, 'slates.open', { shareId: key })
  expect([made?.accessLevel, made?.slateBase?.projectId ?? null]).toEqual(['EDIT', null])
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

// The server has offline work before the room does. Changed once more after the slate is drawn and before the room answers,
// the room's old words are not a teammate's newer ones (the engine asks: onWordsSeen).
for (const again of ['reworded', 'deleted']) test(`a note reworded offline and ${again} again before the room answers: the room's old words are neither drawn nor saved`, async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await add(page, 'note-2', 'Beside it', 320)
  await reword(page, 'note-1', 'Online words')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Online words', 'note-2': 'Beside it' })
  await page.waitForTimeout(1500)
  await offline(page, { server, relay }, () => reword(page, 'note-1', 'Offline words'), 'Offline words')
  relay.held = []
  await open(page, key)
  await page.waitForTimeout(1500)
  expect(await drawn(page)).toEqual({ 'note-1': 'Offline words', 'note-2': 'Beside it' })
  expect(await page.evaluate(() => Boolean(window.slate.v2.collab.synced)), 'changed before the room answers').toBe(false)
  const now = { 'note-2': 'Beside it', ...(again === 'reworded' && { 'note-1': 'The newest words' }) }
  if (again === 'reworded') await reword(page, 'note-1', 'The newest words')
  else await remove(page, 'note-1')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(now)
  // every save from here on, as the server has it
  const seen = new Set()
  const look = setInterval(() => { stored(page, key).then((notes) => seen.add(notes['note-1'] ?? null), () => {}) }, 250)
  const held = relay.held
  relay.held = null
  held.forEach((say) => say())
  await page.waitForFunction(() => window.slate.v2.collab.synced, null, { timeout: 30000 })
  await page.waitForTimeout(6000)
  clearInterval(look)
  expect(await drawn(page)).toEqual(now)
  expect([...seen]).toEqual([now['note-1'] ?? null])
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(5000)
  expect(await drawn(page)).toEqual(now)
  expect(await stored(page, key)).toEqual(now)
  await context.close()
})

test('a note deleted offline, in a page that closed: an undo after the return says in the room that it is gone, and nobody gets it back', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await add(page, 'note-2', 'Deleted offline', 320)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note', 'note-2': 'Deleted offline' })
  await page.waitForTimeout(1500)
  await offline(page, { server, relay }, async () => { await remove(page, 'note-2'); await reword(page, 'note-1', 'Offline words') }, 'Offline words')
  const other = await context.newPage()
  await open(other, key)
  await joined(other)
  await open(page, key)
  await joined(page)
  const now = { 'note-1': 'Offline words' }
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(now)
  await page.waitForTimeout(3000)
  await add(page, 'note-3', 'Taken back', 480)
  await page.waitForTimeout(1500)
  await page.evaluate(async () => { window.slate.v2.undo(); await window.slate.v2.undoRedo?.whenRestored?.() })
  const gone = () => page.evaluate(() => [...window.slate.v2.collab.collabMap.values()].filter((one) => one.type === 'onSlateReplaced').map((one) => one.data.removedInFull ? [...one.data.removed].sort() : ['not in full']))
  await expect.poll(gone, { timeout: 10000 }).toEqual([['note-2', 'note-3']])
  await page.waitForTimeout(3000)
  expect([await drawn(page), await drawn(other), await stored(page, key)]).toEqual([now, now, now])
  await other.reload()
  await ready(other)
  await joined(other)
  await other.waitForTimeout(4000)
  expect([await drawn(other), await stored(other, key)]).toEqual([now, now])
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

// The tab ends with no word to the page, as a crash or a phone ends it (closing one still tells the page).
async function end(page, browserName) {
  if (browserName !== 'chromium') { await page.close(); return }
  const devtools = await page.context().newCDPSession(page)
  await Promise.race([devtools.send('Page.crash').catch(() => {}), page.waitForEvent('crash')])
  await page.close().catch(() => {})
}
for (const [name, edit, enough] of [
  ['written once', async (page) => { await add(page, 'note-off', 'Written offline'); await page.waitForTimeout(3500) }, (text) => text === 'Written offline'],
  // 3.5 s of words, one every 100 ms: at most the last couple of seconds may be missing
  ['written without a pause', (page) => page.evaluate(() => new Promise((done) => {
    window.slate.v2.addNode({ id: 'note-off', text: '0', x: 160, y: 320, width: 220, height: 90 })
    let n = 0
    const typing = setInterval(() => { n += 1; window.slate.v2.getNode('note-off').setText(String(n)); if (n === 35) { clearInterval(typing); done() } }, 100)
  })), (text) => Number(text) >= 8],
]) {
  test(`the network goes, the page keeps trying and the tab ends at once: what was ${name} is on the device`, async ({ browser, browserName }) => {
    // (the network itself, not Meteor.disconnect(), which stops the tries: those once kept the page from keeping anything)
    const context = await browser.newContext({ serviceWorkers: 'block' })
    const page = await context.newPage()
    await member(page)
    await page.goto(`${ORIGIN}/new?empty=1`)
    await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
    const key = new URL(page.url()).pathname.split('/')[2]
    await ready(page)
    await add(page, 'note-1', 'A note', 160)
    await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note' })
    await context.setOffline(true)
    await edit(page)
    await end(page, browserName)
    await context.setOffline(false)
    const again = await context.newPage()
    await open(again, key)
    const text = (await drawn(again))['note-off']
    expect(enough(text), `on the page: ${text}`).toBe(true)
    await expect.poll(async () => (await stored(again, key))['note-off'], { timeout: 60000 }).toBe(text)
    await context.close()
  })
}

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

// Restated (2026-12-20, deleted slates stay deleted): the address of a slate deleted for good no longer becomes a new
// slate. The person is still told and can still download their changes; nothing is made or saved there.
test('a slate deleted for good: the person is told, can download their changes, and its address stays deleted', async ({ browser }) => {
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
  // the page left the address, and no dialog covered the notice
  expect(new URL(page.url()).pathname.startsWith('/canvas/')).toBe(false)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  // nothing is there, and a save there makes nothing: under the deleted slate's id, or under a new one
  expect(await call(page, 'slates.open', { shareId: key })).toBeNull()
  const note = { options: { id: 'note-new', text: 'Another slate' } }
  for (const id of [slateBase.options.id, `fresh${Date.now()}`]) {
    // (a Meteor.Error crosses page.evaluate without its code: the page reads it)
    const refused = await page.evaluate((slate) => window.Meteor.callAsync('slates.update', { slate }).then(() => 'saved', (error) => error?.error ?? String(error)), { shareId: key, options: { id }, nodes: [note] })
    expect(refused).toBe('save-denied')
  }
  expect(await call(page, 'slates.open', { shareId: key })).toBeNull()
  // opened again (its changes downloaded, nothing waits): the ordinary state of a slate that is not there
  await page.goto(`${ORIGIN}/canvas/${key}`)
  await expect(page.getByRole('dialog', { name: 'This slate is private' })).toBeVisible({ timeout: 60000 })
  // (the dialog opens once the page found nothing kept to tell; with no notice the toast is not in the page at all, which
  // not.toContainText counts as a failure: the notice's words are counted instead)
  await expect(toast(page).getByText('it was deleted, or is no longer shared with you')).toHaveCount(0)
  expect(await call(page, 'slates.open', { shareId: key })).toBeNull()
  await context.close()
})

test('a teammate edits while the slate opens with changes made offline: both keep everything, and the room agrees', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await add(page, 'note-2', 'To delete', 320)
  await add(page, 'note-3', 'For the teammate', 480)
  await expect.poll(() => stored(page, key).then((all) => Object.keys(all).length), { timeout: 30000 }).toBe(3)
  const mate = await teammate(browser, page)
  await offline(page, { server, relay }, async () => {
    await reword(page, 'note-1', 'Offline words')
    await remove(page, 'note-2')
    await add(page, 'note-off', 'Written offline', 640)
  }, 'Written offline')
  await add(mate.page, 'note-b', 'By the teammate', 800)
  // the teammate does not stop while the page opens, saves, joins the room and puts right what it replays
  await mate.page.evaluate(() => { let n = 0; window.typing = setInterval(() => { n += 1; window.slate.v2.getNode('note-3').setText(`Teammate ${n}`); window.said = `Teammate ${n}` }, 120) })
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(7000)
  const said = await mate.page.evaluate(() => { clearInterval(window.typing); return window.said })
  const all = { 'note-1': 'Offline words', 'note-3': said, 'note-b': 'By the teammate', 'note-off': 'Written offline' }
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(all)
  await expect.poll(() => drawn(page), { timeout: 15000 }).toEqual(all)
  await expect.poll(() => drawn(mate.page), { timeout: 15000 }).toEqual(all)
  // what either does next saves the same slate, and nothing goes back and forth
  await add(mate.page, 'note-c', 'After', 960)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ ...all, 'note-c': 'After' })
  await page.waitForTimeout(4000)
  const { revision } = (await call(page, 'slates.open', { shareId: key })).slateBase
  await page.waitForTimeout(6000)
  expect((await call(page, 'slates.open', { shareId: key })).slateBase.revision).toBe(revision)
  await mate.context.close()
  await context.close()
})

test('a teammate undoes a change made offline before its page saw the room: theirs is newer, and stays', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  const link = await editLink(page)
  await offline(page, { server, relay }, async () => {
    await reword(page, 'note-1', 'Offline words')
    await add(page, 'note-off', 'Written offline', 320)
  }, 'Written offline')
  // saved as the slate opens, with no room: the page closes before it could look at what the room holds
  relay.down = true
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'Offline words', 'note-off': 'Written offline' })
  await page.goto('about:blank')
  relay.down = false
  const mate = await teammate(browser, null, link)
  await mate.page.waitForTimeout(1000)
  const mateKey = mate.key
  await reword(mate.page, 'note-1', 'Between')
  await expect.poll(() => stored(mate.page, mateKey).then((all) => all['note-1']), { timeout: 20000 }).toBe('Between')
  await reword(mate.page, 'note-1', 'A note')
  await remove(mate.page, 'note-off')
  await expect.poll(() => stored(mate.page, mateKey), { timeout: 20000 }).toEqual({ 'note-1': 'A note' })
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(5000)
  expect(await drawn(page)).toEqual({ 'note-1': 'A note' })
  expect(await stored(page, key)).toEqual({ 'note-1': 'A note' })
  expect(await drawn(mate.page)).toEqual({ 'note-1': 'A note' })
  await mate.context.close()
  await context.close()
})

test('a note added offline stays although the room holds a whole slate from before it (someone pressed Undo)', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await reword(page, 'note-1', 'To undo')
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'To undo' })
  await page.waitForTimeout(1500)
  await page.evaluate(() => window.slate.v2.undo())
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note' })
  await page.waitForTimeout(1500)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(5000)
  expect(await drawn(page)).toEqual(WRITTEN)
  await add(page, 'note-2', 'Next', 480)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ ...WRITTEN, 'note-2': 'Next' })
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(4000)
  expect(await drawn(page)).toEqual({ ...WRITTEN, 'note-2': 'Next' })
  await context.close()
})

test('a slate made in this same page: changes are kept from its first save on; left and opened again while the server cannot save: its changes are drawn and saved', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const { server } = await wires(context)
  const page = await context.newPage()
  await member(page)
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]+/, { timeout: 120000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await ready(page)
  await joined(page)
  await add(page, 'note-1', 'A note', 160)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-1': 'A note' })
  // kept from its first save on, before it was ever opened again
  server.on = failing(FAULT)
  await reword(page, 'note-1', 'Reworded')
  await expect.poll(() => waiting(page).then((all) => all.length), { timeout: 20000 }).toBe(1)
  server.on = () => null
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual({ 'note-1': 'Reworded' })
  await expect.poll(() => waiting(page), { timeout: 60000 }).toEqual([])
  const all = { 'note-1': 'Reworded', 'note-off': 'Written offline' }
  const leaveAndBack = async () => {
    await page.getByRole('link', { name: 'My slates' }).first().click()
    await page.getByRole('heading', { name: 'My slates' }).first().waitFor({ timeout: 30000 })
    await page.evaluate(() => { window.slate = null })
    await page.goBack()
    await page.waitForFunction(() => Boolean(window.slate?.v2?.getNode?.('note-1')), null, { timeout: 60000 })
    await page.waitForTimeout(1500)
  }
  await leaveAndBack()
  server.on = failing(FAULT)
  await page.evaluate(() => { const { fetch } = window; window.fetch = (url, ...rest) => (String(url).includes('leave-save') ? Promise.reject(new TypeError('Failed to fetch')) : fetch(url, ...rest)) })
  await add(page, 'note-off', 'Written offline')
  await expect.poll(() => waiting(page).then((all) => all.length), { timeout: 20000 }).toBe(1)
  await leaveAndBack()
  expect(await drawn(page)).toEqual(all)
  expect((await waiting(page)).length).toBe(1)
  server.on = () => null
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual(all)
  await expect.poll(() => waiting(page), { timeout: 60000 }).toEqual([])
  await context.close()
})

test('the save a page sends as it closes got through, and the same change was kept: a teammate\'s later change stays', async ({ browser }) => {
  const { context, page, key, relay } = await start(browser)
  const mate = await teammate(browser, page)
  // what the teammate writes is saved, and the live room does not hear of it (as with an agent's edit): nothing else
  // would put it back
  mate.relay.down = true
  relay.down = true
  // the app's connection is down, the network is not
  await page.evaluate(() => window.Meteor.disconnect())
  await reword(page, 'note-1', 'Offline words')
  await expect.poll(() => waiting(page).then((all) => all.length), { timeout: 20000 }).toBe(1)
  await page.goto('about:blank')
  await expect.poll(() => stored(mate.page, mate.key), { timeout: 20000 }).toEqual({ 'note-1': 'Offline words' })
  await mate.page.waitForTimeout(1500)
  await reword(mate.page, 'note-1', 'Teammate, later')
  await expect.poll(() => stored(mate.page, mate.key), { timeout: 20000 }).toEqual({ 'note-1': 'Teammate, later' })
  relay.down = false
  await open(page, key)
  await joined(page)
  await page.waitForTimeout(5000)
  expect(await stored(page, key)).toEqual({ 'note-1': 'Teammate, later' })
  expect(await drawn(page)).toEqual({ 'note-1': 'Teammate, later' })
  expect(await waiting(page)).toEqual([])
  await mate.context.close()
  await context.close()
})

test('the connection drops before a save is answered: sent again, it is not put over a teammate\'s later change', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  const mate = await teammate(browser, page)
  const mateKey = mate.key
  let sends = 0
  server.on = (method) => { if (method.method !== 'slates.update') return null; sends += 1; server.down = true; relay.down = true; return 'dropped' }
  await reword(page, 'note-1', 'Sent once')
  await expect.poll(() => stored(mate.page, mateKey), { timeout: 20000 }).toEqual({ 'note-1': 'Sent once' })
  await mate.page.waitForTimeout(1500)
  await reword(mate.page, 'note-1', 'Teammate, later')
  await expect.poll(() => stored(mate.page, mateKey), { timeout: 20000 }).toEqual({ 'note-1': 'Teammate, later' })
  server.on = (method) => { if (method.method === 'slates.update') sends += 1; return null }
  server.down = false
  relay.down = false
  await expect.poll(() => page.evaluate(() => window.Meteor.status().connected), { timeout: 60000 }).toBe(true)
  await page.waitForTimeout(8000)
  expect(sends).toBeGreaterThan(1)
  expect(await stored(mate.page, mateKey)).toEqual({ 'note-1': 'Teammate, later' })
  await mate.context.close()
  await context.close()
})

test('no answer in time: the slate opens with the change on it, and it is saved once the server answers again', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  server.on = (method) => (method.method === 'slates.update' ? HELD : null)
  await open(page, key)
  expect(await drawn(page)).toEqual(WRITTEN)
  expect((await waiting(page)).length).toBeGreaterThan(0)
  server.on = () => null
  // a held call is sent again on the next connection, as any is
  await page.evaluate(() => window.Meteor.disconnect())
  await page.evaluate(() => window.Meteor.reconnect())
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 60000 }).toEqual([])
  await context.close()
})

test('a browser with no room left: the page says so, the browser asks before it closes, and nothing is asked once it is saved', async ({ browser }) => {
  const { context, page, key, server, relay } = await start(browser)
  // what a browser does when its disk is full: nothing more is written
  await page.evaluate(() => {
    const { put } = IDBObjectStore.prototype
    window.full = true
    IDBObjectStore.prototype.put = function full(...args) {
      if (window.full) throw new DOMException('The current transaction exceeded its quota limitations.', 'QuotaExceededError')
      return put.apply(this, args)
    }
  })
  relay.down = true
  server.down = true
  await page.evaluate(() => window.Meteor.disconnect())
  await page.mouse.click(600, 600)
  await add(page, 'note-off', `Written offline ${'x'.repeat(200)}`)
  await expect(toast(page)).toContainText('no room to keep your changes', { timeout: 30000 })
  let asked = 0
  page.on('dialog', (dialog) => { asked += 1; dialog.dismiss().catch(() => {}) })
  await page.goto('about:blank', { timeout: 5000 }).catch(() => {})
  await expect.poll(() => asked, { timeout: 10000 }).toBe(1)
  expect(page.url()).toContain(key)
  server.down = false
  relay.down = false
  await page.evaluate(() => { window.full = false })
  await page.evaluate(() => window.Meteor.reconnect())
  await expect.poll(() => stored(page, key).then((all) => Object.keys(all).sort()), { timeout: 60000 }).toEqual(['note-1', 'note-off'])
  await page.waitForTimeout(6000)
  await page.goto('about:blank')
  expect(asked).toBe(1)
  await context.close()
})

test('a guest who signs in to an account: the change that waited goes along, and is saved there', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'block' })
  const live = await wires(context)
  const maker = await browser.newContext({ serviceWorkers: 'block' })
  const first = await maker.newPage()
  const email = await member(first)
  await first.goto('about:blank')
  await maker.close()
  const page = await context.newPage()
  const key = await board(page)
  expect(await page.evaluate(() => window.Meteor.user()?.isAnonymous)).toBe(true)
  await offline(page, live, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  const [{ userId: guest }] = await waiting(page).catch(() => page.goto(`${ORIGIN}/login`).then(() => waiting(page)))
  await page.goto(`${ORIGIN}/login`)
  await connected(page)
  await page.getByLabel(/email/i).first().fill(email)
  const password = page.locator('input[type=password]').first()
  if (!await password.isVisible().catch(() => false)) await page.keyboard.press('Enter')
  await password.fill(PASSWORD)
  await page.keyboard.press('Enter')
  await page.waitForFunction((was) => window.Meteor?.userId?.() && window.Meteor.userId() !== was && window.Meteor.user()?.isAnonymous === false, guest, { timeout: 60000 })
  const me = await page.evaluate(() => window.Meteor.userId())
  await expect.poll(() => waiting(page).then((all) => all.map((entry) => entry.userId)), { timeout: 20000 }).toEqual([me])
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(WRITTEN)
  await expect.poll(() => waiting(page), { timeout: 30000 }).toEqual([])
  await context.close()
})

// ---- Sign out
const signOut = async (page) => {
  await page.getByRole('button', { name: /^Account, / }).first().click()
  await page.getByRole('menuitem', { name: 'Sign out' }).click()
}
const asks = (page) => page.getByRole('dialog', { name: 'Sign out?' })
const ASK = 'You have changes that are not saved yet. Signing out deletes them from this browser.'

test('Sign out asks first when changes wait that cannot be saved now: stay keeps them, sign out deletes them', async ({ browser }) => {
  const { context, page, server, relay } = await start(browser)
  relay.down = true
  server.down = true
  await page.evaluate(() => window.Meteor.disconnect())
  await add(page, 'note-off', 'Written offline')
  await signOut(page)
  await expect(asks(page)).toBeVisible({ timeout: 15000 })
  await expect(asks(page)).toHaveAccessibleDescription(ASK)
  // by keyboard: Escape stays, and so does the first button
  await page.keyboard.press('Escape')
  await expect(asks(page)).toBeHidden()
  await expect.poll(() => waiting(page).then((all) => all.length), { timeout: 10000 }).toBe(1)
  await signOut(page)
  await expect(asks(page)).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(asks(page).getByRole('button', { name: 'Stay signed in' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(asks(page)).toBeHidden()
  expect((await waiting(page)).length).toBe(1)
  expect(await page.evaluate(() => Boolean(window.Meteor.userId()))).toBe(true)
  await signOut(page)
  await asks(page).getByRole('button', { name: 'Sign out', exact: true }).click()
  await page.waitForURL(/\/login/, { timeout: 30000 })
  await page.waitForTimeout(2500)
  expect(await waiting(page)).toEqual([])
  await context.close()
})

test('Sign out with a connection saves what waits, here and in other slates, and asks nothing', async ({ browser }) => {
  const { context, page, email, key, server, relay } = await start(browser)
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  // another slate is open, with an edit made a moment ago
  const second = await board(page)
  await add(page, 'note-now', 'A moment ago')
  const asked = []
  page.on('dialog', (dialog) => { asked.push(dialog.message()); dialog.accept().catch(() => {}) })
  await signOut(page)
  await Promise.race([page.waitForURL(/\/login/, { timeout: 30000 }), asks(page).waitFor({ timeout: 30000 }).then(() => asked.push('asked'))])
  expect(asked).toEqual([])
  await connected(page)
  await signIn(page, email)
  expect(await stored(page, key)).toEqual(WRITTEN)
  expect(await stored(page, second)).toEqual({ 'note-1': 'A note', 'note-now': 'A moment ago' })
  await context.close()
})

test('Sign out asks when the server cannot save what waits, and never when nothing does', async ({ browser }) => {
  const { context, page, server } = await start(browser)
  server.on = failing(FAULT)
  await add(page, 'note-off', 'Written offline')
  await expect.poll(() => waiting(page).then((all) => all.length), { timeout: 20000 }).toBe(1)
  await signOut(page)
  await expect(asks(page)).toBeVisible({ timeout: 15000 })
  await asks(page).getByRole('button', { name: 'Stay signed in' }).click()
  server.on = () => null
  await expect.poll(() => waiting(page), { timeout: 60000 }).toEqual([])
  let asked = false
  asks(page).waitFor({ timeout: 20000 }).then(() => { asked = true }, () => {})
  await signOut(page)
  await page.waitForURL(/\/login/, { timeout: 30000 })
  expect(asked).toBe(false)
  await context.close()
})

test('Sign out in one tab ends saving in the others: nothing of a note open for writing there stays; signed in again, changes wait here as before', async ({ browser }) => {
  const { context, page, email, key, server, relay } = await start(browser)
  for (const time of ['first', 'second', 'third']) {
    const other = await context.newPage()
    await other.goto(`${ORIGIN}/slates`)
    await other.waitForFunction(() => window.Meteor?.user?.()?.isAnonymous === false && window.Meteor.status().connected, null, { timeout: 60000 })
    await page.evaluate(() => { window.slate.v2.getNode('note-1').editor.startInline() })
    await page.keyboard.press('End')
    await page.keyboard.type(` ${time} words`)
    await signOut(other)
    await other.waitForURL(/\/login/, { timeout: 60000 })
    // (it may load once more on its way there, which ends a waitForURL: the address it settles on counts)
    await expect.poll(() => new URL(page.url()).pathname, { timeout: 90000 }).toBe('/login')
    // (once the page has had time for what it clears as it opens)
    await page.waitForTimeout(8000)
    expect(new URL(page.url()).pathname, time).toBe('/login')
    expect(await waiting(page), time).toEqual([])
    await other.close()
    await connected(page)
    await signIn(page, email)
    await open(page, key)
  }
  await offline(page, { server, relay }, () => add(page, 'note-off', 'Written offline'), 'Written offline')
  await open(page, key)
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual(WRITTEN)
  await context.close()
})

test('Sign out in one tab while another has not noticed yet (it slept, with no connection): what it still holds is not kept, nor as it closes', async ({ browser }) => {
  const { context, page } = await start(browser)
  const other = await context.newPage()
  await other.goto(`${ORIGIN}/slates`)
  await other.waitForFunction(() => window.Meteor?.user?.()?.isAnonymous === false && window.Meteor.status().connected, null, { timeout: 60000 })
  // (a tab that is awake looks every three seconds who is signed in, and leaves; one that slept keeps first what it holds)
  await page.evaluate(() => { window.Accounts._autoLoginEnabled = false; window.Meteor.disconnect() })
  await add(page, 'note-off', 'Written offline')
  await expect.poll(() => waiting(other).then((all) => all.length), { timeout: 20000 }).toBe(1)
  // (with a connection it saves what waits, and asks nothing)
  await signOut(other)
  await other.waitForURL(/\/login/, { timeout: 60000 })
  await expect.poll(() => waiting(other), { timeout: 20000 }).toEqual([])
  await add(page, 'note-late', 'Written later', 440)
  // (that tab keeps what is not saved every few seconds)
  await page.waitForTimeout(15000)
  expect(new URL(page.url()).pathname).toMatch(/^\/canvas\//)
  expect(await waiting(other)).toEqual([])
  await page.goto('about:blank')
  await other.waitForTimeout(2000)
  expect(await waiting(other)).toEqual([])
  await context.close()
})

test('a new slate the server is in trouble making: the canvas is there to work on, the person is told, and it is made by itself', async ({ browser }) => {
  const { context, page, server } = await start(browser)
  server.on = failing(FAULT)
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[a-z0-9]{6,}/, { timeout: 60000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await ready(page)
  await add(page, 'note-new', 'On a new slate')
  await expect(toast(page)).toContainText('not saved yet', { timeout: 40000 })
  server.on = () => null
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual({ 'note-new': 'On a new slate' })
  await expect(toast(page)).toContainText('All changes saved', { timeout: 20000 })
  await context.close()
})

test('a new slate the server refuses to make: the person is told why, and can download it or try again', async ({ browser }) => {
  const { context, page, server } = await start(browser)
  server.on = failing({ ...DENIED, reason: 'No more slates today' })
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[a-z0-9]{6,}/, { timeout: 60000 })
  const key = new URL(page.url()).pathname.split('/')[2]
  await ready(page)
  await expect(toast(page)).toContainText('This slate is not saved.', { timeout: 30000 })
  await expect(toast(page)).toContainText('No more slates today.')
  await add(page, 'note-new', 'On a new slate')
  await page.waitForTimeout(2000)
  const [file] = await Promise.all([page.waitForEvent('download'), toast(page).getByRole('button', { name: 'Download' }).click()])
  expect(await readFile(await file.path(), 'utf8')).toContain('On a new slate')
  await add(page, 'note-2', 'One more', 460)
  await expect(toast(page)).toContainText('This slate is not saved.', { timeout: 15000 })
  server.on = () => null
  await toast(page).getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => stored(page, key), { timeout: 30000 }).toEqual({ 'note-new': 'On a new slate', 'note-2': 'One more' })
  await context.close()
})

test('a refused save, and no answer to whether the person may still edit: it is tried again, not dropped', async ({ browser }) => {
  const { context, page, key, server } = await start(browser)
  server.on = (method) => (method.method === 'slates.update' ? DENIED : method.method === 'slates.open' ? FAULT : null)
  await add(page, 'note-off', 'Written online')
  await expect(toast(page)).toContainText('not saved yet', { timeout: 40000 })
  server.on = () => null
  await expect.poll(() => stored(page, key), { timeout: 60000 }).toEqual({ 'note-1': 'A note', 'note-off': 'Written online' })
  await context.close()
})

// What two people on one slate see when one's access changes (docs/offline.md "When your access changes"), with the app, its
// relay and a real browser: the page of the person whose access changed stops editing within seconds and says so, with their
// own unsaved words to keep; nothing they do after it reaches the others, live or by the others' next save; the others notice
// nothing; access given back brings editing back with no reload.
// Disposable accounts on .invalid addresses, removed at the end; a local app or TEST only.
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3796 npx playwright test access-change.spec.mjs
// The team tests need SLATEBOX_MULTI_TEAM=1 (or settings.teams.multi) on the app: they stop at once when it is off.
// The tests that lose a message or restart the relay need scripts/relay-test-control.mjs: RELAY_CONTROL=http://127.0.0.1:3799
// Heavy (browsers): through scripts/heavy-lock.sh where agents share.
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { expect, test } from '@playwright/test'
import { deleteAccountOn, deleteDisposableAccounts } from './spec-cleanup.mjs'
import { confirmAddress } from './spec-confirm.mjs'
import CONSTANTS from '../web/app/imports/api/common/constants.js'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
const CONTROL = process.env.RELAY_CONTROL
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.setTimeout(240000)
deleteDisposableAccounts(test)

const PASSWORD = randomBytes(12).toString('hex')
// from the change to the page saying so (a look every 1.5 s, the message, and the page's own question)
const SOON = 8000
const plain = (text) => String(text ?? '').replace(/<[^>]+>/g, '')
const call = (page, name, ...args) => page.evaluate(([method, given]) => window.Meteor.callAsync(method, ...given), [name, args])
const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2?.addNode) && document.documentElement.classList.contains('sb-drawn'), null, { timeout: 90000 })
const joined = (page) => page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 40000 })
const words = (nodes) => Object.fromEntries((nodes ?? []).map((note) => [note.options.id, plain(note.options.text)]))
const drawn = async (page) => words(await page.evaluate(() => JSON.parse(window.slate.exportJSON()).nodes))
const stored = async (page, key) => words((await call(page, 'slates.open', { shareId: key }))?.slateBase?.nodes)
const add = (page, id, text, y) => page.evaluate(([name, says, top]) => { window.slate.v2.addNode({ id: name, text: says, x: 160, y: top, width: 260, height: 90 }) }, [id, text, y])
const reword = (page, id, text) => page.evaluate(([name, says]) => { window.slate.v2.getNode(name).setText(says) }, [id, text])
/** How far the page is with its live room: told when a test fails, so a lost note can be explained. */
const room = (page) => page.evaluate(() => {
  const slate = window.slate?.v2
  const collab = slate?.collab
  return { room: Boolean(collab?.collabMap), synced: Boolean(collab?.synced), loading: Boolean(slate?.isLoading?.()), opening: Boolean(slate?.opening), role: collab?.getRole?.(), readOnly: slate?.isReadOnly?.() }
})
const toast = (page) => page.locator('#sbGlobalMessage')
const mayEdit = (page) => page.evaluate(() => !window.slate.v2.isReadOnly())
const editor = (page) => page.locator('.sb-inline-editor')

/** A new browser with nobody signed in. rooms: the slates' live rooms its page opened, { url, open }. */
async function visitor(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...options })
  const page = await context.newPage()
  const rooms = []
  page.on('websocket', (socket) => {
    if (/sockjs|\/websocket/.test(socket.url())) return
    const room = { url: socket.url(), open: true }
    rooms.push(room)
    socket.on('close', () => { room.open = false })
  })
  return { context, page, rooms }
}

async function person(browser, first, options = {}) {
  const { context, page, rooms } = await visitor(browser, options)
  await page.goto(`${ORIGIN}/login?probe=1`)
  await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  const email = `access-change-${randomUUID()}@qa.slatebox.invalid`
  await page.evaluate(([address, password, firstName]) => new Promise((ok, no) => {
    window.Accounts.createUser({ email: address, password, profile: { firstName, lastName: 'L' } }, (error) => (error ? no(error) : ok()))
  }), [email, PASSWORD, first])
  await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
  return { context, page, rooms, email, id: await page.evaluate(() => window.Meteor.userId()) }
}

const confirmed = (page, name, args) => call(page, name, args).catch((error) => {
  if (!/confirm/i.test(error.message)) throw error
  return call(page, name, { ...args, confirm: true })
})

/** Ana's slate in a project (or opened by its link, or shared by link, or in a class), Ben on it as an editor, both in its live room. `set(role)` changes what Ben may do. */
async function pair(browser, kind = 'project', benOptions = {}) {
  const [ana, ben] = await Promise.all([person(browser, 'Ana'), person(browser, 'Ben', benOptions)])
  let projectId = null
  let address = null
  if (kind === 'project' || kind === 'project link') ({ projectId } = await call(ana.page, 'projects.create', { name: 'Access change' }))
  if (kind === 'class') {
    const made = await call(ana.page, 'classes.create', { name: 'Access change class', ages: '13+', attest: true })
    projectId = made.projectId ?? made.class.projectId
  }
  // by the project's own link (/canvas/<slate>?p=<key>) Ben is nobody's guest: the link's role is all they have
  const linked = (role) => confirmed(ana.page, 'projects.share', { projectId, link: role })
  const byKey = kind === 'project link' ? `?p=${(await linked('editor')).link.url.split('/p/')[1]}` : ''
  if (projectId && !byKey) await call(ana.page, 'projects.share', { projectId, userId: ben.id, role: 'editor' })
  await ana.page.goto(`${ORIGIN}/new?empty=1${projectId ? `&projectId=${projectId}` : ''}`)
  await ana.page.waitForURL(/\/canvas\/[A-Za-z0-9]{6,}/, { timeout: 90000 })
  const key = new URL(ana.page.url()).pathname.split('/')[2]
  await ready(ana.page)
  await ana.page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await joined(ana.page)
  await add(ana.page, 'ana', 'By Ana', 180)
  await add(ana.page, 'both', 'Shared', 320)
  await expect.poll(() => stored(ana.page, key), { timeout: 30000 }).toEqual({ ana: 'By Ana', both: 'Shared' })
  const slateId = await ana.page.evaluate(() => window.slate.v2.options.id)
  const link = (permission, type = 'unlisted') => call(ana.page, 'slateAccess.configureLink', { slateId, type, permission })
  const set = byKey ? linked : projectId ? (role) => call(ana.page, 'projects.share', { projectId, userId: ben.id, role })
    : (role) => ({ editor: () => link('EDIT'), viewer: () => link('READ'), none: () => link('READ', 'private') })[role]()
  address = projectId ? key + byKey : (await set('editor')).accessKey
  await ben.page.goto(`${ORIGIN}/canvas/${address}`)
  await ready(ben.page)
  await joined(ben.page)
  await ben.page.waitForTimeout(1000)
  // both ways, before anything changes
  await reword(ben.page, 'both', 'Shared, by Ben')
  await expect.poll(async () => (await drawn(ana.page)).both, { timeout: 10000 }).toBe('Shared, by Ben')
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 20000 }).toBe('Shared, by Ben')
  return { ana, ben, key, slateId, set, projectId, close: () => Promise.all([ana.context.close(), ben.context.close()]) }
}
/** Ben opens the note for writing and types, and leaves it open. */
async function typing(page, id, text) {
  await page.evaluate((name) => { window.slate.v2.getNode(name).editor.startInline() }, id)
  await expect(editor(page)).toBeVisible()
  await page.keyboard.press('End')
  await page.keyboard.type(text)
}
/** Nothing Ben has or does gets in, live or through Ana's own later saves. */
async function shut({ ana, ben, key, secret }) {
  const pass = ben.rooms.at(-1).url
  // whatever the page would send, with the pass it already had
  await ben.page.evaluate((text) => { try { window.slate.v2.getNode('both')?.setText(text) } catch { /* the page may have left the slate */ } }, secret)
  await add(ana.page, 'later', 'Ana, later', 460)
  await reword(ana.page, 'ana', 'By Ana, again')
  await expect.poll(async () => (await stored(ana.page, key)).ana, { timeout: 20000 }).toBe('By Ana, again')
  await ana.page.waitForTimeout(2000)
  expect(JSON.stringify([await drawn(ana.page), await stored(ana.page, key)])).not.toContain(secret)
  return pass
}
const reopened = (page, url) => page.evaluate((address) => new Promise((done) => {
  const socket = new WebSocket(address)
  socket.onclose = (event) => done(event.code)
  setTimeout(() => { const open = socket.readyState === 1; socket.onclose = null; socket.close(); done(open ? 'open' : 'waiting') }, 3000)
}), url)

for (const kind of ['project', 'project link', 'link', 'class']) {
  test(`${kind}: made a viewer, the page is view only within seconds, says so, and still follows the others`, async ({ browser }) => {
    const both = await pair(browser, kind)
    const { ana, ben, set } = both
    const sockets = ben.rooms.length
    await set('viewer')
    await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
    // nothing of theirs was waiting: nothing to keep
    await expect(toast(ben.page).getByRole('button', { name: /Download|copy/ })).toHaveCount(0)
    expect(await mayEdit(ben.page)).toBe(false)
    await shut({ ...both, secret: 'After the change' })
    // it still receives: the page opened its connection once more, with the pass for its new role, and has that one only
    await expect.poll(async () => (await drawn(ben.page)).later, { timeout: 10000 }).toBe('Ana, later')
    expect([ben.rooms.length - sockets, ben.rooms.filter((room) => room.open).length]).toEqual([1, 1])
    expect(await toast(ana.page).count()).toBe(0)
    await both.close()
  })
}

for (const kind of ['project', 'project link', 'link']) {
  test(`${kind}: no access any more, the connection ends, the page leaves the slate and says so`, async ({ browser }) => {
    const both = await pair(browser, kind)
    const { ana, ben, set } = both
    const pass = ben.rooms.at(-1).url
    await set('none')
    await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
    await expect.poll(() => ben.rooms.filter((room) => room.open).length, { timeout: SOON }).toBe(0)
    await expect(ben.page).not.toHaveURL(/\/canvas\//)
    await shut({ ...both, secret: 'After the change' })
    expect(await reopened(ben.page, pass)).toBe(4403)
    expect(await toast(ana.page).count()).toBe(0)
    await both.close()
  })
}

test('a note open for writing: it closes, its words stay the person\'s own to keep, and never reach the others', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key, set } = both
  await typing(ben.page, 'both', ' and what Ben was typing')
  await set('viewer')
  await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
  await expect(editor(ben.page)).toHaveCount(0)
  await expect(toast(ben.page)).toContainText('What you wrote last may not be saved there.')
  await reword(ana.page, 'ana', 'By Ana, later and private')
  await expect.poll(async () => (await drawn(ben.page)).ana, { timeout: 10000 }).toBe('By Ana, later and private')
  // a click on the canvas leaves the notice there: it holds the words
  await ben.page.mouse.click(900, 700)
  await ben.page.waitForTimeout(500)
  const [file] = await Promise.all([ben.page.waitForEvent('download'), toast(ben.page).getByRole('button', { name: 'Download' }).click()])
  const text = await readFile(await file.path(), 'utf8')
  expect(text).toContain('what Ben was typing')
  expect(text).not.toContain('later and private')
  await shut({ ...both, secret: 'what Ben was typing' })
  expect((await stored(ana.page, key)).both).toBe('Shared, by Ben')
  await both.close()
})

test('words not saved go to a new private slate of the person\'s own, with nothing of the others\' in it', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, set } = both
  await typing(ben.page, 'both', ' and what Ben was typing')
  await set('none')
  await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
  await reword(ana.page, 'ana', 'By Ana, later and private')
  await toast(ben.page).getByRole('button', { name: 'Save a copy to My slates' }).click()
  await expect(toast(ben.page)).toContainText('Your words are in a new slate in My slates.', { timeout: 15000 })
  await toast(ben.page).getByRole('button', { name: 'Open it' }).click()
  await ben.page.waitForURL(/\/canvas\//)
  await ready(ben.page)
  const key = new URL(ben.page.url()).pathname.split('/')[2]
  const made = await call(ben.page, 'slates.open', { shareId: key })
  expect([made.accessLevel, made.slateBase.options.isPrivate, made.slateBase.userId]).toEqual(['EDIT', true, ben.id])
  expect(words(made.slateBase.nodes)).toEqual({ both: 'Shared, by Ben and what Ben was typing' })
  await both.close()
})

test('access given back: editing returns with no reload, and the kept words are saved once', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key, set } = both
  await typing(ben.page, 'both', ' and more')
  await set('viewer')
  await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
  await ben.page.evaluate(() => { window.sameLoad = true })
  await set('editor')
  await expect(toast(ben.page)).toContainText('You can edit this slate again.', { timeout: 20000 })
  expect(await mayEdit(ben.page)).toBe(true)
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 20000 }).toBe('Shared, by Ben and more')
  await expect.poll(async () => (await drawn(ana.page)).both, { timeout: 10000 }).toBe('Shared, by Ben and more')
  // editing works both ways, and a reload applies nothing again
  await reword(ana.page, 'both', 'Ana has the last word')
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 20000 }).toBe('Ana has the last word')
  expect(await ben.page.evaluate(() => window.sameLoad)).toBe(true)
  await ben.page.reload()
  await ready(ben.page)
  await ben.page.waitForTimeout(4000)
  expect((await stored(ana.page, key)).both).toBe('Ana has the last word')
  expect((await drawn(ben.page)).both).toBe('Ana has the last word')
  const atAdd = await room(ben.page)
  await add(ben.page, 'ben', 'By Ben', 600)
  await expect.poll(async () => (await stored(ana.page, key)).ben, { timeout: 20000 }).toBe('By Ben').catch(async (error) => {
    error.message += `\nBen's page just before the note: ${JSON.stringify(atAdd)}; now: ${JSON.stringify(await room(ben.page))}; drawn there: ${JSON.stringify(await drawn(ben.page))}`
    throw error
  })
  await both.close()
})

for (const down of ['viewer', 'commenter']) test(`the note that was selected is selected again, with its plugs, once editing is back: ${down} meanwhile`, async ({ browser }) => {
  const both = await pair(browser)
  const { ben, set } = both
  const selected = () => ben.page.evaluate(() => {
    const [note, ...more] = window.slate.v2.getSelectedNodes()
    return { id: note?.options.id ?? null, more: more.length, plugs: note?.isConnectionHandlesEnabled() ?? false }
  })
  const { x, y, width, height } = await ben.page.getByText('Shared, by Ben', { exact: true }).first().boundingBox()
  await ben.page.mouse.click(x + width / 2, y + height / 2)
  await expect.poll(selected).toEqual({ id: 'both', more: 0, plugs: true })
  await set(down)
  await expect.poll(selected, { timeout: SOON }).toEqual({ id: null, more: 0, plugs: false })
  await set('editor')
  await expect.poll(() => mayEdit(ben.page), { timeout: 20000 }).toBe(true)
  await expect.poll(selected, { timeout: 10000 }).toEqual({ id: 'both', more: 0, plugs: true })
  await both.close()
})

// A slate can be changed as soon as it is drawn, and its live room is there a moment later. What the page asks before it
// opens the room is held here until the note is added, as a slow connection does. The room holds a whole slate each time:
// from access given back, from an undo, and from an undo followed by another change, whose save no longer names that undo.
// The last case: that page closes before it had the room at all, so only the store has the note.
for (const how of ['access given back', 'an undo', 'an undo and another change', 'an undo and another change, and the room answers a minute late', 'an undo and another change, and the page closes']) test(`a note added before the page has its live room stays, and the others see it: after ${how}`, async ({ browser }) => {
  if (how.endsWith('late')) test.slow()
  const both = await pair(browser)
  const { ana, ben, key, set } = both
  const kept = { ana: 'By Ana', both: 'Shared, by Ben' }
  if (how === 'access given back') {
    await typing(ben.page, 'both', ' and more')
    await set('viewer')
    await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
    await set('editor')
    await expect(toast(ben.page)).toContainText('You can edit this slate again.', { timeout: 20000 })
    await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 20000 }).toBe('Shared, by Ben and more')
    await reword(ana.page, 'both', 'Ana has the last word')
    kept.both = 'Ana has the last word'
  } else {
    await add(ana.page, 'taken', 'Taken back', 760)
    await expect.poll(async () => (await stored(ana.page, key)).taken, { timeout: 20000 }).toBe('Taken back')
    await ana.page.evaluate(async () => { window.slate.v2.undo(); await window.slate.v2.undoRedo?.whenRestored?.() })
    if (how !== 'an undo') {
      await expect.poll(() => stored(ana.page, key), { timeout: 20000 }).toEqual(kept)
      await add(ana.page, 'later', 'Later, by Ana', 760)
      kept.later = 'Later, by Ana'
    }
  }
  await expect.poll(() => stored(ana.page, key), { timeout: 20000 }).toEqual(kept)
  await ana.page.waitForTimeout(1500)
  let open = false
  let letIn = () => {}
  const asked = new Promise((ok) => { letIn = () => { open = true; ok() } })
  // (the page that closes has saved by then: its room is what never answers)
  if (how.endsWith('closes')) await ben.page.routeWebSocket((url) => !/sockjs|\/websocket/.test(url.href), () => {})
  else await ben.page.routeWebSocket(/sockjs|\/websocket/, (page) => {
    const server = page.connectToServer()
    page.onMessage((message) => {
      if (!open && /collaborators[./]init/.test(String(message))) asked.then(() => server.send(message))
      else server.send(message)
    })
  })
  await ben.page.reload()
  await ready(ben.page)
  await ben.page.waitForTimeout(1500)
  expect(await room(ben.page), 'the note is added before the room is there').toMatchObject({ synced: false })
  await add(ben.page, 'ben', 'By Ben', 600)
  await ben.page.waitForTimeout(1500)
  kept.ben = 'By Ben'
  if (how.endsWith('closes')) {
    await expect.poll(() => stored(ana.page, key), { timeout: 20000 }).toEqual(kept)
    await ben.page.close()
  } else {
    if (how.endsWith('late')) {
      // a change every two seconds meanwhile, on both sides
      for (let n = 1; n <= 30; n += 1) {
        await reword(ben.page, 'ben', `By Ben ${n}`)
        await reword(ana.page, 'ana', `By Ana ${n}`)
        await ben.page.waitForTimeout(2000)
      }
      expect(await room(ben.page), 'still no room').toMatchObject({ synced: false })
      Object.assign(kept, { ben: 'By Ben 30', ana: 'By Ana 30' })
    }
    letIn()
    await expect.poll(() => drawn(ana.page), { message: 'Ana sees it with no reload', timeout: 15000 }).toEqual(kept)
    await ben.page.waitForTimeout(4000)
    expect(await drawn(ben.page), 'it is still on Ben\'s page').toEqual(kept)
    expect(await stored(ana.page, key), 'and saved').toEqual(kept)
  }
  await ana.page.reload()
  await ready(ana.page)
  await ana.page.waitForTimeout(4000)
  expect(await drawn(ana.page), 'and there after a reload').toEqual(kept)
  await add(ana.page, 'next', 'The next change', 920)
  await expect.poll(() => stored(ana.page, key), { message: 'and after the next save', timeout: 20000 }).toEqual({ ...kept, next: 'The next change' })
  await both.close()
})

test('the slate goes to the trash while it is open: everyone on it is told, and leaves it', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key } = both
  await typing(ben.page, 'both', ' and what Ben was typing')
  const other = await ana.context.newPage()
  await other.goto(`${ORIGIN}/slates`)
  await other.waitForFunction(() => Boolean(window.Meteor?.userId?.()))
  await call(other, 'slates.remove', { slateIds: [await ana.page.evaluate(() => window.slate.v2.options.id)] })
  await expect(toast(ana.page)).toContainText('This slate is in the trash.', { timeout: SOON })
  await expect(ana.page).toHaveURL(/\/trash/)
  await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
  await expect(toast(ben.page).getByRole('button', { name: 'Save a copy to My slates' })).toBeVisible()
  await expect.poll(() => [...ana.rooms, ...ben.rooms].filter((room) => room.open).length, { timeout: SOON }).toBe(0)
  expect(await stored(other, key)).toEqual({})
  await both.close()
})

test('signed out everywhere: the connection ends, and what the person was writing is saved when they sign in again', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key } = both
  await typing(ben.page, 'both', ' and what Ben was typing')
  expect(await ana.page.evaluate(() => window.slate.collab.getCollabUsers().length)).toBe(1)
  const token = await ben.page.evaluate(() => window.localStorage.getItem('Meteor.loginToken'))
  const elsewhere = await (await browser.newContext()).newPage()
  await elsewhere.goto(`${ORIGIN}/login?probe=1`)
  await elsewhere.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await elsewhere.evaluate((resume) => new Promise((ok, no) => window.Meteor.loginWithToken(resume, (error) => (error ? no(error) : ok()))), token)
  await elsewhere.evaluate(() => new Promise((ok) => window.Meteor.logout(ok)))
  // (the page loads again without its session, so the room is asked: who does Ana see there?)
  await expect.poll(() => ana.page.evaluate(() => window.slate.collab.getCollabUsers().length), { timeout: SOON }).toBe(0)
  await expect(ben.page).toHaveURL(/\/login/, { timeout: SOON })
  expect((await drawn(ana.page)).both).toBe('Shared, by Ben')
  expect((await stored(ana.page, key)).both).toBe('Shared, by Ben')
  const { email } = ben
  await ben.page.goto(`${ORIGIN}/login?probe=1`)
  await ben.page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
  await ben.page.evaluate(([address, password]) => new Promise((ok, no) => window.Meteor.loginWithPassword(address, password, (error) => (error ? no(error) : ok()))), [email, PASSWORD])
    .catch((error) => { if (!/context|navigat/i.test(error.message)) throw error })
  await ben.page.waitForTimeout(1500)
  await ben.page.goto(`${ORIGIN}/canvas/${key}`)
  await ready(ben.page)
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 40000 }).toBe('Shared, by Ben and what Ben was typing')
  await elsewhere.context().close()
  await both.close()
})

test('access given back while the server is in trouble: the page asks again until it knows', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key, set } = both
  await set('viewer')
  await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
  // the next two answers are faults
  await ben.page.evaluate(() => {
    const real = window.Meteor.callAsync
    let left = 2
    window.Meteor.callAsync = function callAsync(name, ...args) {
      if (name === 'slates.open' && left > 0) { left -= 1; return Promise.reject(new window.Meteor.Error(500, 'Internal server error')) }
      return real.call(this, name, ...args)
    }
  })
  await set('editor')
  await expect(toast(ben.page)).toContainText('You can edit this slate again.', { timeout: 20000 })
  await add(ben.page, 'ben', 'By Ben', 600)
  await expect.poll(async () => (await stored(ana.page, key)).ben, { timeout: 20000 }).toBe('By Ben')
  await both.close()
})

test('made view only while the server does not answer the page: told view only, never no access, and the page stays', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, set } = both
  await ben.page.evaluate(() => {
    const real = window.Meteor.callAsync
    window.Meteor.callAsync = function callAsync(name, ...args) { return name === 'slates.open' ? new Promise(() => {}) : real.call(this, name, ...args) }
  })
  await set('viewer')
  // editing stops at once; the words wait for the page to give up on an answer (five questions of five seconds each)
  await expect.poll(() => mayEdit(ben.page), { timeout: SOON }).toBe(false)
  await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: 60000 })
  await ben.page.waitForTimeout(3000)
  await expect(ben.page).toHaveURL(/\/canvas\//)
  await expect(toast(ben.page).getByText('no longer')).toHaveCount(0)
  await add(ana.page, 'later', 'Ana, later', 460)
  await expect.poll(async () => (await drawn(ben.page)).later, { timeout: 10000 }).toBe('Ana, later')
  await both.close()
})

test('a dropped connection is not lost access: nothing is said, and the edits are saved when it is back', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, key } = both
  await ben.page.evaluate(() => window.Meteor.disconnect())
  await reword(ben.page, 'both', 'While the server was away')
  await ben.page.waitForTimeout(6000)
  expect(await mayEdit(ben.page)).toBe(true)
  await expect(toast(ben.page).getByText(/only view|no longer/)).toHaveCount(0)
  await ben.page.evaluate(() => window.Meteor.reconnect())
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 40000 }).toBe('While the server was away')
  await expect(toast(ben.page).getByText(/only view|no longer/)).toHaveCount(0)
  await both.close()
})

test('the others notice nothing: a note open for writing, their view and their connection stay as they were, over renewals too', async ({ browser }) => {
  const both = await pair(browser)
  const { ana, ben, set } = both
  await ana.page.mouse.move(700, 600)
  const view = () => ana.page.evaluate(() => JSON.stringify(window.slate.v2.options.viewPort))
  await typing(ana.page, 'ana', ' keeps typing')
  const before = [await view(), ana.rooms.length]
  await set('viewer')
  await expect(toast(ben.page)).toContainText('You can now only view this slate.', { timeout: SOON })
  await set('editor')
  await expect(toast(ben.page)).toContainText('You can edit this slate again.', { timeout: 20000 })
  // two renewals of every connection (one a minute), with Ben's pointer on Ana's screen all along
  await ben.page.mouse.move(760, 560)
  await ben.page.mouse.move(800, 600)
  const pointer = () => ana.page.evaluate(() => JSON.stringify(window.slate.collab.getCollabUsers().map((user) => user.cursor)))
  await expect.poll(pointer, { timeout: 10000 }).toMatch(/"x":/)
  const seen = await pointer()
  await ana.page.evaluate(() => {
    window.pointers = new Set()
    window.setInterval(() => window.pointers.add(JSON.stringify(window.slate.collab.getCollabUsers().map((user) => user.cursor))), 50)
  })
  const benRooms = ben.rooms.length
  for (let i = 0; i < 13; i += 1) {
    await ana.page.keyboard.type('.') // eslint-disable-line no-await-in-loop
    await ana.page.waitForTimeout(10000) // eslint-disable-line no-await-in-loop
  }
  await expect(editor(ana.page)).toBeVisible()
  expect(plain(await editor(ana.page).innerText())).toContain(`keeps typing${'.'.repeat(13)}`)
  expect([await view(), ana.rooms.length, ana.rooms.at(-1).open]).toEqual([...before, true])
  expect(await ana.page.evaluate(() => [...window.pointers])).toEqual([seen])
  expect(ben.rooms.length).toBe(benRooms)
  expect(await toast(ana.page).count()).toBe(0)
  await both.close()
})

test('a project page drops "Add a slate" when its person becomes a viewer, and offers it again as an editor', async ({ browser }) => {
  const both = await pair(browser)
  const { ben, set, projectId } = both
  await ben.page.goto(`${ORIGIN}/projects/${projectId}`)
  const button = ben.page.getByRole('button', { name: /Add a slate/ }).or(ben.page.getByRole('link', { name: /Add a slate/ })).first()
  await expect(button).toBeVisible({ timeout: 30000 })
  await set('viewer')
  await expect(button).toBeHidden({ timeout: SOON })
  await set('editor')
  await expect(button).toBeVisible({ timeout: SOON })
  await both.close()
})

test.describe('with the relay in the test\'s hands', () => {
  test.describe.configure({ mode: 'serial' })
  test.skip(!CONTROL, 'RELAY_CONTROL: scripts/relay-test-control.mjs runs the relay.')
  const tell = async (path) => { const answer = await fetch(`${CONTROL}${path}`); if (!answer.ok) throw new Error(`control ${answer.status}`); return answer.json() }
  test.afterEach(() => tell('/mode/pass'))

  for (const mode of ['drop', 'lose-answer']) {
    test(`an access message is lost (${mode}): it is sent again, and the connection ends`, async ({ browser }) => {
      const both = await pair(browser)
      const { ben, set } = both
      const pass = ben.rooms.at(-1).url
      await tell(`/mode/${mode}`)
      await set('none')
      await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
      await ben.page.waitForTimeout(3000)
      await tell('/mode/pass')
      await expect.poll(() => reopened(ben.page, pass), { timeout: 20000 }).toBe(4403)
      await shut({ ...both, secret: 'After the change' })
      await both.close()
    })
  }

  test('the relay restarts: people come back to their room, and a pass that ended stays ended', async ({ browser }) => {
    const both = await pair(browser)
    const { ana, ben, key, set } = both
    const pass = ben.rooms.at(-1).url
    await set('none')
    await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
    await tell('/restart')
    await expect.poll(() => ana.page.evaluate(() => Boolean(window.slate?.collab?.isCollabConnected?.())), { timeout: 40000 }).toBe(true)
    // the app says it again within a quarter of a minute
    await ana.page.waitForTimeout(16000)
    expect(await reopened(ben.page, pass)).toBe(4403)
    await reword(ana.page, 'ana', 'After the restart')
    await expect.poll(async () => (await stored(ana.page, key)).ana, { timeout: 20000 }).toBe('After the restart')
    await both.close()
  })

  test('the relay is updated: away for half a minute while two people type, nothing is lost and everyone is back on their own', async ({ browser }) => {
    const both = await pair(browser)
    const { ana, ben, key } = both
    await typing(ana.page, 'ana', ' types')
    const watch = (page) => page.evaluate(() => {
      window.away = { from: null, ms: 0 }
      window.setInterval(() => {
        const here = Boolean(window.slate?.collab?.isCollabConnected?.())
        if (!here) window.away.from ??= performance.now()
        else if (window.away.from) { window.away.ms = Math.max(window.away.ms, performance.now() - window.away.from); window.away.from = null }
      }, 100)
    })
    await Promise.all([watch(ana.page), watch(ben.page)])
    let back = false
    const updated = tell('/restart?down=30&next=1').then(() => { back = true })
    let count = 0
    while (!back) {
      count += 1
      await ana.page.keyboard.type('.') // eslint-disable-line no-await-in-loop
      await reword(ben.page, 'both', `Ben ${count}`) // eslint-disable-line no-await-in-loop
      await ana.page.waitForTimeout(1000) // eslint-disable-line no-await-in-loop
    }
    await updated
    expect(count).toBeGreaterThan(20)
    for (const { page } of [ana, ben]) {
      await expect.poll(() => page.evaluate(() => Boolean(window.slate?.collab?.isCollabConnected?.())), { timeout: 40000 }).toBe(true) // eslint-disable-line no-await-in-loop
    }
    // the note she has open all along is still open, with every stroke
    await expect(editor(ana.page)).toBeVisible()
    expect(plain(await editor(ana.page).innerText())).toContain(`types${'.'.repeat(count)}`)
    await ana.page.mouse.click(1000, 780)
    const all = { ana: expect.stringContaining(`types${'.'.repeat(count)}`), both: `Ben ${count}` }
    for (const { page } of [ana, ben]) await expect.poll(() => drawn(page), { timeout: 20000 }).toEqual(all) // eslint-disable-line no-await-in-loop
    await expect.poll(() => stored(ana.page, key), { timeout: 30000 }).toEqual(all)
    // and live again, both ways
    await reword(ana.page, 'ana', 'Ana after')
    await reword(ben.page, 'both', 'Ben after')
    for (const { page } of [ana, ben]) await expect.poll(() => drawn(page), { timeout: 10000 }).toEqual({ ana: 'Ana after', both: 'Ben after' }) // eslint-disable-line no-await-in-loop
    for (const { page } of [ana, ben]) await expect(toast(page).getByText(/only view|no longer|not saved/)).toHaveCount(0) // eslint-disable-line no-await-in-loop
    const gaps = []
    for (const { page } of [ana, ben]) gaps.push(Math.round(await page.evaluate(() => window.away.ms / 1000))) // eslint-disable-line no-await-in-loop
    console.log(`away for ${gaps.join(' and ')} seconds; ${count} edits each meanwhile`) // eslint-disable-line no-console
    await both.close()
  })

  test('the app never reaches the relay: access still ends within the pass\'s short limit, and nobody else loses their connection', async ({ browser }) => {
    test.setTimeout(420000)
    await tell('/mode/drop')
    await tell('/restart')
    const both = await pair(browser)
    const { ana, ben, key, set } = both
    const room = () => ana.rooms.filter(({ url }) => !url.includes('carry='))
    const mine = room().length
    // a connection that asks for nothing and leaves only when it is ended
    const from = Date.now()
    await ben.page.context().newPage().then(async (page) => {
      await page.goto(`${ORIGIN}/login?probe=2`)
      ben.held = page
      await page.evaluate((url) => { window.held = new WebSocket(url); window.held.onclose = (event) => { window.heldCode = event.code } }, ben.rooms.at(-1).url)
    })
    await set('none')
    await expect(toast(ben.page)).toContainText('You no longer have access to this slate.', { timeout: SOON })
    await expect.poll(() => ben.held.evaluate(() => window.heldCode ?? null), { timeout: 200000, intervals: [1000] }).toBe(4401)
    console.log(`ended ${Math.round((Date.now() - from) / 1000)} seconds after it opened`) // eslint-disable-line no-console
    // past where hers would have ended too
    await ana.page.waitForTimeout(75000)
    expect([room().length, room().at(-1).open]).toEqual([mine, true])
    expect(ana.rooms.some(({ url }) => url.includes('carry='))).toBe(true)
    await reword(ana.page, 'ana', 'Still here')
    await expect.poll(async () => (await stored(ana.page, key)).ana, { timeout: 20000 }).toBe('Still here')
    await both.close()
  })
})

// The same for the other ways access ends or stays, with a comment thread open.
const ADMIN_CLAIM = (CONSTANTS.default ?? CONSTANTS).claims.admin._id
const FEEDS = ['comments', 'messages', 'transcripts,', 'slateOperationRuns']
/**
 * The four, asked for on a connection of its own with the person's session: what the server sends, whatever their page does
 * (it loads itself again when their team or class changes). ended: the ones the server ended, all when it closed the connection.
 */
async function listen(person, { key, slateId }) {
  const resume = await person.page.evaluate(() => window.localStorage.getItem('Meteor.loginToken'))
  const socket = new WebSocket(`${ORIGIN.replace(/^http/, 'ws')}/websocket`)
  const heard = { ended: new Set(), comments: [], stop: () => { socket.onclose = null; socket.close() } }
  const send = (message) => socket.send(JSON.stringify(message))
  const asked = { comments: [{ slateId }], messages: [{ types: ['chat'], slateShareId: key }], 'transcripts,': [{ slateShareId: key }], slateOperationRuns: [key, 0] }
  await new Promise((ok, no) => {
    const waiting = new Set(FEEDS)
    socket.onopen = () => send({ msg: 'connect', version: '1', support: ['1'] })
    socket.onerror = () => no(new Error('no connection'))
    socket.onclose = () => { for (const name of FEEDS) heard.ended.add(name) }
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data)
      if (message.msg === 'connected') send({ msg: 'method', method: 'login', params: [{ resume }], id: 'login' })
      if (message.msg === 'ping') send({ msg: 'pong', id: message.id })
      if (message.msg === 'result' && message.id === 'login') {
        if (message.error) no(new Error(message.error.reason))
        else for (const [name, params] of Object.entries(asked)) send({ msg: 'sub', id: name, name, params })
      }
      if (message.msg === 'ready') { for (const name of message.subs) waiting.delete(name); if (!waiting.size) ok() }
      if (message.msg === 'nosub') heard.ended.add(message.id)
      if (message.msg === 'added' && message.collection === 'comments') heard.comments.push(message.fields.text)
    }
  })
  expect(heard.comments).toEqual(['Before'])
  return heard
}
/** How many others Ana's page has in the live room. */
const others = (page) => page.evaluate(() => window.slate.collab.getCollabUsers().length)
const drawer = (page) => page.locator('.MuiDrawer-paper').filter({ hasText: 'Comment' })

/** Ana's slate with a comment thread, in a project Ben edits by `way`; out() takes Ben off it. */
async function thread(browser, way) {
  const ana = await person(browser, 'Ana')
  let ben = null
  let projectId = null
  let out = null
  if (way === 'taken out of the class') {
    const made = await call(ana.page, 'classes.create', { name: 'Access change class', ages: '13+', attest: true, namesText: 'Ben Learner' })
    const { classId } = made.class ?? made
    projectId = made.projectId ?? made.class.projectId
    const { cards } = await call(ana.page, 'classes.cards', { classId })
    ben = await visitor(browser)
    await ben.page.goto(cards[0].link)
    await ben.page.waitForFunction(() => Boolean(window.Meteor?.userId?.() && window.Meteor.user()), null, { timeout: 60000 })
    ben.id = await ben.page.evaluate(() => window.Meteor.userId())
    await call(ana.page, 'projects.share', { projectId, userId: ben.id, role: 'editor' })
    out = () => confirmed(ana.page, 'classes.removeStudent', { classId, studentId: cards[0].studentId })
  } else {
    ben = await person(browser, 'Ben')
    const inTeam = /team/.test(way)
    let orgId = null
    if (inTeam) {
      if (!(await ana.page.evaluate(() => window.Meteor.settings?.public?.teams?.multi === true))) throw new Error(`Multiple teams are off on ${ORIGIN}: set SLATEBOX_MULTI_TEAM=1 on the app first.`)
      orgId = await call(ana.page, 'organizations.create', { name: 'Access change team' })
      await ana.page.waitForFunction((id) => window.Meteor.user()?.orgId === id, orgId, { timeout: 30000 })
      await confirmAddress(ben)
      await call(ana.page, 'users.invite', { orgId, invites: [{ email: ben.email, firstName: 'Ben', lastName: 'L' }] })
      const { invitations } = await call(ben.page, 'teams.mine')
      await call(ben.page, 'teams.accept', invitations[0]._id)
    }
    // an admin has the team's slates by their role alone: no project
    const roles = (action) => call(ana.page, 'users.changeRoles', { orgId, users: [{ userId: ben.id, claimIds: [ADMIN_CLAIM], action }] })
    const byRole = way.includes('admin')
    if (byRole) await roles('add')
    else ({ projectId } = await call(ana.page, 'projects.create', { name: 'Access change' }))
    if (inTeam && !byRole) await confirmed(ana.page, 'projects.share', { projectId, orgId, role: 'editor' })
    if (!inTeam || way.includes('still')) await call(ana.page, 'projects.share', { projectId, userId: ben.id, role: 'editor' })
    out = {
      'no longer an admin of the team': () => roles('delete'),
      'removed from the team': () => call(ana.page, 'organizations.removeMember', ben.id, { teamId: orgId }),
      // (in another tab of theirs: the switcher loads its own page again)
      'left the team': async () => { const tab = await ben.context.newPage(); await tab.goto(`${ORIGIN}/slates`); await tab.waitForFunction(() => Boolean(window.Meteor?.user?.()) && window.Meteor.status().connected); await tab.waitForTimeout(3000); await call(tab, 'teams.leave', orgId).catch((error) => { if (!/context|navigat/i.test(error.message)) throw error }) },
    }[way] ?? (() => confirmed(ana.page, 'projects.share', { projectId, userId: ben.id, role: 'none' }))
  }
  await ana.page.goto(`${ORIGIN}/new?empty=1${projectId ? `&projectId=${projectId}` : ''}`)
  await ana.page.waitForURL(/\/canvas\/[A-Za-z0-9]{6,}/, { timeout: 90000 })
  const key = new URL(ana.page.url()).pathname.split('/')[2]
  await ready(ana.page)
  await ana.page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await joined(ana.page)
  await add(ana.page, 'ana', 'By Ana', 180)
  await add(ana.page, 'both', 'Shared', 320)
  const nodeId = await ana.page.evaluate(() => window.slate.v2.addNode({ x: 560, y: 180, width: 40, height: 40, text: '', shape: 'rectangle', isComment: true }).options.id)
  await expect.poll(async () => Object.keys(await stored(ana.page, key)).length, { timeout: 30000 }).toBe(3)
  const slateId = await ana.page.evaluate(() => window.slate.v2.options.id)
  const say = (text) => call(ana.page, 'comments.add', { shareId: key, noteId: nodeId, text })
  await say('Before')
  // the thread's own address opens the drawer
  await ben.page.goto(`${ORIGIN}/canvas/${key}?note=${nodeId}`)
  await ready(ben.page)
  await joined(ben.page)
  await ben.page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
  await expect(drawer(ben.page)).toContainText('Before', { timeout: 20000 })
  const close = async () => {
    // Ana's account goes with the team she made, once Ben is no longer in it
    if (/team/.test(way)) await deleteAccountOn(ben.page)
    const gone = await deleteAccountOn(ana.page)
    if (/team/.test(way)) expect(gone, JSON.stringify(gone)).toMatchObject({ deleted: true })
    await Promise.all([ana.context.close(), ben.context.close()])
  }
  return { ana, ben, key, slateId, out, say, close }
}

for (const way of ['removed from the project', 'removed from the team', 'left the team', 'no longer an admin of the team', 'taken out of the class']) {
  test(`access ends, ${way}: the page leaves the slate`, async ({ browser }) => {
    const both = await thread(browser, way)
    const { ana, ben, key, out, say } = both
    const pass = ben.rooms.at(-1).url
    const heard = await listen(ben, both)
    if (/project|admin/.test(way)) await ben.page.evaluate(() => { window.sameLoad = true })
    expect(await others(ana.page)).toBe(1)
    await out()
    const at = Date.now()
    await expect.poll(() => [...heard.ended].sort(), { timeout: SOON }).toEqual([...FEEDS].sort())
    await expect.poll(() => others(ana.page), { timeout: SOON }).toBe(0)
    console.log(`${way}: all ended within ${Date.now() - at} ms`)
    // the page leaves the slate by itself, and shows nothing of it
    await expect(ben.page).not.toHaveURL(/\/canvas\//, { timeout: SOON })
    await expect(ben.page.getByText('Before', { exact: true })).toHaveCount(0)
    if (/project|admin/.test(way)) expect(await ben.page.evaluate(() => window.sameLoad)).toBe(true)
    await say('After')
    await reword(ana.page, 'ana', 'By Ana, again')
    await expect.poll(async () => (await stored(ana.page, key)).ana, { timeout: 20000 }).toBe('By Ana, again')
    await ben.page.waitForTimeout(3000)
    expect(heard.comments).toEqual(['Before'])
    expect(await reopened(ben.page, pass)).toBe(4403)
    heard.stop()
    await both.close()
  })
}

test('access stays, by the team when no longer by name: the page goes on', async ({ browser }) => {
  const both = await thread(browser, 'still in the team')
  const { ana, ben, key, out, say } = both
  const heard = await listen(ben, both)
  await ben.page.evaluate(() => { window.sameLoad = true })
  await out()
  await ben.page.waitForTimeout(SOON)
  await say('After')
  await expect(drawer(ben.page)).toContainText('After', { timeout: 10000 })
  await expect.poll(() => heard.comments, { timeout: 10000 }).toEqual(['Before', 'After'])
  expect([...heard.ended]).toEqual([])
  heard.stop()
  await expect(ben.page).toHaveURL(/\/canvas\//)
  expect([await mayEdit(ben.page), await ben.page.evaluate(() => window.sameLoad)]).toEqual([true, true])
  await reword(ben.page, 'both', 'Shared, by Ben')
  await expect.poll(async () => (await stored(ana.page, key)).both, { timeout: 20000 }).toBe('Shared, by Ben')
  await both.close()
})

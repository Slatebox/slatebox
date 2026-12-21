// A guest is known to the others in a slate's live room, and only their own browser can act as them: whatever a stranger
// there sees of a guest (their number in the room, what comes with each change) is no use for joining, saving or keeping
// as that guest. And what a guest does works as before: a reload, a second tab, a browser that keeps no cookies, and a
// browser that still holds an id from an earlier release.
//
//   cd scripts && SLATEBOX_ORIGIN=http://localhost:3896 npx playwright test guest-identity.spec.mjs
import { expect, test } from '@playwright/test'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1', 'test.slatebox.com'].includes(new URL(ORIGIN).hostname), 'Disposable accounts: a local app or test only.')
test.setTimeout(240000)
deleteDisposableAccounts(test)

const EARLIER = 'slatebox_guestCollaboratorId'
const COOKIE = 'slatebox_guestSecret'
const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
const joined = (page) => page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 40000 })
const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input), [name, args])
const tried = (page, name, ...args) => page.evaluate(async ([method, input]) => {
  try { return { answer: await window.Meteor.callAsync(method, ...input) } } catch (error) { return { error: String(error?.error ?? error) } }
}, [name, args])
const add = (page, id, text, y) => page.evaluate(([name, says, top]) => { window.slate.v2.addNode({ id: name, text: says, x: 160, y: top, width: 260, height: 90 }) }, [id, text, y])
const plain = (text) => String(text ?? '').replace(/<[^>]+>/g, '')
const stored = async (page, key) => Object.fromEntries(((await call(page, 'slates.open', { shareId: key }))?.slateBase?.nodes ?? []).map((note) => [note.options.id, plain(note.options.text)]))
const cookieOf = async (context, name = COOKIE) => (await context.cookies()).find((one) => one.name === name)?.value ?? null
// (as the others in the room see them)
const me = async (page) => {
  await expect.poll(() => page.evaluate(() => Boolean((window.slate.v2.collab.awareness ?? window.slate.collab.provider.awareness)?.getLocalState()?.user?.key)), { timeout: 20000 }).toBe(true)
  return page.evaluate(() => { const { name, key, color } = (window.slate.v2.collab.awareness ?? window.slate.collab.provider.awareness).getLocalState().user; return { name, key, color } })
}
const proofOf = (page) => page.evaluate(() => Object.entries(sessionStorage).find(([name]) => name.startsWith('nativeEdit:'))?.[1] ?? null)

/** An owner's slate shared by its edit link: a plain one, or a board a guest joins before editing. */
async function shared(browser, { board = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(`${ORIGIN}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]{6,}/, { timeout: 90000 })
  await ready(page)
  let shareId = new URL(page.url()).pathname.split('/')[2]
  if (board) {
    shareId = (await call(page, 'library.fork', { itemId: 'builtin-team-board' })).shareId
    await page.goto(`${ORIGIN}/canvas/${shareId}`)
    await ready(page)
  } else {
    await add(page, 'first', 'First', 180)
    await expect.poll(async () => (await stored(page, shareId)).first, { timeout: 30000 }).toBe('First')
  }
  const slateId = (await call(page, 'slates.open', { shareId })).slateBase._id
  const { accessKey } = await call(page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
  return { page, context, shareId, slateId, key: accessKey }
}

/** Someone with no account who opens the link. heard: everything the live room sent this page, as text. */
async function visitor(browser, key, { cookie = null, script = null } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  if (cookie) await context.addCookies([{ name: EARLIER, value: cookie, url: ORIGIN }])
  if (script) await context.addInitScript(script)
  const open = async () => {
    const page = await context.newPage()
    const heard = []
    const sent = []
    page.on('websocket', (socket) => {
      if (/sockjs|\/websocket/.test(socket.url())) { socket.on('framesent', ({ payload }) => sent.push(String(payload))); return }
      socket.on('framereceived', ({ payload }) => heard.push(Buffer.from(payload).toString('latin1')))
      socket.on('framesent', ({ payload }) => heard.push(Buffer.from(payload).toString('latin1')))
    })
    await page.goto(`${ORIGIN}/canvas/${key}`)
    await ready(page)
    await joined(page)
    await page.locator('[data-cookie-notice] button').first().click({ timeout: 2000 }).catch(() => {})
    return Object.assign(page, { heard, sent })
  }
  return { context, open, page: await open() }
}

/** Every id a page in the room can learn of the others there. */
async function idsSeen(page) {
  const own = await page.evaluate(() => {
    const live = window.slate.v2.collab.awareness ?? window.slate.collab.provider.awareness
    return { me: String(live.clientID), others: [...live.getStates()].filter(([id]) => id !== live.clientID).flatMap(([id, state]) => [String(id), ...Object.values(state.user ?? {}).filter((one) => typeof one === 'string' || typeof one === 'number').map(String)]) }
  })
  const sent = (page.heard ?? []).flatMap((text) => [...text.matchAll(/instanceId[^A-Za-z0-9]{1,4}([A-Za-z0-9_-]{6,80})/g)].map((found) => found[1]))
  return [...new Set([...own.others, ...sent])].filter((id) => id !== own.me && id.length >= 6 && id.length <= 128)
}

test('a stranger who has seen a guest in the room cannot use up that guest\'s Join', async ({ browser }) => {
  const owner = await shared(browser, { board: true })
  const guest = await visitor(browser, owner.key)
  const stranger = await visitor(browser, owner.key)
  await expect.poll(async () => (await idsSeen(stranger.page)).length, { timeout: 20000 }).toBeGreaterThan(0)
  for (const id of await idsSeen(stranger.page)) {
    await tried(stranger.page, 'organizations.trackGuest', { slateId: owner.slateId, guestCollaboratorId: id })
    await tried(stranger.page, 'creativeSlates.createGuest', owner.key)
  }
  const join = await tried(guest.page, 'creativeSlates.createGuest', owner.key)
  expect(join.error, 'the guest\'s own Join').toBeUndefined()
  expect(typeof join.answer.token).toBe('string')
  await Promise.all([owner, guest, stranger].map((one) => one.context.close()))
})

test('a stranger who takes a guest\'s seen id is not that guest: another name, and the offer to keep the edits stays', async ({ browser }) => {
  const owner = await shared(browser)
  const guest = await visitor(browser, owner.key)
  const stranger = await visitor(browser, owner.key)
  await add(guest.page, 'guest', 'By the guest', 320)
  await expect.poll(async () => (await stored(owner.page, owner.shareId)).guest, { timeout: 20000 }).toBe('By the guest')
  const proof = await proofOf(guest.page)
  await expect.poll(() => call(guest.page, 'slates.canKeepNativeEdit', owner.key, proof), { timeout: 10000 }).toBe(true)
  const known = await me(guest.page)
  expect(known.name).toBeTruthy()
  // the ids, tried one after another as the browser's own
  for (const id of await idsSeen(stranger.page)) {
    // (as their own secret, and as an earlier release's id)
    await stranger.context.clearCookies({ name: COOKIE })
    await stranger.context.addCookies([COOKIE, EARLIER].map((name) => ({ name, value: id, url: ORIGIN })))
    await stranger.page.reload()
    await ready(stranger.page)
    await joined(stranger.page)
    expect.soft((await me(stranger.page)).key, 'the stranger is somebody else').not.toBe(known.key)
    await add(stranger.page, `s${id}`.slice(0, 20), 'By a stranger', 460)
    await stranger.page.waitForTimeout(2500)
  }
  expect(await call(guest.page, 'slates.canKeepNativeEdit', owner.key, proof), 'still offered to the guest').toBe(true)
  await Promise.all([owner, guest, stranger].map((one) => one.context.close()))
})

test('what the guest\'s browser keeps never goes to the room, over their edits, a reload and a second tab, and they stay one person', async ({ browser }) => {
  const owner = await shared(browser)
  const guest = await visitor(browser, owner.key)
  const kept = await cookieOf(guest.context)
  expect(kept).toBeTruthy()
  const known = await me(guest.page)
  // nothing the others see of the guest is what their browser keeps
  await joined(owner.page)
  await expect.poll(async () => (await idsSeen(owner.page)).length, { timeout: 20000 }).toBeGreaterThan(0)
  expect(await idsSeen(owner.page), 'not to be seen by the others').not.toContain(kept)
  await add(guest.page, 'one', 'One', 320)
  await expect.poll(async () => (await stored(owner.page, owner.shareId)).one, { timeout: 20000 }).toBe('One')
  await guest.page.reload()
  await ready(guest.page)
  await joined(guest.page)
  const second = await guest.open()
  expect(await cookieOf(guest.context)).toBe(kept)
  expect(await me(guest.page)).toEqual(known)
  expect(await me(second)).toEqual(known)
  // the edits from before the reload are still theirs to keep; then the offer is the tab's that saved last, as each tab has its own
  expect(await call(guest.page, 'slates.canKeepNativeEdit', owner.key, await proofOf(guest.page))).toBe(true)
  await add(guest.page, 'two', 'Two', 460)
  await add(second, 'three', 'Three', 600)
  await expect.poll(async () => { const { two, three } = await stored(owner.page, owner.shareId); return [two, three] }, { timeout: 20000 }).toEqual(['Two', 'Three'])
  const offered = async () => Promise.all([guest.page, second].map(async (page) => call(page, 'slates.canKeepNativeEdit', owner.key, await proofOf(page))))
  await expect.poll(async () => (await offered()).filter(Boolean).length, { timeout: 10000 }).toBe(1)
  // to the server the secret goes as guestSecret and nowhere else: not as the id, which an earlier server stores
  for (const page of [guest.page, second]) {
    const said = page.sent.join('\n')
    expect(said).toMatch(/guestSecret/)
    expect(said.replace(/guestSecret\\*":\\*"[\w-]+/g, '').includes(kept), 'only as guestSecret').toBe(false)
  }
  expect(await cookieOf(guest.context, EARLIER), 'nor in the cookie an earlier page reads').toBe(null)
  for (const page of [guest.page, second]) expect(page.heard.join('').includes(kept), 'never in the room').toBe(false)
  await Promise.all([owner, guest].map((one) => one.context.close()))
})

const noCookies = () => Object.defineProperty(document, 'cookie', { get: () => '', set: () => true })
const noStorage = () => { for (const name of ['sessionStorage']) Object.defineProperty(window, name, { get: () => { throw new DOMException('denied', 'SecurityError') } }) }
for (const [how, options] of [['keeps no cookies (a frame on another site)', { script: noCookies }], ['keeps nothing for the session (private browsing)', { script: noStorage }],
  ['holds an id from an earlier release', { cookie: '1234567890' }]]) {
  test(`a guest whose browser ${how} is let in and edits`, async ({ browser }) => {
    const owner = await shared(browser)
    const guest = await visitor(browser, owner.key, options)
    await add(guest.page, 'guest', 'By the guest', 320)
    await expect.poll(async () => (await stored(owner.page, owner.shareId)).guest, { timeout: 20000 }).toBe('By the guest')
    await expect.poll(() => guest.page.evaluate(() => window.slate.v2.collab.getRole?.()), { timeout: 10000 }).toBe('write')
    if (options.cookie) expect([await cookieOf(guest.context, EARLIER), await cookieOf(guest.context)], 'used until its day is over').toEqual([options.cookie, null])
    await Promise.all([owner, guest].map((one) => one.context.close()))
  })
}

test('a guest keeps the slate they edited, in the account the keep makes', async ({ browser }) => {
  const owner = await shared(browser)
  const guest = await visitor(browser, owner.key)
  await add(guest.page, 'guest', 'By the guest', 320)
  await expect.poll(async () => (await stored(owner.page, owner.shareId)).guest, { timeout: 20000 }).toBe('By the guest')
  const proof = await proofOf(guest.page)
  await expect.poll(() => call(guest.page, 'slates.canKeepNativeEdit', owner.key, proof), { timeout: 10000 }).toBe(true)
  const id = await guest.page.evaluate(([key, value]) => new Promise((ok, no) => {
    window.Accounts.callLoginMethod({ methodArguments: [{ keepNativeEdit: { key, proof: value } }], userCallback: (error) => (error ? no(error) : ok(window.Meteor.userId())) })
  }), [owner.key, proof])
  expect(id).toBeTruthy()
  await Promise.all([owner, guest].map((one) => one.context.close()))
})

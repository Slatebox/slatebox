// A guest while a release is going out: their page from one version of the server and its connection, or the save it sends
// as it goes (/sb/leave-save), on the other. Two builds run on one database, and a small proxy here is the load balancer.
// They edit, press Join and keep their edits, and nothing is lost; a page that switches version with a reload goes on too.
// Both versions keep the guest's secret (every version since 2.68.1 does): it is there from the first page, and it is the
// same one after each change of version, never inside the cookie that goes to the room.
//
// Both apps local, on one database and one AUTOUPDATE_VERSION (or each page reloads for the other's client):
//   cd scripts && GUEST_ROLLOUT_NEW=http://localhost:3896 GUEST_ROLLOUT_OLD=http://localhost:3886 npx playwright test guest-rollout.spec.mjs
import { createServer, request } from 'node:http'
import { connect } from 'node:net'
import { expect, test } from '@playwright/test'

const APPS = { new: process.env.GUEST_ROLLOUT_NEW, old: process.env.GUEST_ROLLOUT_OLD }
const local = (url) => Boolean(url) && ['localhost', '127.0.0.1'].includes(new URL(url).hostname)
test.skip(!local(APPS.new) || !local(APPS.old), 'Two local apps on one database: GUEST_ROLLOUT_NEW and GUEST_ROLLOUT_OLD.')
test.setTimeout(180000)

const SECRET = 'slatebox_guestSecret'
const EARLIER = 'slatebox_guestCollaboratorId'
const isSocket = (url) => /^\/(sockjs|websocket)(\/|$|\?)/.test(url)

/** One address whose pages, connection and leave saves go where `to` says, changed as the test goes on. */
async function balancer(to) {
  const target = (url) => new URL(APPS[isSocket(url) ? to.socket : url.startsWith('/sb/leave-save') ? to.leave : to.pages])
  const seen = []
  const server = createServer((req, res) => {
    const { hostname, port } = target(req.url)
    const out = request({ hostname, port, method: req.method, path: req.url, headers: req.headers }, (answer) => {
      if (req.url.startsWith('/sb/leave-save')) seen.push({ to: to.leave, status: answer.statusCode })
      res.writeHead(answer.statusCode, answer.headers); answer.pipe(res)
    })
    out.on('error', () => res.destroy())
    req.pipe(out)
  })
  const open = new Set()
  server.on('upgrade', (req, socket, head) => {
    const { hostname, port } = target(req.url)
    const out = connect(Number(port), hostname, () => {
      out.write(`${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(req.headers).map(([name, value]) => `${name}: ${value}`).join('\r\n')}\r\n\r\n`)
      out.write(head); out.pipe(socket); socket.pipe(out)
    })
    for (const one of [out, socket]) { open.add(one); one.on('error', () => { out.destroy(); socket.destroy() }); one.on('close', () => { open.delete(one); out.destroy(); socket.destroy() }) }
  })
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok))
  return { origin: `http://localhost:${server.address().port}`, to, seen, close: () => { for (const one of open) one.destroy(); server.closeAllConnections(); return new Promise((ok) => server.close(ok)) } }
}

const ready = (page) => page.waitForFunction(() => Boolean(window.slate?.v2?.canvas), null, { timeout: 90000 })
const joined = (page) => page.waitForFunction(() => window.slate?.collab?.isCollabConnected?.(), null, { timeout: 40000 })
const call = (page, name, ...args) => page.evaluate(([method, input]) => window.Meteor.callAsync(method, ...input), [name, args])
const add = (page, id, text, y) => page.evaluate(([name, says, top]) => { window.slate.v2.addNode({ id: name, text: says, x: 160, y: top, width: 260, height: 90 }) }, [id, text, y])
const plain = (text) => String(text ?? '').replace(/<[^>]+>/g, '')
const stored = async (page, key) => Object.fromEntries(((await call(page, 'slates.open', { shareId: key }))?.slateBase?.nodes ?? []).map((note) => [note.options.id, plain(note.options.text)]))
const proofOf = (page) => page.evaluate(() => Object.entries(sessionStorage).find(([name]) => name.startsWith('nativeEdit:'))?.[1] ?? null)
const cookie = async (context, name) => (await context.cookies()).find((one) => one.name === name)?.value ?? null
const opened = async (page, url) => { await (url ? page.goto(url) : page.reload()); await ready(page); await joined(page) }

/** An owner's slate, shared by its edit link, on the new server. */
async function shared(browser, board = false) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
  const page = await context.newPage()
  await page.goto(`${APPS.new}/new?empty=1`)
  await page.waitForURL(/\/canvas\/[A-Za-z0-9]{6,}/, { timeout: 90000 })
  await ready(page)
  let shareId = new URL(page.url()).pathname.split('/')[2]
  if (board) shareId = (await call(page, 'library.fork', { itemId: 'builtin-team-board' })).shareId
  else {
    await add(page, 'first', 'First', 180)
    await expect.poll(async () => (await stored(page, shareId)).first, { timeout: 30000 }).toBe('First')
  }
  const slateId = (await call(page, 'slates.open', { shareId })).slateBase._id
  const { accessKey } = await call(page, 'slateAccess.configureLink', { slateId, type: 'unlisted', permission: 'EDIT' })
  return { page, context, shareId, key: accessKey }
}

const other = { new: 'old', old: 'new' }
for (const pages of ['new', 'old']) for (const socket of ['new', 'old']) {
  test(`a page of the ${pages} version on the ${socket} server: edits, a save as it goes that the ${other[socket]} server takes, a reload onto the ${other[pages]} version, and the keep`, async ({ browser }) => {
    const owner = await shared(browser)
    const at = await balancer({ pages, socket, leave: other[socket] })
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
    const page = await context.newPage()
    const has = (id) => expect.poll(async () => (await stored(owner.page, owner.shareId))[id], { timeout: 20000, message: `the note "${id}" is on the slate` }).toBe(id)
    await opened(page, `${at.origin}/canvas/${owner.key}`)
    const secret = await cookie(context, SECRET)
    expect(Boolean(secret), 'the page has a secret, whichever version it is').toBe(true)
    await add(page, 'one', 'one', 320)
    await has('one')
    await expect.poll(async () => call(page, 'slates.canKeepNativeEdit', owner.key, await proofOf(page)), { timeout: 10000 }).toBe(true)
    // the connection drops as they draw, and the page goes at once: the save it sends lands on the other server
    await page.evaluate(() => window.Meteor.disconnect())
    await add(page, 'two', 'two', 460)
    await page.waitForTimeout(200)
    await page.goto('about:blank')
    await has('two')
    // (the note is stored a moment before the answer comes back)
    await expect.poll(() => at.seen, { timeout: 10000, message: 'the save sent as the page went' }).toContainEqual({ to: other[socket], status: 200 })
    // back on the other version of the page, and of the server
    Object.assign(at.to, { pages: other[pages], socket: other[socket], leave: socket })
    await opened(page, `${at.origin}/canvas/${owner.key}`)
    expect(await cookie(context, SECRET), 'the other version goes on with the same secret').toBe(secret)
    expect(await page.evaluate(() => window.slate.v2.collab.getRole?.() ?? 'write')).toBe('write')
    await add(page, 'three', 'three', 600)
    await has('three')
    const proof = await proofOf(page)
    await expect.poll(() => call(page, 'slates.canKeepNativeEdit', owner.key, proof), { timeout: 10000 }).toBe(true)
    // and on the first again: that guest still
    Object.assign(at.to, { pages, socket, leave: other[socket] })
    await opened(page, `${at.origin}/canvas/${owner.key}`)
    expect(await cookie(context, SECRET)).toBe(secret)
    const earlier = await cookie(context, EARLIER)
    expect(String(earlier).startsWith('gs_'), 'the cookie older pages send to the room never holds the secret').toBe(false)
    await add(page, 'four', 'four', 740)
    await has('four')
    const last = await proofOf(page)
    await expect.poll(() => call(page, 'slates.canKeepNativeEdit', owner.key, last), { timeout: 10000 }).toBe(true)
    const kept = await page.evaluate(([key, value]) => new Promise((ok, no) => {
      window.Accounts.callLoginMethod({ methodArguments: [{ keepNativeEdit: { key, proof: value } }], userCallback: (error) => (error ? no(error) : ok(window.Meteor.userId())) })
    }), [owner.key, last])
    expect(kept).toBeTruthy()
    await Promise.all([owner.context, context].map((one) => one.close()))
    await at.close()
  })

  test(`a guest joins a board from a page of the ${pages} version on the ${socket} server`, async ({ browser }) => {
    const owner = await shared(browser, true)
    const at = await balancer({ pages, socket, leave: socket })
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' })
    const page = await context.newPage()
    await opened(page, `${at.origin}/canvas/${owner.key}`)
    expect(typeof (await call(page, 'creativeSlates.createGuest', owner.key)).token).toBe('string')
    await Promise.all([owner.context, context].map((one) => one.close()))
    await at.close()
  })
}

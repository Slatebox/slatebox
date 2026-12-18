// A public slate of a browser spec's own, on a local app or staging, so the spec needs no hand-made data: a disposable
// account (the reserved .invalid domain) copies a library slate and opens it to anyone, through the methods the app's own
// pages call (library.fork, slateAccess.configureLink). remove() deletes the account, and the slate with it, and throws
// unless users.delete answered true (spec-cleanup.mjs).
//
// standInArchitecture(context, …) lets such a slate show the Living architecture viewer bar. The bar needs a recipe run
// on a repository through the Slatebox GitHub App, which a person installs signed in to GitHub: no disposable account can
// get there. So the slate, the pages, the accounts and everything else at the foot of the screen are the server's, and
// the recipe's one answer is stood in for, as the server would give it, by the app's own functions:
//   - architecturePublic.view for this slate, on the page's own DDP socket (viewerBarAnswer);
//   - for someone signed out, the bar the server paints into the page's HTML (archBarShellHtml).
// What is not covered that way: that the server picks the right slates (scripts/architecture-public.test.mjs) and puts
// the bar in its own HTML (scripts/arch-bar-shell.test.mjs).
import { randomBytes } from 'node:crypto'
import { viewerBarAnswer } from '../web/app/imports/api/common/architecture-public.mjs'
import { archBarShellHtml } from '../web/app/server/first-load/arch-bar-shell.mjs'
import { deleteAccountOn } from './spec-cleanup.mjs'

// a drawn diagram of plain notes, as an architecture slate is (a smart board has its own bar at the canvas's foot)
const DIAGRAM = 'builtin-slate-threat-model-data-flow-diagram'
// the pages an account was made on: each owes a deletion
const owed = new WeakSet()

/** Sign up a disposable account on `page` (its team too, with `team`). */
export async function signUpDisposable(page, origin, name, { team = null } = {}) {
  // not /login: it leaves for the app by itself once someone is signed in, and cuts off the page the spec opens next
  await page.goto(`${origin}/library?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.status().connected && window.Accounts), null, { timeout: 90000 })
  await page.evaluate((account) => new Promise((resolve, reject) => window.Accounts.createUser(account, (error) => (error ? reject(new Error(error.reason || error.message)) : resolve()))),
    { email: `${name}-${randomBytes(6).toString('hex')}@slatebox.invalid`, password: randomBytes(20).toString('hex'), profile: { firstName: 'Probe', lastName: 'Cards' } })
  owed.add(page)
  await page.waitForFunction(() => Boolean(window.Meteor.userId()), null, { timeout: 30000 })
  if (team) await page.evaluate((named) => window.Meteor.callAsync('organizations.create', { name: named }), team)
}

/**
 * Delete the account signUpDisposable made on `page`, its teams first; throws unless the server said it is gone. It leaves
 * the page first: a canvas still loading, or loading again, would take the answer away with it.
 */
export async function removeDisposable(page) {
  if (!owed.has(page)) return // the sign-up itself failed: the test says why
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await page.goto(`${new URL(page.url()).origin}/library?probe=1`)
  await page.waitForFunction(() => Boolean(window.Meteor?.status().connected && window.Meteor.userId()), null, { timeout: 90000 })
  const done = await deleteAccountOn(page)
  if (done?.deleted !== true) throw new Error(`a disposable account was left behind: ${JSON.stringify(done)}`)
  owed.delete(page)
}

/** Run `check` with `page` signed in to a disposable account, then delete the account. A failure of either is thrown, both when both fail. */
export async function asDisposable(page, origin, name, options, check) {
  let failed = null
  try {
    await signUpDisposable(page, origin, name, options)
    await check()
  } catch (error) { failed = error }
  try { await removeDisposable(page) } catch (error) {
    if (!failed) throw error
    failed.message += `\nand ${error.message}`
  }
  if (failed) throw failed
}

/** → { shareId, remove() }: a slate with notes on it that anyone opens to view. */
export async function makePublicSlate(browser, origin, name = 'publicslate') {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  const page = await context.newPage()
  const remove = async () => {
    try { await removeDisposable(page) } finally { await context.close() }
  }
  try {
    await signUpDisposable(page, origin, name)
    const shareId = await page.evaluate(async (itemId) => (await window.Meteor.callAsync('library.fork', { itemId })).shareId, DIAGRAM)
    await page.goto(`${origin}/canvas/${shareId}?probe=1`)
    await page.waitForFunction(() => Boolean(window.slate?.v2?.options?.id && window.slate.v2.nodes.allNodes.length), null, { timeout: 90000 })
    await page.evaluate(() => window.Meteor.callAsync('slateAccess.configureLink', { slateId: window.slate.v2.options.id, type: 'public', permission: 'READ' }))
    // the owner leaves the slate, so a visitor finds nobody else on it
    await page.goto(`${origin}/library?probe=1`)
    await page.waitForFunction(() => Boolean(window.Meteor?.status().connected && window.Meteor.userId()), null, { timeout: 90000 })
    return { shareId, remove }
  } catch (error) {
    await remove().catch((left) => { error.message += `\n${left.message}` })
    throw error
  }
}

// One DDP message as the browser sends it: SockJS's JSON list of strings, or Meteor's plain websocket's one string.
const unframe = (data) => {
  try {
    const value = JSON.parse(data)
    return Array.isArray(value) ? { sockjs: true, messages: value.map((text) => JSON.parse(text)) } : { sockjs: false, messages: [value] }
  } catch {
    return null
  }
}

/** The recipe's answer for `shareId` in every page of `context`; `member`: signed in, in another team than the slate's. */
export async function standInArchitecture(context, origin, { shareId, repo, member = false }) {
  const answer = member
    ? viewerBarAnswer({ repo, org: { id: 'stand-in', name: 'Probe architecture' }, user: { orgId: 'another' }, join: 'other-team' })
    : viewerBarAnswer({ repo })
  const { host } = new URL(origin)
  await context.routeWebSocket((url) => url.host === host && /\/websocket$/.test(url.pathname), (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((data) => {
      const framed = unframe(data)
      const mine = (framed?.messages || []).filter((m) => m.msg === 'method' && m.method === 'architecturePublic.view' && m.params?.[0] === shareId)
      if (!mine.length) { server.send(data); return }
      const say = (message) => { const text = JSON.stringify(message); ws.send(framed.sockjs ? `a${JSON.stringify([text])}` : text) }
      for (const { id } of mine) { say({ msg: 'result', id, result: answer }); say({ msg: 'updated', methods: [id] }) }
      for (const rest of framed.messages.filter((m) => !mine.includes(m))) { const text = JSON.stringify(rest); server.send(framed.sockjs ? JSON.stringify([text]) : text) }
    })
  })
  await context.route((url) => url.host === host && url.pathname === `/canvas/${shareId}`, async (route) => {
    if (route.request().resourceType() !== 'document') { await route.continue(); return }
    const response = await route.fetch()
    const html = await response.text()
    const at = html.lastIndexOf('</body>')
    if (at < 0) throw new Error('the canvas page has no </body> to put the bar before')
    await route.fulfill({ response, body: html.slice(0, at) + archBarShellHtml({ shareId, repo }) + html.slice(at) })
  })
}

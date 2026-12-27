// Deleting a team, in a browser (2026-12-24): what its owner sees, at 1440 and 390.
//   - signed in through the team's own single sign-on, with a second tab and a phone open: the page that deleted it says so
//     and how to sign in, then is signed out; the other tab and the phone say the same at their next sign-in, not a bare
//     sign-out;
//   - the delete window, for each kind of person: their password, nothing but the emailed link (or the administrator), and
//     another team's required single sign-on;
//   - the sign-in web routes with the deleted connection, called for real, and the words the sign-in page shows for them.
// The team's provider is played with a signing key made for the run (fixtures/sso/fake-saml-idp.mjs). Disposable accounts on
// .invalid addresses; a local app only, with its own database:
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:5047 SLATEBOX_LIVE_MONGO_URL=mongodb://… npx playwright test team-delete-walk.spec.mjs
// SLATEBOX_SHOTS=<folder> keeps the pictures.
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { inflateRawSync } from 'node:zlib'
import { expect, test } from '@playwright/test'
import { closeAll, connect, registeredUser } from './ddp-client.mjs'
import { leaveUpdate } from '../web/app/server/teams/memberships.mjs'
import { endTeamSignOn, rememberTeam } from '../web/app/server/teams/leave-traces.mjs'
import { findDriver } from './rooms-mongo.mjs'
import { b64, makeSigner, responseXml, signAssertion } from './fixtures/sso/fake-saml-idp.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || ''
const MONGO = process.env.SLATEBOX_LIVE_MONGO_URL || ''
const SHOTS = process.env.SLATEBOX_SHOTS || ''
process.env.SLATEBOX_APP_URL ||= ORIGIN
test.skip(!ORIGIN || !MONGO || new URL(ORIGIN).hostname !== '127.0.0.1', 'NOT RUN: a local app and its own database only')
test.use({ ...(process.env.SLATEBOX_CHROMIUM && { launchOptions: { executablePath: process.env.SLATEBOX_CHROMIUM } }) })
test.setTimeout(180000)
// one after the other, each with an owner of its own: a red case doesn't keep the others from running
test.describe.configure({ mode: 'default' })

const run = randomBytes(3).toString('hex')
const WIDE = { width: 1440, height: 900 }
const PHONE = { width: 390, height: 844 }
let mongo, db, idp
const membership = (orgId, owner = false) => ({ orgId, owner, joinedAt: new Date(), via: owner ? 'create' : 'invite' })
// (a window that is still fading in is shown as it ends up)
const shot = (page, name) => (SHOTS ? page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false, animations: 'disabled' }) : null)

test.beforeAll(async () => {
  const { MongoClient } = createRequire(import.meta.url)(findDriver())
  mongo = await new MongoClient(MONGO).connect()
  db = mongo.db()
  idp = await makeSigner()
})
test.afterAll(async () => { closeAll(); await mongo?.close() })

/** An owner of a team with its own connection (SAML, for its domain), with their password. */
async function ownerWithSignOn(label, { requireElsewhere = false } = {}) {
  const domain = `${label}-${run}.invalid`, email = `${label}@${domain}`
  const person = await registeredUser(label)
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { emails: [{ address: email, verified: true }] } })
  const orgId = await person.call('organizations.create', { name: `${label} team ${run}`, createdByUserId: person.userId })
  const teams = [membership(orgId, true)]
  if (requireElsewhere) {
    // another team of theirs requires its own single sign-on for their address once this one's is gone
    const other = `other-${label}-${run}`
    await db.collection('organizations').insertOne({ _id: other, name: `Harbor ${run}`, createdByUserId: 'nobody' })
    teams.push(membership(other))
    await db.collection('ssoConnections').insertOne(samlConnection(`${label}req${run}`, other, `harbor-${run}.invalid`, { requireSso: true }))
    await db.collection('users').updateOne({ _id: person.userId }, { $push: { emails: { address: `${label}@harbor-${run}.invalid`, verified: true } } })
    await db.collection('ssoDomainClaims').insertOne({ _id: `harbor-${run}.invalid`, connectionId: `${label}req${run}`, orgId: other })
  }
  await db.collection('users').updateOne({ _id: person.userId }, { $set: { orgId, isOrgOwner: true, teams } })
  // connection ids are letters and digits (the SAML routes take no other)
  const connection = samlConnection(`${label}${run}`, orgId, domain)
  await db.collection('ssoConnections').insertOne(connection)
  await db.collection('ssoDomainClaims').insertOne({ _id: domain, connectionId: connection._id, orgId })
  return { person, orgId, email, connection, teamName: `${label} team ${run}` }
}

function samlConnection(_id, orgId, domain, policy = {}) {
  return {
    _id, orgId, protocol: 'saml', preset: 'saml', label: `${domain} sign-on`, enabled: true,
    saml: { idpEntityId: `https://idp.${domain}/entity`, ssoUrl: `https://idp.${domain}/sso`, certs: [idp.cert] },
    domains: [{ domain, verifiedAt: new Date(), checkedAt: new Date() }],
    policy: { requireSso: false, breakGlass: [], joinRule: 'member', sessionHours: 24, signOutOfIdp: false, ...policy }, createdAt: new Date(),
  }
}

/** The company's sign-on up to the address the browser is sent to with its ticket (or where it is sent instead). */
async function signOnAnswer(connection, { nameId, email, verifier }) {
  const started = await fetch(`${ORIGIN}/sso/start?${new URLSearchParams({ c: connection._id, next: '/', verifier })}`, { redirect: 'manual' })
  const asked = new URL(started.headers.get('location'), ORIGIN).searchParams.get('SAMLRequest')
  if (!asked) return { location: started.headers.get('location') }
  const inResponseTo = /ID="([^"]+)"/.exec(inflateRawSync(Buffer.from(asked, 'base64')).toString())[1]
  const spEntityId = `${ORIGIN}/sso/saml/${connection._id}`
  const xml = signAssertion(responseXml({ idpEntityId: connection.saml.idpEntityId, spEntityId, acsUrl: `${spEntityId}/acs`, inResponseTo, nameId, email }), idp)
  const answered = await fetch(`${spEntityId}/acs`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ SAMLResponse: b64(xml) }) })
  return { location: answered.headers.get('location') || '' }
}

/** A browser tab signed in through the team's sign-on, as its page does it (the verifier is the tab's own). */
async function signOnIn(page, owner, as = { nameId: `${owner.person.userId}-sub`, email: owner.email }) {
  await page.goto(`${ORIGIN}/login`)
  const verifier = randomBytes(33).toString('base64url')
  await page.evaluate((v) => window.sessionStorage.setItem('slatebox.sso.verifier', v), verifier)
  const { location } = await signOnAnswer(owner.connection, { ...as, verifier })
  expect(location, 'the sign-on answers with a ticket').toContain('ticket=')
  await page.goto(new URL(location, ORIGIN).href)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.()), null, { timeout: 60000 })
}

/** A tab signed in with the person's own session (their password's), put where Meteor keeps it. */
async function signedInWithToken(page, client) {
  await page.goto(`${ORIGIN}/login`)
  await page.evaluate(({ id, token }) => {
    window.localStorage.setItem('Meteor.loginToken', token)
    window.localStorage.setItem('Meteor.loginTokenExpires', new Date(Date.now() + 864e5).toString())
    window.localStorage.setItem('Meteor.userId', id)
  }, { id: client.userId, token: client.token })
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.()), null, { timeout: 60000 })
}

/** These words in the app's message at the top. One that stays has its Close beside them, so they are not all of its text. */
const messageSays = (page, words) => page.locator('#sbGlobalMessage').getByText(words)
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** The sentence the server's rules give for this owner afterwards (imports/api/common/sign-in-after.mjs), from what they have. */
async function waysOf(owner) {
  const user = await db.collection('users').findOne({ _id: owner.person.userId })
  const passkey = await db.collection('passkeys').countDocuments({ userId: owner.person.userId })
  const own = [(user.services?.password?.bcrypt || user.services?.password?.argon2) && 'your password', passkey && 'a passkey', 'a link sent to your email address'].filter(Boolean)
  return `Afterwards, sign in with ${own.length < 2 ? own.join('') : `${own.slice(0, -1).join(', ')} or ${own.at(-1)}`}.`
}

/** Someone signed in through the team's sign-on, then out of the team as a removal leaves them; their session stays. */
async function formerMember(page, owner) {
  await signOnIn(page, owner, { nameId: `colleague-${run}-sub`, email: `colleague@${owner.email.split('@')[1]}` })
  const userId = await page.evaluate(() => window.Meteor.userId())
  const users = db.collection('users')
  const joined = await users.findOne({ _id: userId })
  expect(joined.orgId === owner.orgId || Boolean(joined.teams?.some((t) => t.orgId === owner.orgId)), 'joined through the sign-on').toBe(true)
  // teams/store.js leftTeam, then the membership (teams/memberships.mjs leaveUpdate), as outOfTeam does them
  await endTeamSignOn({ users, ssoConnections: db.collection('ssoConnections') }, { userId, orgId: owner.orgId })
  await rememberTeam({ users }, { userId, orgId: owner.orgId })
  const { modifier } = leaveUpdate(joined, owner.orgId)
  await users.updateOne({ _id: userId }, modifier)
  const after = await users.findOne({ _id: userId })
  expect(after.orgId ?? null, 'out of the team').not.toBe(owner.orgId)
  expect(after.services?.resume?.loginTokens?.some((t) => t.ssoConnectionId === owner.connection._id), 'their session').toBe(true)
  await page.goto(`${ORIGIN}/`)
  await page.waitForFunction(() => Boolean(window.Meteor?.userId?.()), null, { timeout: 60000 })
  expect(await page.evaluate(() => window.Meteor.userId()), 'still signed in').toBe(userId)
  return userId
}

/** The deleting tab's own answer, still there a while later (a later reload would have replaced it). */
async function answerStays(page, ways) {
  const answer = page.getByText(new RegExp(`The team and your slates in it are removed\\..*${escape(ways)}`))
  await expect(answer).toBeVisible({ timeout: 8000 })
  const at = page.url()
  await page.waitForTimeout(7000)
  await expect(answer).toBeVisible()
  expect(page.url(), 'no reload took it away').toBe(at)
  await expect(page.getByText(/was deleted, and its single sign-on with it/)).toHaveCount(0)
}

// on the sign-in page itself, ready to use: never a page that keeps loading
async function onSignInPage(page) {
  await expect(page).toHaveURL(new RegExp(`^${escape(ORIGIN)}/login(\\?.*)?$`), { timeout: 30000 })
  await expect(page.getByLabel('Email address')).toBeVisible({ timeout: 15000 })
}

async function openDeleteWindow(page) {
  await page.goto(`${ORIGIN}/team/settings?section=danger`)
  await page.locator('[data-team-delete-open]').click({ timeout: 60000 })
  return page.locator('[role="dialog"]')
}

/**
 * Holds this team's deletion on its way: it removes the views of the team's slates, and a write to one of them waits for as
 * long as this has it (Mongo ends an open transaction after 60 s by itself). The team's own row and the person's stay free,
 * so the server can go on saying that it is deleting the team, and the page can sign in again.
 */
async function holdDeletion(orgId) {
  const _id = `held-${orgId}`, views = db.collection('guestViews')
  await views.insertOne({ _id, slateId: _id, slateOrgId: orgId, visitorKey: _id })
  const session = mongo.startSession()
  session.startTransaction()
  await views.updateOne({ _id }, { $set: { heldByWalk: true } }, { session })
  return {
    saysDeleting: async () => (await db.collection('organizations').findOne({ _id: orgId }))?.deletingAt instanceof Date,
    letGo: async () => { await session.abortTransaction().catch(() => null); await session.endSession() },
  }
}

// the deleting tab's connection log is written when the test ends, passed or failed
let writeHeard = null
test.afterEach(async () => { await writeHeard?.(); writeHeard = null })

test('signed in through the team\'s own sign-on, with a second tab and a phone: each hears the team is gone and how to sign in', async ({ browser }) => {
  const owner = await ownerWithSignOn('walk')
  const wide = await browser.newContext({ viewport: WIDE })
  const first = await wide.newPage()
  // with pictures kept: what the deleting tab's connection said and heard, in order (methods, results, sign-ins, closes)
  const heard = []
  if (SHOTS) {
    const keep = (way) => (frame) => { const text = String(frame.payload || ''); if (/"msg\\?":\\?"(method|result|connected|failed|updated)|login|logout|resume|collection\\?":\\?"users/.test(text)) heard.push(`${Date.now()} ${way} ${text.replace(/"(resume|token|hashedToken)\\?":\\?"[^"\\]+/g, '"$1":"…').slice(0, 400)}`) }
    first.on('websocket', (ws) => { heard.push(`${Date.now()} open ${ws.url()}`); ws.on('framesent', keep('>')); ws.on('framereceived', keep('<')); ws.on('close', () => heard.push(`${Date.now()} close`)) })
    first.on('console', (m) => heard.push(`${Date.now()} console ${m.type()} ${m.text().slice(0, 240)}`))
    // why the page leaves: who takes the sign-in token away (with the stack), and the page going (to tell a sign-out from a team reload)
    await first.addInitScript(() => {
      const say = (what) => console.log(`walk-why ${what} ${(new Error().stack || '').split('\n').slice(2, 9).map((line) => line.trim()).join(' < ')}`)
      for (const name of ['removeItem', 'setItem']) {
        const was = Storage.prototype[name]
        Storage.prototype[name] = function (key, ...rest) { if (/loginToken|afterReload/i.test(String(key))) say(`${name} ${key}`); return was.call(this, key, ...rest) }
      }
      const reload = Location.prototype.reload
      try { Location.prototype.reload = function () { say('location.reload'); return reload.call(this) } } catch { /* fixed in this browser */ }
      addEventListener('beforeunload', () => say('beforeunload'))
    })
    first.on('framenavigated', (frame) => { if (frame === first.mainFrame()) heard.push(`${Date.now()} page ${frame.url()}`) })
  }
  writeHeard = async () => { if (SHOTS) (await import('node:fs')).writeFileSync(`${SHOTS}/first-tab-ddp.txt`, heard.join('\n')) }
  await signOnIn(first, owner)
  const second = await wide.newPage()
  await second.goto(`${ORIGIN}/`)
  await second.waitForFunction(() => Boolean(window.Meteor?.userId?.()), null, { timeout: 60000 })
  const phoneContext = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true })
  const phone = await phoneContext.newPage()
  await signOnIn(phone, owner)
  // a second person of the team, signed in through its sign-on in a browser of their own, and removed from it since: the
  // scene is set in this walk's own database as the removal leaves an account (methods/team-member-slates.js outOfTeam:
  // leftTeam, then leaveUpdate), with the removal's own code; the session the sign-on made stays open. The way there
  // (preview, remove) is a case of its own, below
  const otherContext = await browser.newContext({ viewport: WIDE })
  const other = await otherContext.newPage()
  const otherId = await formerMember(other, owner)

  // what they have after signing in through it (a password kept or not): the window names exactly that
  const ways = await waysOf(owner)
  const dialog = await openDeleteWindow(first)
  const sentence = dialog.locator('[data-delete-sign-in]')
  await expect(sentence).toHaveText(`You sign in with the team's single sign-on, which ends with it. ${ways}`)
  await shot(first, 'delete-window-1440')
  await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
  await dialog.locator('[data-team-delete-confirm]').click()

  // the page that deleted it: the answer, then signed out, on the next page
  test.info().annotations.push({ type: 'first-tab', description: 'see first-tab-ddp.txt' })
  // signed out, the home address lands on the sign-in page; the answer shows there for 10 seconds
  await first.waitForURL(new RegExp(`^${escape(ORIGIN)}/(login)?(\\?.*)?$`), { timeout: 60000 })
  await answerStays(first, ways)
  await shot(first, 'deleted-this-tab-1440')
  await onSignInPage(first)
  expect(await first.evaluate(() => window.Meteor.userId())).toBeNull()

  // the other tab and the phone: the same words at their next sign-in
  const ended = new RegExp(`was deleted, and its single sign-on with it\\. ${escape(ways)}`)
  await expect(second.getByText(ended)).toBeVisible({ timeout: 60000 })
  await shot(second, 'deleted-second-tab-1440')
  expect(await second.evaluate(() => window.Meteor.userId())).toBeNull()
  await onSignInPage(second)
  await expect(phone.getByText(ended)).toBeVisible({ timeout: 60000 })
  await shot(phone, 'deleted-phone-390')
  expect(await phone.evaluate(() => window.Meteor.userId())).toBeNull()
  await onSignInPage(phone)
  // the second person: the team is gone, in their own words (not the owner's ways; no password of theirs)
  const theirs = other.getByText(/was deleted, and its single sign-on with it\. /)
  await expect(theirs).toBeVisible({ timeout: 60000 })
  await shot(other, 'deleted-second-person-1440')
  expect(await theirs.textContent()).not.toMatch(/your password/)
  expect(await other.evaluate(() => window.Meteor.userId())).toBeNull()
  await onSignInPage(other)

  // the sign-in routes with the deleted connection, for real
  const start = await fetch(`${ORIGIN}/sso/start?${new URLSearchParams({ c: owner.connection._id, next: '/', verifier: randomBytes(33).toString('base64url') })}`, { redirect: 'manual' })
  expect(start.headers.get('location')).toContain('/login?sso=no-connection')
  const acs = await fetch(`${ORIGIN}/sso/saml/${owner.connection._id}/acs`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ SAMLResponse: b64('<x/>') }) })
  expect([acs.status, await acs.text()]).toEqual([404, 'No such connection.'])
  expect(acs.headers.get('set-cookie')).toBeNull()
  expect(await db.collection('ssoConnections').findOne({ _id: owner.connection._id })).toBeNull()
  const fresh = await browser.newContext({ viewport: PHONE, isMobile: true, hasTouch: true })
  const page = await fresh.newPage()
  await page.goto(`${ORIGIN}${new URL(start.headers.get('location'), ORIGIN).pathname}${new URL(start.headers.get('location'), ORIGIN).search}`)
  await expect(page.getByText('That single sign-on connection is turned off or no longer exists. Ask your administrator.')).toBeVisible({ timeout: 30000 })
  await shot(page, 'sign-in-deleted-connection-390')
  await Promise.all([wide.close(), phoneContext.close(), otherContext.close(), fresh.close()])
})

test('signed in through the team\'s own sign-on, alone: the deleting tab ends on its own full answer', async ({ browser }) => {
  const owner = await ownerWithSignOn('solo')
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  await signOnIn(page, owner)
  const ways = await waysOf(owner)
  const dialog = await openDeleteWindow(page)
  await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
  await dialog.locator('[data-team-delete-confirm]').click()
  await page.waitForURL(new RegExp(`^${escape(ORIGIN)}/(login)?(\\?.*)?$`), { timeout: 60000 })
  await answerStays(page, ways)
  await shot(page, 'deleted-alone-1440')
  expect(await page.evaluate(() => window.Meteor.userId())).toBeNull()
  await context.close()
})

test('the connection drops right after the delete is sent: the page claims nothing, and signed in again it says what is true', async ({ browser }) => {
  const owner = await ownerWithSignOn('drop')
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  // the page's connection, through the walk: once armed, it drops right after the delete leaves for the server
  let armed = false, dropped = false
  await page.routeWebSocket(/\/websocket$/, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((message) => {
      server.send(message)
      if (armed && !dropped && String(message).includes('organizations.delete')) { dropped = true; ws.close({ code: 4000, reason: 'walk: dropped' }); server.close() }
    })
    server.onMessage((message) => ws.send(message))
  })
  await signOnIn(page, owner)
  const dialog = await openDeleteWindow(page)
  await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
  armed = true
  await dialog.locator('[data-team-delete-confirm]').click()
  await expect.poll(() => dropped, { timeout: 15000 }).toBe(true)
  // its answer never came: no "removed" from it, ever
  const removed = page.getByText(/The team and your slates in it are removed/)
  // the team went on the server all the same, and the session the team's sign-on made with it: the next sign-in says so
  await expect.poll(async () => db.collection('organizations').countDocuments({ _id: owner.orgId }), { timeout: 60000 }).toBe(0)
  await expect(page.getByText(/was deleted, and its single sign-on with it/)).toBeVisible({ timeout: 60000 })
  await onSignInPage(page)
  await shot(page, 'dropped-then-signed-out-1440')
  await expect(removed).toHaveCount(0)
  // signed in again (their password): what is true, once
  await page.evaluate(([email, password]) => new Promise((done, fail) => window.Meteor.loginWithPassword(email, password, (error) => (error ? fail(error) : done()))), [owner.email, owner.person.password])
  await expect(page.getByText(new RegExp(`^${escape(owner.teamName)} was deleted\\.$`))).toBeVisible({ timeout: 30000 })
  await shot(page, 'dropped-signed-in-again-1440')
  await expect(removed).toHaveCount(0)
  await context.close()
})

test('signed in with a password, the connection drops and the server is slow: never "not deleted"; "was deleted" once it is', async ({ browser }) => {
  const owner = await ownerWithSignOn('slow')
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  // anything this tab ever says, kept across its loads: "not deleted" must never be among it
  await page.addInitScript(() => {
    const look = () => { if (/was not deleted/.test(document.body?.innerText || '')) sessionStorage.setItem('walk.sawNotDeleted', '1') }
    addEventListener('DOMContentLoaded', () => { new MutationObserver(look).observe(document.body, { subtree: true, childList: true, characterData: true }) })
  })
  let armed = false, dropped = false
  await page.routeWebSocket(/\/websocket$/, (ws) => {
    const server = ws.connectToServer()
    ws.onMessage((message) => {
      server.send(message)
      if (armed && !dropped && String(message).includes('organizations.delete')) { dropped = true; ws.close({ code: 4000, reason: 'walk: dropped' }); server.close() }
    })
    server.onMessage((message) => ws.send(message))
  })
  await page.goto(`${ORIGIN}/login`)
  await page.waitForFunction(() => Boolean(window.Meteor?.loginWithPassword), null, { timeout: 60000 })
  await page.evaluate(([email, password]) => new Promise((done, fail) => window.Meteor.loginWithPassword(email, password, (error) => (error ? fail(error) : done()))), [owner.email, owner.person.password])
  const dialog = await openDeleteWindow(page)
  await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
  // a slow deletion: the team itself goes last
  const held = await holdDeletion(owner.orgId)
  try {
    armed = true
    const loadedAgain = page.waitForEvent('load', { timeout: 40000 })
    await dialog.locator('[data-team-delete-confirm]').click()
    await expect.poll(() => dropped, { timeout: 15000 }).toBe(true)
    // signed in again at once (their password session stays), while the server still deletes: else this proves nothing
    await loadedAgain
    expect(await db.collection('organizations').countDocuments({ _id: owner.orgId }), 'the team was still there when the page loaded again').toBe(1)
    // the page asks every 3 seconds: for three of those it says nothing of the kind
    await page.waitForTimeout(10000)
    expect(await db.collection('organizations').countDocuments({ _id: owner.orgId }), 'the server still waited').toBe(1)
    expect(await held.saysDeleting(), 'and says so').toBe(true)
    expect(await page.evaluate(() => sessionStorage.getItem('walk.sawNotDeleted'))).toBeNull()
    // and says that it is being deleted, never that it was
    await expect(messageSays(page, `Deleting ${owner.teamName}…`)).toBeVisible()
    await expect(page.getByText(`${owner.teamName} was deleted.`, { exact: true })).toHaveCount(0)
    await shot(page, 'dropped-slow-deleting-1440')
  } finally {
    await held.letGo()
  }
  const deleted = page.getByText(new RegExp(`^${escape(owner.teamName)} was deleted\\.$`))
  await expect(deleted).toBeVisible({ timeout: 90000 })
  expect(await db.collection('organizations').countDocuments({ _id: owner.orgId }), 'gone by then').toBe(0)
  await shot(page, 'dropped-slow-password-1440')
  expect(await page.evaluate(() => sessionStorage.getItem('walk.sawNotDeleted'))).toBeNull()
  expect(await page.evaluate(() => window.Meteor.userId())).toBe(owner.person.userId)
  await context.close()
})

for (const [viewport, name] of [[WIDE, '1440'], [PHONE, '390']]) {
  test(`the page says "Deleting" until the server is done, also when it is loaded again meanwhile, at ${name}`, async ({ browser }) => {
    const owner = await ownerWithSignOn(`again${name}`)
    const context = await browser.newContext({ viewport, ...(viewport === PHONE && { isMobile: true, hasTouch: true }) })
    const page = await context.newPage()
    await page.clock.install()
    await page.goto(`${ORIGIN}/login`)
    await page.waitForFunction(() => Boolean(window.Meteor?.loginWithPassword), null, { timeout: 60000 })
    await page.evaluate(([email, password]) => new Promise((done, fail) => window.Meteor.loginWithPassword(email, password, (error) => (error ? fail(error) : done()))), [owner.email, owner.person.password])
    const dialog = await openDeleteWindow(page)
    await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
    const deleting = messageSays(page, `Deleting ${owner.teamName}…`)
    const deleted = page.getByText(`${owner.teamName} was deleted.`, { exact: true })
    const teams = () => db.collection('organizations').countDocuments({ _id: owner.orgId })
    const held = await holdDeletion(owner.orgId)
    try {
      await dialog.locator('[data-team-delete-confirm]').click()
      await expect(dialog.getByText(`Deleting ${owner.teamName}…`, { exact: true })).toBeVisible({ timeout: 15000 })
      await shot(page, `deleting-window-${name}`)
      await expect.poll(held.saysDeleting, { timeout: 15000 }).toBe(true)
      await page.reload()
      await expect(deleting).toBeVisible({ timeout: 30000 })
      // past the page's own minute it goes on, because the server says that it is still at it
      await page.clock.fastForward(70000)
      await page.waitForTimeout(8000)
      await expect(deleting).toBeVisible()
      await expect(page.getByText(/is still there\. If it does not go/)).toHaveCount(0)
      await expect(deleted).toHaveCount(0)
      expect(await held.saysDeleting(), 'the server says so in the database').toBe(true)
      expect(await teams(), 'the server still waited').toBe(1)
      await shot(page, `deleting-loaded-again-${name}`)
      // a second press meanwhile: Team settings offers none, and one sent all the same changes nothing
      await page.goto(`${ORIGIN}/team/settings?section=danger`)
      const zone = page.locator('[data-testid="danger-zone"]')
      await expect(zone).toHaveAttribute('data-delete-state', 'deleting', { timeout: 30000 })
      await expect(zone.locator('[data-team-delete-open]')).toHaveCount(0)
      await shot(page, `deleting-team-settings-${name}`)
      const second = await page.evaluate((orgId) => window.Meteor.callAsync('organizations.deleteTeam', orgId), owner.orgId)
      expect([second.success, second.follow]).toEqual([false, true])
      expect(await held.saysDeleting(), 'the first is still at it, and still says so').toBe(true)
      expect(await teams()).toBe(1)
    } finally {
      await held.letGo()
    }
    await expect(deleted).toBeVisible({ timeout: 90000 })
    expect(await teams(), 'gone by then').toBe(0)
    await expect(deleting).toHaveCount(0)
    await shot(page, `deleted-after-loading-again-${name}`)
    expect(await page.evaluate(() => window.Meteor.userId())).toBe(owner.person.userId)
    await context.close()
  })
}

for (const [viewport, name] of [[WIDE, '1440'], [PHONE, '390']]) {
  test(`a deletion that stopped part way is said when its owner comes back, and deleting again finishes it, at ${name}`, async ({ browser }) => {
    const owner = await ownerWithSignOn(`half${name}`)
    // as a server that stopped leaves the team: begun, and no server at it
    await db.collection('organizations').updateOne({ _id: owner.orgId }, { $set: { deletionBegunAt: new Date(Date.now() - 3600000), deletingAt: new Date(Date.now() - 3600000) } })
    const context = await browser.newContext({ viewport, ...(viewport === PHONE && { isMobile: true, hasTouch: true }) })
    const page = await context.newPage()
    await page.goto(`${ORIGIN}/signin`)
    await page.waitForFunction(() => Boolean(window.Meteor?.loginWithPassword), null, { timeout: 60000 })
    await page.evaluate(([email, password]) => new Promise((done, fail) => window.Meteor.loginWithPassword(email, password, (error) => (error ? fail(error) : done()))), [owner.email, owner.person.password])
    const said = messageSays(page, `Deleting ${owner.teamName} was not finished, and part of it may be gone already. To finish, open Team settings and delete it again.`)
    await page.goto(`${ORIGIN}/`) // My slates, where they land
    await expect(said).toBeVisible({ timeout: 30000 })
    await shot(page, `deletion-not-finished-${name}`)
    const dialog = await openDeleteWindow(page)
    await expect(page.locator('[data-testid="danger-zone"]')).toContainText(`Deleting ${owner.teamName} was not finished, and part of it may be gone already. Delete it again to finish.`)
    await shot(page, `deletion-not-finished-window-${name}`)
    await dialog.locator('[data-testid="delete-team-typed"]').fill(owner.teamName)
    await dialog.locator('[data-team-delete-confirm]').click()
    await expect.poll(() => db.collection('organizations').countDocuments({ _id: owner.orgId }), { timeout: 60000 }).toBe(0)
    await context.close()
  })
}

for (const [kind, setUp, words] of [
  ['who kept a password', null, /^You sign in with the team's single sign-on, which ends with it\. Afterwards, sign in with your password(?: or a link sent to your email address)?\.$/],
  ['with nothing but their address', async (owner) => {
    await db.collection('users').updateOne({ _id: owner.person.userId }, { $unset: { 'services.password': '', 'services.google': '' } })
    await db.collection('passkeys').deleteMany({ userId: owner.person.userId })
  }, /^You sign in with the team's single sign-on, which ends with it\. Afterwards, (?:sign in with a link sent to your email address\.|you have no other way to sign in here: ask this server's administrator before you delete it\.)$/],
  ['whose address another team requires its own sign-on for', 'elsewhere', /^You sign in with the team's single sign-on, which ends with it\. Afterwards, sign in with the single sign-on of Harbor \w+, which your address requires\.$/],
]) {
  test(`the delete window names only the ways in that work afterwards: someone ${kind}`, async ({ browser }) => {
    const owner = await ownerWithSignOn(`k${kind.length}`, { requireElsewhere: setUp === 'elsewhere' })
    if (setUp === null) await db.collection('users').updateOne({ _id: owner.person.userId }, { $set: { 'services.password.bcrypt': 'kept-for-the-walk' } })
    for (const [viewport, name] of [[WIDE, '1440'], [PHONE, '390']]) {
      const context = await browser.newContext({ viewport, ...(viewport === PHONE && { isMobile: true, hasTouch: true }) })
      const page = await context.newPage()
      await signOnIn(page, owner)
      if (typeof setUp === 'function') await setUp(owner)
      const dialog = await openDeleteWindow(page)
      await expect(dialog.locator('[data-delete-sign-in]')).toHaveText(words)
      await shot(page, `delete-window-${kind.split(' ').slice(-1)[0]}-${name}`)
      await context.close()
    }
  })
}

test('the class link of a class whose team was deleted says so, at 1440 and 390', async ({ browser }) => {
  const classOf = async (label, namesText) => {
    const teacher = await registeredUser(label)
    const made = await teacher.call('classes.create', { name: `Walk class ${run}`, namesText, ages: '13+' })
    expect(made.link).toContain('/c/')
    const row = await db.collection('rosterClasses').findOne({ _id: made.classId })
    await db.collection('users').updateOne({ _id: teacher.userId }, { $set: { orgId: row.orgId } })
    return { teacher, made, row }
  }
  // a typed name has its account and its place in the team at once: a class with students keeps its team
  const full = await classOf('walk-teacher-full', 'Ava Ng\nSam Ortiz')
  const refused = await full.teacher.call('organizations.deleteTeam', full.row.orgId)
  expect(refused.success).toBe(false)
  expect(refused.reason).toContain('You still have 2 team members')
  expect(await db.collection('organizations').countDocuments({ _id: full.row.orgId })).toBe(1)
  // a class with nobody in it: its team goes
  const { teacher, made, row } = await classOf('walk-teacher', '')
  const answer = await teacher.call('organizations.deleteTeam', row.orgId)
  expect(answer.success, answer.reason).toBe(true)
  const accounts = await db.collection('users').countDocuments({})
  for (const [viewport, name] of [[WIDE, '1440'], [PHONE, '390']]) {
    const context = await browser.newContext({ viewport, ...(viewport === PHONE && { isMobile: true, hasTouch: true }) })
    const page = await context.newPage()
    await page.goto(new URL(made.link, ORIGIN).href)
    await expect(page.getByText('That class code does not work. Check it with your teacher.')).toBeVisible({ timeout: 30000 })
    await shot(page, `class-link-team-gone-${name}`)
    await context.close()
  }
  expect(await db.collection('users').countDocuments({})).toBe(accounts)
})

test('the way there: the owner removes someone who signed in through the team\'s sign-on; their account stays', async ({ browser }) => {
  const owner = await ownerWithSignOn('away')
  const context = await browser.newContext({ viewport: WIDE })
  const page = await context.newPage()
  await signOnIn(page, owner, { nameId: `colleague-${run}-away`, email: `colleague@${owner.email.split('@')[1]}` })
  const memberId = await page.evaluate(() => window.Meteor.userId())
  // as the team page's window does it: what removing them does, then the removal with what it showed
  const ownerNow = await connect()
  await ownerNow.login(owner.email, owner.person.password)
  const preview = await ownerNow.call('organizations.removalPreview', memberId, owner.orgId)
  expect(preview.account, 'their account stays').toBe('kept')
  await ownerNow.call('organizations.removeMember', memberId, { teamId: owner.orgId, slateCount: preview.slateCount, account: preview.account, projectCount: preview.projects?.length ?? 0 })
  const after = await db.collection('users').findOne({ _id: memberId })
  expect(after, 'the account stays').toBeTruthy()
  expect(after.orgId ?? null).not.toBe(owner.orgId)
  expect(after.services?.sso, 'no longer linked to the team\'s sign-on').toBeUndefined()
  expect(after.services?.resume?.loginTokens?.some((t) => t.ssoConnectionId === owner.connection._id), 'their session').toBe(true)
  await context.close()
})

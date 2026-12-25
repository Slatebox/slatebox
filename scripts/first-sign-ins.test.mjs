// Two first sign-ins of one person at the same moment (two tabs), by a provider and by a company's sign-in: both sign in,
// to the same account (web/app/server/common/once-more.mjs). The real social-signin and sso code over the in-memory
// database; the account insert refuses a taken address as Accounts does.
// Run: node --import ./scripts/one-engine.mjs --test scripts/first-sign-ins.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { randomBytes } from 'node:crypto'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor, packages } from './meteor-stubs.mjs'
import { fakeIdp } from './fixtures/sso/fake-idp.mjs'
import { accountTaken, onceMoreIfTaken } from '../web/app/server/common/once-more.mjs'

const { db } = meteor
const { Accounts } = packages['accounts-base']
const { Meteor } = packages.meteor
const { Random } = packages.random
const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
process.env.SLATEBOX_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64')

// ---- as accounts-base: the hooks, then the insert, with one account to an address and to a provider's id
let inserts = 0
let meanwhile = null
let writes = Promise.resolve()
const taken = (reason) => new Meteor.Error(403, reason)
Accounts.insertUserDoc = async (options, doc) => {
  const user = { createdAt: new Date(), _id: Random.id(), ...doc }
  const address = user.emails?.[0]?.address ?? Object.values(user.services)[0].email
  // everyone who asks at this moment has looked before anyone writes
  await meanwhile?.()
  inserts += 1
  // one write after the other, as the unique index has it: the second is refused once the first is there
  const write = writes.then(async () => {
    if (await db.users.findOne({ 'emails.address': address })) throw taken('Email already exists.')
    await db.users.insertOne({ ...user, emails: [{ address, verified: true }] })
    return user._id
  })
  writes = write.catch(() => {})
  return write
}
let finds = []
Accounts.setAdditionalFindUserOnExternalLogin = (fn) => { finds = [fn] }
let befores = []
Accounts.beforeExternalLogin = (fn) => { befores = [fn] }
Accounts.updateOrCreateUserFromExternalService = async function signIn(serviceName, serviceData, options) {
  let user = await db.users.findOne({ [`services.${serviceName}.id`]: serviceData.id })
  if (!user) user = await finds[0]({ serviceName, serviceData, options })
  await befores[0](serviceName, serviceData, user)
  return { type: serviceName, userId: user ? user._id : await Accounts.insertUserDoc(options, { services: { [serviceName]: serviceData } }) }
}

const idp = await fakeIdp({ issuer: 'https://idp.acme.test' })
idp.state.token = async (body) => {
  const [sub, nonce] = Buffer.from(body.get('code'), 'base64url').toString().split('|')
  return { body: { id_token: await idp.sign(idp.claims(nonce, { sub, email: `${sub}@acme.test` })), access_token: 'at', refresh_token: 'rt', token_type: 'Bearer' } }
}
const realFetch = globalThis.fetch
globalThis.fetch = (url, init) => (String(url?.href ?? url?.url ?? url).startsWith(idp.issuer) ? idp.fetch(url, init) : realFetch(url, init))
after(() => { globalThis.fetch = realFetch })
Meteor.settings.public.baseUrl = 'https://app.test'
Meteor.settings.sso = { enabled: true, ...idp.endpoints, clientId: idp.clientId, clientSecret: 'secret', redirectUri: 'https://app.test/sso/callback', stateKey: 'k'.repeat(64), defaultRole: 'none' }

const app = express()
packages.webapp.WebApp.handlers = app
await import('../web/app/server/sso/index.js')
await import('../web/app/server/social-signin/meteor.js')
await meteor.startup('server/sso/index.js')
// the startups include the relay's seat check, which looks every 1.5 s for as long as the server runs: it stops here
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)) })
// the test's own fetches keep their connections open: they go too, or the process never ends
after(() => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve) }))
const base = `http://127.0.0.1:${server.address().port}`

beforeEach(() => { meteor.resetDb(); inserts = 0; meanwhile = null })

/** Waits until `count` have come; one that never comes fails the test in 10 seconds instead of holding it. */
const gather = (count) => {
  let open
  const all = new Promise((ok) => { open = ok })
  let here = 0
  return async () => {
    here += 1
    if (here === count) open()
    if (here > count) return
    let timer
    const late = new Promise((_ok, no) => { timer = setTimeout(() => no(new Error(`${count - here} of ${count} sign-ins never came to the insert`)), 10000) })
    try { await Promise.race([all, late]) } finally { clearTimeout(timer) }
  }
}
// each test has a time of its own, so a sign-in that waits for ever is a red test, not a run that never ends
const LIMIT = { timeout: 30000 }

const google = (id, email = `${id}@gmail.com`) => Accounts.updateOrCreateUserFromExternalService('google', { id, email, verified_email: true, given_name: 'Ana', family_name: 'Lee' }, {})

test('a provider: two first sign-ins at the same moment open one account', LIMIT, async () => {
  meanwhile = gather(2)
  const [a, b] = await Promise.all([google('ana'), google('ana')])
  assert.equal(inserts, 2, 'both were about to make it')
  assert.equal(a.userId, b.userId)
  assert.equal(await db.users.countDocuments({}), 1)
  assert.equal((await google('ana')).userId, a.userId)
})

test('a company\'s sign-in: two first sign-ins at the same moment open one account', LIMIT, async () => {
  meanwhile = gather(2)
  const tab = async () => {
    const start = await realFetch(`${base}/sso/start?${new URLSearchParams({ verifier: 'v'.repeat(43), next: '/' })}`, { redirect: 'manual' })
    const to = new URL(start.headers.get('location'))
    const code = Buffer.from(`ada|${to.searchParams.get('nonce')}`).toString('base64url')
    const back = await realFetch(`${base}/sso/callback?${new URLSearchParams({ code, state: to.searchParams.get('state') })}`, { redirect: 'manual', headers: { cookie: start.headers.getSetCookie()[0].split(';')[0] } })
    return back.headers.get('location')
  }
  for (const at of await Promise.all([tab(), tab()])) assert.match(String(at), /^\/sso\/done#ticket=/)
  assert.equal(inserts, 2, 'both were about to make it')
  const accounts = await db.users.find({}).toArray()
  assert.equal(accounts.length, 1)
  assert.deepEqual([...new Set((await db.ssoTickets.find({}).toArray()).map((ticket) => ticket.userId))], [accounts[0]._id])
})

test('the sign-in runs once more only when an address or an identity was taken, and only once', LIMIT, async () => {
  const duplicate = Object.assign(new Error('E11000 duplicate key error index: services.google.id_1'), { code: 11000 })
  for (const [error, again] of [[taken('Email already exists.'), true], [duplicate, true], [taken('User validation failed'), false], [taken('This account is disabled.'), false], [new Error('no connection'), false]]) {
    assert.equal(accountTaken(error), again, error.reason || error.message)
    let runs = 0
    await assert.rejects(onceMoreIfTaken(async () => { runs += 1; throw error }), error)
    assert.equal(runs, again ? 2 : 1)
  }
  assert.equal(await onceMoreIfTaken(async () => 'in'), 'in')
})

// Connected sign-ins (owner 2026-12-02: a "Connect Google / GitHub / Microsoft" option in account
// settings; anyone signed in adds a sign-in method to their own account, whatever address it uses).
// The shared rules (imports/api/common/signin-methods.mjs), the server's rules over in-memory stores
// (server/social-signin/connect-core.mjs: bound to this account AND session, used once, never another
// account's identity, the empty-account merge, never the last way in, recent sign-in), the capture of the
// provider's answer in Meteor's pending-credential wrap, the passkey rules that now count providers, and
// how the Meteor and browser sides are wired (never a login).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const app = fileURLToPath(new URL('../web/app/', import.meta.url))
const read = (path) => readFileSync(app + path, 'utf8')
const rules = await import(app + 'imports/api/common/signin-methods.mjs')
const { createConnectCore, hashToken, idVariants, ConnectError } = await import(app + 'server/social-signin/connect-core.mjs')
const passkeysCore = await import(app + 'server/passkeys/core.mjs')

const MIN = 60 * 1000
const T0 = Date.parse('2026-12-02T15:00:00Z')

// ---------- the provider's authorize address ----------

test('each provider is asked to pick the account, with our state and Meteor\'s /_oauth return', () => {
  const state = Buffer.from(JSON.stringify({ loginStyle: 'popup', credentialToken: 'tok-1', isCordova: false })).toString('base64')
  const parts = { clientId: 'cid', redirectUri: 'https://test.slatebox.com/_oauth/', state }
  for (const [service, host, path] of [['google', 'accounts.google.com', '/o/oauth2/auth'], ['github', 'github.com', '/login/oauth/authorize'], ['microsoft', 'login.microsoftonline.com', '/common/oauth2/v2.0/authorize']]) {
    const url = new URL(rules.authorizeUrlFor(service, { ...parts, redirectUri: parts.redirectUri + service }))
    assert.equal(url.hostname, host, service)
    assert.equal(url.pathname, path, service)
    assert.equal(url.searchParams.get('prompt'), 'select_account', service)
    assert.equal(url.searchParams.get('client_id'), 'cid', service)
    assert.equal(url.searchParams.get('redirect_uri'), `https://test.slatebox.com/_oauth/${service}`, service)
    assert.deepEqual(rules.decodeState(url.searchParams.get('state')), { loginStyle: 'popup', credentialToken: 'tok-1', isCordova: false })
  }
  assert.equal(new URL(rules.googleAuthorizeUrl(parts)).searchParams.get('scope'), 'email openid profile')
  assert.equal(new URL(rules.googleAuthorizeUrl(parts)).searchParams.get('response_type'), 'code')
  assert.equal(new URL(rules.githubAuthorizeUrl(parts)).searchParams.get('scope'), 'user:email')
  assert.equal(new URL(rules.microsoftConnectUrl(parts)).searchParams.get('scope'), 'openid email profile')
  assert.equal(rules.authorizeUrlFor('facebook', parts), null)
  assert.equal(rules.decodeState('%%%'), null)
})

// ---------- the ways in ----------

const pw = { password: { bcrypt: 'x' } }
test('the ways in: password, passkeys, single sign-on, each provider, an emailed link', () => {
  assert.deepEqual(rules.waysIn({ services: { ...pw, github: { id: 7 } } }, { passkeys: 2, emailLink: true }),
    { password: true, passkeys: 2, sso: false, providers: ['github'], emailLink: true })
  assert.deepEqual(rules.waysIn({}), { password: false, passkeys: 0, sso: false, providers: [], emailLink: false })
  assert.deepEqual(rules.connectedProviders({ services: { google: { id: '' }, github: { id: 0 }, microsoft: { id: null } } }), ['github'])
})

test('a provider is never removed when it is the last way in', () => {
  const only = { services: { github: { id: 7 } } }
  assert.equal(rules.mayDisconnect('github', rules.waysIn(only)), false)
  assert.equal(rules.mayDisconnect('github', rules.waysIn(only, { emailLink: true })), true)
  assert.equal(rules.mayDisconnect('github', rules.waysIn(only, { passkeys: 1 })), true)
  assert.equal(rules.mayDisconnect('github', rules.waysIn({ services: { ...pw, github: { id: 7 } } })), true)
  assert.equal(rules.mayDisconnect('github', rules.waysIn({ services: { sso: { id: 's' }, github: { id: 7 } } })), true)
  assert.equal(rules.mayDisconnect('github', rules.waysIn({ services: { google: { id: 'g' }, github: { id: 7 } } })), true)
  // not connected, or not a provider
  assert.equal(rules.mayDisconnect('google', rules.waysIn({ services: { ...pw, github: { id: 7 } } })), false)
  assert.equal(rules.mayDisconnect('password', rules.waysIn({ services: pw })), false)
})

test('a recent session: signed in, or confirmed, within 15 minutes (never in the future)', () => {
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 - 14 * MIN), now: T0 }), true)
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 - 16 * MIN), now: T0 }), false)
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 - 60 * MIN), confirmedAt: new Date(T0 - 5 * MIN), now: T0 }), true)
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 - 60 * MIN), confirmedAt: new Date(T0 - 16 * MIN), now: T0 }), false)
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 + 30 * 1000), now: T0 }), true, 'a little clock skew')
  assert.equal(rules.isRecent({ tokenWhen: new Date(T0 + 5 * MIN), now: T0 }), false, 'far in the future')
  assert.equal(rules.isRecent({ now: T0 }), false)
  assert.equal(rules.isRecent({ tokenWhen: 'yesterday', now: T0 }), false)
})

// ---------- the empty account a provider made by mistake ----------

const emptyGitHub = (over = {}) => ({ _id: 'b', isAnonymous: false, signedUpWith: 'github', emails: [{ address: 'tim@example.com', verified: true }], services: { github: { id: 42 }, resume: { loginTokens: [{}] } }, createdAt: new Date(T0), ...over })

test('empty: made by that provider, no other way in, nothing in it', () => {
  assert.deepEqual(rules.emptyMistakeAccount(emptyGitHub(), 'github', {}), [])
  const each = [
    [emptyGitHub({ isAnonymous: true }), {}, 'guest'],
    [emptyGitHub({ isDisabled: true }), {}, 'disabled'],
    [emptyGitHub({ signedUpWith: 'google' }), {}, 'not-made-by-provider'],
    [emptyGitHub({ signedUpWith: undefined }), {}, 'not-made-by-provider'],
    [emptyGitHub({ services: { github: { id: 42 }, password: { bcrypt: 'x' } } }), {}, 'password'],
    [emptyGitHub({ services: { github: { id: 42 }, sso: { id: 's' } } }), {}, 'sso'],
    [emptyGitHub({ services: { github: { id: 42 }, google: { id: 'g' } } }), {}, 'other-provider'],
    [emptyGitHub({ orgId: 'team' }), {}, 'team'],
    [emptyGitHub({ pro: { customerId: 'cus_1' } }), {}, 'pro'],
    [emptyGitHub(), { admin: true }, 'admin'],
    [emptyGitHub(), { slates: 1 }, 'slates'],
    [emptyGitHub(), { projects: 1 }, 'projects'],
    [emptyGitHub(), { presentations: 1 }, 'presentations'],
    [emptyGitHub(), { trash: 1 }, 'trash'],
    [emptyGitHub(), { integrations: 1 }, 'integrations'],
    [emptyGitHub(), { certificates: 1 }, 'certificates'],
    [emptyGitHub(), { classes: 1 }, 'classes'],
    [emptyGitHub(), { apiTokens: 1 }, 'apiTokens'],
    [emptyGitHub(), { passkeys: 1 }, 'passkeys'],
    [emptyGitHub(), { walletMicros: 1 }, 'wallet'],
  ]
  for (const [account, counts, reason] of each) assert.deepEqual(rules.emptyMistakeAccount(account, 'github', counts), [reason], reason)
  assert.deepEqual(rules.emptyMistakeAccount(null, 'github'), ['missing'])
})

test('another account\'s address is masked; your own is recognizable', () => {
  assert.equal(rules.maskEmail('tim@example.com'), 't•••@example.com')
  assert.equal(rules.maskEmail('nope'), '')
  assert.equal(rules.maskEmail(null), '')
})

test('a redirect keeps its token in this tab for 10 minutes, then forgets it', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  assert.equal(rules.rememberConnect(storage, { service: 'github', token: 't', now: T0 }), true)
  assert.deepEqual(rules.takeConnect(storage, { now: T0 + 9 * MIN }), { service: 'github', token: 't' })
  assert.equal(rules.takeConnect(storage, { now: T0 }), null, 'read once')
  rules.rememberConnect(storage, { service: 'github', token: 't', now: T0 })
  assert.equal(rules.takeConnect(storage, { now: T0 + 11 * MIN }), null, 'too old')
  assert.equal(rules.rememberConnect(storage, { service: 'facebook', token: 't' }), false)
  assert.equal(rules.rememberConnect(storage, { service: 'github', token: '' }), false)
})

test('the stand-in provider of the deployed-app check: a test server with SLATEBOX_PROBE_IDP=1 only, never app.slatebox.com', () => {
  assert.equal(rules.probeIdpAllowed({ env: { SLATEBOX_PROBE_IDP: '1' }, rootUrl: 'https://test.slatebox.com/' }), true)
  assert.equal(rules.probeIdpAllowed({ env: { SLATEBOX_PROBE_IDP: '1' }, rootUrl: 'https://app.slatebox.com/' }), false)
  assert.equal(rules.probeIdpAllowed({ env: { SLATEBOX_PROBE_IDP: '1' }, rootUrl: 'https://acme.slatebox.team/' }), false)
  assert.equal(rules.probeIdpAllowed({ env: {}, rootUrl: 'https://test.slatebox.com/' }), false)
  assert.equal(rules.probeIdpAllowed({ env: { SLATEBOX_PROBE_IDP: 'true' }, rootUrl: 'https://test.slatebox.com/' }), false)
  assert.equal(rules.probeIdpAllowed({ env: { SLATEBOX_PROBE_IDP: '1' }, rootUrl: 'not a url' }), false)
  assert.equal(rules.probeAddress('a@qa.slatebox.invalid'), true)
  assert.equal(rules.probeAddress('a@gmail.com'), false)
})

// ---------- the server's rules over in-memory stores ----------

function world({ users: seed = [], configured = ['google', 'github', 'microsoft'], ssoOnly = false, refusal = null, emailLink = false, now = T0, counts = {} } = {}) {
  const users = new Map(seed.map((user) => [user._id, structuredClone(user)]))
  const intents = new Map()
  const confirmations = new Map()
  const audits = []
  const removed = []
  let clock = now
  let n = 0
  const holder = (service, id) => [...users.values()].find((user) => idVariants(id).some((value) => user.services?.[service]?.id === value)) || null
  const deps = {
    users: {
      get: async (id) => structuredClone(users.get(id) || null),
      byIdentity: async (service, id) => structuredClone(holder(service, id)),
      async link(userId, service, data, at) {
        const user = users.get(userId)
        if (!user || user.isAnonymous || user.services?.[service]?.id !== undefined) return false
        if (holder(service, data.id)) { const error = new Error('E11000 duplicate key'); error.code = 11000; throw error }
        user.services = { ...(user.services || {}), [service]: structuredClone(data) }
        user.signInMethods = { ...(user.signInMethods || {}), [service]: { connectedAt: at } }
        return true
      },
      async unlink(userId, service, id) {
        const user = users.get(userId)
        if (!user || user.services?.[service]?.id !== id) return false
        delete user.services[service]
        if (user.signInMethods) delete user.signInMethods[service]
        return true
      },
    },
    intents: {
      insert: async (doc) => { intents.set(doc._id, structuredClone(doc)) },
      get: async (id) => structuredClone(intents.get(id) || null),
      capture: async (id, set) => { const doc = intents.get(id); if (!doc || doc.returnedAt) return false; Object.assign(doc, structuredClone(set)); return true },
      claim: async (id) => { const doc = intents.get(id); if (!doc || doc.usedAt) return false; doc.usedAt = new Date(clock); return true },
      update: async (id, set) => { Object.assign(intents.get(id), structuredClone(set)) },
      claimMerge: async (id) => { const doc = intents.get(id); if (!doc || doc.mergedAt) return false; doc.mergedAt = new Date(clock); return true },
    },
    confirmations: {
      put: async (hash, userId, at) => { confirmations.set(hash, { userId, at }) },
      get: async (hash) => confirmations.get(hash) || null,
    },
    counts: async (userId) => ({ ...(counts[userId] || {}) }),
    configured: async (service) => configured.includes(service),
    ssoOnly: () => ssoOnly,
    signInRefusal: async () => refusal,
    emailLink: async () => emailLink,
    checkPassword: async (user, password) => password === 'right' && Boolean(user.services?.password),
    confirmPasskey: async (ctx, response) => (response?.ok ? ctx.userId : 'someone-else'),
    removeAccount: async (id) => { removed.push(id); users.delete(id) },
    audit: async (entry) => { audits.push(entry) },
    now: () => clock,
    random: () => `tok-${++n}`,
  }
  const core = createConnectCore(deps)
  return { core, users, intents, confirmations, audits, removed, tick: (ms) => { clock += ms }, deps }
}

const memberA = (over = {}) => ({ _id: 'a', isAnonymous: false, emails: [{ address: 'tim@slatebox.com', verified: true }], services: { password: { bcrypt: 'x' } }, ...over })
const session = (over = {}) => ({ userId: 'a', connectionId: 'c1', tokenHash: 'th-a', tokenWhen: new Date(T0 - MIN), ...over })
const githubAnswer = (id = 42, email = 'tim@example.com') => ({ serviceName: 'github', serviceData: { id, accessToken: 'gho_secret', username: 'tim', emails: [{ email, primary: true, verified: true }] }, options: {} })

async function code(promise) {
  try { await promise } catch (error) { return error.code || error.message }
  return 'no error'
}

async function returned(w, ctx = session(), answer = githubAnswer(), service = 'github') {
  const { token } = await w.core.start(ctx, { service })
  assert.equal(await w.core.capture(token, answer, 'secret-1'), true)
  return token
}

test('start: a signed-in member on this session, a provider set up here, recent sign-in', async () => {
  const w = world({ users: [memberA(), { _id: 'g', isAnonymous: true }, { _id: 'd', isAnonymous: false, isDisabled: true }] })
  assert.equal(await code(w.core.start({ ...session(), userId: null }, { service: 'github' })), 'sign-in')
  assert.equal(await code(w.core.start(session({ userId: 'g' }), { service: 'github' })), 'guest')
  assert.equal(await code(w.core.start(session({ userId: 'd' }), { service: 'github' })), 'disabled')
  // no login token on the connection: an API or agent token, a script
  assert.equal(await code(w.core.start(session({ tokenHash: null }), { service: 'github' })), 'session')
  assert.equal(await code(w.core.start(session(), { service: 'facebook' })), 'not-configured')
  assert.equal(await code(world({ users: [memberA()], configured: ['google'] }).core.start(session(), { service: 'github' })), 'not-configured')
  assert.equal(await code(world({ users: [memberA()], ssoOnly: true }).core.start(session(), { service: 'github' })), 'sso-only')
  assert.equal(await code(world({ users: [memberA()], refusal: 'Your team signs in with SSO.' }).core.start(session(), { service: 'github' })), 'sso')
  assert.equal(await code(w.core.start(session({ tokenWhen: new Date(T0 - 16 * MIN) }), { service: 'github' })), 'confirm-first')
  const { token } = await w.core.start(session(), { service: 'github', style: 'redirect' })
  const intent = w.intents.get(hashToken(token))
  assert.deepEqual({ ...intent, createdAt: intent.createdAt.getTime() }, { _id: hashToken(token), userId: 'a', tokenHash: 'th-a', connectionId: 'c1', service: 'github', style: 'redirect', createdAt: T0 })
  assert.equal(w.intents.has(token), false, 'only the hash of the token is stored')
  const linked = world({ users: [memberA({ services: { ...pw, github: { id: 1 } } })] })
  assert.equal(await code(linked.core.start(session(), { service: 'github' })), 'already-connected')
})

test('capture: only an open connection request is caught; its answer keeps who, never a token, and is never parked', async () => {
  const w = world({ users: [memberA()] })
  assert.equal(await w.core.capture('a login under way', githubAnswer(), 's'), false, 'a sign-in passes through to Meteor')
  assert.equal(await w.core.capture('', githubAnswer(), 's'), false)
  const token = await returned(w)
  const intent = w.intents.get(hashToken(token))
  assert.equal(intent.identity.id, 42)
  assert.equal(intent.identity.accessToken, undefined, 'no provider token')
  assert.equal(intent.secretHash, hashToken('secret-1'))
  assert.notEqual(intent.secretHash, 'secret-1')
  // a second answer for the same request changes nothing (still caught: never parked for a login)
  assert.equal(await w.core.capture(token, githubAnswer(99), 'secret-2'), true)
  assert.equal(w.intents.get(hashToken(token)).identity.id, 42)
  // an error, or another provider's answer, is kept as an error
  const { token: t2 } = await w.core.start(session(), { service: 'github' })
  assert.equal(await w.core.capture(t2, new Error('denied')), true)
  assert.equal(w.intents.get(hashToken(t2)).error, true)
  const { token: t3 } = await w.core.start(session(), { service: 'github' })
  assert.equal(await w.core.capture(t3, { ...githubAnswer(), serviceName: 'google' }, 's'), true)
  assert.equal(w.intents.get(hashToken(t3)).error, true)
  assert.equal(await code(w.core.finish(session(), { token: t3, secret: 's' })), 'provider-error')
})

test('finish: connects a provider no account holds, once, and records it', async () => {
  const w = world({ users: [memberA()] })
  const token = await returned(w)
  assert.deepEqual(await w.core.finish(session(), { token, secret: 'secret-1' }), { status: 'connected', service: 'github' })
  const user = w.users.get('a')
  assert.equal(user.services.github.id, 42)
  assert.equal(user.services.github.accessToken, undefined)
  assert.deepEqual(user.emails, [{ address: 'tim@slatebox.com', verified: true }], 'the provider\'s address is never added or changed')
  assert.equal(user.signInMethods.github.connectedAt.getTime(), T0)
  assert.deepEqual(w.audits, [{ action: 'signin.methodConnected', userId: 'a', orgId: null, service: 'github' }])
  assert.equal(await code(w.core.finish(session(), { token, secret: 'secret-1' })), 'expired', 'used once (replay)')
})

test('finish refuses, and changes nothing: another account or session, a wrong secret, too late, no answer yet', async () => {
  const seed = [memberA(), memberA({ _id: 'b', emails: [{ address: 'b@x.com', verified: true }] })]
  const cases = [
    ['CSRF: account B finishing A\'s request', (token) => ({ ctx: session({ userId: 'b', tokenHash: 'th-b' }), token, secret: 'secret-1' })],
    ['the same account on another session', (token) => ({ ctx: session({ tokenHash: 'th-other' }), token, secret: 'secret-1' })],
    ['a wrong secret', (token) => ({ ctx: session(), token, secret: 'secret-x' })],
    ['an unknown token', () => ({ ctx: session(), token: 'forged', secret: 'secret-1' })],
    ['an empty secret', (token) => ({ ctx: session(), token, secret: '' })],
  ]
  for (const [name, make] of cases) {
    const w = world({ users: seed })
    const token = await returned(w)
    const { ctx, ...input } = make(token)
    assert.equal(await code(w.core.finish(ctx, input)), 'expired', name)
    assert.equal(w.users.get('a').services.github, undefined, name)
    assert.equal(w.users.get('b').services.github, undefined, name)
    assert.deepEqual(w.audits, [], name)
  }
  const late = world({ users: seed })
  const token = await returned(late)
  late.tick(11 * MIN)
  assert.equal(await code(late.core.finish(session({ tokenWhen: new Date(T0 + 10 * MIN) }), { token, secret: 'secret-1' })), 'expired')
  const early = world({ users: seed })
  const { token: open } = await early.core.start(session(), { service: 'github' })
  assert.equal(await code(early.core.finish(session(), { token: open, secret: 'anything' })), 'expired', 'nothing back from the provider yet')
})

test('finish: the session must still be recent', async () => {
  const w = world({ users: [memberA()] })
  const token = await returned(w, session({ tokenWhen: new Date(T0 - 14 * MIN) }))
  w.tick(5 * MIN)
  assert.equal(await code(w.core.finish(session({ tokenWhen: new Date(T0 - 14 * MIN) }), { token, secret: 'secret-1' })), 'confirm-first')
  assert.equal(w.users.get('a').services.github, undefined)
  assert.equal(await code(w.core.finish(session(), { token, secret: 'secret-1' })), 'expired', 'and the request was used')
})

test('finish: already yours, a different identity at the same provider, or another account\'s', async () => {
  const mine = world({ users: [memberA()] })
  const t1 = await returned(mine)
  mine.users.get('a').services.github = { id: 42 }
  assert.deepEqual(await mine.core.finish(session(), { token: t1, secret: 'secret-1' }), { status: 'already', service: 'github' })

  const other = world({ users: [memberA()] })
  const t2 = await returned(other)
  other.users.get('a').services.github = { id: 7 }
  const refusal = await other.core.finish(session(), { token: t2, secret: 'secret-1' }).catch((error) => error)
  assert.equal(refusal.code, 'already-connected')
  assert.match(refusal.message, /already connected to another GitHub account\. Remove that one first/)
  assert.equal(other.users.get('a').services.github.id, 7)

  // B: a real account (it has slates) signs in with that GitHub: refused, with B's address masked
  const busy = world({ users: [memberA(), emptyGitHub()], counts: { b: { slates: 3 } } })
  const t3 = await returned(busy)
  const refused = await busy.core.finish(session(), { token: t3, secret: 'secret-1' }).catch((error) => error)
  assert.equal(refused.code, 'other-account')
  assert.equal(refused.message, 'This GitHub account already signs in to another Slatebox account (t•••@example.com). Sign out and continue with GitHub to use that account, or remove GitHub from it there first.')
  assert.equal(busy.users.get('a').services.github, undefined)
  assert.equal(busy.users.get('b').services.github.id, 42)
  assert.deepEqual(busy.removed, [])
})

test('the owner\'s case: an empty account GitHub made by mistake is offered for removal, then GitHub is connected here', async () => {
  const w = world({ users: [memberA(), emptyGitHub()] })
  const token = await returned(w)
  const offer = await w.core.finish(session(), { token, secret: 'secret-1' })
  assert.deepEqual(offer, { status: 'merge-offer', service: 'github', email: 't•••@example.com', createdAt: new Date(T0) })
  assert.equal(w.users.get('a').services.github, undefined, 'nothing changes before the person says yes')
  assert.deepEqual(w.removed, [])
  assert.equal(await code(w.core.merge(session({ userId: 'b', tokenHash: 'th-b' }), { token })), 'expired', 'the empty account cannot take the offer')
  assert.deepEqual(await w.core.merge(session(), { token }), { status: 'connected', service: 'github', merged: true })
  assert.equal(w.users.get('a').services.github.id, 42)
  assert.equal(w.users.has('b'), false)
  assert.deepEqual(w.removed, ['b'])
  assert.deepEqual(w.audits.map((entry) => entry.action), ['signin.methodConnected', 'account.mergedEmpty'])
  assert.equal(w.audits[1].removedId, 'b')
  assert.equal(await code(w.core.merge(session(), { token })), 'expired', 'once')
})

test('merge: only after the offer, by the same account and session, and only while the other account is still empty', async () => {
  const none = world({ users: [memberA()] })
  const t0 = await returned(none)
  assert.equal(await code(none.core.merge(session(), { token: t0 })), 'expired', 'no offer was made')

  const seed = [memberA(), emptyGitHub(), memberA({ _id: 'c', emails: [{ address: 'c@x.com', verified: true }] })]
  const other = world({ users: seed })
  const t1 = await returned(other)
  await other.core.finish(session(), { token: t1, secret: 'secret-1' })
  assert.equal(await code(other.core.merge(session({ userId: 'c', tokenHash: 'th-c' }), { token: t1 })), 'expired')
  assert.equal(await code(other.core.merge(session({ tokenHash: 'th-other' }), { token: t1 })), 'expired')
  assert.equal(other.users.has('b'), true)

  // a slate made in the empty account between the offer and the yes keeps it
  const raced = world({ users: seed, counts: {} })
  const t2 = await returned(raced)
  await raced.core.finish(session(), { token: t2, secret: 'secret-1' })
  raced.deps.counts = async (userId) => (userId === 'b' ? { slates: 1 } : {})
  const late = createConnectCore(raced.deps)
  assert.equal(await code(late.merge(session(), { token: t2 })), 'not-empty')
  assert.equal(raced.users.get('b').services.github.id, 42)
  assert.equal(raced.users.get('a').services.github, undefined)
  assert.deepEqual(raced.removed, [])

  // the offer expires with the request
  const slow = world({ users: seed })
  const t3 = await returned(slow)
  await slow.core.finish(session(), { token: t3, secret: 'secret-1' })
  slow.tick(11 * MIN)
  assert.equal(await code(slow.core.merge(session({ tokenWhen: new Date(T0 + 10 * MIN) }), { token: t3 })), 'expired')
  assert.equal(slow.users.has('b'), true)
})

test('two finishes for one identity at once: exactly one account gets it', async () => {
  const w = world({ users: [memberA(), memberA({ _id: 'c', emails: [{ address: 'c@x.com', verified: true }] })] })
  const ta = await returned(w)
  const tc = await returned(w, session({ userId: 'c', tokenHash: 'th-c' }))
  const results = await Promise.allSettled([
    w.core.finish(session(), { token: ta, secret: 'secret-1' }),
    w.core.finish(session({ userId: 'c', tokenHash: 'th-c' }), { token: tc, secret: 'secret-1' }),
  ])
  const holders = ['a', 'c'].filter((id) => w.users.get(id).services.github?.id === 42)
  assert.equal(holders.length, 1)
  assert.equal(results.filter((r) => r.status === 'fulfilled' && r.value.status === 'connected').length, 1)
})

test('a connect write that loses to the unique index says another account has it', async () => {
  const w = world({ users: [memberA()] })
  const token = await returned(w)
  w.deps.users.byIdentity = async () => null // looked free a moment ago
  w.users.set('z', { _id: 'z', services: { github: { id: 42 } } })
  const error = await createConnectCore(w.deps).finish(session(), { token, secret: 'secret-1' }).catch((e) => e)
  assert.equal(error.code, 'busy')
  assert.match(error.message, /already signs in to another Slatebox account/)
})

test('disconnect: recent sign-in, connected, never the last way in, recorded', async () => {
  const both = world({ users: [memberA({ services: { ...pw, github: { id: 42 } } })] })
  assert.equal(await code(both.core.disconnect(session({ tokenWhen: new Date(T0 - 20 * MIN) }), { service: 'github' })), 'confirm-first')
  assert.equal(await code(both.core.disconnect(session(), { service: 'google' })), 'not-connected')
  assert.deepEqual(await both.core.disconnect(session(), { service: 'github' }), { status: 'removed', service: 'github' })
  assert.equal(both.users.get('a').services.github, undefined)
  assert.deepEqual(both.audits, [{ action: 'signin.methodRemoved', userId: 'a', orgId: null, service: 'github' }])

  const only = world({ users: [memberA({ services: { github: { id: 42 } } })] })
  assert.equal(await code(only.core.disconnect(session(), { service: 'github' })), 'last-way-in')
  assert.equal(only.users.get('a').services.github.id, 42)
  const linkOk = world({ users: [memberA({ services: { github: { id: 42 } } })], emailLink: true })
  assert.equal((await linkOk.core.disconnect(session(), { service: 'github' })).status, 'removed')
})

test('confirm it\'s you: the right password or one of your passkeys; then this session may change sign-ins', async () => {
  const w = world({ users: [memberA()] })
  const stale = session({ tokenWhen: new Date(T0 - 60 * MIN) })
  assert.equal(await code(w.core.confirm(stale, { password: 'wrong' })), 'wrong-password')
  assert.equal(await code(w.core.start(stale, { service: 'github' })), 'confirm-first')
  assert.deepEqual(await w.core.confirm(stale, { password: 'right' }), { recent: true })
  assert.ok((await w.core.start(stale, { service: 'github' })).token)
  // the confirmation belongs to this session only
  assert.equal(await code(w.core.start(session({ tokenWhen: new Date(T0 - 60 * MIN), tokenHash: 'th-other' }), { service: 'github' })), 'confirm-first')
  // and lasts 15 minutes
  w.tick(16 * MIN)
  assert.equal(await code(w.core.start(stale, { service: 'github' })), 'confirm-first')

  const nopw = world({ users: [memberA({ services: { github: { id: 1 } } })] })
  assert.equal(await code(nopw.core.confirm(stale, { password: 'right' })), 'no-password')
  assert.equal(await code(nopw.core.confirm(stale, { passkey: { ok: false } })), 'confirm-first')
  assert.deepEqual(await nopw.core.confirm(stale, { passkey: { ok: true } }), { recent: true })
  assert.equal(await code(nopw.core.confirm({ ...stale, tokenHash: null }, { passkey: { ok: true } })), 'session')
})

test('list: providers set up here (and any still connected), masked, never an id; nothing under SSO only', async () => {
  const w = world({ users: [memberA({ services: { ...pw, github: { id: 42, emails: [{ email: 'tim@example.com', primary: true, verified: true }] } }, signInMethods: { github: { connectedAt: new Date(T0) } } })], configured: ['google', 'github'] })
  const listed = await w.core.list(session())
  assert.deepEqual(listed, {
    password: true, passkeys: 0, emailLink: false, sso: false, ssoOnly: false, recent: true,
    providers: [
      { service: 'google', name: 'Google', configured: true, connected: false, email: '', connectedAt: null, removable: false },
      { service: 'github', name: 'GitHub', configured: true, connected: true, email: 't•••@example.com', connectedAt: new Date(T0), removable: true },
    ],
  })
  assert.doesNotMatch(JSON.stringify(listed), /"42"|:42/)
  const off = world({ users: [memberA({ services: { ...pw, github: { id: 42 } } })], configured: [] })
  assert.deepEqual((await off.core.list(session())).providers.map((row) => [row.service, row.configured, row.connected]), [['github', false, true]], 'a provider turned off still shows Remove')
  const sso = world({ users: [memberA()], ssoOnly: true })
  const listedSso = await sso.core.list(session())
  assert.equal(listedSso.ssoOnly, true)
  assert.deepEqual(listedSso.providers, [])
  assert.equal((await w.core.list(session({ tokenWhen: new Date(T0 - 60 * MIN) }))).recent, false)
})

test('the stand-in provider goes through capture for a connection request, else parks for a real login', async () => {
  const probeA = memberA({ emails: [{ address: 'a@qa.slatebox.invalid', verified: true }] })
  const w = world({ users: [probeA] })
  const { token } = await w.core.start(session(), { service: 'github' })
  const parked = []
  const park = { parkForLogin: async (...args) => parked.push(args), callerId: 'a' }
  const { secret } = await w.core.probeAnswer({ token, service: 'github', data: { id: 'probe-000005', emails: [{ email: 'p@qa.slatebox.invalid', primary: true, verified: true }] } }, park)
  assert.deepEqual(parked, [])
  assert.equal((await w.core.finish(session(), { token, secret })).status, 'connected')
  const { secret: s2 } = await w.core.probeAnswer({ token: 'a login', service: 'github', data: { id: 'probe-000006', email: 'q@qa.slatebox.invalid' } }, { parkForLogin: park.parkForLogin })
  assert.equal(parked.length, 1)
  assert.equal(parked[0][0], 'a login')
  assert.equal(parked[0][2], s2)
})

test('the stand-in provider never answers for a real person: no real provider id, no real account on any side', async () => {
  // a real account that has GitHub 4242 connected, a probe account, and a real account's open connection request
  const real = memberA({ _id: 'r', emails: [{ address: 'tim@slatebox.com', verified: true }], services: { ...pw, github: { id: 4242 } } })
  const probeA = memberA({ emails: [{ address: 'a@qa.slatebox.invalid', verified: true }] })
  const realB = memberA({ _id: 'b', emails: [{ address: 'b@example.com', verified: true }] })
  const w = world({ users: [real, probeA, realB] })
  const parked = []
  const parkForLogin = async (...args) => parked.push(args)
  const answer = (token, data, callerId = null) => code(w.core.probeAnswer({ token, service: 'github', data }, { parkForLogin, callerId }))
  const probeMail = { email: 'x@qa.slatebox.invalid' }
  // account takeover on a test server: park the real person's GitHub id (as a number or as text) for a login
  assert.equal(await answer('login-1', { id: 4242, ...probeMail }), 'probe-only')
  assert.equal(await answer('login-2', { id: '4242', ...probeMail }), 'probe-only')
  // any id that is not a stand-in id ("probe-…")
  assert.equal(await answer('login-3', { id: 'probe-', ...probeMail }), 'probe-only')
  assert.equal(await answer('login-4', { id: 123456789, ...probeMail }), 'probe-only')
  // a real address anywhere, or a guest's own .invalid address
  assert.equal(await answer('login-5', { id: 'probe-abcdef', email: 'tim@slatebox.com' }), 'probe-only')
  assert.equal(await answer('login-6', { id: 'probe-abcdef', ...probeMail, emails: [{ email: 'tim@slatebox.com', primary: true, verified: true }] }), 'probe-only')
  assert.equal(await answer('login-7', { id: 'probe-abcdef', email: 'guest-x1@anonymous.slatebox.invalid' }), 'probe-only')
  assert.equal(await answer('login-8', { id: 'probe-abcdef' }), 'probe-only', 'no address at all')
  // a signed-in caller that is not a probe account
  assert.equal(await answer('login-9', { id: 'probe-abcdef', ...probeMail }, 'b'), 'probe-only')
  // a stand-in id some real account holds (it cannot be signed in to by a stand-in answer)
  w.users.get('b').services.github = { id: 'probe-heldbyreal' }
  assert.equal(await answer('login-10', { id: 'probe-heldbyreal', ...probeMail }), 'probe-only')
  // a real account's open connection request: no made-up identity is put on it, by anyone
  const { token: t2 } = await w.core.start(session({ userId: 'r', tokenHash: 'th-r' }), { service: 'google' })
  assert.equal(await answer(t2, { id: 'probe-forreal', ...probeMail }), 'probe-only')
  assert.equal(w.intents.get(hashToken(t2)).returnedAt, undefined, 'nothing captured')
  assert.deepEqual(parked, [], 'nothing parked for a login')
  // the probe account's own way still works
  assert.equal(await answer('login-ok', { id: 'probe-abcdef', ...probeMail }, 'a'), 'no error')
  assert.equal(parked.length, 1)
})

test('stand-in addresses and ids: .invalid but never a guest\'s, and "probe-" ids only', () => {
  assert.equal(rules.probeAddress('a@qa.slatebox.invalid'), true)
  assert.equal(rules.probeAddress('guest-abc@anonymous.slatebox.invalid'), false)
  assert.equal(rules.probeAddress('guest-abc@ANONYMOUS.slatebox.invalid'), false)
  assert.equal(rules.probeIdentityId('probe-1234567'), true)
  for (const id of [1234567, '1234567', 'probe-', 'probe-12', 'probe-a b c d e', '108235112345678901234', 'a1b2c3d4-0000-1111-2222-333344445555', null, undefined]) {
    assert.equal(rules.probeIdentityId(id), false, String(id))
  }
})

test('a refusal is a ConnectError with its code and words', () => {
  const error = new ConnectError('last-way-in')
  assert.equal(error.code, 'last-way-in')
  assert.equal(error.message, rules.CONNECT_WORDS.lastWayIn)
  assert.equal(rules.connectErrorText({ error: 'expired' }), rules.CONNECT_REFUSALS.expired)
  assert.equal(rules.connectErrorText({ error: 'x', reason: 'Words.' }), 'Words.')
  assert.equal(rules.connectErrorText(null), 'That did not work. Try again.')
  assert.deepEqual(rules.connectResultText({ status: 'connected', merged: true }, 'github'), { text: rules.CONNECT_WORDS.merged('github'), severity: 'success' })
  assert.equal(rules.connectResultText({ status: 'merge-offer' }, 'github'), null)
})

// ---------- passkeys: a connected provider is a way in too ----------

test('passkeys: the last passkey may go when a provider is connected; "confirm" is a purpose of its own', async () => {
  assert.equal(passkeysCore.providerLinked({ services: { github: { id: 7 } } }), true)
  assert.equal(passkeysCore.providerLinked({ services: { github: {} } }), false)
  assert.ok(passkeysCore.PURPOSES.includes('confirm'))
  assert.ok(passkeysCore.CLOSED_UNDER_SSO_ONLY.includes('passkeys.confirmOptions'))
  const record = passkeysCore.challengeRecord({ challenge: 'c', purpose: 'confirm', userId: 'a', connectionId: 'c1', now: T0 })
  assert.equal(passkeysCore.challengeFits(record, { purpose: 'confirm', userId: 'a', connectionId: 'c1', now: T0 }), true)
  assert.equal(passkeysCore.challengeFits(record, { purpose: 'confirm', userId: 'b', connectionId: 'c1', now: T0 }), false)
  assert.equal(passkeysCore.challengeFits(record, { purpose: 'login', connectionId: 'c1', now: T0 }), false)
  const docs = [{ _id: 'p1', userId: 'a', credentialId: 'cred' }]
  const core = passkeysCore.createPasskeys({
    rp: () => ({ rpId: 'test.slatebox.com', rpName: 'Slatebox', origins: ['https://test.slatebox.com'] }),
    users: { get: async () => ({ _id: 'a', isAnonymous: false, services: { github: { id: 7 } } }) },
    passkeys: { byUser: async () => docs.slice(), remove: async (id) => { const at = docs.findIndex((d) => d._id === id); if (at < 0) return 0; docs.splice(at, 1); return 1 }, insert: async (doc) => docs.push(doc) },
    challenges: { insert: async () => {}, take: async () => null },
  })
  assert.deepEqual(await core.remove({ userId: 'a' }, { id: 'p1' }), { removed: 'cred', remaining: [] })
})

// ---------- how it is wired ----------

test('the server catches a connection\'s answer before Meteor parks anything, and registers no login', () => {
  const meteor = read('server/social-signin/meteor.js')
  assert.match(meteor, /import \{ captureConnect \} from '\.\/connect'/)
  assert.match(meteor, /OAuth\._storePendingCredential = async function storeIdentityOnly\(key, credential, \.\.\.rest\) \{\n {2}if \(await captureConnect\(key, credential, rest\[0\]\)\) return undefined/)
  const connect = read('server/social-signin/connect.js')
  for (const name of Object.values(rules.CONNECT_METHODS)) assert.ok(connect.includes(`[CONNECT_METHODS.${name.split('.')[1]}]`), name)
  assert.doesNotMatch(connect, /registerLoginHandler|_loginUser|loginWith/)
  assert.match(connect, /Accounts\._getLoginToken\(connectionId\)/, 'bound to the session\'s login token')
  assert.match(connect, /DDPRateLimiter\.addRule\(\{ type: 'method', name, connectionId: \(\) => true \}/)
  assert.match(connect, /DDPRateLimiter\.addRule\(\{ type: 'method', name, userId: \(\) => true \}/)
  assert.match(connect, /if \(probeIdpAllowed\(\{ env: process\.env, rootUrl: Meteor\.absoluteUrl\(\) \}\)\) \{/, 'the stand-in provider is registered only on a test server')
  assert.deepEqual(rules.CONNECT_RATE_LIMITS.find(([name]) => name === 'signInMethods.confirm'), ['signInMethods.confirm', 5, 60000])
  const constants = read('imports/api/common/constants.js')
  for (const name of Object.values(rules.CONNECT_METHODS)) assert.ok(constants.includes(`'${name}'`), name)
})

test('no agent, API, MCP or CLI door connects or removes a sign-in method', async () => {
  const { createAppRegistry } = await import(app + 'server/actions/index.mjs').catch(() => ({}))
  if (createAppRegistry) {
    const ids = createAppRegistry().list().map((action) => action.id)
    assert.deepEqual(ids.filter((id) => /signInMethods|connectSignIn/.test(id)), [])
  }
  const actions = read('server/actions/index.mjs')
  assert.doesNotMatch(actions, /signInMethods/)
})

test('the browser never signs in to connect: no Meteor login, no OAuth.launchLogin, no redirect hand-off', () => {
  const client = read('imports/api/client/connect-signin.js')
  const code = client.replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(code, /loginWith|launchLogin|saveDataForRedirect|callLoginMethod|loginWithToken/)
  assert.match(code, /window\.open\('about:blank'/, 'the window opens on the click, before anything is awaited')
  assert.ok(code.indexOf("openPopup(service)") < code.indexOf('await start(service, style)'), 'popup first, then the request')
  assert.match(code, /OAuth\._retrieveCredentialSecret\(token\)/)
  assert.match(code, /start: \(service, style\) => Meteor\.callAsync\(M\.start, \{ service, style \}\)/)
  assert.match(code, /remember: \(entry\) => rememberConnect\(session\(\), entry\)/)
  assert.match(code, /remember\(\{ service, token \}\)/)
})

test('the card: nothing under SSO only, for single sign-on accounts, or with no provider set up (no dead controls)', () => {
  const card = read('imports/ui/components/profile/ConnectedSignIns.jsx')
  assert.match(card, /if \(!state \|\| state\.ssoOnly \|\| state\.sso \|\| !state\.providers\.length\) return null/)
  assert.match(card, /disabled=\{!row\.removable/, 'the last way in cannot be removed')
  assert.match(card, /row\.configured \? \(/, 'Connect only for a provider set up here')
  // "Confirm it's you" is never a dead end: signing in again always works
  assert.match(card, /\{CONNECT_WORDS\.confirmSignInAgain\}/)
  const settings = read('imports/ui/components/profile/SignInSettings.jsx')
  assert.match(settings, /<ConnectedSignIns user=\{user\} onMessage=\{onMessage\} onChanged=\{refresh\} \/>/)
  // an emailed confirmation comes back to Profile › Sign-in
  const back = read('imports/api/common/login-return.mjs')
  assert.match(back, /path === '\/profile\?tab=sign-in'/)
})

test('the words: "sign-in method", US spelling, never "AI"', () => {
  const words = JSON.stringify(rules.CONNECT_WORDS, (key, value) => (typeof value === 'function' ? value('github', 'Dec 2, 2026') : value)) + JSON.stringify(rules.CONNECT_REFUSALS)
  assert.doesNotMatch(words, /\bAI\b/)
  assert.doesNotMatch(words, /\b(recognise|authorise|organis|colour|cancelled|behaviour)/i)
  assert.doesNotMatch(words, /\$\d|price|per month/i)
})

test('the activity log knows the new entries', async () => {
  const { AUDIT_ACTIONS, buildEntry } = await import(app + 'server/audit/events.mjs')
  for (const action of ['signin.methodConnected', 'signin.methodRemoved']) assert.equal(AUDIT_ACTIONS[action].group, 'signin')
  assert.equal(AUDIT_ACTIONS['account.mergedEmpty'].group, 'members')
  const connect = read('server/social-signin/connect.js')
  assert.match(connect, /audit\.record\(\{ action, details \}\)/)
  assert.match(connect, /audit\.record\(\{ action, target: \{ type: 'person', id: removedId \}, details \}\)/)
  // the merged empty account goes as users.delete removes one: its project shares too
  const removal = connect.slice(connect.indexOf('async function removeEmptyAccount'), connect.indexOf('export const connectCore'))
  for (const step of ['removeAccountRows(userId)', 'removePersonalData(userId)', 'forgetGrowthOf(userId)', 'projectsCore.personGone(userId)', 'Meteor.users.removeAsync({ _id: userId })']) assert.ok(removal.includes(step), step)
  assert.ok(removal.indexOf('projectsCore.personGone') < removal.indexOf('Meteor.users.removeAsync'))
  assert.ok(buildEntry)
})

test('a student links Google or Microsoft only at 13 and over while their district allows it; nothing else is offered', async () => {
  const student = (over = {}) => ({ _id: 'a', isAnonymous: false, classroom: { student: true, ageBand: '13-17', signIn: true, ...over }, services: {} })
  // allowed: Google and Microsoft start; GitHub is refused and not listed
  const w = world({ users: [student()] })
  assert.ok((await w.core.start(session(), { service: 'google' })).token)
  assert.equal(await code(w.core.start(session(), { service: 'github' })), 'student')
  assert.deepEqual((await w.core.list(session())).providers.map((row) => row.service), ['google', 'microsoft'])
  // the district has not allowed it, or the student is under 13: nothing to link, nothing listed
  for (const over of [{ signIn: false }, { ageBand: 'under13' }, { ageBand: undefined }]) {
    const off = world({ users: [student(over)] })
    assert.equal(await code(off.core.start(session(), { service: 'google' })), 'student')
    assert.deepEqual((await off.core.list(session())).providers, [])
  }
  // turned off between the start and the answer: finish connects nothing
  const late = world({ users: [student()] })
  const { token } = await late.core.start(session(), { service: 'google' })
  assert.equal(await late.core.capture(token, { serviceName: 'google', serviceData: { id: 'g-9', email: 'sam@school.example', verified_email: true } }, 'secret-1'), true)
  late.users.get('a').classroom.signIn = false
  assert.equal(await code(late.core.finish(session(), { token, secret: 'secret-1' })), 'student')
  assert.equal(late.users.get('a').services.google, undefined)
})

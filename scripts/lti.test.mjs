// LTI 1.3 tool provider (server/lti), against a stub LMS that signs real JWTs
// (scripts/lti-stub-platform.mjs): Dynamic Registration, login and launch checks, Deep Linking,
// the class list (NRPS), grades (AGS), and the HTTP routes on a node server.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { randomBytes } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { TEAM_GONE, createLtiService } from '../web/app/server/lti/service.mjs'
import { createRoutes, stateCookie } from '../web/app/server/lti/routes.mjs'
import { classRoleOf, CLAIMS, SCOPES } from '../web/app/server/lti/claims.mjs'
import { createClassroomSeam, createContentSeam, createScoreSeam, STUDENTS_WAIT } from '../web/app/server/lti/seams.mjs'
import { normalizePlatform } from '../web/app/server/lti/registrations.mjs'
import { ltiAccountFields, ltiNameUpdate } from '../web/app/server/lti/accounts.mjs'
import { reconcileClass, memberOf, toCanonicalRoster, applyPlan } from '../web/app/server/lti/roster.mjs'
import { nextPage, scoresUrl, scorePayload } from '../web/app/server/lti/services.mjs'
import { contentItems, parseTarget } from '../web/app/server/lti/deep-linking.mjs'
import { toolConfiguration } from '../web/app/server/lti/dynamic-registration.mjs'
import { createTicketStore } from '../web/app/server/sso/tickets.mjs'
import { openState } from '../web/app/server/sso/oidc.mjs'
import { ALL_INDEXES } from '../web/app/server/indexes/all.mjs'
import { createStubPlatform, ROLE } from './lti-stub-platform.mjs'

const require = createRequire(import.meta.url)
const jose = require('../web/app/server/sso/native.cjs').jose
const ORIGIN = 'https://app.test'

function memoryStores() {
  const map = () => new Map()
  const platforms = map()
  const keys = map()
  const nonces = new Set()
  const links = map()
  const launches = map()
  const classes = map()
  const grades = map()
  let n = 0
  return {
    raw: { platforms, keys, links, launches, classes, grades },
    platforms: {
      all: async () => [...platforms.values()],
      get: async (id) => platforms.get(id) || null,
      insert: async (doc) => { const id = `p${++n}`; platforms.set(id, { ...doc, _id: id }); return id },
      update: async (id, set) => { if (platforms.has(id)) platforms.set(id, { ...platforms.get(id), ...set }) },
      remove: async (id) => platforms.delete(id),
    },
    keys: { all: async () => [...keys.values()], insert: async (doc) => keys.set(doc._id, doc) },
    nonces: { use: async (nonce) => (nonces.has(nonce) ? false : (nonces.add(nonce), true)) },
    links: {
      put: async (doc) => links.set(doc._id, doc),
      get: async (id) => links.get(id) || null,
      take: async (id) => { const doc = links.get(id) || null; links.delete(id); return doc },
    },
    launches: { put: async (doc) => launches.set(doc._id, doc), get: async (id) => launches.get(id) || null, remove: async (id) => launches.delete(id) },
    classes: {
      get: async (id) => classes.get(id) || null,
      find: async ({ teacherIds }) => [...classes.values()].filter((c) => (c.teacherIds || []).includes(teacherIds)),
      upsert: async (id, set, teacherId) => {
        const before = classes.get(id) || { _id: id, teacherIds: [] }
        classes.set(id, { ...before, ...set, teacherIds: teacherId && !before.teacherIds.includes(teacherId) ? [...before.teacherIds, teacherId] : before.teacherIds })
      },
      setMembers: async (id, members, at) => classes.set(id, { ...classes.get(id), members, syncedAt: at }),
    },
    grades: {
      put: async (doc) => grades.set(`${doc.platformId}|${doc.resourceLinkId}|${doc.userId}`, doc),
      find: async ({ userId, target }) => [...grades.values()].filter((g) => g.userId === userId && g.target === target),
    },
    tickets: createTicketStore(),
  }
}

const SLATES = [{ id: 'slateA1', title: 'Cell map' }, { id: 'slateB2', title: 'Food web' }]

async function setup({ master = { key: randomBytes(32), keyId: 'k1' }, rosterCore = null, stubOptions = {} } = {}) {
  const stores = memoryStores()
  const audits = []
  const accounts = []
  const ended = new Map() // the launches of an account that was set up again for its address
  const joined = new Map()
  const scores = createScoreSeam()
  const content = createContentSeam({
    slate: { list: async (_user, { q } = {}) => SLATES.filter((s) => !q || s.title.includes(q)) },
    presentation: { list: async () => [{ id: 'slateA1', title: 'Cell map (presentation)' }] },
  })
  let service
  const stub = await createStubPlatform({ toolJwks: () => service.jwks(), ...stubOptions })
  const io = {
    fetch: stub.fetch,
    master,
    stateKey: randomBytes(32).toString('base64url'),
    origin: () => ORIGIN,
    allowHttp: false,
    audit: async (entry) => audits.push(entry),
    classroom: createClassroomSeam(rosterCore),
    scores,
    content,
    accounts: {
      forLaunch: async (launch, platform) => {
        const key = `${platform._id}|${launch.user.sub}`
        if (ended.has(key)) return { ended: ended.get(key) }
        if (joined.has(key)) return joined.get(key)
        if (!accounts.includes(key)) accounts.push(key)
        return `user-${accounts.indexOf(key)}`
      },
      rejoin: async (launch, platform, userId) => {
        const key = `${platform._id}|${launch.user.sub}`
        if (ended.get(key) !== userId) return false
        ended.delete(key)
        joined.set(key, userId)
        return true
      },
      startAnew: async (launch, platform) => { ended.delete(`${platform._id}|${launch.user.sub}`); return io.accounts.forLaunch(launch, platform) },
    },
  }
  service = createLtiService({ stores, io })
  return { service, stores, stub, audits, io, accounts, scores, ended }
}

async function registerManually(ctx) {
  await ctx.service.savePlatform({ actor: { id: 'admin1' }, orgId: 'team1', input: ctx.stub.platform })
  return (await ctx.stores.platforms.all())[0]
}

/** login → the LMS's auth redirect → a signed id_token for that state and nonce. */
async function startLaunch(ctx, { claims, sign, loginParams = {} } = {}) {
  const started = await ctx.service.login({ iss: ctx.stub.issuer, login_hint: 'hint-1', target_link_uri: `${ORIGIN}/lti/launch`, client_id: ctx.stub.clientId, lti_message_hint: 'mh-1', ...loginParams })
  const redirect = new URL(started.url)
  const idToken = await ctx.stub.idToken({ nonce: redirect.searchParams.get('nonce'), claims, sign })
  return { started, redirect, idToken, state: redirect.searchParams.get('state'), cookie: started.cookie }
}

// ---- roles ----

test('roles: an instructor or TA teaches, a learner learns, nothing known is a student', () => {
  assert.equal(classRoleOf([ROLE.instructor]), 'teacher')
  assert.equal(classRoleOf([ROLE.ta, ROLE.learner]), 'teacher')
  assert.equal(classRoleOf([ROLE.learner]), 'student')
  assert.equal(classRoleOf(['Instructor']), 'teacher')
  assert.equal(classRoleOf([ROLE.institutionAdmin]), 'admin')
  assert.equal(classRoleOf([]), 'student')
  assert.equal(classRoleOf(['http://purl.imsglobal.org/vocab/lis/v2/membership#Mentor', ROLE.learner]), 'teacher')
  assert.equal(classRoleOf(undefined), 'student')
})

// ---- registration ----

test('manual registration: https only, one per issuer and client id, audited, nothing secret', async () => {
  const ctx = await setup()
  assert.throws(() => normalizePlatform({ ...ctx.stub.platform, keysetUrl: 'http://lms.example.edu/jwks' }), /https/)
  assert.throws(() => normalizePlatform({ ...ctx.stub.platform, clientId: '' }), /Client id/)
  const view = await ctx.service.savePlatform({ actor: { id: 'admin1' }, orgId: 'team1', input: ctx.stub.platform })
  assert.equal(view.platforms.length, 1)
  assert.equal(view.platforms[0].via, 'manual')
  assert.deepEqual(view.tool, { loginUrl: `${ORIGIN}/lti/login`, launchUrl: `${ORIGIN}/lti/launch`, deepLinkUrl: `${ORIGIN}/lti/launch`, jwksUrl: `${ORIGIN}/lti/jwks`, domain: 'app.test' })
  await assert.rejects(ctx.service.savePlatform({ actor: { id: 'admin1' }, orgId: 'team1', input: ctx.stub.platform }), (e) => e.code === 'exists')
  assert.equal(ctx.audits[0].action, 'lti.platformSaved')
  assert.equal((await ctx.service.jwks()).keys.length, 1, 'the tool key is made with the first registration')
  const jwk = (await ctx.service.jwks()).keys[0]
  assert.deepEqual(Object.keys(jwk).sort(), ['alg', 'e', 'kid', 'kty', 'n', 'use'], 'only the public half is served')
  assert.ok(!JSON.stringify([...ctx.stores.raw.keys.values()]).includes('"d":'), 'the private key is only stored sealed')
})

test('without SLATEBOX_KEY_ENCRYPTION_KEY there is no LTI: nothing to register, no key', async () => {
  const ctx = await setup({ master: null })
  assert.equal(ctx.service.available(), false)
  await assert.rejects(ctx.service.savePlatform({ actor: { id: 'a' }, orgId: 't', input: ctx.stub.platform }), (e) => e.code === 'not_available')
  await assert.rejects(ctx.service.makeRegistrationLink({ actor: { id: 'a' }, orgId: 't' }), (e) => e.code === 'not_available')
})

test('Dynamic Registration: one-time link, the LMS configuration read and checked, the tool registered', async () => {
  const ctx = await setup()
  const { url } = await ctx.service.makeRegistrationLink({ actor: { id: 'admin1' }, orgId: 'team9' })
  const token = new URL(url).searchParams.get('t')
  const fields = { token, openidConfiguration: `${ctx.stub.issuer}/.well-known/openid-configuration`, registrationToken: 'reg-token-1' }
  assert.deepEqual(await ctx.service.registrationPreview(fields), { issuer: ctx.stub.issuer, product: 'Canvas' })
  const done = await ctx.service.registrationFinish(fields)
  assert.equal(done.name, 'Canvas')
  const [platform] = await ctx.stores.platforms.all()
  assert.equal(platform.clientId, ctx.stub.clientId)
  assert.deepEqual(platform.deploymentIds, ['dep-1'])
  assert.equal(platform.orgId, 'team9')
  assert.equal(platform.via, 'dynamic')
  assert.equal(platform.keysetUrl, `${ctx.stub.issuer}/api/lti/security/jwks`)
  // what Slatebox told the LMS
  const sent = ctx.stub.registered
  assert.equal(sent.initiate_login_uri, `${ORIGIN}/lti/login`)
  assert.deepEqual(sent.redirect_uris, [`${ORIGIN}/lti/launch`])
  assert.equal(sent.jwks_uri, `${ORIGIN}/lti/jwks`)
  assert.equal(sent.token_endpoint_auth_method, 'private_key_jwt')
  assert.deepEqual(sent.scope.split(' ').sort(), [SCOPES.lineItem, SCOPES.resultRead, SCOPES.score, SCOPES.nrps].sort())
  assert.equal(sent[CLAIMS.toolConfiguration].messages[0].type, 'LtiDeepLinkingRequest')
  assert.equal(sent[CLAIMS.toolConfiguration].domain, 'app.test')
  // the link is spent
  await assert.rejects(ctx.service.registrationFinish(fields), (e) => e.code === 'link_expired')
  await assert.rejects(ctx.service.registrationPreview({ ...fields, token: 'x'.repeat(32) }), (e) => e.code === 'link_expired')
})

test('Dynamic Registration refuses a configuration that is not at its issuer\'s address, and a missing token', async () => {
  const ctx = await setup()
  const { url } = await ctx.service.makeRegistrationLink({ actor: { id: 'admin1' }, orgId: 'team9' })
  const token = new URL(url).searchParams.get('t')
  ctx.stub.badConfig = { issuer: 'https://other.example.org' }
  await assert.rejects(ctx.service.registrationFinish({ token, openidConfiguration: `${ctx.stub.issuer}/.well-known/openid-configuration`, registrationToken: 'reg-token-1' }), /issuer/)
  ctx.stub.badConfig = null
  await assert.rejects(ctx.service.registrationFinish({ token, openidConfiguration: `${ctx.stub.issuer}/.well-known/openid-configuration`, registrationToken: 'wrong' }), /could not be read \(401\)/)
  // a failed read does not spend the link
  await ctx.service.registrationFinish({ token, openidConfiguration: `${ctx.stub.issuer}/.well-known/openid-configuration`, registrationToken: 'reg-token-1' })
  assert.equal((await ctx.stores.platforms.all()).length, 1)
})

test('tool configuration asks only for the scopes the LMS offers', () => {
  const config = { scopes_supported: [SCOPES.score], [CLAIMS.platformConfiguration]: { messages_supported: [{ type: 'LtiResourceLinkRequest' }] } }
  const body = toolConfiguration({ origin: ORIGIN, config })
  assert.equal(body.scope, SCOPES.score)
  assert.deepEqual(body[CLAIMS.toolConfiguration].messages, [])
})

// ---- login and launch ----

test('login: an unknown LMS, an outside target or deployment is refused; the redirect carries state and nonce', async () => {
  const ctx = await setup()
  await assert.rejects(ctx.service.login({ iss: ctx.stub.issuer, login_hint: 'x' }), (e) => e.code === 'unknown_platform')
  await registerManually(ctx)
  await assert.rejects(ctx.service.login({ iss: 'https://evil.example', login_hint: 'x' }), (e) => e.code === 'unknown_platform')
  await assert.rejects(ctx.service.login({ iss: ctx.stub.issuer, login_hint: 'x', target_link_uri: 'https://evil.example/lti' }), /outside Slatebox/)
  await assert.rejects(ctx.service.login({ iss: ctx.stub.issuer, login_hint: 'x', lti_deployment_id: 'other' }), (e) => e.code === 'unknown_deployment')
  await assert.rejects(ctx.service.login({ iss: ctx.stub.issuer }), /who is signing in/)
  const { redirect } = await startLaunch(ctx)
  assert.equal(redirect.origin + redirect.pathname, ctx.stub.platform.authLoginUrl)
  const q = Object.fromEntries(redirect.searchParams)
  assert.equal(q.scope, 'openid')
  assert.equal(q.response_type, 'id_token')
  assert.equal(q.response_mode, 'form_post')
  assert.equal(q.prompt, 'none')
  assert.equal(q.client_id, ctx.stub.clientId)
  assert.equal(q.redirect_uri, `${ORIGIN}/lti/launch`)
  assert.equal(q.login_hint, 'hint-1')
  assert.equal(q.lti_message_hint, 'mh-1')
  assert.ok(q.nonce.length >= 32)
  assert.ok(openState(ctx.io.stateKey, q.state), 'the state is sealed with the server key')
})

test('launch: a teacher signs in once, with a one-time ticket bound to its verifier', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const { idToken, state, cookie } = await startLaunch(ctx)
  const launched = []
  ctx.io.accounts.launched = (launch, platform, userId) => { launched.push([userId, ltiNameUpdate(platform, launch) !== null]) }
  const result = await ctx.service.launch({ idToken, state, cookie })
  assert.deepEqual(launched, [['user-0', true]], 'the name of the launch is told once')
  assert.equal(result.kind, 'signIn')
  assert.match(result.next, /^\/lti\/class\/[A-Za-z0-9]+$/, 'a teacher launch with no target opens the class')
  assert.equal(await ctx.stores.tickets.redeem(result.ticket, 'wrong'), null)
  // a ticket is tried once, right or wrong: a fresh launch for the right verifier
  const again = await startLaunch(ctx)
  const second = await ctx.service.launch({ idToken: again.idToken, state: again.state, cookie: again.cookie })
  assert.equal(await ctx.stores.tickets.redeem(second.ticket, second.verifier), 'user-0', 'the same LMS person is the same account')
  assert.equal(ctx.accounts.length, 1)
  const [cls] = [...ctx.stores.raw.classes.values()]
  assert.equal(cls.title, 'Biology 101')
  assert.deepEqual(cls.teacherIds, ['user-0'])
  assert.ok((await ctx.stores.platforms.all())[0].lastLaunchAt)
})

test('launch: a link to a slate or presentation opens it', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const slate = await startLaunch(ctx, { claims: { [CLAIMS.custom]: { slatebox_target: 'slate:slateA1' } } })
  assert.equal((await ctx.service.launch(slate)).next, '/canvas/slateA1')
  const deck = await startLaunch(ctx, { claims: { [CLAIMS.custom]: { slatebox_target: 'presentation:slateA1' } } })
  assert.equal((await ctx.service.launch(deck)).next, '/present/slateA1')
  const odd = await startLaunch(ctx, { claims: { [CLAIMS.custom]: { slatebox_target: 'slate:../../admin' } } })
  assert.match((await ctx.service.launch(odd)).next, /^\/lti\/class\//)
})

test('launch: without the login cookie (a blocked frame) nobody is signed in; a new tab retries the same login', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const { idToken, state } = await startLaunch(ctx)
  const result = await ctx.service.launch({ idToken, state, cookie: undefined })
  assert.equal(result.kind, 'newTab')
  const retry = new URL(result.url)
  assert.equal(retry.origin + retry.pathname, `${ORIGIN}/lti/login`)
  assert.equal(retry.searchParams.get('iss'), ctx.stub.issuer)
  assert.equal(retry.searchParams.get('login_hint'), 'hint-1')
  assert.equal(retry.searchParams.get('lti_message_hint'), 'mh-1')
  const other = await ctx.service.launch({ idToken, state, cookie: 'someone-elses' })
  assert.equal(other.kind, 'newTab', 'another browser\'s cookie does not sign in either')
})

test('launch: every bad id_token is refused', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const other = await jose.generateKeyPair('RS256')
  const cases = [
    ['another issuer', { claims: { iss: 'https://evil.example' } }, /another issuer/],
    ['another audience', { claims: { aud: 'someone-else' } }, /did not check out/],
    ['several audiences, not authorized', { claims: { aud: [ctx.stub.clientId, 'other'], azp: 'other' } }, /authorized one|another tool/],
    ['expired', { sign: { now: Date.now() - 3600_000 } }, /did not check out/],
    ['signed by another key', { sign: { key: other.privateKey } }, /did not check out/],
    ['an unknown deployment', { claims: { [CLAIMS.deploymentId]: 'dep-other' } }, /deployment/],
    ['LTI 1.1 version', { claims: { [CLAIMS.version]: '1.1' } }, /LTI 1.3/],
    ['an unknown message', { claims: { [CLAIMS.messageType]: 'LtiSubmissionReviewRequest' } }, /kind of LTI message/],
    ['no resource link', { claims: { [CLAIMS.resourceLink]: undefined } }, /resource link/],
    ['anonymous', { claims: { sub: undefined } }, /Anonymous/],
    ['no roles', { claims: { [CLAIMS.roles]: undefined } }, /no roles/],
  ]
  for (const [name, options, pattern] of cases) {
    const started = await startLaunch(ctx, options)
    await assert.rejects(ctx.service.launch(started), pattern, name)
  }
  // a nonce that is not the state's
  const a = await startLaunch(ctx)
  const b = await startLaunch(ctx)
  await assert.rejects(ctx.service.launch({ idToken: a.idToken, state: b.state, cookie: b.cookie }), /does not belong/)
  // a replayed launch
  const once = await startLaunch(ctx)
  await ctx.service.launch(once)
  await assert.rejects(ctx.service.launch(once), (e) => e.code === 'replayed')
  // a forged or changed state
  const c = await startLaunch(ctx)
  // change one character in the middle: the last base64url character can carry unused bits, so changing it may leave
  // the decoded state the same (the test then passed or failed by chance, about one run in six, 2026-12-03)
  let at = Math.floor(c.state.length / 2)
  while (!/[A-Za-z0-9]/.test(c.state[at])) at += 1
  const changed = c.state.slice(0, at) + (c.state[at] === 'A' ? 'B' : 'A') + c.state.slice(at + 1)
  await assert.rejects(ctx.service.launch({ ...c, state: changed }), (e) => e.code === 'state_expired')
  // HS256 with the public key as a secret (the classic confusion) is refused before any check
  const hs = await startLaunch(ctx)
  const forged = await new jose.SignJWT({ iss: ctx.stub.issuer, aud: ctx.stub.clientId, sub: 'x', nonce: hs.redirect.searchParams.get('nonce') })
    .setProtectedHeader({ alg: 'HS256' }).setIssuedAt().setExpirationTime('5m').sign(randomBytes(32))
  await assert.rejects(ctx.service.launch({ ...hs, idToken: forged }), /RS256/)
})

test('a removed or turned-off LMS launches nothing', async () => {
  const ctx = await setup()
  const platform = await registerManually(ctx)
  const started = await startLaunch(ctx)
  await ctx.service.removePlatform({ actor: { id: 'admin1' }, platformId: platform._id })
  await assert.rejects(ctx.service.launch(started), (e) => e.code === 'unknown_platform')
  assert.equal(await ctx.service.anyPlatform(), false)
  assert.deepEqual(ctx.audits.map((a) => a.action), ['lti.platformSaved', 'lti.platformRemoved'])
})

test('classroom seam: a student waits for classroom mode; with the roster core plugged in, the core admits them', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const student = { claims: { sub: 'lms-user-student', [CLAIMS.roles]: [ROLE.learner] } }
  const refused = await ctx.service.launch(await startLaunch(ctx, student))
  assert.deepEqual(refused, { kind: 'refused', message: STUDENTS_WAIT })
  assert.equal(ctx.accounts.length, 0, 'no account is made for a student')
  const admitted = []
  const core = { admitLaunch: async (launch) => { admitted.push(launch.role); return { userId: 'roster-student-1' } }, syncClass: async () => ({ provisioned: 3 }) }
  const withCore = await setup({ rosterCore: core })
  await registerManually(withCore)
  const result = await withCore.service.launch(await startLaunch(withCore, student))
  assert.equal(result.kind, 'signIn')
  assert.equal(await withCore.stores.tickets.redeem(result.ticket, result.verifier), 'roster-student-1')
  assert.deepEqual(admitted, ['student'])
})

// ---- Deep Linking ----

const dlClaims = (settings = {}) => ({
  [CLAIMS.messageType]: 'LtiDeepLinkingRequest',
  [CLAIMS.resourceLink]: undefined,
  [CLAIMS.deepLinkingSettings]: { deep_link_return_url: 'https://lms.example.edu/courses/101/deep_linking_response', accept_types: ['ltiResourceLink'], accept_presentation_document_targets: ['iframe', 'window'], accept_multiple: true, data: 'opaque-123', ...settings },
})

test('Deep Linking: a teacher picks slates; the signed response checks against the tool\'s JWKS', async () => {
  const ctx = await setup()
  const platform = await registerManually(ctx)
  const result = await ctx.service.launch(await startLaunch(ctx, { claims: dlClaims() }))
  assert.match(result.next, /^\/lti\/pick\/[A-Za-z0-9]+$/)
  const launchId = result.next.split('/').pop()
  const user = { _id: 'user-0' }
  const choices = await ctx.service.pickerChoices({ user, launchId })
  assert.equal(choices.course, 'Biology 101')
  assert.equal(choices.multiple, true)
  assert.deepEqual(choices.choices.map((c) => `${c.kind}:${c.id}`), ['slate:slateA1', 'slate:slateB2', 'presentation:slateA1'])
  assert.ok(choices.choices.every((c) => !c.gradable), 'nothing is graded until Learn registers a score source')
  await assert.rejects(ctx.service.pickerChoices({ user: { _id: 'someone-else' }, launchId }), (e) => e.code === 'not_found')
  await assert.rejects(ctx.service.pickerRespond({ user, launchId, picks: [{ kind: 'slate', id: 'notMine9' }] }), /not yours/)
  const answer = await ctx.service.pickerRespond({ user, launchId, picks: [{ kind: 'slate', id: 'slateA1' }, { kind: 'presentation', id: 'slateA1' }] })
  assert.equal(answer.url, 'https://lms.example.edu/courses/101/deep_linking_response')
  const { payload, protectedHeader } = await jose.jwtVerify(answer.jwt, jose.createLocalJWKSet(await ctx.service.jwks()), { issuer: platform.clientId, audience: platform.issuer })
  assert.equal(protectedHeader.alg, 'RS256')
  assert.equal(payload[CLAIMS.messageType], 'LtiDeepLinkingResponse')
  assert.equal(payload[CLAIMS.version], '1.3.0')
  assert.equal(payload[CLAIMS.deploymentId], 'dep-1')
  assert.equal(payload[CLAIMS.dlData], 'opaque-123')
  assert.ok(payload.nonce)
  const items = payload[CLAIMS.contentItems]
  assert.equal(items.length, 2)
  assert.deepEqual(items[0], { type: 'ltiResourceLink', title: 'Cell map', url: `${ORIGIN}/lti/launch`, custom: { slatebox_target: 'slate:slateA1' }, window: { targetName: 'slatebox' }, iframe: { width: 1200, height: 800 } })
  assert.equal(items[1].custom.slatebox_target, 'presentation:slateA1')
  await assert.rejects(ctx.service.pickerRespond({ user, launchId, picks: [{ kind: 'slate', id: 'slateA1' }] }), /closed/, 'a picker answers once')
})

test('Deep Linking: one pick when the LMS takes one; a gradable pick carries a line item; a student cannot pick', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const single = await ctx.service.launch(await startLaunch(ctx, { claims: dlClaims({ accept_multiple: false }) }))
  const launchId = single.next.split('/').pop()
  await assert.rejects(ctx.service.pickerRespond({ user: { _id: 'user-0' }, launchId, picks: [{ kind: 'slate', id: 'slateA1' }, { kind: 'slate', id: 'slateB2' }] }), /takes one item/)
  // Learn's score source, plugged in
  ctx.scores.register({ gradable: async ({ kind, id }) => (kind === 'slate' && id === 'slateB2' ? { scoreMaximum: 10, label: 'Food web check' } : null) })
  const answer = await ctx.service.pickerRespond({ user: { _id: 'user-0' }, launchId, picks: [{ kind: 'slate', id: 'slateB2' }] })
  const item = jose.decodeJwt(answer.jwt)[CLAIMS.contentItems][0]
  assert.deepEqual(item.lineItem, { scoreMaximum: 10, label: 'Food web check', resourceId: 'slate:slateB2', tag: 'slatebox' })
  assert.throws(() => contentItems([{ kind: 'slate', id: 'a' }], { origin: ORIGIN, settings: { acceptTypes: ['link'], acceptMultiple: true, acceptLineItem: true } }), /does not take/)
  assert.equal(parseTarget('course:abc').kind, 'course')
  assert.equal(parseTarget('slate:a/b'), null)
  // a student cannot open the picker, even with classroom mode on
  const withCore = await setup({ rosterCore: { admitLaunch: async () => ({ userId: 's1' }), syncClass: async () => ({}) } })
  await registerManually(withCore)
  await assert.rejects(withCore.service.launch(await startLaunch(withCore, { claims: { ...dlClaims(), [CLAIMS.roles]: [ROLE.learner] } })), /Only a teacher/)
})

// ---- class list (NRPS) ----

const nrpsMember = (id, role, extra = {}) => ({ user_id: id, roles: [role], given_name: id.toUpperCase(), family_name: 'Test', name: `${id.toUpperCase()} Test`, status: 'Active', ...extra })

test('class list: read page by page with a signed service token, kept idempotently, a dropped student removed', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const result = await ctx.service.launch(await startLaunch(ctx))
  const classId = result.next.split('/').pop()
  ctx.stub.members = [nrpsMember('t1', ROLE.instructor), nrpsMember('s1', ROLE.learner), nrpsMember('s2', ROLE.learner), nrpsMember('s3', ROLE.learner, { email: 'S3@school.example.edu' })]
  const first = await ctx.service.syncClass({ actor: { id: 'user-0' }, userId: 'user-0', classId })
  assert.deepEqual([first.added, first.updated, first.removed, first.complete], [4, 0, 0, true])
  assert.equal(first.students, 3)
  assert.equal(ctx.stub.calls.filter((c) => c.url.includes('names_and_roles')).length, 2, 'two pages of two')
  const tokenCall = ctx.stub.calls.find((c) => c.url.endsWith('/login/oauth2/token'))
  assert.equal(new URLSearchParams(tokenCall.body).get('scope'), SCOPES.nrps)
  const again = await ctx.service.syncClass({ actor: { id: 'user-0' }, userId: 'user-0', classId })
  assert.deepEqual([again.added, again.updated, again.removed], [0, 0, 0], 'the same list twice changes nothing')
  assert.equal(ctx.stub.tokensGiven, 1, 'the service token is kept until it expires')
  ctx.stub.members = [nrpsMember('t1', ROLE.instructor), nrpsMember('s1', ROLE.learner), nrpsMember('s2', ROLE.learner, { status: 'Inactive' })]
  const third = await ctx.service.syncClass({ actor: { id: 'user-0' }, userId: 'user-0', classId })
  assert.deepEqual([third.added, third.removed, third.members], [0, 2, 2], 's2 went inactive, s3 left')
  assert.deepEqual(third.list.map((m) => m.name).sort(), ['S1 Test', 'T1 Test'])
  assert.equal(ctx.audits.filter((a) => a.action === 'lti.rosterSynced').length, 3)
  await assert.rejects(ctx.service.syncClass({ actor: { id: 'x' }, userId: 'someone-else', classId }), (e) => e.code === 'not_found', 'only a teacher of the class')
  assert.deepEqual((await ctx.service.classesFor('user-0')).map((c) => c.title), ['Biology 101'])
  assert.deepEqual(await ctx.service.classesFor('someone-else'), [])
})

test('class list: a next page on another host is not followed, and a partial list removes nobody', async () => {
  assert.equal(nextPage('<https://lms.example.edu/x?page=2>; rel="next"', 'https://lms.example.edu/x'), 'https://lms.example.edu/x?page=2')
  assert.equal(nextPage('<https://evil.example/x>; rel="next"', 'https://lms.example.edu/x'), null)
  assert.equal(nextPage('<https://lms.example.edu/x?page=1>; rel="prev"', 'https://lms.example.edu/x'), null)
  const ctx = await setup()
  await registerManually(ctx)
  const classId = (await ctx.service.launch(await startLaunch(ctx))).next.split('/').pop()
  ctx.stub.members = [nrpsMember('s1', ROLE.learner), nrpsMember('s2', ROLE.learner)]
  await ctx.service.syncClass({ actor: {}, userId: 'user-0', classId })
  ctx.stub.members = [nrpsMember('s1', ROLE.learner), nrpsMember('s2', ROLE.learner), nrpsMember('s3', ROLE.learner)]
  ctx.stub.nextOrigin = 'https://evil.example'
  const partial = await ctx.service.syncClass({ actor: {}, userId: 'user-0', classId })
  assert.equal(partial.complete, true, 'a foreign next link ends the list')
  assert.ok(!ctx.stub.calls.some((c) => c.url.startsWith('https://evil.example')))
  const plan = reconcileClass({ before: [memberOf(nrpsMember('a', ROLE.learner)), memberOf(nrpsMember('b', ROLE.learner))], members: [memberOf(nrpsMember('a', ROLE.learner))], complete: false })
  assert.deepEqual(plan.remove, [], 'a partial list removes nobody')
})

test('class list: the roster core\'s canonical shape, source lti, age unknown', () => {
  const roster = toCanonicalRoster({ context: { id: 'c1', title: 'Bio' }, members: [nrpsMember('t1', ROLE.instructor), nrpsMember('s1', ROLE.learner, { status: 'Inactive' })], complete: true })
  assert.equal(roster.source, 'lti')
  assert.equal(roster.mode, 'bulk')
  assert.deepEqual(roster.classes, [{ externalId: 'c1', title: 'Bio', termIds: [], status: 'active' }])
  assert.deepEqual(roster.users.map((u) => [u.externalId, u.role, u.ageBand, u.status]), [['t1', 'teacher', 'unknown', 'active'], ['s1', 'student', 'unknown', 'tobedeleted']])
  assert.deepEqual(roster.enrollments[1], { externalId: 'c1:s1', classId: 'c1', userId: 's1', role: 'student', primary: false, status: 'tobedeleted' })
  const kept = applyPlan([], reconcileClass({ members: [memberOf(nrpsMember('x', ROLE.learner))] }))
  assert.ok(!('status' in kept[0]))
})

test('class list: a class whose LMS shares no list says so', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const classId = (await ctx.service.launch(await startLaunch(ctx, { claims: { 'https://purl.imsglobal.org/spec/lti-nrps/claim/namesroleservice': undefined } }))).next.split('/').pop()
  const view = await ctx.service.getClass('user-0', classId)
  assert.equal(view.canReadList, false)
  assert.equal(view.classroomReady, false)
  await assert.rejects(ctx.service.syncClass({ actor: {}, userId: 'user-0', classId }), (e) => e.code === 'no_roster')
})

// ---- grades (AGS) ----

test('grades: nothing goes out for an activity no LMS link opened; a reported score goes to the launch\'s line item in AGS shape', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  await ctx.service.launch(await startLaunch(ctx, { claims: { [CLAIMS.custom]: { slatebox_target: 'course:learnC1' } } }))
  assert.deepEqual(await ctx.service.reportScore({ userId: 'user-0', target: 'course:other', scoreGiven: 1, scoreMaximum: 1 }), { sent: 0 })
  const sent = await ctx.service.reportScore({ userId: 'user-0', target: 'course:learnC1', scoreGiven: 8, scoreMaximum: 10, comment: 'Knowledge check 1' })
  assert.deepEqual(sent, { sent: 1 })
  const [score] = ctx.stub.scores
  assert.equal(score.url, 'https://lms.example.edu/api/lti/courses/101/line_items/7/scores?x=1')
  assert.equal(score.contentType, 'application/vnd.ims.lis.v1.score+json')
  assert.equal(score.body.userId, 'lms-user-teacher', 'the LMS\'s own user id, never a Slatebox one')
  assert.equal(score.body.scoreGiven, 8)
  assert.equal(score.body.scoreMaximum, 10)
  assert.equal(score.body.activityProgress, 'Completed')
  assert.equal(score.body.gradingProgress, 'FullyGraded')
  assert.ok(!Number.isNaN(Date.parse(score.body.timestamp)))
  await assert.rejects(ctx.service.reportScore({ userId: 'user-0', target: 'nope', scoreGiven: 1, scoreMaximum: 1 }), /kind:id/)
  assert.throws(() => scorePayload({ userId: 'u', scoreGiven: -1, scoreMaximum: 10 }), /score/)
  assert.equal(scoresUrl('https://lms.example.edu/li/7/'), 'https://lms.example.edu/li/7/scores')
})

test('grades: with no line item on the launch, Slatebox finds or makes one for the resource link', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  const ags = { scope: [SCOPES.lineItem, SCOPES.score], lineitems: 'https://lms.example.edu/api/lti/courses/101/line_items' }
  await ctx.service.launch(await startLaunch(ctx, { claims: { [CLAIMS.custom]: { slatebox_target: 'course:learnC2' }, [CLAIMS.ags]: ags } }))
  await ctx.service.reportScore({ userId: 'user-0', target: 'course:learnC2', scoreGiven: 3, scoreMaximum: 5 })
  assert.equal(ctx.stub.lineItems.length, 1)
  assert.equal(ctx.stub.lineItems[0].resourceLinkId, 'rl-1')
  assert.equal(ctx.stub.scores[0].url, 'https://lms.example.edu/api/lti/courses/101/line_items/99/scores')
  await ctx.service.reportScore({ userId: 'user-0', target: 'course:learnC2', scoreGiven: 4, scoreMaximum: 5 })
  assert.equal(ctx.stub.lineItems.length, 1, 'the second score finds the column it made')
  // a launch whose LMS gives no score scope sends nothing
  const none = await setup()
  await registerManually(none)
  await none.service.launch(await startLaunch(none, { claims: { [CLAIMS.custom]: { slatebox_target: 'course:x1' }, [CLAIMS.ags]: { scope: [SCOPES.resultRead], lineitem: 'https://lms.example.edu/li/1' } } }))
  assert.deepEqual(await none.service.reportScore({ userId: 'user-0', target: 'course:x1', scoreGiven: 1, scoreMaximum: 1 }), { sent: 0 })
})

// ---- HTTP ----

function serve(routes) {
  const server = http.createServer(async (req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    const handler = routes[path]
    if (!handler) { res.writeHead(404); return res.end() }
    if (req.method === 'POST') {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      req.body = Object.fromEntries(new URLSearchParams(Buffer.concat(chunks).toString()))
    }
    return handler(req, res)
  })
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` })))
}

test('HTTP: nothing answers until an LMS is registered; then login, launch and the JWKS work end to end', async () => {
  const ctx = await setup()
  const { server, base } = await serve(createRoutes({ service: ctx.service, secure: () => true }))
  try {
    assert.equal((await fetch(`${base}/lti/login?iss=x&login_hint=y`, { redirect: 'manual' })).status, 404)
    assert.equal((await fetch(`${base}/lti/jwks`)).status, 404)
    assert.equal((await fetch(`${base}/lti/launch`, { method: 'POST', body: 'id_token=x' , headers: { 'content-type': 'application/x-www-form-urlencoded' } })).status, 404)
    assert.equal((await fetch(`${base}/lti/register`)).status, 404, 'no link, no page')
    assert.equal((await fetch(`${base}/lti/register?t=${'x'.repeat(32)}`)).status, 404, 'a link nobody made, no page')
    await registerManually(ctx)
    const jwks = await (await fetch(`${base}/lti/jwks`)).json()
    assert.equal(jwks.keys.length, 1)
    const login = await fetch(`${base}/lti/login?${new URLSearchParams({ iss: ctx.stub.issuer, login_hint: 'h', target_link_uri: `${ORIGIN}/lti/launch` })}`, { redirect: 'manual' })
    assert.equal(login.status, 302)
    const setCookie = login.headers.get('set-cookie')
    assert.match(setCookie, /^slatebox_lti=[^;]+; Path=\/lti; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=600$/)
    const redirect = new URL(login.headers.get('location'))
    const idToken = await ctx.stub.idToken({ nonce: redirect.searchParams.get('nonce') })
    const body = new URLSearchParams({ id_token: idToken, state: redirect.searchParams.get('state') })
    const launch = await fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body, headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: setCookie.split(';')[0] } })
    assert.equal(launch.status, 302)
    const done = new URL(launch.headers.get('location'), base)
    assert.equal(done.pathname, '/lti/done')
    const fragment = new URLSearchParams(done.hash.slice(1))
    assert.equal(await ctx.stores.tickets.redeem(fragment.get('ticket'), fragment.get('v')), 'user-0')
    // the page is told which account it opens, by a cookie of this browser and not in the address
    assert.match(launch.headers.getSetCookie().find((one) => one.startsWith('slatebox_lti_who=')), /^slatebox_lti_who=user-0; Path=\/lti; SameSite=None; Secure; Partitioned; Max-Age=60$/)
    assert.deepEqual([...fragment.keys()], ['ticket', 'v', 'next'])
    assert.match(launch.headers.get('set-cookie'), /Max-Age=0/)
    // the same post again: replayed, a plain page
    const replay = await fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body, headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: setCookie.split(';')[0] } })
    assert.equal(replay.status, 401)
    assert.match(await replay.text(), /data-lti-problem="replayed"/)
    // an LMS error comes back as a plain page
    const lmsError = await fetch(`${base}/lti/launch`, { method: 'POST', body: 'error=login_required&error_description=Sign+in+first', headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    assert.match(await lmsError.text(), /Sign in first/)
  } finally {
    server.close()
  }
})

test('a launch into an account that was set up again for its address: its person signs in to it once, in that browser, and it opens again', async () => {
  const ctx = await setup()
  const { server, base } = await serve(createRoutes({ service: ctx.service, secure: () => true, personOf: async (req) => { const [userId, when] = (req.headers['x-slatebox-login-token'] || '').split(':'); return userId ? { userId, recent: when !== 'earlier' } : null } }))
  const open = async () => {
    const { idToken, state, cookie } = await startLaunch(ctx)
    const res = await fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: idToken, state }), headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: stateCookie(cookie, { secure: true }).split(';')[0] } })
    const again = res.headers.getSetCookie().find((c) => c.startsWith('slatebox_lti_again='))
    return { to: new URL(res.headers.get('location'), base), again, cookie: again?.split(';')[0] }
  }
  const ask = (cookie, who, answer) => fetch(`${base}/lti/again`, { method: answer ? 'POST' : 'GET', headers: { ...(cookie && { cookie }), ...(who !== undefined && { 'x-slatebox-login-token': who }) }, ...(answer && { body: new URLSearchParams({ answer }) }) })
  try {
    const platform = await registerManually(ctx)
    await open()
    const key = ctx.accounts[0]
    ctx.ended.set(key, 'mia')
    const launch = await open()
    assert.equal(launch.to.pathname, '/lti/rejoin')
    assert.equal(launch.to.search + launch.to.hash, '')
    assert.match(launch.again, /HttpOnly; SameSite=None; Secure; Partitioned/)
    assert.equal(ctx.accounts.length, 1, 'no second account')
    // nothing about the account is told, and nobody but its person joins it
    const seen = await (await ask(launch.cookie, '')).json()
    assert.deepEqual(seen, { school: platform.name, signedIn: false, earlier: false, other: false })
    assert.deepEqual(await (await ask('', 'mia')).json(), { gone: true }, 'another browser')
    for (const answer of [undefined, 'join', 'new']) assert.equal((await ask(launch.cookie, undefined, answer)).status, 403, 'not from the page')
    for (const who of ['', 'sam']) assert.equal((await ask(launch.cookie, who, 'join')).status, 403)
    // a session from a while ago signs in once more first
    assert.deepEqual(await (await ask(launch.cookie, 'mia:earlier')).json(), { school: platform.name, signedIn: false, earlier: true, other: false })
    assert.equal((await ask(launch.cookie, 'mia:earlier', 'join')).status, 403)
    assert.equal(ctx.ended.get(key), 'mia')
    assert.equal((await (await ask(launch.cookie, 'mia')).json()).signedIn, true)
    const joined = await (await ask(launch.cookie, 'mia', 'join')).json()
    assert.equal(await ctx.stores.tickets.redeem(joined.ticket, joined.verifier), 'mia')
    assert.deepEqual(await (await ask(launch.cookie, 'mia', 'join')).json(), { gone: true }, 'once')
    const next = await open()
    assert.equal(next.to.pathname, '/lti/done')
    // or a new account instead
    ctx.ended.set(key, 'mia')
    const other = await open()
    const anew = await (await ask(other.cookie, '', 'new')).json()
    assert.notEqual(await ctx.stores.tickets.redeem(anew.ticket, anew.verifier), null)
    assert.equal(ctx.ended.size, 0)
  } finally {
    server.close()
  }
})

test('a launch whose name is another person\'s waits: an administrator says who it is, or its person starts with an account of their own', async () => {
  const ctx = await setup()
  const { server, base } = await serve(createRoutes({ service: ctx.service, secure: () => true, personOf: async (req) => (req.headers['x-slatebox-login-token'] ? { userId: 'user-0', recent: true } : null) }))
  const open = async () => {
    const { idToken, state, cookie } = await startLaunch(ctx)
    const res = await fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body: new URLSearchParams({ id_token: idToken, state }), headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: stateCookie(cookie, { secure: true }).split(';')[0] } })
    return { to: new URL(res.headers.get('location'), base).pathname, cookie: res.headers.getSetCookie().find((c) => c.startsWith('slatebox_lti_again='))?.split(';')[0] }
  }
  const ask = (cookie, answer, who = '') => fetch(`${base}/lti/again`, { method: answer ? 'POST' : 'GET', headers: { ...(cookie && { cookie }), 'x-slatebox-login-token': who }, ...(answer && { body: new URLSearchParams({ answer }) }) })
  try {
    const platform = await registerManually(ctx)
    const forLaunch = ctx.io.accounts.forLaunch
    let waiting = null
    let opens = null
    const answered = []
    Object.assign(ctx.io.accounts, {
      forLaunch: async (...args) => (waiting ? { ask: waiting } : opens || forLaunch(...args)),
      asks: async (ids) => (waiting ? ids.map((platformId) => ({ ask: waiting, platformId, now: 'Nia Cole', was: 'Ada Okafor' })) : []),
      answer: async (id, same) => {
        if (!waiting || id !== waiting) return null
        answered.push(same)
        waiting = null
        if (!same) opens = 'nia'
        return { userId: 'user-0', platformId: platform._id }
      },
    })
    assert.equal((await open()).to, '/lti/done')
    const classes = JSON.stringify([...ctx.stores.raw.classes.values()])
    waiting = 'q1'
    const launch = await open()
    assert.equal(launch.to, '/lti/rejoin')
    assert.equal(JSON.stringify([...ctx.stores.raw.classes.values()]), classes, 'no class is touched while it waits')
    // the page is told the school system and that a name is asked about, whoever is signed in there; only a new account can be started
    for (const who of ['', 'x']) {
      assert.deepEqual(await (await ask(launch.cookie, null, who)).json(), { school: platform.name, named: true })
      const refused = await ask(launch.cookie, 'join', who)
      assert.equal(refused.status, 403)
      assert.deepEqual(Object.keys(await refused.json()), ['error'])
    }
    assert.deepEqual(await (await ask('', 'new')).json(), { gone: true }, 'another browser')
    assert.deepEqual(answered, [])
    const anew = await (await ask(launch.cookie, 'new')).json()
    assert.equal(await ctx.stores.tickets.redeem(anew.ticket, anew.verifier), 'nia')
    assert.deepEqual(answered, [false])
    assert.deepEqual(await (await ask(launch.cookie, 'new')).json(), { gone: true }, 'once')
    // an administrator answers: the launch that waited goes by it
    waiting = 'q2'
    opens = null
    const other = await open()
    assert.deepEqual(await ctx.service.nameAsks(), { asks: [{ ask: 'q2', lms: platform.name, now: 'Nia Cole', was: 'Ada Okafor' }] })
    await assert.rejects(ctx.service.answerName({ actor: { id: 'admin1' }, ask: 'q1', same: true }), (e) => e.code === 'changed')
    assert.deepEqual(await ctx.service.answerName({ actor: { id: 'admin1' }, ask: 'q2', same: true }), { asks: [] })
    const back = await (await ask(other.cookie, 'new')).json()
    assert.equal(await ctx.stores.tickets.redeem(back.ticket, back.verifier), 'user-0')
    assert.deepEqual(answered, [false, true])
    // the name changed again since: nothing opens
    waiting = 'q3'
    const late = await open()
    waiting = 'q4'
    assert.equal((await ask(late.cookie, 'new')).status, 409)
    assert.deepEqual([waiting, answered.length], ['q4', 2])
    assert.deepEqual(ctx.audits.filter((entry) => entry.action === 'lti.personNamed').map((entry) => entry.target.id), [platform._id, platform._id])
  } finally {
    server.close()
  }
})

test('the accounts side: joined only by the account that ended, never while it is being set up; found by an index', () => {
  const meteor = readFileSync(new URL('../web/app/server/lti/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /updateOne\(\{ _id: userId, launchesEnded: key, addressClearing: \{ \$exists: false \}, isDisabled: \{ \$ne: true \} \}, \{ \$addToSet: \{ 'services\.lti\.ids': key \}, \$pull: \{ launchesEnded: key \} \}\)/)
  assert.match(meteor, /recent: await confirmAddress\.signedInRecently\(\{ userId: user\._id, tokenHash, tokenWhen \}\)/)
  assert.match(meteor, /await confirmAddress\.tellSchoolOpens\(userId, platform\.name\)/)
  assert.match(meteor, /const ended = await endedFor\(key\)\n  return ended \? \{ ended: ended\._id \} : makeAccount\(launch, platform\)/)
  assert.ok(ALL_INDEXES.some(([collection, key]) => collection === 'users' && key?.launchesEnded))
})

test('HTTP: a launch without the cookie offers a new tab; Dynamic Registration confirms, then tells the LMS to close', async () => {
  const ctx = await setup()
  const { server, base } = await serve(createRoutes({ service: ctx.service, secure: () => false }))
  try {
    const { url } = await ctx.service.makeRegistrationLink({ actor: { id: 'admin1' }, orgId: 'team1' })
    const t = new URL(url).searchParams.get('t')
    const intro = await fetch(`${base}/lti/register?t=${t}`)
    assert.match(await intro.text(), /Paste this page/)
    const query = new URLSearchParams({ t, openid_configuration: `${ctx.stub.issuer}/.well-known/openid-configuration`, registration_token: 'reg-token-1' })
    const confirm = await fetch(`${base}/lti/register?${query}`)
    const html = await confirm.text()
    assert.match(confirm.headers.get('content-security-policy'), /form-action 'self'/)
    assert.doesNotMatch(confirm.headers.get('content-security-policy'), /frame-ancestors/, 'the LMS may show it in a frame')
    assert.match(html, /Add Slatebox to Canvas/)
    assert.match(html, /data-lti-register/)
    const finish = await fetch(`${base}/lti/register`, { method: 'POST', body: query, headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    const finished = await finish.text()
    assert.match(finished, /data-lti-registered=/)
    assert.match(finished, /org\.imsglobal\.lti\.close/)
    assert.match(finish.headers.get('content-security-policy'), /script-src 'nonce-/)
    assert.equal((await fetch(`${base}/lti/register?t=${t}`)).status, 404, 'a spent link, no page')
    // the launch, with no cookie
    const login = await fetch(`${base}/lti/login?${new URLSearchParams({ iss: ctx.stub.issuer, login_hint: 'h' })}`, { redirect: 'manual' })
    assert.match(login.headers.get('set-cookie'), /SameSite=Lax; Max-Age=600$/, 'over plain http the cookie is Lax')
    const redirect = new URL(login.headers.get('location'))
    const idToken = await ctx.stub.idToken({ nonce: redirect.searchParams.get('nonce') })
    const launch = await fetch(`${base}/lti/launch`, { method: 'POST', body: new URLSearchParams({ id_token: idToken, state: redirect.searchParams.get('state') }), headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    const page = await launch.text()
    assert.match(page, /data-lti-new-tab/)
    assert.match(page, /target="_blank"/)
  } finally {
    server.close()
  }
})

test('a first launch\'s account: keyed by the LMS and its user id, and the LMS\'s address is never on it', () => {
  const launch = { user: { sub: 'u-9', name: 'Ada Lovelace', email: 'victim@example.com' } }
  const fields = ltiAccountFields({ _id: 'p1' }, launch, 0)
  assert.deepEqual(fields.profile, { firstName: 'Ada', lastName: 'Lovelace' })
  assert.deepEqual(fields.services.lti.ids, ['p1|u-9'])
  assert.equal(fields.emails, undefined)
  assert.doesNotMatch(JSON.stringify(fields), /victim@example\.com/, 'an address the LMS sent could be anyone\'s')
  const given = ltiAccountFields({ _id: 'p1' }, { user: { sub: 'u-9', givenName: 'A', familyName: 'L' } }, 0)
  assert.deepEqual(given.profile, { firstName: 'A', lastName: 'L' })
})

test('the state cookie is Secure, SameSite=None and Partitioned over https', () => {
  assert.equal(stateCookie('v', { secure: true }), 'slatebox_lti=v; Path=/lti; HttpOnly; SameSite=None; Secure; Partitioned; Max-Age=600')
})

test('an LMS connection ends with its team and says so; one with no team goes on', async () => {
  const ctx = await setup()
  const platform = await registerManually(ctx)
  let alive = true
  ctx.io.teamExists = async (orgId) => (orgId === 'team1' ? alive : true)
  const known = await ctx.service.launch(await startLaunch(ctx))
  assert.equal(known.kind, 'signIn', 'while the team is there, as always')
  assert.equal(ctx.accounts.length, 1)
  alive = false
  // the one who launched before, and a newcomer
  assert.deepEqual(await ctx.service.launch(await startLaunch(ctx)), { kind: 'refused', message: TEAM_GONE, gone: true })
  const newcomer = { claims: { sub: 'lms-user-new' } }
  assert.deepEqual(await ctx.service.launch(await startLaunch(ctx, newcomer)), { kind: 'refused', message: TEAM_GONE, gone: true })
  assert.equal(ctx.accounts.length, 1, 'no account made')
  assert.equal(TEAM_GONE, 'This class connection isn\'t set up in Slatebox any more. Ask your teacher.')
  // a platform that belongs to no team is no leftover
  await ctx.stores.platforms.update(platform._id, { orgId: null })
  assert.equal((await ctx.service.launch(await startLaunch(ctx, newcomer))).kind, 'signIn')
})

test('HTTP: a launch into a team that is gone is a plain page that says the class connection is not set up any more', async () => {
  const ctx = await setup()
  await registerManually(ctx)
  ctx.io.teamExists = async () => false
  const { server, base } = await serve(createRoutes({ service: ctx.service, secure: () => true }))
  try {
    const login = await fetch(`${base}/lti/login?${new URLSearchParams({ iss: ctx.stub.issuer, login_hint: 'h', target_link_uri: `${ORIGIN}/lti/launch` })}`, { redirect: 'manual' })
    const setCookie = login.headers.get('set-cookie')
    const redirect = new URL(login.headers.get('location'))
    const idToken = await ctx.stub.idToken({ nonce: redirect.searchParams.get('nonce') })
    const body = new URLSearchParams({ id_token: idToken, state: redirect.searchParams.get('state') })
    const launch = await fetch(`${base}/lti/launch`, { method: 'POST', redirect: 'manual', body, headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: setCookie.split(';')[0] } })
    assert.equal(launch.status, 403)
    const page = await launch.text()
    assert.match(page, /<h1>Not set up<\/h1><p data-lti-refused="">This class connection isn&#39;t set up in Slatebox any more\. Ask your teacher\.<\/p>|<h1>Not set up<\/h1><p data-lti-refused="">This class connection isn.t set up in Slatebox any more\. Ask your teacher\.<\/p>/)
    assert.equal(ctx.accounts.length, 0)
  } finally {
    server.close()
  }
})

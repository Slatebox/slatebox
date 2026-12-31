// An action for "the team" names that team (web/app/server/teams/named-team.mjs). Two things are held here:
//   - every method that changes something is in scripts/named-team.table.mjs, so a new one says which team it acts on
//   - each one the table calls NAMED is really run, on a self-hosted server's own methods and an in-memory database: for the
//     team the page shows it goes on; once the person is in another team, or in none, or the page names no team, it is
//     refused and nothing is written in either team
// The money ones are run in scripts/named-team-money.test.mjs. Nothing leaves this process.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/named-team.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { meteorMethods } from './meteor-methods.mjs'
import { NAMED, OTHERS, flat } from './named-team.table.mjs'
import { CARD_ACTIONS } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'

const { Meteor, db } = meteor
process.env.SLATEBOX_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64')
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.metering = { enabled: true, ownKeys: true }
Meteor.settings.teams = { multi: true }
process.env.SLATEBOX_DESIGN = '1' // the drawings of the design studio are part of what is run here

// the outside: a sign-in provider that says who it is, Slatebox Cloud's sign-in, and a model that answers
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const outside = async (url) => {
  const { origin, pathname } = new URL(String(url?.url ?? url))
  if (pathname.includes('.well-known')) return json({ issuer: origin, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, jwks_uri: `${origin}/keys`, response_types_supported: ['code'], subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'] })
  if (pathname === '/oauth/device_authorization') return json({ device_code: 'device', user_code: 'BCDF-GHJK', verification_uri: `${origin}/device`, expires_in: 600, interval: 1 })
  if (pathname === '/oauth/token') return json({ error: 'expired_token' }, 400)
  return json({ data: [{ id: 'desk' }], choices: [{ message: { content: 'ok' } }] })
}
const realFetch = globalThis.fetch
globalThis.fetch = outside
after(() => { globalThis.fetch = realFetch })
meteor.mock('node-fetch', { default: outside })
// (a model's address is really called, by its number: not from here)
meteor.mock('server/methods/ai/connection-check', { ...await import('../web/app/server/methods/ai/connection-check.mjs'), checkConnection: async () => ({ ok: true, message: 'Works.' }) })
// loaded here, after the stand-ins: a file named at the top could not be loaded changed (meteor-mutations.test.mjs)
const { buildClientManifest } = await import('../web/app/server/actions/client-render.mjs')
meteor.mock('server/exec/meteor', { createMeteorExec: ({ registry }) => ({ manifest: buildClientManifest(registry) }), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query) => collection.rawCollection().find(query).toArray() })

const instance = await import('../web/app/server/instance/meteor.js')
meteor.mock('server/instance/meteor', { ...instance, enrollmentMailAvailable: () => true })

await import('../web/app/server/methods/users.js')
await import('../web/app/server/methods/organizations.js')
await import('../web/app/server/methods/organizationSettings.js')
await import('../web/app/server/methods/iconPacks.js')
await import('../web/app/server/metering/meteor.js')
const { deps, registry } = await import('../web/app/server/actions/mount.js')
const { fullRegistry } = await import('./advertised-surface.mjs') // (it names server files at its top: after the stand-ins too)
await import('../web/app/server/oauth/meteor.js')
await import('../web/app/server/selfhost-options/meteor.js')
await import('../web/app/server/join-requests/meteor.js')
await import('../web/app/server/methods/canvas-conversation.js')
const mailed = []
meteor.Accounts.sendEnrollmentEmail = async (userId) => { mailed.push(userId) }
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { TEAM_NOT_NAMED, TEAM_SWITCHED, TEAM_SWITCHED_HERE } = await import('../web/app/server/teams/named-team.mjs')

const { builtinContent } = await import('../web/app/server/library/builtins.mjs')
const { catalog } = await import('slateboxjs/catalog')
const { drawingsUpdate } = await import('../web/app/server/actions/shapes.mjs')
const { ddpMethodsFor } = await import('../web/app/server/actions/ddp.mjs')
const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { sessionPrincipal } = await import('../web/app/server/exec/conversation.mjs')
// as actions/mount.js registers them when the server starts
Meteor.methods(ddpMethodsFor(registry, registry.list(), {
  makeError: (code, reason, details) => new Meteor.Error(code, reason, details),
  loadUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, isAnonymous: 1 } }),
  scopes: API_TOKEN_SCOPES,
}))

const root = fileURLToPath(new URL('..', import.meta.url))

// ─── the table ────────────────────────────────────────────────────────────────────────────────────────────────────────
test('every method that changes something is in the table once, with its reason, and none is there that is gone', async () => {
  const actions = new Map()
  for (const edition of ['cloud', 'self-host']) for (const action of (await fullRegistry(edition, { solids: true })).list()) actions.set(action.id, action)
  const outsideTheRegistry = meteorMethods(root).methods.map(({ name }) => name).filter((name) => !actions.has(name))
  const mustBe = new Set([...[...actions.values()].filter((action) => action.kind !== 'read').map((action) => action.id), ...outsideTheRegistry])
  const said = [...flat(NAMED.money), ...flat(NAMED.rights), ...flat(NAMED.tokens), ...OTHERS.flatMap((list) => flat(list.methods))]
  assert.deepEqual([...mustBe].filter((name) => !said.includes(name)).sort(), [], 'in no list of scripts/named-team.table.mjs: read its header')
  assert.deepEqual(said.filter((name) => !mustBe.has(name)).sort(), [], 'in the table, and not a method that changes something')
  assert.deepEqual(said.filter((name, i) => said.indexOf(name) !== i), [], 'in two lists')
  for (const { why } of OTHERS) assert.ok(why.length > 15, 'a list says why')
})

test('no button of Ask Slatebox\'s own cards runs a named method: they send no team', () => {
  assert.deepEqual(CARD_ACTIONS.filter((id) => [...flat(NAMED.money), ...flat(NAMED.rights)].includes(id)), [])
})

test('each named method is run here (the money ones: scripts/named-team-money.test.mjs)', () => {
  assert.deepEqual(Object.keys(PRESSES).sort(), flat(NAMED.rights).sort())
})

// ─── the presses ──────────────────────────────────────────────────────────────────────────────────────────────────────
const REQUEST = 'a'.repeat(32)
const CODE = 'BCDFGHJK'
const SHAPE = 'shape-of-ana-1234'
const FOX = 'drawing-of-ana-1234'
const domain = (team) => ({ domain: `${team.toLowerCase()}.example`, token: 'slatebox-verify=abc', addedAt: new Date(1), verifiedAt: null, lastCheckAt: null, failingSince: null })
const connection = (team) => ({
  _id: `c${team}`, orgId: team, label: `Login ${team}`, preset: 'oidc', protocol: 'oidc', enabled: true, domains: [domain(team)], policy: {}, createdAt: new Date(1),
  oidc: { issuer: 'https://id.example', clientId: 'client', secret: 'sealed', secretFingerprint: 'abc' },
})

/** ana runs both teams and this server; now is the team she is in at this moment. bo and cy are in both. */
async function world({ now = 'A' } = {}) {
  meteor.resetDb()
  const { claims } = CONSTANTS
  await db.claims.insertMany(Object.values(claims).map((claim) => ({ ...claim })))
  await db.organizations.insertMany(['A', 'B'].map((_id) => ({ _id, name: `Team ${_id}` })))
  const teams = [{ orgId: 'A', via: 'invite' }, { orgId: 'B', via: 'invite' }]
  const person = (_id, more = {}) => ({ _id, orgId: 'A', teams, isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, services: {}, ...more })
  await db.users.insertMany([person('ana', { orgId: now, teams: now ? teams : [] }), person('bo'), person('cy', { teamEnrollmentSentAt: new Date(1), emails: [{ address: 'cy@x.example', verified: false }] }), person('di', { orgId: null, teams: [] })])
  await db.permissions.insertMany([{ _id: 'server', userId: 'ana', claimId: claims.uberMensch._id }, ...['ana', 'bo'].flatMap((userId) => ['A', 'B'].map((orgId) => ({ _id: `${userId}${orgId}`, userId, orgId, claimId: claims.admin._id })))])
  await db.ssoConnections.insertMany(['A', 'B'].map(connection))
  await db.scimTokens.insertMany(['A', 'B'].map((orgId) => ({ _id: `t${orgId}`, orgId, name: 'Okta', prefix: `p${orgId}`, hash: 'h', createdAt: new Date(1), revokedAt: null })))
  await db.scimGroups.insertMany(['A', 'B'].map((orgId) => ({ _id: `g${orgId}`, orgId, displayName: 'Design', members: [], role: null })))
  await db.providerKeys.insertMany(['A', 'B'].map((ownerId) => ({ _id: `k${ownerId}`, ownerType: 'org', ownerId, provider: 'daily', cipher: 'sealed', last4: 'abcd' })))
  await db.organizationSettings.insertMany(['A', 'B'].map((orgId) => ({ _id: `s${orgId}`, orgId, type: 'preset', intentionId: 'default', value: {} })))
  await db.oauthRequests.insertOne({ _id: REQUEST, clientId: 'app', redirectUri: 'https://app.example/back', state: 's', codeChallenge: 'x', scopes: ['slates:read'], resource: null, createdAt: Date.now(), expiresAt: Date.now() + 600_000, decidedAt: null })
  await db.oauthDeviceGrants.insertOne({ _id: 'b'.repeat(32), userCodeHash: createHash('sha256').update(CODE).digest('hex'), clientId: 'slatebox-cli', purpose: 'diagrams', scopes: ['slates:write'], status: 'pending', createdAt: Date.now(), expiresAt: Date.now() + 600_000 })
  await db.libraryItems.insertOne({ _id: 'board', kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: 'mine-board', title: 'My board', summary: 'A board.', category: 'plan', authorId: 'ana', authorName: 'Ana', provenance: {}, versionCount: 0, counts: {}, draft: builtinContent(catalog[0]) })
  await db.shapes.insertOne({ _id: SHAPE, name: 'Heart', d: 'M0 0L100 0L50 100Z', fillRule: 'nonzero', aspect: 1, ownerId: 'ana', teamId: null, visibility: 'private', source: 'generated', createdAt: new Date(1), usedAt: new Date(1), uses: 0 })
  await db.shapes.insertOne({
    _id: FOX, kind: 'drawing', name: 'Fox', words: 'fox', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h10v10z"/></svg>', viewBox: [0, 0, 10, 10], width: 10, height: 10, tokens: {}, fit: 'meet',
    ownerId: 'ana', teamId: null, visibility: 'private', source: 'generated', removedAt: null, createdAt: new Date(1), usedAt: new Date(1), uses: 1,
  })
  // di, who is in no team, works on ana's slate just now
  await db.slates.insertOne({ _id: 'sheet', shareId: 'sharesheet', userId: 'ana', options: { name: 'Plan' } })
  await db.slateLive.insertOne({ _id: 'sheet:di', slateId: 'sheet', userId: 'di', guest: false, at: new Date() })
  // the move's seats are paid already
  await db.systemSettings.insertOne({ _id: 'serverUpgrade', move: { paidAt: 1 } })
}
beforeEach(() => world())
const ana = { userId: 'ana', connection: { id: 'c-ana', clientAddress: '127.0.0.1', httpHeaders: {} } }

// how each page sends the team: beside the input (an action of the registry), or in it (the older methods)
const beside = (name) => (input, team) => meteor.call(name, ana, input, team === undefined ? undefined : { teamId: team })
const within = (name, field = 'teamId') => (input, team) => meteor.call(name, ana, { ...input, ...(team !== undefined && { [field]: team }) })
// the drawing pane, and a sentence in Ask Slatebox: both run drawings.update as the page's session
const page = (team) => (team === undefined ? undefined : { teamId: team })
const pane = (input, team, name = 'update') => meteor.call('designDrawings.run', ana, name, input, page(team))
const say = (words, team) => meteor.call('canvasConversation.preview', ana, 'sharesheet', words, [], null, null, page(team))
const SHARED_FOX = () => count('shapes', { _id: FOX, visibility: 'team', teamId: 'A' })
const NEW_KEY = 'q7RkT2mZx9LwB4nVc8HsJ1dFg6PyA3eU'
const lms = { name: 'Canvas', issuer: 'https://canvas.example', clientId: '10', deploymentIds: ['1'], authLoginUrl: 'https://canvas.example/a', authTokenUrl: 'https://canvas.example/t', keysetUrl: 'https://canvas.example/k' }

// name → [send, input, what it did for team A (read from the database), { here: a page that is not the team's; meets: the
// refusal it comes to next, past the check, where the rest needs a server this test has not got; none: what a person in no
// team is told }]
const rows = (name, query) => db[name].find(query).toArray()
const count = async (name, query, n = 1) => assert.equal((await rows(name, query)).length, n, `${name} ${JSON.stringify(query)}`)
// (a person in no team has no brand kit at all, and is told that)
const NO_KIT = { none: { error: 'not-authorized' } }
const PRESSES = {
  // (an account in no team: the invitation waits for them in the app)
  'users.invite': [within('users.invite', 'orgId'), { invites: [{ email: 'di@x.example', firstName: 'Di', lastName: 'Person' }] }, () => count('teamInvitations', { userId: 'di', orgId: 'A' })],
  'users.resendEnrollment': [within('users.resendEnrollment', 'orgId'), { users: [{ _id: 'cy' }] }, () => assert.deepEqual(mailed.splice(0), ['cy'])],
  'users.changeRoles': [within('users.changeRoles', 'orgId'), { users: [{ userId: 'cy', claimIds: [CONSTANTS.claims.admin._id], action: 'add' }] }, async () => {
    await count('permissions', { userId: 'cy', orgId: 'A', claimId: CONSTANTS.claims.admin._id })
    await count('permissions', { userId: 'cy', orgId: 'B' }, 0)
  }],
  'keys.save': [within('keys.save'), { owner: 'team', provider: 'deepinfra', key: NEW_KEY }, () => count('providerKeys', { ownerId: 'A', provider: 'deepinfra' }), { here: true }],
  'keys.remove': [within('keys.remove'), { owner: 'team', provider: 'daily' }, async () => { await count('providerKeys', { ownerId: 'A' }, 0); await count('providerKeys', { ownerId: 'B' }) }, { here: true }],
  'ai.update': [beside('ai.update'), { level: 'team', connections: [{ name: 'desk', type: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk-model', apiKey: NEW_KEY }] }, () => count('providerKeys', { ownerId: 'A', name: 'desk' }), { here: true }],
  'ai.check': [beside('ai.check'), { level: 'team', connection: { name: 'desk', type: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk-model', apiKey: NEW_KEY } }, null, { here: true }],
  'apiTokens.create': [beside('apiTokens.create'), { name: 'Mine', scopes: ['slates:read'] }, () => count('slateApiTokens', { userId: 'ana', orgId: 'A' }), { here: true }],
  'oauth.decide': [within('oauth.decide'), { requestId: REQUEST, allow: true }, () => count('oauthCodes', { userId: 'ana', orgId: 'A' }), { here: true }],
  'oauth.deviceDecide': [within('oauth.deviceDecide'), { userCode: CODE, allow: true }, () => count('oauthDeviceGrants', { status: 'approved', orgId: 'A' }), { here: true }],
  'organizationSettings.save': [within('organizationSettings.save', 'orgId'), { _id: 'newcolor', type: 'color', value: { hex: '#112233', name: 'Ink', usage: 'primary' } }, () => count('organizationSettings', { _id: 'newcolor', orgId: 'A' }), NO_KIT],
  'organizationSettings.deletePreset': [within('organizationSettings.deletePreset', 'orgId'), { intentionId: 'default' }, async () => { await count('organizationSettings', { orgId: 'A' }, 0); await count('organizationSettings', { orgId: 'B' }) }, NO_KIT],
  'teamSso.saveConnection': [beside('teamSso.saveConnection'), { preset: 'oidc', label: 'New login', issuer: 'https://id.example', clientId: 'client', clientSecret: 'x9Lw-B4nVc8HsJ1dFg6' }, () => count('ssoConnections', { orgId: 'A' }, 2)],
  'teamSso.removeConnection': [beside('teamSso.removeConnection'), { connectionId: 'cA' }, () => count('ssoConnections', { _id: 'cA' }, 0)],
  'teamSso.addDomain': [beside('teamSso.addDomain'), { connectionId: 'cA', domain: 'more.example' }, () => count('ssoConnections', { _id: 'cA', 'domains.domain': 'more.example' })],
  'teamSso.checkDomain': [beside('teamSso.checkDomain'), { connectionId: 'cA', domain: 'a.example', withoutDns: true }, () => count('ssoDomainClaims', { _id: 'a.example', orgId: 'A' })],
  'teamSso.removeDomain': [beside('teamSso.removeDomain'), { connectionId: 'cA', domain: 'a.example' }, async () => assert.deepEqual((await rows('ssoConnections', { _id: 'cA' }))[0].domains, [])],
  'teamSso.setPolicy': [beside('teamSso.setPolicy'), { connectionId: 'cA', joinRule: 'invited-only' }, async () => assert.equal((await rows('ssoConnections', { _id: 'cA' }))[0].policy.joinRule, 'invited-only')],
  'teamSso.tryConnection': [beside('teamSso.tryConnection'), { connectionId: 'cA' }, null],
  'teamScim.createToken': [beside('teamScim.createToken'), { name: 'Entra' }, () => count('scimTokens', { orgId: 'A' }, 2)],
  'teamScim.revokeToken': [beside('teamScim.revokeToken'), { tokenId: 'tA' }, async () => assert.ok((await rows('scimTokens', { _id: 'tA' }))[0].revokedAt)],
  'teamScim.mapGroup': [beside('teamScim.mapGroup'), { groupId: 'gA', role: 'admin' }, async () => assert.equal((await rows('scimGroups', { _id: 'gA' }))[0].role, 'admin')],
  'teamScim.setRecipient': [beside('teamScim.setRecipient'), { recipientId: 'bo' }, async () => { await count('organizations', { _id: 'A', 'scim.recipientId': 'bo' }); await count('organizations', { _id: 'B', 'scim.recipientId': 'bo' }, 0) }],
  'ltiPlatforms.save': [beside('ltiPlatforms.save'), lms, () => count('ltiPlatforms', { orgId: 'A' }), { here: true }],
  'ltiPlatforms.makeLink': [beside('ltiPlatforms.makeLink'), {}, () => count('ltiRegistrationLinks', { orgId: 'A' }), { here: true }],
  'library.setAudience': [beside('library.setAudience'), { itemId: 'board', audience: 'team' }, () => count('libraryItems', { _id: 'board', 'team.orgId': 'A' }), { here: true }],
  'shapes.save': [within('shapes.save'), { name: 'Tile', d: 'M0 0H100V100H0Z', visibility: 'team' }, () => count('shapes', { name: 'Tile', visibility: 'team', teamId: 'A' }), { here: true }],
  'shapes.update': [within('shapes.update'), { id: SHAPE, visibility: 'team' }, () => count('shapes', { _id: SHAPE, visibility: 'team', teamId: 'A' }), { here: true }],
  'iconPacks.update': [within('iconPacks.update'), { _id: null, visibility: 'org', name: 'Icons', icons: [{ id: 'i', name: 'i', path: 'M0 0h1v1z' }] }, () => count('iconPacks', { visibility: 'org', orgId: 'A' }), { here: true }],
  'designDrawings.run': [pane, { id: `lib:${FOX}`, visibility: 'team' }, SHARED_FOX, { here: true }],
  'canvasConversation.preview': [say, 'share my fox drawing with my team', SHARED_FOX, { here: true }],
  // (which logo it reads: scripts/design-team-logo-call.test.mjs)
  'canvasConversation.teamKit': [beside('canvasConversation.teamKit'), 'sharesheet', null, { here: true }],
  'canvasConversation.teamLogo': [beside('canvasConversation.teamLogo'), 'sharesheet', null, { here: true }],
  'team.fromSlate': [beside('team.fromSlate'), { shareId: 'sharesheet', team: true, project: false }, () => count('teamInvitations', { userId: 'di', orgId: 'A' }), { here: true }],
  'team.export': [beside('team.export'), {}, () => count('teamTransferTickets', { kind: 'export', orgId: 'A' })],
  'selfhost.startMove': [within('selfhost.startMove'), {}, async () => { await count('selfhostFlows', { teamId: 'A' }) }, { here: true }],
  'selfhost.upgradeCheckout': [within('selfhost.upgradeCheckout'), { kind: 'move', interval: 'month', attemptId: randomUUID() }, null, { here: true, meets: /not_connected|not_paired|connect/ }],
}

// everything kept but the count of tries, which a refused one adds to
const kept = () => { const { apiRateWindows: _tries, ...rest } = JSON.parse(meteor.snapshot()); return JSON.stringify(rest) }

for (const [name, [send, input, did, { here = false, meets = null, none = null } = {}]] of Object.entries(PRESSES)) {
  test(`${name}: for the team the page shows, never for one switched to since, and not when no team is named`, async () => {
    let refused = null
    const answer = await send(input, 'A').catch((error) => { refused = error })
    if (meets) assert.match(String(refused?.error), meets, 'past the check')
    else if (refused) throw refused
    assert.notEqual(answer, false, 'it was done, not quietly refused')
    await did?.()

    // she switched to B in another tab, or is out of every team; this page still shows A
    for (const now of ['B', null]) {
      await world({ now })
      const before = kept()
      await assert.rejects(send(input, 'A'), (!now && none) || { error: 'team_switched', reason: here ? TEAM_SWITCHED_HERE : TEAM_SWITCHED }, `now in ${now}`)
      assert.equal(kept(), before, 'nothing written, in either team')
    }

    // a page from before the update names none
    await world({ now: 'B' })
    const before = kept()
    await assert.rejects(send(input, undefined), { error: 'team_not_named', reason: TEAM_NOT_NAMED })
    assert.equal(kept(), before)
  })
}

// A token is read again by each call: its row, as the server keeps it.
const TOK = (orgId) => ({ _id: 'tok', userId: 'ana', name: 'Agent', scopes: [...API_TOKEN_SCOPES], ...(orgId !== undefined && { orgId }) })
const keepsToken = (row) => db.slateApiTokens.replaceOne({ _id: row._id }, { revokedAt: null, ...row }, { upsert: true })

// ─── who else asks ────────────────────────────────────────────────────────────────────────────────────────────────────
test('a token acts for the team it was made in: nobody sends it one, and it is refused in another team', async () => {
  const change = { level: 'team', connections: [{ name: 'desk', type: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk-model', apiKey: NEW_KEY }] }
  const run = async (orgId, options) => { await keepsToken(TOK(orgId)); return registry.run(token(orgId), 'ai.update', change, options) }
  await world({ now: 'B' })
  for (const made of ['A', null, undefined]) await assert.rejects(run(made), { status: 409, code: 'team_switched' }, `made in ${made}`)
  // a team it names itself changes nothing
  await assert.rejects(run('A', { teamId: 'B' }), { code: 'team_switched' })
  await count('providerKeys', { name: 'desk' }, 0)
  await run('B')
  await count('providerKeys', { ownerId: 'B', name: 'desk' })
  await count('providerKeys', { ownerId: 'A', name: 'desk' }, 0)
})

const token = (orgId) => principalFromToken({ token: TOK(orgId) })
const NAMED_ACTIONS = flat(NAMED.rights).map((id) => registry.get(id)).filter(Boolean)

for (const action of NAMED_ACTIONS) {
  test(`${action.id} by a token: ${action.principals.includes('agent') ? 'for the team it was made in, and no other' : 'never'}`, async () => {
    const [, input, did] = PRESSES[action.id]
    const run = (orgId) => registry.run(token(orgId), action.id, input, { confirm: true, idempotencyKey: `press-${action.id}-${orgId}` })
    const refused = async (orgId, why) => {
      await keepsToken(TOK(orgId))
      const before = kept()
      await assert.rejects(run(orgId), why, `made in ${orgId}`)
      assert.equal(kept(), before, 'nothing written, in either team')
    }
    if (!action.principals.includes('agent')) return refused('A', { status: 403 })
    for (const made of ['B', null, undefined]) await refused(made, { status: 409, code: 'team_switched' })
    await keepsToken(TOK('A'))
    await run('A')
    await did?.()
  })
}

test('what the app runs as the page\'s session reaches one action for the team, a drawing shared with it', async () => {
  const { scopes } = sessionPrincipal('ana', 'c-ana', 'A')
  const reached = [...NAMED_ACTIONS, ...flat(NAMED.tokens).map((id) => registry.get(id))]
    .filter((action) => action.principals.includes('agent') && [action.scope, ...(action.alsoScopes || [])].every((scope) => scopes.includes(scope)))
  assert.deepEqual(reached.map(({ id }) => id), ['drawings.update'], 'another one: send the page\'s team with it, as designDrawings.run does')
})

test('a project started with a slate is made in the team the page shows', async () => {
  const start = (teamId, input) => meteor.call('team.fromSlate', ana, { shareId: 'sharesheet', team: false, project: true, ...input }, { teamId })
  const nothing = async () => { await count('projects', {}, 0); await count('slates', { _id: 'sheet', projectId: { $type: 'string' } }, 0) }
  await world({ now: 'B' })
  await assert.rejects(start('A'), { error: 'team_switched' })
  await assert.rejects(start(undefined), { error: 'team_not_named' })
  await nothing()

  // she switches right after the first read of her account
  await world()
  const users = db.users, read = users.findOne
  let switched = 0
  users.findOne = async function first(...args) {
    const found = await read.apply(this, args)
    if (!switched && args[0]?._id === 'ana' && found?.orgId) { switched += 1; await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'B' } }) }
    return found
  }
  try { await assert.rejects(start('A'), { error: 'team_switched' }) } finally { users.findOne = read }
  assert.equal(switched, 1)
  await nothing()

  await world()
  await start('A')
  await count('projects', { orgId: 'A' })
  await count('slates', { _id: 'sheet', projectId: { $type: 'string' } })

  // in no team: the team made on the way is the project's
  await world({ now: null })
  await start(null, { team: true })
  const [{ orgId }] = await rows('users', { _id: 'ana' })
  assert.ok(orgId)
  await count('projects', { orgId })
})

test('a drawing shared by a token is for the team it was made in; renamed or taken back, it needs none', async () => {
  const done = []
  const deps = { loadUser: async () => ({ _id: 'ana', orgId: 'B' }), shapes: { library: { update: async (who, id, change) => { done.push([who.teamId, id, change.visibility]); return { id, title: 'Fox' } } } } }
  const run = (teamId, input) => drawingsUpdate.handler({ kind: 'agent', userId: 'ana', tokenId: 'tok', ...(teamId !== undefined && { teamId }) }, { id: 'lib:fox', ...input }, { deps })
  for (const made of ['A', null, undefined]) await assert.rejects(run(made, { visibility: 'team' }), { status: 409, code: 'team_switched' }, `made in ${made}`)
  assert.deepEqual(done, [])
  await run('B', { visibility: 'team' })
  await run('A', { visibility: 'private' })
  await run('A', { title: 'Fox' })
  assert.deepEqual(done, [['B', 'fox', 'team'], ['B', 'fox', 'private'], ['B', 'fox', undefined]])
})

test('a team moved here with a token goes into the team the token was made in', async () => {
  await db.users.updateOne({ _id: 'ana' }, { $set: { isOrgOwner: true, orgId: 'B' } })
  const run = async (orgId) => { const row = { ...TOK(orgId), scopes: ['team:move'] }; await keepsToken(row); return registry.run(principalFromToken({ token: row }), 'teamMove.start', {}) }
  for (const made of ['A', null, undefined]) await assert.rejects(run(made), { status: 409, code: 'team_switched' }, `made in ${made}`)
  // a sign-in made only to move a team, before its person joined this one, is let in, and refused by the move itself
  const moving = alone('moving', { clientId: 'slatebox-cli', resource: 'move', scopes: ['team:move'] })
  await keepsToken(moving)
  await assert.rejects(registry.run(principalFromToken({ token: moving }, { audiences: { move: ['teamMove.start'] } }), 'teamMove.start', {}),
    { status: 409, code: 'team_switched', message: "This connection was made before you joined Team B, so it can't do this there. Connect it again to use it there." })
  await count('teamTransferTickets', {}, 0)
  assert.equal((await run('B')).body.into, 'your_team')
  await count('teamTransferTickets', { kind: 'move', orgId: 'B' })
})

test('who answers requests to join: a right held in another team never counts, also when the person switches meanwhile', async () => {
  await db.organizations.insertMany(['joinA', 'joinB'].map((_id) => ({ _id, name: _id })))
  await db.users.insertOne({ _id: 'jo', orgId: 'joinA', teams: [{ orgId: 'joinA', via: 'invite' }, { orgId: 'joinB', via: 'invite' }], emails: [{ address: 'jo@x.example', verified: true }], profile: {} })
  await db.permissions.insertOne({ _id: 'p-jo', userId: 'jo', orgId: 'joinB', claimId: CONSTANTS.claims.canAddUsers._id })
  const list = (orgId) => meteor.call(CONSTANTS.methods.joinRequests.list, { userId: 'jo', connection: { id: 'c-jo', clientAddress: '127.0.0.1' } }, orgId)
  const read = Meteor.users.findOneAsync
  // the switch to the team they may add people in comes right after the first read of them
  let switched = 0
  Meteor.users.findOneAsync = async function first(...args) {
    const found = await read.apply(this, args)
    if (!switched && args[0] === 'jo') { switched += 1; await db.users.updateOne({ _id: 'jo' }, { $set: { orgId: 'joinB' } }) }
    return found
  }
  try { await assert.rejects(list('joinA'), (error) => error.error === 'forbidden') } finally { Meteor.users.findOneAsync = read }
  assert.equal(switched, 1)
  assert.deepEqual((await list('joinB')).requests, [], 'in the team where they hold it, they may')
})

test('what the two sign-in pages are told about the team is what they send back, and it is taken', async () => {
  await db.oauthClients.insertOne({ _id: 'app', client_name: 'Claude', redirect_uris: ['https://app.example/back'] })
  const team = { id: 'A', name: 'Team A' }
  const app = await meteor.call('oauth.describe', ana, { requestId: REQUEST })
  const command = await meteor.call('oauth.deviceDescribe', ana, { userCode: CODE })
  assert.deepEqual([app.team, command.team], [team, team])
  await meteor.call('oauth.decide', ana, { requestId: REQUEST, allow: true, teamId: app.team.id })
  await meteor.call('oauth.deviceDecide', ana, { userCode: CODE, allow: true, teamId: command.team.id })
  await count('oauthCodes', { userId: 'ana', orgId: 'A' })
  await count('oauthDeviceGrants', { status: 'approved', orgId: 'A' })
  // nobody signed in: no team is said, not even that there is none; in no team: null
  await world({ now: null })
  await db.oauthClients.insertOne({ _id: 'app', client_name: 'Claude', redirect_uris: ['https://app.example/back'] })
  assert.equal('team' in await meteor.call('oauth.describe', { ...ana, userId: null }, { requestId: REQUEST }), false)
  assert.equal((await meteor.call('oauth.describe', ana, { requestId: REQUEST })).team, null)
  assert.equal((await meteor.call('oauth.deviceDescribe', ana, { userCode: CODE })).team, null)
})

test('tokens made in no team act for the first team its person makes, and never for a second one', async () => {
  const token = (_id, userId, more = {}) => ({ _id, userId, name: _id, kind: 'oauth', scopes: ['library:write'], revokedAt: null, ...more })
  const teams = async () => Object.fromEntries((await rows('slateApiTokens', {})).map(({ _id, orgId }) => [_id, orgId]))
  await world({ now: null })
  await db.slateApiTokens.insertMany([token('none', 'ana', { orgId: null }), token('unsaid', 'ana'), token('left', 'ana', { orgId: 'B', revokedAt: 1 }), token('of-di', 'di', { orgId: null })])
  const first = await meteor.call('organizations.create', ana, { name: 'First' })
  assert.deepEqual(await teams(), { none: first, unsaid: first, left: 'B', 'of-di': null })
  // the connected app shares with the team it now acts for, with nothing to connect again
  const share = (orgId) => registry.run(principalFromToken({ token: { ...token('none', 'ana'), scopes: API_TOKEN_SCOPES, orgId } }), 'library.setAudience', { itemId: 'board', audience: 'team' })
  await share((await teams()).none)
  await count('libraryItems', { _id: 'board', 'team.orgId': first })
  await db.slateApiTokens.insertOne(token('later', 'ana', { orgId: null }))
  const second = await meteor.call('organizations.create', ana, { name: 'Second' })
  assert.notEqual(second, first)
  assert.deepEqual(await teams(), { none: first, unsaid: first, later: first, left: 'B', 'of-di': null })
})

// ─── connected in no team, and in a team since that its person did not make ────────────────────────────────────────────
const { setAgentPolicy } = await import('../web/app/server/agent-policy/hooks.mjs')
const { CLASS_TEAM_APPS_WORDS } = await import('../web/app/server/classroom/outside-apps.mjs')
const alone = (_id, more = {}) => ({ _id, userId: 'ana', name: 'Claude', kind: 'oauth', clientId: 'app', resource: 'https://slatebox.example/mcp', scopes: ['library:write'], grantedScopes: ['library:write'], orgId: null, revokedAt: null, refreshExpiresAt: Date.now() + 600_000, ...more })
const share = async (row) => { await keepsToken(row); return registry.run(principalFromToken({ token: { ...row, scopes: API_TOKEN_SCOPES } }), 'library.setAudience', { itemId: 'board', audience: 'team' }) }
const requestOf = ({ consentPath }) => new URL(consentPath, 'https://slatebox.example').searchParams.get('request')

test('a token made in no team hears why it can\'t act for the team its person is in, and what helps', async () => {
  const told = async (row, message) => assert.rejects(share(row), { status: 409, code: 'team_switched', message })
  await told(alone('app1'), "This connection was made before you joined Team A, so it can't do this there. Allow it for Team A in Profile → Developer.")
  await told(alone('own', { clientId: 'slatebox-cli' }), "This connection was made before you joined Team A, so it can't do this there. Connect it again to use it there.")
  await told({ _id: 'hand', userId: 'ana', name: 'Script', orgId: null }, "This token was made before you joined Team A, so it can't do this there. Make a new token in this team (Profile → Developer).")
  // one made in another team keeps its own words
  await told(alone('other', { orgId: 'B' }), 'This connection works in Team B. Open Team B in Slatebox, then ask again.')
  await count('libraryItems', { _id: 'board', 'team.orgId': { $exists: true } }, 0)
})

test('a team\'s name and rule are told to somebody in it, and to nobody else', async () => {
  const of = (orgId) => deps.teamOfApps({ userId: 'ana', orgId })
  assert.deepEqual(await of('A'), { name: 'Team A', why: null })
  await db.organizations.insertOne({ _id: 'Z', name: 'Team Z' })
  assert.equal(await of('Z'), null)
  // turned off there while an app of theirs still asks
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'A', teams: [{ orgId: 'A', owner: false, via: 'sso', disabled: true }] } })
  assert.equal(await of('A'), null)
  assert.equal(await deps.teamOfApps({ userId: 'nobody', orgId: 'A' }), null)
})

test('an app connected in no team is allowed for the team its row names, and acts for that one', async () => {
  await db.slateApiTokens.insertMany([alone('app1'), alone('app2', { orgId: 'B' }), alone('own', { clientId: 'slatebox-cli' }), alone('lapsed', { refreshExpiresAt: 1 })])
  const listed = await meteor.call('oauth.needsAccess', ana)
  assert.deepEqual(listed.filter((row) => row.team).map(({ id, team }) => [id, team]), [['app1', { id: 'A', name: 'Team A', why: null }]])
  const press = (connectionId, teamId) => meteor.call('oauth.updateAccess', ana, { connectionId, teamId })
  await assert.rejects(press('app1', 'B'), { error: 'team_switched' })
  await assert.rejects(press('app2', 'A'), { error: 'nothing_to_add' })
  await assert.rejects(press('own', 'A'), { error: 'not_connected' })

  const requestId = requestOf(await press('app1', 'A'))
  const shown = await meteor.call('oauth.describe', ana, { requestId })
  assert.deepEqual([shown.client, shown.forTeam, shown.team, shown.held, shown.scopes], [{ name: 'Claude' }, true, { id: 'A', name: 'Team A', why: null }, ['library:write'], []])
  await count('slateApiTokens', { _id: 'app1', orgId: null }, 1)
  // the answer names the team too, and nobody else may give it
  const allow = (who, teamId, id = requestId) => meteor.call('oauth.decide', who, { requestId: id, allow: true, teamId })
  await assert.rejects(allow(ana, undefined), { error: 'team_not_named' })
  await assert.rejects(allow(ana, 'B'), { error: 'team_switched' })
  await assert.rejects(allow({ ...ana, userId: 'bo' }, 'A'), { error: 'not_pending' })
  // she is in the other team by now: the page has nothing to show, and the answer is for neither
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'B' } })
  assert.equal(await meteor.call('oauth.describe', ana, { requestId }), null)
  await assert.rejects(allow(ana, 'A'), { error: 'team_switched' })
  await assert.rejects(allow(ana, 'B'), { error: 'not_pending' })
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'A' } })
  await count('slateApiTokens', { _id: 'app1', orgId: null }, 1)

  assert.deepEqual(await allow(ana, 'A'), { redirectTo: '/profile?tab=developer&updated=app1' })
  const [row] = await rows('slateApiTokens', { _id: 'app1' })
  assert.deepEqual([row.orgId, row.scopes, row.grantedScopes], ['A', ['library:write'], ['library:write']])
  await share(row)
  await count('libraryItems', { _id: 'board', 'team.orgId': 'A' })
  assert.deepEqual((await meteor.call('oauth.needsAccess', ana)).filter((one) => one.team), [])
  await assert.rejects(allow(ana, 'A'), { error: 'not_pending' })
})

test('"Not now" leaves an app as it was, and one asked about twice stays with the team it got first', async () => {
  await db.slateApiTokens.insertOne(alone('app1'))
  const ask = async (teamId) => requestOf(await meteor.call('oauth.updateAccess', ana, { connectionId: 'app1', teamId }))
  const [no, first, second] = [await ask('A'), await ask('A'), await ask('A')]
  assert.deepEqual(await meteor.call('oauth.decide', ana, { requestId: no, allow: false }), { redirectTo: '/profile?tab=developer' })
  await count('slateApiTokens', { _id: 'app1', orgId: null }, 1)
  await meteor.call('oauth.decide', ana, { requestId: first, allow: true, teamId: 'A' })
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'B' } })
  await assert.rejects(meteor.call('oauth.decide', ana, { requestId: second, allow: true, teamId: 'B' }), { error: 'nothing_to_add' })
  await count('slateApiTokens', { _id: 'app1', orgId: 'A' })
})

test('where the team\'s own rule keeps outside apps from it, there is its reason and nothing to allow', async () => {
  const READ_ONLY = 'Your team lets access tokens read only.'
  const asked = []
  const rules = {
    'its agent policy': [() => setAgentPolicy({ refusal: async (userId, ask) => { asked.push([userId, ask]); return ask.feature === 'outsideClients' ? { rule: 'outsideClients', reason: READ_ONLY } : null } }), READ_ONLY],
    'a team that holds classes, for somebody who is a student in one': [async () => {
      await db.organizations.updateOne({ _id: 'A' }, { $set: { 'classroom.classes': true } })
      await db.users.updateOne({ _id: 'ana' }, { $set: { teams: [{ orgId: 'A', via: 'invite' }, { orgId: 'B', via: 'class', role: 'student' }] } })
    }, CLASS_TEAM_APPS_WORDS],
  }
  try {
    for (const [name, [rule, words]] of Object.entries(rules)) {
      await world()
      await db.slateApiTokens.insertOne(alone('app1'))
      const press = () => meteor.call('oauth.updateAccess', ana, { connectionId: 'app1', teamId: 'A' })
      const requestId = requestOf(await press())
      await rule()
      assert.equal((await meteor.call('oauth.needsAccess', ana)).find(({ id }) => id === 'app1').team.why, words, name)
      await assert.rejects(press(), { error: 'policy_blocked', reason: words }, name)
      // the rule came while the page was open
      assert.equal((await meteor.call('oauth.describe', ana, { requestId })).team.why, words, name)
      await assert.rejects(meteor.call('oauth.decide', ana, { requestId, allow: true, teamId: 'A' }), { error: 'policy_blocked', reason: words }, name)
      await count('slateApiTokens', { _id: 'app1', orgId: null }, 1)
      setAgentPolicy(null)
    }
  } finally { setAgentPolicy(null) }
  assert.ok(asked.length && asked.every(([userId, ask]) => userId === 'ana' && ask.probe === true), 'a page that asks is not written down as a refusal')
  // and the app itself hears the rule, in place of a way that is closed
  await world()
  await rules['a team that holds classes, for somebody who is a student in one'][0]()
  await assert.rejects(share(alone('app1')), { message: `This connection was made before you joined Team A, so it can't do this there. ${CLASS_TEAM_APPS_WORDS}` })
})

test('what is a person\'s own needs no team named', async () => {
  await world({ now: 'B' })
  await meteor.call('keys.save', ana, { owner: 'me', provider: 'deepinfra', key: NEW_KEY })
  await meteor.call('ai.update', ana, { level: 'me', connections: [{ name: 'desk', type: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk-model', apiKey: NEW_KEY }] })
  await count('providerKeys', { ownerType: 'user', ownerId: 'ana' }, 2)
  await meteor.call('shapes.save', ana, { name: 'Tile', d: 'M0 0H100V100H0Z' })
  await meteor.call('shapes.update', ana, { id: SHAPE, name: 'Love', visibility: 'private' })
  await meteor.call('iconPacks.update', ana, { _id: null, visibility: 'private', name: 'Mine', icons: [] })
  await count('shapes', { ownerId: 'ana', name: { $in: ['Tile', 'Love'] }, visibility: 'private' }, 2)
  // a drawing renamed or taken back, in the pane and in Ask Slatebox
  await pane({ id: `lib:${FOX}`, title: 'Red fox', visibility: 'private' }, undefined)
  assert.match((await say('rename my red fox drawing to Fox', undefined)).reply, /is now “Fox”/)
  assert.match((await say('show my drawings', undefined)).reply, /Fox/)
  await count('iconPacks', { userId: 'ana', visibility: 'private' })
  // saying no to an app gives nobody anything
  await meteor.call('oauth.decide', ana, { requestId: REQUEST, allow: false })
  await count('oauthCodes', {}, 0)
})

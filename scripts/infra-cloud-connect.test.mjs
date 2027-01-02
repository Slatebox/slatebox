// Connect for Google Cloud and Azure (enterprise/server/infra/cloud-connect.mjs), end to end against recorded
// answers: the real sign-in flow (state, PKCE, browser cookie), the real vault (sealed, renewed, revoked) and a
// fake Google and Microsoft. No live credentials, and no answer, row, log line or audit line ever holds a token.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infra-cloud-connect.test.mjs
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { AZURE_WORDS, BUSY_WORDS, CLOUD_CONNECT_LIMITS, EMPTY_WORDS, LIST_REFUSED, azureOffered, createCloudConnect, gcpOffered, gcpScopes } from '../enterprise/server/infra/cloud-connect.mjs'
import { CLOUD_READONLY_SCOPE, GCP_NARROW_READ_SCOPES, GCP_READ_SCOPES } from '../enterprise/server/infra/providers/gcp.mjs'
import { AZURE_SCOPE, azureAdminConsentAnswer } from '../enterprise/server/infra/providers/azure.mjs'
import { CLASSROOM_TOLERATED } from '../web/app/server/classroom/service.mjs'
import { signInRoutes } from '../enterprise/server/routes.mjs'
import { inventoryAll } from '../enterprise/server/infra/registry.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { AZURE_ACCOUNT_ADDRESS, GOOGLE_CLOUD_ADDRESS, createAccountRecords, credentialKind } from '../enterprise/server/credential-accounts.mjs'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { createRegistryClouds } from '../enterprise/server/recipes/vendors/clouds/registry-clouds.mjs'
import { patchRow, pickedPlaces, placeLabel, toggleRow } from '../enterprise/client/recipes/infraPicks.mjs'
import { INFRA_PROVIDERS, disconnectedWords } from '../enterprise/common/recipes/infra-providers.mjs'
import { createRecipeService } from '../enterprise/server/recipes/service.mjs'
import { createRecipeStore } from '../enterprise/server/recipes/store.mjs'
import { createCloudsVendor } from '../enterprise/server/recipes/vendors/clouds/index.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { buildEntry, describeEntry } from '../web/app/server/audit/events.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const ORIGIN = 'https://app.slatebox.test'
const SUB_A = 'aaaaaaaa-0000-4000-8000-000000000001'
const SUB_B = 'aaaaaaaa-0000-4000-8000-000000000002'
const AZURE_APP = '11111111-2222-3333-4444-555555555555'
const SIGN_IN_APP = '99999999-2222-3333-4444-555555555555'
const NARROW = Object.values(GCP_NARROW_READ_SCOPES)
const PROJECTS_SCOPE = GCP_NARROW_READ_SCOPES.resourcemanager
const DIRECTORY = '11111111-1111-4111-8111-111111111111'
const SECRETS = ['ya29.', '1//', 'google-secret', 'ms_at', 'ms_rt', 'ms-secret']
const VERIFIED = { connectors: { google: { verifiedScopes: [...NARROW] } }, infra: { azure: { enabled: true } } }
const PROJECTS = [{ projectId: 'shop-prod', name: 'projects/1', displayName: 'Shop', state: 'ACTIVE' }, { projectId: 'shop-dev', name: 'projects/2', displayName: 'Shop dev', state: 'ACTIVE' }]
const SUBS = [{ subscriptionId: SUB_A, displayName: 'Production', state: 'Enabled' }, { subscriptionId: SUB_B, displayName: 'Staging', state: 'Enabled' }]
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function memoryStore() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    put: async (doc) => void rows.set(doc._id, structuredClone({ ...(rows.get(doc._id) || {}), ...doc })),
    update: async (id, set, match = {}) => {
      const row = rows.get(id)
      if (!row || Object.entries(match).some(([key, value]) => (row[key] ?? null) !== value)) return 0
      Object.assign(row, structuredClone(set))
      return 1
    },
    async claim(id, leaseId, until, at) {
      const row = rows.get(id)
      if (!row || (row.lease && new Date(row.lease.until) > at)) return false
      row.lease = { id: leaseId, until }
      return true
    },
    release: async (id, leaseId) => void (rows.get(id)?.lease?.id === leaseId && (rows.get(id).lease = null)),
    remove: async (id) => void rows.delete(id),
  }
}

function world({ settings = VERIFIED, grant = null, renew = null, projects = PROJECTS, subscriptions = SUBS, refresh = true, listFails = false, google = true, microsoft = true, azureApp = { clientId: AZURE_APP, clientSecret: 'ms-secret' }, listAnswer = null, sharesGoogle = () => false, waitMs, record = null } = {}) {
  // starts at the real time: a renewed token's end is counted from the server's own clock (oauth.mjs)
  const at = { now: Date.now() }
  const state = { settings, grant, renew, projects, subscriptions, refresh, listFails, listed: [], shares: sharesGoogle, before: null }
  const calls = []
  const spoken = []
  const logged = [] // the activity log
  let n = 0
  const fetch = async (url, init = {}) => {
    const u = new URL(url)
    const body = typeof init.body === 'string' && String(init.headers?.['content-type'] || '').includes('form') ? new URLSearchParams(init.body) : null
    calls.push({ url: String(url), host: u.host, path: u.pathname, method: init.method || 'GET', body, auth: init.headers?.authorization || init.headers?.Authorization })
    // a test holds an answer back here, or gives its own
    const held = await state.before?.({ host: u.host, path: u.pathname, grant: body?.get('grant_type') || null, signal: init.signal })
    if (held) return held
    if (u.host === 'oauth2.googleapis.com' && u.pathname === '/revoke') return json(200, {})
    if (u.host === 'oauth2.googleapis.com' || u.host === 'login.microsoftonline.com') {
      const goog = u.host === 'oauth2.googleapis.com'
      if (body.get('grant_type') === 'refresh_token') {
        if (state.renew) return json(state.renew[0], state.renew[1])
        return json(200, { access_token: `${goog ? 'ya29.' : 'ms_at_'}${(n += 1)}`, expires_in: 3599, token_type: 'Bearer', ...(!goog && { refresh_token: `ms_rt_${n}`, scope: AZURE_SCOPE }) })
      }
      const asked = goog ? gcpScopes(state.settings).join(' ') : `${AZURE_SCOPE}`
      return json(200, { access_token: `${goog ? 'ya29.' : 'ms_at_'}${(n += 1)}`, expires_in: 3599, token_type: 'Bearer', scope: state.grant ?? asked, ...(state.refresh && { refresh_token: goog ? '1//refresh' : `ms_rt_${n}` }) })
    }
    if (state.listFails) return json(500, {})
    if (listAnswer) return json(...listAnswer)
    if (u.host === 'cloudresourcemanager.googleapis.com') return json(200, { projects: state.projects })
    if (u.host === 'management.azure.com' && u.pathname === '/subscriptions') return json(200, { value: state.subscriptions })
    if (u.host === 'management.azure.com') return json(200, { data: [], totalRecords: 0, count: 0, resultTruncated: 'false' })
    return json(200, {})
  }
  const credentials = memoryStore()
  const accounts = memoryStore()
  const flowRows = memoryStore()
  const flows = {
    insert: async (flow) => flowRows.put(flow), get: flowRows.get, update: flowRows.update,
    claim: async (id, from, set) => { const row = flowRows.rows.get(id); if (!row || row.status !== from) return null; Object.assign(row, set); return structuredClone(row) },
    takeByState: async (stateHash) => { const row = [...flowRows.rows.values()].find((r) => r.stateHash === stateHash && r.status === 'opened'); if (!row) return null; row.status = 'used'; return structuredClone(row) },
  }
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
  const secrets = { google: 'google-secret', azure: 'ms-secret' }
  const vault = createVault({ store: credentials, master, fetch, secretFor: (reg) => secrets[reg.provider] || null, log: (x) => spoken.push(x), now: () => at.now, sleep: async () => {} })
  const natives = {}
  const refusals = {}
  const restarts = {}
  const signIn = createSignIn({ flows, clients: memoryStore(), vault, master, fetch, origin: () => ORIGIN, natives, refusals, restarts, now: () => at.now })
  const service = createCloudConnect({
    vault, accounts, signIn, fetch,
    google: () => (google ? { clientId: 'client.apps.googleusercontent.com', clientSecret: 'google-secret', bases: { oauth: 'https://oauth2.googleapis.com' } } : { clientId: null, clientSecret: null, bases: { oauth: 'https://oauth2.googleapis.com' } }),
    azureApp: async () => (microsoft ? azureApp : null), signInClientId: async () => SIGN_IN_APP,
    settings: () => state.settings, sharesGoogle: async (userId) => state.shares(userId), audit: (x) => spoken.push(x), record: record || (async (x) => { logged.push(x) }), now: () => at.now, log: { warn: (x) => spoken.push(x) }, ...(waitMs && { waitMs }),
  })
  Object.assign(natives, service.natives)
  for (const [kind, id] of [['googlecloud', 'gcp'], ['azure', 'azure']]) {
    restarts[kind] = (principal, flow) => service.restart(principal.userId, id, flow)
    refusals[kind] = (query) => service.refusal(id, query)
  }
  // the registry's picker rows and a run's reads, asking the same service
  const clouds = createRegistryClouds({
    vault: () => vault, fetch: () => fetch, settings: () => state.settings, env: {}, signIns: () => service,
    // the real readers, against the recorded answers above; what they were asked for is kept to look at
    inventoryAll: async (connections) => { state.listed.push(...connections); return inventoryAll(connections) },
  })
  /** Click Connect as this person and go to the vendor's page. → { flowId, binding, url } */
  async function open(userId, provider, options) {
    const started = await service.start(userId, provider, options)
    const { authorizeUrl, binding } = await signIn.begin({ flowId: started.flowId, userId })
    return { ...started, binding, url: new URL(authorizeUrl) }
  }
  const back = (o, query = {}, binding = o.binding) => signIn.finish({ query: { state: o.url.searchParams.get('state'), ...query }, bindingFor: () => binding })
  const connect = async (userId, provider, options) => back(await open(userId, provider, options), { code: 'c0de' })
  return { service, clouds, vault, signIn, state, calls, spoken, logged, credentials, accounts, at, open, back, connect }
}
const clean = (w, ...answers) => {
  const said = JSON.stringify([answers, [...w.accounts.rows.values()], [...w.credentials.rows.values()], w.spoken])
  for (const secret of SECRETS) assert.ok(!said.includes(secret), secret)
}

test('off until the owner step: nothing is offered, and Connect says it is not set up', async () => {
  assert.equal(gcpOffered({}), false)
  assert.equal(azureOffered({}), false)
  assert.equal(azureOffered({ infra: { azure: { enabled: 'yes' } } }), false, 'only true turns it on')
  const w = world({ settings: {} })
  for (const id of ['gcp', 'azure']) {
    assert.equal(await w.service.ready(id), false)
    await assert.rejects(w.service.start('ana', id), { code: 'not_set_up', status: 409 })
    const row = await w.clouds.option('ana', id)
    assert.deepEqual([row.available, row.connected], [false, false])
    await assert.rejects(w.clouds.connect('ana', id, {}), { code: 'not_set_up' })
  }
  assert.equal(w.calls.length, 0, 'nothing asked of either vendor')
  // set up, with no app to sign in with on this server: still not offered
  const noApps = world({ google: false, microsoft: false })
  for (const id of ['gcp', 'azure']) {
    assert.equal(await noApps.service.ready(id), false)
    assert.equal((await noApps.clouds.option('ana', id)).available, false)
  }
})

test('Google: asked only for read-only scopes Google verified; a narrow one waits until it is verified too', () => {
  for (const scope of GCP_READ_SCOPES) assert.match(scope, /read[-_]?only$/, scope)
  assert.deepEqual(gcpScopes(VERIFIED), NARROW)
  assert.deepEqual(gcpScopes({ connectors: { google: { verifiedScopes: [CLOUD_READONLY_SCOPE] } } }), [CLOUD_READONLY_SCOPE])
  // a write scope in settings is never asked for, whoever put it there
  assert.deepEqual(gcpScopes({ connectors: { google: { verifiedScopes: ['https://www.googleapis.com/auth/cloud-platform', CLOUD_READONLY_SCOPE, 'https://www.googleapis.com/auth/compute'] } } }), [CLOUD_READONLY_SCOPE])
  assert.equal(gcpOffered({ connectors: { google: { verifiedScopes: ['https://www.googleapis.com/auth/compute.readonly'] } } }), false, 'the narrow ones alone list no projects')
})

test('Google: one click, approve, projects to pick; state, PKCE and the browser checked; sealed at google://cloud', async () => {
  const w = world()
  const o = await w.open('ana', 'gcp')
  assert.equal(o.authHost, 'accounts.google.com')
  const q = o.url.searchParams
  assert.equal(o.url.origin + o.url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth')
  assert.equal(q.get('scope'), NARROW.join(' '))
  assert.deepEqual([q.get('access_type'), q.get('include_granted_scopes'), q.get('code_challenge_method'), q.get('redirect_uri')], ['offline', 'false', 'S256', `${ORIGIN}/connectors/oauth/callback`])
  assert.match(q.get('prompt'), /consent/)
  // another browser's callback, then a made-up state: neither gets as far as Google
  assert.equal((await w.back(o, { code: 'c0de' }, 'another-browser')).code, 'unverified')
  assert.equal((await w.signIn.finish({ query: { state: 'made-up', code: 'c0de' }, bindingFor: () => o.binding })).code, 'unverified')
  assert.equal(w.calls.length, 0)

  const again = await w.open('ana', 'gcp')
  const done = await w.back(again, { code: 'c0de', iss: 'https://accounts.google.com' })
  assert.deepEqual([done.ok, done.host], [true, 'accounts.google.com'])
  const exchange = w.calls[0]
  assert.equal(exchange.url, 'https://oauth2.googleapis.com/token')
  assert.equal(createHash('sha256').update(exchange.body.get('code_verifier')).digest('base64url'), again.url.searchParams.get('code_challenge'), 'PKCE: the verifier that belongs to this challenge')
  // the same answer a second time is worth nothing
  assert.equal((await w.back(again, { code: 'c0de' })).code, 'unverified')
  assert.equal(w.calls.filter((c) => c.path === '/token').length, 1)
  const status = await w.service.status('ana', 'gcp')
  assert.deepEqual(status, { connected: true, places: [{ id: 'shop-prod', name: 'Shop' }, { id: 'shop-dev', name: 'Shop dev' }] })
  assert.equal(credentialKind(GOOGLE_CLOUD_ADDRESS), 'googlecloud')
  assert.deepEqual(await w.service.status('bo', 'gcp'), { connected: false }, 'nobody else sees it')
  clean(w, done, status, await w.clouds.option('ana', 'gcp'))
})

test('a sign-in from somewhere else (iss) or begun ten minutes ago is refused', async () => {
  const w = world()
  assert.notEqual((await w.back(await w.open('ana', 'gcp'), { code: 'c0de', iss: 'https://evil.example' })).ok, true)
  const late = await w.open('ana', 'gcp')
  w.at.now += 11 * 60 * 1000
  assert.equal((await w.back(late, { code: 'c0de' })).code, 'expired')
  assert.equal(w.calls.length, 0)
  assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
})

test('refusal: Cancel keeps nothing and can be tried again; an administrator\'s block says whom to ask', async () => {
  const w = world()
  for (const [id, name] of [['gcp', 'Google Cloud'], ['azure', 'Azure']]) {
    const o = await w.open('ana', id)
    const said = await w.back(o, { error: 'access_denied', ...(id === 'azure' && { error_description: 'AADSTS65004: User declined to consent to access the app.' }) })
    assert.deepEqual([said.ok, said.code, said.provider, said.again], [false, 'cancelled', name, true])
    const retry = await w.signIn.again({ userId: 'ana', flowId: o.flowId })
    assert.match(retry.authorizeUrl, /^https:\/\/(accounts\.google\.com|login\.microsoftonline\.com)\//)
  }
  const blocked = await w.back(await w.open('ana', 'gcp'), { error: 'admin_policy_enforced' })
  assert.equal(blocked.code, 'google_admin_needed')
  assert.match(blocked.message, /administrator has to allow Slatebox/)
  const admin = await w.back(await w.open('ana', 'azure'), { error: 'access_denied', error_description: 'AADSTS90094: Admin consent is required.' })
  assert.deepEqual([admin.code, admin.message], ['microsoft_admin_needed', AZURE_WORDS.admin])
  const personal = await w.back(await w.open('ana', 'azure'), { error: 'server_error', error_description: 'AADSTS50020: User account from identity provider live.com does not exist in tenant.' })
  assert.equal(personal.message, AZURE_WORDS.personal)
  assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
})

test('Try again after a Cancel goes back to the directory that was typed, and to the usual one when none was', async () => {
  const w = world()
  const refused = { error: 'access_denied', error_description: 'AADSTS65004: User declined to consent to access the app.' }
  const o = await w.open('ana', 'azure', { directory: DIRECTORY })
  assert.equal((await w.back(o, refused)).again, true)
  const retry = await w.signIn.again({ userId: 'ana', flowId: o.flowId })
  assert.equal(new URL(retry.authorizeUrl).pathname, `/${DIRECTORY}/oauth2/v2.0/authorize`)
  // canceled once more: still there
  const second = { ...retry, url: new URL(retry.authorizeUrl) }
  assert.equal((await w.back(second, refused)).again, true)
  const third = await w.signIn.again({ userId: 'ana', flowId: retry.flowId })
  assert.equal(new URL(third.authorizeUrl).pathname, `/${DIRECTORY}/oauth2/v2.0/authorize`)
  assert.equal((await w.back({ ...third, url: new URL(third.authorizeUrl) }, { code: 'c0de' })).ok, true)
  assert.equal(w.accounts.rows.get('ana:azure').directory, DIRECTORY)
  const plain = await w.open('bo', 'azure')
  await w.back(plain, refused)
  assert.equal(new URL((await w.signIn.again({ userId: 'bo', flowId: plain.flowId })).authorizeUrl).pathname, '/organizations/oauth2/v2.0/authorize')
})

test('Azure is never asked for through the app schools approve, whoever enters that one for it', async () => {
  const w = world()
  assert.equal((await w.open('ana', 'azure')).url.searchParams.get('client_id'), AZURE_APP)
  const same = world({ azureApp: { clientId: SIGN_IN_APP.toUpperCase(), clientSecret: 'ms-secret' } })
  assert.equal(await same.service.ready('azure'), false)
  await assert.rejects(same.service.start('ana', 'azure'), { code: 'not_set_up' })
  assert.match(same.spoken.join(' '), /Register an app only for Azure/)
  assert.equal(await world({ azureApp: { clientId: AZURE_APP } }).service.ready('azure'), false, 'no secret, no Connect')
})

test('Google takes the sign-in and then will not list projects with its scope: said as Slatebox\'s to fix, and logged by code', async () => {
  const w = world({ listAnswer: [403, { error: { code: 403, status: 'PERMISSION_DENIED', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }] })
  assert.equal((await w.connect('ana', 'gcp')).ok, true)
  assert.equal((await w.service.status('ana', 'gcp')).note, LIST_REFUSED)
  assert.match(w.spoken.join(' '), /gcp did not list projects: scope/)
})

test('the broader read-only scope still works where Google verified that one', async () => {
  const w = world({ settings: { connectors: { google: { verifiedScopes: [CLOUD_READONLY_SCOPE, GCP_NARROW_READ_SCOPES.compute] } } } })
  const o = await w.open('ana', 'gcp')
  assert.equal(o.url.searchParams.get('scope'), `${CLOUD_READONLY_SCOPE} ${GCP_NARROW_READ_SCOPES.compute}`)
  assert.equal((await w.back(o, { code: 'c0de' })).ok, true)
  // Google verifies the narrow ones later: nothing this person already reads is said to be missing
  w.state.settings = VERIFIED
  assert.deepEqual((await w.service.status('ana', 'gcp')).left, ['GKE clusters', 'Cloud Run services', 'Memorystore'])
})

test('half consent at Google: without the projects box nothing is kept; without a narrow one it is kept, and says what it cannot read', async () => {
  const none = world({ grant: 'openid https://www.googleapis.com/auth/compute.readonly' })
  const refused = await none.connect('ana', 'gcp')
  assert.equal(refused.code, 'scope_missing')
  assert.match(refused.message, /leave that box ticked/)
  assert.ok(none.calls.some((c) => c.path === '/revoke'), 'handed back')
  assert.equal(none.accounts.rows.size + none.credentials.rows.size, 0)

  const half = world({ grant: `${PROJECTS_SCOPE} https://www.googleapis.com/auth/run.readonly` })
  assert.equal((await half.connect('ana', 'gcp')).ok, true)
  const row = await half.clouds.option('ana', 'gcp')
  assert.equal(row.connected, true)
  // restated 2026-12-22: buckets and DNS are boxes of their own now
  assert.deepEqual(row.left, ['virtual machines and networks', 'GKE clusters', 'Cloud Storage buckets', 'Cloud DNS zones', 'Memorystore'])
  await half.clouds.read('ana', 'gcp', { projects: ['shop-prod'] })
  assert.deepEqual(half.state.listed[0].ctx.scopes, [PROJECTS_SCOPE, 'https://www.googleapis.com/auth/run.readonly'], 'a run asks only for what was allowed')
  // ticked the second time round
  half.state.grant = null
  assert.equal((await half.connect('ana', 'gcp')).ok, true)
  assert.equal((await half.clouds.option('ana', 'gcp')).left, undefined)
})

test('more than asked is never kept; no lasting access is refused', async () => {
  const wide = world({ grant: `${PROJECTS_SCOPE} https://www.googleapis.com/auth/cloud-platform` })
  assert.equal((await wide.connect('ana', 'gcp')).code, 'scope_wrong')
  assert.equal(wide.credentials.rows.size, 0)
  assert.ok(wide.calls.some((c) => c.path === '/revoke'))
  const drive = 'https://www.googleapis.com/auth/drive.file'
  assert.equal((await world({ grant: `${PROJECTS_SCOPE} ${drive}` }).connect('ana', 'gcp')).code, 'scope_wrong', 'Drive never connected: not taken')
  assert.equal((await world({ grant: `${PROJECTS_SCOPE} ${drive}`, sharesGoogle: () => true }).connect('ana', 'gcp')).ok, true, 'Drive connected under the same Google app: Google may name it')
  assert.equal((await world({ refresh: false }).connect('ana', 'gcp')).code, 'no_offline')
  const azure = world({ grant: `${AZURE_SCOPE} https://graph.microsoft.com/Files.ReadWrite.All` })
  assert.equal((await azure.connect('ana', 'azure')).code, 'scope_wrong')
  assert.equal(azure.credentials.rows.size, 0)
  assert.equal((await world({ refresh: false }).connect('ana', 'azure')).code, 'no_offline')
})

test('Azure: the work account\'s own directory, or the one named; the directory\'s own token address renews it with the same scopes', async () => {
  const w = world()
  const o = await w.open('ana', 'azure')
  assert.equal(o.url.origin + o.url.pathname, 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize')
  assert.equal(o.url.searchParams.get('scope'), `${AZURE_SCOPE} offline_access`)
  assert.equal(o.url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal((await w.back(o, { code: 'c0de' })).ok, true)
  assert.deepEqual((await w.service.status('ana', 'azure')).places, [{ id: SUB_A, name: 'Production' }, { id: SUB_B, name: 'Staging' }])
  assert.equal(credentialKind(AZURE_ACCOUNT_ADDRESS), 'azure')
  for (const bad of ['contoso.com', 'common', '../x']) await assert.rejects(w.service.start('bo', 'azure', { directory: bad }), { code: 'invalid_request' }, bad)
  const guest = await w.open('bo', 'azure', { directory: ` ${DIRECTORY.toUpperCase()} ` })
  assert.equal(guest.url.pathname, `/${DIRECTORY}/oauth2/v2.0/authorize`)
  assert.equal((await w.back(guest, { code: 'c0de' })).ok, true)
  w.calls.length = 0
  await w.vault.tokenFor('bo', AZURE_ACCOUNT_ADDRESS, { force: true })
  assert.equal(w.calls[0].path, `/${DIRECTORY}/oauth2/v2.0/token`)
  assert.equal(w.calls[0].body.get('scope'), `${AZURE_SCOPE} offline_access`)
  assert.equal(w.calls[0].body.get('client_secret'), 'ms-secret')
  clean(w)
})

test('expiry: renewed by itself; when the vendor ends it, the row says sign in again, a run reads nothing, and signing in again brings it back', async () => {
  for (const [id, address, ended] of [['gcp', GOOGLE_CLOUD_ADDRESS, [400, { error: 'invalid_grant', error_subtype: 'invalid_rapt' }]], ['azure', AZURE_ACCOUNT_ADDRESS, [400, { error: 'interaction_required', error_description: 'AADSTS50076' }]]]) {
    const w = world()
    await w.connect('ana', id)
    const picks = id === 'gcp' ? { projects: ['shop-prod'] } : { subscriptions: [SUB_A] }
    w.at.now += 2 * 3600 * 1000
    assert.equal((await w.clouds.read('ana', id, picks)).ok, true)
    assert.ok(await w.vault.tokenFor('ana', address), 'renewed')
    assert.ok(w.calls.some((c) => c.body?.get('grant_type') === 'refresh_token'))
    w.state.renew = ended
    w.at.now += 2 * 3600 * 1000
    assert.deepEqual(await w.clouds.read('ana', id, picks), { provider: id, ok: false, error: 'sign_in_needed' })
    const row = await w.clouds.option('ana', id)
    assert.deepEqual([row.available, row.connected, row.again], [true, false, true])
    assert.equal(row.places, undefined, 'yesterday\'s names are not shown')
    w.state.renew = null
    assert.equal((await w.connect('ana', id)).ok, true)
    assert.equal((await w.clouds.option('ana', id)).connected, true)
  }
})

test('no projects, no subscriptions, or a list that failed: connected, and the row says which', async () => {
  const w = world({ projects: [], subscriptions: [] })
  for (const id of ['gcp', 'azure']) {
    assert.equal((await w.connect('ana', id)).ok, true)
    assert.equal((await w.clouds.option('ana', id)).note, EMPTY_WORDS[id])
  }
  // given a role a minute later: the next look finds it
  w.state.projects = PROJECTS
  assert.equal((await w.service.status('ana', 'gcp')).places.length, 2)
  const down = world({ listFails: true })
  assert.equal((await down.connect('ana', 'gcp')).ok, true, 'the sign-in stands')
  assert.match((await down.service.status('ana', 'gcp')).note, /did not list your projects just now/)
})

test('a person in two teams: one sign-in, each team\'s recipe reads only its own picks, and nothing picked reads nothing', async () => {
  const w = world()
  await w.connect('ana', 'gcp')
  await w.connect('ana', 'azure')
  assert.deepEqual(await w.clouds.read('ana', 'gcp', {}), { provider: 'gcp', ok: false, error: 'nothing_picked' })
  assert.deepEqual(await w.clouds.read('ana', 'azure', { subscriptions: [] }), { provider: 'azure', ok: false, error: 'nothing_picked' })
  assert.equal(w.state.listed.length, 0)
  await w.clouds.read('ana', 'gcp', { projects: ['shop-prod'] })
  await w.clouds.read('ana', 'gcp', { projects: ['shop-dev'] })
  await w.clouds.read('ana', 'azure', { subscriptions: [SUB_B] })
  assert.deepEqual(w.state.listed.map((c) => c.only), [{ projects: ['shop-prod'] }, { projects: ['shop-dev'] }, { subscriptions: [SUB_B] }])
  // a teammate's recipe reads with the teammate's own sign-in, never ana's
  assert.deepEqual(await w.clouds.read('bo', 'gcp', { projects: ['shop-prod'] }), { provider: 'gcp', ok: false, error: 'sign_in_needed' })
})

test('disconnect: Google is told to end it, unless Drive or Classroom stands on the same grant; Azure says where to remove Slatebox', async () => {
  const w = world()
  await w.connect('ana', 'gcp')
  assert.deepEqual(await w.clouds.disconnect('ana', 'gcp'), { connected: false })
  // the vault ends the lasting token first, then the hour-long one
  assert.deepEqual(w.calls.filter((c) => c.path === '/revoke').map((c) => c.body.get('token_type_hint')), ['refresh_token', 'access_token'])
  assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
  for (const shares of [() => true, () => { throw new Error('database away') }]) {
    const s = world({ sharesGoogle: shares })
    await s.connect('ana', 'gcp')
    assert.equal((await s.service.disconnect('ana', 'gcp')).manageUrl, 'https://myaccount.google.com/connections')
    assert.equal(s.calls.filter((c) => c.path === '/revoke').length, 0, 'Drive keeps working')
    assert.equal(s.accounts.rows.size + s.credentials.rows.size, 0)
  }
  await w.connect('ana', 'azure')
  assert.deepEqual(await w.service.disconnect('ana', 'azure'), { connected: false, manageUrl: 'https://myapplications.microsoft.com/' })
  assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
})

test('a sign-in to Google Cloud or Azure is in the activity log as a pasted key is: who, and which cloud, and nothing else', async () => {
  const w = world()
  const canceled = await w.back(await w.open('ana', 'gcp'), { error: 'access_denied' })
  assert.notEqual(canceled.ok, true)
  assert.deepEqual(w.logged, [], 'a Cancel connected nothing')
  for (const provider of ['gcp', 'azure']) assert.equal((await w.connect('ana', provider)).ok, true)
  assert.deepEqual(w.logged, ['gcp', 'azure'].map((provider) => ({ action: 'recipe.cloud_connected', actor: { kind: 'person', userId: 'ana' }, via: 'app', details: { provider } })))
  const kept = w.logged.map((one) => buildEntry({ scope: 't1', at: new Date(0), ...one }))
  assert.deepEqual(kept.map(describeEntry), ['connected Google Cloud so a recipe can list what runs there', 'connected Azure so a recipe can list what runs there'])
  const said = JSON.stringify(w.logged)
  for (const one of [...SECRETS, SUB_A, 'shop-prod', 'Shop', 'Production', DIRECTORY, AZURE_APP]) assert.ok(!said.includes(one), `the entry holds ${one}`)
  // a log that fails never undoes a sign-in
  const bad = world({ record: async () => { throw new Error('log away') } })
  assert.equal((await bad.connect('ana', 'gcp')).ok, true)
  // and the cloud's name reads the same in the log as on the page
  for (const { id, name } of INFRA_PROVIDERS.filter((one) => ['key', 'role', 'oauth'].includes(one.via))) {
    assert.equal(describeEntry(buildEntry({ scope: 't1', at: new Date(0), via: 'app', actor: { kind: 'person', userId: 'ana' }, action: 'recipe.cloud_disconnected', details: { provider: id } })), `disconnected ${name} from their recipes`)
  }
})

test('a refused second try never ends the connection that stands', async () => {
  const w = world()
  await w.connect('ana', 'gcp')
  w.state.grant = 'openid'
  assert.equal((await w.connect('ana', 'gcp')).code, 'scope_missing')
  assert.equal(w.calls.filter((c) => c.path === '/revoke').length, 0)
  assert.equal((await w.service.status('ana', 'gcp')).connected, true)
})

test('an account removed takes both sign-ins; the hourly sweep keeps a sign-in only while its row is', async () => {
  const w = world()
  for (const who of ['ana', 'bo']) for (const id of ['gcp', 'azure']) await w.connect(who, id)
  const none = { get: async () => null }
  const hasAccount = createAccountRecords({ linear: none, miro: none, vanta: none, evidence: none, clouds: w.accounts })
  for (const address of [GOOGLE_CLOUD_ADDRESS, AZURE_ACCOUNT_ADDRESS]) assert.equal(await hasAccount({ ownerId: 'ana', address }), true)
  await w.service.forgetPerson('ana')
  assert.deepEqual([...w.accounts.rows.keys()].sort(), ['bo:azure', 'bo:gcp'])
  assert.equal(w.credentials.rows.size, 2)
  for (const address of [GOOGLE_CLOUD_ADDRESS, AZURE_ACCOUNT_ADDRESS]) assert.equal(await hasAccount({ ownerId: 'ana', address }), false)
})

// a held answer: what asked for it waits until release()
function hold() {
  let release, reached
  const until = new Promise((resolve) => { release = resolve })
  const asked = new Promise((resolve) => { reached = resolve })
  return { asked, release, wait: () => { reached(); return until } }
}
const LISTS = { gcp: 'cloudresourcemanager.googleapis.com', azure: 'management.azure.com' }
const BOTH = [['gcp', GOOGLE_CLOUD_ADDRESS], ['azure', AZURE_ACCOUNT_ADDRESS]]

test('signed in again while the sign-in before it is renewed: the new one stays, whatever the old one\'s renewal answers', async () => {
  for (const [id, address] of BOTH) for (const answer of [null, [400, { error: 'invalid_grant' }], [200, { access_token: 'ya29.wide', expires_in: 3599, scope: `${AZURE_SCOPE} https://graph.microsoft.com/Files.ReadWrite.All` }]]) {
    const w = world()
    await w.connect('ana', id)
    w.at.now += 2 * 3600 * 1000
    const renewal = hold()
    w.state.before = async ({ grant }) => { if (grant === 'refresh_token') await renewal.wait() }
    w.state.renew = answer
    const asked = w.vault.tokenFor('ana', address)
    await renewal.asked
    // the same person, now with another account of theirs
    assert.equal((await w.connect('ana', id)).ok, true)
    const kept = await w.vault.tokenFor('ana', address)
    renewal.release()
    assert.equal(await asked, kept, `${id}: the run reads with the account that is connected now`)
    assert.equal(await w.vault.tokenFor('ana', address), kept)
    assert.equal((await w.vault.describe('ana', address)).status, 'ok')
    // and that one is renewed by itself later
    w.state.before = null
    w.state.renew = null
    w.at.now += 2 * 3600 * 1000
    const later = await w.vault.tokenFor('ana', address)
    assert.ok(later && later !== kept)
  }
})

test('disconnected, or the account removed, while its places are listed: nothing of them is kept, or shown', async () => {
  const ends = { disconnect: (w, id) => w.service.disconnect('ana', id), remove: (w) => w.service.forgetPerson('ana') }
  for (const [id] of BOTH) for (const [how, end] of Object.entries(ends)) {
    // at the end of the sign-in
    const w = world()
    const listing = hold()
    w.state.before = async ({ host }) => { if (host === LISTS[id]) await listing.wait() }
    const signingIn = w.connect('ana', id)
    await listing.asked
    await end(w, id)
    listing.release()
    await signingIn
    assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0, `${id}, ${how}: signing in`)
    // in the settings
    w.state.before = null
    await w.connect('ana', id)
    w.at.now += 11 * 60 * 1000
    const again = hold()
    w.state.before = async ({ host }) => { if (host === LISTS[id]) await again.wait() }
    const looking = w.service.status('ana', id)
    await again.asked
    await end(w, id)
    again.release()
    assert.deepEqual(await looking, { connected: false }, `${id}, ${how}: looking`)
    assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
  }
})

test('another account connected while the first one\'s places are listed: the names are the new one\'s', async () => {
  const w = world()
  await w.connect('ana', 'gcp')
  w.at.now += 11 * 60 * 1000
  const listing = hold()
  let first = true
  w.state.before = async ({ host }) => {
    if (host !== LISTS.gcp || !first) return null
    first = false
    await listing.wait()
    return json(200, { projects: [{ projectId: 'old-account', name: 'projects/9', displayName: 'Old', state: 'ACTIVE' }] })
  }
  const looking = w.service.status('ana', 'gcp')
  await listing.asked
  await w.connect('ana', 'gcp')
  listing.release()
  assert.deepEqual((await looking).places.map((p) => p.id), ['shop-prod', 'shop-dev'])
  assert.deepEqual(w.accounts.rows.get('ana:gcp').places.map((p) => p.id), ['shop-prod', 'shop-dev'])
  // looked at while the new one is still listing: not said to see nothing
  w.at.now += 11 * 60 * 1000
  const [old, young] = [hold(), hold()]
  const held = [old, young]
  w.state.before = async ({ host }) => { if (host === LISTS.gcp) await held.shift()?.wait() }
  const early = w.service.status('ana', 'gcp')
  await old.asked
  const connecting = w.connect('ana', 'gcp')
  await young.asked
  old.release()
  const row = await early
  assert.deepEqual([row.connected, row.places, row.retry, row.note === EMPTY_WORDS.gcp], [true, [], true, false])
  young.release()
  assert.equal((await connecting).ok, true)
  assert.equal((await w.service.status('ana', 'gcp')).places.length, 2)
})

test('a busy cloud keeps nobody waiting: the settings say so and offer another try, and the sign-in still ends', async () => {
  const LIMIT = 200
  const answers = { 'asks for a minute': () => new Response('{}', { status: 429, headers: { 'retry-after': '60' } }), 'never answers': () => new Promise(() => {}) }
  for (const [id] of BOTH) for (const [how, answer] of Object.entries(answers)) {
    const w = world({ waitMs: LIMIT })
    w.state.before = async ({ host }) => (host === LISTS[id] ? answer() : null)
    const began = performance.now()
    assert.equal((await w.connect('ana', id)).ok, true, 'the sign-in stands')
    const row = await w.clouds.option('ana', id)
    // (asked for a longer wait than there is: it gives up at once)
    assert.ok(performance.now() - began < (how === 'never answers' ? 10 * LIMIT : LIMIT), `${id} ${how}`)
    assert.deepEqual([row.connected, row.retry], [true, true], `${id} ${how}`)
    if (id === 'azure' || how === 'never answers') assert.equal(row.note, BUSY_WORDS[id])
    w.state.before = null
    const next = await w.clouds.option('ana', id)
    assert.deepEqual([next.places.length, next.note, next.retry], [2, undefined, undefined])
  }
  assert.ok(CLOUD_CONNECT_LIMITS.waitMs <= 10000)
})

test('a renewal that comes back with more than was asked for ends the sign-in', async () => {
  const w = world()
  await w.connect('ana', 'azure')
  w.at.now += 2 * 3600 * 1000
  w.state.renew = [200, { access_token: 'ms_at_wide', refresh_token: 'ms_rt_wide', expires_in: 3599, scope: `${AZURE_SCOPE} https://graph.microsoft.com/Files.ReadWrite.All` }]
  await assert.rejects(w.vault.tokenFor('ana', AZURE_ACCOUNT_ADDRESS), { code: 'needs_sign_in' })
  assert.ok(w.spoken.some((x) => x.kind === 'scope_widened'))
  assert.deepEqual(await w.service.status('ana', 'azure'), { connected: false, again: true })
})

test('a sign-in the vendor ended shows none of its old names, found out before or while they are listed', async () => {
  for (const [id, address] of BOTH) {
    const w = world()
    await w.connect('ana', id)
    assert.equal(w.accounts.rows.get(`ana:${id}`).places.length, 2)
    w.state.renew = [400, { error: 'invalid_grant' }]
    w.at.now += 2 * 3600 * 1000
    assert.deepEqual(await w.service.status('ana', id), { connected: false, again: true }, 'found out while listing')
    assert.deepEqual(await w.service.status('ana', id), { connected: false, again: true }, 'known already')
    assert.equal((await w.vault.describe('ana', address)).status, 'needs_sign_in')
    // names still young enough to be shown without asking: not once the sign-in ended
    const young = world()
    await young.connect('ana', id)
    young.state.renew = [400, { error: 'invalid_grant' }]
    await assert.rejects(young.vault.tokenFor('ana', address, { force: true }), { code: 'needs_sign_in' })
    assert.deepEqual(await young.service.status('ana', id), { connected: false, again: true })
  }
})

test('a way back without the verifier that was made for it is refused before anything is asked', async () => {
  const w = world()
  for (const [id, kind] of [['gcp', 'googlecloud'], ['azure', 'azure']]) {
    const o = await w.open('ana', id)
    await assert.rejects(w.service.natives[kind]({ userId: 'ana', redirectUri: `${ORIGIN}/connectors/oauth/callback`, scopes: gcpScopes(VERIFIED), issuer: `https://login.microsoftonline.com/${DIRECTORY}/v2.0` }, 'c0de', {}), { code: 'unverified' }, o.flowId)
  }
  assert.equal(w.calls.length, 0)
  assert.equal(w.accounts.rows.size + w.credentials.rows.size, 0)
})

// every call these two connections may make, by method and address
const READS_ONLY = [
  // the sign-in itself: a token asked for, renewed, or ended
  ['POST', /^https:\/\/oauth2\.googleapis\.com\/(token|revoke)$/],
  ['POST', new RegExp(`^https://login\\.microsoftonline\\.com/(organizations|${DIRECTORY})/oauth2/v2\\.0/token$`)],
  ['GET', /^https:\/\/[a-z]+\.googleapis\.com\//],
  ['GET', /^https:\/\/management\.azure\.com\/(subscriptions|tenants)\?api-version=[\d-]+$/],
  // a query: Resource Graph runs no other kind (providers/azure.mjs checkReadOnlyCall holds its body to one)
  ['POST', /^https:\/\/management\.azure\.com\/providers\/Microsoft\.ResourceGraph\/resources\?api-version=[\d-]+$/i],
]
test('from Connect to Disconnect, every call to Google and to Azure only reads', async () => {
  const w = world()
  for (const [id, address] of BOTH) {
    await w.connect('ana', id, id === 'azure' ? { directory: DIRECTORY } : undefined)
    await w.clouds.option('ana', id)
    await w.clouds.read('ana', id, { projects: ['shop-prod', 'shop-dev'], subscriptions: [SUB_A, SUB_B], regions: [] })
    w.at.now += 2 * 3600 * 1000
    await w.vault.tokenFor('ana', address)
    await w.clouds.option('ana', id)
    await w.clouds.disconnect('ana', id)
  }
  const said = (call) => `${call.method} ${call.url}`
  for (const call of w.calls) assert.ok(READS_ONLY.some(([method, address]) => call.method === method && address.test(call.url)), said(call))
  // it was a walk over all of them, and the list lets nothing else by
  for (const [method, address] of READS_ONLY) assert.ok(w.calls.some((call) => call.method === method && address.test(call.url)), `${method} ${address}`)
  for (const write of [['PUT', 'https://management.azure.com/subscriptions?api-version=2022-12-01'], ['POST', 'https://management.azure.com/subscriptions?api-version=2022-12-01'], ['DELETE', 'https://compute.googleapis.com/compute/v1/projects/shop-prod'], ['POST', 'https://compute.googleapis.com/compute/v1/projects/shop-prod/zones/a/instances']])
    assert.equal(READS_ONLY.some(([method, address]) => write[0] === method && address.test(write[1])), false, write.join(' '))
  for (const id of ['gcp', 'azure']) assert.match((await w.clouds.option('ana', id)).never, /^Slatebox only reads\./)
})

function recipesOver(w) {
  const store = createRecipeStore(((db) => (name) => db[name])(createMemoryDb()))
  const vendor = createCloudsVendor({ registry: w.clouds, tokenFor: async () => null, saveKey: async () => {}, removeKey: async () => {}, hasCredential: async () => false, mcpSession: async () => null, restGet: async () => null })
  const service = createRecipeService({
    store, queue: {}, runner: {}, catalog: () => [manifestFor('github-infrastructure')], recipeFor: () => ({ manifest: manifestFor('github-infrastructure') }), audit: async () => {}, emailsOf: async () => [],
    clouds: vendor, pickerOptions: async (userId, manifest, picker) => (picker === 'infra-providers' ? vendor.connections(userId) : []),
  })
  return { store, service, vendor }
}
const ANA = { kind: 'person', userId: 'ana' }
const agentOf = (...scopes) => ({ kind: 'agent', userId: 'ana', tokenId: 't1', scopes })

test('ended, and another account connected, while the sign-in window still lists: the first one\'s names stay out', async () => {
  const other = { gcp: { projects: [{ projectId: 'old-account', name: 'projects/9', displayName: 'Old', state: 'ACTIVE' }] }, azure: { value: [{ subscriptionId: 'bbbbbbbb-0000-4000-8000-000000000009', displayName: 'Old', state: 'Enabled' }] } }
  for (const [id] of BOTH) {
    const w = world()
    const listing = hold()
    let first = true
    w.state.before = async ({ host }) => {
      if (host !== LISTS[id] || !first) return null
      first = false
      await listing.wait()
      return json(200, other[id])
    }
    const window = w.connect('ana', id)
    await listing.asked
    await w.service.disconnect('ana', id)
    await w.connect('ana', id)
    const kept = structuredClone(w.accounts.rows.get(`ana:${id}`).places)
    assert.equal(kept.length, 2)
    listing.release()
    await window
    assert.deepEqual(w.accounts.rows.get(`ana:${id}`).places, kept, id)
  }
})

test('ended between its sign-in and its row: no row is left without a sign-in, and nothing is listed', async () => {
  for (const [id] of BOTH) {
    const w = world()
    const { put } = w.accounts
    let once = true
    w.accounts.put = async (doc) => {
      if (once) {
        once = false
        await w.service.disconnect('ana', id)
      }
      return put(doc)
    }
    await w.connect('ana', id)
    assert.equal(once, false)
    assert.deepEqual([w.accounts.rows.size, w.credentials.rows.size], [0, 0], id)
    assert.equal(w.calls.filter((c) => c.host === LISTS[id]).length, 0)
    assert.equal((await w.service.status('ana', id)).connected, false)
  }
})

test('the names in a connected cloud are read by its person, and by an agent of theirs only with recipes:grant', async () => {
  const w = world()
  const { service } = recipesOver(w)
  const ask = (who) => service.pickerOptions(who, 'github-infrastructure', 'infra-providers')
  const weak = agentOf('recipes:read', 'recipes:write', 'recipes:run')
  // nothing connected: the list of clouds holds no name, and is read as before
  assert.ok((await ask(weak)).options.length >= 10)
  for (const id of ['gcp', 'azure']) await w.connect('ana', id)
  for (const who of [ANA, agentOf('recipes:read', 'recipes:grant')]) assert.match(JSON.stringify(await ask(who)), /shop-prod.*Production/)
  const refused = await ask(weak).then(() => null, (error) => error)
  assert.deepEqual([refused?.status, refused?.code], [403, 'insufficient_scope'])
  assert.doesNotMatch(JSON.stringify([refused.message, refused]), /shop|Production|Staging/i)
  assert.doesNotMatch(JSON.stringify(await ask({ kind: 'person', userId: 'bo' })), /shop|Production|Staging/)
  // the names of the clusters they connected, the same way
  const only = world()
  const named = recipesOver({ clouds: { ...only.clouds, option: async (userId, id) => ({ ...(await only.clouds.option(userId, id)), ...(id === 'kubernetes' && { clusters: [{ id: 'c1', name: 'prod-eu', state: 'active' }] }) }) } }).service
  assert.match(JSON.stringify(await named.pickerOptions(ANA, 'github-infrastructure', 'infra-providers')), /prod-eu/)
  await assert.rejects(named.pickerOptions(weak, 'github-infrastructure', 'infra-providers'), { status: 403, code: 'insufficient_scope' })
  // and the link that makes the AWS role, by itself: nothing connected, no name anywhere
  const LINK = 'https://us-east-1.console.aws.amazon.com/cloudformation/home?param_ExternalId=sbx-0'
  const begun = recipesOver({ clouds: { ...only.clouds, option: async (userId, id) => ({ ...(await only.clouds.option(userId, id)), ...(id === 'aws' && { link: LINK }) }) } }).service
  assert.ok(JSON.stringify(await begun.pickerOptions(ANA, 'github-infrastructure', 'infra-providers')).includes(LINK))
  await assert.rejects(begun.pickerOptions(weak, 'github-infrastructure', 'infra-providers'), { status: 403, code: 'insufficient_scope' })
})

test('only a person connects or disconnects a cloud, by the service too: no agent, whatever its token holds', async () => {
  const w = world()
  const { service } = recipesOver(w)
  await w.connect('ana', 'gcp')
  const calls = w.calls.length
  for (const who of [agentOf('recipes:read', 'recipes:write', 'recipes:run', 'recipes:grant'), { kind: 'guest', userId: 'ana' }, null]) {
    await assert.rejects(service.cloudsConnect(who, { provider: 'azure' }), { status: 403, code: 'session_required' })
    await assert.rejects(service.cloudsDisconnect(who, { provider: 'gcp' }), { status: 403, code: 'session_required' })
  }
  assert.equal(w.calls.length, calls)
  assert.equal((await w.service.status('ana', 'gcp')).connected, true)
})

test('disconnecting takes along what the person\'s recipes kept of that cloud\'s last answer, and no one else\'s', async () => {
  const w = world()
  const { service, store } = recipesOver(w)
  for (const id of ['gcp', 'azure']) await w.connect('ana', id)
  const drift = { 'drift:unmanaged:gcp:compute:shop-secret-box': 'gcp', 'drift:unmanaged:azure:compute:left-alone': 'azure' }
  for (const [_id, ownerId] of [['r1', 'ana'], ['r2', 'bo']]) {
    await store.instances.insertOne({ _id, ownerId, recipeId: 'github-infrastructure', cursor: { drift: { ...drift }, repos: { 'acme/ops': { sha: 'a' } } } })
    for (const id of ['gcp', 'azure']) await store.ledger.insertOne({ _id: `${_id}:live:${id}`, instanceId: _id, key: `live:${id}`, kind: 'live', data: { provider: id, ok: true, resources: [{ name: 'shop-secret-box' }] } })
  }
  assert.deepEqual(await service.cloudsDisconnect(ANA, { provider: 'gcp' }), { connected: false, drawn: true })
  assert.deepEqual((await store.ledger.find({}).toArray()).map((row) => row._id).sort(), ['r1:live:azure', 'r2:live:azure', 'r2:live:gcp'])
  assert.deepEqual((await store.instances.findOne({ _id: 'r1' })).cursor, { drift: { 'drift:unmanaged:azure:compute:left-alone': 'azure' }, repos: { 'acme/ops': { sha: 'a' } } })
  assert.deepEqual((await store.instances.findOne({ _id: 'r2' })).cursor.drift, drift)
  // nothing of it drawn any more: nothing is said of slates
  assert.equal((await service.cloudsDisconnect(ANA, { provider: 'gcp' })).drawn, undefined)
})

test('what the page says after a disconnect: that slates keep what they show, only where there are such slates', () => {
  assert.equal(disconnectedWords('Google Cloud', { connected: false }), 'Disconnected.')
  assert.equal(disconnectedWords('Azure', { drawn: true, manageUrl: 'https://myapplications.microsoft.com/' }), 'Disconnected. Slates already drawn keep what they show until the recipe runs again. To remove Slatebox from your Azure account too, open https://myapplications.microsoft.com/')
  assert.match(readFileSync(new URL('../enterprise/client/recipes/ConfigForm.jsx', import.meta.url), 'utf8'), /tell\(o\.value, disconnectedWords\(o\.label, out\)\)/)
})

test('the form: one project is picked for you, more are yours to pick; regions and picks do not undo each other', () => {
  const gcp = { value: 'gcp', pick: { key: 'projects', one: 'project', many: 'projects' }, places: [{ id: 'shop-prod', name: 'Shop' }] }
  assert.deepEqual(toggleRow([], gcp, true), [{ provider: 'gcp', projects: ['shop-prod'] }])
  const two = { ...gcp, places: [...gcp.places, { id: 'shop-dev', name: 'Shop' }] }
  assert.deepEqual(toggleRow([{ provider: 'hetzner' }], two, true), [{ provider: 'hetzner' }, { provider: 'gcp' }])
  // signing in again keeps what was picked
  assert.deepEqual(toggleRow([{ provider: 'gcp', projects: ['old-one'] }], two, true), [{ provider: 'gcp', projects: ['old-one'] }])
  assert.deepEqual(toggleRow([{ provider: 'gcp', projects: ['x'] }], two, false), [])
  const rows = [{ provider: 'gcp', projects: ['shop-prod'], regions: ['europe-west1'] }]
  assert.deepEqual(patchRow(rows, 'gcp', { regions: [] }), [{ provider: 'gcp', projects: ['shop-prod'] }])
  assert.deepEqual(patchRow(rows, 'gcp', { projects: [] }), [{ provider: 'gcp', regions: ['europe-west1'] }])
  assert.deepEqual(pickedPlaces({ projects: ['shop-dev', 'gone-now'] }, two).map(placeLabel), ['Shop (shop-dev)', 'gone-now'])
  const schema = manifestFor('github-infrastructure').configSchema
  const live = (x) => !validate(schema, { repos: ['acme/ops'], live: [x] })
  assert.equal(live({ provider: 'gcp', projects: ['shop-prod'] }), true)
  assert.equal(live({ provider: 'azure', subscriptions: [SUB_A] }), true)
  assert.equal(live({ provider: 'gcp', projects: ['../../v1/other'] }), false)
  assert.equal(live({ provider: 'azure', subscriptions: ['x\' or true'] }), false)
})

test('Classroom, under the same Google app, takes every Google Cloud scope Google may name beside its own', () => {
  for (const scope of GCP_READ_SCOPES) assert.ok(CLASSROOM_TOLERATED.includes(scope), scope)
})

test('the server wires it: sign-in finishers, the shared Google grant, the sweep and account removal', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(src, /Object\.assign\(natives, cloudConnect\.natives\)/)
  // both rows are written over only where they still stand
  assert.match(src, /McpCredentials\.updateAsync\(\{ \.\.\.match, _id: id \}/)
  assert.match(src, /CloudAccounts\.updateAsync\(\{ \.\.\.match, _id: id \}/)
  assert.match(src, /await cloudConnect\.forgetPerson\(id\)/)
  assert.match(src, /'\[clouds\]', JSON\.stringify\(\{ \.\.\.entry, at: new Date\(\)\.toISOString\(\) \}\)\),\n\s+record: \(entry\) => activityLog\.record\(entry\),/)
  assert.match(src, /azureApp: async \(\) => \(await integrationApps\.apps\(\)\)\.azure \|\| null,\n\s+signInClientId: microsoftSignInClientId,/)
  assert.match(src, /restarts\.azure = \(principal, flow\) => cloudConnect\.restart\(principal\.userId, 'azure', flow\)/)
  assert.match(src, /clouds: \{ fetch: cloudsFetch, signIns: cloudConnect \}/)
  assert.match(src, /sharesGoogle: \(userId\) => googleSharedBeyond\(userId, GOOGLE_CLOUD_ADDRESS\)/)
  assert.match(src, /sharesGrant: async \(userId\) => .* \|\| googleSharedBeyond\(userId, GOOGLE_ADDRESS\)/)
  assert.match(src, /cloudConnected: \(userId\) => cloudAccountsStore\.get\(`\$\{userId\}:gcp`\)/)
  assert.doesNotMatch(src, /Meteor\.publish\([^)]*cloudAccounts/)
  // index.js is loaded without Meteor too (scripts/advertised-surface.mjs): the settings come with the context
  const index = readFileSync(new URL('../enterprise/server/index.js', import.meta.url), 'utf8')
  assert.match(index, /\.\.\.\(azureOffered\(context\.settings\) && \{ adminConsent: azureAdminConsentAnswer \}\)/)
})

test('a company\'s administrator who approved Slatebox for Azure lands on a plain page: no sign-in, no script, a refusal said as one', async () => {
  const w = world()
  const said = []
  const handlerOf = (extra) => signInRoutes({ signIn: () => w.signIn, origin: () => ORIGIN, log: (x) => said.push(x), ...extra }).find((r) => r.method === 'GET' && r.path === '/connectors/oauth/callback').handler
  const ask = async (handler, query) => {
    const res = { headers: {}, setHeader: (k, v) => (res.headers[k.toLowerCase()] = v), status: (n) => ((res.statusCode = n), res), send: (b) => ((res.body = b), res), end: () => res }
    await handler({ query, headers: {} }, res)
    return res
  }
  const on = handlerOf({ adminConsent: azureAdminConsentAnswer })
  const yes = await ask(on, { admin_consent: 'True', tenant: DIRECTORY, scope: AZURE_SCOPE })
  assert.equal(yes.statusCode, 200)
  assert.match(yes.body, /Slatebox is approved for Azure/)
  assert.doesNotMatch(yes.body, /<script/)
  assert.doesNotMatch(yes.body, new RegExp(DIRECTORY))
  assert.equal(yes.headers['set-cookie'], undefined)
  assert.match((await ask(on, { admin_consent: 'True', error: 'consent_required', error_description: '<b>AADSTS65004</b>' })).body, /Not approved/)
  assert.equal(w.accounts.rows.size + w.credentials.rows.size + w.calls.length, 0)
  // a sign-in's own answer (it has a state) never lands there, and with Azure off nothing does
  assert.match((await ask(on, { admin_consent: 'True', state: 'made-up', code: 'c0de' })).body, /couldn&#39;t be verified/)
  assert.match((await ask(handlerOf({}), { admin_consent: 'True' })).body, /couldn&#39;t be verified/)
})

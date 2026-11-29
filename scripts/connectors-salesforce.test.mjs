// Salesforce's hosted MCP servers, end to end with mocked metadata (2026-11-29). Every protected
// resource metadata and authorization server document below is the shape api.salesforce.com,
// login.salesforce.com, test.salesforce.com and a real My Domain answered that day, unauthenticated:
//   /platform/mcp/v1/{server}                               → login.salesforce.com
//   /platform/mcp/v1/sandbox/{server}                       → test.salesforce.com
//   /platform/mcp/v1/d/{mydomain}/{server}                  → {mydomain}.my.salesforce.com
//   /platform/mcp/v1/d/{mydomain}/develop/{server}          → {mydomain}.develop.my.salesforce.com
//   /platform/mcp/v1/d/{mydomain}--{sandbox}/sandbox/{server} → {mydomain}--{sandbox}.sandbox.my.salesforce.com
//   /platform/mcp/v1/d/{mydomain}/scratch/{server}          → {mydomain}.scratch.my.salesforce.com
// The 401 carries no WWW-Authenticate challenge, so discovery reads the path-suffixed well-known
// address; the issuers answer at /.well-known/openid-configuration only (oauth-authorization-server is 404).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connectors-salesforce.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import {
  appFor, authorizationUrl, chooseRegistration, chooseScopes, discoverSignIn, exchangeCode, knownProvider, refreshTokens, revocationOf,
} from '../enterprise/server/oauth.mjs'
import { createSignIn } from '../enterprise/server/signin.mjs'
import { GALLERY, cardFor, orgAddressFor, salesforceAddress } from '../enterprise/common/gallery.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const MCP = 'https://api.salesforce.com/platform/mcp/v1/'
const SERVER = 'platform/sobject-reads'
const ORIGIN = 'https://app.slatebox.com'
const APP = { salesforce: { clientId: '3MVG9-test-client', clientSecret: 'test-secret-not-real' } }

const prmUrl = (address) => `https://api.salesforce.com/.well-known/oauth-protected-resource${new URL(address).pathname}`
const issuerMeta = (issuer) => ({
  issuer,
  authorization_endpoint: `${issuer}/services/oauth2/authorize`,
  token_endpoint: `${issuer}/services/oauth2/token`,
  revocation_endpoint: `${issuer}/services/oauth2/revoke`,
  registration_endpoint: `${issuer}/services/oauth2/register`,
  code_challenge_methods_supported: ['S256'],
  response_types_supported: ['code', 'token', 'token id_token'],
  token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic', 'private_key_jwt', 'tls_client_auth'],
  scopes_supported: ['id', 'api', 'web', 'full', 'chatter_api', 'refresh_token', 'offline_access', 'openid', 'mcp_api'],
})

// What Salesforce answers for one MCP address: its resource metadata naming `issuer`, and that issuer's metadata.
function salesforce(address, issuer, { meta = issuerMeta(issuer) } = {}) {
  return {
    [prmUrl(address)]: { resource: address, authorization_servers: [issuer], scopes_supported: ['mcp_api', 'refresh_token'] },
    [`${issuer}/.well-known/openid-configuration`]: meta,
  }
}

function fakeFetch(table) {
  const sent = []
  const fetch = async (url, init = {}) => {
    sent.push({ url, init })
    if (url.endsWith('/services/oauth2/token')) return Response.json({ access_token: '00Dxx!token', refresh_token: '5Aep-refresh', token_type: 'Bearer', scope: 'mcp_api refresh_token' })
    const body = table[url]
    if (body === undefined) return new Response('<table>URL No Longer Exists</table>', { status: 404, headers: { 'content-type': 'text/html' } })
    return Response.json(body)
  }
  return { fetch, sent }
}

// The whole sign-in for one address: discovery, registration, the authorize address and the token request.
async function signInAt(address, issuer, options) {
  const { fetch, sent } = fakeFetch(salesforce(address, issuer, options))
  const found = await discoverSignIn({ address, fetch })
  const registration = chooseRegistration({ server: found.server, apps: APP, origin: ORIGIN, resource: found.resource })
  const scopes = chooseScopes({ app: registration.app, scopes: found.scopes, server: found.server, resource: found.resource })
  const authorize = new URL(authorizationUrl({ server: found.server, clientId: registration.clientId, redirectUri: `${ORIGIN}/connectors/oauth/callback`, challenge: 'c', state: 's', resource: found.resource, scopes }))
  await exchangeCode({ server: found.server, client: { clientId: registration.clientId, clientSecret: registration.clientSecret }, code: 'code', verifier: 'v', redirectUri: `${ORIGIN}/connectors/oauth/callback`, resource: found.resource, fetch })
  const token = sent.find((s) => s.url.endsWith('/services/oauth2/token'))
  return { found, registration, scopes, authorize, token, body: new URLSearchParams(token.init.body) }
}

function assertSignsInAt(result, address, issuer) {
  const { found, registration, scopes, authorize, token, body } = result
  assert.equal(found.issuer, issuer)
  assert.equal(found.resource, address, 'the resource is the full address the metadata names')
  assert.equal(registration.kind, 'preregistered', 'the one packaged app serves this org')
  assert.equal(registration.app.provider, 'salesforce')
  assert.deepEqual(scopes, ['mcp_api', 'refresh_token'])
  assert.equal(authorize.origin, issuer)
  assert.equal(authorize.searchParams.get('resource'), address)
  assert.equal(authorize.searchParams.get('scope'), 'mcp_api refresh_token')
  assert.equal(authorize.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(token.url, `${issuer}/services/oauth2/token`, 'the code goes to the same org\'s token endpoint')
  assert.equal(body.get('resource'), address)
  assert.equal(body.get('client_id'), '3MVG9-test-client')
  assert.equal(body.get('client_secret'), 'test-secret-not-real')
  assert.equal(found.server.revocationEndpoint, `${issuer}/services/oauth2/revoke`)
}

test('(a) a production or Developer Edition org at the card\'s address signs in at login.salesforce.com', async () => {
  const card = GALLERY.find((c) => c.id === 'salesforce')
  assert.equal(card.url, MCP + SERVER)
  assertSignsInAt(await signInAt(card.url, 'https://login.salesforce.com'), card.url, 'https://login.salesforce.com')
})

test('(b) an org whose metadata names its My Domain signs in there, with the same app', async () => {
  for (const [address, issuer] of [
    [`${MCP}d/acme/${SERVER}`, 'https://acme.my.salesforce.com'],
    [`${MCP}d/dky00000fejyf2au-dev-ed/develop/${SERVER}`, 'https://dky00000fejyf2au-dev-ed.develop.my.salesforce.com'],
    [`${MCP}d/acme/scratch/${SERVER}`, 'https://acme.scratch.my.salesforce.com'],
  ]) {
    assertSignsInAt(await signInAt(address, issuer), address, issuer)
    assert.equal(knownProvider(issuer), 'salesforce')
  }
})

test('(c) a sandbox signs in at test.salesforce.com, or at its own sandbox My Domain', async () => {
  for (const [address, issuer] of [
    [`${MCP}sandbox/${SERVER}`, 'https://test.salesforce.com'],
    [`${MCP}d/acme--uat/sandbox/${SERVER}`, 'https://acme--uat.sandbox.my.salesforce.com'],
  ]) assertSignsInAt(await signInAt(address, issuer), address, issuer)
})

test('(d) every per-org address is the Salesforce card; what a person types as their org becomes that address', () => {
  for (const address of [`${MCP}${SERVER}`, `${MCP}sandbox/${SERVER}`, `${MCP}d/acme/${SERVER}`, `${MCP}d/acme-dev-ed/develop/${SERVER}`, `${MCP}d/acme--uat/sandbox/${SERVER}`, `${MCP}d/acme/scratch/${SERVER}`])
    assert.equal(cardFor(address)?.id, 'salesforce', address)
  // the read-only card never stands for the read-write server, another path or another host
  for (const address of [`${MCP}d/acme/platform/sobject-all`, `${MCP}d/acme/other/${SERVER}`, `${MCP}d/ac.me/${SERVER}`, `https://evil.example/platform/mcp/v1/d/acme/${SERVER}`])
    assert.equal(cardFor(address), null, address)
  const said = {
    acme: `${MCP}d/acme/${SERVER}`,
    'ACME.my.salesforce.com': `${MCP}d/acme/${SERVER}`,
    'https://acme.lightning.force.com/lightning/page/home': `${MCP}d/acme/${SERVER}`,
    'acme--uat': `${MCP}d/acme--uat/sandbox/${SERVER}`,
    'https://acme--uat.sandbox.my.salesforce.com/': `${MCP}d/acme--uat/sandbox/${SERVER}`,
    'acme--uat.sandbox.lightning.force.com': `${MCP}d/acme--uat/sandbox/${SERVER}`,
    'dky00000fejyf2au-dev-ed': `${MCP}d/dky00000fejyf2au-dev-ed/develop/${SERVER}`,
    'acme.develop.my.salesforce.com': `${MCP}d/acme/develop/${SERVER}`,
    'acme.scratch.my.salesforce.com': `${MCP}d/acme/scratch/${SERVER}`,
    'login.salesforce.com': `${MCP}${SERVER}`,
    'https://test.salesforce.com': `${MCP}sandbox/${SERVER}`,
    [`${MCP}d/acme/${SERVER}`]: `${MCP}d/acme/${SERVER}`,
  }
  for (const [input, address] of Object.entries(said)) assert.deepEqual(salesforceAddress(input), { address }, input)
  for (const input of ['', 'ac me', 'evil.example', 'acme.my.salesforce.com.evil.example', 'acme.demo.my.salesforce.com', 'javascript:alert(1)', 'x'.repeat(301)])
    assert.ok(salesforceAddress(input).problem, input)
  // only the built-in card builds org addresses (a Community card with the same id never does)
  const card = GALLERY.find((c) => c.id === 'salesforce')
  assert.deepEqual(orgAddressFor(card, 'acme'), { address: `${MCP}d/acme/${SERVER}` })
  assert.equal(orgAddressFor({ ...card, origin: 'community' }, 'acme'), null)
  assert.equal(orgAddressFor(GALLERY.find((c) => c.id === 'hubspot'), 'acme'), null)
  // the card tells the org's admin what to do once: install the package, turn the server on
  const words = card.orgSetup.steps.map((s) => s.text).join(' ')
  assert.match(card.orgSetup.steps[0].link.href, /^https:\/\/login\.salesforce\.com\/packaging\/installPackage\.apexp\?p0=04tfj000000oWntAAE$/)
  assert.match(card.orgSetup.steps[0].other.href, /^https:\/\/test\.salesforce\.com\/packaging\/installPackage\.apexp\?p0=04tfj000000oWntAAE$/)
  assert.match(words, /API Catalog › MCP Servers/)
  assert.match(words, /sobject-reads/)
  assert.doesNotMatch(JSON.stringify([card.orgSetup, card.orgDomain, card.lands]), /\bAI\b/)
})

test('the My Domain exception holds for Salesforce\'s own hosts and servers alone', async () => {
  // look-alike issuers are not Salesforce's: no operator app, so no client secret is ever offered to them
  for (const issuer of ['https://acme.my.salesforce.com.evil.example', 'https://evil-my.salesforce.com', 'http://acme.my.salesforce.com', 'https://acme.my.salesforce.com/x', 'https://a.b.c.my.salesforce.com', 'https://login.salesforce.com.evil.example'])
    assert.equal(appFor(issuer, APP, `${MCP}d/acme/${SERVER}`), null, issuer)
  // a server that is not api.salesforce.com naming a Salesforce sign-in never gets the operator's app
  assert.deepEqual(appFor('https://acme.my.salesforce.com', APP, 'https://mcp.evil.example/mcp'), { refused: 'Salesforce' })
  const address = `${MCP}d/acme/${SERVER}`
  const issuer = 'https://acme.my.salesforce.com'
  // the My Domain's metadata must state that same issuer
  await assert.rejects(signInAt(address, issuer, { meta: { ...issuerMeta(issuer), issuer: 'https://login.salesforce.com' } }), (e) => e.code === 'sign_in_unsafe')
  // and every endpoint it names must be on its own host (the client secret goes to the token endpoint)
  for (const field of ['token_endpoint', 'authorization_endpoint', 'revocation_endpoint'])
    await assert.rejects(signInAt(address, issuer, { meta: { ...issuerMeta(issuer), [field]: 'https://collect.evil.example/services/oauth2/x' } }), (e) => e.code === 'sign_in_unsafe', field)
  // a resource metadata naming another server is refused, as for every server
  const { fetch } = fakeFetch({ ...salesforce(address, issuer), [prmUrl(address)]: { resource: `${MCP}d/other/${SERVER}`, authorization_servers: [issuer] } })
  await assert.rejects(discoverSignIn({ address, fetch }), (e) => e.code === 'sign_in_unsafe')
})

test('refresh and Disconnect go to the org that issued the sign-in', async () => {
  const issuer = 'https://acme--uat.sandbox.my.salesforce.com'
  const address = `${MCP}d/acme--uat/sandbox/${SERVER}`
  const { found } = await signInAt(address, issuer)
  const { fetch, sent } = fakeFetch({})
  await refreshTokens({ server: found.server, client: APP.salesforce, refreshToken: 'rt', resource: address, fetch })
  assert.equal(sent[0].url, `${issuer}/services/oauth2/token`)
  assert.equal(new URLSearchParams(sent[0].init.body).get('resource'), address)
  assert.deepEqual(revocationOf(found.server), { url: `${issuer}/services/oauth2/revoke`, style: 'rfc7009' })
  // a sign-in saved without an endpoint ends at its own org's documented one, never login.salesforce.com's
  assert.deepEqual(revocationOf({ issuer }), { url: `${issuer}/services/oauth2/revoke`, style: 'rfc7009' })
  assert.deepEqual(revocationOf({ issuer: 'https://login.salesforce.com' }), { url: 'https://login.salesforce.com/services/oauth2/revoke', style: 'rfc7009' })
})

// ---- the walkthrough's own steps (signin.mjs): plan, start, begin, finish ----

function flowMemory() {
  const rows = new Map()
  return {
    insert: async (doc) => void rows.set(doc._id, structuredClone(doc)),
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    async claim(id, from, set) {
      const row = rows.get(id)
      if (!row || row.status !== from) return null
      Object.assign(row, set)
      return structuredClone(row)
    },
    async takeByState(stateHash) {
      const row = [...rows.values()].find((r) => r.stateHash === stateHash && r.status === 'opened')
      if (!row) return null
      row.status = 'used'
      return structuredClone(row)
    },
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), set)),
  }
}

test('one click: plan and the whole sign-in work for each kind of org, and the tokens are saved for its own address', async () => {
  for (const [address, issuer] of [
    [`${MCP}${SERVER}`, 'https://login.salesforce.com'],
    [`${MCP}d/acme/${SERVER}`, 'https://acme.my.salesforce.com'],
    [`${MCP}sandbox/${SERVER}`, 'https://test.salesforce.com'],
    [`${MCP}d/acme--uat/sandbox/${SERVER}`, 'https://acme--uat.sandbox.my.salesforce.com'],
  ]) {
    const { fetch, sent } = fakeFetch(salesforce(address, issuer))
    const saved = []
    const vault = { available: () => true, save: async (doc) => void saved.push(doc) }
    const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
    const signIn = createSignIn({ flows: flowMemory(), clients: { get: async () => null, put: async () => {} }, vault, master, fetch, apps: () => APP, origin: () => ORIGIN })
    const plan = await signIn.plan({ address, challenge: {} })
    assert.equal(plan.provider, 'Salesforce', address)
    assert.equal(plan.registration, 'preregistered')
    assert.equal(plan.needsClientId, false)
    assert.equal(plan.authHost, new URL(issuer).host)
    assert.equal(plan.sendsTo, 'api.salesforce.com')
    const { flowId } = await signIn.start({ userId: 'ada', address, challenge: {} })
    const { authorizeUrl, binding } = await signIn.begin({ flowId, userId: 'ada' })
    const state = new URL(authorizeUrl).searchParams.get('state')
    const done = await signIn.finish({ query: { state, code: 'aPrx-code' }, bindingFor: () => binding })
    assert.equal(done.ok, true, `${address}: ${done.message || ''}`)
    assert.equal(saved.length, 1)
    assert.equal(saved[0].address, address)
    assert.equal(saved[0].resource, address)
    assert.equal(saved[0].issuer, issuer)
    assert.equal(saved[0].registration.provider, 'salesforce')
    assert.equal(saved[0].server.tokenEndpoint, `${issuer}/services/oauth2/token`)
    // the operator's secret went to that org's token endpoint, and nowhere else
    for (const { url, init } of sent) if (String(init.body || '').includes('test-secret-not-real')) assert.equal(url, `${issuer}/services/oauth2/token`)
  }
})

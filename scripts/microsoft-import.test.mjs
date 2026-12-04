// Import from SharePoint or OneDrive (enterprise/server/microsoft): a 1-click Connect through the
// Microsoft (Entra) app Slatebox registers once (Admin › Integration apps), PKCE and read-only Graph
// scopes, a file found (recent, search, sites, folders, a pasted link) and read as the person, and
// drawn by the app's own import (slate-diagram-import.mjs drawImport). Against a faked Microsoft Graph.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/microsoft-import.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import {
  adminConsentUrl, createMicrosoftService, entryOf, microsoftAuthorizeUrl, microsoftOnlyFetch, resolveMicrosoftLimits, scopesOf, shareIdOf,
  ADMIN_CONSENT_PATH, GRAPH_ALLOWED_SCOPES, GRAPH_PERMISSIONS, MICROSOFT_ADDRESS, MICROSOFT_ENDPOINTS, MICROSOFT_ISSUER, MICROSOFT_SCOPES, MY_APPS_URL,
} from '../enterprise/server/microsoft/graph.mjs'
import { microsoftActions } from '../enterprise/server/microsoft/actions.mjs'
import { adminConsentAnswer, adminConsentPage, microsoftRoutes } from '../enterprise/server/microsoft/routes.mjs'
import { microsoftCallbackRefusal, MICROSOFT_ADMIN_NEEDED, MICROSOFT_WORK_ACCOUNT } from '../enterprise/common/microsoft-words.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { createMcpFetch } from '../enterprise/server/mcp-fetch.mjs'
import { revocationOf } from '../enterprise/server/oauth.mjs'
import { APP_PROVIDERS, EDITABLE_PROVIDERS } from '../enterprise/server/integration-apps.mjs'
import { clientIdProblem } from '../web/app/imports/api/common/integration-client-ids.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const visio = readFileSync(new URL('./fixtures/diagram-import/architecture.vsdx', import.meta.url))
const drawio = readFileSync(new URL('./fixtures/diagram-import/order-flow.drawio', import.meta.url))
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const TENANT = '72f988bf-86f1-41af-91ab-2d7cd011db47'
const DRIVE = 'b!abcDEF123_-xyz'
const json = (status, body) => ({ status, ok: status < 300, json: async () => body, text: async () => JSON.stringify(body), arrayBuffer: async () => Buffer.from(JSON.stringify(body)) })
const bytes = (status, buffer) => ({ status, ok: status < 300, json: async () => JSON.parse(buffer.toString()), arrayBuffer: async () => buffer })
const GRANTED = 'https://graph.microsoft.com/Files.Read.All https://graph.microsoft.com/Sites.Read.All https://graph.microsoft.com/User.Read'

const FILES = {
  '01VISIO': { id: '01VISIO', name: 'Architecture.vsdx', size: visio.length, file: {}, webUrl: 'https://contoso.sharepoint.com/sites/eng/Shared%20Documents/Architecture.vsdx', cTag: 'c1', parentReference: { driveId: DRIVE }, body: visio },
  '01DRAWIO': { id: '01DRAWIO', name: 'Order flow.drawio', size: drawio.length, file: {}, webUrl: 'https://contoso.sharepoint.com/sites/eng/Shared%20Documents/Order%20flow.drawio', cTag: 'c2', parentReference: { driveId: DRIVE }, body: drawio },
  '01DOCX': { id: '01DOCX', name: 'Plan.docx', size: 120, file: {}, webUrl: 'https://contoso.sharepoint.com/x/Plan.docx', parentReference: { driveId: DRIVE }, body: Buffer.from('PK\u0003\u0004 not a diagram') },
  '01BIG': { id: '01BIG', name: 'Huge.vsdx', size: 6 * 1024 * 1024, file: {}, parentReference: { driveId: DRIVE }, body: Buffer.alloc(10) },
  '01FOLDER': { id: '01FOLDER', name: 'Designs', folder: { childCount: 2 }, parentReference: { driveId: DRIVE } },
}
const meta = (f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== 'body'))

function rig({ token = { access_token: 'ms_at', token_type: 'Bearer', expires_in: 3599, scope: GRANTED, refresh_token: 'ms_rt' }, app = { clientId: '11111111-2222-3333-4444-555555555555', clientSecret: 'abc8Q~secret' }, status401 = 0, tokenError = null, quota = null } = {}) {
  const calls = []
  const saved = []
  const accounts = new Map()
  const forced = []
  let unauthorized = status401
  const fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const u = new URL(url)
    if (u.host === 'login.microsoftonline.com' && u.pathname.endsWith('/oauth2/v2.0/token')) return json(200, token)
    if (u.host !== 'graph.microsoft.com') return json(404, {})
    if (unauthorized > 0 && u.pathname !== '/v1.0/me' && u.pathname !== '/v1.0/organization') {
      unauthorized -= 1
      return json(401, { error: { code: 'InvalidAuthenticationToken' } })
    }
    const path = decodeURIComponent(u.pathname)
    if (path === '/v1.0/me') return json(200, { id: 'u-1', displayName: 'Ana', userPrincipalName: 'ana@contoso.com' })
    if (path === '/v1.0/organization') return json(200, { value: [{ id: TENANT.toUpperCase(), displayName: 'Contoso' }] })
    if (path === '/v1.0/me/drive/recent') return json(200, { value: [{ id: 'local', name: 'Architecture.vsdx', remoteItem: { ...meta(FILES['01VISIO']) } }, { id: 'bad', name: 'x', remoteItem: { id: 'has space', parentReference: { driveId: DRIVE } } }] })
    if (path === '/v1.0/me/drive/root/children') return json(200, { value: [meta(FILES['01FOLDER']), meta(FILES['01DOCX'])] })
    if (path === '/v1.0/search/query') return json(200, { value: [{ hitsContainers: [{ hits: [{ resource: meta(FILES['01DRAWIO']) }] }] }] })
    if (path === '/v1.0/sites') return json(200, { value: [{ id: 'contoso.sharepoint.com,1111,2222', displayName: 'Engineering', webUrl: 'https://contoso.sharepoint.com/sites/eng' }] })
    if (path === '/v1.0/me/followedSites') return json(200, { value: [] })
    if (path === '/v1.0/sites/contoso.sharepoint.com,1111,2222/drives') return json(200, { value: [{ id: DRIVE, name: 'Documents', webUrl: 'https://contoso.sharepoint.com/sites/eng/Shared%20Documents' }] })
    if (path === `/v1.0/drives/${DRIVE}/root/children`) return json(200, { value: [meta(FILES['01VISIO']), meta(FILES['01FOLDER'])] })
    if (path === `/v1.0/drives/${DRIVE}/items/01FOLDER/children`) return json(200, { value: [meta(FILES['01DRAWIO'])] })
    const share = /^\/v1\.0\/shares\/(u![A-Za-z0-9_-]+)\/driveItem$/.exec(path)
    if (share) {
      const link = Buffer.from(share[1].slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
      const found = Object.values(FILES).find((f) => f.webUrl === link)
      return found ? json(200, meta(found)) : json(404, {})
    }
    const item = new RegExp(`^/v1\\.0/drives/${DRIVE.replace(/[!]/g, '\\!')}/items/([A-Za-z0-9]+)(/content)?$`).exec(path)
    if (item) {
      const f = FILES[item[1]]
      if (!f) return json(404, {})
      return item[2] ? bytes(200, f.body) : json(200, meta(f))
    }
    return json(404, {})
  }
  const vault = {
    available: () => true,
    save: async (doc) => saved.push(doc),
    remove: async () => ({ removed: true, revoked: false }),
    tokenFor: async (userId, address, { force = false } = {}) => {
      if (tokenError) throw Object.assign(new Error('renewal'), { code: tokenError })
      if (force) forced.push(address)
      return saved.some((d) => d.userId === userId && d.address === address) ? 'ms_at' : null
    },
  }
  const signIn = { startNative: async (args) => ({ flowId: 'f1', authHost: new URL(args.authorize('state1', 'https://app.example/connectors/oauth/callback', 'challenge1')).host, args }) }
  const accountStore = { get: async (id) => accounts.get(id) || null, put: async (doc) => accounts.set(doc._id, doc), remove: async (id) => accounts.delete(id), all: async () => [...accounts.values()] }
  const audits = []
  const logs = []
  const service = createMicrosoftService({ vault, signIn, fetch, quota, apps: async () => (app ? { microsoft: app } : {}), origin: () => 'https://app.example', accounts: accountStore, audit: (e) => audits.push(e), now: () => Date.UTC(2026, 10, 30), log: { warn: (line) => logs.push(line) } })
  return { service, calls, saved, accounts, forced, audits, logs }
}
const FLOW = { userId: 'ana', redirectUri: 'https://app.example/connectors/oauth/callback' }
const connected = async (r) => {
  await r.service.finishInstall(FLOW, 'code1', { verifier: 'verifier1' })
  return r
}

test('Microsoft is the Entra app an admin adds once in Integration apps (the same app the Microsoft 365 card uses)', () => {
  assert.ok(APP_PROVIDERS.includes('microsoft') && EDITABLE_PROVIDERS.includes('microsoft'))
  assert.equal(clientIdProblem('microsoft', '11111111-2222-3333-4444-555555555555'), null)
  assert.equal(MICROSOFT_ISSUER, 'https://login.microsoftonline.com/organizations/v2.0')
  // Microsoft has no endpoint that ends one sign-in: Disconnect never pretends it revoked anything.
  assert.equal(revocationOf({ issuer: MICROSOFT_ISSUER, tokenEndpoint: MICROSOFT_ENDPOINTS.token }), null)
})

test('the scopes are read only: Files.Read.All, User.Read and offline_access, nothing else (Sites.Read.All is never asked for)', () => {
  assert.deepEqual([...GRAPH_PERMISSIONS], ['Files.Read.All', 'User.Read'])
  assert.deepEqual([...MICROSOFT_SCOPES], ['https://graph.microsoft.com/Files.Read.All', 'https://graph.microsoft.com/User.Read', 'offline_access'])
  for (const scope of MICROSOFT_SCOPES) assert.doesNotMatch(scope, /write|manage|fullcontrol/i)
  assert.deepEqual(scopesOf('https://graph.microsoft.com/Files.Read.All User.Read'), ['files.read.all', 'user.read'])
})

test('nothing shows until the app is added: status says not configured, and Connect says an admin adds it', async () => {
  const { service } = rig({ app: null })
  const status = await service.status(ana)
  assert.equal(status.configured, false)
  assert.equal(status.adminConsentUrl, null)
  await assert.rejects(service.connect(ana), { code: 'not_configured', message: /Admin › AI control › Integration apps/ })
  await assert.rejects(service.status({ kind: 'guest', userId: 'g' }), { code: 'sign_in' })
})

test('Connect opens Microsoft\'s own page: authorization code with PKCE S256, the read scopes, the fixed callback', async () => {
  const r = rig()
  const started = await r.service.connect(ana)
  assert.equal(started.authHost, 'login.microsoftonline.com')
  assert.equal(started.args.kind, 'microsoft')
  assert.equal(started.args.pkce, true, 'the sign-in flow seals a verifier for the finisher')
  const url = new URL(microsoftAuthorizeUrl({ clientId: 'cid', state: 's', redirectUri: 'https://app.example/connectors/oauth/callback', challenge: 'ch' }))
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/organizations/oauth2/v2.0/authorize')
  assert.equal(url.searchParams.get('response_type'), 'code')
  assert.equal(url.searchParams.get('code_challenge'), 'ch')
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
  assert.equal(url.searchParams.get('scope'), MICROSOFT_SCOPES.join(' '))
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example/connectors/oauth/callback')
  assert.equal(url.searchParams.get('resource'), null, 'Microsoft identity v2 refuses RFC 8707 resource')
})

test('the callback exchanges the code with the verifier and the secret, seals the grant with its refresh scopes, and names the person and organization', async () => {
  const r = await connected(rig())
  const exchange = r.calls.find((c) => c.url === MICROSOFT_ENDPOINTS.token)
  const body = new URLSearchParams(exchange.init.body)
  assert.equal(body.get('grant_type'), 'authorization_code')
  assert.equal(body.get('code_verifier'), 'verifier1')
  assert.equal(body.get('client_secret'), 'abc8Q~secret')
  assert.equal(body.get('scope'), MICROSOFT_SCOPES.join(' '))
  const sealed = r.saved[0]
  assert.equal(sealed.address, MICROSOFT_ADDRESS)
  assert.equal(sealed.registration.provider, 'microsoft')
  assert.equal(sealed.server.tokenEndpoint, MICROSOFT_ENDPOINTS.token)
  assert.equal(sealed.server.noResource, true)
  assert.deepEqual(sealed.server.refreshScopes, [...MICROSOFT_SCOPES], 'a refresh asks for the same scopes again')
  assert.deepEqual(sealed.server.allowedScopes, [...GRAPH_ALLOWED_SCOPES], 'a renewal is checked against the same short list')
  const account = r.accounts.get('ana')
  assert.equal(account.tenantId, TENANT, 'the tenant is kept lowercase, for the watch\'s tenant check')
  assert.equal(account.orgName, 'Contoso')
  const status = await r.service.status(ana)
  assert.equal(status.connected, true)
  assert.equal(status.account, 'ana@contoso.com')
  assert.equal(status.organization, 'Contoso')
  assert.equal(status.sites, true)
  assert.ok(!JSON.stringify(status).includes('ms_at') && !JSON.stringify(status).includes('ms_rt'), 'never a token')
  await assert.rejects(rig().service.finishInstall(FLOW, 'code1', {}), { code: 'unverified' })
})

test('a grant that can change files is not kept; one without Files.Read.All or a refresh token is refused', async () => {
  const wide = rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: `${GRANTED} https://graph.microsoft.com/Files.ReadWrite.All`, refresh_token: 'rt' } })
  await assert.rejects(wide.service.finishInstall(FLOW, 'c', { verifier: 'v' }), { code: 'scope_wrong', message: /did not keep it/ })
  assert.equal(wide.saved.length, 0)
  assert.match(wide.logs[0], /Files\.ReadWrite\.All/i)
  const narrow = rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: 'User.Read', refresh_token: 'rt' } })
  await assert.rejects(narrow.service.finishInstall(FLOW, 'c', { verifier: 'v' }), { code: 'scope_missing' })
  const once = rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: GRANTED } })
  await assert.rejects(once.service.finishInstall(FLOW, 'c', { verifier: 'v' }), { code: 'no_offline' })
  // Sign-in basics and Sites.Read.All (an admin granted it on purpose) are kept.
  const extra = rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: `${GRANTED} openid profile email`, refresh_token: 'rt' } })
  await extra.service.finishInstall(FLOW, 'c', { verifier: 'v' })
  assert.equal(extra.saved.length, 1)
})

test('any Graph permission beyond the short read list is refused, not only the ones that write: full access as the person, mail, chats', async () => {
  for (const more of ['Directory.AccessAsUser.All', 'EWS.AccessAsUser.All', 'IMAP.AccessAsUser.All', 'user_impersonation', 'Mail.Read', 'Chat.Read', 'Sites.FullControl.All', 'Notes.Read.All']) {
    const r = rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: `${GRANTED} https://graph.microsoft.com/${more}`, refresh_token: 'rt' } })
    await assert.rejects(r.service.finishInstall(FLOW, 'c', { verifier: 'v' }), { code: 'scope_wrong', message: new RegExp(more.toLowerCase().replace(/\./g, '\\.')) }, more)
    assert.equal(r.saved.length, 0, `${more}: nothing kept`)
    assert.equal(r.accounts.size, 0, `${more}: no account row`)
  }
})

test('only Microsoft\'s sign-in and Graph hosts are reached', async () => {
  const guarded = microsoftOnlyFetch(async () => json(200, {}))
  await assert.rejects(async () => guarded('https://evil.example/v1.0/me'), { code: 'blocked' })
  await assert.rejects(async () => guarded('http://graph.microsoft.com/v1.0/me'), { code: 'blocked' })
  await assert.rejects(async () => guarded('https://contoso.sharepoint.com/_layouts/download'), { code: 'blocked' }, 'a download is reached only through Graph\'s own redirect')
  assert.equal((await guarded('https://graph.microsoft.com/v1.0/me')).status, 200)
  assert.equal((await guarded('https://login.microsoftonline.com/organizations/oauth2/v2.0/token')).status, 200)
})

test('picking: recent files (from any drive), the person\'s OneDrive, a search, sites, a site\'s libraries and folders', async () => {
  const r = await connected(rig())
  const recent = await r.service.browse(ana, { where: 'recent' })
  assert.deepEqual(recent.entries.map((e) => [e.kind, e.name, e.driveId, e.itemId, e.importable]), [['file', 'Architecture.vsdx', DRIVE, '01VISIO', true]], 'ids Graph would not take are dropped')
  const mine = await r.service.browse(ana, { where: 'mine' })
  assert.deepEqual(mine.entries.map((e) => [e.kind, e.name, e.importable]), [['folder', 'Designs', false], ['file', 'Plan.docx', false]])
  const found = await r.service.browse(ana, { where: 'search', query: 'order flow' })
  assert.deepEqual(found.entries.map((e) => e.name), ['Order flow.drawio'])
  const search = r.calls.find((c) => c.url.endsWith('/v1.0/search/query'))
  assert.equal(search.init.method, 'POST')
  assert.deepEqual(JSON.parse(search.init.body).requests[0].entityTypes, ['driveItem'])
  await assert.rejects(r.service.browse(ana, { where: 'search' }), { code: 'invalid_request' })
  const sites = await r.service.browse(ana, { where: 'sites', query: 'eng' })
  assert.deepEqual(sites.entries, [{ kind: 'site', name: 'Engineering', siteId: 'contoso.sharepoint.com,1111,2222', webUrl: 'https://contoso.sharepoint.com/sites/eng' }])
  const libraries = await r.service.browse(ana, { where: 'site', siteId: 'contoso.sharepoint.com,1111,2222' })
  assert.deepEqual(libraries.entries.map((e) => [e.kind, e.name, e.driveId]), [['library', 'Documents', DRIVE]])
  const top = await r.service.browse(ana, { where: 'folder', driveId: DRIVE })
  assert.deepEqual(top.entries.map((e) => e.name), ['Architecture.vsdx', 'Designs'])
  const inside = await r.service.browse(ana, { where: 'folder', driveId: DRIVE, itemId: '01FOLDER' })
  assert.deepEqual(inside.entries.map((e) => e.name), ['Order flow.drawio'])
  await assert.rejects(r.service.browse(ana, { where: 'folder', driveId: '../../me' }), { code: 'invalid_request' })
  await assert.rejects(r.service.browse(ana, { where: 'elsewhere' }), { code: 'invalid_request' })
  await assert.rejects(rig().service.browse(ana, { where: 'recent' }), { code: 'not_connected' })
  // No Sites.Read.All granted: sites are not listed, with words that say what else works.
  const noSites = await connected(rig({ token: { access_token: 'at', token_type: 'Bearer', expires_in: 3599, scope: 'Files.Read.All User.Read', refresh_token: 'rt' } }))
  await assert.rejects(noSites.service.browse(ana, { where: 'sites' }), { code: 'sites_not_allowed', message: /paste its link/ })
})

test('a file is read as the person (its bytes from /content); a pasted link goes through Graph\'s shares; folders, other hosts and files past 5 MB are refused', async () => {
  const r = await connected(rig())
  const read = await r.service.readFile(ana, { driveId: DRIVE, itemId: '01VISIO' })
  assert.equal(read.name, 'Architecture.vsdx')
  assert.ok(read.bytes.equals(visio))
  assert.equal(read.webUrl, FILES['01VISIO'].webUrl)
  const content = r.calls.find((c) => c.url.endsWith('/items/01VISIO/content'))
  assert.match(content.init.headers.authorization, /^Bearer ms_at$/)
  const byLink = await r.service.readFile(ana, { link: FILES['01DRAWIO'].webUrl })
  assert.equal(byLink.itemId, '01DRAWIO')
  const shareCall = r.calls.find((c) => c.url.includes('/v1.0/shares/'))
  assert.match(shareCall.url, /\/v1\.0\/shares\/u!/)
  assert.equal(shareIdOf('https://evil.example/x'), null)
  assert.equal(shareIdOf('http://contoso.sharepoint.com/x'), null)
  assert.equal(shareIdOf('https://contoso.sharepoint.com.evil.example/x'), null)
  assert.match(shareIdOf('https://contoso-my.sharepoint.com/:u:/g/personal/ana/abc?e=1'), /^u![A-Za-z0-9_-]+$/)
  await assert.rejects(r.service.readFile(ana, { link: 'https://evil.example/file.vsdx' }), { code: 'invalid_request' })
  await assert.rejects(r.service.readFile(ana, { driveId: DRIVE, itemId: '01FOLDER' }), { code: 'not_a_file' })
  await assert.rejects(r.service.readFile(ana, { driveId: DRIVE, itemId: '01BIG' }), { code: 'too_large' })
  await assert.rejects(r.service.readFile(ana, { driveId: DRIVE, itemId: '01MISSING' }), { status: 404 })
  assert.ok(!r.calls.some((c) => c.url.includes('01BIG/content')), 'a file past 5 MB is never downloaded')
})

test('an expired token is renewed once; a refused renewal asks to connect again and marks the account', async () => {
  const r = await connected(rig({ status401: 1 }))
  await r.service.browse(ana, { where: 'recent' })
  assert.deepEqual(r.forced, [MICROSOFT_ADDRESS])
  const ended = await connected(rig({ tokenError: 'needs_sign_in' }))
  await assert.rejects(ended.service.browse(ana, { where: 'recent' }), { code: 'needs_sign_in' })
  assert.equal(ended.accounts.get('ana').status, 'needs_sign_in')
  assert.equal((await ended.service.status(ana)).connected, false)
  const busy = await connected(rig({ tokenError: 'busy' }))
  await assert.rejects(busy.service.browse(ana, { where: 'recent' }), { code: 'microsoft_busy' })
  assert.equal(busy.accounts.get('ana').status, 'active', 'a renewal that failed for a moment ends nothing')
})

test('the vault renews a Microsoft sign-in with its scopes again (Microsoft\'s v2 refresh), and keeps a rotated refresh token', async () => {
  const { loadMasterKey } = await import('../web/app/server/metering/vault.mjs')
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64') })
  assert.ok(master)
  const rows = new Map()
  const store = {
    put: async (doc) => rows.set(doc._id, structuredClone(doc)),
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    update: async (id, set) => Object.assign(rows.get(id), structuredClone(set)),
    claim: async (id, leaseId) => { const row = rows.get(id); if (row.lease) return false; row.lease = leaseId; return true },
    release: async (id) => { rows.get(id).lease = null },
    remove: async (id) => rows.delete(id),
  }
  const asked = []
  let t = Date.UTC(2026, 10, 30)
  const answer = { access_token: 'new_at', token_type: 'Bearer', expires_in: 3600, refresh_token: 'new_rt', scope: GRANTED }
  const fetch = async (url, init) => {
    asked.push({ url, body: new URLSearchParams(init.body) })
    return { ok: true, status: 200, text: async () => JSON.stringify(answer), json: async () => answer }
  }
  const vault = createVault({ store, master, fetch, secretFor: () => 'abc8Q~secret', now: () => t })
  await vault.save({ userId: 'ana', address: MICROSOFT_ADDRESS, resource: null, issuer: MICROSOFT_ISSUER, kind: 'oauth', registration: { kind: 'preregistered', provider: 'microsoft', clientId: 'cid' }, server: { issuer: MICROSOFT_ISSUER, tokenEndpoint: MICROSOFT_ENDPOINTS.token, noResource: true, refreshScopes: [...MICROSOFT_SCOPES], allowedScopes: [...GRAPH_ALLOWED_SCOPES] }, tokens: { accessToken: 'old_at', refreshToken: 'old_rt', expiresAt: t + 3600000, scopes: ['files.read.all'] } })
  assert.equal(await vault.tokenFor('ana', MICROSOFT_ADDRESS), 'old_at')
  assert.equal(asked.length, 0)
  t += 3600000
  assert.equal(await vault.tokenFor('ana', MICROSOFT_ADDRESS), 'new_at')
  assert.equal(asked[0].url, MICROSOFT_ENDPOINTS.token)
  assert.equal(asked[0].body.get('grant_type'), 'refresh_token')
  assert.equal(asked[0].body.get('refresh_token'), 'old_rt')
  assert.equal(asked[0].body.get('scope'), MICROSOFT_SCOPES.join(' '))
  assert.equal(asked[0].body.get('resource'), null)
  assert.equal(asked[0].body.get('client_secret'), 'abc8Q~secret')
  // The rotated refresh token is the one spent next time (forced: as after Graph answered 401).
  await vault.tokenFor('ana', MICROSOFT_ADDRESS, { force: true })
  assert.equal(asked[1].body.get('refresh_token'), 'new_rt')
  // A sign-in saved without refreshScopes (the Microsoft 365 card's Work IQ sign-in) refreshes as before: no scope.
  await vault.save({ userId: 'bo', address: 'https://workiq.svc.cloud.microsoft/mcp', resource: 'https://workiq.svc.cloud.microsoft', issuer: MICROSOFT_ISSUER, kind: 'oauth', registration: { kind: 'preregistered', provider: 'microsoft', clientId: 'cid' }, server: { issuer: MICROSOFT_ISSUER, tokenEndpoint: MICROSOFT_ENDPOINTS.token, noResource: true }, tokens: { accessToken: 'a', refreshToken: 'r', expiresAt: t - 1000 } })
  await vault.tokenFor('bo', 'https://workiq.svc.cloud.microsoft/mcp')
  assert.equal(asked[2].body.get('scope'), null)
  // An admin approved more for the app since Ana connected: the renewal that carries it is refused,
  // the sign-in dropped (both tokens), and Ana is asked to connect again.
  answer.scope = `${GRANTED} https://graph.microsoft.com/Directory.AccessAsUser.All`
  const logged = []
  const strict = createVault({ store, master, fetch, secretFor: () => 'abc8Q~secret', now: () => t, log: (e) => logged.push(e) })
  await assert.rejects(strict.tokenFor('ana', MICROSOFT_ADDRESS, { force: true }), { code: 'needs_sign_in' })
  const row = rows.get(`${[...rows.keys()].find((k) => rows.get(k).address === MICROSOFT_ADDRESS)}`)
  assert.equal(row.status, 'needs_sign_in')
  assert.equal(row.access, null)
  assert.equal(row.refresh, null)
  assert.deepEqual(logged.map((e) => [e.kind, e.scopes]), [['scope_widened', ['directory.accessasuser.all']]])
})

test('microsoft.importFile draws a Visio file from SharePoint as a new private slate that links back to it', async () => {
  const r = await connected(rig())
  const made = []
  const registry = createAppRegistry({
    microsoftImport: true,
    extraActions: microsoftActions(() => r.service),
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'fromSharePoint',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
    },
  })
  const out = await registry.run(ana, 'microsoft.importFile', { driveId: DRIVE, itemId: '01VISIO' })
  assert.equal(out.status, 201)
  assert.equal(out.body.format, 'visio')
  assert.match(out.body.message, /^Imported a Visio diagram: \d+ notes?, \d+ lines?/)
  assert.ok(out.body.notes > 0)
  assert.equal(made[0].importedFrom.sourceUrl, FILES['01VISIO'].webUrl, '"Open original" goes back to SharePoint')
  assert.equal(made[0].importedFrom.fileName, 'Architecture.vsdx')
  // A pasted link and a draw.io file.
  const linked = await registry.run(ana, 'microsoft.importFile', { link: FILES['01DRAWIO'].webUrl, mode: 'preview' })
  assert.equal(linked.body.format, 'drawio')
  // A Word document: 415 with words that say what is read.
  await assert.rejects(registry.run(ana, 'microsoft.importFile', { driveId: DRIVE, itemId: '01DOCX' }), { status: 415, message: /Word documents, spreadsheets and PDFs are not read yet/ })
  await assert.rejects(registry.run(ana, 'microsoft.importFile', { link: FILES['01DRAWIO'].webUrl, driveId: DRIVE, itemId: '01VISIO' }), { status: 400 })
  await assert.rejects(registry.run(ana, 'microsoft.importFile', { driveId: DRIVE }), { status: 400 })
  // A person who never connected is told to connect; an app connected to Slatebox never reads Microsoft files.
  await assert.rejects(registry.run({ ...ana, userId: 'bo' }, 'microsoft.importFile', { driveId: DRIVE, itemId: '01VISIO' }), { status: 401 })
  await assert.rejects(registry.run({ ...ana, oauth: { clientId: 'app' } }, 'microsoft.browse', { where: 'recent' }), { status: 403 })
})

test('only the person, in their own session, looks through or imports their Microsoft files: never an API token or agent', async () => {
  const actions = microsoftActions(() => null)
  for (const id of ['microsoft.browse', 'microsoft.importFile', 'microsoft.connect', 'microsoft.disconnect']) assert.deepEqual(actions.find((a) => a.id === id).principals, ['person'], id)
  const r = await connected(rig())
  const registry = createAppRegistry({ microsoftImport: true, extraActions: microsoftActions(() => r.service), deps: { loadUser: async (id) => ({ _id: id }) } })
  const agent = { kind: 'agent', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
  const before = r.calls.length
  await assert.rejects(registry.run(agent, 'microsoft.browse', { where: 'search', query: 'payroll' }))
  await assert.rejects(registry.run(agent, 'microsoft.importFile', { link: FILES['01DRAWIO'].webUrl }))
  assert.equal(r.calls.length, before, 'Graph never reached for a token')
})

test('who may draw where is checked before the file is read or counted', async () => {
  const taken = []
  const quota = { take: async (key) => { taken.push(key); return { allowed: true } } }
  const r = await connected(rig({ quota }))
  const registry = createAppRegistry({ microsoftImport: true, extraActions: microsoftActions(() => r.service), deps: { loadUser: async (id) => ({ _id: id, isAnonymous: true }) } })
  const before = r.calls.length
  await assert.rejects(registry.run(ana, 'microsoft.importFile', { driveId: DRIVE, itemId: '01VISIO' }), { status: 403, code: 'registration_required' })
  assert.equal(r.calls.length, before, 'no Graph call')
  assert.deepEqual(taken, [], 'no allowance spent')
})

test('a real download: Graph\'s /content redirects to the tenant\'s SharePoint host through the guarded fetch, which drops the token there; a redirect to a private address is refused', async () => {
  const seen = { graph: [], sharepoint: [] }
  const sharepoint = http.createServer((req, res) => {
    seen.sharepoint.push({ url: req.url, authorization: req.headers.authorization || null })
    res.writeHead(200, { 'content-type': 'application/octet-stream' })
    res.end(visio)
  })
  await new Promise((done) => sharepoint.listen(0, '127.0.0.1', done))
  const spOrigin = `http://127.0.0.1:${sharepoint.address().port}`
  let redirectTo = `${spOrigin}/download/Architecture.vsdx?tempauth=x`
  const graph = http.createServer((req, res) => {
    seen.graph.push({ url: req.url, authorization: req.headers.authorization || null })
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    if (path === '/v1.0/me') return send(200, { id: 'u-1', userPrincipalName: 'ana@contoso.com' })
    if (path === '/v1.0/organization') return send(200, { value: [{ id: TENANT, displayName: 'Contoso' }] })
    if (path === `/v1.0/drives/${DRIVE}/items/01VISIO`) return send(200, meta(FILES['01VISIO']))
    if (path === `/v1.0/drives/${DRIVE}/items/01VISIO/content`) {
      res.writeHead(302, { location: redirectTo })
      return res.end()
    }
    return send(404, {})
  })
  await new Promise((done) => graph.listen(0, '127.0.0.1', done))
  const graphOrigin = `http://127.0.0.1:${graph.address().port}`
  try {
    const devOrigins = [graphOrigin, spOrigin]
    const guarded = createMcpFetch({ devOrigins, methods: ['GET', 'POST', 'PATCH', 'DELETE'], maxRedirects: 1, maxBytes: 5 * 1024 * 1024 + 64 * 1024 })
    const saved = []
    const accounts = new Map()
    const service = createMicrosoftService({
      vault: { available: () => true, save: async (d) => saved.push(d), tokenFor: async () => 'ms_at' },
      accounts: { get: async (id) => accounts.get(id) || null, put: async (d) => accounts.set(d._id, d), remove: async () => {}, all: async () => [] },
      signIn: {}, fetch: microsoftOnlyFetch(guarded, { devOrigins }), apps: async () => ({ microsoft: { clientId: 'cid', clientSecret: 's' } }),
      endpoints: { ...MICROSOFT_ENDPOINTS, graph: graphOrigin },
    })
    accounts.set('ana', { _id: 'ana', status: 'active', tenantId: TENANT })
    const read = await service.readFile(ana, { driveId: DRIVE, itemId: '01VISIO' })
    assert.ok(read.bytes.equals(visio), 'the bytes from SharePoint')
    assert.ok(seen.graph.every((c) => c.authorization === 'Bearer ms_at'), 'Graph gets the token')
    assert.deepEqual(seen.sharepoint.map((c) => c.authorization), [null], 'the SharePoint host never sees it')
    redirectTo = 'https://169.254.169.254/latest/meta-data/'
    await assert.rejects(service.readFile(ana, { driveId: DRIVE, itemId: '01VISIO' }), { code: 'microsoft_unreachable' })
    assert.equal(seen.sharepoint.length, 1)
  } finally {
    graph.close()
    sharepoint.close()
  }
})

test('Recent falls back to the person\'s OneDrive where Microsoft no longer answers /me/drive/recent', async () => {
  const svc = createMicrosoftService({
    vault: { available: () => true, save: async () => {}, tokenFor: async () => 'ms_at' },
    accounts: { get: async () => ({ _id: 'ana', status: 'active' }), put: async () => {}, remove: async () => {}, all: async () => [] },
    signIn: {}, apps: async () => ({ microsoft: { clientId: 'cid', clientSecret: 's' } }),
    fetch: async (url) => (new URL(url).pathname === '/v1.0/me/drive/recent' ? json(410, {}) : new URL(url).pathname === '/v1.0/me/drive/root/children' ? json(200, { value: [meta(FILES['01VISIO'])] }) : json(404, {})),
  })
  const out = await svc.browse(ana, { where: 'recent' })
  assert.deepEqual(out.entries.map((e) => e.name), ['Architecture.vsdx'])
})

test('every Microsoft write says what the activity log keeps', () => {
  for (const id of ['microsoft.connect', 'microsoft.disconnect', 'microsoft.importFile']) assert.ok(ACTION_AUDIT[id], id)
  const ids = microsoftActions(() => null).map((a) => a.id)
  assert.deepEqual(ids, ['microsoft.status', 'microsoft.connect', 'microsoft.disconnect', 'microsoft.browse', 'microsoft.importFile'])
})

test('Disconnect forgets the tokens and says where the person removes Slatebox (Microsoft has no revocation endpoint)', async () => {
  const r = await connected(rig())
  const out = await r.service.disconnect(ana)
  assert.deepEqual(out, { disconnected: true, revoked: false, manageUrl: MY_APPS_URL })
  assert.equal(r.accounts.has('ana'), false)
})

test('an organization that needs an admin\'s approval: the callback\'s error becomes words naming who approves, and the admin\'s one-time link lands on a page that says what happened', async () => {
  assert.equal(microsoftCallbackRefusal({ code: 'c' }), null)
  assert.deepEqual(microsoftCallbackRefusal({ error: 'access_denied', error_description: 'AADSTS90094: Admin consent is required. <script>' }), { code: 'microsoft_admin_needed', message: MICROSOFT_ADMIN_NEEDED, microsoftError: 'AADSTS90094' })
  assert.equal(microsoftCallbackRefusal({ error: 'consent_required' }).code, 'microsoft_admin_needed')
  assert.equal(microsoftCallbackRefusal({ error: 'invalid_request', error_description: 'AADSTS50020: User account from identity provider live.com does not exist in tenant' }).message, MICROSOFT_WORK_ACCOUNT)
  assert.equal(microsoftCallbackRefusal({ error: 'access_denied', error_description: 'The user canceled' }), null, 'Cancel keeps the usual words')
  const url = new URL(adminConsentUrl({ clientId: 'cid', origin: 'https://app.example/' }))
  assert.equal(url.origin + url.pathname, 'https://login.microsoftonline.com/organizations/v2.0/adminconsent')
  assert.equal(url.searchParams.get('redirect_uri'), 'https://app.example' + ADMIN_CONSENT_PATH)
  assert.equal(url.searchParams.get('scope'), 'https://graph.microsoft.com/Files.Read.All https://graph.microsoft.com/User.Read')
  const r = await connected(rig())
  assert.equal((await r.service.status(ana)).adminConsentUrl, adminConsentUrl({ clientId: '11111111-2222-3333-4444-555555555555', origin: 'https://app.example' }))
  assert.equal(adminConsentAnswer({ admin_consent: 'True', tenant: TENANT }).ok, true)
  assert.equal(adminConsentAnswer({ error: 'access_denied' }).ok, false)
  assert.equal(adminConsentAnswer({}).status, 400)
  const page = adminConsentPage({ ok: false, title: '<b>', message: '"x"' })
  assert.ok(!page.includes('<b>') && !page.includes('<script'), 'escaped, no script')
  const [route] = microsoftRoutes()
  assert.equal(route.path, ADMIN_CONSENT_PATH)
  const headers = {}
  const res = { setHeader: (k, v) => { headers[k] = v }, end: (body) => { res.body = body } }
  route.handler({ query: { admin_consent: 'True', tenant: TENANT } }, res)
  assert.equal(res.statusCode, 200)
  assert.match(headers['Content-Security-Policy'], /default-src 'none'/)
  assert.match(res.body, /data-microsoft-admin-consent="done"/)
})

test('a Microsoft sign-in callback with an admin-approval error ends the flow with those words (signin.mjs refusals)', async () => {
  const { createSignIn } = await import('../enterprise/server/signin.mjs')
  const rows = new Map()
  const flows = {
    insert: async (doc) => { rows.set(doc._id, structuredClone(doc)) },
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    async claim(id, from, set) {
      const row = rows.get(id)
      if (!row || row.status !== from) return null
      Object.assign(row, set)
      return structuredClone(row)
    },
    async takeByState(stateHash) {
      const row = [...rows.values()].find((x) => x.stateHash === stateHash && x.status === 'opened')
      if (!row) return null
      Object.assign(row, { status: 'used', authorizeUrl: null })
      return structuredClone(row)
    },
    update: async (id, set) => { if (rows.has(id)) Object.assign(rows.get(id), set) },
  }
  const natives = {}
  const signIn = createSignIn({ flows, clients: { get: async () => null, put: async () => {} }, vault: { available: () => true }, master: (await import('../web/app/server/metering/vault.mjs')).loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: Buffer.alloc(32, 3).toString('base64') }), fetch: async () => { throw new Error('no fetch') }, origin: () => 'https://app.example', natives, refusals: { microsoft: microsoftCallbackRefusal }, now: () => Date.UTC(2026, 10, 30) })
  const real = createMicrosoftService({ vault: { available: () => true, save: async () => {} }, signIn, fetch: async () => { throw new Error('no fetch') }, apps: async () => ({ microsoft: { clientId: 'cid', clientSecret: 'secret' } }), accounts: { get: async () => null, put: async () => {}, remove: async () => {}, all: async () => [] } })
  natives.microsoft = (flow, code, extra) => real.finishInstall(flow, code, extra)
  const started = await real.connect(ana)
  const { authorizeUrl, binding } = await signIn.begin({ flowId: started.flowId, userId: 'ana' })
  const sent = new URL(authorizeUrl)
  assert.equal(sent.searchParams.get('code_challenge_method'), 'S256')
  assert.ok(sent.searchParams.get('code_challenge').length >= 43)
  const done = await signIn.finish({ query: { state: sent.searchParams.get('state'), error: 'access_denied', error_description: 'AADSTS65001: The user or administrator has not consented' }, bindingFor: () => binding })
  assert.equal(done.ok, false)
  assert.equal(done.code, 'microsoft_admin_needed')
  assert.equal(rows.get(started.flowId).message, MICROSOFT_ADMIN_NEEDED)
})

test('the per-person allowance: a list or import past it is refused with when to try again', async () => {
  const taken = []
  const quota = { take: async (key, windows) => { taken.push([key, windows]); return key.startsWith('microsoft.import') ? { allowed: false, limit: 30, seconds: 3600, retryAfter: 600 } : { allowed: true } } }
  const r = await connected(rig({ quota }))
  await r.service.browse(ana, { where: 'recent' })
  await assert.rejects(r.service.readFile(ana, { driveId: DRIVE, itemId: '01VISIO' }), { code: 'microsoft_limit', status: 429, message: /Try again in 10 minutes/ })
  assert.deepEqual(taken.map(([key]) => key), ['microsoft.list:ana', 'microsoft.import:ana'])
  assert.deepEqual(resolveMicrosoftLimits({ importsPerHour: 5, bogus: 9, listsPerDay: -1 }).importsPerHour, 5)
  assert.equal(resolveMicrosoftLimits({ listsPerDay: -1 }).listsPerDay, 1200)
})

test('entryOf keeps only ids Graph would take, and says whether Slatebox can draw a file', () => {
  assert.equal(entryOf({ id: '01A', name: 'a.vsdx', file: {}, parentReference: { driveId: DRIVE } }).importable, true)
  assert.equal(entryOf({ id: '01A', name: 'a.pdf', file: {}, parentReference: { driveId: DRIVE } }).importable, false)
  assert.equal(entryOf({ id: '01A', name: 'a.vsdx', parentReference: {} }), null)
  assert.equal(entryOf({ id: '<x>', name: 'a.vsdx', parentReference: { driveId: DRIVE } }), null)
  assert.equal(entryOf({ id: '01A', name: 'n', webUrl: 'javascript:alert(1)', file: {}, parentReference: { driveId: DRIVE } }).webUrl, null)
})

test('the server wires it like Import from Miro: its sign-in kept while its account row is, forgotten with the account, read by recipes', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(src, /createAccountRecords\(\{[^\n]*microsoft: microsoftAccountsStore/)
  assert.match(src, /natives\.microsoft = \(flow, code, extra\) => microsoftService\.finishInstall\(flow, code, extra\)/)
  assert.match(src, /refusals\.microsoft = \(query\) =>/)
  assert.match(src, /await microsoftService\.forgetPerson\(id\)/)
  assert.match(src, /microsoft: microsoftImportHere\(\) \? \{ fetch: microsoftFetch, accounts: microsoftAccountsStore \} : null/)
  assert.match(src, /maxRedirects: 1/)
  const client = readFileSync(new URL('../enterprise/client/index.jsx', import.meta.url), 'utf8')
  assert.match(client, /api\.fill\('diagramimport\.sources', ImportSources\)/)
  assert.match(client, /<MicrosoftImport \{\.\.\.props\} \/>/)
  const dialog = readFileSync(new URL('../enterprise/client/MicrosoftImport.jsx', import.meta.url), 'utf8')
  assert.match(dialog, /if \(!status\?\.enabled \|\| !status\?\.configured\) return null/, 'hidden until an admin adds the Microsoft app')
  assert.doesNotMatch(dialog, /\bAI\b/)
  assert.doesNotMatch(dialog, /reads only the file you choose/, 'the consent words do not overclaim')
  assert.match(dialog, /Anyone who can see the slate sees what is drawn/)
})

// Admin › AI control › Integration apps (enterprise/server/integration-apps.mjs): an administrator
// enters each vendor's OAuth client id and secret instead of only settings.connectors.oauthApps.
// The secret is sealed with the vault and never returned (a fingerprint only); what admin holds
// wins over the settings file, which stays the fallback; the same checks as settings; only an
// administrator reads, only a person writes, every change audited; and the connectors ask for the
// apps on every use, so a pasted secret works without a restart.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/integration-apps.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { APP_PROVIDERS, CACHE_MS, DORMANT_PROVIDERS, EDITABLE_PROVIDERS, createIntegrationApps, hiddenProviders, integrationAppActions } from '../enterprise/server/integration-apps.mjs'
import { connectorSettings } from '../enterprise/server/connector-settings.mjs'
import { chooseRegistration, KNOWN_PROVIDERS } from '../enterprise/server/oauth.mjs'
import { createVault } from '../enterprise/server/credentials.mjs'
import { createConnectorService } from '../enterprise/server/service.mjs'
import { COLLECTIONS, createControlStore } from '../web/app/server/ai-control/store.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { CLIENT_ID_SHAPES, SECRET_IN_ID, clientIdProblem, normalizeClientId, sameClientId } from '../web/app/imports/api/common/integration-client-ids.mjs'

const newMaster = () => loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
const ADMIN = { userId: 'root', principal: 'person', via: 'ddp' }
const SECRET = 'slack-secret-0123456789abcdef'

function rowMemory() {
  const docs = new Map()
  return {
    docs,
    get: async (provider) => (docs.has(provider) ? structuredClone(docs.get(provider)) : null),
    all: async () => [...docs.values()].map((doc) => structuredClone(doc)),
    put: async (provider, doc) => void docs.set(provider, structuredClone({ ...doc, _id: provider })),
    remove: async (provider) => void docs.delete(provider),
  }
}

function setup({ settings = {}, master = newMaster(), clock = { t: Date.parse('2026-11-26T10:00:00Z') }, clever = undefined } = {}) {
  const rows = rowMemory()
  const audited = []
  const oauthApps = connectorSettings({ connectors: { oauthApps: settings } }).oauthApps
  const store = createIntegrationApps({
    rows, master, settingsApps: () => oauthApps, origin: () => 'https://slate.example.com/', now: () => clock.t, ...(clever !== undefined && { clever }),
    audit: async (entry) => void audited.push(entry), log: { warn() {} },
  })
  return { rows, store, audited, master, clock }
}

test('a secret is sealed and never returned: list and set show a fingerprint, the document holds a cipher', async () => {
  const { rows, store, audited } = setup()
  const row = await store.set({ actor: ADMIN, provider: 'slack', clientId: ' 123.456 ', clientSecret: SECRET })
  assert.equal(row.clientId, '123.456', 'trimmed')
  assert.equal(row.source, 'admin')
  assert.equal(row.hasSecret, true)
  assert.match(row.secretFingerprint, /^sha256:[0-9a-f]{8}…cdef$/)
  const doc = rows.docs.get('slack')
  assert.equal(doc.secret.v, 1)
  assert.ok(!JSON.stringify(doc).includes(SECRET), 'the database never holds the secret in clear')
  const listed = await store.list()
  assert.ok(!JSON.stringify(listed).includes(SECRET), 'the list never carries the secret')
  assert.ok(!JSON.stringify(audited).includes(SECRET), 'nor does the audit trail')
  assert.equal(listed.redirectUrl, 'https://slate.example.com/connectors/oauth/callback')
  assert.equal(listed.secretsAvailable, true)
  assert.deepEqual(listed.apps.map((a) => a.provider), [...Object.keys(KNOWN_PROVIDERS), 'slack', 'linear', 'miro', 'vanta', 'canva', 'thoropass', 'classlink', 'azure'], 'one row per known provider, then the native apps (Slack, Linear, Miro, Vanta, Canva, Thoropass, ClassLink for Slatebox Classes, and since 2026-12-22 the app only for Azure); Clever is dormant')
  // ClassLink has a sign-in address of its own to register with the vendor
  assert.equal(listed.apps.find((a) => a.provider === 'classlink').redirectUrl, 'https://slate.example.com/oauth/classlink')
  assert.deepEqual(APP_PROVIDERS.filter((p) => p !== 'clever'), listed.apps.map((a) => a.provider))
  assert.equal(listed.apps.find((a) => a.provider === 'google').editable, false, 'Google is shown read-only')
  for (const app of listed.apps) assert.ok(app.console?.url?.startsWith('https://'), `${app.provider} links to its vendor console`)
  // the connectors get the opened secret
  assert.equal((await store.apps()).slack.clientSecret, SECRET)
  // audited, with who and what (fingerprint only)
  assert.equal(audited.length, 1)
  assert.equal(audited[0].action, 'connectors.apps.set')
  assert.deepEqual(audited[0].target, { kind: 'integration-app', id: 'slack' })
  assert.equal(audited[0].after.secretFingerprint, row.secretFingerprint)
  assert.equal(audited[0].before, null)
})

test('a secret sealed under another key-encryption key is not used and is flagged', async () => {
  const first = setup()
  await first.store.set({ actor: ADMIN, provider: 'asana', clientId: 'asana-app', clientSecret: 'asana-secret' })
  const moved = createIntegrationApps({ rows: first.rows, master: newMaster(), log: { warn() {} } })
  assert.equal((await moved.apps()).asana.clientSecret, undefined)
  const row = (await moved.list()).apps.find((a) => a.provider === 'asana')
  assert.equal(row.secretUnreadable, true)
  assert.equal(row.hasSecret, false)
})

test('what admin holds wins over the settings file; settings stay the fallback and keep scopes', async () => {
  const { store } = setup({ settings: { slack: { clientId: '3333.4444', clientSecret: 'settings-secret', scopes: ['chat:write'] }, github: { clientId: 'gh-id', clientSecret: 'gh-secret' } } })
  let listed = await store.list()
  assert.deepEqual(['source', 'clientId', 'secretSource'].map((k) => listed.apps.find((a) => a.provider === 'slack')[k]), ['settings', '3333.4444', 'settings'])
  assert.equal(listed.apps.find((a) => a.provider === 'hubspot').source, 'none')
  // the same client id with no secret entered: the settings secret still serves
  await store.set({ actor: ADMIN, provider: 'slack', clientId: '3333.4444' })
  assert.equal((await store.apps()).slack.clientSecret, 'settings-secret')
  // a new secret for the same app wins
  await store.set({ actor: ADMIN, provider: 'slack', clientSecret: SECRET })
  let apps = await store.apps()
  assert.deepEqual(apps.slack, { clientId: '3333.4444', clientSecret: SECRET, scopes: ['chat:write'] })
  // another client id: the saved secret belonged to the old one and is dropped; the settings secret is another app's
  await store.set({ actor: ADMIN, provider: 'slack', clientId: '5555.6666' })
  apps = await store.apps()
  assert.deepEqual(apps.slack, { clientId: '5555.6666', scopes: ['chat:write'] })
  listed = await store.list()
  const slack = listed.apps.find((a) => a.provider === 'slack')
  assert.deepEqual([slack.source, slack.clientId, slack.settingsClientId, slack.hasSecret], ['admin', '5555.6666', '3333.4444', false])
  assert.deepEqual(apps.github, { clientId: 'gh-id', clientSecret: 'gh-secret' }, 'other providers come from settings untouched')
  // clearing goes back to the settings file
  const cleared = await store.clear({ actor: ADMIN, provider: 'slack' })
  assert.equal(cleared.source, 'settings')
  assert.deepEqual((await store.apps()).slack, { clientId: '3333.4444', clientSecret: 'settings-secret', scopes: ['chat:write'] })
})

test('the same checks as settings: one line of visible characters, known providers, Google stays in settings', async () => {
  const { store, rows } = setup()
  const refused = (promise, pattern, status) => assert.rejects(promise, (error) => {
    assert.match(error.message, pattern)
    if (status) assert.equal(error.status, status)
    return true
  })
  await refused(store.set({ actor: ADMIN, provider: 'slack', clientId: 'has space' }), /one line, with no spaces/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'slack', clientId: '1.2', clientSecret: 'line\nbreak' }), /client secret on one line/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'slack', clientId: 'x'.repeat(501) }), /at most 500/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'slack', clientSecret: SECRET }), /client id too/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'slack' }), /Enter a client id/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'google', clientId: 'g' }), /settings file/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'acme', clientId: 'a' }), /no integration app acme/, 404)
  assert.equal(rows.docs.size, 0, 'nothing refused was saved')
  assert.ok(!EDITABLE_PROVIDERS.includes('google'))
  // no key-encryption key: a client id may be saved, a secret may not
  const bare = createIntegrationApps({ rows: rowMemory(), master: null, log: { warn() {} } })
  await refused(bare.set({ actor: ADMIN, provider: 'box', clientId: 'box-id', clientSecret: 'box-secret' }), /SLATEBOX_KEY_ENCRYPTION_KEY/, 503)
  assert.equal((await bare.set({ actor: ADMIN, provider: 'box', clientId: 'box-id' })).clientId, 'box-id')
  // a document that fails the checks (written by hand) is never used
  rows.docs.set('zoom', { _id: 'zoom', clientId: 'bad id' })
  rows.docs.set('google', { _id: 'google', clientId: 'sneaky' })
  const apps = await store.apps()
  assert.equal(apps.zoom, undefined)
  assert.equal(apps.google, undefined)
})

test('the actions: administrators only read; only a person writes; refusals are audited', async () => {
  const { store } = setup()
  const actions = Object.fromEntries(integrationAppActions(() => store).map((a) => [a.id, a]))
  assert.deepEqual(Object.keys(actions).sort(), ['connectors.apps.clear', 'connectors.apps.list', 'connectors.apps.set', 'connectors.apps.slackManifest'])
  // the Slack manifest is read like the list: administrators only, nothing secret in it
  assert.equal(actions['connectors.apps.slackManifest'].kind, 'read')
  assert.equal(actions['connectors.apps.slackManifest'].toolset, 'admin')
  for (const id of ['connectors.apps.set', 'connectors.apps.clear']) {
    assert.deepEqual(actions[id].principals, ['person'], id)
    assert.ok(actions[id].mounts.ddp && !actions[id].mounts.http, `${id}: the app's page only`)
    assert.equal(actions[id].toolset, 'admin')
    assert.equal(actions[id].confirm, true)
  }
  assert.equal(actions['connectors.apps.list'].toolset, 'admin')
  const collections = Object.fromEntries(Object.keys(COLLECTIONS).map((key) => [key, memoryCollection()]))
  const controlStore = createControlStore({ collections, newId: (() => { let n = 0; return () => `a${++n}` })(), now: () => new Date('2026-11-26T10:00:00Z') })
  const deps = { aiControlAdmin: async (userId) => userId === 'root', aiControlStore: controlStore }
  await assert.rejects(actions['connectors.apps.list'].handler({ kind: 'person', userId: 'ana' }, {}, { deps }), /Only an administrator of this server can read integration apps/)
  await assert.rejects(actions['connectors.apps.slackManifest'].handler({ kind: 'person', userId: 'ana' }, {}, { deps }), /Only an administrator of this server can read the Slack app manifest/)
  assert.equal((await actions['connectors.apps.slackManifest'].handler({ kind: 'person', userId: 'root' }, {}, { deps })).body.manifest.display_information.name, 'Slatebox')
  await assert.rejects(actions['connectors.apps.set'].handler({ kind: 'person', userId: 'ana' }, { provider: 'slack', clientId: '1.2' }, { deps }), /Only an administrator/)
  await assert.rejects(actions['connectors.apps.set'].handler({ kind: 'agent', userId: 'root', tokenId: 't' }, { provider: 'slack', clientId: '1.2' }, { deps }), /Only a person enters or clears an integration app/)
  await assert.rejects(actions['connectors.apps.clear'].handler({ kind: 'agent', userId: 'root', tokenId: 't' }, { provider: 'slack' }, { deps }), /Only a person/)
  const refusals = [...collections.audit.docs.values()].filter((r) => r.outcome === 'refused').map((r) => r.action)
  assert.ok(refusals.includes('connectors.apps.set') && refusals.includes('connectors.apps.clear'), 'refused writes are in the audit trail')
  const saved = await actions['connectors.apps.set'].handler({ kind: 'person', userId: 'root' }, { provider: 'slack', clientId: '1111.2222', clientSecret: SECRET }, { deps })
  assert.equal(saved.body.hasSecret, true)
  assert.ok(!JSON.stringify(saved).includes(SECRET))
  const listed = await actions['connectors.apps.list'].handler({ kind: 'agent', userId: 'root', tokenId: 't' }, {}, { deps })
  assert.equal(listed.body.apps.find((a) => a.provider === 'slack').clientId, '1111.2222', 'an administrator\'s token may read (fingerprints only)')
  const cleared = await actions['connectors.apps.clear'].handler({ kind: 'person', userId: 'root' }, { provider: 'slack' }, { deps })
  assert.equal(cleared.body.source, 'none')
})

test('the AI control audit trail takes these rows as they are, without the secret', async () => {
  const collections = Object.fromEntries(Object.keys(COLLECTIONS).map((key) => [key, memoryCollection()]))
  const controlStore = createControlStore({ collections, newId: (() => { let n = 0; return () => `r${++n}` })(), now: () => new Date('2026-11-26T10:00:00Z') })
  const store = createIntegrationApps({ rows: rowMemory(), master: newMaster(), audit: (entry) => controlStore.record(entry), log: { warn() {} } })
  await store.set({ actor: ADMIN, provider: 'zoom', clientId: 'zoom-id', clientSecret: 'zoom-secret' })
  await store.clear({ actor: ADMIN, provider: 'zoom' })
  const rows = [...collections.audit.docs.values()]
  assert.deepEqual(rows.map((r) => r.action), ['connectors.apps.set', 'connectors.apps.clear'])
  assert.ok(!JSON.stringify(rows).includes('zoom-secret'))
})

test('dynamic: the connectors ask for the apps on each use, so a pasted secret works without a restart', async () => {
  const { store } = setup()
  // the sign-in's registration (signin.mjs passes `await apps()` to chooseRegistration)
  const asanaServer = { issuer: KNOWN_PROVIDERS.asana.issuer }
  const resource = 'https://mcp.asana.com/v2/mcp'
  assert.equal(chooseRegistration({ server: asanaServer, apps: await store.apps(), origin: 'https://slate.example.com', resource }).kind, 'needs_client_id')
  await store.set({ actor: ADMIN, provider: 'asana', clientId: 'asana-id', clientSecret: SECRET })
  const registration = chooseRegistration({ server: asanaServer, apps: await store.apps(), origin: 'https://slate.example.com', resource })
  assert.deepEqual([registration.kind, registration.clientId, registration.clientSecret], ['preregistered', 'asana-id', SECRET], 'this process sees its own write at once')
  await store.set({ actor: ADMIN, provider: 'slack', clientId: '1111.2222', clientSecret: SECRET })

  // the gallery (service.mjs takes a getter): Slack shows once its app is set up, no new service
  const service = createConnectorService({ oauthApps: () => store.apps() })
  const person = { kind: 'person', userId: 'ada', scopes: [] }
  assert.ok((await service.gallery(person)).cards.some((c) => c.id === 'slack'))
  assert.ok((await service.gallery(person)).notSetUp.some((c) => c.id === 'hubspot'))

  // the vault's refresh and revocation (secretFor is asked each time): the secret goes with the
  // revocation. Asana's is RFC 7009 (the client and its secret in the form); Slack's auth.revoke
  // takes the token alone (oauth.mjs revocationOf, style slack), so it cannot show the secret.
  const asana = { issuer: KNOWN_PROVIDERS.asana.issuer, address: 'https://mcp.asana.com/sse' }
  const sent = []
  const fetch = async (url, init) => {
    sent.push({ url, body: init.body })
    return { ok: true, body: null }
  }
  const credentials = new Map()
  const vault = createVault({
    store: { get: async (id) => credentials.get(id) || null, put: async (doc) => void credentials.set(doc._id, doc), update: async () => {}, claim: async () => true, release: async () => {}, remove: async (id) => void credentials.delete(id) },
    master: newMaster(), fetch, secretFor: async (reg) => (await store.apps())[reg.provider]?.clientSecret || null,
  })
  await vault.save({
    userId: 'ada', address: asana.address, resource: 'https://mcp.asana.com', issuer: asana.issuer, kind: 'oauth', registration: { kind: 'preregistered', clientId: 'asana-id', provider: 'asana' },
    server: { issuer: asana.issuer, tokenEndpoint: 'https://app.asana.com/-/oauth_token', revocationEndpoint: 'https://app.asana.com/-/oauth_revoke' }, tokens: { accessToken: 'access-1', refreshToken: 'refresh-1' },
  })
  // the administrator replaces the secret after the sign-in: the next revocation sends the new one
  await store.set({ actor: ADMIN, provider: 'asana', clientSecret: 'rotated-secret' })
  await vault.remove('ada', asana.address)
  assert.ok(sent.length >= 1)
  assert.ok(sent.every((s) => s.url === 'https://app.asana.com/-/oauth_revoke'))
  assert.ok(sent.every((s) => new URLSearchParams(s.body).get('client_secret') === 'rotated-secret'), 'the revocation used the secret in effect now')
})

test('another process sees a change once its short cache is out of date', async () => {
  const master = newMaster()
  const rows = rowMemory()
  const clock = { t: 0 }
  const podA = createIntegrationApps({ rows, master, now: () => clock.t, log: { warn() {} } })
  const podB = createIntegrationApps({ rows, master, now: () => clock.t, log: { warn() {} } })
  assert.equal((await podB.apps()).hubspot, undefined)
  await podA.set({ actor: ADMIN, provider: 'hubspot', clientId: 'hub-id', clientSecret: 'hub-secret' })
  assert.equal((await podB.apps()).hubspot, undefined, 'within the cache window')
  clock.t += CACHE_MS
  assert.deepEqual((await podB.apps()).hubspot, { clientId: 'hub-id', clientSecret: 'hub-secret' })
  // the database is down: the last apps read keep answering
  rows.all = async () => { throw new Error('down') }
  clock.t += CACHE_MS
  assert.deepEqual((await podB.apps()).hubspot, { clientId: 'hub-id', clientSecret: 'hub-secret' })
})

function memoryCollection() {
  const docs = new Map()
  return {
    docs,
    async findOne(query) { const doc = docs.get(query._id); return doc ? structuredClone(doc) : null },
    async replaceOne(query, doc, options = {}) { if (!docs.has(query._id) && !options.upsert) return { matchedCount: 0 }; docs.set(query._id, structuredClone(doc)); return { matchedCount: 1 } },
    async deleteOne(query) { return { deletedCount: docs.delete(query._id) ? 1 : 0 } },
    async insertOne(doc) { docs.set(doc._id, structuredClone(doc)); return { insertedId: doc._id } },
    async findOneAndUpdate(query, update, options = {}) {
      let doc = docs.get(query._id)
      if (!doc) { if (!options.upsert) return null; doc = { _id: query._id, ...(update.$setOnInsert || {}) } }
      for (const [key, by] of Object.entries(update.$inc || {})) doc[key] = (doc[key] || 0) + by
      Object.assign(doc, update.$set || {})
      docs.set(query._id, doc)
      return structuredClone(doc)
    },
    async createIndex() {},
  }
}

test('Slack\'s signing secret: sealed under its own field, shown only as a fingerprint, given to the Slack routes; dropped with its client id', async () => {
  const SIGNING = 'signing-secret-0123456789abcdef'
  const { rows, store, audited } = setup({ settings: { slack: { clientId: '3333.4444', clientSecret: 'settings-secret', signingSecret: 'settings-signing-9999' } } })
  // from the settings file first (a fingerprint only)
  let slack = (await store.list()).apps.find((a) => a.provider === 'slack')
  assert.deepEqual([slack.editable, slack.signing.hasSecret, slack.signing.secretSource], [true, true, 'settings'])
  assert.equal((await store.apps()).slack.signingSecret, 'settings-signing-9999')
  const row = await store.set({ actor: ADMIN, provider: 'slack', clientId: '1111.2222', clientSecret: SECRET, signingSecret: SIGNING })
  assert.deepEqual([row.signing.hasSecret, row.signing.secretSource], [true, 'admin'])
  assert.match(row.signing.secretFingerprint, /^sha256:[0-9a-f]{8}…cdef$/)
  const doc = rows.docs.get('slack')
  assert.equal(doc.signingSecret.v, 1)
  assert.ok(!JSON.stringify(doc).includes(SIGNING), 'the database never holds it in clear')
  assert.ok(!JSON.stringify(await store.list()).includes(SIGNING), 'the list never carries it')
  assert.ok(!JSON.stringify(audited).includes(SIGNING), 'nor does the audit trail')
  assert.equal(audited.at(-1).after.hasSigningSecret, true)
  assert.equal((await store.apps()).slack.signingSecret, SIGNING)
  // a new client id without new secrets drops both (they belonged to the old app)
  await store.set({ actor: ADMIN, provider: 'slack', clientId: '7777.8888' })
  slack = (await store.list()).apps.find((a) => a.provider === 'slack')
  assert.equal(slack.signing.hasSecret, false)
  assert.equal((await store.apps()).slack.signingSecret, undefined)
  // only Slack has one
  await assert.rejects(store.set({ actor: ADMIN, provider: 'asana', clientId: 'a', signingSecret: SIGNING }), /has no signing secret/)
  assert.ok(EDITABLE_PROVIDERS.includes('slack'))
})

test('the Slack manifest: this server\'s address in every URL and domain, the least scopes, no MCP, no token rotation', () => {
  const { store } = setup()
  const { manifest, redirectUrl } = store.manifest()
  assert.equal(redirectUrl, 'https://slate.example.com/connectors/oauth/callback')
  assert.deepEqual(manifest.oauth_config.redirect_urls, [redirectUrl])
  assert.deepEqual(manifest.features.unfurl_domains, ['slate.example.com'])
  assert.equal(manifest.settings.event_subscriptions.request_url, 'https://slate.example.com/integrations/slack/events')
  assert.equal(manifest.settings.interactivity.request_url, 'https://slate.example.com/integrations/slack/interactive')
  assert.equal(manifest.features.slash_commands[0].url, 'https://slate.example.com/integrations/slack/commands')
  assert.deepEqual(manifest.settings.event_subscriptions.bot_events, ['link_shared', 'app_uninstalled', 'tokens_revoked'])
  assert.deepEqual(manifest.oauth_config.scopes.bot, ['links:read', 'links:write', 'commands'])
  assert.equal(manifest.oauth_config.scopes.user.length, 10)
  assert.ok(!manifest.oauth_config.scopes.user.some((s) => /^search:read\.|canvases/.test(s)), 'no MCP search scopes, no canvases')
  assert.deepEqual([manifest.settings.token_rotation_enabled, manifest.settings.is_mcp_enabled, manifest.oauth_config.pkce_enabled, manifest.settings.socket_mode_enabled], [false, false, false, false])
  assert.doesNotMatch(JSON.stringify(manifest), /\bAI\b|colour|organis/)
})

test('the admin card says at a glance which secrets are saved and which are missing, never their values', async () => {
  const { readFileSync } = await import('node:fs')
  const card = readFileSync(new URL('../web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', import.meta.url), 'utf8')
  // one status chip per secret: green saved, amber missing or unreadable
  assert.match(card, /<SecretStatus kind="client" name="Client secret" saved=\{app\.hasSecret\} unreadable=\{app\.secretUnreadable\} \/>/)
  assert.match(card, /app\.signing && <SecretStatus kind="signing" name=\{signingName\(app\.provider\)\} saved=\{app\.signing\.hasSecret\} unreadable=\{app\.signing\.secretUnreadable\} \/>/)
  // Zoom calls its signing secret the webhook secret token
  assert.match(card, /const signingName = \(provider\) => \(provider === 'zoom' \? 'Webhook secret token' : 'Signing secret'\)/)
  assert.match(card, /color=\{ok \? 'success' : 'warning'\}/)
  assert.match(card, /`\$\{name\} saved` : unreadable \? `\$\{name\} unreadable` : `\$\{name\} missing`/)
  // a saved secret's field says so; the field itself is always empty (the value is never sent back)
  assert.match(card, /const SAVED_PLACEHOLDER = 'Saved\. Paste a new one to replace it'/)
  assert.equal((card.match(/placeholder=\{app\.(signing\.)?hasSecret && !app\.(signing\.)?secretUnreadable \? SAVED_PLACEHOLDER : ''\}/g) || []).length, 2)
  assert.doesNotMatch(card, /'New (client|signing) secret'/)
  // the signing helper names what stays off for each provider, not Slack's features on Linear's card
  assert.match(card, /linear: 'No signing secret set: Linear\\'s webhooks are refused until it is/)
  assert.match(card, /signingTextOf\(app\.signing, app\.provider\)/)
})

// 2026-11-29: an owner pasted a Microsoft client secret into Client id, then the id with a trailing
// period copied from a sentence, and fixing the period silently dropped the saved secret.
const MS_ID = 'e56e3b6f-5f1d-446e-bb5d-a4536328fce2'
const MS_SECRET = 'abc8Q~notARealSecret.0123456789abcdefghij'
const refused = (promise, pattern, status) => assert.rejects(promise, (error) => {
  assert.match(error.message, pattern)
  assert.equal(error.status, status)
  return true
})

test('a client id is tidied and must have its vendor\'s shape; a secret pasted as the client id is refused', async () => {
  assert.equal(normalizeClientId(`  ${MS_ID}. `), MS_ID)
  assert.equal(normalizeClientId(`${MS_ID},`), MS_ID)
  assert.equal(clientIdProblem('microsoft', MS_ID), null)
  assert.equal(clientIdProblem('linear', '0123456789abcdef'.repeat(2)), null)
  assert.equal(clientIdProblem('slack', '103950527220.12762054792000'), null)
  assert.equal(clientIdProblem('asana', 'any-shape-1'), null, 'a vendor with no known shape keeps the generic check only')
  assert.equal(clientIdProblem('microsoft', MS_SECRET), SECRET_IN_ID)
  assert.match(clientIdProblem('microsoft', 'not-a-guid'), /looks like 00000000-0000-0000-0000-000000000000/)
  assert.match(clientIdProblem('linear', 'abc'), /32 letters and digits/)
  assert.match(clientIdProblem('slack', 'slack-app'), /two numbers joined by a dot/)
  assert.equal(clientIdProblem('vanta', 'vci_0123abcd'), null)
  assert.match(clientIdProblem('vanta', 'vanta-app'), /starts with vci_/)
  assert.equal(clientIdProblem('vanta', 'vcs_0123abcd'), SECRET_IN_ID)
  assert.equal(clientIdProblem('canva', 'OC-AaI8JyeJc_eN'), null)
  assert.match(clientIdProblem('canva', 'canva-app'), /starts with OC-/)
  assert.equal(clientIdProblem('canva', 'cnvca0123abcd'), SECRET_IN_ID)
  assert.deepEqual(Object.keys(CLIENT_ID_SHAPES).sort(), ['azure', 'canva', 'linear', 'microsoft', 'miro', 'slack', 'vanta'])
  assert.match(clientIdProblem('azure', 'not-a-guid'), /looks like 00000000-0000-0000-0000-000000000000/)
  assert.equal(clientIdProblem('azure', MS_SECRET), SECRET_IN_ID)

  const { rows, store } = setup()
  await refused(store.set({ actor: ADMIN, provider: 'microsoft', clientId: MS_SECRET }), /looks like a client secret\. Paste it in Client secret instead/, 400)
  assert.equal(rows.docs.has('microsoft'), false, 'nothing stored: a secret never lands in the public client id field')
  await refused(store.set({ actor: ADMIN, provider: 'microsoft', clientId: 'e56e3b6f' }), /looks like 00000000/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'linear', clientId: 'linear-app' }), /32 letters and digits/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'slack', clientId: 'slack-app' }), /two numbers joined by a dot/, 400)
  // the trailing period is dropped, so the id saved is the real one
  const row = await store.set({ actor: ADMIN, provider: 'microsoft', clientId: `${MS_ID}.`, clientSecret: 'ms-secret-0123456789' })
  assert.equal(row.clientId, MS_ID)
  assert.equal(rows.docs.get('microsoft').clientId, MS_ID)
  // the same value in both fields, or the saved secret pasted back as the client id, is refused
  await refused(store.set({ actor: ADMIN, provider: 'asana', clientId: 'same-value-1', clientSecret: 'same-value-1' }), /looks like a client secret/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'microsoft', clientId: 'ms-secret-0123456789' }), /looks like a client secret|looks like 00000000/, 400)
  await refused(store.set({ actor: ADMIN, provider: 'asana', clientId: 'asana-id', clientSecret: 'asana-secret-1' }).then(() => store.set({ actor: ADMIN, provider: 'asana', clientId: 'asana-secret-1' })), /looks like a client secret/, 400)
  assert.equal(rows.docs.get('asana').clientId, 'asana-id', 'the refused save changed nothing')
})

test('fixing a typo in the client id keeps the saved secrets; a truly new app drops them', async () => {
  assert.equal(sameClientId(`${MS_ID}.`, MS_ID), true)
  assert.equal(sameClientId(` ${MS_ID}`, MS_ID), true)
  assert.equal(sameClientId('1111.2222', '1111.2223'), false)
  const SIGNING = 'slack-signing-0123456789abcdef'
  const { rows, store } = setup()
  // an id saved before this check, with the stray period (what prod held), then fixed
  rows.docs.set('microsoft', { _id: 'microsoft', clientId: `${MS_ID}.` })
  await store.set({ actor: ADMIN, provider: 'microsoft', clientSecret: 'ms-secret-0123456789' })
  const fixed = await store.set({ actor: ADMIN, provider: 'microsoft', clientId: MS_ID })
  assert.equal(fixed.clientId, MS_ID)
  assert.equal(fixed.hasSecret, true, 'the secret stays: same app, typo fixed')
  assert.equal((await store.apps()).microsoft.clientSecret, 'ms-secret-0123456789')
  // Slack: both secrets stay through a tidy-only change, and both go with a new app
  await store.set({ actor: ADMIN, provider: 'slack', clientId: '1111.2222', clientSecret: SECRET, signingSecret: SIGNING })
  const tidied = await store.set({ actor: ADMIN, provider: 'slack', clientId: ' 1111.2222. ' })
  assert.equal(tidied.hasSecret, true)
  assert.equal(tidied.signing.hasSecret, true)
  const moved = await store.set({ actor: ADMIN, provider: 'slack', clientId: '9999.8888' })
  assert.equal(moved.hasSecret, false, 'a new app\'s client id drops the old secret')
  assert.equal(moved.signing.hasSecret, false)
  // a new app with its new secret in the same save keeps that one
  const swapped = await store.set({ actor: ADMIN, provider: 'microsoft', clientId: '00000000-1111-2222-3333-444444444444', clientSecret: 'new-ms-secret-0123' })
  assert.equal(swapped.hasSecret, true)
  assert.equal((await store.apps()).microsoft.clientSecret, 'new-ms-secret-0123')
})

test('the admin card checks the client id before sending it and warns before a new app drops the saved secret', async () => {
  const { readFileSync } = await import('node:fs')
  const card = readFileSync(new URL('../web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', import.meta.url), 'utf8')
  assert.match(card, /from '\/imports\/api\/common\/integration-client-ids\.mjs'/)
  assert.match(card, /const id = normalizeClientId\(clientId\)/)
  assert.match(card, /const idProblem = input\.clientId \? clientIdProblem\(app\.provider, input\.clientId\) : null/)
  assert.match(card, /export const NEW_APP_CLEARS = 'A new client id clears the saved client secret: paste the new app\\'s secret too\.'/)
  // the warning shows only for a truly new id with saved secrets and no new secret in the same save
  assert.match(card, /if \(input\.clientId && savedSecrets && !sameClientId\(app\.clientId \|\| '', input\.clientId\) && !input\.clientSecret\) return setReplacing\(true\)/)
  assert.match(card, /data-integration-app-new-id=\{app\.provider\}/)
  assert.match(card, />Save without a secret</)
  assert.match(card, /setSecret\(e\.target\.value\); setReplacing\(false\)/, 'pasting a new secret dismisses the warning')
})

test('the new-client-id warning renders inside the card that owns its state, not the Slack manifest', async () => {
  const { readFileSync } = await import('node:fs')
  const card = readFileSync(new URL('../web/app/imports/ui/pages/admin/ai/IntegrationApps.jsx', import.meta.url), 'utf8')
  const manifest = card.slice(card.indexOf('function SlackManifest('), card.indexOf('function SecretStatus('))
  const row = card.slice(card.indexOf('function AppRow('))
  for (const name of ['replacing', 'setReplacing', 'inputOf', 'busy']) {
    assert.ok(!new RegExp(`\\b${name}\\b`).test(manifest), `SlackManifest must not use AppRow's ${name}`)
  }
  assert.match(row, /\{replacing && \(/)
  assert.ok(row.indexOf('{replacing && (') < row.indexOf('<ReasonDialog'), 'the warning sits in the AppRow render')
})

test('Clever is dormant by default: no row, no app even with credentials, set and clear refuse it; its switch brings it back', async () => {
  assert.deepEqual([...DORMANT_PROVIDERS], ['clever'])
  assert.deepEqual(hiddenProviders(), ['clever'])
  assert.deepEqual(hiddenProviders({ clever: true }), [])
  const off = setup({ settings: { clever: { clientId: 'clever-settings-id', clientSecret: 'clever-settings-secret' } } })
  off.rows.docs.set('clever', { _id: 'clever', clientId: 'clever-admin-id', secret: null })
  const listed = await off.store.list()
  assert.ok(!listed.apps.some((a) => a.provider === 'clever'), 'no Clever row in Admin › Integration apps')
  assert.equal((await off.store.apps()).clever, undefined, 'no Clever app reaches the routes, even with credentials in settings and admin')
  await assert.rejects(off.store.set({ actor: ADMIN, provider: 'clever', clientId: 'cid', clientSecret: 'sec' }), (e) => e.status === 404)
  await assert.rejects(off.store.clear({ actor: ADMIN, provider: 'clever' }), (e) => e.status === 404)
  // the switch on (settings.roster.clever.enabled): the row, its sign-in address and the app come back
  const on = setup({ clever: true, settings: { clever: { clientId: 'clever-settings-id', clientSecret: 'clever-settings-secret' } } })
  const row = (await on.store.list()).apps.find((a) => a.provider === 'clever')
  assert.equal(row.redirectUrl, 'https://slate.example.com/oauth/clever')
  assert.equal(row.source, 'settings')
  assert.equal((await on.store.apps()).clever.clientSecret, 'clever-settings-secret')
  assert.deepEqual(APP_PROVIDERS, (await on.store.list()).apps.map((a) => a.provider))
})

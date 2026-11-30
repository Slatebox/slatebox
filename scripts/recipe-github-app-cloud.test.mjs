// The Slatebox GitHub App on Slatebox Cloud and on a self-hosted install: Cloud's manifest flow
// makes ONE public App ("Slatebox", "Slatebox (test)" on the test server) in the Slatebox
// organization, homepage slatebox.com; a self-hosted install makes its own private App. Both ask
// for the same least permissions. The admin card's words (github-app-model.mjs), GitHub's return
// to Admin › AI control › Integration apps, and the recipe catalog's one-click Connect (the install screen).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-app-cloud.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import { APP_DESCRIPTION, CLOUD_ORG, appIdentity, appManifest } from '../enterprise/server/recipes/vendors/github/app-settings.mjs'
import { ADMIN_BACK, createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createRecipeService } from '../enterprise/server/recipes/service.mjs'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { defaultOrgOf, githubAppStatus, manifestFormFields, orgProblem, returnedNote } from '../web/app/imports/ui/pages/admin/ai/github-app-model.mjs'

const NOW = Date.parse('2026-11-27T12:00:00Z')
const LEAST = { metadata: 'read', contents: 'write', pull_requests: 'write', checks: 'write' }

function world({ edition = () => ({}), settings = {}, fetch = globalThis.fetch, master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), collections = null } = {}) {
  const rows = collections || { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  return Object.assign(createVendor({ collections: rows, master, settings: () => settings, now: () => NOW, origin: () => 'https://test.slatebox.com', edition, fetch }), { collections: rows })
}

test('Cloud makes one public App named Slatebox, homepage slatebox.com, with this server\'s addresses and the least permissions', () => {
  const m = appManifest('https://app.slatebox.com', { cloud: true })
  assert.equal(m.public, true)
  assert.equal(m.name, 'Slatebox')
  assert.equal(m.url, 'https://slatebox.com')
  assert.equal(m.description, APP_DESCRIPTION)
  assert.equal(m.hook_attributes.url, 'https://app.slatebox.com/integrations/github/events')
  assert.equal(m.redirect_url, 'https://app.slatebox.com/integrations/github/manifest/callback')
  assert.deepEqual(m.callback_urls, ['https://app.slatebox.com/integrations/github/installed'])
  assert.equal(m.setup_url, 'https://app.slatebox.com/integrations/github/installed')
  assert.deepEqual(m.default_permissions, LEAST)
  assert.deepEqual(m.default_events, ['push', 'pull_request', 'release'])
  const t = appManifest('https://test.slatebox.com', { cloud: true, test: true })
  assert.equal(t.name, 'Slatebox (test)')
  assert.equal(t.public, true)
  assert.equal(t.hook_attributes.url, 'https://test.slatebox.com/integrations/github/events')
  assert.deepEqual(appIdentity({ cloud: true }), { public: true, name: 'Slatebox', defaultOrg: CLOUD_ORG, homepage: 'https://slatebox.com' })
})

test('a self-hosted install still makes its own private App, homepage this server, same permissions', () => {
  for (const m of [appManifest('https://slate.acme.dev'), appManifest('https://slate.acme.dev', { cloud: false, test: true })]) {
    assert.equal(m.public, false)
    assert.equal(m.name, 'Slatebox')
    assert.equal(m.url, 'https://slate.acme.dev')
    assert.deepEqual(m.default_permissions, LEAST)
  }
  assert.equal(appIdentity({}).defaultOrg, null)
})

test('the App\'s description says only what Slatebox does on GitHub', () => {
  assert.match(APP_DESCRIPTION, /only the repositories you pick/)
  assert.match(APP_DESCRIPTION, /slatebox\/ branch/)
  assert.match(APP_DESCRIPTION, /never merges/)
  assert.doesNotMatch(APP_DESCRIPTION, /\bAI\b/, 'agent, not AI')
})

test('Cloud\'s manifest flow posts to the Slatebox organization by default; another org only when named', async () => {
  const v = world({ edition: () => ({ cloud: true, test: true }) })
  const form = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  assert.match(form.action, /^https:\/\/github\.com\/organizations\/Slatebox\/settings\/apps\/new\?state=[\w-]+$/)
  assert.equal(form.org, 'Slatebox')
  const manifest = JSON.parse(form.manifest)
  assert.equal(manifest.public, true)
  assert.equal(manifest.name, 'Slatebox (test)')
  assert.equal(manifest.setup_url, 'https://test.slatebox.com/integrations/github/installed')
  const other = await v.appSettings.manifestFor({ actor: { userId: 'admin' }, org: 'acme' })
  assert.match(other.action, /\/organizations\/acme\/settings\/apps\/new\?/)
  const view = await v.appSettings.view()
  assert.deepEqual(view.makes, { name: 'Slatebox (test)', public: true, defaultOrg: 'Slatebox' })
  assert.equal(view.ready, false)
  assert.equal(view.installUrl, null)
})

test('a self-hosted install\'s flow goes to the admin\'s own account unless an org is named, and makes a private App', async () => {
  const v = world()
  const form = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  assert.match(form.action, /^https:\/\/github\.com\/settings\/apps\/new\?state=/)
  assert.equal(form.org, null)
  assert.equal(JSON.parse(form.manifest).public, false)
  assert.deepEqual((await v.appSettings.view()).makes, { name: 'Slatebox', public: false, defaultOrg: null })
})

test('once made, the view gives the App\'s page and its plain install link', async () => {
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' })
  const v = world({ edition: () => ({ cloud: true }), settings: { appId: '9', slug: 'slatebox', clientId: 'Iv1.x', clientSecret: 'cs_x', privateKey: pem, webhookSecret: 'whsec_x' } })
  const view = await v.appSettings.view()
  assert.equal(view.ready, true)
  assert.equal(view.appUrl, 'https://github.com/apps/slatebox')
  assert.equal(view.installUrl, 'https://github.com/apps/slatebox/installations/new')
  assert.match(await v.installUrl('ana', 'p1'), /^https:\/\/github\.com\/apps\/slatebox\/installations\/new\?state=/, 'a person\'s Connect carries Slatebox\'s signed state')
})

test('GitHub sends the admin back to a page that exists: AI control, Integration apps tab', () => {
  assert.equal(ADMIN_BACK('ready'), '/admin/ai?tab=integration-apps&github=ready')
  assert.equal(returnedNote('?tab=integration-apps&github=ready').severity, 'success')
  assert.equal(returnedNote('?github=failed').severity, 'warning')
  assert.equal(returnedNote('?tab=integration-apps'), null)
})

test('the admin card: Create the GitHub App while not set up, status and install link once ready', () => {
  assert.equal(githubAppStatus(null).state, 'loading')
  const none = githubAppStatus({ ready: false, makes: { name: 'Slatebox', public: true, defaultOrg: 'Slatebox' } })
  assert.equal(none.state, 'none')
  assert.match(none.lines[0], /"Slatebox", a public GitHub App any GitHub account can install/)
  assert.match(none.lines[1], /metadata \(read\), contents \(write, used only for the diagram pull requests/)
  const ready = githubAppStatus({ ready: true, slug: 'slatebox', appId: '9', source: 'admin', appUrl: 'https://github.com/apps/slatebox', installUrl: 'https://github.com/apps/slatebox/installations/new', makes: {} })
  assert.equal(ready.state, 'ready')
  assert.equal(ready.title, 'GitHub App ready: slatebox')
  assert.equal(ready.installUrl, 'https://github.com/apps/slatebox/installations/new')
  assert.equal(githubAppStatus({ ready: false, appId: '9', makes: {} }).state, 'partial')
  assert.equal(defaultOrgOf({ makes: { defaultOrg: 'Slatebox' } }), 'Slatebox')
  assert.equal(defaultOrgOf({ makes: { defaultOrg: null } }), '')
  assert.equal(orgProblem(''), '')
  assert.equal(orgProblem('Slatebox'), '')
  assert.match(orgProblem('not an org!'), /letters, numbers and dashes/)
  assert.deepEqual(manifestFormFields({ action: 'https://github.com/organizations/Slatebox/settings/apps/new?state=s', manifest: '{}' }), { action: 'https://github.com/organizations/Slatebox/settings/apps/new?state=s', fields: { manifest: '{}' } })
  assert.equal(manifestFormFields({ action: 'javascript:alert(1)', manifest: '{}' }), null)
})

test('the recipe catalog gives GitHub recipes a one-click Connect: the App\'s install screen, until connected', async () => {
  const manifests = [manifestFor('github-architecture'), manifestFor('project-index')]
  assert.equal(manifests[0].integration, 'github')
  const make = (isConnected) => createRecipeService({
    store: {}, queue: {}, runner: {}, catalog: () => manifests, projects: {}, permissions: {}, outbound: {}, sealer: {},
    switches: { serverOff: async () => false, installEnabled: async () => true },
    connected: async () => isConnected,
    connectUrl: async (userId, integration) => (integration === 'github' ? `https://github.com/apps/slatebox/installations/new?state=${userId}` : null),
  })
  const off = await make(false).catalog({ userId: 'ana' })
  const gh = off.recipes.find((r) => r.id === 'github-architecture')
  assert.equal(gh.connected, false)
  assert.equal(gh.connectUrl, 'https://github.com/apps/slatebox/installations/new?state=ana')
  assert.equal(off.recipes.find((r) => r.id === 'project-index').connectUrl, undefined)
  const on = await make(true).catalog({ userId: 'ana' })
  assert.equal(on.recipes.find((r) => r.id === 'github-architecture').connectUrl, undefined, 'connected: nothing to connect')
})

// Review 2026-11-28: GitHub's code is exchanged once, and the new App's keys exist nowhere else.
const madeApp = (id) => ({ id, slug: `slatebox-${id}`, client_id: `Iv1.${id}`, client_secret: `cs_made_${id}`, pem: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs1', format: 'pem' }), webhook_secret: `whsec_made_${id}` })

test('Cloud never replaces its one public App with a second: a second tab\'s flow, or a new one, is refused until it is cleared', async () => {
  let exchanged = 0
  let next = 100
  const fetch = async (url) => {
    if (!`${url}`.includes('/app-manifests/')) throw new Error(`unexpected ${url}`)
    exchanged += 1
    return new Response(JSON.stringify(madeApp(next++)), { status: 201 })
  }
  const v = world({ edition: () => ({ cloud: true }), fetch })
  // two tabs start the flow before either finishes
  const first = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const second = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const made = await v.appSettings.finishManifest({ code: 'code1', state: first.state })
  assert.equal(made.slug, 'slatebox-100')
  await assert.rejects(v.appSettings.finishManifest({ code: 'code2', state: second.state }), (e) => e.code === 'github_app_exists' && e.status === 409)
  assert.equal(exchanged, 1, 'the second code is never exchanged')
  assert.equal((await v.appSettings.view()).slug, 'slatebox-100', 'the App people installed stays')
  await assert.rejects(v.appSettings.manifestFor({ actor: { userId: 'admin' } }), (e) => e.code === 'github_app_exists')
  // cleared on purpose: a new one may be made
  await v.appSettings.clear({ actor: { userId: 'admin' } })
  const again = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  assert.equal((await v.appSettings.finishManifest({ code: 'code3', state: again.state })).slug, 'slatebox-101')
})

test('a self-hosted install may make its App again (its own, private), as before', async () => {
  let next = 200
  const fetch = async () => new Response(JSON.stringify(madeApp(next++)), { status: 201 })
  const v = world({ fetch })
  await v.appSettings.finishManifest({ code: 'c1', state: (await v.appSettings.manifestFor({ actor: { userId: 'admin' } })).state })
  const again = await v.appSettings.finishManifest({ code: 'c2', state: (await v.appSettings.manifestFor({ actor: { userId: 'admin' } })).state })
  assert.equal(again.slug, 'slatebox-201')
})

test('without the vault key no flow starts, and a code is never exchanged for keys that could not be stored', async () => {
  let exchanged = 0
  const fetch = async () => { exchanged += 1; return new Response(JSON.stringify(madeApp(1)), { status: 201 }) }
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const keyed = world({ edition: () => ({ cloud: true }), collections, fetch })
  const started = await keyed.appSettings.manifestFor({ actor: { userId: 'admin' } })
  // the same server restarted without SLATEBOX_KEY_ENCRYPTION_KEY
  const unkeyed = world({ edition: () => ({ cloud: true }), collections, fetch, master: null })
  await assert.rejects(unkeyed.appSettings.manifestFor({ actor: { userId: 'admin' } }), (e) => e.status === 503)
  await assert.rejects(unkeyed.appSettings.finishManifest({ code: 'c1', state: started.state }), (e) => e.status === 503)
  assert.equal(exchanged, 0)
})

test('GitHub\'s return says when the App was not stored because this server already has one', async () => {
  const v = world({ edition: () => ({ cloud: true }), fetch: async () => new Response(JSON.stringify(madeApp(300)), { status: 201 }) })
  const first = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const second = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const route = v.routes().find((r) => r.path === '/integrations/github/manifest/callback')
  const hit = async (query) => {
    const res = { headers: {}, setHeader(k, val) { this.headers[k] = val }, redirect(status, to) { this.to = to; return this } }
    await route.handler({ query }, res)
    return res
  }
  assert.equal((await hit({ code: 'c1', state: first.state })).to, ADMIN_BACK('ready'))
  const refused = await hit({ code: 'c2', state: second.state })
  assert.equal(refused.to, ADMIN_BACK('exists'))
  assert.equal(refused.headers['Cache-Control'], 'no-store')
  assert.equal(returnedNote('?tab=integration-apps&github=exists').severity, 'warning')
  assert.match(returnedNote('?github=exists').text, /already has its GitHub App/)
})

test('Cloud: two tabs finishing at the same moment store one App; the second is refused before its App is stored', async () => {
  let release
  const gate = new Promise((r) => { release = r })
  let next = 400
  let exchanged = 0
  const fetch = async () => { exchanged += 1; await gate; return new Response(JSON.stringify(madeApp(next++)), { status: 201 }) }
  const v = world({ edition: () => ({ cloud: true }), fetch })
  const a = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const b = await v.appSettings.manifestFor({ actor: { userId: 'admin' } })
  const one = v.appSettings.finishManifest({ code: 'ca', state: a.state })
  const two = v.appSettings.finishManifest({ code: 'cb', state: b.state })
  release()
  assert.equal((await one).slug, 'slatebox-400')
  await assert.rejects(two, (e) => e.code === 'github_app_exists')
  assert.equal(exchanged, 1, 'the second code is never exchanged')
  assert.equal((await v.appSettings.view()).slug, 'slatebox-400')
})

test('Cloud: a partly set up App (keys sealed under an older vault key) is still the one people installed: not replaced until cleared', async () => {
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  let next = 500
  const fetch = async () => new Response(JSON.stringify(madeApp(next++)), { status: 201 })
  const old = world({ edition: () => ({ cloud: true }), collections, fetch })
  await old.appSettings.finishManifest({ code: 'c1', state: (await old.appSettings.manifestFor({ actor: { userId: 'admin' } })).state })
  // the same server restarted with a different vault key: the secrets no longer open
  const rekeyed = world({ edition: () => ({ cloud: true }), collections, fetch })
  const view = await rekeyed.appSettings.view()
  assert.equal(view.ready, false)
  assert.equal(view.slug, 'slatebox-500')
  await assert.rejects(rekeyed.appSettings.manifestFor({ actor: { userId: 'admin' } }), (e) => e.code === 'github_app_exists' && /AI control › Integration apps/.test(e.message))
  const status = githubAppStatus(view)
  assert.equal(status.state, 'partial')
  assert.equal(status.canCreate, false, 'no Create button that can only be refused')
  assert.match(status.lines[0], /Clear it, then create the App again/)
  await rekeyed.appSettings.clear({ actor: { userId: 'admin' } })
  assert.equal(githubAppStatus(await rekeyed.appSettings.view()).canCreate, true)
})

test('Cloud: an App from the settings file is never replaced by the flow, and the refusal says where it lives', async () => {
  const v = world({ edition: () => ({ cloud: true }), settings: { appId: '9', slug: 'slatebox' } })
  await assert.rejects(v.appSettings.manifestFor({ actor: { userId: 'admin' } }), (e) => e.code === 'github_app_exists' && /settings file/.test(e.message))
  const status = githubAppStatus(await v.appSettings.view())
  assert.equal(status.canCreate, false)
  assert.match(status.lines[0], /settings file/)
})

test('a self-hosted install\'s partly set up App may still be made again', () => {
  const status = githubAppStatus({ ready: false, appId: '9', makes: { name: 'Slatebox', public: false } })
  assert.equal(status.canCreate, true)
  assert.match(status.lines[0], /Create the App again/)
})

// SharePoint and OneDrive ship dark: settings.connectors.microsoftImport.enabled (off by default) is the one switch.
// Off: no Import from SharePoint or OneDrive in the page, the recipe "SharePoint diagram, kept in sync" is not in the
// catalog, the install wizard or the library and cannot be added, the microsoft.* actions answer not_available and
// are left out of every tool list, the notification and admin-approval addresses are inert, and Ask Slatebox has no
// SharePoint or OneDrive source (it says they are not turned on here). On: all of it shows.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/microsoft-import-dark.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { MICROSOFT_IMPORT_OFF, microsoftImportHere, microsoftImportOn, isMicrosoftRecipe } from '../web/app/imports/api/common/microsoft-import/flag.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { microsoftActions } from '../enterprise/server/microsoft/actions.mjs'
import { createMicrosoftService } from '../enterprise/server/microsoft/graph.mjs'
import { microsoftRoutes } from '../enterprise/server/microsoft/routes.mjs'
import { darkRoute, recipesWithSwitch } from '../enterprise/server/microsoft/switch.mjs'
import { catalog, recipeFor, VENDOR_FACTORIES } from '../enterprise/server/recipes/index.mjs'
import { microsoftVendorFactory } from '../enterprise/server/recipes/vendors/microsoft/factory.mjs'
import { NOTIFY_PATH, LIFECYCLE_PATH } from '../enterprise/server/recipes/vendors/microsoft/watch.mjs'
import { LISTED_CATALOG } from '../enterprise/common/recipes/catalog.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { chatImportSources, chatImportUnavailable } from '../enterprise/client/places/chat-import-sources.mjs'
import { matchImportIntent } from '../web/app/imports/api/common/chat-intents/import-match.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const IDS = ['microsoft.status', 'microsoft.connect', 'microsoft.disconnect', 'microsoft.browse', 'microsoft.importFile']
const fakeService = () => ({
  status: async () => ({ enabled: true, configured: true, connected: false, account: null, organization: null, scopes: [], sites: false, adminConsentUrl: null }),
  connect: async () => ({ flowId: 'f', authHost: 'login.microsoftonline.com' }),
})
const res = () => {
  const out = { statusCode: 200, headers: {}, body: '' }
  return Object.assign(out, { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v }, end: (b = '') => { out.body = String(b) } })
}

test('the switch is off unless settings.connectors.microsoftImport.enabled is exactly true', () => {
  assert.equal(microsoftImportOn(undefined), false)
  assert.equal(microsoftImportOn({}), false)
  assert.equal(microsoftImportOn({ connectors: {} }), false)
  assert.equal(microsoftImportOn({ connectors: { microsoftImport: {} } }), false)
  assert.equal(microsoftImportOn({ connectors: { microsoftImport: { enabled: 'true' } } }), false)
  assert.equal(microsoftImportOn({ connectors: { microsoftImport: { enabled: 1 } } }), false)
  assert.equal(microsoftImportOn({ connectors: { microsoftImport: { enabled: true } } }), true)
  // no Meteor (a plain script): off; the published public flag wins where there is one
  assert.equal(globalThis.Meteor, undefined)
  assert.equal(microsoftImportHere(), false)
  try {
    globalThis.Meteor = { settings: { connectors: { microsoftImport: { enabled: true } } } }
    assert.equal(microsoftImportHere(), true)
    globalThis.Meteor = { settings: { public: { microsoftImport: { on: false } }, connectors: { microsoftImport: { enabled: true } } } }
    assert.equal(microsoftImportHere(), false)
  } finally {
    delete globalThis.Meteor
  }
})

test('settings.example.json documents the switch, off', () => {
  const settings = JSON.parse(read('web/app/settings.example.json'))
  assert.equal(settings.connectors.microsoftImport.enabled, false)
  assert.equal(microsoftImportOn(settings), false)
})

test('off (the default): every microsoft.* action answers not_available and none is listed; on: they run and are listed', async () => {
  const off = createAppRegistry({ extraActions: microsoftActions(fakeService), deps: { loadUser: async (id) => ({ _id: id }) } })
  for (const id of IDS) {
    assert.equal(off.turnedOn(id), false, id)
    await assert.rejects(off.run(ana, id, {}), (error) => error.status === 501 && error.code === 'not_available' && error.message === MICROSOFT_IMPORT_OFF, id)
  }
  assert.deepEqual(off.available().map((a) => a.id).filter((id) => id.startsWith('microsoft.')), [], 'left out of every tool list')
  // the switch reads the server's settings: Meteor's, here
  try {
    globalThis.Meteor = { settings: { connectors: { microsoftImport: { enabled: true } } } }
    const fromSettings = createAppRegistry({ extraActions: microsoftActions(fakeService), deps: { loadUser: async (id) => ({ _id: id }) } })
    assert.equal(fromSettings.turnedOn('microsoft.status'), true)
  } finally {
    delete globalThis.Meteor
  }
  const on = createAppRegistry({ microsoftImport: true, extraActions: microsoftActions(fakeService), deps: { loadUser: async (id) => ({ _id: id }) } })
  for (const id of IDS) assert.equal(on.turnedOn(id), true, id)
  assert.deepEqual(on.available().map((a) => a.id).filter((id) => id.startsWith('microsoft.')).sort(), [...IDS].sort())
  const status = await on.run(ana, 'microsoft.status', {})
  assert.equal(status.status, 200)
  assert.equal(status.body.enabled, true)
})

test('off: the service says so and Connect refuses, so the page draws no Import from SharePoint or OneDrive', async () => {
  const deps = {
    vault: { available: () => true }, accounts: { get: async () => null }, signIn: { startNative: async () => ({ flowId: 'f' }) },
    apps: async () => ({ microsoft: { clientId: '11111111-2222-3333-4444-555555555555', clientSecret: 's' } }), fetch: async () => { throw new Error('no network') },
  }
  const off = createMicrosoftService({ ...deps, enabled: async () => false })
  assert.equal((await off.status(ana)).enabled, false)
  await assert.rejects(off.connect(ana), { code: 'disabled' })
  const on = createMicrosoftService({ ...deps, enabled: async () => true })
  assert.equal((await on.status(ana)).enabled, true)
  assert.deepEqual(await on.connect(ana), { flowId: 'f' })
  // the server wires the service's switch to the setting, and the page hides the entry on enabled false or on a refusal
  const server = read('enterprise/server/meteor.js')
  assert.match(server, /enabled: async \(\) => microsoftImportHere\(\),/)
  assert.match(server, /Meteor\.settings\.public\.microsoftImport = \{ on: microsoftImportOn\(Meteor\.settings\) \}/)
  const entry = read('enterprise/client/MicrosoftImport.jsx')
  assert.match(entry, /if \(!status\?\.enabled \|\| !status\?\.configured\) return null/)
  assert.match(entry, /Meteor\.callAsync\('microsoft\.status', \{\}\)\.then\(setStatus\)\.catch\(/)
  // and the install wizard's Connect asks microsoft.status first: off, no Connect button
  const connect = read('enterprise/client/recipes/install/steps/Connect.jsx')
  assert.match(connect, /setSetUp\(Boolean\(s\?\.enabled !== false && s\?\.configured\)\), \(\) => live && setSetUp\(false\)/)
})

test('off: "SharePoint diagram, kept in sync" is not in the catalog, cannot be added or installed, and its vendor does not start; on: it is', () => {
  let on = false
  const builtins = recipesWithSwitch({ recipeFor, catalog, vendorFactories: VENDOR_FACTORIES }, () => on)
  const ids = () => builtins.catalog().map((m) => m.id)
  assert.ok(catalog().some((m) => m.id === 'sharepoint-diagram'), 'the recipe ships in the code')
  assert.ok(!ids().includes('sharepoint-diagram'))
  assert.equal(builtins.catalog().filter(isMicrosoftRecipe).length, 0)
  assert.equal(builtins.recipeFor({ recipeId: 'sharepoint-diagram' }), null, 'unknown: recipes.create and the install wizard refuse it')
  assert.ok(builtins.recipeFor({ recipeId: 'google-design-doc' }), 'the other recipes are untouched')
  assert.equal(ids().length, catalog().length - 1)
  assert.ok(!builtins.vendorFactories.includes(microsoftVendorFactory), 'no Graph subscriptions and no poll')
  assert.equal(builtins.vendorFactories.length, VENDOR_FACTORIES.length - 1)
  on = true
  const again = recipesWithSwitch({ recipeFor, catalog, vendorFactories: VENDOR_FACTORIES }, () => on)
  assert.ok(again.catalog().some((m) => m.id === 'sharepoint-diagram'))
  assert.equal(again.recipeFor({ recipeId: 'sharepoint-diagram' }).manifest.id, 'sharepoint-diagram')
  assert.ok(again.vendorFactories.includes(microsoftVendorFactory))
  // the runtime is started with the switched view, read from the server's settings
  const wiring = read('enterprise/server/recipes/index.mjs')
  assert.match(wiring, /recipesWithSwitch\(\{ recipeFor, catalog, vendorFactories: VENDOR_FACTORIES \}, \(\) => microsoftImportOn\(context\?\.settings\)\)/)
  assert.match(wiring, /recipeFor: builtins\.recipeFor, catalog: builtins\.catalog, vendorFactories: builtins\.vendorFactories,/)
  // a vendor route whose vendor did not start answers 404 (the route stays mounted so nothing else answers it)
  assert.match(wiring, /if \(!handler\) return send\(res, 404,/)
  assert.deepEqual(microsoftVendorFactory.routes().map((r) => r.path), [NOTIFY_PATH, LIFECYCLE_PATH])
})

test('off: not in the library or the signed-out install wizard', () => {
  assert.ok(!RECIPE_TEMPLATES.some((t) => t.id === 'sharepoint-diagram' || t.spec?.engine === 'sharepoint-diagram'), 'no library template')
  assert.ok(LISTED_CATALOG.some((m) => m.id === 'sharepoint-diagram'), 'the browser-safe catalog carries it for when it is on')
  const wizard = read('enterprise/client/recipes/install/InstallWizard.jsx')
  assert.match(wizard, /const manifest = found && isMicrosoftRecipe\(found\) && !microsoftImportHere\(\) \? null : found/)
})

test('off: the admin-approval page answers 404 and does nothing; on: it answers', () => {
  let on = false
  const route = darkRoute(microsoftRoutes()[0], () => on)
  const closed = res()
  route.handler({ query: { admin_consent: 'True', tenant: 't' } }, closed)
  assert.equal(closed.statusCode, 404)
  assert.doesNotMatch(closed.body, /approved/i)
  on = true
  const open = res()
  route.handler({ query: { admin_consent: 'True', tenant: 't' } }, open)
  assert.equal(open.statusCode, 200)
  assert.match(open.body, /Slatebox is approved/)
  assert.match(read('enterprise/server/index.js'), /api\.addRoute\(darkRoute\(route, microsoftImportHere\)\)/)
})

test('off: recipes get no Microsoft connection to read with (the hand-off is null)', () => {
  assert.match(read('enterprise/server/meteor.js'), /microsoft: microsoftImportHere\(\) \? \{ fetch: microsoftFetch, accounts: microsoftAccountsStore \} : null/)
})

test('off: Ask Slatebox has no SharePoint or OneDrive source and says plainly it is not turned on here; on: the picker card', () => {
  const ctx = (on) => ({ importSources: chatImportSources(undefined, { microsoft: on ? { connect: () => {} } : null }), importUnavailable: chatImportUnavailable({ microsoftOn: on }) })
  const off = ctx(false)
  assert.ok(!off.importSources.some((s) => s.pick === 'microsoft.browse'))
  const said = matchImportIntent('import my Visio from SharePoint', off)
  assert.deepEqual([said.intent, said.card], ['import.unavailable', null])
  assert.match(said.say, /SharePoint and OneDrive aren't turned on here/)
  const on = ctx(true)
  assert.deepEqual(on.importUnavailable, [])
  const picked = matchImportIntent('import my Visio from SharePoint', on)
  assert.deepEqual([picked.intent, picked.card, picked.actionId], ['import.pick', 'picker', 'microsoft.browse'])
  // the page reads the same switch
  assert.match(read('enterprise/client/index.jsx'), /const microsoftOn = microsoftImportHere\(\)\n[^\n]*microsoft: microsoftOn \? \{ connect: connectMicrosoftFromChat \} : null/)
})

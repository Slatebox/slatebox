// Every recipe's set-up, walked to its end as a person walks it: the real wizard (enterprise/client/recipes/install) mounted
// under jsdom, over the real set-up service (enterprise/server/recipes/install.mjs) with every recipe's own manifest. Each step
// is filled from what the page shows and its button is pressed; a button that stays gray, a step that does not move on or an
// alert fails the recipe by name, with what stood on the page. What the vendors answer, and what a run draws, is the test's own.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-setup-walk.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRecipeContext } from '../enterprise/server/recipes/context.mjs'
import { createRecipeFor } from '../enterprise/server/recipes/recipe-for.mjs'
import { createInstallService } from '../enterprise/server/recipes/install.mjs'
import { installActions } from '../enterprise/server/recipes/install-actions.mjs'
import { RECIPE_MODULES } from '../enterprise/server/recipes/index.mjs'
import { STATUS_ROLE } from '../enterprise/server/recipes/status-slate.mjs'
import { isListed } from '../enterprise/common/recipes/manifest.mjs'
import { installPlan, vendorsFor } from '../enterprise/common/recipes/install-plan.mjs'
import { repoSyncBlock } from '../enterprise/common/recipes/repo-sync.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/microsoft/index.mjs'
import { memoryGraphWatchStores } from '../enterprise/server/recipes/vendors/microsoft/watch.mjs'
import { recipeTemplate, RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const RECIPES_DIR = fileURLToPath(new URL('../enterprise/recipes', import.meta.url))

// the preview's small pictures need the engine and a real browser: a word stands for each
registerHooks({ resolve: (spec, context, next) => (/\/SnapSlate$/.test(spec) ? { url: `data:text/javascript,${encodeURIComponent('export default () => "a picture"')}`, shortCircuit: true } : next(spec, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM, VirtualConsole } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
// (jsdom goes nowhere: it says so for each address the page is sent to)
let sent = 0
const quiet = new VirtualConsole()
quiet.on('jsdomError', (error) => { if (/navigation/i.test(error.message)) sent += 1 })
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/', pretendToBeVisual: true, virtualConsole: quiet })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'CustomEvent', 'localStorage'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = (media) => ({ matches: false, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.scrollTo = () => {}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// Google's window, answering at once with one file
const FILE = { id: 'file_0123456789abc', name: 'Payments plan', mimeType: 'application/vnd.google-apps.document' }
const builder = () => { let done; const b = new Proxy({}, { get: (_t, k) => (k === 'setCallback' ? (fn) => { done = fn; return b } : k === 'build' ? () => ({ setVisible: () => done({ action: 'picked', docs: [FILE] }) }) : () => b) }); return b }
win.google = {
  accounts: { oauth2: {
    initCodeClient: ({ callback }) => ({ requestCode: () => callback({ code: 'one-time' }) }),
    initTokenClient: ({ callback }) => ({ requestAccessToken: () => callback({ access_token: 'for-the-picker', expires_in: 3600 }) }),
  } },
  picker: { ViewId: {}, Feature: {}, Action: { PICKED: 'picked', CANCEL: 'cancel' }, DocsView: class { setMimeTypes() { return this } setIncludeFolders() { return this } setSelectFolderEnabled() { return this } }, PickerBuilder: function () { return builder() } },
}
win.gapi = { load: (_what, then) => then() }
const append = win.document.head.appendChild.bind(win.document.head)
win.document.head.appendChild = (el) => { if (el.tagName === 'SCRIPT') { setTimeout(() => el.onload?.(), 0); return el } return append(el) }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { ThemeProvider } = await import('app:@mui/material/styles')
const { Provider } = await import('app:jotai')
const { MemoryRouter } = await import('app:react-router')
const { Accounts } = await import('app:meteor/accounts-base')
Accounts._storedLoginToken = () => 'signed-in'
const { default: theme } = await import('../web/app/imports/ui/common/muiThemes.js')
globalThis.__paySheetTest = { settings: { public: { connectors: { microsoftImport: true } } }, userId: () => 'ana', user: () => ({ _id: 'ana' }), subscribe: () => ({ ready: () => true, stop() {} }), watch: () => () => {}, call: async () => null }
const { default: InstallWizard } = await import('../enterprise/client/recipes/install/InstallWizard.jsx')
test.after(() => win.close())

const REPOS = ['acme/api', 'acme/web']
const CHOICES = {
  repos: REPOS.map((value) => ({ value, label: value })),
  channels: [{ value: 'C0PRODUCT1', label: '#product' }, { value: 'C0LAUNCH01', label: '#launch' }],
  'linear-teams': [{ value: '7e1c0f5a-9f3b-4a55-8f0e-000000000001', label: 'Web' }, { value: '7e1c0f5a-9f3b-4a55-8f0e-000000000002', label: 'Platform' }],
  slates: [{ value: 'slate001', label: 'Roadmap' }], 'infra-providers': [],
}
// what a person types where a recipe asks in words
const TYPED = { files: 'https://acme.sharepoint.com/:u:/s/platform/network-plan' }
const plain = (v) => JSON.parse(JSON.stringify(v ?? null))
const LISTED = RECIPE_MODULES.filter((m) => m.manifest.id !== 'custom' && isListed(m.manifest))

// Microsoft Graph with one diagram, for the one recipe whose files are worked out from pasted links
const DRAWING = 'graph TD\n  Internet --> Firewall\n  Firewall --> Servers\n'
const graph = async (url) => {
  const { pathname } = new URL(url)
  if (pathname.endsWith('/content')) return new Response(DRAWING)
  if (/\/(driveItem|items\/item01)$/.test(pathname)) return new Response(JSON.stringify({ id: 'item01', name: 'Network plan.mmd', size: DRAWING.length, file: {}, cTag: 'c1', parentReference: { driveId: 'drive01' } }))
  return new Response('{}', { status: 404 })
}
const microsoft = () => createVendor({ accountOf: async () => ({ tenantId: 't1', status: 'active' }), tokenFor: async () => 'token', fetch: graph, watch: { store: memoryGraphWatchStores(), instances: { active: async () => [], forOwnerDrive: async () => [] }, secret: () => 'a-long-enough-test-secret', origin: () => 'https://app.test' } })

/** A server with these recipes and one person, connected to nothing yet. draws: how many slates a first run makes. */
function server({ draws = 1 } = {}) {
  // what a run draws is each recipe's own test: here every one draws one small slate (SharePoint's runs for real)
  const recipes = RECIPE_MODULES.filter((m) => m.manifest.id !== 'custom').map((m) => (m.manifest.id === 'sharepoint-diagram' ? m : { manifest: m.manifest, run: async () => ({ desired: { slates: draws === 0 ? [] : [{ role: m.manifest.outputs[0]?.role, key: '', name: m.manifest.label, graph: { nodes: [{ key: 'a', text: 'A' }], edges: [], layout: 'layered' } }] }, summary: 'drawn' }) }))
  const own = createRecipeFor([RECIPE_MODULES.find((m) => m.manifest.id === 'custom')])
  const recipeFor = (i) => (i.recipeId === 'custom' ? own(i) : recipes.find((r) => r.manifest.id === i.recipeId) || null)
  // (a recipe built from words runs for real, over vendors that have nothing to tell)
  const nothing = () => new Proxy({}, { get: (_t, k) => (k === 'then' ? undefined : k === 'ledger' ? nothing : async () => Object.assign([], { issues: [], messages: [], complete: true })) })
  const w = createRecipeWorld({ recipes, vendors: { github: nothing, slack: nothing, linear: nothing, google: nothing, clouds: nothing }, realVendors: { microsoft: microsoft() } })
  const connected = {}
  const names = []
  const asked = []
  const last = async (rows) => (await rows.find({}).toArray()).at(-1)
  const install = createInstallService({
    slatesOf: async () => Object.entries((await w.store.instances.find({}).toArray()).find((r) => !r.companionOf)?.slateMap || {}).filter(([role]) => role !== STATUS_ROLE).map(([, id]) => ({ name: 'A slate', shareId: String(id) })),
    installs: w.store.installs, service: w.service, recipeFor, catalog: () => recipes.map((r) => r.manifest),
    switches: { serverOff: async () => false, installEnabled: async () => true }, clock: w.clock, connected: async (_who, vendor) => connected[vendor] === true,
    connectUrl: async () => 'https://github.test/apps/slatebox/installations/new', pickerOptions: async (_who, picker) => CHOICES[picker] || [],
    roleFor: (who, id) => w.projects.api.roleFor(who, id), projectName: async (id) => (await w.projects.api.get(id))?.name || null,
    createProject: async (who, name) => { names.push(name); return w.projects.addDrive({ ownerId: who.userId, name }) }, settleProject: async () => true, projectNames: async () => [...names],
    libraryItem: async (_who, itemId) => { const t = recipeTemplate(itemId); return t ? { itemId, version: 1, title: t.spec.name, spec: t.spec } : null },
  })
  const platform = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = w.person('ana')
  const actions = new Map(installActions(() => install).map((a) => [a.id, a]))
  // as the app answers: the input checked against the action's own shape, everything as JSON
  async function call(name, input = {}) {
    asked.push(name)
    const action = actions.get(name)
    if (action) {
      const wrong = validate(action.input, plain(input), {})
      assert.ok(!wrong, `${name} takes what the page sends: ${JSON.stringify(wrong)}`)
      // (a refusal reaches the page as Meteor sends it: its code, its words, its details)
      const refused = (e) => { throw Object.assign(new Error(e.message), { error: e.code || 'internal', reason: e.message, details: { details: e.details } }) }
      const { body } = await action.handler(ana, plain(input)).catch(refused)
      // turned on: its first run runs, as the server's queue does it
      if (name === 'recipes.install.turnOn') { await w.drain(); s.run = plain(await last({ find: () => w.store.runs.find({ mode: 'run' }) })) }
      return plain(body)
    }
    if (name === 'recipes.catalog') return plain(await w.service.catalog(ana))
    if (name === 'recipes.pickerOptions') return { options: CHOICES[input.picker] || [] }
    if (name === 'recipes.checkRepoSync') return connected.github !== true ? { repo: input.repo, installed: false, canRead: false, canWrite: false, private: true, fix: { code: 'github_not_installed', words: 'Connect GitHub first.' } } : { repo: input.repo, installed: true, canRead: true, canWrite: true, private: true, defaultBranch: 'main', branchExists: false, branchProtected: false, folderTaken: null, sharesWith: [], publicWarning: null, fix: null }
    if (name === 'projects.list') return { projects: [{ projectId: platform, name: 'Platform', role: 'owner' }] }
    if (name === 'google.status') return { configured: true, clientId: 'client', apiKey: 'key', appId: '1', account: 'ana@example.com' }
    if (name === 'google.connect') { connected.google = true; return {} }
    if (name === 'microsoft.status') return { enabled: true, configured: true }
    if (/^(slack|linear|microsoft)\.connect$/.test(name)) return { flowId: 'flow1' }
    return null
  }
  const s = { w, call, connected, asked, run: null }
  return s
}

const settle = (ms = 0) => act(async () => { await new Promise((r) => { setTimeout(r, ms) }) })
const words = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim()

async function open(s, key, search = '') {
  const runs = () => s.run
  Object.assign(globalThis.__paySheetTest, { call: s.call, collections: { recipeRuns: runs } })
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  await act(async () => { root.render(React.createElement(MemoryRouter, { initialEntries: [`/recipes/install/${key}${search}`] }, React.createElement(Provider, null, React.createElement(ThemeProvider, { theme }, React.createElement(InstallWizard, { recipeKey: key, signedIn: true }))))) })
  await settle(5)
  return {
    at, one: (q) => at.querySelector(q), all: (q) => [...at.querySelectorAll(q)],
    step: () => words(at.querySelector('[aria-current="step"]')), end: () => act(async () => { root.unmount(); at.remove() }),
  }
}
const press = async (el) => { await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) }); await settle(5) }
async function type(input, text, enter = false) {
  await act(async () => {
    input.focus()
    Object.getOwnPropertyDescriptor(input.tagName === 'TEXTAREA' ? win.HTMLTextAreaElement.prototype : win.HTMLInputElement.prototype, 'value').set.call(input, text)
    input.dispatchEvent(new win.Event('input', { bubbles: true }))
  })
  if (enter) await act(async () => { input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })) })
}
const pickFirst = async (page, input) => {
  await act(async () => { input.focus(); input.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true })); input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
  const option = win.document.querySelector('[role="option"]')
  assert.ok(option, `nothing to choose for ${input.labels?.[0]?.textContent || input.name}`)
  await press(option)
}
/** Fills what the page asks for and has no answer yet, in the order it stands there. */
async function fill(page) {
  for (const input of page.all('input[role="combobox"]')) {
    if (input.value || input.closest('.MuiAutocomplete-root')?.querySelector('.MuiChip-root')) continue
    if (!input.required && !/\*/.test(input.labels?.[0]?.textContent || '')) continue
    const key = Object.keys(TYPED).find((k) => new RegExp(k, 'i').test(input.labels?.[0]?.textContent || ''))
    if (key) await type(input, TYPED[key]) // pasted, and no Enter
    else await pickFirst(page, input)
  }
  for (const select of page.all('[role="combobox"][aria-haspopup="listbox"]:not(input)')) {
    const label = words(select.closest('.MuiFormControl-root')?.querySelector('label'))
    if (!/\*/.test(label) && !/Project it keeps/.test(label)) continue
    if (select.closest('.MuiFormControl-root').querySelector('input')?.value) continue
    await act(async () => { select.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true, button: 0 })) })
    const option = win.document.querySelector('[role="option"]')
    assert.ok(option, `nothing to choose for ${label}`)
    await press(option)
    await settle(250)
  }
  for (const button of page.all('button')) if (/^Choose from Google Drive/.test(words(button))) { await press(button); await settle(20) }
}
/** From the card to "Your slates are ready". sync: what to do at Sync to GitHub (null: as it stands). → the steps passed */
async function walk(key, { sync = null, on = null, draws = 1, says = /^Your slates are ready\./ } = {}) {
  const s = server({ draws })
  let page = await open(s, key)
  const passed = []
  const stands = (why) => `${key} stands still at "${page.step()}": ${why}\n${words(page.at)}`
  try {
    for (let turn = 0; turn < 14; turn += 1) {
      if (page.one('[data-install-progress]')) break
      const step = page.step()
      assert.ok(step, stands('no step is shown'))
      passed.push(step.replace(/^\d+\. | · .*$/g, ''))
      if (on?.[passed.at(-1)]) await on[passed.at(-1)](page, s)
      const connects = page.all('[data-recipe-connect]')
      if (connects.length) {
        // one press each: Google comes back in the page, the others through an address of their own
        for (const vendor of connects.map((b) => b.dataset.recipeConnect)) {
          const button = page.one(`[data-recipe-connect="${vendor}"]`)
          if (!button) continue
          assert.ok(!button.disabled, stands(`Connect ${vendor} is gray`))
          const before = sent
          await press(button)
          await settle(20)
          if (vendor === 'google') continue
          assert.ok(sent > before, stands(`Connect ${vendor} goes nowhere`))
          s.connected[vendor] = true
          const id = (await s.w.store.installs.find({}).toArray()).at(-1)._id
          await page.end()
          page = await open(s, key, `?i=${id}&${vendor}=${vendor === 'github' ? 'installed' : 'connected'}`)
        }
        assert.notEqual(page.step(), step, stands('connected, and it still asks'))
        continue
      }
      await fill(page)
      if (sync && page.one('[data-install-sync]')) await sync(page)
      const next = page.all('[data-install-actions] button').filter((b) => /MuiButton-contained/.test(b.className)).at(-1)
      if (next) {
        assert.ok(!next.disabled, stands(`${words(next)} is gray`))
        await press(next)
        await settle(20)
      }
      assert.ok(page.step() !== step || page.one('[data-install-progress]'), stands(`${next ? `${words(next)} does not go on` : 'nothing to press'}`))
    }
    assert.match(words(page.one('[data-install-progress]')), says, stands('it never turns on'))
    const [row] = (await s.w.store.instances.find({}).toArray()).filter((r) => !r.companionOf)
    assert.equal(row?.state, 'active', `${key} is on`)
    return { passed, row, s, text: words(page.at) }
  } finally { await page.end() }
}
globalThis.fetch = async (url) => { assert.equal(url, '/connectors/oauth/start'); return new Response(JSON.stringify({ authorizeUrl: 'https://vendor.test/authorize' }), { headers: { 'content-type': 'application/json' } }) }
globalThis.confirm = win.confirm = () => true

test('the walk sees the recipes people can add', () => { assert.ok(LISTED.length >= 14, String(LISTED.length)) })

for (const { manifest } of LISTED) {
  test(`${manifest.label} (${manifest.id}): its set-up goes from the first step to "Your slates are ready"`, async () => {
    const { passed } = await walk(manifest.id)
    // (the preview runs on its own once its step is reached, so the page is past it by then)
    const steps = installPlan(manifest, { connected: {} }).filter((s) => !s.auto && s.id !== 'preview').map((s) => s.label)
    assert.deepEqual(passed, steps, 'every step it has was shown, in order')
    assert.equal(passed.includes('Connect'), vendorsFor(manifest).length > 0)
  })
}

// Sync to GitHub as a person turns it on (off and on again where it starts on): a repository from the list, or typed
// while GitHub is not connected yet (the set-up asks for it after)
async function syncOn(page) {
  const flick = () => press(page.one('[data-repo-sync-switch]'))
  if (page.one('[data-install-sync]').dataset.installSync === 'on') await flick()
  await flick()
  const repo = page.one('[data-repo-sync-repo]')
  if (repo && !repo.value) await type(repo, 'acme/api', true)
  await settle(500)
}
for (const { manifest } of LISTED.filter((m) => repoSyncBlock(m.manifest).offered)) {
  test(`${manifest.label} (${manifest.id}): the same with Sync to GitHub turned on, and it is on after`, async () => {
    const { row } = await walk(manifest.id, { sync: syncOn })
    assert.equal(row.repoSync?.on, true, JSON.stringify(row.repoSync))
  })
}

test('Living architecture: Sync to GitHub speaks of the repositories picked now, after a preview of others too', async () => {
  const label = (step) => installPlan(RECIPE_MODULES.find((m) => m.manifest.id === 'github-architecture').manifest, { connected: {} }).find((s) => s.id === step).label
  const named = []
  let went = false
  // a check as the server makes it: "each it reads" of a recipe that exists is what that recipe has kept
  const open = (repo) => ({ repo, installed: true, canRead: true, canWrite: true, private: false, defaultBranch: 'main', sharesWith: [], publicWarning: { privateSlates: 0, fresh: true }, fix: null })
  const answers = (s) => {
    globalThis.__paySheetTest.call = async (name, input = {}) => {
      if (name !== 'recipes.checkRepoSync') return s.call(name, input)
      if (input.repo !== '@read') return open(input.repo)
      const kept = await s.w.store.instances.findOne({ _id: input.instanceId }), repos = kept?.config?.repos || []
      return { ...open('@read'), repos: repos.map(open), publicWarning: { privateSlates: 0, fresh: true, repos } }
    }
  }
  const { row } = await walk('github-architecture', { on: {
    [label('sync')]: async (page, s) => {
      answers(s)
      await settle(600)
      named.push(words(page.one('[data-repo-sync-public]')).match(/acme\/\w+/g) || [])
      const tick = page.one('[data-repo-sync-confirm-public]')
      if (tick && !tick.checked) await press(tick)
    },
    [label('turnOn')]: async (page) => {
      if (went) return
      went = true
      await press(page.all('[data-install-steps] button').find((b) => words(b).includes(label('choose'))))
      const input = page.one('.MuiAutocomplete-root:has(.MuiChip-root) input')
      await press(input.closest('.MuiAutocomplete-root').querySelector('.MuiChip-deleteIcon'))
      await act(async () => { input.focus(); input.dispatchEvent(new win.MouseEvent('mousedown', { bubbles: true })); input.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })) })
      await press([...win.document.querySelectorAll('[role="option"]')].find((o) => words(o) === 'acme/web'))
    },
  } })
  assert.deepEqual(named, [['acme/api'], ['acme/web']], 'the step names what is picked')
  assert.deepEqual([row.config.repos, row.repoSync?.on], [['acme/web'], true])
})

for (const template of RECIPE_TEMPLATES.filter((t) => t.spec.engine === 'custom')) {
  test(`${template.spec.name} (${template.id}, built from words): its set-up goes to its end`, async () => { await walk(template.id) })
}

// "Your slates are ready." only when there is one
for (const [id, says] of [['webhook-render', /^It's on\. The first slate comes when something is posted to it\./], ['project-index', /^It's on, but the first run made nothing\./]]) {
  test(`${id}: a first run that makes no slate says so`, async () => { const { text } = await walk(id, { draws: 0, says }); assert.doesNotMatch(text, /are ready/) })
}

test('Add repos on GitHub: what is ticked is still ticked after, at the same step', async () => {
  const s = server()
  s.connected.github = true
  let page = await open(s, 'github-architecture')
  const ticked = () => page.all('[data-install-choose] .MuiChip-root').map(words)
  while (!page.one('[data-install-choose]')) await press(page.all('[data-install-actions] button').at(-1))
  await pickFirst(page, page.one('[data-install-choose] input[role="combobox"]'))
  const before = ticked()
  assert.ok(before.length > 0)
  const gone = sent
  await press(page.one('[data-install-add-repos]'))
  await settle(20)
  assert.equal(sent, gone + 1, 'off to GitHub')
  const [{ _id: id }] = await s.w.store.installs.find({}).toArray()
  await page.end()
  page = await open(s, 'github-architecture', `?i=${id}&github=updated`)
  assert.match(page.step(), /Choose/)
  assert.deepEqual(ticked(), before)
  await page.end()
})

// A run is handed a copy of its recipe with named parts only. A part a recipe reads and is never given is silently
// empty: SharePoint diagram, kept in sync asked for its files that way and drew nothing, for anybody.
test('what a recipe reads of itself in a run is what a run is given', () => {
  const instance = { _id: 'i1', name: 'n', config: {}, cursor: {}, projectId: 'p1', triggers: [], spec: {}, match: { microsoft: { items: ['drive1:item1'] } } }
  const { ctx } = createRecipeContext({ instance, run: { _id: 'r1', mode: 'live' }, manifest: {}, budget: {}, store: {} })
  const files = readdirSync(RECIPES_DIR, { recursive: true }).filter((f) => /\.m?js$/.test(f) && !/fixtures|\.test\./.test(f))
  const missing = files.flatMap((f) => [...readFileSync(join(RECIPES_DIR, f), 'utf8').matchAll(/\bctx\.instance\??\.(\w+)/g)].filter(([, key]) => !(key in ctx.instance)).map(([, key]) => `${f}: ctx.instance.${key}`))
  assert.ok(files.length > 20, String(files.length))
  assert.deepEqual([...new Set(missing)], [])
})

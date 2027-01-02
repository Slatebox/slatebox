// The recipe install wizard's server side (enterprise/server/recipes/install.mjs) over the recipes
// runtime's fakes: a setup is its person's own (anyone else's reads as not there), it lasts 7 days,
// the project and the draft are made once at Preview, Turn on sets how updates apply (the first run
// saves directly when Apply updates automatically is on), a webhook recipe gets its address once,
// recipes off refuses up front, a guest is asked to sign in, and a vendor's return finds its way back
// only for the setup's own person.
import assert from 'node:assert/strict'
import test from 'node:test'
import { defineRecipe } from '../enterprise/common/recipes/manifest.mjs'
import { createInstallService, INSTALL_TTL_MS, MAX_OPEN_INSTALLS, newInstallId } from '../enterprise/server/recipes/install.mjs'
import { installReturn, setInstallReturn } from '../enterprise/server/recipes/install-return.mjs'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { repoSyncBlock } from '../enterprise/common/recipes/repo-sync.mjs'
import { repoSyncBlocked } from '../enterprise/client/recipes/recipesModel.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const REPO = { type: 'string', pattern: '^[\\w.-]+/[\\w.-]+$' }
const wizard = {
  manifest: defineRecipe({
    id: 'test-wizard', version: 1, label: 'Test wizard', summary: 'Draws the repositories it reads.', agentName: 'Test drawer', integration: 'github',
    needs: { github: ['contents:read'] },
    triggers: [{ kind: 'vendor', event: 'github.push', debounceMs: 1000, default: true }, { kind: 'schedule', cron: '0 3 * * *', default: true }, { kind: 'manual' }],
    configSchema: {
      type: 'object', additionalProperties: false, required: ['repos'],
      properties: {
        repos: { type: 'array', minItems: 1, maxItems: 3, items: REPO, 'x-slatebox-picker': 'repos' },
        tidy: { type: 'boolean', default: false, title: 'Keep it tidy' },
        depth: { type: 'integer', default: 2, minimum: 1, maximum: 4 },
      },
    },
    outputs: [{ role: 'map', name: 'Map', kind: 'diagram' }],
    cost: { class: 'low', tokensPerRun: [0, 0], vendorCallsPerRun: [0, 1] },
    install: { projectName: 'Test wizard', picks: ['repos'], options: ['tidy'], defaults: { tidy: true }, pickDefaults: { repos: 'all-if-at-most-max' }, access: 'Reads the repositories you pick.', updates: 'Update on every push and nightly' },
    idPrefix: 'tw',
  }),
  run: async (ctx) => ({ desired: { slates: [{ role: 'map', key: '', name: `Map of ${ctx.instance.config.repos.join(', ')}`, graph: { nodes: ctx.instance.config.repos.map((r) => ({ key: r, text: r })), edges: [], layout: 'layered' } }] }, summary: 'drawn' }),
}
const hookRecipe = {
  manifest: defineRecipe({
    id: 'test-hooked', version: 1, label: 'Test hooked', summary: 'Draws what is posted to it.', agentName: 'Test poster', integration: null,
    triggers: [{ kind: 'inbound', default: true }, { kind: 'manual' }],
    configSchema: { type: 'object', additionalProperties: false, properties: { text: { type: 'boolean', default: false } } },
    inputSchema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string' } } },
    outputs: [{ role: 'board', name: 'Posted', kind: 'diagram' }],
    cost: { class: 'low', tokensPerRun: [0, 0], vendorCallsPerRun: [0, 0] },
    install: { projectName: 'Test hooked', picks: [], options: ['text'] },
    idPrefix: 'th',
  }),
  run: async () => ({ desired: { slates: [{ role: 'board', key: '', name: 'Posted', graph: { nodes: [{ key: 'a', text: 'a' }], edges: [], layout: 'layered' } }] }, summary: 'posted' }),
}

function setup({ connected = { github: true }, repos = ['acme/api', 'acme/web'], guests = [], custom = null, also = [], fileNames, more = [], repoCheck = null } = {}) {
  const w = createRecipeWorld({ recipes: [wizard, hookRecipe, ...also.filter((r) => r.run), ...more], ...(repoCheck && { repoCheck }), vendors: { google: {}, github: { tree: async () => ({ sha: 's', nodes: [], edges: [] }) }, ...(more.length && { clouds: {} }) } })
  const made = []
  const forks = []
  // the starter projects the wizard made (web/app/server/projects/core.mjs), and the names of the person's projects
  const starters = new Set()
  const names = []
  const flags = { roleDown: false }
  let bytes = 0
  const install = createInstallService({
    installs: w.store.installs, service: w.service, recipeFor: (i) => [wizard, hookRecipe, ...also, ...more].find((r) => r.manifest.id === i.recipeId) || (i.recipeId === 'custom' ? custom : null),
    catalog: () => [wizard, hookRecipe, ...also, ...more].map((r) => r.manifest), switches: { serverOff: async () => w.state.serverOff, installEnabled: async () => w.state.installEnabled }, clock: w.clock,
    connected: async (_userId, vendor) => connected[vendor] === true,
    connectUrl: async (_userId, vendor, { installId }) => (vendor === 'github' ? `https://github.test/apps/slatebox/installations/new?state=${installId}` : null),
    pickerOptions: async (_userId, picker) => (picker === 'repos' ? repos.map((value) => ({ value, label: value })) : []),
    fileNames, roleFor: (userId, projectId) => (flags.roleDown ? Promise.reject(new Error('db down')) : w.projects.api.roleFor(userId, projectId)),
    projectName: async (projectId) => (await w.projects.api.get(projectId))?.name || null,
    createProject: async (principal, name) => { const id = w.projects.addDrive({ ownerId: principal.userId, name }); made.push(id); starters.add(id); names.push(name); return id },
    settleProject: async (projectId) => starters.delete(projectId),
    // as the core's discardStarter: only a starter of the caller's, with no slate and no recipe on in it
    discardProject: async (principal, projectId) => {
      const drive = await w.projects.api.get(projectId)
      if (!drive || !starters.has(projectId) || drive.ownerId !== principal.userId) return false
      if ((await w.projects.api.listSlates(projectId)).length) return false
      if ((await w.store.instances.find({ projectId }).toArray()).some((i) => i.state !== 'draft')) return false
      await w.service.onProjectDeleted(projectId)
      await w.projects.deleteDrive(projectId)
      starters.delete(projectId)
      return true
    },
    projectNames: async () => [...names],
    installedFor: async (userId, recipeId) => (await w.store.instances.find({ ownerId: userId, recipeId }).toArray())
      .filter((i) => i.state !== 'draft').map((i) => ({ projectId: i.projectId, config: i.config, projectName: names[made.indexOf(i.projectId)] || null })),
    libraryItem: async (_principal, itemId) => (itemId === 'item1' ? { itemId: 'item1', version: 2, title: 'Shared wizard', spec: { schema: 'slatebox.recipe/1', engine: 'test-wizard', name: 'Shared wizard', preset: { depth: 3 } } } : null),
    forkLibrary: async (principal, { itemId, projectId, name }) => {
      forks.push(itemId)
      const created = await w.service.create(principal, projectId, { recipeId: 'test-wizard', config: { depth: 3 }, partial: true, name, libraryItemId: itemId, libraryVersion: 2 })
      return { instanceId: created.recipe.instanceId }
    },
    slatesOf: async () => [],
    projectSlates: async (projectId) => w.projects.api.listSlates(projectId).then((list) => list.length),
    isGuest: async (userId) => guests.includes(userId),
    random: (n) => Buffer.alloc(n, ++bytes),
  })
  return { w, install, made, forks, starters, names, flags, ana: w.person('ana'), bo: w.person('bo') }
}

test('an install id is 128 random bits, base64url', () => {
  const id = newInstallId()
  assert.match(id, /^[A-Za-z0-9_-]{22}$/)
  assert.notEqual(id, newInstallId())
})

test('start: a built-in, ticked by its rules, with its presets; nothing is made yet', async () => {
  const { w, install, ana, made } = setup()
  const view = await install.start(ana, { key: 'test-wizard' })
  assert.match(view.path, /^\/recipes\/install\/test-wizard\?i=[A-Za-z0-9_-]{22}$/)
  assert.deepEqual(view.picks, { repos: ['acme/api', 'acme/web'] }, 'every repository, up to its limit')
  assert.deepEqual(view.options, { tidy: true }, 'the wizard\'s preset')
  assert.equal(view.updates, true)
  assert.equal(view.applyAuto, true)
  // (2026-12-06: Sync to GitHub, a step every recipe has, after its options; off by default)
  assert.deepEqual(view.plan.map((s) => s.id), ['where', 'choose', 'options', 'sync', 'preview', 'turnOn'], 'connected already: no Connect step')
  assert.equal(view.step, 'options', 'the happy path: its options, seen once before anything is made')
  const seen = await install.set(ana, { installId: view.installId, patch: { options: view.options, updates: true } })
  assert.equal(seen.step, 'sync', 'then Sync to GitHub, off')
  assert.equal(seen.repoSync.on, false, 'off by default')
  const synced = await install.set(ana, { installId: view.installId, patch: { syncSeen: true } })
  assert.equal(synced.step, 'preview', 'Continue with nothing changed: then the preview')
  assert.equal(view.where.newName, 'Test wizard')
  assert.equal(view.where.projectId, null)
  assert.deepEqual(made, [])
  assert.equal(await w.store.instances.countDocuments({}), 0)
})

test('Living architecture: the page can go on past Sync to GitHub with the choice the setup starts with', async () => {
  for (const id of ['github-architecture', 'github-infrastructure']) {
    const manifest = manifestFor(id)
    const { install, ana } = setup({ also: [{ manifest }] })
    const { recipe, repoSync } = JSON.parse(JSON.stringify(await install.start(ana, { key: id })))
    assert.deepEqual(repoSyncBlock(recipe), repoSyncBlock(manifest), id)
    assert.equal(repoSyncBlocked({ value: { ...repoSync, on: true, repo: '@read' }, manifest: recipe, name: recipe.label }), false, id)
  }
  const { install, ana } = setup({ also: [{ manifest: manifestFor('github-architecture') }] })
  const { repoSync } = await install.start(ana, { key: 'github-architecture' })
  assert.deepEqual([repoSync.on, repoSync.repo], [true, '@read'], 'on from the start, each repository it reads')
})

test('files from Google Drive: a setup keeps their ids as the recipe asks for them, and shows them by name', async () => {
  const file = (n) => ({ id: `file_0123456789${n}`, name: `Plan ${n}`, mimeType: 'application/vnd.google-apps.document' })
  const asked = []
  const fileNames = async (userId, ids) => { asked.push(userId); return Object.fromEntries(ids.map((id) => [id, `Plan ${id.at(-1)}`])) }
  for (const [key, picks, kept] of [
    ['google-sheet-board', { fileId: file('a').id, template: 'kanban' }, { fileId: file('a').id, template: 'kanban' }],
    ['google-sheet-board', { fileId: [file('a')], template: 'kanban' }, { fileId: file('a').id, template: 'kanban' }], // as an open page of before sends it
    ['google-design-doc', { fileIds: [file('a').id, file('b'), file('b').id] }, { fileIds: [file('a').id, file('b').id] }],
  ]) {
    const { w, install, ana } = setup({ connected: { google: true }, also: [{ manifest: manifestFor(key), run: hookRecipe.run }], fileNames })
    const { installId } = await install.start(ana, { key })
    const view = await install.set(ana, { installId, patch: { picks } })
    assert.deepEqual(view.picks, kept, key)
    assert.equal(view.fileNames[file('a').id], 'Plan a')
    assert.deepEqual((await install.get(ana, { installId })).fileNames, view.fileNames, 'and on coming back')
    // a setup begun before kept whole files: it goes on with their ids
    await w.store.installs.updateOne({ _id: installId }, { $set: { picks } })
    assert.deepEqual((await install.get(ana, { installId })).picks, kept)
    const shown = await install.preview(ana, { installId })
    assert.deepEqual((await w.store.instances.findOne({ _id: shown.instanceId })).config[Object.keys(kept)[0]], Object.values(kept)[0], 'and on to the preview')
    assert.ok(asked.every((who) => who === 'ana'))
  }
  const { install, ana } = setup({ connected: { google: true }, also: [{ manifest: manifestFor('google-design-doc') }], fileNames: async () => { throw new Error('Google is out') } })
  const { installId } = await install.start(ana, { key: 'google-design-doc' })
  assert.deepEqual((await install.set(ana, { installId, patch: { picks: { fileIds: [file('a').id] } } })).fileNames, {}, 'no names: the setup goes on')
})

test('Living architecture: other repositories picked later are checked again', async () => {
  const { w, install, ana } = setup({ also: [{ manifest: manifestFor('github-architecture') }] })
  const { installId, repoSync } = await install.start(ana, { key: 'github-architecture' })
  const set = async (patch) => { const view = await install.set(ana, { installId, patch }); return { ...view, syncSeen: (await w.store.installs.findOne({ _id: installId })).syncSeen } }
  await set({ picks: { repos: ['acme/api'] }, options: {} })
  const yes = await set({ repoSync, syncSeen: true, confirmPublic: true })
  assert.deepEqual([yes.confirmPublic, yes.syncSeen], [true, true])
  const same = await set({ picks: { repos: ['acme/api'] } })
  assert.deepEqual([same.confirmPublic, same.syncSeen], [true, true], 'the same ones: nothing asked twice')
  const other = await set({ picks: { repos: ['acme/api', 'acme/web'] } })
  assert.deepEqual([Boolean(other.confirmPublic), other.syncSeen, other.step], [false, false, 'sync'])
})

test('more repositories than it takes: none ticked, Choose waits', async () => {
  const { install, ana } = setup({ repos: ['a/1', 'a/2', 'a/3', 'a/4'] })
  const view = await install.start(ana, { key: 'test-wizard' })
  assert.deepEqual(view.picks, {})
  assert.equal(view.step, 'choose')
})

test('not connected: Connect shows with its access sentence and GitHub\'s screen carrying the install; it stays, done, after coming back', async () => {
  const links = { github: false }
  const { install, ana } = setup({ connected: links })
  const view = await install.start(ana, { key: 'test-wizard' })
  assert.equal(view.step, 'connect')
  assert.deepEqual(view.connect, [{ vendor: 'github', name: 'GitHub', connected: false, access: 'Reads the repositories you pick.', url: `https://github.test/apps/slatebox/installations/new?state=${view.installId}` }])
  assert.deepEqual(view.picks, {}, 'nothing to tick before GitHub says what it sees')
  links.github = true
  const back = await install.get(ana, { installId: view.installId })
  assert.equal(back.plan.find((s) => s.id === 'connect').done, true, 'Connect is still listed, done')
  assert.deepEqual(back.picks, { repos: ['acme/api', 'acme/web'] }, 'ticked once GitHub is connected')
  assert.equal(back.step, 'options')
})

test('someone else\'s setup reads as not there, and so does one past its 7 days', async () => {
  const { w, install, ana, bo } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  for (const call of [() => install.get(bo, { installId }), () => install.set(bo, { installId, patch: { applyAuto: false } }), () => install.preview(bo, { installId }), () => install.turnOn(bo, { installId }), () => install.abandon(bo, { installId })]) {
    await assert.rejects(call, (e) => e.status === 404 && e.code === 'not_found')
  }
  await assert.rejects(() => install.get(ana, { installId: 'not an id' }), (e) => e.code === 'not_found')
  w.advance(INSTALL_TTL_MS + 1000)
  await assert.rejects(() => install.get(ana, { installId }), (e) => e.code === 'not_found')
})

test('preview makes the project and the draft once each, with the setup\'s settings; nothing saved on a slate', async () => {
  const { w, install, ana, made } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  await install.set(ana, { installId, patch: { options: { tidy: true } } })
  await install.set(ana, { installId, patch: { syncSeen: true } })
  const first = await install.preview(ana, { installId })
  assert.equal(made.length, 1)
  assert.equal(first.projectId, made[0])
  assert.equal((await w.projects.api.get(made[0])).name, 'Test wizard')
  assert.ok(first.preview.slates.length >= 1)
  assert.equal(first.previewed, true)
  assert.equal(first.step, 'turnOn')
  assert.equal(first.where.locked, true)
  const again = await install.preview(ana, { installId })
  assert.equal(made.length, 1, 'no second project')
  assert.equal(again.instanceId, first.instanceId, 'no second draft')
  assert.equal(await w.store.instances.countDocuments({ ownerId: 'ana' }), 1)
  const draft = await w.store.instances.findOne({ _id: first.instanceId })
  assert.equal(draft.state, 'draft')
  assert.deepEqual(draft.config, { repos: ['acme/api', 'acme/web'], tidy: true })
  assert.equal(draft.name, 'Test wizard · acme/api, acme/web', 'named for what it watches')
  assert.deepEqual(draft.triggers.map((t) => t.kind), ['vendor', 'schedule', 'manual'])
  assert.equal(w.projects.slates.size, 0, 'a preview saves no slate')
  await assert.rejects(() => install.set(ana, { installId, patch: { where: { newName: 'Other' } } }), (e) => e.code === 'locked')
})

test('turn on: Apply updates automatically (the default) saves the first run directly; off, it suggests', async () => {
  const { w, install, ana } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  await assert.rejects(() => install.turnOn(ana, { installId }), (e) => e.code === 'preview_first')
  await install.preview(ana, { installId })
  const on = await install.turnOn(ana, { installId })
  assert.ok(on.runId)
  assert.equal(on.on, true)
  const instance = await w.store.instances.findOne({ _id: on.instanceId })
  assert.equal(instance.state, 'active')
  assert.equal(instance.applyMode, 'auto')
  assert.equal(instance.firstRun, 'save')
  assert.equal(instance.autoAsked, true, '"Apply future updates automatically?" is never asked after')
  const [outcome] = await w.drain()
  assert.equal(outcome.state, 'done')
  const notes = await w.store.notes.find({ instanceId: instance._id }).toArray()
  assert.ok(notes.length > 0 && notes.every((n) => n.pending === false), 'saved directly: nothing waits to be kept')
  assert.ok(w.notices.some((n) => n.code === 'recipe_first_run' && /^Test wizard · acme\/api, acme\/web made 1 slate in Test wizard\.$/.test(n.text)), 'its person hears it is ready')
  assert.equal((await install.turnOn(ana, { installId })).on, true, 'turning on twice is the same answer')

  const off = setup()
  const second = await off.install.start(off.ana, { key: 'test-wizard' })
  await off.install.set(off.ana, { installId: second.installId, patch: { applyAuto: false, updates: false } })
  await off.install.preview(off.ana, { installId: second.installId })
  const done = await off.install.turnOn(off.ana, { installId: second.installId })
  const suggesting = await off.w.store.instances.findOne({ _id: done.instanceId })
  assert.equal(suggesting.applyMode, 'suggest')
  assert.equal(suggesting.firstRun, 'suggest')
  assert.notEqual(suggesting.firstRunKept, true)
  assert.deepEqual(suggesting.triggers.map((t) => t.kind), ['manual'], 'updates off: Run now only')
  await off.w.drain()
  const pending = await off.w.store.notes.find({ instanceId: done.instanceId }).toArray()
  assert.ok(pending.some((n) => n.pending === true), 'off: the first run suggests')
})

test('a change after the preview asks for the preview again; picks and options are checked against the recipe', async () => {
  const { install, ana } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  await install.set(ana, { installId, patch: { syncSeen: true } })
  await install.preview(ana, { installId })
  const changed = await install.set(ana, { installId, patch: { options: { depth: 3 } } })
  assert.equal(changed.previewed, false)
  assert.equal(changed.step, 'preview')
  await assert.rejects(() => install.set(ana, { installId, patch: { picks: { tidy: true } } }), (e) => e.code === 'bad_config')
  await assert.rejects(() => install.set(ana, { installId, patch: { options: { repos: ['x/y'] } } }), (e) => e.code === 'bad_config', 'a pick is not an option')
  await assert.rejects(() => install.set(ana, { installId, patch: { options: { nope: 1 } } }), (e) => e.code === 'bad_config')
  await assert.rejects(() => install.set(ana, { installId, patch: { options: { followed: [] } } }), (e) => e.code === 'bad_config')
})

test('where: only a project where the person is an editor or above', async () => {
  const { w, install, ana } = setup()
  const theirs = w.projects.addDrive({ ownerId: 'cy' })
  w.projects.share(theirs, 'ana', 'viewer')
  await assert.rejects(() => install.start(ana, { key: 'test-wizard', projectId: theirs }), (e) => e.code === 'forbidden')
  const nowhere = await install.start(ana, { key: 'test-wizard' })
  await assert.rejects(() => install.set(ana, { installId: nowhere.installId, patch: { where: { projectId: theirs } } }), (e) => e.code === 'forbidden')
  await assert.rejects(() => install.set(ana, { installId: nowhere.installId, patch: { where: { projectId: 'p999' } } }), (e) => e.code === 'not_found')
  w.projects.share(theirs, 'ana', 'editor')
  const there = await install.start(ana, { key: 'test-wizard', projectId: theirs })
  assert.equal(there.where.projectId, theirs)
  const shown = await install.preview(ana, { installId: there.installId })
  assert.equal(shown.projectId, theirs, 'no new project')
})

test('a webhook recipe: no Connect, and its signed address once at Turn on', async () => {
  const { install, ana } = setup({ connected: {} })
  const view = await install.start(ana, { key: 'test-hooked' })
  assert.deepEqual(view.plan.map((s) => s.id), ['where', 'options', 'sync', 'preview', 'turnOn'])
  await install.preview(ana, { installId: view.installId })
  const on = await install.turnOn(ana, { installId: view.installId })
  assert.ok(on.hook?.secret, 'the secret, shown once')
  const again = await install.get(ana, { installId: view.installId })
  assert.equal(again.hook, undefined, 'never again')
})

test('a library item installs through its own fork, with its preset; pick chooses one first', async () => {
  const { install, ana, forks, w } = setup()
  const item = await install.start(ana, { key: 'item1' })
  assert.equal(item.recipe.id, 'test-wizard')
  assert.deepEqual(item.options, { depth: 3, tidy: true }, 'its preset, then the wizard presets')
  const shown = await install.preview(ana, { installId: item.installId })
  assert.deepEqual(forks, ['item1'])
  const draft = await w.store.instances.findOne({ _id: shown.instanceId })
  assert.equal(draft.libraryItemId, 'item1')
  assert.equal(draft.config.depth, 3, 'the item\'s preset stays')
  await assert.rejects(() => install.start(ana, { key: 'nothing-here' }), (e) => e.code === 'unknown_recipe')
  const pick = await install.start(ana, { key: 'pick' })
  assert.deepEqual(pick.plan.map((s) => s.id), ['pick', 'where', 'preview', 'turnOn'])
  const picked = await install.set(ana, { installId: pick.installId, patch: { recipe: 'test-wizard' } })
  assert.equal(picked.plan[0].id, 'pick')
  assert.equal(picked.plan[0].done, true)
  assert.equal(picked.recipe.id, 'test-wizard')
  await assert.rejects(() => install.set(ana, { installId: item.installId, patch: { recipe: 'test-hooked' } }), (e) => e.code === 'invalid_request')
})

test('Finish setting up: a draft gets its own setup once, at the step it waits on', async () => {
  const { w, install, ana, bo } = setup()
  const drive = w.projects.addDrive({ ownerId: 'ana' })
  w.projects.share(drive, 'bo', 'editor')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'test-wizard', config: {}, partial: true })
  const first = await install.start(ana, { instanceId: recipe.instanceId })
  assert.equal(first.instanceId, recipe.instanceId)
  assert.equal(first.where.locked, true)
  const second = await install.start(ana, { instanceId: recipe.instanceId })
  assert.equal(second.installId, first.installId, 'the same setup')
  await assert.rejects(() => install.start(bo, { instanceId: recipe.instanceId }), (e) => e.code === 'not_owner')
})

test('recipes off refuses up front; a guest is asked to make an account', async () => {
  const { w, install, ana } = setup({ guests: ['gus'] })
  const view = await install.start(ana, { key: 'test-wizard' })
  w.state.installEnabled = false
  for (const call of [() => install.start(ana, { key: 'test-wizard' }), () => install.get(ana, { installId: view.installId }), () => install.set(ana, { installId: view.installId, patch: {} }), () => install.preview(ana, { installId: view.installId }), () => install.turnOn(ana, { installId: view.installId })]) {
    await assert.rejects(call, (e) => e.code === 'recipes_off')
  }
  w.state.installEnabled = true
  await assert.rejects(() => install.start(w.person('gus'), { key: 'test-wizard' }), (e) => e.code === 'sign_in_needed')
  await assert.rejects(() => install.start(w.agent('ana'), { key: 'test-wizard' }), (e) => e.code === 'session_required')
})

// Restated 2026-12-07 (owner: an empty "Living architecture: code" left in the sidebar by a setup never turned
// on): the project the preview made goes with its draft when the setup is left; a draft in a project the person
// chose still stays there to finish later.
test('abandon (Cancel) forgets the setup and takes the project its preview made, with its draft; a chosen project keeps its draft', async () => {
  const { w, install, ana, starters } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  const shown = await install.preview(ana, { installId })
  assert.ok(starters.has(shown.projectId), 'the project the preview made is a starter')
  const out = await install.abandon(ana, { installId })
  assert.deepEqual(out, { abandoned: true, discarded: true, instanceId: null, projectId: null })
  await assert.rejects(() => install.get(ana, { installId }), (e) => e.code === 'not_found')
  assert.equal(await w.projects.api.get(shown.projectId), null, 'no empty project left behind')
  assert.equal(await w.store.instances.findOne({ _id: shown.instanceId }), null, 'nor its draft')

  const mine = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const chosen = await install.start(ana, { key: 'test-wizard', projectId: mine })
  const there = await install.preview(ana, { installId: chosen.installId })
  const left = await install.abandon(ana, { installId: chosen.installId })
  assert.deepEqual(left, { abandoned: true, discarded: false, instanceId: there.instanceId, projectId: mine })
  assert.equal((await w.store.instances.findOne({ _id: there.instanceId })).state, 'draft', 'Finish setting up, later')
  assert.ok(await w.projects.api.get(mine))
})

test('no stray projects: Turn on keeps the project it made; one gone before Turn on is made again at the preview', async () => {
  const { w, install, ana, made, starters } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  const shown = await install.preview(ana, { installId: first.installId })
  // swept after a day untouched (or deleted): the setup makes its project and draft again
  await w.service.onProjectDeleted(shown.projectId)
  await w.projects.deleteDrive(shown.projectId)
  starters.delete(shown.projectId)
  const again = await install.preview(ana, { installId: first.installId })
  assert.equal(made.length, 2)
  assert.notEqual(again.projectId, shown.projectId)
  assert.ok(await w.projects.api.get(again.projectId))
  assert.ok(await w.store.instances.findOne({ _id: again.instanceId }))
  const on = await install.turnOn(ana, { installId: first.installId })
  assert.equal(on.on, true)
  assert.equal(starters.has(again.projectId), false, 'turned on: the project is the person\'s, listed and never swept')
  // and leaving the setup after Turn on never takes it
  const left = await install.abandon(ana, { installId: first.installId })
  assert.equal(left.discarded, false)
  assert.ok(await w.projects.api.get(again.projectId))
})

test('no stray projects: a second setup of a recipe already on for the same repository offers that project; another repository gets a distinguishing name', async () => {
  const { w, install, ana, made } = setup({ repos: ['acme/api'] })
  const first = await install.start(ana, { key: 'test-wizard' })
  await install.preview(ana, { installId: first.installId })
  const on = await install.turnOn(ana, { installId: first.installId })
  assert.equal((await w.projects.api.get(on.projectId)).name, 'Test wizard')
  // the same repository again: refused with the project to open, nothing made
  const second = await install.start(ana, { key: 'test-wizard' })
  await assert.rejects(() => install.preview(ana, { installId: second.installId }), (e) => e.status === 409 && e.code === 'already_installed'
    && e.message === 'You already have Test wizard for acme/api. Open it, or choose another repository.'
    && e.details?.projectId === on.projectId && e.details?.action === 'open-project' && e.details?.path === `/projects/${on.projectId}`)
  assert.equal(made.length, 1, 'no second project')
  // another repository: its own project, named for the repository, never a second "Test wizard"
  await install.set(ana, { installId: second.installId, patch: { picks: { repos: ['acme/web'] } } })
  const other = await install.preview(ana, { installId: second.installId })
  assert.equal(made.length, 2)
  assert.equal((await w.projects.api.get(other.projectId)).name, 'Test wizard · acme/web')
  // a third, for yet another repository, after a project already took that name too: a number, never the same name
  await install.turnOn(ana, { installId: second.installId })
  const third = await install.start(ana, { key: 'test-wizard' })
  await install.set(ana, { installId: third.installId, patch: { picks: { repos: ['acme/web'] }, where: { newName: 'Test wizard · acme/web' } } })
  await assert.rejects(() => install.preview(ana, { installId: third.installId }), (e) => e.code === 'already_installed', 'acme/web is on already: offered')
  const fourth = await install.start(ana, { key: 'test-wizard' })
  await install.set(ana, { installId: fourth.installId, patch: { picks: { repos: ['acme/docs'] }, where: { newName: 'Test wizard' } } })
  const docs = await install.preview(ana, { installId: fourth.installId })
  assert.equal((await w.projects.api.get(docs.projectId)).name, 'Test wizard · acme/docs')
  const fifth = await install.start(ana, { key: 'test-wizard' })
  await install.set(ana, { installId: fifth.installId, patch: { picks: { repos: ['acme/ops'] }, where: { newName: 'Test wizard · acme/docs' } } })
  const ops = await install.preview(ana, { installId: fifth.installId })
  assert.equal((await w.projects.api.get(ops.projectId)).name, 'Test wizard · acme/docs · acme/ops')
})

test('no stray projects: an earlier draft project is used again when it holds only that draft and the companions its settings made', async () => {
  const { w, install, ana, made } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  const one = await install.preview(ana, { installId: first.installId })
  // Living architecture: code makes Diagrams as code companions beside its draft (service.mjs companionOf)
  await w.store.instances.insertOne({ _id: 'companion1', recipeId: 'test-hooked', projectId: one.projectId, ownerId: 'ana', name: 'Companion', state: 'draft', companionOf: one.instanceId, config: {}, triggers: [], created: new Date(), rev: 0 })
  const second = await install.start(ana, { key: 'test-wizard' })
  const two = await install.preview(ana, { installId: second.installId })
  assert.equal(made.length, 1, 'no second empty project for the same recipe')
  assert.equal(two.projectId, one.projectId)
})

test('a vendor\'s return: the wizard\'s address only for the setup\'s own person', async () => {
  const { install, ana } = setup()
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  assert.equal(await install.backFor({ installId, userId: 'ana' }), `/recipes/install/test-wizard?i=${installId}`)
  assert.equal(await install.backFor({ installId, userId: 'bo' }), null)
  assert.equal(await install.backFor({ installId: 'x', userId: 'ana' }), null)
  assert.equal(await install.backFor(null), null)
  // Slack's and Linear's Connect ask through install-return.mjs
  setInstallReturn((principal, id) => install.returnTo(principal, id))
  try {
    assert.equal(await installReturn(ana, installId), `/recipes/install/test-wizard?i=${installId}`)
    assert.equal(await installReturn({ kind: 'person', userId: 'bo' }, installId), null)
    assert.equal(await installReturn(ana, '../../evil'), null)
  } finally {
    setInstallReturn(null)
  }
  assert.equal(await installReturn(ana, installId), null, 'nothing answers before recipes start')
})

test('Diagrams as code starts after the first saved build, whether saved directly (wizard, auto) or kept', async () => {
  const { companionReady } = await import('../enterprise/server/recipes/companions.mjs')
  const followed = [{ shareId: 's1' }]
  assert.equal(companionReady({ state: 'active', applyMode: 'auto', firstRunKept: true, firstRun: 'save' }, followed), true, 'turned on in the wizard with auto: after its first run made slates')
  assert.equal(companionReady({ state: 'active', applyMode: 'auto', firstRunKept: true }, []), false, 'no slates yet: nothing to follow')
  assert.equal(companionReady({ state: 'active', applyMode: 'suggest', firstRunKept: false }, followed), false, 'suggesting: waits for the first keep')
  assert.equal(companionReady({ state: 'active', applyMode: 'suggest', firstRunKept: true }, followed), true)
})

test('sizes and counts: a person keeps at most 20 setups in progress, a spec and its picks are capped', async () => {
  const { w, install, ana } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  for (let k = 1; k < MAX_OPEN_INSTALLS + 3; k += 1) {
    w.advance(1000)
    await install.start(ana, { key: 'test-wizard' })
  }
  assert.equal(await w.store.installs.countDocuments({ userId: 'ana' }), MAX_OPEN_INSTALLS)
  await assert.rejects(() => install.get(ana, { installId: first.installId }), (e) => e.code === 'not_found', 'the oldest is forgotten')
  await assert.rejects(() => install.start(ana, { key: 'new', spec: { name: 'x'.repeat(30000) } }), (e) => e.code === 'bad_spec')
  const { installId } = await install.start(ana, { key: 'test-wizard' })
  await assert.rejects(() => install.set(ana, { installId, patch: { picks: { repos: Array.from({ length: 40 }, () => ({ note: 'x'.repeat(250) })) } } }), (e) => e.code === 'bad_config')
  const fine = await install.set(ana, { installId, patch: { picks: { repos: ['acme/api'] } } })
  assert.deepEqual(fine.picks, { repos: ['acme/api'] })
})

test('options are seen once: start waits on them, and sending them (or the updates switch) goes on to the preview', async () => {
  const { install, ana } = setup()
  const view = await install.start(ana, { key: 'test-wizard' })
  assert.equal(view.plan.find((s) => s.id === 'options').done, false)
  const next = await install.set(ana, { installId: view.installId, patch: { updates: false } })
  assert.equal(next.plan.find((s) => s.id === 'options').done, true)
  assert.equal(next.step, 'sync', 'then Sync to GitHub (2026-12-06)')
  assert.equal((await install.set(ana, { installId: view.installId, patch: { syncSeen: true } })).step, 'preview')
  assert.equal(next.updates, false)
})

test('a recipe drafted in chat brings what it already picked: only its picks are kept', async () => {
  const { install, ana } = setup({ custom: wizard, repos: ['a/1', 'a/2', 'a/3', 'a/4'] })
  const spec = { schema: 'slatebox.recipe/1', engine: 'custom', name: 'Chat drafted' }
  const view = await install.start(ana, { key: 'new', spec, config: { repos: ['a/2'], tidy: false, depth: 4, stray: 'x' } })
  assert.deepEqual(view.picks, { repos: ['a/2'] }, 'its pick comes along; settings and strays do not')
  assert.notEqual(view.step, 'choose', 'not asked again')
  const bare = await install.start(ana, { key: 'new', spec })
  assert.deepEqual(bare.picks, {}, 'four repositories: nothing ticked for it')
  assert.equal(bare.step, 'choose')
})

test('an account deleted takes its setups in progress with it, and only its own', async () => {
  const { w, install, ana, bo } = setup()
  await install.start(ana, { key: 'test-wizard' })
  await install.start(ana, { key: 'test-hooked' })
  const kept = await install.start(bo, { key: 'test-wizard' })
  assert.equal(await install.forgetPerson('ana'), 2)
  assert.equal(await w.store.installs.countDocuments({ userId: 'ana' }), 0)
  assert.equal((await install.get(bo, { installId: kept.installId })).installId, kept.installId)
  assert.equal(await install.forgetPerson(''), 0)
  const { readFileSync } = await import('node:fs')
  assert.match(readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8'), /addRemovalHooks\(\{ accountRemoved: \(userId\) => install\.forgetPerson\(userId\) \}\)/, 'wired to users.delete and member removal')
})

// DOGFOOD 2026-12-06: each visit to the wizard that reached Preview made one more empty project with a draft in it
test('a second setup of the same recipe uses the earlier empty draft project again; a project with slates, or a chosen one, does not', async () => {
  const { w, install, ana, made } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  const one = await install.preview(ana, { installId: first.installId })
  assert.equal(made.length, 1)
  // the wizard opened again (a new setup), up to its preview: the same project and draft, the earlier setup gone
  const second = await install.start(ana, { key: 'test-wizard' })
  assert.deepEqual(made, [one.projectId], 'opening the wizard again makes nothing')
  const two = await install.preview(ana, { installId: second.installId })
  assert.equal(made.length, 1, 'no second project')
  assert.equal(two.projectId, one.projectId)
  assert.equal(two.instanceId, one.instanceId, 'no second draft')
  assert.equal(await w.store.instances.countDocuments({ ownerId: 'ana' }), 1)
  assert.equal(await w.store.installs.findOne({ _id: first.installId }), null, 'one setup per draft')
  // a slate added to that project: it is the person's now, a third setup makes its own
  await w.projects.api.createSlate('ana', one.projectId, { name: 'Mine', source: 'create' })
  const third = await install.start(ana, { key: 'test-wizard' })
  const three = await install.preview(ana, { installId: third.installId })
  assert.equal(made.length, 2)
  assert.notEqual(three.projectId, one.projectId)
})

test('no stray projects: a setup left open past the sweep says to preview again at Turn on, then turns on', async () => {
  const { w, install, ana, made, starters } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  const shown = await install.preview(ana, { installId: first.installId })
  // a day later the sweep took the untouched project and its draft
  await w.service.onProjectDeleted(shown.projectId)
  await w.projects.deleteDrive(shown.projectId)
  starters.delete(shown.projectId)
  await assert.rejects(install.turnOn(ana, { installId: first.installId }), (e) => e.code === 'preview_first' && /preview again/.test(e.message))
  const again = await install.preview(ana, { installId: first.installId })
  assert.equal(made.length, 2)
  const on = await install.turnOn(ana, { installId: first.installId })
  assert.equal(on.on, true)
  assert.equal(on.projectId, again.projectId)
})

test('no stray projects: a project lookup that fails is an error, never a second project', async () => {
  const { install, ana, made, flags } = setup()
  const first = await install.start(ana, { key: 'test-wizard' })
  const shown = await install.preview(ana, { installId: first.installId })
  flags.roleDown = true
  await assert.rejects(install.preview(ana, { installId: first.installId }), /db down/)
  await assert.rejects(install.turnOn(ana, { installId: first.installId }), /db down/)
  flags.roleDown = false
  assert.equal(made.length, 1, 'no second project')
  const on = await install.turnOn(ana, { installId: first.installId })
  assert.equal(on.projectId, shown.projectId, 'the setup still holds its project')
})

test('Sync to GitHub: a yes to a public repository is for the clouds ticked then; another cloud asks that step again', async () => {
  const infra = { manifest: manifestFor('github-infrastructure'), run: async () => ({ desired: { slates: [] }, summary: 'drawn' }) }
  const repoCheck = async () => ({ installed: true, installationId: '42', canRead: true, canWrite: true, private: false, defaultBranch: 'main', branchExists: false, branchProtected: false })
  const begin = async (picks) => {
    const t = setup({ connected: { github: true, clouds: true }, more: [infra], repoCheck, repos: ['acme/api'] })
    const { installId } = await t.install.start(t.ana, { key: 'github-infrastructure' })
    const set = (patch) => t.install.set(t.ana, { installId, patch })
    await set({ picks, options: {}, updates: true })
    const repoSync = { on: true, repo: 'acme/api' }
    const shown = await set({ repoSync })
    if (picks.live) {
      const asked = await set({ repoSync, confirmPublic: true })
      assert.deepEqual([Boolean(asked.confirmPublic), asked.step], [false, 'sync'], 'a page that does not say which clouds it showed is asked again')
    }
    await set({ repoSync, confirmPublic: true, ...(shown.confirmSaid && { confirmSaid: shown.confirmSaid }) })
    return { ...t, installId, set }
  }
  const yes = async (t) => (await t.w.store.instances.findOne({ recipeId: 'github-infrastructure' })).repoSync?.confirmedPublic
  // the clouds stay as they were: the yes stands, with their names
  const same = await begin({ repos: ['acme/api'], live: [{ provider: 'digitalocean' }] })
  await same.install.preview(same.ana, { installId: same.installId })
  await same.install.turnOn(same.ana, { installId: same.installId })
  assert.deepEqual((await yes(same)).clouds, ['digitalocean'])
  // one more in the wizard: the step comes again
  const more = await begin({ repos: ['acme/api'] })
  const back = await more.set({ picks: { live: [{ provider: 'digitalocean' }] } })
  assert.equal(back.step, 'sync')
  assert.equal((await more.w.store.installs.findOne({ _id: more.installId })).confirmPublic, false)
  // one more in the draft's own Settings, after the preview: Turn on says it has to be confirmed
  const late = await begin({ repos: ['acme/api'] })
  await late.install.preview(late.ana, { installId: late.installId })
  const { _id, config } = await late.w.store.instances.findOne({ recipeId: 'github-infrastructure' })
  await late.w.service.update(late.ana, _id, { config: { ...config, live: [{ provider: 'digitalocean' }] } })
  await late.install.turnOn(late.ana, { installId: late.installId })
  assert.equal(await yes(late), undefined)
  assert.equal((await late.w.store.installs.findOne({ _id: late.installId })).repoSyncError.code, 'confirm_public')
})

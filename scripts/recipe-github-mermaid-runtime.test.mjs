// Diagrams as code (G3) switched on, end to end through the real recipes runtime (queue, scheduler,
// runner, permissions, webhooks, the slate save listener; scripts/fakes/recipe-world.mjs) and the
// real GitHub vendor (App installation tokens, the signed webhook route) over the recorded GitHub
// (scripts/fakes/github-api.mjs) and the sample monorepo of scripts/recipe-github-runtime.test.mjs:
//   a person's own slate put in the sync map; without the permission an approval card and the .mmd
//   to download, and no write to GitHub
//   Save to repo now: one commit on slatebox/architecture and one pull request, at once
//   editing the slate: one commit after the (test) quiet time from the slate's last save, with a
//   minimal diff; saves coalesce; the recipe's own saves never count
//   moving a note: a run, and no commit
//   our merged pull request: nothing; a merged edit to the file: the slate updated in place
//   the same label changed on the canvas and in the file: the canvas wins, a conflict note, a line in
//   the pull request
//   Living architecture changing a mapped slate: a recipe_event run, at once, that exports it
//   mermaid.sync.* reach an outbound webhook, signed, for developers
//   Living architecture's "Keep the diagrams in the repo too": one Diagrams as code per repository,
//   following its slates by role, on once its first diagrams are kept, off with the switch
//   a recipe built from words opening a pull request with its diagram: its own slatebox/ branch, its one file
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-mermaid-runtime.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import INDEX from '../enterprise/recipes/project-index/index.mjs'
import G3 from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { githubSignature } from '../enterprise/server/recipes/vendors/github/verify.mjs'
import { verifySignature } from '../enterprise/server/recipes/webhooks/sign.mjs'
import { createSlateSaveListener } from '../enterprise/server/recipes/slate-saves.mjs'
import { createRecipeQueue, createScheduler } from '../enterprise/server/recipes/queue.mjs'
import { createSight, slatesNamed, withoutSlates } from '../enterprise/server/recipes/sight.mjs'
import { createRecipeStore } from '../enterprise/server/recipes/store.mjs'
import { checkTriggers, watchSlatesFor } from '../enterprise/server/recipes/service.mjs'
import { defaultTriggers, validateManifest } from '../enterprise/common/recipes/manifest.mjs'
import { CATALOG } from '../enterprise/common/recipes/catalog.mjs'
import {
  configFields, downloadName, grantsOf, permissionRows, syncPaths, syncedChip, syncedLine, syncedState, triggerWords, withoutEmptyMaps,
} from '../enterprise/client/recipes/recipesModel.mjs'
import { triggersFor } from '../enterprise/common/recipes/install-plan.mjs'
import { defaultName } from '../enterprise/server/recipes/service.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { diagramPlans, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { createFakeGithub, linkPerson } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { companionScope, followedFor } from '../enterprise/server/recipes/companions.mjs'
import { manifestForSpec } from '../enterprise/recipes/custom/compile.mjs'
import { diagramFile } from '../enterprise/recipes/custom/run.mjs'
import { checkHardLimits } from '../enterprise/server/recipes/vendors/github/perform.mjs'
import { coveredTarget, scopeCovers } from '../enterprise/server/recipes/permissions.mjs'
import { specBranch, validateSpec } from '../web/app/imports/api/common/recipe-spec.mjs'

const APP_SECRET = 'whsec_github_app_test'
const FILE = 'docs/architecture/checkout.mmd'
const BRANCH = 'slatebox/architecture'
const QUIET = 60_000 // the test's quiet time after a save (10 minutes in the manifest)

function githubWorld(clock) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: clock })
  const root = github.addRepo(REPO, { files: FILES })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: APP_SECRET }
  const later = []
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: clock, origin: () => 'https://app.test', later: (fn) => later.push(fn),
  })
  return { github, root, vendor, later }
}

function delivery(event, body, id) {
  const raw = Buffer.from(JSON.stringify(body))
  const req = { headers: { 'x-github-event': event, 'x-github-delivery': id, 'x-hub-signature-256': githubSignature(APP_SECRET, raw) }, rawBody: raw }
  const res = { statusCode: 0, status(code) { this.statusCode = code; return this }, end() { return this }, setHeader() {} }
  return { req, res }
}

const why = (outcome) => JSON.stringify({ state: outcome?.state, error: outcome?.error || outcome?.run?.error || null, log: outcome?.run?.log || null })

function setup() {
  let at = Date.UTC(2026, 10, 27, 12)
  const gh = githubWorld(() => at)
  const w = createRecipeWorld({ recipes: [G1, G3, INDEX], realVendors: { github: gh.vendor }, now: at, saveLimits: { cacheMs: 30_000, throttleMs: 5_000, cacheSize: 100 } })
  const tick = (ms) => { at += ms; w.advance(ms) }
  const repo = () => gh.github.repos.get(REPO)
  const branchFile = (path = FILE) => repo().commits.get(repo().branches.get(BRANCH))?.files.get(path) ?? null
  const mainFile = (path = FILE) => repo().commits.get(repo().branches.get('main')).files.get(path) ?? null
  const branchCommits = () => {
    const out = []
    for (let sha = repo().branches.get(BRANCH); sha && sha !== repo().branches.get('main') && repo().commits.get(sha); sha = repo().commits.get(sha).parents[0]) {
      out.push(repo().commits.get(sha))
      if (out.length > 50) break
    }
    return out
  }
  // The App's webhook, as GitHub calls it: a matching recipe gets a debounced trigger.
  const route = gh.vendor.routes().find((r) => r.path === '/integrations/github/events')
  const hooks = {
    trigger: async (match, event) => {
      for (const instance of await w.store.instances.find({ ...gh.vendor.matchInstances(match), state: 'active' }).toArray()) {
        const spec = instance.triggers.find((t) => t.kind === 'vendor' && t.event === event.event)
        if (spec) await w.queue.trigger(instance._id, event, { debounceMs: spec.debounceMs })
      }
    },
  }
  let deliveries = 0
  async function push(changes, message) {
    const before = repo().branches.get('main')
    const after = gh.github.commit(REPO, { changes, message })
    const body = { ref: 'refs/heads/main', before, after, repository: { full_name: REPO, default_branch: 'main' }, installation: { id: 42 }, commits: [{ id: after, message, modified: Object.keys(changes) }] }
    const sent = delivery('push', body, `d-${++deliveries}`)
    await route.handler(sent.req, sent.res, hooks)
    for (const fn of gh.later.splice(0)) await fn()
    assert.equal(sent.res.statusCode, 202)
    return after
  }
  return { w, gh, tick, repo, branchFile, mainFile, branchCommits, push, now: () => at }
}

/** A person's slate in the project, drawn as people draw (the engine's own plans), saved as theirs. */
async function personSlate(w, drive) {
  const made = await w.projects.api.createSlate('ana', drive, { name: 'Checkout flow' })
  const drawn = diagramPlans(parseMermaid('flowchart LR\n  web["Web"]\n  api["Checkout API"]\n  pay(["Payments"])\n  web --> api\n  api -->|"charge"| pay'), { origin: { x: 0, y: 0 } })
  for (const plan of drawn.plans) w.slates.personEdit(made.slateId, plan.operations, 'ana')
  await w.slates.settle()
  return made
}

const geometry = (w, slateId) => Object.fromEntries(w.slates.notesOf(slateId).map((n) => [n.id, [n.x, n.y]]))
const instanceOf = (w, id) => w.store.instances.findOne({ _id: id })
const SCOPE = { repos: [REPO], branchPrefix: 'slatebox/', paths: ['docs/architecture/**'] }
const TRIGGERS = [{ kind: 'vendor', event: 'github.push' }, { kind: 'slate_saved', debounceMs: QUIET }, { kind: 'recipe_event', event: 'architecture.updated' }, { kind: 'manual' }]

test('Diagrams as code, on: card without the permission, Save now, edits after the quiet time, moves, merges, a merged file edit, a conflict', async () => {
  const { w, gh, tick, branchFile, mainFile, branchCommits, push, repo } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Payments' })
  w.projects.share(drive, 'bo', 'viewer')
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const slate = await personSlate(w, drive)

  // It is offered, and a sync map names only slates of its own project.
  assert.ok((await w.service.catalog(ana)).recipes.some((r) => r.id === 'github-mermaid-sync'))
  const elsewhere = w.projects.addDrive({ ownerId: 'ana', name: 'Elsewhere' })
  const foreign = await w.projects.api.createSlate('ana', elsewhere, { name: 'Not here' })
  await assert.rejects(w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [{ shareId: foreign.shareId }] } }), { status: 400, code: 'bad_config' })
  assert.deepEqual((await w.service.pickerOptions(ana, 'github-mermaid-sync', 'slates', drive)).options.map((o) => o.value), [slate.shareId])

  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [{ shareId: slate.shareId, file: FILE }] }, triggers: TRIGGERS })
  assert.equal(recipe.name, `Sync to GitHub · ${REPO}`)
  const id = recipe.instanceId
  assert.deepEqual((await instanceOf(w, id)).watchSlates, [slate.shareId])

  // An outbound hook for developers: the mermaid.sync events, signed.
  const received = []
  w.routes.set('https://hooks.acme.example/slatebox', (init) => { received.push(init); return { status: 200 } })
  const hook = await w.service.hooksAdd(ana, { instanceId: id, direction: 'outbound', url: 'https://hooks.acme.example/slatebox', events: [] })

  // Turned on without the permission: the first run proposes the file as an approval card, writes
  // nothing to GitHub, and puts the "Synced with" note on the slate.
  const writesBefore = gh.github.writes().length
  await w.service.activate(ana, id)
  const [first] = await w.drain()
  assert.equal(first.state, 'done', why(first))
  assert.deepEqual(first.run.writes.map((x) => x.state), ['card'])
  assert.equal(gh.github.writes().length, writesBefore, 'no POST or PATCH to GitHub without the permission')
  const waiting = (await w.service.get(ana, id)).waiting
  assert.equal(waiting.length, 1)
  assert.equal(waiting[0].files[0].path, FILE)
  assert.match(waiting[0].files[0].content, new RegExp(`^%% slatebox:${slate.shareId} rev:\\d+ hash:[0-9a-f]{16}\\nflowchart LR\\n`), 'the .mmd to download')
  const head = repo().branches.get('main')
  const legend = w.slates.notesOf(slate.slateId).find((n) => /^Synced with /.test(n.text))
  assert.equal(legend?.text, `Synced with ${REPO} ${FILE} @ ${head.slice(0, 7)}`)
  await w.slates.settle()
  assert.deepEqual((await instanceOf(w, id)).slateSaves, [], 'the recipe\'s own save is not an edit to export')
  const synced = await w.service.syncedOn(ana, slate.shareId)
  assert.deepEqual(synced.synced.map((s) => [s.repo, s.path, s.commit, s.pending, s.canSave]), [[REPO, FILE, head, true, true]])
  assert.equal((await w.service.syncedOn(w.person('bo'), slate.shareId)).synced[0].canSave, false, 'a viewer sees the line, not the button')
  await assert.rejects(w.service.saveNow(w.person('bo'), id, { shareId: slate.shareId }), { status: 403 })

  // Ana lets it open pull requests; Save to repo now commits at once, on slatebox/architecture only.
  await w.service.grant(ana, id, { kind: 'github.pull_request', scope: SCOPE })
  await w.service.saveNow(ana, id, { shareId: slate.shareId })
  const [saved] = await w.drain()
  assert.equal(saved.state, 'done', why(saved))
  assert.equal(saved.run.trigger.reason, 'Save to repo now')
  assert.deepEqual(saved.run.writes.map((x) => x.state), ['done'])
  assert.equal(branchCommits().length, 1, 'one commit on the branch')
  assert.match(branchCommits()[0].message, new RegExp(`Slatebox-Recipe-Run: ${saved.run._id}$`))
  assert.equal(repo().branches.get('main'), head, 'main never moves')
  assert.equal(repo().pulls.size, 1)
  assert.equal([...repo().pulls.values()][0].head.ref, BRANCH)
  const unrev = (text) => text.replace(/ rev:\d+ /, ' ')
  assert.equal(unrev(branchFile()), unrev(waiting[0].files[0].content), 'what waited for approval is what went out (the header names the slate revision it read)')
  assert.deepEqual((await w.service.get(ana, id)).waiting, [], 'the card it replaced is gone')

  // A person edits the slate: a note and a line, then a second edit seconds later. One commit, after
  // the quiet time from the last save, with a 2-line diff.
  const beforeEdit = branchFile()
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.slates.settle()
  tick(20_000)
  w.slates.personEdit(slate.slateId, [{ kind: 'connect_nodes', from: { ids: ['api'] }, to: { ids: ['fraud'] }, ids: ['api->fraud'] }], 'ana')
  await w.slates.settle()
  assert.equal((await instanceOf(w, id)).slateSaves.length, 1, 'one due time per slate')
  tick(QUIET - 10_000)
  await w.scheduler.tick()
  assert.deepEqual(await w.drain(), [], 'nothing runs inside the quiet time after the last save')
  tick(10_001)
  await w.scheduler.tick()
  const edited = await w.drain()
  assert.equal(edited.length, 1, 'the saves are one run')
  assert.equal(edited[0].run.trigger.kind, 'slate_saved')
  assert.deepEqual(edited[0].run.trigger.shareIds, [slate.shareId])
  assert.equal(branchCommits().length, 2, 'one more commit')
  const was = beforeEdit.split('\n').slice(1)
  const now = branchFile().split('\n').slice(1)
  assert.deepEqual(now.filter((l) => !was.includes(l)), ['  fraud["Fraud check"]', '  api --> fraud'])
  assert.deepEqual(was.filter((l) => !now.includes(l)), [])
  assert.equal(repo().pulls.size, 1, 'the open pull request is updated, not a second one')

  // Moving notes: a run after the quiet time, and no commit.
  w.slates.personEdit(slate.slateId, [{ kind: 'update_nodes', target: { ids: ['web', 'pay'] }, changes: { x: 900, y: 400 } }], 'ana')
  await w.slates.settle()
  tick(QUIET + 1)
  await w.scheduler.tick()
  const [moved] = await w.drain()
  assert.equal(moved.run.trigger.kind, 'slate_saved')
  assert.deepEqual(moved.run.writes, [], 'a move is not a change')
  assert.equal(branchCommits().length, 2)

  // The pull request is merged: our own body comes back on a push and changes nothing.
  const merged = await push({ [FILE]: branchFile() }, `Merge pull request #1 from acme/${BRANCH}\n\nUpdate architecture diagrams`)
  gh.github.closePull(REPO, 1, true)
  tick(121_000)
  await w.scheduler.tick()
  const [own] = await w.drain()
  assert.equal(own.run.trigger.event, 'github.push')
  assert.deepEqual(own.run.writes, [])
  assert.ok(!own.run.log.some((l) => l.code === 'slate_changed'))
  assert.equal(w.slates.notesOf(slate.slateId).find((n) => /^Synced with /.test(n.text)).text, `Synced with ${REPO} ${FILE} @ ${merged.slice(0, 7)}`)

  // An engineer edits the file in a merged pull request: a label and a new line. The slate is
  // updated in place: nothing moves, the person's own note stays.
  const places = geometry(w, slate.slateId)
  const edit = mainFile().replace('"Payments"', '"Payments service"') + '  web --> pay\n'
  await push({ [FILE]: edit }, 'Merge pull request #2 from acme/docs\n\nName the payments service')
  tick(121_000)
  await w.scheduler.tick()
  const [imported] = await w.drain()
  assert.equal(imported.state, 'done', why(imported))
  const notes = w.slates.notesOf(slate.slateId)
  assert.equal(notes.find((n) => n.id === 'pay').text, 'Payments service')
  for (const [noteId, at] of Object.entries(places)) assert.deepEqual(geometry(w, slate.slateId)[noteId], at, `${noteId} did not move`)
  assert.ok(notes.some((n) => n.id === 'fraud'), 'the person-added note survives')
  const slateNow = w.projects.slates.get(slate.slateId)
  assert.ok(slateNow.nodes.find((n) => n.options.id === 'web').relationships.associations.some((a) => a.childId === 'pay'), 'the new line is drawn')
  await w.slates.settle()
  assert.deepEqual((await instanceOf(w, id)).slateSaves, [], 'the import is the recipe\'s own save: it does not loop back')

  // The same label changed on the canvas and in the file: the canvas wins, with a conflict note and
  // a line in the pull request.
  await push({ [FILE]: mainFile().replace('"Checkout API"', '"Orders API"') }, 'Merge pull request #3 from acme/docs\n\nRename the API')
  tick(30_000)
  w.slates.personEdit(slate.slateId, [{ kind: 'update_nodes', target: { ids: ['api'] }, changes: { text: 'Checkout gateway' } }], 'ana')
  await w.slates.settle()
  tick(91_001)
  await w.scheduler.tick()
  const drained = await w.drain()
  const conflicted = drained[0]
  assert.equal(conflicted.run.trigger.event, 'github.push', why(conflicted))
  assert.ok(drained.some((o) => o.run.trigger.kind === 'slate_saved'), 'the person\'s save ran right after it (and the conflict note below outlived that run)')
  assert.equal(w.slates.notesOf(slate.slateId).find((n) => n.id === 'api').text, 'Checkout gateway')
  assert.ok(w.slates.notesOf(slate.slateId).some((n) => /Changed in both places: “Checkout gateway” here, “Orders API” in docs\/architecture\/checkout\.mmd\. The canvas version is kept\./.test(n.text)), 'a conflict note on the slate')
  const pr = [...repo().pulls.values()].find((p) => p.state === 'open')
  assert.ok(pr, 'a new pull request for the canvas version')
  assert.match(pr.body, /Changed in both places[\s\S]*note api/)
  assert.match(branchFile(), /api\["Checkout gateway"\]/)
  tick(QUIET)
  await w.scheduler.tick()
  const after = await w.drain()
  assert.ok(after.every((o) => !o.run.writes.length), 'the person\'s save, already exported, makes no second commit')

  // Developers' hooks got the mermaid.sync events, signed.
  await w.outbound.deliverDue()
  const types = received.map((r) => JSON.parse(r.body).type)
  for (const type of ['mermaid.sync.pr_opened', 'mermaid.sync.pr_updated', 'mermaid.sync.imported', 'mermaid.sync.conflict']) assert.ok(types.includes(type), `${type} in ${types}`)
  const opened = received.map((r) => JSON.parse(r.body)).find((e) => e.type === 'mermaid.sync.pr_opened')
  assert.deepEqual([opened.data.repo, opened.data.number, opened.data.files], [REPO, 1, [FILE]])
  for (const r of received) assert.equal(verifySignature(r.headers['Slatebox-Signature'] || r.headers['slatebox-signature'], [{ plain: hook.secret }], r.body, w.clock()), true)
})

test('Living architecture changing a slate in the sync map is a recipe_event run, at once, that exports it', async () => {
  const { w, gh, tick, branchFile, push } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const { recipe: g1 } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false } })
  await w.service.activate(ana, g1.instanceId)
  const [built] = await w.drain()
  assert.equal(built.state, 'done', why(built))
  const modulesId = Object.entries((await instanceOf(w, g1.instanceId)).slateMap).find(([k]) => k.startsWith('arch-containers/'))[1]
  w.slates.keepAll(modulesId)
  tick(60_000)
  await w.service.runNow(ana, g1.instanceId)
  await w.drain()
  await w.service.update(ana, g1.instanceId, { applyMode: 'auto' })
  const modules = w.projects.slates.get(modulesId)

  const { recipe: g3 } = await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [{ shareId: modules.shareId }] }, triggers: TRIGGERS })
  await w.service.grant(ana, g3.instanceId, { kind: 'github.pull_request', scope: SCOPE })
  await w.service.activate(ana, g3.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done', why(first))
  const path = first.run.writes.length ? 'docs/architecture/' + `${modules.name}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') + '.mmd' : null
  assert.ok(path && branchFile(path), `the Containers view is a file on the branch (${path})`)
  const before = branchFile(path)

  // A push makes the worker call the api (compose): G1 updates the Containers view in place and says
  // so; G3 runs right after it (no quiet time), named after G1's run, and commits the new line.
  await push({ 'docker-compose.yml': FILES['docker-compose.yml'].replace('depends_on: [postgres, redis]', 'depends_on: [postgres, redis, api]') }, 'worker calls the api')
  tick(121_000)
  await w.scheduler.tick()
  const outcomes = await w.drain()
  const g1Run = outcomes.find((o) => o.run.instanceId === g1.instanceId)
  assert.equal(g1Run?.state, 'done', why(g1Run))
  const event = outcomes.find((o) => o.run.instanceId === g3.instanceId && o.run.trigger.kind === 'recipe_event')
  assert.ok(event, `a recipe_event run: ${JSON.stringify(outcomes.map((o) => [o.run.instanceId, o.run.trigger]))}`)
  assert.equal(event.run._id, `${g3.instanceId}:re:${g1Run.run._id}`)
  assert.deepEqual([event.run.trigger.event, event.run.trigger.from], ['architecture.updated', g1.instanceId])
  assert.notEqual(branchFile(path), before, 'the change is committed')
  // (a line says what it is for: -->|"routes requests to [HTTPS]"|)
  assert.ok(branchFile(path).split('\n').filter((l) => !before.split('\n').includes(l)).some((l) => / -->(\|[^|]*\|)? /.test(l)), 'a new line in the file')
  await w.slates.settle()
  assert.deepEqual((await instanceOf(w, g3.instanceId)).slateSaves, [], 'G1\'s saves are not a person\'s edits')
})

test('the save listener: a slate no recipe watches costs one lookup, then none; a watched one is pushed out at most once per throttle', async () => {
  const lookups = []
  const instances = {
    find: (query) => ({ toArray: async () => { lookups.push(query.watchSlates); return query.watchSlates === 'watched' ? [{ _id: 'i1', triggers: [{ kind: 'slate_saved', debounceMs: 600000 }] }] : [] } }),
  }
  const pushed = []
  const checked = []
  let at = 0
  // the queue's slateSaved: a push moves the due time out; onlyIfMissing only checks there is one
  const listener = createSlateSaveListener({ store: { instances }, queue: { slateSaved: async (id, shareId, o) => { if (o.onlyIfMissing) { checked.push(shareId); return false } pushed.push([id, shareId, o.debounceMs]); return true } }, clock: () => at })
  for (let k = 0; k < 20; k += 1) { assert.equal(await listener.slateSaved({ shareId: 'plain', actor: { kind: 'person' } }), 0); at += 1000 }
  assert.equal(lookups.filter((x) => x === 'plain').length, 1, 'cached: one query for twenty saves')
  at = 0
  for (let k = 0; k < 20; k += 1) { await listener.slateSaved({ shareId: 'watched', actor: { kind: 'person' } }); at += 1000 }
  assert.deepEqual(pushed, [['i1', 'watched', 600000], ['i1', 'watched', 600000]], 'twenty saves in twenty seconds: two pushes (15 s throttle)')
  assert.equal(checked.length, 18, 'a save inside the throttle only checks the slate still has a due time')
  assert.equal(await listener.slateSaved({ shareId: 'watched', actor: { kind: 'agent', tokenId: 'recipe:i1' } }), 0, 'a recipe\'s own save never counts')
  listener.forget(['plain'])
  await listener.slateSaved({ shareId: 'plain' })
  assert.equal(lookups.filter((x) => x === 'plain').length, 2, 'a changed sync map is read again')
})

test('saves are debounced per slate: a slate edited all along never holds back another one', async () => {
  const db = createMemoryDb()
  const store = createRecipeStore((name) => db[name])
  let at = Date.UTC(2026, 10, 27, 12)
  const queue = createRecipeQueue({ store, clock: () => at, randomId: (() => { let n = 0; return () => `r${++n}` })() })
  const scheduler = createScheduler({ store, clock: () => at, queue })
  await store.instances.insertOne({ _id: 'i1', ownerId: 'ana', projectId: 'p1', recipeId: 'github-mermaid-sync', state: 'active', rev: 0, watchSlates: ['a', 'b'], slateSaves: [], savesDueAt: null })
  await queue.slateSaved('i1', 'a', { debounceMs: 600000 })
  for (let k = 0; k < 12; k += 1) {
    at += 60000
    await queue.slateSaved('i1', 'b', { debounceMs: 600000 })
    await scheduler.tick()
  }
  const runs = await store.runs.find({}).toArray()
  assert.equal(runs.length, 1, 'a went out 10 minutes after its last save')
  assert.deepEqual([runs[0].trigger.kind, runs[0].trigger.shareIds], ['slate_saved', ['a']])
  assert.deepEqual((await store.instances.findOne({ _id: 'i1' })).slateSaves.map((s) => s.shareId), ['b'], 'b still waits for its own quiet time')
  at += 600001
  await scheduler.tick()
  const later = (await store.runs.find({}).toArray()).map((r) => r.trigger.shareIds)
  assert.deepEqual(later, [['a'], ['b']])
  assert.equal((await store.instances.findOne({ _id: 'i1' })).savesDueAt, null)
  // A paused instance takes no saves.
  await store.instances.updateOne({ _id: 'i1' }, { $set: { state: 'paused' } })
  assert.equal(await queue.slateSaved('i1', 'a', { debounceMs: 1 }), false)
})

test('the manifest: G3 validates with its slate_saved and recipe_event triggers; a recipe_event names another recipe\'s own event', () => {
  assert.equal(validateManifest(G3.manifest), null)
  assert.ok(CATALOG.some((m) => m.id === 'github-mermaid-sync'), 'offered in the gallery')
  assert.deepEqual(defaultTriggers(G3.manifest), [{ kind: 'vendor', event: 'github.push', debounceMs: 120000 }, { kind: 'slate_saved', debounceMs: 600000 }, { kind: 'recipe_event', event: 'architecture.updated' }])
  const base = { ...G3.manifest, triggers: [{ kind: 'manual' }] }
  assert.match(validateManifest({ ...base, triggers: [{ kind: 'recipe_event' }] }), /another recipe/)
  assert.match(validateManifest({ ...base, triggers: [{ kind: 'recipe_event', event: 'run.finished' }] }), /another recipe/)
  assert.match(validateManifest({ ...base, triggers: [{ kind: 'slate_saved', debounceMs: 7 * 3600e3 }] }), /debounceMs/)
  assert.deepEqual(checkTriggers(G3.manifest, [{ kind: 'slate_saved', debounceMs: 5000 }, { kind: 'recipe_event' }]), [{ kind: 'slate_saved', debounceMs: 5000 }, { kind: 'recipe_event', event: 'architecture.updated' }])
  assert.throws(() => checkTriggers(G3.manifest, [{ kind: 'recipe_event', event: 'pr.impact' }]), { code: 'bad_triggers' })
  assert.deepEqual(watchSlatesFor(G3.manifest, { maps: [{ shareId: 'a' }, { shareId: 'a' }, { shareId: 'b' }] }), ['a', 'b'])
  assert.deepEqual(watchSlatesFor(G1.manifest, { maps: [{ shareId: 'a' }] }), [], 'a recipe without save triggers watches nothing')
})

test('the setup form and the synced slate: repository, folder, slates and files, branch; the exact permission; the line on the slate', () => {
  const fields = Object.fromEntries(configFields(G3.manifest.configSchema).map((f) => [f.key, f]))
  assert.deepEqual([fields.repo.kind, fields.repo.multiple], ['repos', false])
  assert.equal(fields.maps.kind, 'slatemaps')
  assert.equal(fields.branch.default, 'slatebox/architecture')
  assert.equal(fields.folder.default, 'docs/architecture/')
  const config = { repo: 'acme/api', folder: 'docs/architecture/', maps: [{ shareId: 's1' }, { shareId: 's2', file: 'README.md' }] }
  const [row] = permissionRows(G3.manifest, config, [])
  assert.deepEqual(row.scope, { repos: ['acme/api'], branchPrefix: 'slatebox/', paths: ['docs/architecture/**', 'README.md'] })
  assert.equal(row.text, 'Open pull requests in acme/api on branches named slatebox/…, changing only docs/architecture/** and README.md')
  assert.equal(validate(G3.manifest.writes[0].scopeSchema, row.scope), null, 'the scope the form grants is one the server takes')
  assert.deepEqual(syncPaths({ maps: [] }), ['docs/architecture/**'])
  assert.equal(defaultName(G3.manifest, config), 'Sync to GitHub · acme/api', 'named for what it watches (the install wizard names it so)')
  assert.deepEqual(withoutEmptyMaps({ maps: [{ shareId: 's1' }, { shareId: '' }, {}] }).maps, [{ shareId: 's1' }])
  assert.deepEqual(triggersFor(G3.manifest, true).map((t) => t.kind), ['vendor', 'slate_saved', 'recipe_event', 'manual'], 'the install wizard\'s updates switch, on')
  // (2026-12-06: the keeper of every recipe's Sync to GitHub also runs after a recipe that syncs through it changed slates; not a default trigger)
  assert.deepEqual(G3.manifest.triggers.filter((t) => t.kind !== 'manual').map((t) => triggerWords(t)), ['On every push', 'When someone edits a synced slate (10 minutes after the last edit)', 'After Living architecture changes a synced slate', 'After another recipe changes a synced slate'])
  assert.equal(syncedLine({ repo: 'acme/api', path: 'docs/architecture/checkout.mmd', commit: '1a2b3c4d5e6f' }), 'Synced with acme/api docs/architecture/checkout.mmd @ 1a2b3c4')
  assert.equal(syncedState({ state: 'active', pending: true }), 'Changes wait in the pull request for a review.')
  assert.equal(syncedState({ state: 'active', savesDueAt: new Date(Date.now() + 5 * 60000).toISOString() }), 'Your edits go to the repository in 5 min.')
  assert.deepEqual(grantsOf({ permissions: [{ grantId: 'g1', kind: 'github.pull_request' }] }).map((g) => g._id), ['g1'])
  assert.equal(downloadName('docs/architecture/check out.mmd'), 'check-out.mmd')
})

test('the UI: Save to repo now on the card and on the synced slate, approvals with the .mmd to download, the app tells recipes of saves', () => {
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  const card = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(card, /recipesApi\.saveNow\(\{ instanceId: instance\._id \}\)/)
  assert.match(card, />Save to repo now</)
  assert.match(card, /recipesApi\.decideWrite\(\{ cardId, decision \}\)/)
  assert.match(card, /Download \{downloadName\(f\.path\)\}/)
  const synced = read('enterprise/client/recipes/SyncedWithRepo.jsx')
  assert.match(synced, /recipesApi\.syncedOn\(\{ shareId \}\)/)
  assert.match(synced, /recipesApi\.saveNow\(\{ instanceId: s\.instanceId, shareId \}\)/)
  assert.match(read('enterprise/client/index.jsx'), /api\.fill\('canvas\.recipes', CanvasRecipes\)/)
  assert.match(read('enterprise/client/recipes/ConfigForm.jsx'), /f\.kind === 'slatemaps'/)
  // the slate picker (a sync map) lists the slates of the project the wizard puts it in
  assert.match(read('enterprise/client/recipes/install/steps/Choose.jsx'), /<ConfigForm [^>]*projectId=\{view\.where\?\.projectId \|\| null\}/)
  for (const f of ['SyncedWithRepo.jsx', 'CanvasRecipes.jsx']) {
    const src = read(`enterprise/client/recipes/${f}`)
    assert.doesNotMatch(src, /\bAI\b/, f)
    assert.doesNotMatch(src, /colour|organis|behaviour|licence|favourite/i, f)
  }
  assert.match(read('web/app/server/slate-save.js'), /recipeHooks\.slateSaved\(\{ shareId: change\.slate\.shareId, actor: change\.actor \|\| null \}\)/)
})

// ---- Adversarial: storms, people's commits, revocation, scope, files ----

/** A recipe with the permission, on, its first export made (one commit, one pull request). */
async function synced(env, { maps, debounceMs = QUIET, grant = true } = {}) {
  const { w, gh } = env
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Payments' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const slate = await personSlate(w, drive)
  const triggers = TRIGGERS.map((t) => (t.kind === 'slate_saved' ? { ...t, debounceMs } : t))
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: maps ? await maps(drive, slate) : [{ shareId: slate.shareId, file: FILE }] }, triggers })
  const grantId = grant ? (await w.service.grant(ana, recipe.instanceId, { kind: 'github.pull_request', scope: SCOPE })).grantId : null
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done', why(first))
  await w.slates.settle()
  return { ana, drive, slate, id: recipe.instanceId, grantId, first }
}

test('a person\'s commit on the pull request\'s branch is never written over; once merged, their edit reaches the slate and the canvas goes out on top', async () => {
  const env = setup()
  const { w, gh, tick, branchFile, mainFile, repo, push } = env
  const { slate, id } = await synced(env)
  assert.equal(repo().pulls.size, 1)
  // A reviewer fixes a label on the branch, in the pull request.
  const theirs = branchFile().replace('"Payments"', '"Payments service"')
  gh.github.commit(REPO, { branch: BRANCH, changes: { [FILE]: theirs }, message: 'Name the payments service' })
  // Someone edits the slate: the export after the quiet time leaves the reviewer's file alone.
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.slates.settle()
  tick(QUIET + 1)
  await w.scheduler.tick()
  const [held] = await w.drain()
  assert.equal(held.state, 'done', why(held))
  assert.deepEqual(held.run.writes, [], 'nothing is written over the person\'s commit')
  assert.ok(held.run.log.some((l) => l.code === 'held_by_person'))
  assert.equal(branchFile(), theirs, 'the reviewer\'s file is as they left it')
  assert.ok(w.slates.notesOf(slate.slateId).some((n) => /^Someone changed docs\/architecture\/checkout\.mmd on slatebox\/architecture\./.test(n.text)), 'the slate says why it waits')
  // Save to repo now does not write over it either: the GitHub side holds the file.
  const writes = gh.github.writes().filter((c) => /\/git\/(commits|refs)/.test(c.path)).length
  await w.service.saveNow(w.person('ana'), id, { shareId: slate.shareId })
  const [now] = await w.drain()
  assert.equal(now.state, 'done', why(now))
  assert.deepEqual(now.run.writes.map((x) => [x.state, x.held]), [['done', [FILE]]])
  assert.equal(gh.github.writes().filter((c) => /\/git\/(commits|refs)/.test(c.path)).length, writes, 'no commit, no ref moved')
  assert.equal(branchFile(), theirs)
  assert.match([...repo().pulls.values()][0].body, /Not written, because a person changed it on this branch[\s\S]*checkout\.mmd/)

  // The pull request is merged with their edit: the slate takes it (nothing they changed is lost), the
  // canvas note goes out on top of it, and the note about waiting is gone.
  await push({ [FILE]: branchFile() }, `Merge pull request #1 from acme/${BRANCH}`)
  gh.github.closePull(REPO, 1, true)
  tick(121_000)
  await w.scheduler.tick()
  const [merged] = await w.drain()
  assert.equal(merged.state, 'done', why(merged))
  assert.equal(w.slates.notesOf(slate.slateId).find((n) => n.id === 'pay').text, 'Payments service', 'their label is on the slate')
  assert.ok(w.slates.notesOf(slate.slateId).some((n) => n.id === 'fraud'), 'the canvas note stays')
  assert.ok(!w.slates.notesOf(slate.slateId).some((n) => /^Someone changed/.test(n.text)))
  assert.deepEqual(merged.run.writes.map((x) => x.state), ['done'])
  assert.match(branchFile(), /pay\(\["Payments service"\]\)/)
  assert.match(branchFile(), /fraud\["Fraud check"\]/)
  assert.ok(mainFile().includes('Payments service'))
})

test('a file a person changed on the branch and somebody on the default branch: Save to repo now names it on the run', async () => {
  const env = setup()
  const { w, gh, branchFile, repo } = env
  const { slate, id } = await synced(env)
  const theirs = branchFile().replace('"Payments"', '"Payments service"')
  gh.github.commit(REPO, { branch: BRANCH, changes: { [FILE]: theirs }, message: 'Name the payments service' })
  gh.github.commit(REPO, { changes: { [FILE]: branchFile().replace('"Payments service"', '"Pay"') }, message: 'Name it here' })
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.service.saveNow(w.person('ana'), id, { shareId: slate.shareId })
  const [now] = await w.drain()
  assert.equal(now.state, 'done', why(now))
  assert.deepEqual(now.run.writes.map((x) => [x.state, x.held, x.stuck]), [['done', [FILE], [FILE]]])
  assert.equal(branchFile(), theirs)
  assert.deepEqual(gh.github.conflictsOf(REPO, [...repo().pulls.keys()][0]), [FILE])
})

test('commit storms: a slate people never stop editing still goes out within the hour; slates due together are one run', async () => {
  const db = createMemoryDb()
  const store = createRecipeStore((name) => db[name])
  const t0 = Date.UTC(2026, 10, 27, 12)
  let at = t0
  const queue = createRecipeQueue({ store, clock: () => at, randomId: (() => { let n = 0; return () => `r${++n}` })() })
  const scheduler = createScheduler({ store, clock: () => at, queue })
  await store.instances.insertOne({ _id: 'i1', ownerId: 'ana', projectId: 'p1', recipeId: 'github-mermaid-sync', state: 'active', rev: 0, watchSlates: ['a', 'b', 'c'], slateSaves: [], savesDueAt: null })
  // a workshop: a save every 30 s for two hours and five minutes
  for (let k = 0; k < 250; k += 1) {
    await queue.slateSaved('i1', 'a', { debounceMs: 600000 })
    await scheduler.tick()
    at += 30000
  }
  const runs = await store.runs.find({}).toArray()
  assert.equal(runs.length, 2, 'one export an hour while edits never stop')
  assert.ok(new Date(runs[0].created).getTime() - t0 <= 3600e3)
  assert.ok(new Date(runs[1].created).getTime() - new Date(runs[0].created).getTime() <= 3600e3 + 30000)
  // two slates going quiet a minute apart: one run, one commit
  at += 3 * 3600e3
  await scheduler.tick() // the workshop's last edits
  await queue.slateSaved('i1', 'b', { debounceMs: 600000 })
  at += 60000
  await queue.slateSaved('i1', 'c', { debounceMs: 600000 })
  at += 540001
  await scheduler.tick()
  const last = (await store.runs.find({}).toArray()).at(-1)
  assert.deepEqual(last.trigger.shareIds.sort(), ['b', 'c'])
  // a save the throttle skipped still gets a due time when a tick has just taken the last one
  at += 3600e3
  await queue.slateSaved('i1', 'a', { debounceMs: 600000 })
  at += 600001
  await scheduler.tick()
  assert.equal(await queue.slateSaved('i1', 'a', { debounceMs: 600000, onlyIfMissing: true }), true, 'taken by the tick: the save makes a new due time')
  assert.equal(await queue.slateSaved('i1', 'a', { debounceMs: 600000, onlyIfMissing: true }), false, 'still waiting: nothing written')
})

test('a person\'s edits export only their slate: another slate still being edited waits for its own quiet time', async () => {
  const env = setup()
  const { w, tick, branchFile } = env
  const OTHER = 'docs/architecture/other.mmd'
  const LONG = 600_000
  let second
  const { slate } = await synced(env, {
    debounceMs: LONG,
    maps: async (drive, first) => {
      second = await w.projects.api.createSlate('ana', drive, { name: 'Other flow' })
      w.slates.personEdit(second.slateId, [{ kind: 'add_nodes', count: 1, ids: ['solo'], shape: 'rectangle', text: 'Solo', x: 0, y: 0 }], 'ana')
      await w.slates.settle()
      return [{ shareId: first.shareId, file: FILE }, { shareId: second.shareId, file: OTHER }]
    },
  })
  assert.ok(branchFile(OTHER))
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.slates.settle()
  tick(300_000)
  w.slates.personEdit(second.slateId, [{ kind: 'add_nodes', count: 1, ids: ['half'], shape: 'rectangle', text: 'Half done', x: 0, y: 300 }], 'ana')
  await w.slates.settle()
  tick(300_001)
  await w.scheduler.tick()
  const [one] = await w.drain()
  assert.deepEqual(one.run.trigger.shareIds, [slate.shareId])
  assert.match(branchFile(), /Fraud check/)
  assert.doesNotMatch(branchFile(OTHER), /Half done/, 'the other slate is not exported mid-edit')
  tick(300_000)
  await w.scheduler.tick()
  const [two] = await w.drain()
  assert.deepEqual(two.run.trigger.shareIds, [second.shareId])
  assert.match(branchFile(OTHER), /Half done/)
})

test('the permission revoked while an edit waits: nothing is written, the waiting export is dropped', async () => {
  const env = setup()
  const { w, gh, tick } = env
  const { slate, id, grantId, ana } = await synced(env)
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.slates.settle()
  assert.equal((await instanceOf(w, id)).slateSaves.length, 1)
  tick(QUIET / 2)
  const before = gh.github.writes().length
  await w.service.revoke(ana, grantId)
  const stopped = await instanceOf(w, id)
  assert.equal(stopped.state, 'paused')
  assert.deepEqual(stopped.slateSaves, [])
  w.slates.personEdit(slate.slateId, [{ kind: 'update_nodes', target: { ids: ['fraud'] }, changes: { text: 'Fraud checks' } }], 'ana')
  await w.slates.settle()
  tick(QUIET * 2)
  await w.scheduler.tick()
  assert.deepEqual(await w.drain(), [])
  await assert.rejects(w.service.saveNow(ana, id, { shareId: slate.shareId }), { code: 'recipe_not_on' })
  assert.equal(gh.github.writes().length, before, 'no write to GitHub after the permission is gone')
})

test('a declined change stays declined, whatever run asks, until what would be written is another', async () => {
  const env = setup()
  const { w, gh, tick, push } = env
  const { slate, id, ana } = await synced(env, { grant: false })
  const waiting = async () => (await w.service.get(ana, id)).waiting
  const again = async () => { tick(60_000); await w.service.runNow(ana, id); const [done] = await w.drain(); assert.equal(done.state, 'done', why(done)); return done.run }
  const add = (note, text) => w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: [note], shape: 'rectangle', text, x: 0, y: 600 }], 'ana')
  const writesBefore = gh.github.writes().length
  const [card] = await waiting()
  await w.service.decideWrite(ana, card.cardId, 'decline')
  // the next run has an id of its own and has read the file at a newer commit: what it would write is the same
  await push({ 'README.md': '# Acme\n' }, 'Docs')
  const run = await again()
  assert.deepEqual(await waiting(), [])
  assert.deepEqual(run.writes.map((x) => x.state), ['declined'], 'the run does not say that it waits for an approval')
  // the recipe's own line on the slate raises the slate's revision, which the file's first line names: the diagram is the same
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['aside'], shape: 'rectangle', text: 'x', x: 0, y: 900 }], 'ana')
  w.slates.personEdit(slate.slateId, [{ kind: 'delete_nodes', target: { ids: ['aside'] } }], 'ana')
  await again()
  assert.deepEqual(await waiting(), [])
  // another drawing is another change: it asks, and a newer one takes its place while it waits
  add('fraud', 'Fraud check')
  await again()
  assert.match((await waiting())[0].files[0].content, /Fraud check/)
  add('tax', 'Tax rules')
  await again()
  const [newer] = await waiting()
  assert.match(newer.files[0].content, /Tax rules/)
  // the one it held when it was declined is the one that stays declined
  await w.service.decideWrite(ana, newer.cardId, 'decline')
  await again()
  assert.deepEqual(await waiting(), [])
  // as the database gives it back: a key that holds nothing is null there
  await w.store.cards.updateOne({ _id: newer.cardId }, { $set: { 'body.sync': null } })
  await again()
  assert.deepEqual(await waiting(), [])
  assert.equal(gh.github.writes().length, writesBefore)
  // a person who asks for it by name gets it back
  await w.service.saveNow(ana, id, { shareId: slate.shareId })
  await w.drain()
  assert.equal((await waiting()).length, 1)
})

test('a slate whose first drawing waits as suggestions: no empty file is offered, and the recipe says what it waits for', async () => {
  for (const file of [FILE, 'docs/architecture/checkout.drawio']) {
    const env = setup()
    const { w, tick } = env
    let blank
    const { id, ana } = await synced(env, { grant: false, maps: async (drive) => {
      blank = await w.projects.api.createSlate('ana', drive, { name: 'Payments' })
      const [drawn] = diagramPlans(parseMermaid('flowchart LR\n  web["Web"]\n  api["Checkout API"]'), { origin: { x: 0, y: 0 } }).plans
      await w.slates.adapter.apply({ userId: 'ana', tokenId: 'somebody', agent: { name: 'Agent' } }, blank.slateId, drawn, 0)
      return [{ shareId: blank.shareId, file }]
    } })
    const waiting = async () => (await w.service.get(ana, id)).waiting
    const said = async () => { tick(60_000); await w.service.runNow(ana, id); const [done] = await w.drain(); await w.slates.settle(); return done.run.log.find((l) => l.code === 'empty_slate')?.msg }
    assert.deepEqual(await waiting(), [], file)
    assert.equal(await said(), `Payments: its drawing waits as suggestions. Keep it, and ${file} follows.`)
    assert.deepEqual(await waiting(), [], file)
    // on the slate too: not that it is in step with a file that is not there
    const notes = () => w.slates.notesOf(blank.slateId).map((n) => n.text)
    assert.deepEqual(notes(), [`Waits for the drawing on this slate: keep the suggestions, and ${REPO} ${file} follows.`])
    const chip = async () => (await w.service.syncedOn(ana, blank.shareId)).synced
    assert.deepEqual([syncedLine((await chip())[0]), syncedChip(await chip()), syncedState((await chip())[0])], [`Not saved to ${REPO} ${file} yet`, `Not saved yet: ${file.split('/').pop()}`, 'Nothing is drawn here yet. Once you keep a drawing on this slate, its file follows.'])
    w.slates.keepAll(blank.slateId, 'ana')
    await w.slates.settle()
    assert.equal(await said(), undefined)
    assert.match((await waiting())[0].files[0].content, /Checkout API/)
    assert.match(syncedLine((await chip())[0]), /^Synced with /)
    assert.ok(!notes().some((text) => /^Waits for/.test(text)) && notes().some((text) => /^(Synced with|Saved to) /.test(text)), file)
  }
})

test('two slates wait on one card and one is saved again: the card keeps both, and once allowed both are written as they are then', async () => {
  for (const other of ['docs/architecture/refunds.mmd', 'docs/architecture/refunds.drawio']) {
    const env = setup()
    const { w, gh, tick } = env
    let second
    const refund = (text) => w.slates.personEdit(second.slateId, [{ kind: 'add_nodes', count: 1, ids: [text === 'Refund desk' ? 'refund' : 'office'], shape: 'rectangle', text, x: 0, y: 0 }], 'ana')
    const { slate, id, ana } = await synced(env, { grant: false, maps: async (drive, mine) => {
      second = await w.projects.api.createSlate('ana', drive, { name: 'Refunds' })
      refund('Refund desk')
      return [{ shareId: mine.shareId, file: FILE }, { shareId: second.shareId, file: other }]
    } })
    const card = async () => (await w.service.get(ana, id)).waiting[0]
    const saved = async (text) => {
      w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: [text.toLowerCase()], shape: 'rectangle', text, x: 0, y: 600 }], 'ana')
      await w.slates.settle()
      tick(QUIET + 1)
      await w.scheduler.tick()
      const [run] = await w.drain()
      assert.equal(run.state, 'done', why(run))
    }
    const both = [FILE, other].sort()
    assert.deepEqual((await card()).files.map((f) => f.path).sort(), both)
    await saved('Fraud')
    assert.deepEqual((await card()).files.map((f) => f.path).sort(), both, other)
    assert.match((await card()).files.find((f) => f.path === FILE).content, /Fraud/)
    // a slate somebody emptied since has nothing to offer: what it held before is not asked for any more
    const ids = w.slates.notesOf(second.slateId).filter((n) => n.text === 'Refund desk').map((n) => n.id)
    w.slates.personEdit(second.slateId, [{ kind: 'delete_nodes', target: { ids } }], 'ana')
    await saved('Limits')
    assert.deepEqual((await card()).files.map((f) => f.path), [FILE], other)
    refund('Refund office')
    await saved('Rules')
    assert.deepEqual((await card()).files.map((f) => f.path).sort(), both, other)
    // declined, then allowed for good: what goes is what the slates say now, and nothing older comes after it
    await w.service.decideWrite(ana, (await card()).cardId, 'decline')
    await w.service.grant(ana, id, { kind: 'github.pull_request', scope: SCOPE })
    await saved('Tax')
    const sent = JSON.stringify(gh.github.writes().map((c) => c.body))
    assert.ok(sent.includes(FILE) && sent.includes(other) && /Tax/.test(sent), other)
    await w.store.grants.updateMany({ instanceId: id }, { $set: { revokedAt: new Date(0) } })
    await saved('Audit')
    assert.deepEqual((await card()).files.map((f) => f.path), [FILE], 'the other one is on its branch')
  }
})

test('a slate that holds a board and no notes: its line does not say that it is in step with a file that is not there', async () => {
  for (const file of [FILE, 'docs/architecture/checkout.drawio']) {
    const env = setup()
    const { w } = env
    let blank
    const { id, ana } = await synced(env, { grant: false, maps: async (drive) => { blank = await w.projects.api.createSlate('ana', drive, { name: 'Drift' }); return [{ shareId: blank.shareId, file }] } })
    await w.slates.settle()
    assert.deepEqual(w.slates.notesOf(blank.slateId).map((n) => n.text), [`No notes on this slate yet: ${REPO} ${file} follows once it has some.`])
    assert.deepEqual((await w.service.get(ana, id)).waiting, [])
  }
})

test('a hand-mapped slate a person emptied: the file in the repository stays', async () => {
  const env = setup()
  const { w, tick, gh, branchFile } = env
  const { slate, id, ana } = await synced(env)
  const before = branchFile(), writesBefore = gh.github.writes().length
  const ids = w.slates.notesOf(slate.slateId).filter((n) => !/^Synced with /.test(n.text)).map((n) => n.id)
  w.slates.personEdit(slate.slateId, [{ kind: 'delete_nodes', target: { ids } }], 'ana')
  await w.slates.settle()
  tick(60_000)
  await w.service.runNow(ana, id)
  const [done] = await w.drain()
  assert.equal(done.run.log.find((l) => l.code === 'empty_slate')?.msg, `Checkout flow has no notes yet; ${FILE} waits until it has`)
  assert.equal(branchFile(), before)
  assert.equal(gh.github.writes().length, writesBefore)
})

test('a write refused is not remembered as made: the file it took out goes with the next run, even one a person\'s edit starts (Slatebox/slatebox#86)', async () => {
  const env = setup()
  const { w, gh, tick, branchFile } = env
  const { slate, id, ana } = await synced(env)
  // A Components file of an earlier export, still on the branch (Slatebox's own commit), now retired.
  const OLD = 'docs/architecture/c4/components/main-app-service.mmd'
  gh.github.commit(REPO, { branch: BRANCH, changes: { [OLD]: '%% slatebox:old rev:4 hash:0000000000000000\nflowchart LR\n  card["Components: Main app service<br>As of acme/platform @ 6bc8c65<br>Up: Containers: Platform ›"]\n  a["Recipes<br>4 modules ›"]\n' }, message: 'Update architecture diagrams\n\nSlatebox-Recipe-Run: run0', by: 'app' })
  await w.store.instances.updateOne({ _id: id }, { $set: { 'config.retired': [OLD] } })
  // The write that takes it out is refused (as one pull request of more than 40 files was by the hard limit).
  const perform = w.permissions.perform
  w.permissions.perform = async (instance, write) => ({ kind: write.kind, target: write.target?.repo, state: 'refused' })
  await w.service.saveNow(ana, id, { shareId: slate.shareId })
  const [refused] = await w.drain()
  w.permissions.perform = perform
  assert.deepEqual(refused.run.writes.map((x) => x.state), ['refused'], why(refused))
  assert.ok(branchFile(OLD), 'still on the branch')
  assert.notEqual((await instanceOf(w, id)).cursor.removed?.[OLD], true, 'a refused removal is not remembered as made')
  // A person's edit: its export (not a full run) takes the file out with it.
  w.slates.personEdit(slate.slateId, [{ kind: 'add_nodes', count: 1, ids: ['fraud'], shape: 'rectangle', text: 'Fraud check', x: 0, y: 600 }], 'ana')
  await w.slates.settle()
  tick(QUIET * 2)
  await w.scheduler.tick()
  const [next] = await w.drain()
  assert.equal(next?.state, 'done', why(next))
  assert.equal(next.run.trigger.kind, 'slate_saved')
  assert.equal(branchFile(OLD), null, 'taken out')
  assert.match(branchFile(), /Fraud check/)
  assert.equal((await instanceOf(w, id)).cursor.removed[OLD], true)
})

test('many retired files cost a few GitHub calls, not two each: Save to repo now and a push stay in the run\'s budget and take out the ones still on the branch (2026-12-07 dogfood: 62 retired, BudgetExceeded)', async () => {
  const env = setup()
  const { w, gh, branchFile, push } = env
  const { slate, id, ana } = await synced(env)
  // 62 files Living architecture kept and retired (renamed parts and their pages), all marked removed;
  // 8 of them still on the branch (a removal recorded as made that never landed: Slatebox/slatebox#86).
  const retired = []
  for (let i = 0; i < 31; i += 1) retired.push(`docs/architecture/c4/modules/part-${i}.mmd`, `docs/architecture/modules/part-${i}.md`)
  const left = retired.slice(0, 8)
  const changes = Object.fromEntries(left.map((file) => [file, file.endsWith('.mmd') ? '%% slatebox:old rev:4 hash:0000000000000000\nflowchart LR\n  card["Components: Old<br>As of acme/platform @ 6bc8c65"]\n  a["Recipes<br>4 modules ›"]\n' : '<!-- Kept by Slatebox from the slate "Old". Edit the slate, not this file: the next sync replaces it. -->\n\n# Old\n']))
  gh.github.commit(REPO, { branch: BRANCH, changes, message: 'Update architecture diagrams\n\nSlatebox-Recipe-Run: run0', by: 'app' })
  await w.store.instances.updateOne({ _id: id }, { $set: { 'config.retired': retired, 'cursor.removed': Object.fromEntries(retired.map((file) => [file, true])) } })
  await w.service.saveNow(ana, id, { shareId: slate.shareId })
  const [saved] = await w.drain()
  assert.equal(saved.state, 'done', why(saved))
  assert.ok(saved.run.stats.vendorCalls <= 30, `GitHub calls: ${saved.run.stats.vendorCalls}`)
  for (const file of left) assert.equal(branchFile(file), null, `${file} taken out`)
  assert.equal((await instanceOf(w, id)).state, 'active')
  // a push to the default branch rechecks them too, within the budget, and finds nothing left to take out
  await push({ 'README.md': '# Acme\n' }, 'Docs')
  env.tick(200_000)
  await w.scheduler.tick()
  const [pushed] = await w.drain()
  assert.equal(pushed.state, 'done', why(pushed))
  assert.ok(pushed.run.stats.vendorCalls <= 30, `GitHub calls: ${pushed.run.stats.vendorCalls}`)
  assert.equal((await instanceOf(w, id)).state, 'active')
})

test('files: a Markdown file keeps its prose, two slates of one name get two files, a file outside the permission waits for approval', async () => {
  const env = setup()
  const { w, gh, branchFile, push } = env
  const DOC = 'docs/architecture/overview.md'
  const prose = '# Overview\n\nHow checkout works, written by people.\n\n```mermaid\nflowchart LR\n  old["Old"]\n```\n\n## Notes\n\nKeep this paragraph.\n'
  await push({ [DOC]: prose }, 'Add the overview')
  let twin
  const { first } = await synced(env, {
    maps: async (drive, one) => {
      twin = await w.projects.api.createSlate('ana', drive, { name: 'Checkout flow' })
      w.slates.personEdit(twin.slateId, [{ kind: 'add_nodes', count: 1, ids: ['solo'], shape: 'rectangle', text: 'Solo', x: 0, y: 0 }], 'ana')
      await w.slates.settle()
      const notes = await w.projects.api.createSlate('ana', drive, { name: 'Elsewhere' })
      w.slates.personEdit(notes.slateId, [{ kind: 'add_nodes', count: 1, ids: ['x'], shape: 'rectangle', text: 'X', x: 0, y: 0 }], 'ana')
      await w.slates.settle()
      return [{ shareId: one.shareId, file: DOC }, { shareId: twin.shareId }, { shareId: one.shareId, file: FILE }]
    },
  })
  const doc = branchFile(DOC)
  assert.ok(doc.startsWith('# Overview\n\nHow checkout works, written by people.\n\n```mermaid\n%% slatebox:'), doc)
  assert.match(doc, /\n```\n\n## Notes\n\nKeep this paragraph\.\n$/)
  assert.doesNotMatch(doc, /Old/)
  assert.match(branchFile('docs/architecture/checkout-flow.mmd'), /Solo/, 'the twin gets the plain name')
  assert.equal(branchFile(FILE), null, 'a slate is kept as one file: the second mapping of it is skipped')
  assert.deepEqual(first.run.writes.map((x) => x.state), ['done'])

  // A file outside what the permission names is an approval card, never a write.
  const writes = gh.github.writes().length
  await w.service.update(w.person('ana'), first.run.instanceId, { config: { repo: REPO, maps: [{ shareId: twin.shareId, file: 'README.md' }] } })
  await w.service.runNow(w.person('ana'), first.run.instanceId)
  const [outside] = await w.drain()
  assert.deepEqual(outside.run.writes.map((x) => x.state), ['card'], why(outside))
  assert.equal(gh.github.writes().length, writes)
})

test('Living architecture, kept in the repo too: a Diagrams as code per repository follows its slates by role, starts once the first diagrams are kept, and opens one pull request', async () => {
  const { w, gh, repo, branchFile, push, tick } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const config = { repos: [REPO], labels: false, keepInRepo: true }
  const { recipe: g1 } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config })
  const companions = () => w.store.instances.find({ companionOf: g1.instanceId }).toArray()

  // Turned on in the setup: a draft per repository, running for Ana, with exactly the permission the switch names.
  let [companion] = await companions()
  assert.equal(companion.recipeId, 'github-mermaid-sync')
  assert.deepEqual([companion.state, companion.ownerId, companion.projectId, companion.config.repo, companion.config.followed], ['draft', 'ana', drive, REPO, []])
  assert.equal(companion.name, `Sync to GitHub · ${REPO}`)
  // Sync to GitHub is listed under the recipe it belongs to (sync-naming.mjs): named for that recipe's agent
  const listed = (await w.service.list(ana, drive)).recipes.find((r) => r.instanceId === companion._id)
  assert.equal(listed.displayName, `GitHub architect · Sync to GitHub: ${REPO}`)
  assert.equal(listed.parentInstanceId, g1.instanceId)
  assert.equal(listed.agentName, 'Sync to GitHub')
  assert.equal((await w.service.list(ana, drive)).recipes.find((r) => r.instanceId === g1.instanceId).displayName, g1.name, 'any other recipe: its own name')
  const grants = await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray()
  // exactly its own branch (no trailing /: slatebox/architecture-2 is not covered) and its folder
  assert.deepEqual(grants.map((g) => [g.kind, g.scope]), [['github.pull_request', { repos: [REPO], branchPrefix: BRANCH, paths: ['docs/architecture/**'] }]])
  assert.deepEqual(companionScope(REPO), grants[0].scope)
  assert.equal(companion.config.branch, BRANCH)

  // Its first run suggests: the companion follows the new slates by role, but waits (nothing kept yet, so no empty files).
  await w.service.activate(ana, g1.instanceId)
  const [built] = await w.drain()
  assert.equal(built.state, 'done', why(built))
  const arch = await instanceOf(w, g1.instanceId)
  ;[companion] = await companions()
  assert.equal(companion.state, 'draft', 'not before the first diagrams are kept')
  const roles = companion.config.followed.map((f) => f.role)
  assert.deepEqual(roles, ['arch-context', 'arch-containers', 'api'], 'top to bottom, then the API surface (this sample has no components view)')
  const shareOf = (slateId) => w.projects.slates.get(slateId).shareId
  assert.deepEqual(companion.config.followed, [
    { shareId: shareOf(arch.slateMap[`arch-context/${REPO}`]), role: 'arch-context', file: 'docs/architecture/c4/context/platform.mmd' },
    { shareId: shareOf(arch.slateMap[`arch-containers/${REPO}`]), role: 'arch-containers', file: 'docs/architecture/c4/containers/platform.mmd' },
    { shareId: shareOf(arch.slateMap[`api/${REPO}`]), role: 'api', file: 'docs/architecture/api.mmd' },
  ])
  // SPEC.md beside them: the architecture in words, from the same spec
  assert.deepEqual(companion.config.documents.map((d) => d.file), ['docs/architecture/SPEC.md'])
  assert.match(companion.config.documents[0].text, /^# Platform architecture\n/)
  assert.deepEqual([...companion.watchSlates].sort(), companion.config.followed.map((f) => f.shareId).sort(), 'its saves and Living architecture\'s updates start it')
  assert.equal(repo().branches.get(BRANCH), undefined, 'nothing written yet')

  // Keep all on the module graph, then Yes to "Apply future updates automatically?": the companion turns on and its first run opens the pull request.
  const modulesId = arch.slateMap[`arch-containers/${REPO}`]
  w.slates.keepAll(modulesId)
  assert.deepEqual((await w.service.notesOn(ana, shareOf(modulesId))).askAuto.map((a) => a.instanceId), [g1.instanceId])
  await w.service.update(ana, g1.instanceId, { applyMode: 'auto' })
  ;[companion] = await companions()
  assert.equal(companion.state, 'active')
  const outcomes = await w.drain()
  const first = outcomes.find((o) => o.run.instanceId === companion._id)
  assert.equal(first?.state, 'done', why(first))
  const modulesFile = branchFile('docs/architecture/c4/containers/platform.mmd')
  assert.ok(modulesFile && /flowchart/.test(modulesFile), 'the kept Containers view is a file on slatebox/architecture')
  assert.match(branchFile('docs/architecture/SPEC.md') || '', /^# Platform architecture\n/, 'SPEC.md goes in the same pull request')
  assert.doesNotMatch(modulesFile, /Synced from/, 'Living architecture\'s legend is about the diagram, not in it')
  // (2026-12-06 dogfood, Slatebox/slatebox#86) the legend card (title, As of, Not drawn, icon credits,
  // Up) is no node: its words are comments after the header, without its navigation; no › drill marker
  const nodeLines = modulesFile.split('\n').filter((line) => /^\s+\w+[\[({>]/.test(line))
  assert.ok(nodeLines.length >= 2, modulesFile)
  for (const line of nodeLines) assert.doesNotMatch(line, /As of |Icons from|Up: |›/, `a caption or drill marker as a node: ${line}`)
  for (const line of nodeLines) assert.ok(!/^\s+(\w+)\["\1"\]/.test(line), `a node that is only its id: ${line}`)
  const [header, ...after] = modulesFile.split('\n')
  assert.match(header, /^%% slatebox:/)
  const comments = after.slice(0, after.findIndex((line) => !line.startsWith('%%')))
  assert.ok(comments.some((line) => /^%% As of acme\/platform @ [0-9a-f]{7}$/.test(line)), `the As of line is a comment: ${comments.join(' | ')}`)
  assert.ok(comments.every((line) => !/^%% (Up|Path): |›/.test(line)), 'no navigation in the comments')
  assert.doesNotMatch(modulesFile, /›/)
  const keptEntry = (await w.store.instances.findOne({ _id: companion._id })).cursor.files['docs/architecture/c4/containers/platform.mmd']
  assert.ok(keptEntry?.proposed?.length && !('base' in keptEntry) && !('sent' in keptEntry), 'the cursor keeps hashes; the graphs live in the ledger (a repository\'s diagrams are far over 64 KB)')
  assert.equal(branchFile('docs/architecture/c4/context/platform.mmd'), null, 'a slate with nothing kept on it yet is never written')
  assert.equal(repo().pulls.size, 1)
  const pr = [...repo().pulls.values()][0]
  assert.deepEqual([pr.head.ref, pr.base.ref, pr.merged], [BRANCH, 'main', false], 'one pull request a person merges; never the default branch')
  assert.equal(repo().branches.get('main'), repo().pulls.get(pr.number).base.sha, 'main untouched')

  // The files are a copy, one way: an edit merged into one is not brought onto Living architecture's
  // slate (those notes follow the code); the next update carries the slate over it.
  const handEdit = `${modulesFile.trimEnd()}\n  handmade["Drawn by hand"]\n`
  await push({ 'docs/architecture/c4/containers/platform.mmd': handEdit }, 'Merge pull request #9 from acme/docs\n\nDraw by hand')
  tick(121_000)
  await w.scheduler.tick()
  const afterEdit = await w.drain()
  const synced = afterEdit.find((o) => o.run.instanceId === companion._id)
  assert.equal(synced?.state, 'done', why(synced))
  assert.ok((await w.store.runs.findOne({ _id: synced.run._id })).log.some((l) => l.code === 'one_way'), 'said why the edit is not brought over')
  assert.ok(!w.slates.notesOf(modulesId).some((n) => n.text === 'Drawn by hand'), 'the slate still follows the code')

  // A repository dropped, or the switch off: its Diagrams as code goes (the pull request stays for a person),
  // and so do its "Synced with" lines: the slate is no longer kept in step with a file (review 2026-12-06)
  const syncLines = () => w.slates.notesOf(modulesId).filter((n) => /^Synced with /.test(n.text || ''))
  assert.equal(syncLines().length, 1, 'a kept slate says which file it is synced with')
  await w.service.update(ana, g1.instanceId, { config: { ...config, keepInRepo: false } })
  assert.deepEqual(await companions(), [])
  assert.deepEqual(syncLines(), [], 'no "Synced with" line once the sync is off')
  assert.ok(w.slates.notesOf(modulesId).some((n) => n.text && !/^Synced with /.test(n.text)), 'the drawing itself stays')
  assert.deepEqual(await w.store.grants.find({ instanceId: companion._id }).toArray(), [])
  assert.equal(repo().pulls.size, 1)
  // An agent turning the switch on adds the companion but gives it no permission: its pull requests wait for approval.
  await w.service.update(w.agent('ana'), g1.instanceId, { config })
  ;[companion] = await companions()
  assert.ok(companion)
  assert.deepEqual(await w.store.grants.find({ instanceId: companion._id }).toArray(), [])
  // Deleted by a person, it is not made again by the next run; turning the switch off and on brings it back.
  await w.service.remove(ana, companion._id)
  await w.service.refreshCompanions(g1.instanceId)
  assert.deepEqual(await companions(), [])
  await w.service.update(ana, g1.instanceId, { config: { ...config, keepInRepo: false } })
  await w.service.update(ana, g1.instanceId, { config })
  assert.equal((await companions()).length, 1)
  // The caller never sets what it follows, nor a companion's repository, folder or branch: Slatebox keeps them.
  ;[companion] = await companions()
  const followedBefore = companion.config.followed
  await w.service.update(ana, companion._id, { config: { ...companion.config, folder: 'src/', branch: 'slatebox/other', followed: [{ shareId: 'elsewhere', role: 'api', file: 'docs/architecture/x.mmd' }] } })
  ;[companion] = await companions()
  assert.deepEqual([companion.config.folder, companion.config.branch, companion.config.followed], ['docs/architecture/', BRANCH, followedBefore])
  // Deleting Living architecture deletes its Diagrams as code.
  await w.service.remove(ana, g1.instanceId)
  assert.deepEqual(await companions(), [])
})

test('Living architecture\'s Diagrams as code: one per repository, its own branch, paused with it, and gone when a manager takes it over', async () => {
  const { w, gh } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform architecture' })
  w.projects.share(drive, 'ben', 'manager')
  const ben = w.person('ben')
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ben')
  // A Diagrams as code made by hand already keeps files on slatebox/architecture in this repository.
  const { recipe: own } = await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [] }, partial: true })
  // two on one branch would mix their files in one pull request: refused
  await assert.rejects(w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [] }, partial: true }), (e) => e.code === 'branch_taken')
  const config = { repos: [REPO], labels: false, keepInRepo: true }
  const { recipe: g1 } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config })
  const companions = () => w.store.instances.find({ companionOf: g1.instanceId }).toArray()
  let [companion] = await companions()
  assert.notEqual(companion.config.branch, BRANCH, 'its own branch beside the one made by hand')
  assert.match(companion.config.branch, /^slatebox\/architecture-[a-z0-9]+$/)
  const [grant] = await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray()
  assert.equal(grant.scope.branchPrefix, companion.config.branch)
  // the hand-made one cannot move onto the companion's branch either
  await assert.rejects(w.service.update(ana, own.instanceId, { config: { repo: REPO, maps: [], branch: companion.config.branch } }), (e) => e.code === 'branch_taken')

  // Two refreshes at once make one (its id is fixed); a stray second one is removed.
  await Promise.all([w.service.refreshCompanions(g1.instanceId), w.service.refreshCompanions(g1.instanceId)])
  assert.equal((await companions()).length, 1)
  await w.store.instances.insertOne({ ...companion, _id: 'stray-copy' })
  await w.service.refreshCompanions(g1.instanceId)
  assert.deepEqual((await companions()).map((c) => c._id), [companion._id])

  // Paused with Living architecture, resumed with it.
  await w.service.activate(ana, g1.instanceId)
  await w.drain()
  await w.store.instances.updateOne({ _id: g1.instanceId }, { $set: { firstRunKept: true } })
  await w.service.refreshCompanions(g1.instanceId)
  ;[companion] = await companions()
  assert.equal(companion.state, 'active')
  await w.service.pause(ana, g1.instanceId)
  ;[companion] = await companions()
  assert.deepEqual([companion.state, companion.pausedReason], ['paused', 'architecture'])
  await w.service.resume(ana, g1.instanceId)
  ;[companion] = await companions()
  assert.equal(companion.state, 'active')

  // Ben, a manager, takes Living architecture over: Ana's Diagrams as code and her permission go;
  // a new one runs for Ben, without a permission, once he resumes it.
  await w.service.transfer(ben, g1.instanceId)
  const after = await companions()
  assert.ok(after.every((c) => c.ownerId === 'ben'), 'nothing keeps running for Ana')
  assert.deepEqual(await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray(), [])
  await w.service.resume(ben, g1.instanceId)
  const [bens] = await companions()
  assert.equal(bens.ownerId, 'ben')
  assert.deepEqual(await w.store.grants.find({ instanceId: bens._id, revokedAt: null }).toArray(), [], 'a take-over gives no permission')
})

test('the slates a companion follows: by role, top to bottom, each container\'s components in the spec\'s order, at most 40 with the slates mapped by hand', () => {
  const slateMap = { [`arch-context/${REPO}`]: 's0', [`arch-containers/${REPO}`]: 's1', [`arch-data/${REPO}`]: 's3', [`api/${REPO}`]: 's2', 'changes/changes': 'sx' }
  const elements = []
  const containers = []
  const components = {}
  for (let k = 0; k < 60; k += 1) {
    const key = `ctr:${REPO}:c${k}`
    elements.push({ key, kind: 'container', name: `Part ${k}` })
    containers.push(key)
    components[key] = ['a', 'b', 'c', 'd', 'e']
    slateMap[`arch-components/${key}`] = `d${k}`
  }
  containers.push(`ctr:${REPO}:small`)
  const spec = { elements, views: { containers, components } }
  const shareIdOf = new Map(Object.values(slateMap).map((id) => [id, `sh_${id}`]))
  const all = followedFor({ repo: REPO, slateMap, shareIdOf, spec })
  assert.equal(all.length, 40, 'at most 40: one run reads each file once, a pull request carries at most 40 files')
  assert.deepEqual(all.slice(0, 4).map((f) => [f.role, f.file]), [['arch-context', 'docs/architecture/c4/context/platform.mmd'], ['arch-containers', 'docs/architecture/c4/containers/platform.mmd'], ['arch-data', 'docs/architecture/c4/data/platform.mmd'], ['arch-components', 'docs/architecture/c4/components/part-0.mmd']])
  assert.ok(!all.some((f) => f.shareId === 'sh_sx'), 'never the What changed board')
  assert.equal(followedFor({ repo: REPO, slateMap, shareIdOf, spec, room: 10 }).length, 10, 'slates mapped by hand leave less room')
  assert.equal(followedFor({ repo: REPO, slateMap, shareIdOf, spec, format: 'md' })[0].file, 'docs/architecture/c4/context/platform.md')
  // the manifest: followed is the server's (no form field); one to 40 slates in all
  const fields = configFields(G3.manifest.configSchema).map((f) => f.key)
  assert.ok(!fields.includes('followed'))
  assert.equal(G1.manifest.configSchema.properties.keepInRepo.default, false)
  assert.match(G1.manifest.configSchema.properties.keepInRepo.title, /through a pull request you merge/)
})

test('a recipe built from words opens a pull request with its diagram: its own slatebox/ branch, its one file, asking first until allowed', async () => {
  let at = Date.UTC(2026, 10, 27, 12)
  const gh = githubWorld(() => at)
  const answer = { graph: { nodes: [{ key: 'web', label: 'Web' }, { key: 'api', label: 'API' }, { key: 'db', label: 'Ledger' }], edges: [{ from: 'web', to: 'api' }, { from: 'api', to: 'db', label: 'writes' }] } }
  const w = createRecipeWorld({ recipes: [], realVendors: { github: gh.vendor }, now: at, ai: [answer, answer, answer] })
  const repo = () => gh.github.repos.get(REPO)
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const spec = {
    schema: 'slatebox.recipe/1', engine: 'custom', name: 'Platform overview', summary: 'A diagram of the platform from its README, kept in the repository.', agentName: 'Overview keeper', category: 'map',
    when: { kind: 'manual' },
    read: [{ op: 'github.contents', slot: 'repo', path: 'README.md', as: 'readme' }],
    make: { kind: 'graph', via: 'agent', instruction: 'Draw the services the README names and how they call each other.' },
    into: { slate: 'new', name: 'Platform overview', per: 'run', merge: 'replace' },
    write: [{ kind: 'github.pull_request', to: '{repo}', path: 'docs/architecture/overview.mmd', mode: 'approve' }],
    slots: { repo: { picker: 'repos', label: 'Repository', max: 1 } },
  }
  assert.deepEqual(validateSpec(spec).problems, [])
  // what the spec rules refuse: another branch kind of file, a path outside, more than one repository, a board, no asking
  const bad = (change) => validateSpec({ ...structuredClone(spec), ...change(structuredClone(spec)) }).problems.join(' ')
  assert.match(bad((s) => ({ write: [{ ...s.write[0], path: '../secrets.mmd' }] })), /inside the repository/)
  assert.match(bad((s) => ({ write: [{ ...s.write[0], path: '.github/workflows/ci.yml' }] })), /\.mmd or \.md/)
  assert.match(bad(() => ({ slots: { repo: { picker: 'repos', label: 'Repository', max: 3 } } })), /one repository/)
  assert.match(bad(() => ({ make: { kind: 'board', component: 'triage' } })), /only a diagram/)
  assert.match(bad((s) => ({ write: [{ ...s.write[0], mode: 'auto' }] })), /asks you first/)
  assert.match(bad((s) => ({ write: [{ ...s.write[0], text: 'link' }] })), /has no "text"/)
  // its manifest: the GitHub write scopes, and a permission that names exactly that repository, branch and file
  const m = manifestForSpec(spec)
  assert.deepEqual(m.needs.github, ['metadata:read', 'contents:read', 'contents:write', 'pull_requests:write'])
  assert.equal(validate(m.writes[0].scopeSchema, { repos: [REPO], branchPrefix: 'slatebox/recipe-uc1', paths: ['docs/architecture/overview.mmd'] }), null)
  assert.ok(validate(m.writes[0].scopeSchema, { repos: [REPO], branchPrefix: 'slatebox/', paths: ['docs/architecture/overview.mmd'] }), 'never a wider branch')
  assert.ok(validate(m.writes[0].scopeSchema, { repos: [REPO], branchPrefix: 'slatebox/recipe-uc1', paths: ['docs/**'] }), 'never a wider path')

  const { recipe } = await w.service.create(ana, drive, { recipeId: 'custom', spec, config: { repo: [REPO] } })
  // its own branch, from its id (never its name: two recipes named alike never share one)
  const BR = specBranch(spec, recipe.instanceId)
  assert.equal(BR, `slatebox/recipe-${recipe.instanceId}`)
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'done', why(first))
  // Without the permission: an approval card with the file, and nothing on GitHub.
  assert.equal(repo().branches.get(BR), undefined)
  const [card] = await w.store.cards.find({ instanceId: recipe.instanceId, state: 'waiting' }).toArray()
  assert.equal(card.kind, 'github.pull_request')
  assert.deepEqual(card.body.files.map((f) => f.path), ['docs/architecture/overview.mmd'])
  assert.match(card.body.files[0].content, /^%% Kept by Slatebox from the recipe "Platform overview"\.\nflowchart LR\n/)
  assert.match(card.body.files[0].content, /-->\|"writes"\|/)
  // Allowed (signed in), the next run opens the pull request from its own branch, changing only its file.
  // only its own branch: another recipe's (or a wider one) is refused
  await assert.rejects(w.service.grant(ana, recipe.instanceId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: 'slatebox/recipe-someone-else', paths: ['docs/architecture/overview.mmd'] } }), (e) => e.code === 'bad_scope')
  await w.service.grant(ana, recipe.instanceId, { kind: 'github.pull_request', scope: { repos: [REPO], branchPrefix: BR, paths: ['docs/architecture/overview.mmd'] } })
  at += 60_000
  w.advance(60_000)
  await w.service.runNow(ana, recipe.instanceId)
  const [second] = await w.drain()
  assert.equal(second.state, 'done', why(second))
  const head = repo().branches.get(BR)
  assert.ok(head, 'its own slatebox/ branch')
  assert.match(repo().commits.get(head).files.get('docs/architecture/overview.mmd'), /flowchart LR/)
  assert.equal(repo().pulls.size, 1)
  assert.deepEqual([[...repo().pulls.values()][0].head.ref, [...repo().pulls.values()][0].merged], [BR, false])
  assert.equal(repo().commits.get(repo().branches.get('main')).files.get('docs/architecture/overview.mmd') ?? null, null, 'the default branch is untouched until a person merges')
  // The vendor's own limits hold whatever the permission: no other path, no default branch.
  const grant = { scope: { repos: [REPO], branchPrefix: BR, paths: ['docs/architecture/overview.mmd'] } }
  const write = (target, path) => ({ kind: 'github.pull_request', target: { repo: REPO, branch: target }, body: { files: [{ path, content: 'flowchart LR\n' }] } })
  assert.deepEqual(checkHardLimits(write(`refs/heads/${BR}`, 'README.md'), grant), { decision: 'refused', reason: 'path_outside_grant' })
  // a branch named in full covers only itself, never one that starts with it
  assert.deepEqual(checkHardLimits(write(`refs/heads/${BR}-2`, 'docs/architecture/overview.mmd'), grant), { decision: 'refused', reason: 'branch_outside_grant' })
  assert.equal(scopeCovers(grant.scope, coveredTarget(write(`refs/heads/${BR}-2`, 'docs/architecture/overview.mmd'))), false)
  assert.equal(scopeCovers(grant.scope, coveredTarget(write(`refs/heads/${BR}`, 'docs/architecture/overview.mmd'))), true)
  assert.deepEqual(checkHardLimits(write('refs/heads/main', 'docs/architecture/overview.mmd'), grant), { decision: 'refused', reason: 'branch_outside_slatebox' })
  // A Mermaid answer that is not a flowchart is never written; a .md file holds it in a mermaid block.
  assert.equal(diagramFile({ format: 'mermaid', data: { mermaid: 'sequenceDiagram\n  A->>B: hi' } }, 'x.mmd'), null)
  assert.match(diagramFile({ format: 'graph', data: { graph: answer.graph } }, 'docs/x.md', 'Overview'), /^<!-- Kept by Slatebox[\s\S]*```mermaid\nflowchart LR/)

  // A file a person keeps at that path on the default branch is never replaced (the vendor's onlyOurs limit).
  gh.github.commit(REPO, { changes: { 'docs/architecture/overview.mmd': 'flowchart TD\n  a --> b\n' }, message: 'our own overview' })
  const prBefore = repo().branches.get(BR)
  at += 60_000
  w.advance(60_000)
  await w.service.runNow(ana, recipe.instanceId)
  const [third] = await w.drain()
  assert.equal(third.state, 'done', why(third))
  assert.deepEqual(third.run.writes.map((x) => x.state), ['refused'], 'the vendor refuses it (not_ours), with the permission given')
  assert.equal(repo().branches.get(BR), prBefore, 'nothing written over a person\'s file')

  // Its spec changed (what it reads, makes or writes): its standing permission ends; each change waits for a person again.
  const changed = { ...spec, make: { ...spec.make, instruction: 'Draw the services the README names, with their owners.' } }
  const done = await w.service.update(ana, recipe.instanceId, { spec: changed })
  assert.equal(done.permissionsCancelled, 1)
  assert.deepEqual(await w.store.grants.find({ instanceId: recipe.instanceId, revokedAt: null }).toArray(), [])
})

test('the install wizard: keeping the diagrams in the repo gives no permission at Preview; Turn on gives it; a refused Turn on leaves the draft as it was', async () => {
  const { w, gh } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Living architecture' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  // Preview: the draft made with nothing picked, then the wizard's settings saved without a grant
  const { recipe: g1 } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: {}, partial: true })
  const draftBefore = await instanceOf(w, g1.instanceId)
  // a refused Turn on (nothing picked yet): how it applies is not written either
  await assert.rejects(w.service.turnOnInstalled(ana, g1.instanceId, { applyAuto: true }), (e) => e.code === 'bad_config')
  const refused = await instanceOf(w, g1.instanceId)
  assert.deepEqual([refused.state, refused.applyMode, refused.firstRunKept, refused.autoAsked], ['draft', draftBefore.applyMode, draftBefore.firstRunKept, undefined])
  await w.service.update(ana, g1.instanceId, { config: { repos: [REPO], labels: false, keepInRepo: true }, grant: false })
  const companions = () => w.store.instances.find({ companionOf: g1.instanceId }).toArray()
  const [companion] = await companions()
  assert.equal(companion.state, 'draft')
  assert.deepEqual(await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray(), [], 'nothing allowed before Turn on')
  // Turn on (Apply updates automatically): the permission the switch names, once
  await w.service.turnOnInstalled(ana, g1.instanceId, { applyAuto: true })
  const on = await instanceOf(w, g1.instanceId)
  assert.deepEqual([on.state, on.applyMode, on.firstRun, on.firstRunKept, on.autoAsked], ['active', 'auto', 'save', true, true])
  const grants = await w.store.grants.find({ instanceId: companion._id, revokedAt: null }).toArray()
  assert.deepEqual(grants.map((g) => [g.kind, g.scope]), [['github.pull_request', companionScope(REPO)]])
})

test('Living architecture: code\'s "Comment on pull requests": on at create gives its person the permission for its repositories; off takes it back; on again gives it again', async () => {
  const { w, gh } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Living architecture: code' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const config = { repos: [REPO], labels: false, prComments: true }
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config })
  const live = () => w.store.grants.find({ instanceId: recipe.instanceId, kind: 'github.pr_comment', revokedAt: null }).toArray()
  assert.deepEqual((await live()).map((g) => g.scope), [{ repos: [REPO] }])
  const off = await w.service.update(ana, recipe.instanceId, { config: { ...config, prComments: false } })
  assert.deepEqual([await live(), off.permissionsCancelled], [[], 1])
  await w.service.update(ana, recipe.instanceId, { config })
  assert.equal((await live()).length, 1)
  // an agent turning it on gives no permission: its comments wait for approval
  await w.service.update(ana, recipe.instanceId, { config: { ...config, prComments: false } })
  await w.service.update(w.agent('ana'), recipe.instanceId, { config })
  assert.deepEqual(await live(), [])
})

test('what a recipe says of a slate goes to a reader of its project who may open that slate: settings, waiting changes, runs, previews, webhooks', async () => {
  const s = setup(), { w, gh, tick } = s, ana = w.person('ana'), lee = w.person('lee'), drive = w.projects.addDrive({ ownerId: 'ana', name: 'Shared' })
  w.projects.share(drive, 'lee', 'manager')
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  await linkPerson(gh.github, gh.vendor.stores.installations, 'lee')
  const made = await personSlate(w, drive), open = await w.projects.api.createSlate('ana', drive, { name: 'Open plan' })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: { repo: REPO, maps: [{ shareId: made.shareId, file: FILE }, { shareId: open.shareId, file: 'docs/architecture/open.mmd' }] }, triggers: TRIGGERS })
  const id = recipe.instanceId, WORDS = ['Checkout flow', 'Checkout API', 'checkout.mmd', made.shareId]
  await w.service.hooksAdd(lee, { projectId: drive, direction: 'outbound', url: 'https://hooks.acme.example/lee', events: ['*'] })
  await w.service.hooksAdd(ana, { projectId: drive, direction: 'outbound', url: 'https://hooks.acme.example/ana', events: ['*'] })
  await w.service.activate(ana, id); await w.drain()
  const asked = async (who) => ({ get: await w.service.get(who, id), list: await w.service.list(who, drive), runs: await w.service.runsOf(who, id, {}) })
  const words = (value) => WORDS.filter((word) => JSON.stringify(value).includes(word))
  // both may open both: the files to download are there for a reader too
  assert.deepEqual(words((await asked(lee)).get), ['Checkout API', 'checkout.mmd', made.shareId])
  const live = async (who) => { const rows = await w.service.shownRuns(who, id, await w.store.runs.find({ instanceId: id }).toArray()); return { words: words(rows.map(({ slates, ...run }) => run)), note: rows.some((run) => run.note), kept: rows.some((run) => 'slates' in run) } }

  w.projects.shutFor('lee', made.shareId)
  const [row] = await w.store.runs.find({ instanceId: id }).toArray()
  await w.store.runs.updateOne({ _id: row._id }, { $set: { log: [{ at: new Date(), level: 'info', code: 'empty_slate', msg: 'Checkout flow has no notes yet' }], error: { code: 'failed', message: 'Checkout flow' }, 'trigger.reason': 'Checkout flow', note: { text: 'Checkout flow', action: null } } })
  const theirs = await asked(lee)
  for (const [name, answer] of Object.entries(theirs)) assert.deepEqual(words(answer), [], name)
  const [waits] = theirs.get.waiting
  assert.deepEqual([theirs.get.waiting.length, waits.target, waits.files, waits.summary], [1, null, undefined, undefined])
  assert.match(waits.line, /waiting for somebody who may open/)
  assert.deepEqual(theirs.get.recipe.config.maps.map((map) => map.shareId), [open.shareId], 'the other slate stays in its settings')
  assert.deepEqual([theirs.runs.runs[0].state, theirs.runs.runs[0].log, theirs.runs.runs[0].error], ['done', [], { code: 'failed' }])
  assert.deepEqual(await live('lee'), { words: [], note: false, kept: false }); assert.deepEqual(await live('ana'), { words: ['Checkout flow'], note: true, kept: false })
  assert.deepEqual([await w.service.tellsRun('lee', id, row._id), await w.service.tellsRun('ana', id, row._id)], [false, true])
  // nor that it left a board without its data (service.boardCall)
  const [{ slateMap }, { log }] = [await instanceOf(w, id), await w.store.runs.findOne({ _id: row._id })]
  await w.store.runs.updateOne({ _id: row._id }, { $set: { log: [{ code: 'board_refused' }] } })
  await w.store.instances.updateOne({ _id: id }, { $set: { slateMap: { map: 'S9' } } })
  await w.store.notes.insertOne({ _id: 'asked', instanceId: id, slateId: 'S9', kind: 'board', key: 'board:plan', hash: 'launch-plan' })
  assert.deepEqual([await w.service.boardCall('lee', id, row._id), await w.service.boardCall('ana', id, row._id)], [null, 'new'])
  await w.store.notes.deleteOne({ _id: 'asked' })
  await w.store.instances.updateOne({ _id: id }, { $set: { slateMap } })
  await w.store.runs.updateOne({ _id: row._id }, { $set: { log } })
  await assert.rejects(w.service.preview(lee, id), { status: 403 })
  // its person is told all of it, as before
  assert.deepEqual(words(await asked(ana)), WORDS)

  // out of the settings since: a change and a run from then are still about it; so may be one from before it was kept
  await instanceOf(w, id).then(() => w.store.instances.updateOne({ _id: id }, { $set: { 'config.maps': [{ shareId: open.shareId, file: 'docs/architecture/open.mmd' }], watchSlates: [open.shareId] } }))
  for (const unset of [{}, { slates: '' }]) {
    if ('slates' in unset) { await w.store.cards.updateMany({}, { $unset: unset }); await w.store.runs.updateMany({}, { $unset: unset }) }
    assert.deepEqual(words(await asked(lee)), [], JSON.stringify(unset))
    assert.equal((await w.service.get(ana, id)).waiting[0].files.length > 0, true)
  }
  await w.store.instances.updateOne({ _id: id }, { $set: { config: recipe.config, watchSlates: [made.shareId, open.shareId] } })

  // a webhook hears an event only when its person may open the slates, unless it is one known to name none: a list of files,
  // and an event nobody has thought of, are kept back
  await w.store.deliveries.deleteMany({})
  const instance = await instanceOf(w, id), manifest = { ...G3.manifest, events: [...G3.manifest.events, 'mermaid.sync.new_one'] }
  await w.outbound.emit({ type: 'mermaid.sync.imported', instance, data: { file: FILE, slateId: made.slateId, added: 1, changed: 0, removed: 0 }, manifest })
  await w.outbound.emit({ type: 'mermaid.sync.pr_opened', instance, data: { repo: REPO, number: 7, files: [FILE] }, manifest })
  await w.outbound.emit({ type: 'mermaid.sync.new_one', instance, data: { about: 'Checkout flow' }, manifest })
  await w.outbound.emit({ type: 'run.finished', instance, data: { state: 'done', slatesChanged: [made.slateId] } })
  await w.outbound.emit({ type: 'recipe.paused', instance, data: { reason: 'person', by: 'ana' } })
  const heard = Object.groupBy(await w.store.deliveries.find({}).toArray(), (one) => one.ownerId)
  assert.deepEqual(heard.ana.map((one) => one.event), ['mermaid.sync.imported', 'mermaid.sync.pr_opened', 'mermaid.sync.new_one', 'run.finished', 'recipe.paused'])
  assert.deepEqual(heard.lee.map((one) => [one.event, JSON.parse(one.body).data]), [['run.finished', { state: 'done' }], ['recipe.paused', { reason: 'person', by: 'ana' }]])
  assert.deepEqual(JSON.parse(heard.ana[3].body).data.slatesChanged, [made.slateId])

  // approving is for who may open it: taken over by lee the change waits, also once the slate is deleted
  await w.service.transfer(lee, id)
  const card = (await w.store.cards.findOne({ instanceId: id, state: 'waiting' }))._id
  const waitsStill = async () => {
    assert.deepEqual(words(await asked(lee)), []); assert.deepEqual((await live('lee')).words, [])
    await assert.rejects(w.service.decideWrite(lee, card, 'approve'), { status: 403 })
    assert.equal((await w.store.cards.findOne({ _id: card })).state, 'waiting'); assert.equal(gh.github.writes().length, 0)
  }
  await waitsStill(); w.projects.deleteSlate(made.slateId); await waitsStill()
  // deleted, it stays with somebody it was open to, while the recipe runs for them
  assert.deepEqual(words((await w.service.get(ana, id)).waiting), []); await w.service.transfer(ana, id)
  assert.equal((await w.service.get(ana, id)).waiting[0].files.length > 0, true); await w.service.transfer(lee, id)
  // and lee may still decline it
  assert.equal((await w.service.decideWrite(lee, card, 'decline')).state, 'declined')
  void tick
})

test('a slate that left the project: its own door says who is told of it; one that is gone, only the recipe\'s person it was open to', async () => {
  const doors = { closed: { canRead: false }, open: { canRead: true }, gone: { canRead: true, gone: true }, 'gone too': { canRead: false, gone: true } }, instance = { projectId: 'p', ownerId: 'ana', config: { maps: ['here', 'closed', 'open', 'gone', 'gone too', 'unknown'].map((shareId) => ({ shareId, file: `${shareId}.mmd` })) } }
  const sightOf = createSight({ projects: { listSlates: async () => [{ _id: '1', shareId: 'here' }] }, slateIdFor: async (_who, id) => doors[id] ?? null })
  assert.deepEqual([...await sightOf('ana').shutIn(instance)], ['closed', 'gone too', 'unknown']); assert.deepEqual([...await sightOf('lee').shutIn(instance)], ['closed', 'gone', 'gone too', 'unknown'])
  // the slates a recipe built from words picks are named by its slots
  const spec = { slots: { plans: { picker: 'slatemaps' }, repo: { picker: 'repos' } } }, config = { plans: ['one', 'two'], repo: ['acme/api'] }
  assert.deepEqual(slatesNamed({ spec, config }), ['one', 'two']); assert.deepEqual(withoutSlates(config, new Set(['two'])), { plans: ['one'], repo: ['acme/api'] })
})

test('the project index names what everybody in its project may open: a slate shut for one of them is not on it', async () => {
  const { w } = setup(), ana = w.person('ana'); w.person('lee'); const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Shared' }); w.projects.share(drive, 'lee', 'viewer')
  const made = await personSlate(w, drive); await w.projects.api.createSlate('ana', drive, { name: 'Open plan' }); w.projects.shutFor('lee', made.shareId)
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'project-index', config: {} }); await w.service.activate(ana, recipe.instanceId); await w.drain()
  const indexId = (await instanceOf(w, recipe.instanceId)).slateMap['index/index']; w.slates.keepAll(indexId)
  const notes = JSON.stringify(w.slates.notesOf(indexId))
  assert.ok(notes.includes('Open plan')); assert.ok(!notes.includes('Checkout flow') && !notes.includes(made.shareId))
})

test('a slate the rule for outside apps closes to somebody is neither picked for a recipe of theirs nor read by it, and nothing leaves', async () => {
  const { w, gh, branchCommits } = setup()
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Payments' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  const [open, other] = [await personSlate(w, drive), await personSlate(w, drive)]
  const WORDS = 'Outside apps are off here: students may have written on this slate.'
  const shut = (whom, slate) => { w.state.slatesClosed = (userId, ids) => (userId === whom && ids.includes(slate.slateId) ? WORDS : null) }
  const said = { status: 403, code: 'classroom_blocked', message: `Checkout flow: ${WORDS}`, details: { pointer: '/maps/1/shareId' } }
  const both = { repo: REPO, maps: [{ shareId: open.shareId, file: FILE }, { shareId: other.shareId, file: 'docs/architecture/other.mmd' }] }
  const create = () => w.service.create(ana, drive, { recipeId: 'github-mermaid-sync', config: both, triggers: TRIGGERS })

  // picking it
  shut('ana', other)
  await assert.rejects(create(), said)
  shut('cy', other)
  const id = (await create()).recipe.instanceId
  shut('ana', other)
  await assert.rejects(w.service.update(ana, id, { config: both }), said)

  // closed after it was picked: the run says which one and why; no file, no pull request, no note on either slate
  await w.service.grant(ana, id, { kind: 'github.pull_request', scope: SCOPE })
  await w.service.activate(ana, id)
  const writes = gh.github.writes().length, notes = JSON.stringify([open, other].map((slate) => w.slates.notesOf(slate.slateId)))
  const [stopped] = await w.drain()
  assert.equal(stopped.state, 'failed', why(stopped))
  assert.ok(stopped.run.log.some((line) => line.msg === said.message), why(stopped))
  assert.equal(gh.github.writes().length, writes)
  assert.equal(JSON.stringify([open, other].map((slate) => w.slates.notesOf(slate.slateId))), notes)

  // open again: it goes on, and asks for both slates in one question
  const asked = []
  w.state.slatesClosed = (userId, ids) => { asked.push([userId, ids.length]); return null }
  await w.service.saveNow(ana, id)
  const [done] = await w.drain()
  assert.equal(done.state, 'done', why(done))
  assert.equal(branchCommits().length, 1)
  assert.deepEqual(asked, [['ana', 2]])
})

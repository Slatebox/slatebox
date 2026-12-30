// A recipe on GitHub and the person it runs for, over the real vendor and runtime and a GitHub that answers
// as GitHub does (scripts/fakes/github-api.mjs): connecting, picking, running, approving, connecting again.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-github-people.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import IMPACT from '../enterprise/recipes/github-pr-impact/index.mjs'
import { canTakeOver, connectGithub, instanceChip } from '../enterprise/client/recipes/recipesModel.mjs'
import { REPO_SYNC_ERRORS } from '../enterprise/common/recipes/repo-sync.mjs'
import { PAUSE_REASON_WORDS } from '../enterprise/common/recipes/words.mjs'
import { PAUSE_MAIL_WORDS } from '../enterprise/server/recipes/pause-mail.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import SYNC from '../enterprise/recipes/github-mermaid-sync/index.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const DAY = 24 * 3600 * 1000
const FILES = { 'package.json': '{"name":"api"}', 'src/index.ts': 'export const a = 1\n' }
const asks = (gh) => gh.calls.filter((c) => /\/collaborators\//.test(c.path)).map((c) => c.path)

function world({ signedIn = {}, already, apiUrl, recipes = [G1] } = {}) {
  let at = Date.UTC(2026, 11, 30, 12)
  const gh = createFakeGithub({ now: () => at })
  for (const name of ['acme/api', 'acme/web', 'acme/pay']) gh.addRepo(name, { files: FILES })
  gh.people.set('ana-gh', { id: 501, login: 'ana-gh', repos: ['acme/api', 'acme/web'] })
  gh.people.set('mo-gh', { id: 502, login: 'mo-gh', repos: ['acme/api', 'acme/web', 'acme/pay'] })
  const net = { down: null, when: null, gone: false }
  const fetch = async (url, init) => {
    if (net.down?.test(`${url}`) || net.when?.(`${url}`)) return new Response('{}', { status: net.status || 502 })
    if (`${url}`.includes('/login/oauth/access_token')) return new Response(JSON.stringify({ access_token: `ghu_${JSON.parse(init.body).code}` }), { status: 200 })
    if (/\/user\/installations\?/.test(`${url}`)) return new Response(JSON.stringify({ installations: net.gone ? [] : [{ id: 42, account: { login: 'acme' } }] }), { status: 200 })
    return gh.fetch(url, init)
  }
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const settings = { appId: '1', slug: 'slatebox', clientId: 'Iv1.t', clientSecret: 'cs', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_people_test', ...(apiUrl && { apiUrl }) }
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const refs = {}
  const vendor = createVendor({
    collections, settings: () => settings, fetch, now: () => at, origin: () => 'https://app.test',
    personFor: async (req) => req.headers['x-slatebox-login-token'] || null,
    signInOf: async (userId) => signedIn[userId] || null,
    linked: (userId, id) => refs.w.service.githubConnected(userId, id),
    ...(already && { already }),
  })
  const w = createRecipeWorld({ recipes, realVendors: { github: vendor }, now: at })
  refs.w = w
  const ana = w.person('ana')
  const mo = w.person('mo')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  w.projects.share(drive, 'mo', 'manager')
  const tick = (ms) => { at += ms; w.advance(ms) }
  /** Installs, or connects again: GitHub's page, then Slatebox's. login: who GitHub has signed in. */
  let visits = 0
  const connect = async (userId, login) => {
    const url = new URL(await vendor.installUrl(userId, drive))
    const again = url.pathname === '/login/oauth/authorize'
    visits += 1
    gh.people.set(`${login}-${visits}`, gh.people.get(login)) // the visit's own code and token
    const res = { status() { return this }, setHeader() {}, json(body) { this.sent = body; return this } }
    await vendor.routes().find((r) => r.method === 'POST' && r.path === '/integrations/github/installed')
      .handler({ headers: { 'x-slatebox-login-token': userId }, body: { state: url.searchParams.get('state'), code: `${login}-${visits}`, ...(!again && { installation_id: '42' }) } }, res)
    return { again, ...res.sent }
  }
  const make = (person, repos = ['acme/api']) => w.service.create(person, drive, { recipeId: 'github-architecture', config: { repos, labels: false } })
  const on = async (person, repos) => {
    const { recipe } = await make(person, repos)
    await w.service.activate(person, recipe.instanceId)
    return recipe.instanceId
  }
  const run = async (id) => {
    await w.service.runNow(ana, id, { reason: 'Run now' }).catch(() => null)
    return (await w.drain()).at(-1)
  }
  const row = (id) => w.store.instances.findOne({ _id: id })
  const slates = async (id) => Object.keys((await row(id)).slateMap || {}).length
  return { gh, net, vendor, w, ana, mo, drive, tick, connect, make, on, run, row, slates }
}
/** Connected before Slatebox kept who a person is on GitHub. */
async function before(t, userId = 'ana') {
  await t.vendor.stores.installations.upsert('42', { account: 'acme', repos: ['acme/api', 'acme/web', 'acme/pay'], allRepos: false, suspended: false })
  await t.vendor.stores.installations.linkUser('42', userId)
}

test('connecting keeps who they are on GitHub; picking offers what they see there', async () => {
  const t = world()
  assert.equal((await t.connect('ana', 'ana-gh')).location, `/projects/${t.drive}?github=installed`)
  assert.deepEqual((await t.vendor.stores.installations.get('42')).people.ana, { id: '501', login: 'ana-gh', repos: ['acme/api', 'acme/web'] })
  assert.deepEqual((await t.vendor.repoOptions('ana')).map((o) => o.value), ['acme/api', 'acme/web'])
  assert.deepEqual((await t.vendor.stores.installations.forUser('ana'))[0].repos, ['acme/api', 'acme/web'])
  await assert.rejects(t.make(t.ana, ['acme/pay']), (e) => /GitHub says you can't open acme\/pay/.test(e.message) && !e.retryable)
  assert.equal((await t.vendor.repoCheck('ana', 'acme/pay')).installed, false)
  assert.equal((await t.vendor.repoCheck('ana', 'acme/api')).canRead, true)
  t.gh.people.get('ana-gh').reads = ['acme/api']
  assert.equal((await t.vendor.repoCheck('ana', 'acme/api')).writeStop, 'person_cannot_write')
  t.gh.people.get('ana-gh').repos = ['acme/web']
  await assert.rejects(t.make(t.ana, ['acme/api']), /can't open acme\/api/)
  assert.ok((await t.make(t.ana, ['acme/web'])).recipe.instanceId)
})

test('a run asks GitHub once for each repository, and the next run asks again', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana, ['acme/api', 'acme/web'])
  t.gh.reset()
  assert.equal((await t.w.drain()).at(-1).state, 'done')
  assert.deepEqual(asks(t.gh).sort(), ['/repos/acme/api/collaborators/ana-gh/permission', '/repos/acme/web/collaborators/ana-gh/permission'])
  t.tick(3600e3); t.gh.reset()
  await t.run(id)
  assert.equal(asks(t.gh).length, 2)
})

test('a repository the App cannot open is left out of the run, the others go on', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  const instance = { ownerId: 'ana', recipeId: 'github-architecture', match: { github: { installationId: '42', repos: ['acme/api', 'acme/web'] } } }
  const signal = () => new AbortController().signal
  for (const status of [404, 403]) {
    Object.assign(t.net, { status, down: /\/repos\/acme\/web/ })
    const run = signal()
    const github = await t.vendor.session(instance, { signal: run })
    assert.equal((await github.head('acme/api')).defaultBranch, 'main', `${status}`)
    // the person was not asked about: shut until the next run, also when it is there again
    t.gh.people.get('ana-gh').repos = ['acme/api']
    t.net.down = null
    for (const read of [() => github.head('acme/web'), () => github.contents('acme/web', 'README.md', 'main'), () => github.archive('acme/web', 'main')]) await assert.rejects(read, { status: 404 })
    await assert.rejects(async () => (await t.vendor.session(instance, { signal: run })).head('acme/web'), { status: 404 })
    await assert.rejects(t.vendor.session(instance, { signal: signal() }), { pauseReason: 'repo_access' })
    t.gh.people.get('ana-gh').repos = ['acme/api', 'acme/web']
    assert.equal((await (await t.vendor.session(instance, { signal: signal() })).head('acme/web')).defaultBranch, 'main')
    // nothing is written there meanwhile
    t.net.down = /\/repos\/acme\/web/
    for (const kind of ['github.pull_request', 'github.pr_comment']) assert.deepEqual(await t.vendor.perform({ kind, target: { repo: 'acme/web' }, body: {} }, { instance }), { refused: 'repo_access_lost' })
    const seen = await t.vendor.repoCheck('ana', 'acme/web')
    assert.deepEqual([seen.installed, seen.canRead, seen.writeStop], [true, false, undefined])
    t.net.down = null
  }
  assert.equal(t.gh.writes().length, 0)
})

test('a repository the App cannot open is picked only by who has it in a recipe already', async () => {
  for (const allRepos of [false, true]) {
    const signedIn = { ana: { id: 501, login: 'ana-gh' } }
    const refs = {}
    const t = world({ signedIn, already: async (ownerId, repo, id) => Boolean(await refs.t.w.store.instances.findOne({ ownerId, state: { $ne: 'deleted' }, 'match.github.installationId': id, 'match.github.repos': repo })) })
    refs.t = t
    await t.vendor.stores.installations.upsert('42', { account: 'acme', repos: allRepos ? [] : ['acme/api', 'acme/web', 'acme/pay'], allRepos, suspended: false })
    await t.vendor.stores.installations.linkUser('42', 'ana')
    await t.make(t.ana, ['acme/web'])
    Object.assign(t.net, { status: 404, down: /\/repos\/acme\/(pay|web)/ })
    await assert.rejects(t.make(t.ana, ['acme/api', 'acme/pay']), /can't read acme\/pay: give the Slatebox GitHub App access to it on GitHub, or leave it out/)
    const picked = (repos) => t.vendor.resolveMatch({ github: { repos } }, 'ana')
    await assert.rejects(picked(['acme/pay', 'acme/web']), { code: 'repo_unreadable', message: /read acme\/pay:/ })
    assert.equal((await picked(['acme/api', 'acme/web'])).github.installationId, '42', 'their own recipe holds it: it can still be changed')
    await assert.rejects(t.vendor.resolveMatch({ github: { repos: ['acme/web'] } }, 'mo'), { status: 409 })
  }
})

test('it pauses with its reason, its slates stay, and it can be taken over', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana)
  await t.w.drain()
  const kept = await t.slates(id)
  t.gh.people.get('ana-gh').repos = []
  t.tick(3600e3)
  await t.run(id)
  let row = await t.row(id)
  assert.deepEqual([row.state, row.pausedReason, row.nextDueAt], ['paused', 'repo_access', null])
  assert.equal(await t.slates(id), kept)
  assert.equal(instanceChip(row).label, 'No access on GitHub')
  assert.ok(canTakeOver(row))
  // resumed too early it pauses again; once GitHub lets them in, it goes on
  await t.w.service.resume(t.ana, id); await t.run(id)
  assert.equal((await t.row(id)).pausedReason, 'repo_access')
  t.gh.people.get('ana-gh').repos = ['acme/api']
  await t.w.service.resume(t.ana, id); t.tick(3600e3); await t.run(id)
  assert.equal((await t.row(id)).state, 'active')
  // taken over
  await t.connect('mo', 'mo-gh')
  await t.w.service.transfer(t.mo, id)
  await t.w.service.resume(t.mo, id)
  t.tick(3600e3); t.gh.reset()
  await t.w.service.runNow(t.mo, id, { reason: 'Run now' }); await t.w.drain()
  row = await t.row(id)
  assert.deepEqual([row.ownerId, row.state], ['mo', 'active'])
  assert.deepEqual([...new Set(asks(t.gh))], ['/repos/acme/api/collaborators/mo-gh/permission'])
})

test('a new name on GitHub', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana)
  const person = t.gh.people.get('ana-gh')
  t.gh.people.delete('ana-gh'); person.login = 'ana-new'; t.gh.people.set('ana-new', person)
  assert.equal((await t.w.drain()).at(-1).state, 'done')
  t.gh.people.set('ana-gh', { id: 900, login: 'ana-gh', repos: ['acme/api'] })
  person.repos = []
  t.tick(3600e3); await t.run(id)
  assert.equal((await t.row(id)).pausedReason, 'repo_access')
})

test('GitHub not answering is tried again and pauses nothing', async () => {
  for (const status of [502, 403, 429]) {
    const t = world()
    await t.connect('ana', 'ana-gh')
    const id = await t.on(t.ana)
    t.net.down = /\/collaborators\//; t.net.status = status
    await t.w.drain(1)
    assert.equal((await t.row(id)).state, 'active', `${status}`)
    const [again] = await t.w.store.runs.find({ instanceId: id, state: 'queued' }).toArray()
    assert.ok(again, `${status}: it waits to try again`)
    t.net.down = null; t.tick(120e3)
    assert.equal((await t.w.drain()).at(-1).state, 'done')
  }
})

test('connected before: it goes on for 30 days and says so, then pauses until they connect again, by one click', async () => {
  const t = world()
  await before(t)
  assert.deepEqual(await t.vendor.repoOptions('ana'), [])
  const id = await t.on(t.ana)
  await t.w.drain()
  const { recipe } = await t.w.service.get(t.ana, id)
  assert.equal(recipe.connectAgainBy, new Date(Date.UTC(2027, 0, 29, 12)).toISOString())
  assert.equal(connectGithub(recipe), 'Connect GitHub again: until you do, this recipe writes nothing to your repositories, and after January 29 it pauses.')
  t.tick(29 * DAY); await t.run(id)
  assert.equal((await t.row(id)).state, 'active')
  const kept = await t.slates(id)
  t.tick(2 * DAY); await t.run(id)
  const row = await t.row(id)
  assert.deepEqual([row.state, row.pausedReason], ['paused', 'connect_github'])
  assert.equal(connectGithub(row), 'Connect GitHub again and it goes on.')
  assert.equal(await t.slates(id), kept)
  assert.equal(asks(t.gh).length, 0)
  const back = await t.connect('ana', 'ana-gh')
  assert.deepEqual([back.again, back.location], [true, `/projects/${t.drive}?github=installed`])
  assert.equal((await t.row(id)).state, 'active')
  assert.equal((await t.w.service.get(t.ana, id)).recipe.connectAgainBy, undefined)
  assert.match(await t.vendor.installUrl('ana'), /\/apps\/slatebox\/installations\/new\?/)
})

test('connected before: what goes on', async () => {
  const t = world({ already: async (_userId, repo, id) => id === '42' && repo === 'acme/api' })
  await before(t)
  assert.ok((await t.make(t.ana, ['acme/api'])).recipe.instanceId)
  await assert.rejects(t.make(t.ana, ['acme/pay']), /Connect GitHub again/)
})

test('signed in to Slatebox with GitHub: asked by that id at once, without a click', async () => {
  const t = world({ signedIn: { ana: { id: '501', login: 'ana-gh' } } })
  await before(t)
  const id = await t.on(t.ana)
  await t.w.drain()
  assert.equal((await t.w.service.get(t.ana, id)).recipe.connectAgainBy, undefined)
  t.gh.people.get('ana-gh').repos = []
  t.tick(3600e3); await t.run(id)
  assert.equal((await t.row(id)).pausedReason, 'repo_access')
})

test('a GitHub server of one\'s own', async () => {
  const t = world({ apiUrl: 'https://github.acme.test/api', signedIn: { ana: { id: '502', login: 'mo-gh' } } })
  await before(t)
  const doc = await t.vendor.stores.installations.get('42')
  assert.ok(await t.vendor.connectAgainBy({ ownerId: 'ana', match: { github: { installationId: doc._id } } }))
})

test('a change waiting for a yes', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  const instance = { ownerId: 'ana', recipeId: 'github-pr-impact', match: { github: { installationId: '42', repos: ['acme/api'] } } }
  const write = { kind: 'github.check_run', key: 'k', target: { repo: 'acme/api', headSha: 'a'.repeat(40) }, body: { title: 'Architecture', summary: 's' } }
  t.gh.people.get('ana-gh').repos = []
  await assert.rejects(t.vendor.perform(write, { instance }), { code: 'repo_access' })
  assert.deepEqual(t.gh.writes(), [])
  t.gh.people.get('ana-gh').repos = ['acme/api']
  assert.ok((await t.vendor.perform(write, { instance })).ref)
})

const API = { github: { installationId: '42', repos: ['acme/api'] } }
const SHA = 'a'.repeat(40)
const CHANGES = {
  'github.commit': { target: { repo: 'acme/api', branch: 'slatebox/docs' }, body: { message: 'Update', files: [{ path: 'docs/a.md', content: '# A\n' }] } },
  'github.pull_request': { target: { repo: 'acme/api', branch: 'slatebox/docs' }, body: { title: 'Update', body: 'b', files: [{ path: 'docs/a.md', content: '# A\n' }] } },
  'github.check_run': { target: { repo: 'acme/api', headSha: SHA }, body: { title: 'Architecture', summary: 's' } },
  'github.pr_comment': { target: { repo: 'acme/api', number: 7 }, body: { markdown: 'hello', text: 'hello' } },
}

test('each change on GitHub asks right before it, whatever the run heard at its start', async () => {
  for (const [kind, change] of Object.entries(CHANGES)) {
    const t = world()
    await t.connect('ana', 'ana-gh')
    const instance = { ownerId: 'ana', recipeId: 'github-mermaid-sync', match: API }
    const write = { kind, key: 'k', ...change }
    const { signal } = new AbortController()
    const perform = () => t.vendor.perform(write, { instance, signal, grant: { scope: { repos: ['acme/api'], branch: 'slatebox/docs', paths: ['docs/**'] } } })
    await t.vendor.session(instance, { signal })
    t.gh.people.get('ana-gh').reads = ['acme/api']
    t.gh.reset()
    if (kind === 'github.pr_comment') {
      assert.ok((await perform()).ref, kind)
      write.body = { ...write.body, markdown: 'hello again' }
    } else {
      assert.deepEqual(await perform(), { refused: 'person_cannot_write' }, kind)
      assert.deepEqual(t.gh.writes(), [], kind)
    }
    assert.equal(asks(t.gh).length, 1, kind)
    // nothing said, nothing written
    t.net.down = /\/collaborators\//; t.gh.reset()
    await assert.rejects(perform(), (e) => e.retryable && e.unwritten, kind)
    assert.deepEqual(t.gh.writes(), [], kind)
    t.net.down = null
    t.gh.people.get('ana-gh').repos = []
    await assert.rejects(perform(), { code: 'repo_access' }, kind)
    assert.deepEqual(t.gh.writes(), [], kind)
    t.gh.people.set('ana-gh', { id: 501, login: 'ana-gh', repos: ['acme/api'] })
    await perform().catch((e) => assert.ok(!e.unwritten, `${kind}: ${e.message}`))
    assert.ok(t.gh.writes().length > 0, kind)
  }
})

test('connected before: it reads on and writes once they connect again', async () => {
  const t = world()
  await before(t)
  const instance = { ownerId: 'ana', recipeId: 'github-pr-impact', match: API }
  const write = { kind: 'github.check_run', key: 'k', ...CHANGES['github.check_run'] }
  assert.ok(await t.vendor.session(instance))
  for (const [kind, change] of Object.entries(CHANGES)) assert.deepEqual(await t.vendor.perform({ kind, key: 'k', ...change }, { instance }), { refused: 'connect_to_write' }, kind)
  assert.deepEqual(t.gh.writes(), [])
  assert.equal((await t.vendor.repoCheck('ana', 'acme/api')).writeStop, 'connect_to_write')
  await t.connect('ana', 'ana-gh')
  assert.ok((await t.vendor.perform(write, { instance })).ref)
  assert.equal((await t.vendor.repoCheck('ana', 'acme/api')).writeStop, undefined)
})

/** A recipe that keeps a slate and proposes one check mark on GitHub each run. */
const MARKS = {
  ...G1,
  manifest: { ...G1.manifest, writes: [{ ...IMPACT.manifest.writes[0], kind: 'github.check_run' }] },
  run: async (ctx) => ({ ...(await G1.run(ctx)), writes: [{ kind: 'github.check_run', key: 'mark', ...CHANGES['github.check_run'] }] }),
}

test('a run that may not write says so and goes on reading', async () => {
  const t = world({ recipes: [MARKS] })
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana)
  await t.w.permissions.grant('ana', await t.row(id), 'github.check_run', { repos: ['acme/api'] })
  t.gh.people.get('ana-gh').reads = ['acme/api']
  await t.w.drain()
  let row = await t.row(id)
  assert.deepEqual([row.state, row.lastRun.outcome], ['active', 'partial'])
  assert.equal(row.lastRun.note.text, `acme/api: ${REPO_SYNC_ERRORS.person_cannot_write.words}`)
  assert.ok(await t.slates(id) > 0)
  assert.deepEqual(t.gh.writes(), [])
  // GitHub silent at the change only: tried again later
  t.gh.people.get('ana-gh').reads = []
  let asked = 0
  t.net.when = (url) => /\/collaborators\//.test(url) && (asked += 1) > 1
  t.tick(3600e3); await t.w.service.runNow(t.ana, id, { reason: 'Run now' }); await t.w.drain(1)
  assert.deepEqual(t.gh.writes(), [])
  assert.equal((await t.w.store.runs.find({ instanceId: id, state: 'queued' }).toArray()).length, 1)
  t.net.when = null; t.tick(120e3); await t.w.drain()
  row = await t.row(id)
  assert.deepEqual([row.state, row.lastRun.outcome, t.gh.writes().length > 0], ['active', 'done', true])
})

test('a yes that cannot be written now keeps its card', async () => {
  const t = world({ recipes: [MARKS] })
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana)
  await t.w.drain()
  const card = () => t.w.store.cards.findOne({ instanceId: id, kind: 'github.check_run' })
  const { _id } = await card()
  const yes = () => t.w.service.decideWrite(t.ana, _id, 'approve')
  t.gh.people.get('ana-gh').reads = ['acme/api']
  await assert.rejects(yes(), (e) => e.code === 'person_cannot_write' && /Ask an admin/.test(e.message))
  assert.equal((await card()).state, 'waiting')
  t.net.down = /\/collaborators\//
  await assert.rejects(yes(), /did not answer, so nothing was written/)
  t.net.down = null
  t.gh.people.get('ana-gh').repos = []
  await assert.rejects(yes(), { code: 'repo_access' })
  assert.deepEqual([(await card()).state, t.gh.writes()], ['waiting', []])
  t.gh.people.set('ana-gh', { id: 501, login: 'ana-gh', repos: ['acme/api'] })
  assert.equal((await yes()).state, 'done')
  assert.equal((await card()).state, 'done')
})

test('a yes while somebody else saves keeps its card, and says so', async () => {
  const target = { repo: 'acme/api', branch: 'refs/heads/slatebox/docs' }
  const PULL = { ...MARKS, manifest: { ...MARKS.manifest, writes: [{ ...IMPACT.manifest.writes[0], kind: 'github.pull_request' }] }, run: async (ctx) => ({ ...(await G1.run(ctx)), writes: [{ kind: 'github.pull_request', key: 'p', target, body: { title: 't', files: [{ path: 'docs/a.md', content: 'x' }] } }] }) }
  const t = world({ recipes: [PULL] })
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana)
  await t.w.drain()
  const card = () => t.w.store.cards.findOne({ instanceId: id, kind: 'github.pull_request' })
  const { _id } = await card()
  const yes = () => t.w.service.decideWrite(t.ana, _id, 'approve')
  Object.assign(t.net, { status: 422, when: (url) => /\/git\/refs/.test(url) })
  await assert.rejects(yes(), { code: 'saved_meanwhile', message: REPO_SYNC_ERRORS.saved_meanwhile.words })
  assert.equal((await card()).state, 'waiting')
  Object.assign(t.net, { status: null, when: null })
  assert.deepEqual([(await yes()).state, (await card()).state], ['done', 'done'])
})

test('said in the app only', () => {
  for (const reason of ['connect_github', 'repo_access']) {
    assert.ok(PAUSE_REASON_WORDS[reason])
    assert.equal(PAUSE_MAIL_WORDS[reason], undefined)
  }
})

test('an account that ends is not named any more', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh'); await t.connect('mo', 'mo-gh')
  await t.vendor.stores.installations.forgetPerson('ana')
  const doc = await t.vendor.stores.installations.get('42')
  assert.deepEqual([doc.users, Object.keys(doc.people)], [['mo'], ['mo']])
})

test('nobody is named longer than their recipes need', async () => {
  const t = world()
  const kept = async () => Object.keys((await t.vendor.stores.installations.get('42')).people || {})
  const sweep = () => t.vendor.stores.installations.forgetUnused(async (id) => (await t.w.store.instances.find({ 'match.github.installationId': id }).toArray()).map((row) => row.ownerId))
  await t.connect('ana', 'ana-gh'); await t.connect('mo', 'mo-gh')
  const id = await t.on(t.ana)
  await sweep(); t.tick(28 * DAY); await sweep()
  assert.deepEqual(await kept(), ['ana', 'mo'])
  await t.connect('mo', 'mo-gh') // the days begin again
  t.tick(2 * DAY); await sweep()
  assert.deepEqual(await kept(), ['ana', 'mo'])
  t.tick(29 * DAY); await sweep()
  assert.deepEqual([await kept(), (await t.vendor.stores.installations.get('42')).users], [['ana'], ['ana']])
  await t.w.service.remove(t.ana, id)
  await sweep(); t.tick(10 * DAY)
  const again = await t.on(t.ana)
  await sweep(); t.tick(25 * DAY); await sweep()
  assert.deepEqual(await kept(), ['ana'])
  await t.w.service.remove(t.ana, again)
  await sweep(); t.tick(29 * DAY); await sweep()
  assert.deepEqual(await kept(), [])
  assert.match(await t.vendor.installUrl('ana'), /\/installations\/new\?/)
})

test('taking a recipe over is picking its repositories', async () => {
  const t = world({ already: async (userId, repo) => Boolean(await t.w.store.instances.findOne({ ownerId: userId, 'match.github.repos': repo })) })
  await before(t, 'mo')
  t.gh.people.get('ana-gh').repos = ['acme/pay']
  await t.connect('ana', 'ana-gh')
  const id = await t.on(t.ana, ['acme/pay'])
  await assert.rejects(t.w.service.transfer(t.mo, id), /Connect GitHub again/)
  assert.deepEqual([(await t.row(id)).ownerId, (await t.row(id)).state], ['ana', 'active'])
  await assert.rejects(t.make(t.mo, ['acme/pay']), /Connect GitHub again/)
  t.gh.people.get('mo-gh').repos = ['acme/api']
  await t.connect('mo', 'mo-gh')
  await assert.rejects(t.w.service.transfer(t.mo, id), /can't open acme\/pay/)
  t.gh.people.get('mo-gh').repos = ['acme/pay']
  await t.w.service.transfer(t.mo, id)
  assert.deepEqual([(await t.row(id)).ownerId, (await t.row(id)).match.github.installationId], ['mo', '42'])
})

test('an installation GitHub does not show them: the next press goes to the install page', async () => {
  const t = world()
  await before(t)
  const id = await t.on(t.ana)
  t.net.gone = true
  assert.deepEqual(await t.connect('ana', 'ana-gh'), { again: true, location: `/projects/${t.drive}?github=refused` })
  assert.match(await t.vendor.installUrl('ana'), /\/apps\/slatebox\/installations\/new\?/)
  t.tick(2 * 3600e3)
  assert.match(await t.vendor.installUrl('ana'), /\/login\/oauth\/authorize\?/)
  await t.run(id)
  assert.equal((await t.row(id)).state, 'active')
  t.net.gone = false
  assert.equal((await t.connect('ana', 'ana-gh')).location, `/projects/${t.drive}?github=installed`)
  assert.equal((await t.vendor.repoOptions('ana')).length, 2)
})

test('several waited: one that cannot go on keeps none of the others', async () => {
  const t = world()
  await before(t)
  const [a, b] = [await t.on(t.ana, ['acme/api']), await t.on(t.ana, ['acme/web'])]
  await t.w.drain()
  t.tick(31 * DAY); await t.run(a); await t.run(b)
  assert.deepEqual([(await t.row(a)).pausedReason, (await t.row(b)).pausedReason], ['connect_github', 'connect_github'])
  await t.w.store.instances.updateOne({ _id: a }, { $set: { recipeId: 'gone' } })
  await t.connect('ana', 'ana-gh')
  assert.equal((await t.row(b)).state, 'active')
})

test('a repository that came after connecting is offered when GitHub lets them open it', async () => {
  const t = world()
  await t.connect('ana', 'ana-gh')
  t.gh.addRepo('acme/new', { files: FILES })
  await t.vendor.stores.installations.setRepos('42', { added: ['acme/new'] })
  assert.deepEqual((await t.vendor.repoOptions('ana')).map((o) => o.value), ['acme/api', 'acme/web'])
  t.gh.people.get('ana-gh').repos.push('acme/new')
  assert.deepEqual((await t.vendor.repoOptions('ana')).map((o) => o.value), ['acme/api', 'acme/new', 'acme/web'])
  assert.deepEqual((await t.vendor.stores.installations.forUser('ana'))[0].repos, ['acme/api', 'acme/new', 'acme/web'])
})

test('Sync to GitHub where its person may not write now: it says so, does not pause, and writes the same files later', async () => {
  const t = world({ recipes: [{ manifest: testGraph.manifest, run: testGraph.run }, SYNC] })
  await t.connect('ana', 'ana-gh')
  const { recipe } = await t.w.service.create(t.ana, t.drive, { recipeId: 'test-graph', config: { repo: 'acme/api' } })
  const id = recipe.instanceId
  const slate = await t.w.projects.api.createSlate('ana', t.drive, { name: 'Service map', source: 'recipe' })
  await t.w.store.instances.updateOne({ _id: id }, { $set: { slateMap: { map: slate.slateId }, state: 'active', firstRunKept: true } })
  t.gh.people.get('ana-gh').reads = ['acme/web']
  await t.w.service.setRepoSync(t.ana, id, { repoSync: { on: true, repo: 'acme/web', folder: 'docs/map/', mode: 'branch', branch: 'slatebox/map' } })
  const keeper = () => t.w.store.instances.findOne({ recipeId: 'github-mermaid-sync' })
  for (let k = 0; k < 6; k += 1) {
    await t.w.service.saveNow(t.ana, id).catch(() => null)
    await t.w.drain(); t.tick(3600e3)
  }
  const { last, state } = await t.w.service.repoSyncStatus(t.ana, id)
  assert.deepEqual([(await keeper()).failures, (await keeper()).lastRun.outcome], [0, 'partial'])
  assert.deepEqual([(await keeper()).state, state, last.error.code, last.written], ['active', 'failing', 'person_cannot_write', 0])
  assert.deepEqual(t.gh.writes(), [])
  delete t.gh.people.get('ana-gh').reads
  await t.w.service.saveNow(t.ana, id); await t.w.drain()
  assert.ok(t.gh.writes().length > 0)
  assert.equal((await t.w.service.repoSyncStatus(t.ana, id)).last.error, null)
})

test('connected again: what waited is made at once', async () => {
  const t = world({ recipes: [MARKS] })
  await before(t)
  const id = await t.on(t.ana)
  await t.w.permissions.grant('ana', await t.row(id), 'github.check_run', { repos: ['acme/api'] })
  await t.w.drain()
  const { lastRun, state } = await t.row(id)
  assert.deepEqual([state, lastRun.outcome, lastRun.note.text], ['active', 'partial', `acme/api: ${REPO_SYNC_ERRORS.connect_to_write.words}`])
  assert.deepEqual(t.gh.writes(), [])
  t.tick(3600e3)
  await t.connect('ana', 'ana-gh'); await t.w.drain()
  assert.equal((await t.row(id)).lastRun.outcome, 'done')
  assert.ok(t.gh.writes().length > 0)
})

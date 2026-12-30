// Living architecture for a new user, end to end through the real recipes runtime and the real GitHub vendor
// over a fake GitHub (DOGFOOD-ARCH 1-3, 2026-12-05, found running it on Slatebox's own repositories):
//   1. the wizard's Preview draws the slates (links resolved before the preview, as Turn on saves them)
//   2. out of agent credits, the run draws from the code alone and ends partial, saying so with what helps;
//      a recipe that cannot draw without its agent says the meter's real reason
//   3. a repository the GitHub App cannot read is skipped with a note naming it, the others are drawn; none
//      readable fails with those words; the picker marks it and never ticks it, nor every repository
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-living-arch-launch.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import I1 from '../enterprise/recipes/github-infrastructure/index.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { meterRefusal, withRecipeAI } from '../enterprise/server/recipes/metering.mjs'
import { defaultOptions, defaultPicks } from '../enterprise/common/recipes/install-plan.mjs'
import { defaultName } from '../enterprise/server/recipes/service.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub, linkPerson } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const GONE = 'acme/slatebox-home'
const WEB = 'acme/web'

function githubWorld(clock, { extra = [] } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: clock })
  github.addRepo(REPO, { files: FILES })
  for (const name of extra) github.addRepo(name, { files: FILES })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: clock, origin: () => 'https://app.test', later: () => {},
  })
  return { github, vendor }
}

// A meter that refuses to start: the person's Pro credits for the month are used up (a Meteor.Error: code on .error).
// (as metering/meteor.js refusalError makes it: its details carry the pay action)
const outOfCredits = async () => { throw Object.assign(new Error('Your Slatebox Pro agent credits for this month are used up. [ai-month]'), { error: 'ai-month', reason: 'Your Slatebox Pro agent credits for this month are used up.', details: { pay: 'topup' } }) }

async function setup({ repos = [REPO], stored = repos, extra = [], withAI, recipes = [G1, I1] } = {}) {
  const at = Date.UTC(2026, 11, 5, 12)
  const gh = githubWorld(() => at, { extra })
  const w = createRecipeWorld({ recipes, realVendors: { github: gh.vendor }, now: at, ...(withAI && { withAI: withAI((instance) => w.recipeFor(instance)?.manifest || null) }) })
  w.recipeFor = (instance) => recipes.find((r) => r.manifest.id === instance.recipeId) || null
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Architecture' })
  await gh.vendor.stores.installations.upsert('42', { account: 'acme', repos: stored, allRepos: false, suspended: false })
  await linkPerson(gh.github, gh.vendor.stores.installations, 'ana')
  return { w, gh, drive, ana: w.person('ana') }
}

const why = (x) => JSON.stringify({ state: x?.state, error: x?.run?.error || x?.error || null, log: (x?.run?.log || x?.log || []).map((l) => `${l.code}: ${l.msg}`) })

test('1. the wizard\'s Preview draws Living architecture (links resolved first), and Turn on saves the same slates', async () => {
  const { w, drive, ana } = await setup()
  const shown = {}
  for (const [recipeId, config] of [['github-architecture', { repos: [REPO], labels: false }], ['github-infrastructure', { repos: [REPO] }]]) {
    const { recipe } = await w.service.create(ana, drive, { recipeId, config })
    const preview = await w.service.preview(ana, recipe.instanceId)
    assert.ok(['done', 'partial'].includes(preview.state), `${recipeId}: ${JSON.stringify(preview.log)}`)
    assert.ok(preview.slates.some((s) => s.slate.nodes.length > 0), `${recipeId}: the preview shows slates with notes`)
    shown[recipeId] = { instanceId: recipe.instanceId, preview }
  }
  assert.equal(w.projects.slates.size, 0, 'a preview makes no slate')
  const { instanceId, preview } = shown['github-architecture']
  await w.service.activate(ana, instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  const made = Object.keys((await w.store.instances.findOne({ _id: instanceId })).slateMap)
  for (const s of preview.slates) assert.ok(made.includes(s.key ? `${s.role}/${s.key}` : s.role), `Turn on saves what Preview showed: ${s.role}/${s.key}`)
})

test('2. out of agent credits: Living architecture draws from the code alone, ends partial and says what helps', async () => {
  const { w, drive, ana } = await setup({ withAI: (manifestFor) => withRecipeAI(outOfCredits, manifestFor) })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: true } })
  const preview = await w.service.preview(ana, recipe.instanceId)
  assert.equal(preview.state, 'partial', JSON.stringify(preview.log))
  assert.ok(preview.slates.some((s) => s.role === 'arch-containers' && s.slate.nodes.length > 0), 'the Containers view is drawn from the code')
  assert.equal(preview.note?.action, 'credits')
  assert.match(preview.note.text, /Drawn from your code only; agent labels are off because your agent credits ran out/)
  assert.ok(preview.log.some((l) => l.code === 'out_of_credits'))
  assert.equal(w.aiCalls.length, 0, 'the agent was never asked')

  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'partial', why(first))
  assert.equal(first.run.note?.action, 'credits')
  const instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  assert.equal(instance.lastRun.outcome, 'partial')
  assert.match(instance.lastRun.note.text, /code only/)
  assert.ok(Object.keys(instance.slateMap).some((k) => k.startsWith('arch-containers/')), 'its slates are made')
})

test('2b. a recipe that cannot draw without its agent: the preview says the meter\'s real reason and what helps', async () => {
  const recipe = { manifest: testGraph.manifest, run: testGraph.run }
  const w = createRecipeWorld({ recipes: [recipe], vendors: { github: { tree: async () => ({ nodes: [{ key: 'a', text: 'a' }], edges: [], sha: 'abc1234' }) } }, withAI: withRecipeAI(outOfCredits, () => testGraph.manifest) })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'P' })
  const ana = w.person('ana')
  const { recipe: made } = await w.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: 'acme/api', summarize: true } })
  await assert.rejects(w.service.preview(ana, made.instanceId), (e) => {
    assert.equal(e.code, 'preview_failed')
    assert.match(e.message, /The agent could not start: Your Slatebox Pro agent credits for this month are used up\. Add your own key or top up\./)
    assert.deepEqual(e.details, { code: 'ai-month', action: 'credits' })
    return true
  })
})

test('3. a repository the GitHub App cannot read is skipped with a note; the others are drawn', async () => {
  const { w, drive, ana } = await setup({ repos: [REPO, GONE, WEB], extra: [WEB] })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO, GONE, WEB], labels: false } })
  const preview = await w.service.preview(ana, recipe.instanceId)
  assert.equal(preview.state, 'partial', JSON.stringify(preview.log))
  assert.equal(preview.note?.action, 'github-access')
  assert.match(preview.note.text, new RegExp(`Slatebox can't read ${GONE}: give the Slatebox GitHub App access to it on GitHub, or leave it out\\.`))
  for (const repo of [REPO, WEB]) assert.ok(preview.slates.some((s) => s.role === 'arch-containers' && s.key === repo), `${repo} is drawn`)
  assert.ok(!preview.slates.some((s) => s.key === GONE), 'nothing for the repository it cannot read')

  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.equal(first.state, 'partial', why(first))
  assert.equal((await w.store.instances.findOne({ _id: recipe.instanceId })).lastRun.note.action, 'github-access')

  // infrastructure too
  const { recipe: infra } = await w.service.create(ana, drive, { recipeId: 'github-infrastructure', config: { repos: [REPO, GONE] } })
  const shown = await w.service.preview(ana, infra.instanceId)
  assert.equal(shown.state, 'partial', JSON.stringify(shown.log))
  assert.ok(shown.log.some((l) => l.code === 'repo_unreadable' && l.msg.includes(GONE)))
})

test('3b. none of its repositories readable: the run fails saying so, never a bare "failed"', async () => {
  const { w, drive, ana } = await setup({ repos: [GONE] })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [GONE], labels: false } })
  await assert.rejects(w.service.preview(ana, recipe.instanceId), (e) => {
    assert.equal(e.code, 'preview_failed')
    assert.match(e.message, /Slatebox can't read acme\/slatebox-home/)
    assert.deepEqual(e.details, { code: 'repo_unreadable', action: 'github-access' })
    return true
  })
})

test('3c. the picker marks a repository the App cannot read and ticks none of several', async () => {
  const { gh } = await setup({ repos: [REPO, GONE, WEB], extra: [WEB] })
  const options = await gh.vendor.repoOptions('ana')
  assert.deepEqual(options.map((o) => [o.value, Boolean(o.unreadable)]), [[REPO, false], [GONE, true], [WEB, false]])
  assert.match(options.find((o) => o.unreadable).hint, /give the Slatebox GitHub App access to it on GitHub/)
  assert.deepEqual(defaultPicks(G1.manifest, { repos: options }), {}, 'nothing ticked among several')
  assert.deepEqual(defaultPicks(G1.manifest, { repos: options.filter((o) => o.value !== WEB && o.value !== REPO) }), {}, 'never the unreadable one, even alone')
  assert.deepEqual(defaultPicks(G1.manifest, { repos: options.filter((o) => o.value === REPO) }), { repos: [REPO] }, 'the one readable repository')
})

test('8. a recipe\'s default name is never cut mid-word; pull request comments start off in the wizard', () => {
  const repos = ['Slatebox/slatebox', 'Slatebox/slateboxjs-v2', 'Slatebox/slatebox-plugin', 'Slatebox/slatebox-docs', 'Slatebox/slatebox-home']
  const name = defaultName(G1.manifest, { repos })
  assert.ok(name.length <= 120, name)
  assert.equal(name, 'Living architecture: code · Slatebox/slatebox, Slatebox/slateboxjs-v2, Slatebox/slatebox-plugin and 2 more')
  assert.equal(defaultName(G1.manifest, { repos: [REPO] }), `Living architecture: code · ${REPO}`)
  const tight = defaultName(G1.manifest, { repos }, 60)
  assert.equal(tight, 'Living architecture: code · Slatebox/slatebox and 4 more')
  assert.equal(defaultName({ label: 'Digest' }, { channelName: 'a'.repeat(10) + ' ' + 'b'.repeat(200) }, 30), `Digest · ${'a'.repeat(10)}…`)
  assert.equal(defaultOptions(G1.manifest).prComments, false)
})

test('2c. only a meter refusal reads as out of credits: any other Meteor.Error stays the run\'s own failure', async () => {
  assert.deepEqual(meterRefusal(Object.assign(new Error('x'), { error: 'ai-month', reason: 'Used up.', details: { pay: null } })), { code: 'ai-month', message: 'Used up' })
  assert.equal(meterRefusal(Object.assign(new Error('Not allowed [not-authorized]'), { error: 'not-authorized', reason: 'Not allowed' })), null)
  assert.equal(meterRefusal(Object.assign(new Error('x'), { error: 'sign-in', details: { status: 403 } })), null)
  // a recipe that draws without its agent does not fall back on an error that is not the meter's
  const notMeter = async () => { throw Object.assign(new Error('Not allowed [not-authorized]'), { error: 'not-authorized', reason: 'Not allowed' }) }
  await assert.rejects(withRecipeAI(notMeter, () => G1.manifest)({ recipeId: 'github-architecture', ownerId: 'ana', config: { labels: true } }, async () => 'ran'), /not-authorized/)
})

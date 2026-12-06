// A preview answers while its person waits (DOGFOOD-ARCH-1, 2026-12-06, PROD v2.11.0: the install wizard's
// Preview of Living architecture for Slatebox/slatebox + Slatebox/slateboxjs failed twice after ~61 s. The
// recipe's own guard (service.mjs preview, one minute) refused it, and its words were lost on the way (a 504:
// the action layer keeps a refusal's words for 4xx only), so the wizard said "The request could not be
// completed." The scan and the drawing of both real repositories take ~2 s; the minute went to the architect
// agent, asked once for the system and once per large container, one request after another, ~15 requests.)
// Now Living architecture's preview is a first pass from the code alone (no agent: slow and metered), with a
// note that says so; Turn on's first run asks the agent for all of it. Any other recipe's preview asks its
// agent for at most RECIPE_LIMITS.previewAgentMs (metering.mjs deadline).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-preview-deadline.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { PREVIEW_FIRST_PASS } from '../enterprise/recipes/github-architecture/run.mjs'
import { createBudget, budgetLimits } from '../enterprise/server/recipes/budgets.mjs'
import { createRecipeAI, PREVIEW_TIME_WORDS } from '../enterprise/server/recipes/metering.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const NOW = Date.parse('2026-12-06T03:03:00Z')
// what one architect request took on PROD (a reasoning model, up to 4000 tokens out)
const AGENT_MS = 15000
const PKGS = ['billing', 'catalog', 'checkout', 'identity', 'search', 'shipping']
const AREAS = ['routes', 'models', 'jobs', 'views', 'clients', 'rules']
// a large monorepo: six services of 55 files each, every one big enough to ask the agent for its parts
function bigRepo(name) {
  const files = { 'package.json': JSON.stringify({ name, private: true }), 'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n", 'README.md': `# ${name}\n` }
  let compose = 'services:\n'
  for (const p of PKGS) {
    files[`packages/${p}/package.json`] = JSON.stringify({ name: `@${name}/${p}`, version: '1.0.0', main: 'src/index.ts' })
    files[`packages/${p}/src/index.ts`] = `${AREAS.map((a) => `import { ${a}0 } from './${a}/${a}0'`).join('\n')}\nexport const start = 1\n`
    for (const a of AREAS) for (let i = 0; i < 9; i += 1) files[`packages/${p}/src/${a}/${a}${i}.ts`] = `${i ? `import { ${a}${i - 1} } from './${a}${i - 1}'\n` : ''}${a === 'routes' ? `import { models${i} } from '../models/models${i}'\n` : ''}export const ${a}${i} = ${i}\n`
    compose += `  ${p}:\n    build: ./packages/${p}\n    environment:\n      DATABASE_URL: postgres://app:x@postgres:5432/${p}\n    depends_on: [postgres]\n`
  }
  files['docker-compose.yml'] = `${compose}  postgres:\n    image: postgres:16\n`
  return files
}
const REPOS = ['acme/shop', 'acme/storefront']

// an agent that takes AGENT_MS on the run's clock for every request: the system answer is used, a container's
// answer is none (its parts drawn from its folders), so the requests are the ones a real run makes
async function world({ fetchDelayMs = 0, fetchFails = null } = {}) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  let at = NOW
  const github = createFakeGithub({ now: () => at })
  for (const repo of REPOS) github.addRepo(repo, { files: bigRepo(repo.split('/')[1]) })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_x' }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: async (...a) => { if (fetchFails?.()) throw new Error('socket hang up'); if (fetchDelayMs) await new Promise((r) => setTimeout(r, fetchDelayMs)); return github.fetch(...a) }, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const asked = []
  const w = createRecipeWorld({
    recipes: [G1], realVendors: { github: vendor }, now: NOW,
    answer: async (request, clock) => {
      asked.push({ purpose: request.purpose, at: clock.now() })
      clock.advance(AGENT_MS)
      at = clock.now()
      return { json: request.purpose === 'architecture_system' ? { elements: [] } : null, tokensIn: 100, tokensOut: 20 }
    },
  })
  const ana = w.person('ana')
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: REPOS, allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: REPOS } })
  return { w, ana, asked, github, instanceId: recipe.instanceId, at: () => at }
}

test('a preview of two large repositories is a first pass from the code: no agent request, every repository drawn, a note that says so', async () => {
  const { w, ana, asked, instanceId } = await world()
  const start = w.clock()
  const shown = await w.service.preview(ana, instanceId)
  assert.equal(asked.length, 0, `the preview asked the agent ${asked.length} times in a row (${(w.clock() - start) / 1000} s on the run's clock)`)
  assert.ok(w.clock() - start < 60000)
  for (const repo of REPOS) {
    assert.ok(shown.slates.some((s) => s.role === 'arch-containers' && s.key === repo), `${repo}: its containers`)
    assert.ok(shown.slates.some((s) => s.role === 'arch-context' && s.key === repo), `${repo}: its system context`)
    assert.ok(shown.slates.some((s) => s.role === 'arch-components' && s.key.startsWith(`ctr:${repo}:`)), `${repo}: its containers' parts`)
  }
  assert.equal(shown.state, 'done')
  assert.deepEqual(shown.note, { text: PREVIEW_FIRST_PASS.agent, action: 'preview' })
  assert.match(shown.note.text, /^Preview: first pass/)
  assert.equal(w.projects.slates.size, 0, 'a preview saves no slate')
})

test('Turn on asks the agent: its first run describes every large container of both repositories', async () => {
  const { w, ana, asked, instanceId } = await world()
  await w.service.preview(ana, instanceId)
  assert.equal(asked.length, 0)
  for (const repo of REPOS) assert.equal((await w.store.ledger.findOne({ instanceId, key: `architect:${repo}` }))?.data?.unfinished, true, `${repo}: the first pass is kept unfinished`)
  await w.service.activate(ana, instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), JSON.stringify(first.run?.error || first.run?.log?.slice(-3)))
  assert.equal(asked.filter((a) => a.purpose === 'architecture_system').length, REPOS.length, 'the system of each repository')
  assert.ok(asked.filter((a) => a.purpose === 'architecture_container').length >= 2 * REPOS.length, 'its large containers')
  assert.ok(!(first.run.log || []).some((l) => /^preview_/.test(l.code)))
})

test('a preview of a recipe already on keeps what the agent said: nothing asked, and the next run does not ask again', async () => {
  const { w, ana, asked, instanceId } = await world()
  await w.service.activate(ana, instanceId)
  await w.drain()
  const described = asked.length
  assert.ok(described > 0)
  const shown = await w.service.preview(ana, instanceId)
  assert.equal(asked.length, described, 'the preview asks nothing')
  for (const repo of REPOS) {
    const row = await w.store.ledger.findOne({ instanceId, key: `architect:${repo}` })
    assert.ok(row?.data?.hash, `${repo}: the agent's answer is kept`)
    assert.ok(!row.data.unfinished, `${repo}: not left unfinished`)
  }
  assert.equal(shown.note?.action, 'preview')
  w.advance(60_000)
  await w.service.runNow(ana, instanceId)
  await w.drain()
  assert.equal(asked.length, described, 'the run after it reuses the agent\'s answer, as before')
})

test('an agent request still unanswered at the deadline is left: the call answers none at once and no request follows', async () => {
  const log = []
  const refusals = []
  let calls = 0
  const ai = createRecipeAI({
    instance: { ownerId: 'ana' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')),
    complete: () => { calls += 1; return new Promise(() => {}) }, // never answers
    deadline: Date.now() + 50, log: (level, code, msg) => log.push({ level, code, msg }), onRefused: (code) => refusals.push(code),
  })
  const started = Date.now()
  assert.equal(await ai.json({ purpose: 'architecture_system', prompt: 'x', schema: { type: 'object' } }), null)
  assert.ok(Date.now() - started < 2000, 'left at the deadline, not waited for')
  assert.equal(ai.refused(), 'preview_time')
  assert.equal(await ai.json({ purpose: 'architecture_container', prompt: 'y', schema: { type: 'object' } }), null)
  assert.equal(calls, 1, 'no request after the deadline')
  assert.deepEqual(refusals, ['preview_time'])
  assert.deepEqual(log.map((l) => l.code), ['preview_time'])
})

test('with no deadline (a run, not a preview) a slow answer is waited for', async () => {
  const ai = createRecipeAI({ instance: { ownerId: 'ana' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')), complete: () => new Promise((resolve) => setTimeout(() => resolve({ json: { ok: 1 } }), 80)) })
  assert.deepEqual(await ai.json({ purpose: 'architecture_system', prompt: 'x', schema: { type: 'object' } }), { ok: 1 })
  assert.equal(ai.refused(), null)
})

test('a preview that still runs past its minute says so in the wizard: its refusal keeps its words through the action layer', async () => {
  const { toActionError } = await import('../web/app/server/actions/errors.mjs')
  const { w, ana, instanceId } = await world({ fetchDelayMs: 50 })
  const refused = await w.service.preview(ana, instanceId, { waitMs: 10 }).then(() => null, (e) => e)
  assert.equal(refused?.code, 'preview_timeout')
  const shown = toActionError(refused)
  assert.equal(shown.code, 'preview_timeout', 'not internal_error')
  assert.match(shown.message, /took longer than a minute/)
  assert.ok(shown.status >= 400 && shown.status < 500)
})

// (review of e53437fb6) a preview of a recipe already on, after a push that changed its structure: the preview
// writes the new commit's facts and spec to the ledger, so the next run finds the commit "as before"; a first
// pass the agent's last answer no longer fits is left unfinished, or the agent is never asked for that commit
test('a preview after a push that changed the structure leaves its first pass unfinished: the next run asks the agent', async () => {
  const { w, ana, asked, github, instanceId } = await world()
  await w.service.activate(ana, instanceId)
  await w.drain()
  const changes = { 'packages/payments/package.json': JSON.stringify({ name: '@shop/payments', version: '1.0.0', main: 'src/index.ts' }) }
  for (let i = 0; i < 50; i += 1) changes[`packages/payments/src/ledger/ledger${i}.ts`] = `${i ? `import { ledger${i - 1} } from './ledger${i - 1}'\n` : ''}export const ledger${i} = ${i}\n`
  github.commit('acme/shop', { branch: 'main', changes, message: 'Add payments' })
  const before = asked.length
  await w.service.preview(ana, instanceId)
  assert.equal(asked.length, before, 'the preview asks nothing')
  assert.equal((await w.store.ledger.findOne({ instanceId, key: 'architect:acme/shop' }))?.data?.unfinished, true, 'acme/shop: the first pass is unfinished')
  w.advance(60_000)
  await w.service.runNow(ana, instanceId)
  await w.drain()
  assert.ok(asked.slice(before).some((a) => a.purpose === 'architecture_system'), 'the next run asks the agent for the new structure')
})

// (review of e53437fb6) every Living architecture preview logs its first-pass note first; a preview that then
// fails says it failed, never the first-pass words as its error
test('a preview that fails says so: the first-pass note is not its error', async () => {
  let failing = false
  const { w, ana, instanceId } = await world({ fetchFails: () => failing })
  failing = true
  const refused = await w.service.preview(ana, instanceId).then(() => null, (e) => e)
  assert.equal(refused?.code, 'preview_failed', String(refused?.message))
  assert.doesNotMatch(refused.message, /^Preview: first pass/)
  assert.notEqual(refused.details?.action, 'preview')
})

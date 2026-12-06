// The architect (Living architecture redesign S7, enterprise/recipes/github-architecture/architect.mjs):
// the agent names the system's elements and splits each container over 40 files into its parts; the
// code's evidence keeps it honest. With a fake ctx.ai over a frozen copy of this repository's facts:
// a valid answer is used (flows still from evidence); a glob that matches nothing gets one repair, then
// the container keeps its rules parts and the run is partial; a refusal is a partial run that still
// draws; the same structure makes no call; a person's names win and are given to the agent as fixed;
// parts keep their keys at 60% overlap; with no agent requests left, nothing is asked. And the meter:
// the architect's runs are charged as 'architecture' (the free agent allowance first), one use a run.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/architecture-architect.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildModel } from '../web/app/imports/api/common/architecture/model.mjs'
import { rulesSpec } from '../web/app/imports/api/common/architecture/rules.mjs'
import { fileLike, ownsFile, validateSpec } from '../web/app/imports/api/common/architecture/spec.mjs'
import { ARCHITECT_LIMITS, architectSpec, checkParts, placeFiles, readOverrides } from '../enterprise/recipes/github-architecture/architect.mjs'
import { specViews } from '../enterprise/recipes/github-architecture/views.mjs'
import { noteId } from '../enterprise/server/recipes/reconcile.mjs'
import { createRecipeAI, recipeFeature } from '../enterprise/server/recipes/metering.mjs'
import { budgetLimits, createBudget } from '../enterprise/server/recipes/budgets.mjs'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { AGENT_FEATURES } from '../web/app/server/metering/agent-allowance.mjs'

const snap = JSON.parse(readFileSync(new URL('./fixtures/architecture/slatebox-main.facts.json', import.meta.url)))
const model = buildModel({ repo: snap.repo, sha: snap.sha, facts: snap.facts, context: snap.context })
const context = snap.context
const rules = rulesSpec(model, { context })
const all = [...new Set(model.modules.flatMap((m) => m.files))].sort()
const el = (spec, key) => spec.elements.find((e) => e.key === key)
const big = rules.views.containers.map((k) => el(rules, k)).filter((c) => c.kind === 'container' && rules.views.components[c.key] && c.files > ARCHITECT_LIMITS.containerFiles)
const APP = big.find((c) => c.name === 'App server').key

// An agent that answers well: plain names for every element, and each container's parts as the rules
// split it, renamed ("Part: <rules name>") and owning the same folders.
function goodAgent({ rename = (n) => `Better ${n}`.split(' ').slice(0, 4).join(' '), container = null } = {}) {
  return (request) => {
    if (request.purpose === 'architecture_system') return { elements: request.prompt.elements.map((e) => ({ key: e.key, name: rename(e.name), purpose: `What ${e.name} does.` })) }
    const ctr = request.prompt.container.key
    if (container) return container(request, ctr)
    return { components: rules.views.components[ctr].map((k, i) => ({ name: `Part ${i + 1}`, purpose: `The part ${i + 1}.`, globs: el(rules, k).owns })) }
  }
}
function fakeCtx(answer, { claim = async () => true } = {}) {
  const calls = []
  const ctx = {
    ai: {
      claim,
      refused: () => null,
      async json(request) {
        calls.push(request)
        return answer ? answer(request) : null
      },
    },
    slates: { read: async () => null },
  }
  return { ctx, calls }
}

test('a valid answer is used: names from the agent, parts it chose, every flow still from the code\'s evidence', async () => {
  const { ctx, calls } = fakeCtx(goodAgent())
  const made = await architectSpec(ctx, { model, context })
  assert.equal(made.partial, null)
  assert.equal(made.calls, 1 + big.length)
  assert.ok(made.calls <= ARCHITECT_LIMITS.calls)
  assert.deepEqual(calls.map((c) => c.purpose), ['architecture_system', ...big.map(() => 'architecture_container')])
  const spec = made.spec
  assert.equal(spec.source, 'agent')
  assert.deepEqual(validateSpec(spec, { files: all }), [], 'every file owned once, every flow with evidence, every cap')
  // (generated names are in sentence case: label-words.mjs)
  assert.equal(el(spec, APP).name, 'Better app server')
  assert.deepEqual(spec.views.components[APP].map((k) => el(spec, k).name), rules.views.components[APP].map((_, i) => `Part ${i + 1}`))
  // the parts own what the rules parts owned, so they keep their keys (60% overlap or more)
  assert.deepEqual(spec.views.components[APP], rules.views.components[APP])
  assert.ok(spec.flows.length >= rules.flows.length * 0.9, 'the lines come from the evidence, not the agent')
  // names only: the agent was never sent code
  for (const c of calls) assert.doesNotMatch(JSON.stringify(c.prompt), /import\s|export\s|function\s*\(|=>/)
  // the views draw it
  assert.ok(specViews(spec, { ref: 'main' }).some((v) => v.graph.nodes.some((n) => n.text.startsWith('Part 1'))))
})

test('a glob that matches no file: one repair call, then that container keeps its rules parts and the run is partial', async () => {
  const bad = (request, ctr) => (ctr === APP ? { components: [{ name: 'Invented thing', purpose: 'x', globs: ['nowhere/**'] }, ...rules.views.components[ctr].slice(1).map((k, i) => ({ name: `Part ${i}`, purpose: 'p', globs: el(rules, k).owns }))] } : { components: rules.views.components[ctr].map((k, i) => ({ name: `Part ${i + 1}`, purpose: 'p', globs: el(rules, k).owns })) })
  const { ctx, calls } = fakeCtx(goodAgent({ container: bad }))
  const made = await architectSpec(ctx, { model, context })
  const app = calls.filter((c) => c.purpose === 'architecture_container' && c.prompt.container.key === APP)
  assert.equal(app.length, 2, 'asked once, then once to repair')
  assert.match(app[1].prompt.repair.problems.join(' '), /"nowhere\/\*\*" of "Invented thing" matches no file/)
  assert.equal(made.partial, 'ai_refused')
  assert.deepEqual(made.spec.views.components[APP].map((k) => el(made.spec, k).name), rules.views.components[APP].map((k) => el(rules, k).name), 'its rules parts')
  assert.ok(made.spec.legend.some((l) => /App server: its parts are drawn from its folders/.test(l)))
  assert.deepEqual(validateSpec(made.spec, { files: all }), [])
  // a repair that fits is used
  let n = 0
  const fixed = (request, ctr) => (ctr === APP && n++ === 0 ? bad(request, ctr) : { components: rules.views.components[ctr].map((k, i) => ({ name: `Fixed ${i + 1}`, purpose: 'p', globs: el(rules, k).owns })) })
  const second = await architectSpec(fakeCtx(goodAgent({ container: fixed })).ctx, { model, context })
  assert.equal(second.partial, null)
  assert.equal(el(second.spec, second.spec.views.components[APP][0]).name, 'Fixed 1')
})

test('a refusal is a partial run that still draws every view, from the rules', async () => {
  const { ctx, calls } = fakeCtx(null)
  const made = await architectSpec(ctx, { model, context })
  assert.equal(calls.length, 1)
  assert.equal(made.partial, 'ai_refused')
  assert.equal(made.spec.source, 'rules')
  assert.ok(made.spec.legend.some((l) => /the agent could not answer/.test(l)))
  const views = specViews(made.spec, { ref: 'main' })
  assert.ok(views.length >= 4 && views.every((v) => v.graph.nodes.length))
})

test('the same structure asks nothing; a few new files in known folders ask nothing either', async () => {
  const first = await architectSpec(fakeCtx(goodAgent()).ctx, { model, context })
  const { ctx, calls } = fakeCtx(goodAgent())
  const again = await architectSpec(ctx, { model, context, stored: first.state })
  assert.equal(calls.length, 0)
  assert.deepEqual(again.spec, first.spec)
  // a new file in an existing folder of the App server: placed by the agent's globs, no call
  const facts = { ...snap.facts, 'web/app/server/metering/extra-meter.mjs': { lang: 'js', imports: ['./policy.mjs'] } }
  const grown = buildModel({ repo: snap.repo, sha: 'b'.repeat(40), facts, context })
  const g = fakeCtx(goodAgent())
  const after = await architectSpec(g.ctx, { model: grown, context, stored: first.state })
  assert.equal(g.calls.length, 0)
  assert.deepEqual(after.spec.views.components[APP], first.spec.views.components[APP], 'the same parts, the same keys')
  const grownFiles = [...new Set(grown.modules.flatMap((m) => m.files))].sort()
  assert.deepEqual(validateSpec(after.spec, { files: grownFiles }), [], 'every file, the new one too, owned once')
  assert.ok(after.spec.views.components[APP].some((k) => ownsFile(el(after.spec, k), 'web/app/server/metering/extra-meter.mjs')))
})

test('a person\'s name wins and is given to the agent as fixed; it is read from the slates', async () => {
  const comp = rules.views.components[APP][0]
  const overrides = { names: { [APP]: 'Core server', [comp]: 'Payments' } }
  const { ctx, calls } = fakeCtx(goodAgent())
  const made = await architectSpec(ctx, { model, context, overrides })
  assert.equal(el(made.spec, APP).name, 'Core server')
  assert.equal(el(made.spec, comp).name, 'Payments')
  assert.deepEqual(calls[0].prompt.fixed, overrides.names)
  assert.deepEqual(calls.find((c) => c.prompt.container?.key === APP).prompt.fixed, { [comp]: 'Payments' })
  // the next answer keeps them too
  const again = await architectSpec(fakeCtx(goodAgent()).ctx, { model, context, overrides, stored: made.state })
  assert.equal(el(again.spec, comp).name, 'Payments')
  // reading them: a box whose first line is no name the recipe drew is a person's
  const drawn = { [APP]: ['App server', 'Better App server'], [comp]: ['Shared code and library'] }
  const nodes = [{ options: { id: noteId('ga', `node:${APP}`), text: 'Core server\n[Meteor on Node]' } }, { options: { id: noteId('ga', `node:${comp}`), text: 'Shared code and library\n300 files' } }]
  const slates = { read: async (role, key) => (role === 'arch-containers' && key === rules.repo ? { slate: { nodes } } : null), noteId: (key) => noteId('ga', key) }
  const found = await readOverrides({ slates }, [{ role: 'arch-containers', key: rules.repo, keys: [APP, comp] }], drawn)
  assert.deepEqual(found, { [APP]: 'Core server' }, 'the drawn name is not a person\'s')
})

test('generated names read as Slatebox writes: US spelling, agents for AI, sentence case with list commas; a person\'s name stays as typed', async () => {
  const comp = rules.views.components[APP][0]
  const other = rules.views.components[APP][1]
  const outside = rules.elements.find((e) => e.kind === 'external' && e.key !== APP)
  assert.ok(outside, 'the fixture has an outside system')
  const NAMES = { [APP]: 'Accounts Teams and Billing', [outside.key]: 'AI services' }
  const agent = goodAgent({
    rename: (n) => n,
    container: (request, ctr) => ({ components: rules.views.components[ctr].map((k, i) => ({ name: ['Project Organisation', 'AI and Agents', 'Brand Colours', 'Server Actions and APIs'][i] || `Part ${i + 1}`, purpose: i === 0 ? 'Project organisation, colours and the AI settings.' : `The part ${i + 1}.`, globs: el(rules, k).owns })) }),
  })
  const named = (request) => (request.purpose === 'architecture_system' ? { elements: request.prompt.elements.map((e) => ({ key: e.key, name: NAMES[e.key] || e.name, purpose: `What ${e.name} does.` })) } : agent(request))
  const made = await architectSpec(fakeCtx(named).ctx, { model, context })
  assert.equal(el(made.spec, APP).name, 'Accounts, teams and billing')
  assert.equal(el(made.spec, outside.key).name, 'Model providers', 'a group of model APIs, as the vendor catalog names it')
  const parts = made.spec.views.components[APP].map((k) => el(made.spec, k))
  assert.deepEqual(parts.slice(0, 4).map((p) => p.name), ['Project organization', 'Agents', 'Brand colors', 'Server actions and APIs'])
  assert.equal(parts[0].purpose, 'Project organization, colors and the agent settings.')
  for (const e of made.spec.elements) {
    assert.doesNotMatch(`${e.name} ${e.purpose || ''}`, /\bAI\b|organis|colour/i, e.key)
  }
  // the names drawn are what the next run tells a person's own from (readOverrides): the tidied ones
  assert.ok(made.state.drawn[APP].includes('Accounts, teams and billing'))
  // a name a person typed on the slate is theirs, as they wrote it
  const own = await architectSpec(fakeCtx(named).ctx, { model, context, overrides: { names: { [comp]: 'Billing Colours AI' } } })
  assert.equal(el(own.spec, comp).name, 'Billing Colours AI')
  assert.equal(el(own.spec, other).name, 'Agents')
})

test('with no agent requests left (the allowance and credits used, no own key): no call, the rules spec, a line in the legend', async () => {
  const { ctx, calls } = fakeCtx(goodAgent(), { claim: async () => false })
  const made = await architectSpec(ctx, { model, context })
  assert.equal(calls.length, 0)
  assert.equal(made.partial, 'ai_refused')
  assert.match(made.spec.legend.join(' '), /no agent requests are left today/)
  // the agent switch off: no call and nothing partial
  const off = fakeCtx(goodAgent())
  const plain = await architectSpec(off.ctx, { model, context, config: { labels: false } })
  assert.equal(off.calls.length, 0)
  assert.equal(plain.partial, null)
  assert.equal(plain.spec.source, 'rules')
})

test('answers are checked: names of 1 to 4 words never a file\'s, 5 to 12 parts, every file placed once', () => {
  const files = ['a/x.js', 'a/b/y.js', 'c/z.js', 'd/w.js', 'e/v.js', 'f/u.js']
  const parts = ['a', 'c', 'd', 'e', 'f'].map((d) => ({ name: `Part ${d}`, purpose: 'p', globs: [`${d}/**`] }))
  assert.deepEqual(checkParts(parts, files), [])
  // the more specific glob wins a file two globs name
  const placed = placeFiles([...parts, { name: 'Deep', purpose: 'p', globs: ['a/b/**'] }], files)
  assert.equal(placed.owners.get('a/b/y.js'), 5)
  assert.match(checkParts([...parts.slice(0, 4), { name: 'index.js', purpose: 'p', globs: ['f/**'] }], files).join(' '), /never a file's name/)
  assert.match(checkParts(parts.slice(0, 3), files).join(' '), /Give 5 to 12 parts/)
  assert.ok(fileLike('index.js'))
})

test('the meter: Living architecture\'s runs are charged as architecture, in the free agent allowance; one use a run that asks', async () => {
  assert.equal(recipeFeature(G1.manifest), 'architecture')
  assert.equal(recipeFeature({ id: 'slack-digest' }), 'recipes')
  assert.ok(AGENT_FEATURES.includes('architecture'))
  // claim: one use, asked once a run; none left is a refusal (ai_refused), and nothing more is asked
  let uses = 0
  const refusals = []
  const ai = createRecipeAI({ instance: { ownerId: 'u1' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')), complete: async () => ({ json: { ok: 1 } }), claimUse: async () => { uses += 1; return true }, onRefused: (c) => refusals.push(c) })
  assert.equal(await ai.claim(), true)
  assert.equal(await ai.claim(), true)
  assert.equal(uses, 1, 'one use a run')
  const none = createRecipeAI({ instance: { ownerId: 'u1' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')), complete: async () => ({ json: { ok: 1 } }), claimUse: async () => false, onRefused: (c) => refusals.push(c) })
  assert.equal(await none.claim(), false)
  assert.equal(await none.json({ purpose: 'architecture_system', schema: { type: 'object' }, prompt: 'x' }), null)
  assert.deepEqual(refusals, ['ai_refused'])
})

// ctx.ai.json (enterprise/server/recipes/metering.mjs): what reaches the model.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-metering.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRecipeAI, instructionId, recipeRequest } from '../enterprise/server/recipes/metering.mjs'
import { PROMPT_IDS, prompts as registry, promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { buildSnapshot } from '../web/app/server/ai-control/snapshot.mjs'
import { promptFor } from '../web/app/server/ai-control/resolve.mjs'
import { readFileSync } from 'node:fs'
import { createBudget, budgetLimits } from '../enterprise/server/recipes/budgets.mjs'

const SCHEMA = { type: 'object', properties: { label: { type: 'string' } } }

test('a prompt given as data reaches the model as JSON, never as "[object Object]"', async () => {
  const seen = []
  const ai = createRecipeAI({
    instance: { ownerId: 'u1' },
    recipeId: 'github-architecture',
    budget: createBudget(budgetLimits('low')),
    complete: async (call) => {
      seen.push(call.prompt)
      return { json: { label: 'Ledger' }, tokensIn: 10, tokensOut: 5 }
    },
  })
  assert.deepEqual(await ai.json({ purpose: 'architecture_system', schema: SCHEMA, prompt: { module: 'ledger', files: ['a.ts', 'b.ts'] } }), { label: 'Ledger' })
  await ai.json({ purpose: 'architecture_system', schema: SCHEMA, prompt: 'plain text' })
  assert.deepEqual(seen, ['{"module":"ledger","files":["a.ts","b.ts"]}', 'plain text'])
})

// Recipes' words are in AI control's prompt registry (web/app/server/ai-control/prompts/recipes.mjs),
// so an administrator sees and edits them in Admin › AI control › Prompts like every other prompt.
const REGISTRY = { has: (id) => PROMPT_IDS.includes(id), text: promptText }
const recipeAI = (recipeId, seen) => createRecipeAI({
  instance: { ownerId: 'u1' }, recipeId, budget: createBudget(budgetLimits('low')), prompts: REGISTRY,
  complete: async (call) => { seen.push(call); return { json: { label: 'x' } } },
})

test('the instruction comes from the registry, first, then the material the run read', async () => {
  const seen = []
  await recipeAI('github-architecture', seen).json({ purpose: 'architecture_system', schema: SCHEMA, prompt: { module: 'ledger' } })
  assert.equal(seen[0].promptId, 'recipes.github-architecture.architecture_system')
  assert.equal(seen[0].prompt, `${promptText('recipes.github-architecture.architecture_system')}\n\n{"module":"ledger"}`)
  // values fill the instruction; a purpose several recipes share is one prompt (the Slack thread reading)
  await recipeAI('slack-timeline', seen).json({ purpose: 'ledger', schema: SCHEMA, values: { channelName: 'launch' }, prompt: '## T1' })
  assert.equal(seen[1].promptId, 'recipes.ledger')
  assert.match(seen[1].prompt, /^Read these Slack threads from #launch and return/)
  assert.ok(seen[1].prompt.endsWith('\n\n## T1'))
  // a recipe whose words are not in the registry sends its material alone
  await recipeAI('someone-elses', seen).json({ purpose: 'guess', schema: SCHEMA, prompt: 'just this' })
  assert.deepEqual([seen[2].promptId, seen[2].prompt], ['recipes.someone-elses.guess', 'just this'])
  assert.equal(instructionId(REGISTRY, 'github-architecture', 'system'), null, 'the system text is never an instruction')
  assert.equal(instructionId(null, 'github-architecture', 'architecture_system'), null)
})

test('an administrator\'s published version is what the recipe sends', async (t) => {
  t.after(() => registry.setSource(null))
  const id = 'recipes.linear-roadmap.roadmap_week'
  const v1 = { _id: `${id}@1`, promptId: id, version: 1, body: 'Two sentences on the roadmap.', variables: {} }
  const snapshot = buildSnapshot({ state: { generation: 1 }, prompts: [{ _id: id, surface: 'recipes', kind: 'user', labels: { published: 1 } }], promptVersions: [v1] })
  registry.setSource((pid) => promptFor(snapshot, registry.byId[pid], {}))
  const seen = []
  await recipeAI('linear-roadmap', seen).json({ purpose: 'roadmap_week', schema: SCHEMA, prompt: { updates: [] } })
  assert.equal(seen[0].prompt, 'Two sentences on the roadmap.\n\n{"updates":[]}')
})

test('every recipe that asks the agent has its instruction in the registry, and none keeps it in its run', () => {
  const sites = [
    ['github-architecture', 'architecture_system', 'github-architecture/architect.mjs'], ['github-architecture', 'architecture_container', 'github-architecture/architect.mjs'],
    ['github-pr-impact', 'pr_summary', 'github-pr-impact/run.mjs'],
    ['linear-roadmap', 'roadmap_week', 'linear-roadmap/run.mjs'], ['slack-digest', 'summary', 'slack-digest/run.mjs'],
    ['slack-concepts', 'clusters', 'slack-concepts/run.mjs'], ['google-sheet-board', 'columns', 'google-sheet-board/map.mjs'],
    ['google-design-doc', 'draft', 'google-design-doc/run.mjs'], ['webhook-render', 'text', 'webhook-render/run.mjs'],
    ['slack-decision-log', 'ledger', '_slack-ledger/fold.mjs'],
  ]
  for (const [recipeId, purpose, file] of sites) {
    const id = instructionId(REGISTRY, recipeId, purpose)
    assert.ok(id, `${recipeId} ${purpose}`)
    const first = registry.byId[id].body.split(/[.:]/)[0]
    assert.ok(!readFileSync(new URL(`../enterprise/recipes/${file}`, import.meta.url), 'utf8').includes(first), `${file} no longer carries "${first}"`)
  }
  for (const id of PROMPT_IDS.filter((p) => p.startsWith('recipes.'))) assert.equal(registry.byId[id].surface, 'recipes', id)
})

test('the request: the registry\'s system text, the answer tool forced, a wrong answer told to call it once', () => {
  const request = recipeRequest({ purpose: 'summary', prompt: 'p', schema: SCHEMA, maxOut: 300, userId: 'u1', promptId: 'recipes.slack-digest.summary', text: promptText })
  assert.equal(request.feature, 'recipes')
  assert.equal(request.system, promptText('recipes.system'))
  assert.deepEqual(request.function_call, { name: 'answer' })
  assert.deepEqual(request.prompts, [{ role: 'user', content: 'p' }])
  assert.equal(request.validateResponse({ toolCall: { name: 'answer', arguments: {} } }), null)
  assert.equal(request.validateResponse({ toolCall: null }).retryPrompt, 'Call answer once.')
  const meteor = readFileSync(new URL('../enterprise/server/recipes/meteor.js', import.meta.url), 'utf8')
  assert.match(meteor, /req\(recipeRequest\(/)
  assert.match(meteor, /complete: completeWith\(\), prompts: RECIPE_PROMPTS,/)
})

test('one answer in the wrong shape fails that call only; a refusal stops the run\'s agent', async () => {
  const lines = []
  let n = 0
  const complete = async () => {
    n += 1
    if (n === 2) throw Object.assign(new Error('The agent’s answer could not be used.'), { code: 'ai_unusable' })
    if (n === 4) throw Object.assign(new Error('No allowance left.'), { code: 'ai_refused' })
    return { json: { label: `m${n}`, purpose: '' }, tokensIn: 10, tokensOut: 5 }
  }
  const ai = createRecipeAI({ instance: { ownerId: 'u1' }, recipeId: 'github-architecture', budget: createBudget(budgetLimits('high')), complete, log: (level, code) => lines.push(code) })
  const ask = () => ai.json({ purpose: 'architecture_system', prompt: 'x', schema: { type: 'object' } })
  assert.deepEqual(await ask(), { label: 'm1', purpose: '' })
  assert.equal(await ask(), null, 'the unusable answer')
  assert.equal(ai.refused(), null, 'not a refusal: the next call is still asked')
  assert.deepEqual(await ask(), { label: 'm3', purpose: '' })
  assert.equal(await ask(), null)
  assert.equal(ai.refused(), 'ai_refused')
  assert.equal(await ask(), null, 'after a refusal nothing more is asked')
  assert.equal(n, 4)
  assert.deepEqual(lines, ['ai_unusable', 'ai_refused'])
})

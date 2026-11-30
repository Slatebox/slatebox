// How much one ledger row holds (enterprise/server/recipes/context.mjs): a recipe built from words
// keeps small rows (8 KB); a built-in recipe keeps its working memory, such as Living architecture's
// facts and model for a real repository (hundreds of KB for the Slatebox app, 2026-11-30 prod run
// failed "A ledger row holds at most 8 KB."), up to 4 MB.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-ledger-rows.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { createFakeRecipeContext } from './fakes/recipe-context.mjs'
import { LEDGER_LIMITS, ledgerRowBytes } from '../enterprise/server/recipes/context.mjs'
import { budgetLimits } from '../enterprise/server/recipes/budgets.mjs'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'

const sized = (bytes) => ({ blob: 'x'.repeat(bytes) })

test('the row limit: 8 KB for a recipe built from words, 4 MB for a built-in recipe', () => {
  assert.equal(ledgerRowBytes({ recipeId: 'custom' }), 8 * 1024)
  assert.equal(ledgerRowBytes({ recipeId: 'github-architecture' }), 4 * 1024 * 1024)
  assert.equal(LEDGER_LIMITS.dataBytes, 8 * 1024)
})

test('a built-in recipe keeps a 400 KB model row (a real repository)', async () => {
  const { ctx } = createFakeRecipeContext({ manifest: { id: 'github-architecture', events: [] } })
  await ctx.ledger.upsert([{ key: 'model:Slatebox/slatebox', kind: 'model', data: sized(400 * 1024) }])
  assert.equal((await ctx.ledger.get('model:Slatebox/slatebox')).blob.length, 400 * 1024)
})

test('a built-in recipe is still refused past 4 MB', async () => {
  const { ctx } = createFakeRecipeContext({ manifest: { id: 'github-architecture', events: [] } })
  await assert.rejects(ctx.ledger.upsert([{ key: 'big', data: sized(4 * 1024 * 1024 + 1) }]), (e) => e.code === 'ledger_row' && /4 MB/.test(e.message))
})

test('a recipe built from words is still refused past 8 KB', async () => {
  const { ctx } = createFakeRecipeContext({ manifest: { id: 'custom', events: [] } })
  await ctx.ledger.upsert([{ key: 'small', data: sized(4 * 1024) }])
  await assert.rejects(ctx.ledger.upsert([{ key: 'big', data: sized(9 * 1024) }]), (e) => e.code === 'ledger_row' && /8 KB/.test(e.message))
})

test('Living architecture\'s budget fits a real first run (Slatebox app + engine: 1,571 canvas operations, 2026-11-30) and its own declared vendor calls and tokens', () => {
  const limits = budgetLimits(G1.manifest.cost.class)
  assert.ok(limits.ops >= 2000, `ops ${limits.ops}`)
  assert.ok(limits.vendorCalls >= G1.manifest.cost.vendorCallsPerRun[1], `vendor calls ${limits.vendorCalls}`)
  assert.ok(limits.tokensIn >= G1.manifest.cost.tokensPerRun[1], `tokens ${limits.tokensIn}`)
})

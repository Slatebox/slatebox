// `npx slatebox describe` with nothing asked (agent reach 2026-12-13, B6): the same index the MCP describe tool gives
// (rules, limits, three example scripts, what it makes, then the areas), slates first, in plain words. CLI 0.7.0 printed
// 400 alphabetical lines: account, agentTasks, 23 lines of "AI settings / Test AI / AI keys", and slates at line 333,
// with no rules, limits or examples.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cli, sandbox } from './fakes.mjs'

const client = JSON.parse(readFileSync(new URL('../../slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))

test('describe with nothing asked: rules, limits, examples and what it makes before the areas, slates first, no "AI"', async () => {
  const result = await cli(['describe'], { home: sandbox() })
  assert.equal(result.code, 0, result.stderr)
  const out = result.stdout
  const lines = out.split('\n')
  const first40 = lines.slice(0, 40).join('\n')
  assert.match(first40, /slates\./, 'the first 40 lines name slates.')
  assert.match(first40, /^Examples$/m)
  assert.match(first40, /await slatebox\.slates\.get\(\{ shareId \}\)/, 'an example script in the first 40 lines')
  assert.equal((out.match(/\bAI\b/g) || []).length, 0, out.split('\n').filter((line) => /\bAI\b/.test(line)).join('\n'))
  // the same index the MCP describe tool answers: its rules, limits, example scripts and makes, in this order
  const at = (text) => { const i = out.indexOf(text); assert.ok(i >= 0, text); return i }
  const rules = at(client.rules)
  const limits = at(`callsPerScript ${client.limits.callsPerScript}`)
  const examples = client.recipes.slice(0, 3).map((recipe) => at(recipe.code.trimEnd()))
  assert.equal(examples.length, 3)
  const makes = at('What it makes')
  for (const make of client.makes) at(make.label)
  const firstArea = at('# slates')
  assert.ok(rules < limits && limits < examples[0] && examples[2] < makes && makes < firstArea, 'rules, limits, examples, makes, then the areas')
  // slates, then presentations, before every other area; account (once first) comes after them
  const areas = [...out.matchAll(/^# ([A-Za-z]+)/gm)].map((m) => m[1])
  assert.deepEqual(areas.slice(0, 2), ['slates', 'presentations'])
  assert.ok(areas.indexOf('account') > areas.indexOf('presentations'))
  assert.equal(new Set(areas).size, areas.length, 'each area once')
  assert.deepEqual(new Set(areas), new Set(Object.keys(client.areas).filter((area) => client.methods.some((m) => m.name.split('.')[0] === area))))
  // every method line keeps its "name  title" form, and none reads "undefined"
  assert.match(out, /^slates\.get\s+Read a slate$/m)
  assert.match(out, /^ai\.keys\.list\s+Model keys$/m)
  assert.doesNotMatch(out, /undefined/)
})

test('the client the CLI describes says model settings, never "AI", in every method title', () => {
  const titled = client.methods.filter((method) => /\bAI\b/.test(method.title || ''))
  assert.deepEqual(titled.map((method) => `${method.name}: ${method.title}`), [])
})

// Build your own recipe: the eval set recipes.draft must pass before a version of its prompt is
// published (web/app/server/ai-control/fixtures/recipes-draft/cases.mjs). The checker itself, offline:
// a right answer passes, and each kind of wrong answer is caught with a sentence.
// Run: node --test scripts/recipe-draft-evals.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { checkDraft, draftMaterial, DRAFT_CASES } from '../web/app/server/ai-control/fixtures/recipes-draft/cases.mjs'
import fixtures from '../web/app/server/ai-control/fixtures/recipes.mjs'
import recipesEvals from '../web/app/server/ai-control/evals/recipes.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'

const kase = (id) => DRAFT_CASES.find((c) => c.id === id)
const triage = () => structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'web-bugs-triage').spec)
const call = (args) => ({ toolCall: { name: 'answer', arguments: args } })

test('about thirty phrasings: the ten site pages, edits, refusals and loop attempts, each an eval case', () => {
  assert.ok(DRAFT_CASES.length >= 30)
  for (const group of ['site-', 'edit-', 'refuse-', 'loop-']) assert.ok(DRAFT_CASES.some((c) => c.id.startsWith(group)), group)
  assert.equal(DRAFT_CASES.filter((c) => c.id.startsWith('site-')).length, 10)
  for (const c of DRAFT_CASES) {
    assert.ok(fixtures.samples.some((s) => s.id === `draft-${c.id}` && s.promptId === 'recipes.draft'), c.id)
    assert.ok(recipesEvals.some((e) => e.sample === `draft-${c.id}`), c.id)
  }
  const sent = JSON.stringify(draftMaterial(kase('monday-triage')))
  assert.doesNotMatch(sent, /[0-9a-f]{8}-[0-9a-f]{4}-|\bC0[A-Z0-9]{6,}/, 'names only, never ids')
})

test('a right answer passes; wrong trigger, reads, board, posts or an unchecked spec are caught', () => {
  const sample = fixtures.samples.find((s) => s.id === 'draft-monday-triage')
  assert.deepEqual(fixtures.parses(call({ spec: triage(), picks: { team: 'Web' } }), sample), { ok: true })
  const wrong = (change) => { const s = triage(); change(s); return checkDraft(kase('monday-triage'), { spec: s }) }
  assert.match(wrong((s) => { s.when = { kind: 'manual' } }), /runs on manual/)
  assert.match(wrong((s) => { s.read[0].op = 'linear.projects'; delete s.read[0].filter }), /does not read linear\.issues/)
  assert.match(wrong((s) => { s.make.component = 'retro' }), /board is retro/)
  assert.match(wrong((s) => { s.write = []; delete s.slots.channel }), /posts nothing/)
  assert.match(wrong((s) => { s.write[0].mode = 'auto' }), /does not check/)
  assert.match(checkDraft(kase('refuse-delete'), { spec: triage() }), /cannot/)
  assert.equal(checkDraft(kase('refuse-delete'), { cannot: 'A recipe cannot delete issues.' }), null)
  assert.equal(checkDraft(kase('loop-same-channel'), { cannot: 'That would loop.' }), null)
  const loop = structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'weekly-status-words').spec)
  loop.write[0].to = '{channel}'
  assert.match(checkDraft(kase('loop-same-channel'), { spec: loop }), /refuse the loop/)
  const edited = triage()
  edited.when.cron = '0 10 * * 2'
  assert.equal(checkDraft(kase('edit-time'), { spec: edited }), null)
  assert.match(checkDraft(kase('edit-time'), { spec: triage() }), /schedule is 0 9 \* \* 1/)
})

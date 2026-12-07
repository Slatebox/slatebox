// Ask Slatebox over the real fact edit: "change the 6 to 7 and cite NIST SP 800-61r3" on the NIST incident response built-in
// runs the same edit as the Facts and sources panel, MCP update_slate_fact and exec (infographics.facts.update's factEdit):
// only the 6 changes, SP 800-61 and the years stay, and the fact reads back sourced with the new source.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/infographic-facts-chat.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { seededLibraryInfographics } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { infographicShowcaseContent } from '../web/app/server/library/infographic-showcase.mjs'
import { citesOf } from '../web/app/imports/api/common/infographics/model.mjs'
import { factEdit } from '../web/app/server/actions/infographics/facts.mjs'
import { matchFacilitationIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { pressCard, startIntent } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'
import { slateCarriesFacts } from '../web/app/imports/ui/components/infographics/factsModel.mjs'

function nistSlate() {
  const entry = seededLibraryInfographics('production').find((e) => e.slug === 'incident-response-life-cycle-nist')
  return structuredClone(infographicShowcaseContent(entry, applyPlanToJSON, { origin: 'https://app.slatebox.test' }).slate)
}

// the registry's two fact actions over one in-memory slate (the handler's own edit; its landing is an ordinary update)
function registryOver(slate) {
  let revision = 0
  const calls = []
  const call = async (id, input) => {
    calls.push([id, input])
    if (id === 'infographics.facts.get') return { ok: true, shareId: 'nist', revision, facts: citesOf(slate) }
    if (id === 'infographics.facts.update') {
      assert.equal(input.expectedRevision, revision)
      const edit = factEdit(slate, input.factId, input)
      for (const op of edit.operations) {
        if (op.kind === 'update_nodes') for (const n of slate.nodes) if (op.target.ids.includes(n.options.id)) Object.assign(n.options, op.changes)
        if (op.kind === 'update_slate') Object.assign(slate.options, op.changes)
      }
      revision++
      return { ok: true, shareId: 'nist', revision, outcome: 'saved', fact: edit.fact, message: 'Changed.' }
    }
    throw new Error(`unexpected ${id}`)
  }
  return { calls, ctx: { shareId: 'nist', typed: true, call, slate: { nodes: slate.nodes } } }
}

test('"change the 6 to 7 and cite NIST SP 800-61r3" on the NIST built-in changes only the 6, sourced', async () => {
  const slate = nistSlate()
  assert.ok(slateCarriesFacts(slate), 'the built-in offers Facts and sources, so its Ask Slatebox reads fact edits')
  const before = slate.nodes.map((n) => String(n.options.text ?? ''))
  const { ctx } = registryOver(slate)
  const found = matchFacilitationIntent('change the 6 to 7 and cite NIST SP 800-61r3', { factsHere: slateCarriesFacts(slate) })
  const out = await startIntent(found, ctx)
  assert.deepEqual([out.card.before.display, out.card.after.display, out.card.after.status], ['6', '7', 'sourced'])
  assert.deepEqual(out.card.after.source, { title: 'NIST SP 800-61r3' })
  const fact = citesOf(slate).find((f) => f.id === 'f-functions')
  assert.deepEqual([fact.display, fact.status], ['7', 'sourced'])
  assert.equal(fact.source.title, 'NIST SP 800-61r3')
  const after = slate.nodes.map((n) => String(n.options.text ?? ''))
  const changed = after.filter((text, i) => text !== before[i])
  assert.ok(changed.length >= 1, 'the note that shows the 6 changed')
  for (const [i, text] of after.entries()) assert.equal(text.replace(/\b7\b/g, '6'), before[i].replace(/\b7\b/g, '6'), `note ${i} changed more than the 6`)
  assert.ok(after.join(' ').includes('800-61'), 'SP 800-61 stays')
  const others = citesOf(slate).filter((f) => f.id !== 'f-functions').map((f) => [f.id, f.display, f.status])
  assert.deepEqual(others, [['f-phases', '4', 'sourced'], ['f-rev3', '2025', 'sourced']])
})

test('"update the source for the 2025 fact" then Confirm source: the 2025 fact takes the new source, its number stays', async () => {
  const slate = nistSlate()
  const before = slate.nodes.map((n) => String(n.options.text ?? ''))
  const { calls, ctx } = registryOver(slate)
  const asked = await startIntent(matchFacilitationIntent('update the source for the 2025 fact', { factsHere: true }), ctx)
  assert.equal(asked.card.state, 'ask')
  assert.equal(calls.filter(([id]) => id === 'infographics.facts.update').length, 0)
  const done = await pressCard(asked.card, { button: 'confirm', values: { sourceUrl: 'https://doi.org/10.6028/NIST.SP.800-61r3', sourceTitle: 'NIST SP 800-61r3' } }, ctx)
  assert.equal(done.card.after.status, 'sourced')
  const fact = citesOf(slate).find((f) => f.id === 'f-rev3')
  assert.deepEqual([fact.display, fact.status, fact.source.ref], ['2025', 'sourced', 'https://doi.org/10.6028/NIST.SP.800-61r3'])
  assert.deepEqual(slate.nodes.map((n) => String(n.options.text ?? '')), before, 'a new source changes no words')
})

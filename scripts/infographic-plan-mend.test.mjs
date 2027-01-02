// A plan is not lost for one id (server/infographics/plan-mend.mjs). The ids are real ones an agent wrote.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkContent } from '../web/app/imports/api/common/infographics/model.mjs'
import { mendRefs, plainPlan } from '../web/app/server/infographics/plan-mend.mjs'
import { settlePlan } from '../web/app/server/infographics/pipeline.mjs'

const fact = (id, display, text) => ({ id, text, display, source: { kind: 'none' }, status: 'unsourced' })
const facts = [fact('f1', '1.1°C', 'Warmer than before the industrial era'), fact('f2', '420 ppm', 'Carbon dioxide in the air'), fact('f3', '20 cm', 'Sea level rise since 1900'), fact('f12', '8 billion', 'People on earth')]
const item = (label, id) => ({ label, value: { fact: id } }), footer = { id: 'footer', kind: 'footer', data: { sources: true } }
const plan = (...sections) => ({ title: 'Why it gets warmer', keyMessage: 'The air keeps more heat.', sections: [...sections, footer], variants: [{ styleId: 'editorial', layout: 'stack' }] })
const settle = (args, some = facts) => settlePlan(args, some, { topic: 'global warming', checkContent, maxSections: 6 })
const refs = (content, kind) => content.sections.filter((one) => one.kind === kind).flatMap(({ data }) => (data.items ?? data.events).map(({ label, value }) => [label, value?.fact]))

for (const id of ['f1_1_1C_placeholder_never_use', 'f1-marker-unused', 'f1emorandumplaceholder', 'f1ystem', 'F1 '])
  test(`a fact's id with more words after it is that fact (${id.trim()})`, () => {
    const { content, problems } = settle(plan({ id: 's', kind: 'stat', data: { items: [item('Warmer now', id), item('In the air', 'f2')] } }))
    assert.deepEqual(problems, [])
    assert.deepEqual(refs(content, 'stat'), [['Warmer now', 'f1'], ['In the air', 'f2']])
    assert.deepEqual(content.facts.map((one) => one.id), ['f1', 'f2'])
  })
test('f12 is never read as f1, nor an id of a fact that is not there as another', () => {
  for (const [id, want] of [['f12', 'f12'], ['f12x', 'f12'], ['f13', undefined], ['f9-marker', undefined], ['nonexistent_placeholder_never_used', undefined], ['af1', undefined]]) {
    const { content, problems } = settle(plan({ id: 's', kind: 'stat', data: { items: [item('One', id), item('In the air', 'f2')] } }))
    assert.deepEqual(problems, [], id)
    assert.deepEqual(refs(content, 'stat'), [...(want ? [['One', want]] : []), ['In the air', 'f2']], id)
  }
})
test('an event whose number names no fact stays an event without one', () => {
  const events = ['Networks link computers', 'Computers enter homes', 'Pages open to everyone'].map((label) => ({ ...item(label, 'nonexistent_placeholder_never_used'), when: 'Early days' }))
  const { content, problems } = settle(plan({ id: 't', kind: 'timeline', data: { events } }), [])
  assert.deepEqual(problems, [])
  assert.deepEqual(refs(content, 'timeline'), events.map(({ label }) => [label, undefined]))
  assert.deepEqual(content.facts, [])
})
test('the other numbers keep their marks: nothing is approved and nothing else is left out', () => {
  const { content } = settle(plan({ id: 's', kind: 'stat', data: { items: [item('One', 'placeholder'), item('In the air', 'f2')] } }, { id: 'b', kind: 'bar', data: { items: [item('Seas', 'f3'), item('Warmer', 'f1')] } }))
  assert.ok(content.facts.length === 3 && content.facts.every((one) => one.status === 'unsourced' && one.approved !== true))
})
test('a plan with every id on the sheet is not touched', () => {
  const raw = plan({ id: 's', kind: 'stat', data: { items: [item('Warmer', 'f1')] } }), mended = mendRefs(raw, facts)
  assert.deepEqual(mended, { raw, read: [], out: [] })
  for (const odd of [null, undefined, {}, { sections: 'x' }]) assert.deepEqual(mendRefs(odd, facts), { raw: odd, read: [], out: [] })
})
test('a plan that ends after its picture still gives a page: each number over its own words, with its mark', () => {
  const { content, problems } = settle(plainPlan({ title: 'Why it gets warmer', sections: [] }, facts))
  assert.deepEqual(problems, [])
  assert.deepEqual(refs(content, 'stat'), facts.map(({ text, id }) => [text, id]))
  assert.ok(content.facts.every((one) => one.approved !== true))
  assert.equal(settle(plainPlan(null, facts)).content.title.toLowerCase(), 'global warming')
  assert.equal(plainPlan({ title: 'x' }, []), null)
})

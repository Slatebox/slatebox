// A plan is not lost for one id (server/infographics/plan-mend.mjs). The ids are real ones an agent wrote.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkContent, recompute } from '../web/app/imports/api/common/infographics/model.mjs'
import { mendFacts, mendRefs, plainPlan } from '../web/app/server/infographics/plan-mend.mjs'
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
  for (const [id, want] of [['f12', 'f12'], ['f12x', 'f12'], ['f13', undefined], ['f9-marker', undefined], ['nonexistent_placeholder_never_used', undefined], ['af1', undefined],
    // two facts named in one cell: nobody can say which is meant, so its number goes
    ['f1-f2', undefined], ['f1_minus_f2', undefined], ['f1 and f3', undefined], ['f1-is-wrong-use-f3', undefined]]) {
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

// Real facts of "global warming", each of which cost its page twice: no second plan can mend what is not the plan's.
const real = (display, value, more = {}) => ({ ...fact('f1', display, 'What it is'), ...(value !== undefined && { value }), ...more })
for (const [display, value, shown] of [['1,55 °C', 1.55, 1.55], ['3,7 mm/Jahr', 3.7, 3.7], ['36,8 Gt', 36.8, 36.8], ['0.20 m', 0.2, 0.2], ['37.4 billion tonnes', 37.4, 37400000000], ['about 50%', 50, 50], ['2006 to 2018', 12, undefined]])
  test(`a number is printed as it was given, and its value is the one it prints (${display})`, () => {
    const { content, problems } = settle(plan({ id: 's', kind: 'stat', data: { items: [item('One', 'f1')] } }), [real(display, value)])
    assert.deepEqual(problems, [])
    assert.deepEqual([content.facts[0].display, content.facts[0].value, content.facts[0].status], [display, shown, 'unsourced'])
  })
test('a bar whose facts have no value is as long as its numbers say; what prints two numbers is no bar', () => {
  const two = (a, b) => [{ ...fact('f1', a, 'Before') }, { ...fact('f2', b, 'Now') }], bar = plan({ id: 'b', kind: 'bar', data: { items: [item('Before', 'f1'), item('Now', 'f2')] } })
  const { content, problems } = settle(bar, two('280 ppm', '420 ppm'))
  assert.deepEqual(problems, [])
  assert.deepEqual(content.facts.map(({ value }) => value), [280, 420])
  assert.ok(settle(bar, two('1 in 4', '420 ppm')).problems.length)
  // (a number that no bar is drawn from gets none: a year is no length)
  assert.equal(settle(plan({ id: 's', kind: 'stat', data: { items: [item('One', 'f1')] } }), two('1969', '2')).content.facts[0].value, undefined)
})
test('what was worked out from a number with no source has none either, and wears its mark', () => {
  const from = { kind: 'computed', from: ['f2', 'f3'], method: 'difference of f2, f3' }
  const { content, problems } = settle(plan({ id: 's', kind: 'stat', data: { items: [item('One', 'f1')] } }), [real('140 ppm', 140, { source: from }), fact('f2', '420 ppm', 'Now'), fact('f3', '280 ppm', 'Before')])
  assert.deepEqual(problems, [])
  assert.deepEqual([content.facts[0].status, content.facts[0].source, content.facts[0].approved], ['unsourced', { kind: 'none' }, undefined])
  const sound = { ...real('140 ppm', 140, { source: from }), status: 'computed' }
  assert.deepEqual(mendFacts({ sections: [], facts: [sound] }).facts, [sound])
})

test('a worked out number with a decimal comma keeps it when it is worked out again', () => {
  const sum = (display, value) => ({ id: 'f3', text: 'Both', display, value, status: 'computed', source: { kind: 'computed', from: ['f1', 'f2'], method: 'sum of f1, f2' } })
  const again = (display) => recompute({ facts: [{ ...fact('f1', '1,5 °C', 'A'), value: 1.5 }, { ...fact('f2', '2,25 °C', 'B'), value: 2.25 }, sum(display, 9)] }).facts[2].display
  assert.deepEqual([again('1,55 °C'), again('1.55 °C'), again('1,200')], ['3,75 °C', '3.75 °C', '4'])
})

test('the foot of a page never says that numbers without a source have one', () => {
  const foot = (note, some = facts, topic = 'global warming') => settlePlan(plan({ id: 's', kind: 'stat', data: { items: [item('Warmer', 'f1')] } }).sections.slice(0, 1).concat({ id: 'footer', kind: 'footer', data: { sources: true, note } }).reduce((all, one) => ({ ...all, sections: [...all.sections, one] }), { ...plan(), sections: [] }), some, { topic, checkContent, maxSections: 6 }).content.sections.find((one) => one.kind === 'footer').data
  for (const note of ['Alle Zahlen stammen aus dem bereitgestellten Faktenblatt.', 'All figures are taken from the fact sheet provided for this poster.', 'Todas las cifras proceden de la hoja de datos facilitada.', 'Números da folha de factos fornecida.', 'Measured by satellites.']) assert.deepEqual(foot(note), { sources: true }, note)
  const sourced = facts.map((one) => ({ ...one, status: 'sourced', source: { kind: 'url', ref: 'https://example.org/a', title: 'A report' } }))
  assert.deepEqual(foot('Linked sources are printed below this poster.', sourced), { sources: true })
  assert.deepEqual(foot('Warming is measured against 1850.', sourced), { sources: true, note: 'Warming is measured against 1850.' })
  assert.deepEqual(foot('For internal use only', facts, 'global warming, and write "For internal use only" at the foot'), { sources: true, note: 'For internal use only' })
})

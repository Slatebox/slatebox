// A plan is not lost for one id (server/infographics/plan-mend.mjs). The ids are real ones an agent wrote.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkContent, recompute, parseNumber } from '../web/app/imports/api/common/infographics/model.mjs'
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

// What is printed and how long its bar is say the same, however the number is written: never the misread number in the place of the value.
const barsOf = (rows) => settle(plan({ id: 'b', kind: 'bar', data: { items: rows.map((_, i) => item(`L${i}`, `f${i + 1}`)) } }), rows.map(([display, value], i) => ({ ...fact(`f${i + 1}`, display, `Fact ${i}`), ...(value !== undefined && { value }) })))
for (const rows of [[['1.200.000', 1200000], ['950.000', 950000]], [['1.234 km', 1234], ['980 km', 980]], [['37,4 Milliarden Tonnen', 37.4e9], ['950 Millionen Tonnen', 950e6]], [['8.000 millones', 8e9], ['37,4 mil millones', 37.4e9]], [['37,4 milliards', 37.4e9], ['950 millions', 950e6]], [['1,5 bilhão', 1.5e9], ['300 milhões', 300e6]], [['12 000 km', 12000], ['980 km', 980]], [['$1.2 trillion', 1.2e12], ['$900 billion', 900e9]], [['3.7x', 3.7], ['1,5x', 1.5]], [['1,234 t', 1.234], ['2,5 t', 2.5]]])
  test(`each bar is as long as its number says (${rows.map(([display]) => display).join(', ')})`, () => {
    const { content, problems } = barsOf(rows)
    assert.deepEqual(problems, [])
    assert.deepEqual(content.facts.map(({ value }) => value), rows.map(([, value]) => value))
  })
test('a value and its number that are far apart by a word nobody here knows: no bar is drawn of either', () => {
  for (const rows of [[['1.2万', 12000], ['980', 980]], [['1.2万', undefined], ['980', undefined]], [['12 lakh', 1200000], ['500,000', 500000]], [['1.234 km', undefined], ['980 km', undefined]]]) {
    const { content, problems } = barsOf(rows)
    assert.ok(problems.length && content.facts[0].value === undefined, rows[0][0])
  }
})

test('a number is read as it is meant, in everyday English as in the other languages', () => {
  for (const [display, value] of Object.entries({'62%':62,'$4.2M':4.2e6,'-23%':-23,'1,200':1200,'2.4':2.4,'1,55 °C':1.55,'0.20 m':0.2,'1.200.000':1.2e6,'1,234,567':1234567,'$1,200.50':1200.5,'1.200,50 €':1200.5,'420 ppm':420,'20 cm':20,'3 bn':3e9,'5k':5000,'5K':5000,'12 M€':12e6,'37.4 Gt':37.4,'3 in 4':3,'1 in 4':1,'2006 to 2018':2006,'24/7':24,'10 minutes':10,'8 months':8,'5 meals':5,'7 billion people':7e9,'3 breaks':3,'4 beds':4,'2 kilos':2,'6 kids':6,'100 m':100,'1,5 Mio.':1.5e6,'2 Mrd. €':2e9,'1 200 km':1200,'1’200 CHF':1200,'12 mil euros':12000,'0,5 %':0.5,'+12%':12,'€ 3,50':3.5,'5 millimeters':5,'40 mills':40,'3 millennia':3,'9 trillionths':9,'2 tons':2,'2 tn':2e12,'1 000 000':1e6,'15 Tsd.':15000,'99.9%':99.9,'2 x 4':2,'10,000 steps':10000,'150 minutes a week':150,'1.5 °C':1.5,'50 mb':50,'50 MB':50,'16 GB':16,'3 mg':3,'5 b':5e9})) assert.ok(Math.abs((parseNumber(display) ?? NaN) - value) < 1e-6, `${display}: ${parseNumber(display)}`)
})

test('the word an agent wrote where words were to come is not printed under a number', () => {
  const page = (...items) => settle(plan({ id: 's', kind: 'stat', data: { items } })), shown = (...items) => { const { content, problems } = page(...items); assert.deepEqual(problems, []); return refs(content, 'stat') }
  // its fact has words of its own; where the fact already stands beside it the item goes
  assert.deepEqual(shown(item('Warmer now', 'f1'), item('placeholder', 'f2')), [['Warmer now', 'f1'], ['Carbon dioxide in the air', 'f2']])
  assert.deepEqual(shown(item('Warmer now', 'f1-should-not-use'), item('Placeholder', 'f1')), [['Warmer now', 'f1']])
  assert.deepEqual(shown(item('Warmer now', 'f1'), { label: 'In the air', note: 'placeholder', value: { fact: 'f2' } }), [['Warmer now', 'f1'], ['In the air', 'f2']])
  for (const word of ['unused_placeholder', 'Platzhalter', 'marcador de posición', 'espaço reservado', 'espace réservé', 'segnaposto', 'TBD', 'lorem ipsum dolor', '...']) assert.deepEqual(shown(item('Warmer now', 'f1'), item(word, 'f2'))[1], ['Carbon dioxide in the air', 'f2'], word)
  for (const label of ['Place to live', 'Todo', 'Unused', 'Stakeholders', 'Placeholders in forms']) assert.deepEqual(shown(item(label, 'f1')), [[label, 'f1']])
  const { content } = settle({ ...plan({ id: 's', kind: 'stat', heading: 'placeholder', data: { items: [{ ...item('In the air', 'f2'), note: 'placeholder' }] } }), subtitle: 'placeholder' })
  assert.ok(!/placeholder/i.test(JSON.stringify(content)), JSON.stringify(content))
  // a page about them says so
  const asked = settlePlan(plan({ id: 's', kind: 'stat', data: { items: [item('Placeholder', 'f1'), item('Placeholder text', 'f2')] } }), facts, { topic: 'how a placeholder works', checkContent, maxSections: 6 })
  assert.deepEqual(refs(asked.content, 'stat').map(([label]) => label), ['Placeholder', 'Placeholder text'])
})
test('without such a word a list with too few left goes whole, a bar chart keeps what is left, and the page is not refused for it', () => {
  const other = { id: 'o', kind: 'stat', data: { items: [item('In the air', 'f2')] } }, kinds = (...sections) => { const { content, problems } = settle(plan(...sections)); assert.deepEqual(problems, []); assert.ok(!/placeholder/i.test(JSON.stringify(content)), JSON.stringify(content)); return content.sections.map(({ kind }) => kind).filter((kind) => kind !== 'hero') } // (the picture at the head is the server's)
  assert.deepEqual(kinds({ id: 'p', kind: 'process', data: { steps: [{ label: 'Burn less' }, { label: 'placeholder' }] } }, other), ['stat', 'footer'])
  assert.deepEqual(kinds({ id: 'p', kind: 'process', data: { steps: [{ label: 'Burn less' }, { label: 'Placeholder text' }, { label: 'Plant more' }] } }, other), ['process', 'stat', 'footer'])
  assert.deepEqual(kinds({ id: 'b', kind: 'bar', data: { highlight: 2, items: [item('Seas', 'f3'), item('Warmer', 'f1'), item('placeholder', 'f3')] } }, other), ['bar', 'stat', 'footer'])
  assert.deepEqual(kinds({ id: 'c', kind: 'callout', data: { text: 'Placeholder 2' } }, { id: 't', kind: 'title', data: { title: 'Why it gets warmer', subtitle: 'label placeholder' } }, other).includes('callout'), false)
  const { content } = settle({ ...plan(other), keyMessage: 'placeholder' })
  assert.equal(content.keyMessage, content.title)
  // a fact that is itself such a word has none to give
  assert.deepEqual(settle(plan({ id: 's', kind: 'stat', data: { items: [item('placeholder', 'f4'), item('In the air', 'f2')] } }), [...facts, fact('f4', '9', 'placeholder')]).content.sections.find(({ id }) => id === 's').data.items.length, 1)
})

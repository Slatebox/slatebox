// Infographic model (A1, v2 native slates): the content check and the fact rules, the provenance record (v2; v1 read
// only by the migration), and the facts on the notes (cite). There is no write-back: a note's edit is an ordinary edit.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as model from '../web/app/imports/api/common/infographics/model.mjs'
import { bindingOf, checkCite, checkContent, checkRecord, citeFact, citesOf, computeFact, factMap, factsOf, hashOf, parseNumber, parseNoteId, readLegacyRecord, readRecord, recompute, recordView } from '../web/app/imports/api/common/infographics/model.mjs'
import { FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { BILL, COMPARE, REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const copy = (v) => structuredClone(v)
const messages = (content) => checkContent(content).errors.map((e) => `${e.path} ${e.message}`)

test('the fixtures pass the content check; the unsourced fact is listed for the person', () => {
  for (const c of [REMOTE_WORK, BILL]) assert.deepEqual(checkContent(c), { ok: true, errors: [], unsourced: [] })
  const compare = checkContent(COMPARE)
  assert.equal(compare.ok, true)
  assert.deepEqual(compare.unsourced, ['f-end'])
  const approved = copy(COMPARE)
  approved.facts.find((f) => f.id === 'f-end').approved = true
  assert.deepEqual(checkContent(approved).unsourced, [])
})

test('a computed fact is worked out again in code, and a mismatch is an error', () => {
  const c = copy(REMOTE_WORK)
  c.facts.find((f) => f.id === 'f-save').value = 12000
  c.facts.find((f) => f.id === 'f-save').display = '$12k'
  assert.ok(messages(c).some((m) => /worked out in code \(sum of f-commute, f-food and f-other\): 11000, not 12000/.test(m)))
  const vague = copy(REMOTE_WORK)
  vague.facts.find((f) => f.id === 'f-save').source.method = 'roughly the three added'
  assert.ok(messages(vague).some((m) => /cannot be checked in code/.test(m)))
  assert.deepEqual(computeFact(REMOTE_WORK.facts.find((f) => f.id === 'f-meetchange'), factMap(REMOTE_WORK)).value.toFixed(2), '-23.21')
})

test('every number drawn is a fact on the sheet, and the display shows its value', () => {
  const missing = copy(REMOTE_WORK)
  missing.sections.find((s) => s.id === 'office').data.items[0].value = { fact: 'f-nowhere' }
  assert.ok(messages(missing).some((m) => /names f-nowhere, which is not on the fact sheet/.test(m)))
  const off = copy(REMOTE_WORK)
  off.facts.find((f) => f.id === 'f-days').display = '3.4'
  assert.ok(messages(off).some((m) => /shows 3.4, but the value is 2.4/.test(m)))
  // A rounded or scaled display is the same number.
  const scaled = copy(REMOTE_WORK)
  Object.assign(scaled.facts.find((f) => f.id === 'f-commute'), { value: 4213, display: '$4.2k' })
  scaled.facts.find((f) => f.id === 'f-save').value = 11013
  assert.equal(messages(scaled).filter((m) => /f-commute|facts\[5\]/.test(m)).length, 0)
})

test('parts reconcile with their total; a funnel narrows; a bar is never below zero', () => {
  const parts = copy(REMOTE_WORK)
  parts.facts.find((f) => f.id === 'f-save').source = { kind: 'document', title: 'A report' }
  parts.facts.find((f) => f.id === 'f-save').status = 'sourced'
  parts.facts.find((f) => f.id === 'f-save').value = 12000
  parts.facts.find((f) => f.id === 'f-save').display = '$12k'
  assert.ok(messages(parts).some((m) => /parts add up to 11000, not 12000/.test(m)))
  const funnel = copy(COMPARE)
  funnel.facts.find((f) => f.id === 'f-end').value = 900
  funnel.facts.find((f) => f.id === 'f-end').display = '900'
  assert.ok(messages(funnel).some((m) => /A funnel narrows/.test(m)))
  const bar = copy(REMOTE_WORK)
  Object.assign(bar.facts.find((f) => f.id === 'f-meet26'), { value: -1, display: '-1 h' })
  assert.ok(messages(bar).some((m) => /below zero/.test(m)))
})

test('numbers are read from displays without rewriting them', () => {
  assert.equal(parseNumber('62%'), 62)
  assert.equal(parseNumber('$4.2M'), 4200000)
  assert.equal(parseNumber('$11k'), 11000)
  assert.equal(parseNumber('-23%'), -23)
  assert.equal(parseNumber('−23%'), -23)
  assert.equal(parseNumber('1,200'), 1200)
  assert.equal(parseNumber('11.2 h'), 11.2)
  assert.equal(parseNumber('5 minutes'), 5)
  assert.equal(parseNumber('3 million'), 3000000)
  assert.equal(parseNumber('two-thirds'), null)
  for (const [text, number] of [['1,55 °C', 1.55], ['36,8 Gt', 36.8], ['3,7 mm/Jahr', 3.7], ['-0,5 %', -0.5], ['0.20 m', 0.2], ['0,20 m', 0.2], ['$4.2 m', 4200000], ['4.2m', 4200000], ['12,500', 12500], ['1,234,567', 1234567], ['8 million', 8000000]]) assert.equal(parseNumber(text), number, text)
})

/** What fn answers, and that it answered within ms. The old readings took seconds to minutes on the same texts. */
const within = (ms, what, fn) => {
  const from = performance.now()
  const answer = fn()
  const took = performance.now() - from
  assert.ok(took < ms, `${what} took ${Math.round(took)} ms`)
  return answer
}

test('a display is read as far as a display may go, so a very long one takes no time', () => {
  assert.equal(parseNumber('about '.padEnd(78) + '42'), 42)
  assert.equal(parseNumber(' '.repeat(80) + '42'), null)
  for (const [what, text] of [['spaces', ' '.repeat(100_000)], ['minus signs and spaces', '- '.repeat(50_000)], ['digits', '1'.repeat(100_000) + 'x']]) within(250, what, () => parseNumber(text))
})

test('content its schema refuses is not read further; its facts with no source are still listed', () => {
  const long = copy(COMPARE)
  long.facts[0].display = ' '.repeat(100_000)
  long.facts[0].value = 7
  const checked = within(250, 'a display of spaces', () => checkContent(long))
  assert.deepEqual(checked, { ok: false, errors: [{ path: 'facts[0].display', message: 'must be at most 40 characters' }], unsourced: ['f-end'] })
  // a rule of the facts is not reported beside it: that one is found once the content is of the size it may be
  long.facts[1].value = -987
  assert.equal(checkContent(long).errors.length, 1)
  long.facts[0] = copy(COMPARE.facts[0])
  assert.ok(checkContent(long).errors.some((e) => /but the value is -987/.test(e.message)))
})

test('a section whose data its schema refuses says so, and the other sections are still checked', () => {
  const c = copy(REMOTE_WORK)
  const at = c.sections.findIndex((s) => s.id === 'office')
  const label = 'x'.repeat(100)
  c.sections[at].data.items[0] = { ...c.sections[at].data.items[0], label, value: { fact: 'f-nowhere' } }
  const other = c.sections.findIndex((s, i) => i > at && factsOf(s).length)
  c.sections[other].data = JSON.parse(JSON.stringify(c.sections[other].data).replace(/"fact":"[^"]+"/, '"fact":"f-elsewhere"'))
  assert.deepEqual(messages(c).filter((m) => m.startsWith(`sections[${at}]`)), [`sections[${at}].data.items[0].label must be at most 80 characters`])
  assert.ok(messages(c).some((m) => m.startsWith(`sections[${other}]`) && /names f-elsewhere/.test(m)))
})

test('the other readings of a text take no time on a very long one', () => {
  const n = 100_000
  const fact = (display) => ({ facts: [{ id: 'a', value: 2 }, { id: 'b', status: 'computed', value: 1, display, source: { method: 'sum', from: ['a'] } }] })
  for (const [what, fn] of [
    ['a note id of dashes', () => parseNoteId('-'.repeat(n))],
    ['a note id of parts', () => parseNoteId('--a'.repeat(n / 4))],
    ['a credit id', () => model.isCreditNote({ id: '--credit-1'.repeat(n / 10) + 'x' })],
    ['a label of braces', () => model.labelFacts({ labels: ['{'.repeat(n), '{a'.repeat(n / 2)] })],
    ['a display in a long text', () => model.replaceDisplay('1 '.repeat(n / 2), '1', '2')],
    ['a display of minus signs', () => recompute(fact('1' + '- '.repeat(n / 2)))],
    ['a method of spaces', () => computeFact({ source: { method: ' '.repeat(n) + 'x', from: [] } }, new Map())],
  ]) within(1000, what, fn)
})

test('the record is v2 provenance, read only at its version and checked by its schema; v1 only by the migration', () => {
  assert.equal(readRecord({ options: { infographic: { v: 2 } } }), null, 'v2 without provenance')
  const { record } = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait' })
  assert.equal(record.v, 2)
  assert.deepEqual(checkRecord(record), { ok: true, errors: [] })
  assert.equal(readRecord({ options: { infographic: record } }), record)
  assert.equal(record.provenance.contentHash, hashOf(REMOTE_WORK))
  assert.equal(record.provenance.builtAt, undefined, 'a built-in\'s hash is the same on every start')
  assert.ok(checkRecord({ ...record, provenance: { ...record.provenance, look: { ...record.provenance.look, styleId: 'neon' } } }).errors.some((e) => e.path === 'provenance.look.styleId'))
  const legacy = { v: 1, content: REMOTE_WORK, styleId: 'editorial', layout: 'grid', seed: 1, frame: { preset: 'portrait', box: { x: 0, y: 0, w: 1080, h: 1350 }, noteId: 'ig-1-frame' }, sections: {} }
  assert.equal(readRecord({ options: { infographic: legacy } }), null, 'nothing reads a v1 record as an infographic')
  assert.equal(readLegacyRecord({ options: { infographic: legacy } }), legacy)
  assert.deepEqual(checkRecord(legacy), { ok: true, errors: [] })
  assert.equal(recordView({ options: { infographic: legacy } }).prefix, 'ig-1')
  const view = recordView({ options: { infographic: record } })
  assert.deepEqual([view.styleId, view.layout, view.frame.preset, view.prefix], ['editorial', 'grid', 'portrait', 'ig-1'])
})

test('there is no write-back: the model offers none', () => {
  assert.equal(model.writeBack, undefined)
})

test('a note is placed by its part, or before the engine stores parts by its id', () => {
  const { placed: layout } = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', seed: 7 })
  const group = layout.sections.meetings.groupId
  assert.deepEqual(parseNoteId(`${group}--label-1`), { groupId: group, slot: 'label', index: 1 })
  assert.deepEqual(bindingOf(layout, { options: { id: `${group}--label-1` } }), { sectionId: 'meetings', slot: 'label', index: 1, manual: false })
  assert.deepEqual(bindingOf(layout, { options: { id: 'x', sbPart: { section: 'office', slot: 'value', index: 0, manual: true } } }), { sectionId: 'office', slot: 'value', index: 0, manual: true })
  assert.equal(bindingOf(layout, { options: { id: 'a-free-note' } }), null)
})

test('cite: a fact on a note keeps its source; an unsourced or computed one says so; the schema checks it', () => {
  const facts = factMap(BILL)
  const days = citeFact(facts.get('f-days'), facts)
  assert.deepEqual(days, { id: 'f-days', text: facts.get('f-days').text, display: '10 days', value: 10, status: 'sourced', source: { kind: 'url', ref: facts.get('f-days').source.ref, title: 'congress.gov' } })
  assert.deepEqual(citeFact(facts.get('f-cloture'), facts).source, { kind: 'doc', title: 'U.S. Senate Rule XXII' })
  const end = factMap(COMPARE).get('f-end')
  assert.equal(citeFact(end, factMap(COMPARE)).status, 'unsourced')
  assert.deepEqual(checkCite({ facts: [days] }), [])
  assert.ok(checkCite({ facts: [{ ...days, status: 'maybe' }] }).length > 0)
})

test('a second page on the slate is never taken for the current one: another infographic, or this one pasted under new ids', () => {
  const c = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait' })
  const page = (ids, dx) => c.operations.filter((op) => op.kind === 'add_nodes').map((op) => ({ options: { id: ids(op.ids[0]), text: op.text, xPos: op.x + dx, yPos: op.y, width: op.width, height: op.height, sbPart: op.style.part } }))
  const current = page((id) => id, 0)
  const alone = recordView({ options: { infographic: c.record }, nodes: current })
  assert.ok(Object.keys(alone.sections).length > 1)
  // each beside it, a page's width away and more
  for (const [name, ids] of Object.entries({ another: (id) => id.replace(/^ig-[0-9a-z]+/, 'ig-zz9'), pasted: (id) => `p${hashOf(id)}` })) {
    const second = page(ids, 3000)
    const free = (id, xPos) => ({ options: { id, text: 'By hand', xPos, yPos: 200, width: 60, height: 40 } })
    const slate = { options: { infographic: c.record }, nodes: [...current, ...second, free('over-it', 300), free('over-the-second', 3300)] }
    const view = recordView(slate), own = model.ownNotes(slate, view)
    assert.deepEqual(view.sections, alone.sections, name)
    assert.ok(current.every(({ options }) => own(options)), name)
    assert.ok(!second.some(({ options }) => own(options)), name)
    assert.deepEqual([own(slate.nodes.at(-2).options), own(slate.nodes.at(-1).options)], [true, false], `${name}: a person's note belongs to the page it lies on`)
  }
})

test('citesOf gathers the facts the notes cite; without cite it falls back to the provenance and the notes\' parts', () => {
  const c = compile(REMOTE_WORK, { styleId: 'editorial', layout: 'grid', frame: 'portrait', engine: FULL_SUPPORT })
  // a slate as the engine stores cite (E1: options.cite)
  const nodes = c.operations.filter((op) => op.kind === 'add_nodes').map((op) => ({ options: { id: op.ids[0], text: op.text, ...(op.style.cite && { cite: op.style.cite }), sbPart: op.style.part } }))
  const slate = { options: { infographic: c.record }, nodes }
  const cited = citesOf(slate)
  const meet = cited.find((f) => f.id === 'f-meet26')
  assert.ok(meet && meet.noteIds.length >= 1)
  assert.equal(meet.display, REMOTE_WORK.facts.find((f) => f.id === 'f-meet26').display)
  // the same slate on today's engine (no cite stored): the provenance and the parts give the same facts
  const bare = { options: { infographic: c.record }, nodes: nodes.map(({ options: { cite, ...rest } }) => ({ options: rest })) }
  const fallback = citesOf(bare)
  assert.ok(fallback.some((f) => f.id === 'f-meet26' && f.noteIds.includes(meet.noteIds[0])))
  assert.deepEqual(citesOf({ options: {}, nodes: [] }), [])
  void applyPlanToJSON
})

test('recompute keeps a computed percentage sign and precision', () => {
  const c = copy(REMOTE_WORK)
  c.facts.find((f) => f.id === 'f-meet26').value = 12.6
  c.facts.find((f) => f.id === 'f-meet26').display = '12.6 h'
  recompute(c)
  const change = c.facts.find((f) => f.id === 'f-meetchange')
  assert.equal(change.display, '13%')
  assert.ok(Math.abs(change.value - 12.5) < 0.01)
})

test('a number is read with the spaces, signs and words people put around it', () => {
  assert.equal(parseNumber('  -  $ 4.2   million'), -4200000)
  assert.equal(parseNumber('about\n1,200\tpeople'), 1200)
})

test('a stored record is read within the contract\'s limits, whatever the last save held', () => {
  const content = structuredClone(REMOTE_WORK)
  const slate = (c) => ({ options: { infographic: { v: 2, provenance: { content: c, look: {} } } }, nodes: [] })
  assert.equal(recordView(slate(content)).content, content) // one that fits is read as it is
  const long = structuredClone(content)
  long.title = 'a '.repeat(50000)
  const section = long.sections.find((s) => s.data?.items?.[0]?.label)
  section.data.items[0].label = 'b'.repeat(50000)
  long.sections.push(...Array.from({ length: 500 }, () => structuredClone(section)))
  const read = recordView(slate(long)).content
  assert.equal(read.title.length, 90)
  assert.equal(read.sections.length, 12)
  assert.equal(read.sections.find((s) => s.id === section.id).data.items[0].label.length, 80)
  assert.equal(long.title.length, 100000) // the slate itself is not changed
})

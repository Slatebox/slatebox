// Infographic model (A1): the content check and the fact rules, the record, and write-back.
import assert from 'node:assert/strict'
import test from 'node:test'
import { bindingOf, checkContent, checkRecord, computeFact, factMap, parseNumber, parseNoteId, readRecord, recompute, writeBack } from '../web/app/imports/api/common/infographics/model.mjs'
import { compile } from '../web/app/imports/api/common/infographics/compile.mjs'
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
})

test('the record is read only at its version, checked by its schema, and compiled records pass', () => {
  assert.equal(readRecord({ options: { infographic: { v: 2 } } }), null)
  const { record } = compile(REMOTE_WORK, { themeId: 'editorial', layout: 'grid', frame: 'portrait' })
  assert.deepEqual(checkRecord(record), { ok: true, errors: [] })
  assert.equal(readRecord({ options: { infographic: record } }), record)
  assert.ok(checkRecord({ ...record, themeId: 'neon' }).errors.some((e) => e.path === 'themeId'))
})

test('a note is bound by its part, or before the engine stores parts by its id', () => {
  const { record } = compile(REMOTE_WORK, { themeId: 'editorial', layout: 'grid', frame: 'portrait', seed: 7 })
  const group = record.sections.meetings.groupId
  assert.deepEqual(parseNoteId(`${group}--label-1`), { groupId: group, slot: 'label', index: 1 })
  assert.deepEqual(bindingOf(record, { options: { id: `${group}--label-1` } }), { sectionId: 'meetings', slot: 'label', index: 1, manual: false })
  assert.deepEqual(bindingOf(record, { options: { id: 'x', sbPart: { section: 'office', slot: 'value', index: 0, manual: true } } }), { sectionId: 'office', slot: 'value', index: 0, manual: true })
  assert.equal(bindingOf(record, { options: { id: 'a-free-note' } }), null)
})

test('write-back: words change the section data exactly; a free note or a mark is not bound', () => {
  const { record } = compile(REMOTE_WORK, { themeId: 'editorial', layout: 'grid', frame: 'portrait' })
  const id = (section, slot, index = 0) => `${record.sections[section].groupId}--${slot}-${index}`
  const label = writeBack(record, { id: id('meetings', 'label', 1) }, '2026 (so far)  ')
  assert.equal(label.sectionId, 'meetings')
  assert.equal(label.content.sections.find((s) => s.id === 'meetings').data.items[1].label, '2026 (so far)  ')
  assert.equal(record.content.sections.find((s) => s.id === 'meetings').data.items[1].label, '2026', 'the record is not changed in place')
  const heading = writeBack(record, { id: id('savings', 'heading') }, 'Money kept')
  assert.equal(heading.content.sections.find((s) => s.id === 'savings').heading, 'Money kept')
  const title = writeBack(record, { id: id('title', 'title') }, 'Remote Work in 2026')
  assert.equal(title.content.title, 'Remote Work in 2026')
  assert.equal(writeBack(record, { id: 'someone-else' }, 'x'), null)
  assert.equal(writeBack(record, { id: id('meetings', 'bar', 0) }, 'x'), null)
})

test('write-back: a new number keeps its source only when the person says so; computed facts follow', () => {
  const { record } = compile(REMOTE_WORK, { themeId: 'editorial', layout: 'grid', frame: 'portrait' })
  const value = `${record.sections.savings.groupId}--value-0`
  const changed = writeBack(record, { id: value }, '$5.2k')
  const fact = changed.content.facts.find((f) => f.id === 'f-commute')
  assert.equal(fact.display, '$5.2k')
  assert.equal(fact.value, 5200)
  assert.equal(fact.status, 'unsourced')
  assert.deepEqual(fact.source, { kind: 'none' })
  assert.deepEqual(changed.confirm, { factId: 'f-commute', source: { kind: 'document', title: 'Design test sample data' } })
  // The total is worked out again, at the scale it was written in.
  const total = changed.content.facts.find((f) => f.id === 'f-save')
  assert.equal(total.value, 12000)
  assert.equal(total.display, '$12k')
  assert.equal(checkContent(changed.content).errors.length, 0)
  const kept = writeBack(record, { id: value }, '$5.2k', { keepSource: true })
  assert.equal(kept.content.facts.find((f) => f.id === 'f-commute').status, 'sourced')
  assert.equal(kept.confirm, undefined)
  // The same number written another way keeps its source.
  const same = writeBack(record, { id: value }, '$4.2k / yr')
  assert.equal(same.content.facts.find((f) => f.id === 'f-commute').status, 'sourced')
  assert.equal(same.content.facts.find((f) => f.id === 'f-commute').display, '$4.2k / yr')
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

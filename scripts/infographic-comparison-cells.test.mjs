// Comparison cells that only repeat the row's label (PROD 2026-12-06, prod-ig 390 run: "How a city recycling program
// works" printed Collection / Sorting / Processing in every Key Goal and Responsibility cell). Each cell cited the
// fact that names its row (display "Collection") and the page printed that display, not the cell's own words.
import assert from 'node:assert/strict'
import test from 'node:test'
import { FULL_SUPPORT, compile } from '../web/app/imports/api/common/infographics/compile.mjs'
import { KINDS } from '../web/app/imports/api/common/infographics/components/index.mjs'
import { cellShows, repeatsLabel } from '../web/app/imports/api/common/infographics/components/comparison.mjs'
import { COMPARE } from './infographic-compile-fixtures.mjs'

const you = { kind: 'text', title: 'Your words' }
const phase = (id, name, text) => ({ id, text, display: name, source: you, status: 'sourced' })

// The shape the agent planned on thin input: phase facts whose display is the phase's name, a process of the phases,
// and a comparison whose rows are the phases and whose cells cite the phase's fact.
const RECYCLING = {
  v: 1,
  title: 'How Our City Recycling Program Works',
  keyMessage: 'Every individual action counts.',
  facts: [
    phase('f-collect', 'Collection', 'Collection is the first phase: recyclables are gathered from residential bins.'),
    phase('f-sort', 'Sorting', 'Sorting is the central phase: materials are separated by type at the facility.'),
    phase('f-process', 'Processing', 'Processing is the final phase: sorted items become raw materials.'),
    { id: 'f-tons', text: 'Tons collected each week', value: 120, display: '120 t', source: you, status: 'sourced' },
  ],
  sections: [
    { id: 'phases', kind: 'process', heading: 'The recycling lifecycle', data: { numbered: true, steps: [
      { label: 'Collection', note: 'Recyclables gathered from bins.' },
      { label: 'Sorting', note: 'Separated by type at the facility.' },
      { label: 'Processing', note: 'Turned into raw materials.' },
    ] } },
    { id: 'roles', kind: 'comparison', heading: 'Phase comparison and roles', data: {
      columns: [{ label: 'Key Goal' }, { label: 'Responsibility' }],
      rows: [
        { label: '1. Collection', cells: [{ mark: 'text', text: 'Gather clean recyclables', value: { fact: 'f-collect' } }, { mark: 'text', text: 'Residents and haulers', value: { fact: 'f-collect' } }] },
        { label: '2. Sorting', cells: [{ mark: 'text', text: 'Separate by material', value: { fact: 'f-sort' } }, { mark: 'text', value: { fact: 'f-sort' } }] },
        { label: '3. Processing', cells: [{ mark: 'text', text: 'Make new raw materials', value: { fact: 'f-process' } }, { mark: 'text', text: '120 tons a week', value: { fact: 'f-tons' } }] },
      ],
    } },
    { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
  ],
}

// the words each cell note prints, in cell order
const cellTexts = (compiled, sectionId) => {
  const g = compiled.placed.sections[sectionId].groupId
  return compiled.operations.filter((op) => op.kind === 'add_nodes' && op.ids?.[0]?.startsWith(`${g}--cell-`))
    .sort((a, b) => Number(a.ids[0].split('-').pop()) - Number(b.ids[0].split('-').pop())).map((op) => op.text)
}
const OPTS = { styleId: 'editorial', layout: 'grid', frame: 'portrait', seed: 7 }

test('a comparison cell never prints its row\'s own label: it prints its own words, or a dash when it has none', () => {
  const shown = cellTexts(compile(RECYCLING, OPTS), 'roles')
  assert.deepEqual(shown, ['Gather clean recyclables', 'Residents and haulers', 'Separate by material', '\u2014', 'Make new raw materials', '120 t'])
  for (const name of ['Collection', 'Sorting', 'Processing']) assert.ok(!shown.includes(name), `${name} printed in a cell`)
})

test('a number cell still prints its fact exactly as its source says it, and words that are not the label are kept', () => {
  // a fact whose display is a number wins over the cell's words ("120 tons a week" is never printed over "120 t")
  const facts = new Map(RECYCLING.facts.map((f) => [f.id, f]))
  const factById = (id) => facts.get(id) || null
  const row = RECYCLING.sections[1].data.rows[2]
  assert.deepEqual(cellShows(row.cells[1], { row, column: { label: 'Responsibility' }, factById }), { text: '120 t', from: 'fact' })
  // a word fact that is not the row's label is printed as before (G2: a product fact's own words)
  assert.deepEqual(cellShows({ mark: 'text', text: 'Paid plans', value: { fact: 'f-sort' } }, { row: { label: 'Price' }, column: { label: 'Miro' }, factById }), { text: 'Sorting', from: 'fact' })
  // a display that repeats the column's label is no answer either
  assert.deepEqual(cellShows({ mark: 'text', text: 'Weekly', value: { fact: 'f-sort' } }, { row: { label: 'When' }, column: { label: 'Sorting' }, factById }), { text: 'Weekly', from: 'text' })
  // marks stay glyphs; a plain text cell prints its text
  assert.equal(cellShows({ mark: 'yes' }, { row: { label: 'x' }, column: { label: 'y' }, factById }), null)
  assert.deepEqual(cellShows({ mark: 'text', text: 'Free' }, { row: { label: 'Price' }, factById }), { text: 'Free', from: 'text' })
  assert.equal(repeatsLabel('Collection', '1. Collection'), true)
  assert.equal(repeatsLabel('collection!', 'Collection'), true)
  assert.equal(repeatsLabel('Free', 'Free tier'), false)
  assert.equal(repeatsLabel('', ''), false)
})

test('a cell that prints its own words cites no fact (never the phase fact the process shows); a number cell cites its fact', () => {
  const compiled = compile(RECYCLING, { ...OPTS, engine: FULL_SUPPORT })
  const g = compiled.placed.sections.roles.groupId
  const cell = (index) => compiled.operations.find((op) => op.ids?.[0] === `${g}--cell-${index}`)
  assert.equal(cell(0).text, 'Gather clean recyclables')
  assert.equal(cell(0).style.cite, undefined, 'its own words are not the phase fact')
  assert.equal(cell(3).style.cite, undefined, 'the dash cites nothing')
  assert.deepEqual(cell(5).style.cite.facts.map((f) => f.id), ['f-tons'])
  assert.equal(cell(5).style.cite.facts[0].display, '120 t')
  // without the facts, the kind binds as before (a cited cell to its fact)
  assert.deepEqual(KINDS.comparison.bindings(RECYCLING.sections[1].data)['cell-0'], { fact: 'f-collect' })
})

test('a comparison whose cells cite no fact prints exactly as before', () => {
  assert.deepEqual(cellTexts(compile(COMPARE, OPTS), 'table'), ['Per seat', 'Free'])
})

// A note's font as the operations name it (imports/api/common/offered-font.mjs). A note made without a font
// (through the API or MCP) holds the engine's default stack 'Arial, sans-serif'; a look copied from it into an
// operation was refused ('Operation 1 fontFamily must be one of ...'). Every import that takes after a slate's
// last note or a team's preset (Mermaid, other diagrams, the security view, Mermaid sync) goes through newNoteStyle.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { offeredFont, readableFont } from '../web/app/imports/api/common/offered-font.mjs'
import { diagramPlans, importOrigin, lastNoteLook, parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import { importNoteStyle, newNoteStyle } from '../web/app/imports/api/common/mermaid/plan.mjs'

const requireApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON, validatePlan, DEFAULT_FONTS } = requireApp('slateboxjs/operations')
const { DEFAULT_NOTE_STYLE } = requireApp('slateboxjs/workshops/model')

const note = (id, extra = {}) => ({
  options: { id, text: id, xPos: 0, yPos: 0, width: 160, height: 68, backgroundColor: '#f0f0f0', borderColor: '#cccccc', borderWidth: 1, ...extra },
  relationships: { associations: [] },
})

test('the engine default stack names Arial; any case, quotes and fallbacks name the offered font', () => {
  assert.equal(DEFAULT_NOTE_STYLE.fontFamily, 'Arial, sans-serif')
  assert.equal(offeredFont(DEFAULT_NOTE_STYLE.fontFamily), 'Arial')
  assert.equal(offeredFont('manrope'), 'Manrope')
  assert.equal(offeredFont('"Roboto Slab", Georgia, serif'), 'Roboto Slab')
  for (const font of DEFAULT_FONTS) assert.equal(offeredFont(font), font)
})

test('a font not offered, a generic family, nothing or a huge value names no font', () => {
  for (const value of ['Helvetica, Arial, sans-serif', 'sans-serif', 'Comic Papyrus', '', '  ', null, undefined, 12, ['Arial'], 'Arial'.padEnd(201, ' ')]) {
    assert.equal(offeredFont(value), undefined, JSON.stringify(value))
  }
  assert.equal(readableFont('Comic Papyrus'), 'Comic Papyrus', 'read as it is')
  assert.equal(readableFont(DEFAULT_NOTE_STYLE.fontFamily), 'Arial')
})

test('a new note style names only a font the operations take', () => {
  assert.equal(newNoteStyle({ backgroundColor: '#e2f0d9', fontFamily: DEFAULT_NOTE_STYLE.fontFamily }).fontFamily, 'Arial')
  assert.equal('fontFamily' in newNoteStyle({ backgroundColor: '#e2f0d9', fontFamily: 'Helvetica Neue' }), false)
  assert.equal(importNoteStyle({ backgroundColor: '#e2f0d9', fontFamily: "'lora', serif" }).fontFamily, 'Lora')
  for (const look of [{ fontFamily: DEFAULT_NOTE_STYLE.fontFamily }, { fontFamily: 'Helvetica' }]) {
    const plan = { message: 'm', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', text: 'x', style: newNoteStyle({ backgroundColor: '#e2f0d9', ...look }) }] }
    assert.equal(validatePlan(plan).valid, true, JSON.stringify(look))
  }
})

test('an import onto a slate whose last note was made without a font (or wears a team preset stack) applies', () => {
  const model = parseMermaid('flowchart TD\n  A --> B')
  const cases = [
    { nodes: [note('a', { fontFamily: DEFAULT_NOTE_STYLE.fontFamily })], preset: undefined, want: 'Arial' },
    { nodes: [], preset: { backgroundColor: '#e2f0d9', fontFamily: 'Arial, sans-serif' }, want: 'Arial' },
    { nodes: [note('a', { fontFamily: 'Comic Papyrus, cursive' })], preset: undefined, want: 'Manrope' },
  ]
  for (const { nodes, preset, want } of cases) {
    const slate = { options: { name: 's' }, nodes }
    const drawn = diagramPlans(model, { existingIds: nodes.map((n) => n.options.id), origin: importOrigin(nodes), noteStyle: lastNoteLook(nodes), preset })
    let after = slate
    for (const plan of drawn.plans) after = applyPlanToJSON(after, plan, { requireMatches: true }).slate
    const added = after.nodes.slice(nodes.length).map((n) => n.options.fontFamily)
    assert.deepEqual(added, [want, want], JSON.stringify({ preset, last: nodes[0]?.options.fontFamily }))
  }
})

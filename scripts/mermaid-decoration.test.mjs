// Mermaid round trip without leaks (DOGFOOD-ARCH-6, 2026-12-05, Living architecture on Slatebox's own repositories):
//   a presentation's staging notes (sb-stage-*) and notes marked decoration never reach an export (plain or canonical)
//   [(db)] comes in as the database outline (not a rectangle) and goes back out as [(db)]
// Run: node --test scripts/mermaid-decoration.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateToMermaid, parseMermaid, diagramPlans } from '../web/app/imports/api/common/mermaid/index.mjs'
import { isDecoration } from '../web/app/imports/api/common/mermaid/export.mjs'
import { slateToDiagram } from '../web/app/imports/api/common/diagram-export/index.mjs'

const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 0, yPos: 0, width: 160, height: 80, ...extra }, relationships: { associations: [] } })

test('a presentation\'s staging and decoration notes are not written to any export', () => {
  const api = note('api', 'API')
  api.relationships.associations.push({ parentId: 'api', childId: 'db', id: 'api->db' })
  const slate = { options: { name: 'Containers' }, nodes: [
    api, note('db', 'Ledger'),
    note('sb-stage-1-title', 'Containers of Slatebox'), note('sb-stage-2-caption', 'How the parts talk'), note('sb-stage-3-art', ''),
    note('legend-ribbon', 'Drawn by the agent', { decoration: true }),
  ] }
  for (const out of [slateToMermaid(slate), slateToMermaid(slate, { canonical: true })]) {
    const text = out.mermaid
    assert.doesNotMatch(text, /sb-stage|Containers of Slatebox|How the parts talk|Drawn by the agent/, text)
    assert.match(text, /API/)
    assert.match(text, /Ledger/)
  }
})

test('[(db)] imports as the database outline and exports as [(db)] again', () => {
  const model = parseMermaid('flowchart LR\n  api[API] --> db[(Ledger)]')
  const drawn = diagramPlans(model, { origin: { x: 0, y: 0 } })
  let slate = { options: { name: 'Imported' }, nodes: [] }
  for (const plan of drawn.plans) slate = applyPlanToJSON(slate, plan, { userMessage: 'import', requireMatches: true }).slate
  const db = slate.nodes.find((n) => n.options.text === 'Ledger')
  assert.equal(db.options.shapeRef?.name, 'cylinder', `a database, not a ${db.options.shape}`)
  assert.match(slateToMermaid(slate).mermaid, /db\[\("?Ledger"?\)\]/)
})

// B21 (2026-12-12): the marks the engine stores on both its shapes, read by every export (Mermaid, draw.io, Excalidraw)
test('a legend note, a worn style\'s art and a decoration note are left out of every export; an infographic\'s own legend stays', () => {
  assert.equal(isDecoration({ id: 'a', sbRole: 'legend' }), true, 'a legend (the engine role key) with no infographic part')
  assert.equal(isDecoration({ id: 'a', sbRole: 'legend', sbPart: { section: 'chart', slot: 'label', index: 0 } }), false, 'a chart\'s key is part of the picture')
  assert.equal(isDecoration({ id: 'a', sbRole: 'title' }), false, 'an infographic title is words of the slate')
  assert.equal(isDecoration({ id: 'a', styleRole: 'caption' }), true)
  assert.equal(isDecoration({ id: 'a', styleRole: '' }), false)
  assert.equal(isDecoration({ id: 'a', decoration: true }), true)
  assert.equal(isDecoration({ id: 'a' }), false)

  const api = note('api', 'API')
  api.relationships.associations.push({ parentId: 'api', childId: 'db', id: 'api->db' })
  const slate = { options: { name: 'Containers' }, nodes: [
    api, note('db', 'Ledger', { xPos: 300 }),
    note('legend', 'As of acme/api @ abc1234', { sbRole: 'legend', xPos: 600 }),
    note('style-title', 'A tour of the parts', { styleRole: 'title', yPos: -200 }),
    note('backdrop', '', { styleRole: 'decor', xPos: -100, yPos: -100, width: 2000, height: 1000 }),
    note('key', 'Revenue', { sbRole: 'legend', sbPart: { section: 'chart', slot: 'label', index: 0 }, xPos: 900 }),
  ] }
  const texts = [
    slateToMermaid(slate).mermaid, slateToMermaid(slate, { canonical: true }).mermaid,
    slateToDiagram(slate, 'drawio').content, slateToDiagram(slate, 'excalidraw').content,
  ]
  for (const text of texts) {
    assert.doesNotMatch(text, /As of acme|A tour of the parts|subgraph/, text)
    assert.match(text, /API/)
    assert.match(text, /Ledger/)
    assert.match(text, /Revenue/, 'an infographic\'s legend is kept')
  }
  // a style's backdrop never turns the diagram into a group of it
  assert.doesNotMatch(slateToMermaid(slate).mermaid, /backdrop/)
})

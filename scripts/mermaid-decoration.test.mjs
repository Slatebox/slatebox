// Mermaid round trip without leaks (DOGFOOD-ARCH-6, 2026-12-05, Living architecture on Slatebox's own repositories):
//   a presentation's staging notes (sb-stage-*) and notes marked decoration never reach an export (plain or canonical)
//   [(db)] comes in as the database outline (not a rectangle) and goes back out as [(db)]
// Run: node --test scripts/mermaid-decoration.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateToMermaid, parseMermaid, diagramPlans } from '../web/app/imports/api/common/mermaid/index.mjs'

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

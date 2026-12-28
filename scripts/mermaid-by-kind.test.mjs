// The colors of a diagram an outside agent draws from Mermaid without choosing any (common/mermaid/by-kind.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/parse.mjs'
import { noteSize } from '../web/app/imports/api/common/mermaid/layout.mjs'
import { diagramPlans } from '../web/app/imports/api/common/mermaid/plan.mjs'
import { coloredByKind } from '../web/app/imports/api/common/mermaid/by-kind.mjs'

const FLOW = 'flowchart TD\n a([Request]) --> b{Under 50?}\n b -->|yes| c[Support]\n b -->|no| d[(Ledger)]\n c --> e[Mail]'
const fills = (model, options) => Object.fromEntries(diagramPlans(model, options).plans.flatMap((p) => p.operations).filter((op) => op.kind === 'add_nodes').map((op) => [op.text, op.style.backgroundColor]))

test('each kind of step has one color; without the choice an import looks as it did', () => {
  const colored = fills(parseMermaid(FLOW), { byKind: true }), plain = fills(parseMermaid(FLOW))
  assert.equal(new Set(Object.values(colored)).size, 4)
  assert.equal(colored.Support, colored.Mail)
  assert.equal(new Set(Object.values(plain)).size, 1)
})

test("a color of the diagram's own, or a team's look, is left alone", () => {
  const own = parseMermaid(`${FLOW}\n style c fill:#ff0000`)
  assert.equal(coloredByKind(own), own)
  const preset = { backgroundColor: '#123456' }
  assert.deepEqual(fills(parseMermaid(FLOW), { byKind: true, preset }), fills(parseMermaid(FLOW), { preset }))
})

test('a plan with dates has a color for each section', () => {
  const plan = parseMermaid('gantt\n  dateFormat YYYY-MM-DD\n  section Beta\n  Build :a, 2027-01-01, 5d\n  Try :b, after a, 5d\n  section Stores\n  Submit :c, after b, 5d')
  const of = (options) => { const all = Object.entries(fills(plan, options)); return ['Build', 'Try', 'Submit'].map((name) => all.find(([text]) => text.startsWith(name))[1]) }
  const [build, try_, submit] = of({ byKind: true })
  assert.equal(build, try_)
  assert.notEqual(build, submit)
  assert.equal(new Set(of()).size, 1)
})

test('a mind map has a color for each branch', () => {
  const map = parseMermaid('mindmap\n  root((Bakery))\n    Money\n      Oven\n    People\n      Baker')
  const colored = fills(map, { byKind: true })
  assert.equal(new Set(Object.values(colored)).size, 5)
  // its middle and branches have larger letters, in notes that hold them; a person's own import keeps its size
  const sizes = (options) => Object.fromEntries(diagramPlans(map, options).plans.flatMap((p) => p.operations).filter((op) => op.kind === 'add_nodes').map((op) => [op.text, op.style.fontSize]))
  assert.deepEqual(sizes({ byKind: true }), { Bakery: 40, Money: 36, Oven: 24, People: 36, Baker: 24 })
  assert.equal(new Set(Object.values(sizes())).size, 1)
  for (const text of ['Money', 'Permits and inspections', 'Internationalization', 'x'.repeat(400)]) {
    const plain = noteSize(text), large = noteSize(text, 'rectangle', 36)
    assert.ok(large.width >= 150 && large.width <= 480 && large.height >= plain.height, text)
  }
  // eight words, one to a row: the last one is inside the note too
  assert.ok(noteSize('Policy budget review market design garden winter summer', 'rectangle', 36).height >= 8 * 45)
  assert.deepEqual(noteSize('A line of words', 'rectangle', 20), noteSize('A line of words'))
  assert.equal(map.root.style, coloredByKind(map) === map ? null : map.root.style)
})

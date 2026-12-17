// A line's label size (the engine's labelFontSize connector key, 8 to 72 px; 13 when unset) in every
// picture of a slate the app paints without the canvas: the agents' slate view model and its MCP viewer,
// the server's SVG/PNG export, the editable PowerPoint (Save to Canva) and a signed-off version's picture.
// Each reads the size the canvas draws (slateboxjs/lines labelSize), so a generated architecture slate's
// 15 px labels (PROD /canvas/4a3f28d306 drew 13 px labels beside 20 px notes) read the same everywhere.
// The live canvas, its export and Present are the engine's own drawing (tests/e2e/line-label-size.spec.ts there).
// Run: npm run test:export (or node --import ./scripts/one-engine.mjs --test scripts/edge-label-size.test.mjs)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { labelFontSizeOf, slateLineLayout } from 'slateboxjs/lines'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { SLATE_DRAWING_JS } from '../web/app/server/mcp/slate-viewer-html.mjs'
import { lineGeometry, slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { slateToEditablePptx } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { slateSvg as attestationSvg } from '../web/app/server/attestations/render.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { ARCH_LABEL_SIZE } from '../web/app/imports/api/common/architecture/routes.mjs'

const note = (id, x, y, associations = []) => ({ options: { id, text: id, xPos: x, yPos: y, width: 160, height: 80, vectorPath: 'rectangle' }, relationships: { associations } })
const line = (parentId, childId, extra = {}) => ({ id: `${parentId}${childId}`, parentId, childId, lineType: 'straight', showChildArrow: true, ...extra })
const slate = () => ({
  options: { name: 'Label sizes' },
  nodes: [
    note('a', 0, 0, [line('a', 'b', { label: 'publishes', labelFontSize: 15 }), line('a', 'c', { label: 'reads' })]),
    note('b', 600, 0),
    note('c', 0, 400),
  ],
})

test('the slate view model carries the canvas size for every line (slateboxjs/lines labelSize)', () => {
  const view = slateViewModel(slate())
  const byId = Object.fromEntries(view.lines.map((l) => [l.id, l]))
  assert.equal(byId.ab.path.labelSize, 15)
  assert.equal(byId.ac.path.labelSize, 13, 'unset: the canvas default')
  assert.equal(byId.ab.labelSize, 15, 'and on the line, for a picture that draws its own simple line')
  assert.equal(byId.ac.labelSize, null)
  // one rule: what slateboxjs/lines gives is what the canvas reads off the line
  for (const l of slateLineLayout(slate()).lines) assert.equal(l.labelSize, labelFontSizeOf(slate().nodes[0].relationships.associations.find((a) => a.id === l.id).labelFontSize))
})

test('the server SVG export draws each label at its size, its chip sized with it', () => {
  const chipHeight = (svg, id) => Number(svg.slice(svg.indexOf(`data-line="${id}"`)).split('</g>')[0].match(/<rect[^>]*height="([\d.]+)"/)[1])
  const svg = slateSvg(slateViewModel(slate()))
  assert.equal(chipHeight(svg, 'ab'), 15 + 8)
  assert.equal(chipHeight(svg, 'ac'), 13 + 8, 'the 13 px chip as before')
  // the label's glyphs scale with it (the words are drawn as paths in a bundled face): the chip is wider per letter
  const chipWidth = (id) => Number(svg.slice(svg.indexOf(`data-line="${id}"`)).split('</g>')[0].match(/<rect[^>]*width="([\d.]+)"/)[1])
  assert.ok((chipWidth('ab') - 10) / 'publishes'.length > (chipWidth('ac') - 10) / 'reads'.length)
  // a picture without the canvas layout draws its own simple lines: 12 px unless the line names its size
  const picture = slateViewModel(slate())
  for (const l of picture.lines) l.path = null
  const plain = slateSvg(picture)
  // (each line's group: its chip is the one rect in it)
  const simpleChips = [...plain.matchAll(/<g>(?:<path[^>]*\/>)(?:<polygon[^>]*\/>)*<rect[^>]*height="([\d.]+)"/g)].map((m) => Number(m[1])).sort((x, y) => x - y)
  assert.deepEqual(simpleChips, [12 + 4, 15 + 4])
})

test('lineGeometry and the editable PowerPoint carry the size: 15 px is 11.25 pt, 13 px 9.75 pt', () => {
  const picture = slateViewModel(slate())
  const lines = lineGeometry(picture)
  const byId = Object.fromEntries(lines.map((l) => [l.id, l]))
  assert.equal(byId.ab.labelSize, 15)
  assert.equal(byId.ac.labelSize, 13)
  // measured at its size: per letter, 15/13 the width of the default
  const per = (l) => l.labelWidth / l.label.length
  assert.ok(Math.abs(per(byId.ab) / per(byId.ac) - 15 / 13) < 0.08, `${per(byId.ab)} / ${per(byId.ac)}`)
  const s = slate()
  const out = slateToEditablePptx(s, { frame: { x: -40, y: -40, width: 900, height: 600 }, lines })
  const slide = [...readZip(Buffer.from(out.bytes))].find(([name]) => name === 'ppt/slides/slide1.xml')[1]().toString('utf8')
  const size = (word) => Number([...slide.slice(0, slide.indexOf(`<a:t>${word}</a:t>`)).matchAll(/sz="(\d+)"/g)].pop()[1])
  assert.equal(size('publishes'), 1125)
  assert.equal(size('reads'), 975)
})

test('the MCP viewer draws each label at its size, its chip sized with it', () => {
  // the viewer's drawing code, on a stand-in document
  const made = []
  const document = {
    createElementNS: (_ns, name) => {
      const node = { name, attrs: {}, style: {}, children: [], textContent: '', setAttribute(k, v) { this.attrs[k] = v }, appendChild(c) { this.children.push(c) }, getBBox() { throw new Error('not laid out') } }
      made.push(node)
      return node
    },
  }
  // eslint-disable-next-line no-new-func
  const draw = new Function('document', `var SVG_NS = "http://www.w3.org/2000/svg";\n${SLATE_DRAWING_JS}\nreturn { drawLine: drawLine, byId: byId };`)(document)
  const view = slateViewModel(slate())
  for (const n of view.nodes) draw.byId[n.id] = n
  const root = document.createElementNS('', 'g')
  for (const l of view.lines) draw.drawLine(l, root)
  const label = (word) => made.find((n) => n.name === 'text' && n.textContent === word)
  assert.equal(label('publishes').style.fontSize, '15px')
  assert.equal(label('reads').style.fontSize, '13px')
  const chip = (word) => root.children.find((g) => g.children.includes(label(word))).children.find((c) => c.name === 'rect')
  assert.equal(Number(chip('publishes').attrs.height), 15 + 7)
  assert.equal(Number(chip('reads').attrs.height), 20, 'the 13 px chip as before')
  assert.equal(Number(label('reads').attrs.y) - view.lines.find((l) => l.label === 'reads').path.labelAt.y, 4.5, 'the 13 px baseline as before')
})

test("a signed-off version's picture: 14 px as before, the line's own size when it names one", () => {
  const { svg } = attestationSvg(slate())
  const sizes = [...svg.matchAll(/<text font-size="(\d+)"[^>]*>(?:<tspan[^>]*>([^<]*)<\/tspan>)+/g)].map((m) => [m[2], Number(m[1])])
  const of = (word) => sizes.find(([w]) => w === word)?.[1]
  assert.equal(of('publishes'), 15)
  assert.equal(of('reads'), 14)
})

test('the architecture views name a readable size, under the notes\' 20 px words', () => {
  assert.equal(ARCH_LABEL_SIZE, 15)
  assert.equal(labelFontSizeOf(ARCH_LABEL_SIZE), ARCH_LABEL_SIZE, 'within the engine\'s range')
})

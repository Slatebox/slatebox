// Import a diagram from hostile or odd files (server/diagram-import): every way the 2026-11-29
// review found to stall, crash or mis-draw an import, kept as a regression. A small file never
// blocks the server (no regex that backtracks, no walk that loops, no unpacking or parsing past one
// import's budget), never answers a 500, and plain text keeps what its author wrote.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { deflateRawSync } from 'node:zlib'
import { DiagramImportError, formatOf, importFile, importPlans } from '../web/app/server/diagram-import/index.mjs'
import { sniffMermaid } from '../web/app/server/diagram-import/readers/mermaid.mjs'
import { sniffDrawio } from '../web/app/server/diagram-import/readers/drawio.mjs'
import { sniffFreemind, sniffOpml } from '../web/app/server/diagram-import/readers/mindmaps.mjs'
import { sniffDot } from '../web/app/server/diagram-import/readers/dot.mjs'
import { cleanText, plainText } from '../web/app/server/diagram-import/common.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'
import { layoutDiagram } from '../web/app/imports/api/common/mermaid/layout.mjs'
import { pastedFileName } from '../web/app/imports/api/common/diagram-formats.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

function draw(drawn) {
  let slate = { options: { name: 'Import' }, nodes: [] }
  for (const plan of drawn.plans) slate = applyPlanToJSON(slate, plan, { userMessage: 'Import a diagram', requireMatches: true }).slate
  const texts = slate.nodes.map((n) => n.options.text)
  const byText = (text) => slate.nodes.find((n) => n.options.text === text)?.options
  const lines = slate.nodes.flatMap((n) => (n.relationships?.associations || []).filter((a) => a.parentId === n.options.id))
  return { slate, texts, byText, lines, drawn }
}
const imported = (fileName, text) => {
  const { format, drawn } = importFile({ fileName, bytes: Buffer.isBuffer(text) ? text : Buffer.from(text) })
  return { format, ...draw(drawn) }
}
/** fn's time in ms. */
const timed = (fn) => {
  const start = performance.now()
  let error = null
  try {
    fn()
  } catch (e) {
    error = e
  }
  return { ms: performance.now() - start, error }
}

test('sniffing a run of comments takes no time (no regex that splits them many ways)', () => {
  const comments = '<!--a-->'.repeat(40) + 'x'
  for (const sniff of [sniffDrawio, sniffOpml, (t) => sniffFreemind('<map>' + t)]) assert.ok(timed(() => sniff(comments)).ms < 50)
  assert.ok(timed(() => sniffDot('/*a*/'.repeat(40) + 'x')).ms < 50)
  for (const name of ['a.xml', 'a.json', 'a.svg', 'upload']) {
    const { ms, error } = timed(() => importFile({ fileName: name, bytes: Buffer.from(comments) }))
    assert.ok(ms < 200, `${name} ${ms}`)
    assert.ok(error instanceof DiagramImportError, name)
  }
  // A comment before the diagram still finds it.
  assert.ok(sniffDrawio('<?xml version="1.0"?>\n<!-- made by hand -->\n<mxfile>'))
  assert.ok(sniffDot('// a\n/* b */\n# c\ndigraph G {'))
  assert.equal(sniffDot('graph LR; A{x} --> B'), false, 'a one-line Mermaid graph is not Graphviz')
})

test('PlantUML: a long run of dots or dashes is read at once, and a very long line is skipped with a warning', () => {
  for (const body of ['a' + '.'.repeat(1900) + '!', 'a' + '-'.repeat(1900) + '!', 'a ' + '='.repeat(1900) + ' !', 'a.b.' .repeat(450) + '!']) {
    const { ms } = timed(() => importFile({ fileName: 'x.puml', bytes: Buffer.from(`@startuml\n[One]\n${body}\n@enduml`) }))
    assert.ok(ms < 100, `${body.slice(0, 6)} ${ms}`)
  }
  const { ms, error } = timed(() => importFile({ fileName: 'x.puml', bytes: Buffer.from(`@startuml\n[One]\na${'.'.repeat(10000)}!\n@enduml`) }))
  assert.ok(ms < 50, String(ms))
  assert.equal(error, null)
  const { drawn } = importFile({ fileName: 'x.puml', bytes: Buffer.from(`@startuml\n[One]\na${'.'.repeat(10000)}!\n@enduml`) })
  assert.ok(drawn.warnings.some((w) => /longer than 2,000 characters/.test(w)))
  // Dotted names and dotted arrows still read as they did.
  const { lines } = imported('x.puml', '@startuml\napp.web ..> app.db : reads\na.b -[#red].-> c\n@enduml')
  assert.equal(lines.length, 2)
  assert.equal(lines.find((l) => l.label === 'reads').lineDash, 'dashed')
  // An unclosed block comment ends the file, read in one pass.
  assert.ok(timed(() => importFile({ fileName: 'x.puml', bytes: Buffer.from(`@startuml\n[One]\n${"/'".repeat(500000)}`) })).ms < 500)
})

test('frames that would sit inside themselves never hang the layout: drawn beside instead', () => {
  const csv = (rows) => 'Id,Name,Shape Library,Page ID,Contained By,Group,Line Source,Line Destination,Source Arrow,Destination Arrow,Status,Text Area 1\n' + rows.join('\n') + '\n'
  const cases = [
    ['a.puml', '@startuml\npackage A {\n  [frame:A]\n}\n@enduml'],
    ['a.dot', 'digraph { subgraph cluster_a { "cluster:0:cluster_a" } }'],
    ['a.dot', 'digraph { "cluster:0:cluster_a" -> x; subgraph cluster_a { x } }'],
    ['a.csv', csv(['2,Container,,1,3,,,,,,,A', '3,Container,,1,2,,,,,,,B', '4,Process,,1,2,,,,,,,x'])],
    ['a.csv', csv(['1,Container,,,2,,,,,,,A', '2,Container,,,3,,,,,,,B', '3,Container,,,1,,,,,,,C', '4,Process,,,1,,,,,,,x'])],
    ['a.mmd', 'flowchart TB\nsubgraph A\nB\nend\nsubgraph B\nA\nend\n'],
  ]
  for (const [name, text] of cases) {
    const { ms, error } = timed(() => draw(importFile({ fileName: name, bytes: Buffer.from(text) }).drawn))
    assert.equal(error, null, `${name}: ${error?.message}`)
    assert.ok(ms < 1000, `${name} ${ms}`)
  }
  const lucid = imported('a.csv', cases[3][1])
  assert.ok(lucid.texts.includes('x'))
  assert.ok(lucid.drawn.warnings.some((w) => /inside itself/.test(w)))
  // The layout itself stops on a loop it is handed.
  const layout = layoutDiagram({ nodes: [{ id: 'n', width: 100, height: 50 }], edges: [], groups: [{ id: 'A', members: ['B', 'n'] }, { id: 'B', members: ['A'] }, { id: 'C', members: ['C'] }] })
  assert.ok(layout.nodes.has('n'))
})

test('a small file that unpacks or parses into far more than a diagram is refused at once', () => {
  const page = (inner) => deflateRawSync(Buffer.from(encodeURIComponent(inner))).toString('base64')
  const cells = page('<mxGraphModel><root>' + '<mxCell/>'.repeat(2_500_000) + '</root></mxGraphModel>')
  for (const pages of [1, 5]) {
    const file = '<mxfile>' + `<diagram>${cells}</diagram>`.repeat(pages) + '</mxfile>'
    assert.ok(file.length < 1024 * 1024)
    const { ms, error } = timed(() => importFile({ fileName: 'a.drawio', bytes: Buffer.from(file) }))
    assert.equal(error?.code, 'diagram_too_large', error?.message)
    assert.ok(ms < 1500, `${pages} pages ${ms}`)
  }
  // Pages that each unpack within limits still share one budget.
  const big = page('<mxGraphModel><root>' + '<mxCell id="x" value="' + 'v'.repeat(3_000_000) + '"/></root></mxGraphModel>')
  assert.throws(() => importFile({ fileName: 'a.drawio', bytes: Buffer.from('<mxfile>' + `<diagram>${big}</diagram>`.repeat(8) + '</mxfile>') }), { code: 'diagram_too_large' })
  assert.throws(() => importFile({ fileName: 'a.drawio', bytes: Buffer.from('<mxfile>' + '<diagram><mxGraphModel><root/></mxGraphModel></diagram>'.repeat(101) + '</mxfile>') }), { code: 'diagram_too_large', message: /101 pages/ })
  // Flat XML with no compression: the element count stops it.
  const flat = '<mxfile><diagram><mxGraphModel><root>' + '<a/>'.repeat(1_200_000) + '</root></mxGraphModel></diagram></mxfile>'
  const { ms, error } = timed(() => importFile({ fileName: 'a.drawio', bytes: Buffer.from(flat) }))
  assert.equal(error?.code, 'diagram_too_large')
  assert.ok(ms < 1000, String(ms))
})

// A .vsdx of these parts (pages.xml and its rels, masters, page files).
function vsdx({ pages, masters = '', masterParts = [], pagesXml = null, rels = null }) {
  const entries = [{ name: '[Content_Types].xml', data: '<Types/>' }]
  if (pagesXml) entries.push({ name: 'visio/pages/pages.xml', data: pagesXml })
  if (rels) entries.push({ name: 'visio/pages/_rels/pages.xml.rels', data: rels })
  for (const [name, xml] of pages) entries.push({ name: `visio/pages/${name}`, data: xml })
  if (masters) {
    entries.push({ name: 'visio/masters/masters.xml', data: masters.list })
    entries.push({ name: 'visio/masters/_rels/masters.xml.rels', data: masters.rels })
  }
  for (const [name, xml] of masterParts) entries.push({ name: `visio/masters/${name}`, data: xml })
  return writeZip(entries)
}
const cell = (n, v) => `<Cell N="${n}" V="${v}"/>`
const box = (id, x, y, text, extra = '') => `<Shape ID="${id}" ${extra}>${cell('PinX', x)}${cell('PinY', y)}${cell('Width', 1)}${cell('Height', 0.5)}<Text>${text}</Text></Shape>`
const connector = (id, from, to) => `<Shape ID="${id}">${cell('BeginX', 0)}${cell('EndX', 1)}${cell('EndArrow', 1)}</Shape>`
const connects = (id, from, to) => `<Connect FromSheet="${id}" FromCell="BeginX" ToSheet="${from}"/><Connect FromSheet="${id}" FromCell="EndX" ToSheet="${to}"/>`

test('Visio: master parts read once, stencil groups drawn as one shape with their lines, pictures left out, pages in Visio\'s order', () => {
  // 300 masters naming one large part: read once.
  const shapes = Array.from({ length: 4000 }, (_, k) => `<Shape ID="${k}" NameU="s${k}">${cell('Width', k)}${cell('Height', k * 3)}</Shape>`).join('')
  const list = '<Masters>' + Array.from({ length: 300 }, (_, k) => `<Master ID="${k}" NameU="M${k}"><Rel r:id="rId1"/></Master>`).join('') + '</Masters>'
  const masters = { list, rels: '<Relationships><Relationship Id="rId1" Target="master1.xml"/></Relationships>' }
  const page = `<PageContents><Shapes>${box(1, 1, 1, 'Only')}</Shapes></PageContents>`
  const many = vsdx({ pages: [['page1.xml', page]], masters, masterParts: [['master1.xml', `<MasterContents><Shapes>${shapes}</Shapes></MasterContents>`]] })
  const { ms, error } = timed(() => importFile({ fileName: 'a.vsdx', bytes: many }))
  assert.equal(error, null, error?.message)
  assert.ok(ms < 1500, String(ms))
  const tooMany = { list: '<Masters>' + Array.from({ length: 2001 }, (_, k) => `<Master ID="${k}"><Rel r:id="rId1"/></Master>`).join('') + '</Masters>', rels: masters.rels }
  assert.throws(() => importFile({ fileName: 'a.vsdx', bytes: vsdx({ pages: [['page1.xml', page]], masters: tooMany, masterParts: [['master1.xml', '<MasterContents><Shapes><Shape ID="1"/></Shapes></MasterContents>']] }) }), { code: 'diagram_too_large' })

  // A server from a stencil: a group from a master, its label on a sub-shape, a connector glued to it.
  const stencil = { list: '<Masters><Master ID="7" NameU="Server"><Rel r:id="rId1"/></Master></Masters>', rels: masters.rels }
  const stencilPart = `<MasterContents><Shapes><Shape ID="1" Type="Group">${cell('Width', 1)}${cell('Height', 1.5)}<Shapes><Shape ID="2"><Text>Server</Text></Shape></Shapes></Shape></Shapes></MasterContents>`
  const drawing = `<PageContents><Shapes>${box(1, 1, 1, 'Client')}<Shape ID="5" Type="Group" Master="7">${cell('PinX', 4)}${cell('PinY', 1)}<Shapes><Shape ID="6" MasterShape="2"/></Shapes></Shape><Shape ID="8" Type="Foreign">${cell('PinX', 6)}${cell('PinY', 1)}${cell('Width', 1)}${cell('Height', 1)}</Shape>${connector(9)}</Shapes><Connects>${connects(9, 1, 5)}</Connects></PageContents>`
  const stencilFile = imported('a.vsdx', vsdx({ pages: [['page1.xml', drawing]], masters: stencil, masterParts: [['master1.xml', stencilPart]] }))
  assert.deepEqual(stencilFile.texts.sort(), ['Client', 'Server'])
  assert.equal(stencilFile.byText('Server').height, 144, 'the master\'s size')
  assert.equal(stencilFile.lines.length, 1, 'the line glued to the stencil shape is drawn')
  assert.ok(stencilFile.drawn.warnings.some((w) => /1 picture is left out/.test(w)))

  // Pages as pages.xml lists them (files named in any order), a background page not drawn.
  const pagesXml = '<Pages><Page ID="0" NameU="First"><Rel r:id="rA"/></Page><Page ID="1" NameU="Back" Background="1"><Rel r:id="rB"/></Page><Page ID="2" NameU="Second"><Rel r:id="rC"/></Page></Pages>'
  const rels = '<Relationships><Relationship Id="rA" Target="page3.xml"/><Relationship Id="rB" Target="page1.xml"/><Relationship Id="rC" Target="page2.xml"/></Relationships>'
  const ordered = imported('a.vsdx', vsdx({
    pagesXml, rels,
    pages: [['page1.xml', `<PageContents><Shapes>${box(1, 1, 1, 'logo')}</Shapes></PageContents>`], ['page2.xml', `<PageContents><Shapes>${box(1, 1, 1, 'on second')}</Shapes></PageContents>`], ['page3.xml', `<PageContents><Shapes>${box(1, 1, 1, 'on first')}</Shapes></PageContents>`]],
  }))
  assert.ok(!ordered.texts.includes('logo'), 'the background page is not drawn')
  assert.ok(ordered.byText('First').xPos < ordered.byText('Second').xPos)
  assert.equal(ordered.byText('on first').xPos, ordered.byText('First').xPos)
  assert.equal(ordered.byText('on second').xPos, ordered.byText('Second').xPos)
})

test('Visio: shapes inherit only the cells read from a master; past a slate\'s notes the file is refused at once; loose lines are no notes', () => {
  // 900 shapes on one master holding 150,000 cells.
  const masterCells = Array.from({ length: 150_000 }, (_, k) => cell(`U${k}`, k)).join('')
  const masters = { list: '<Masters><Master ID="1" NameU="Process"><Rel r:id="rId1"/></Master></Masters>', rels: '<Relationships><Relationship Id="rId1" Target="master1.xml"/></Relationships>' }
  const masterPart = ['master1.xml', `<MasterContents><Shapes><Shape ID="1">${masterCells}${cell('Width', 2)}${cell('Height', 1)}${cell('LineColor', '#ff0000')}</Shape></Shapes></MasterContents>`]
  const shapes = Array.from({ length: 900 }, (_, k) => `<Shape ID="${k + 1}" Master="1">${cell('PinX', (k % 30) * 3)}${cell('PinY', Math.floor(k / 30) * 2)}<Text>S${k}</Text></Shape>`).join('')
  let drawn
  const { ms, error } = timed(() => { drawn = imported('a.vsdx', vsdx({ pages: [['page1.xml', `<PageContents><Shapes>${shapes}</Shapes></PageContents>`]], masters, masterParts: [masterPart] })) })
  assert.equal(error, null, error?.message)
  assert.ok(ms < 1500, String(ms))
  assert.equal(drawn.texts.length, 900)
  assert.equal(drawn.byText('S5').width, 192, 'the master\'s width')
  assert.equal(drawn.byText('S5').borderColor, '#ff0000', 'the master\'s line color')
  // more shapes than a slate holds notes: refused once the notes pass it, not after the page
  const many = Array.from({ length: 6000 }, (_, k) => `<Shape ID="${k + 1}" Master="1">${cell('PinX', k)}${cell('PinY', 1)}</Shape>`).join('')
  const refused = timed(() => importFile({ fileName: 'a.vsdx', bytes: vsdx({ pages: [['page1.xml', `<PageContents><Shapes>${many}</Shapes></PageContents>`]], masters, masterParts: [masterPart] }) }))
  assert.equal(refused.error?.code, 'diagram_too_large')
  assert.match(refused.error.message, /more than 1,000 shapes; a slate holds up to 1,000 notes/)
  assert.ok(refused.ms < 1500, String(refused.ms))
  // 900 boxes and 1,200 lines that are glued to nothing: 900 notes, read
  const loose = Array.from({ length: 900 }, (_, k) => box(`b${k}`, (k % 30) * 2, Math.floor(k / 30), `B${k}`)).join('')
    + Array.from({ length: 1200 }, (_, k) => connector(`l${k}`)).join('')
  const read = imported('a.vsdx', vsdx({ pages: [['page1.xml', `<PageContents><Shapes>${loose}</Shapes></PageContents>`]] }))
  assert.equal(read.texts.length, 900)
  assert.equal(read.lines.length, 0)
})

test('PowerPoint: a slide\'s placeholders find their place in the layout by index and type at once', () => {
  const rels = (target, type) => `<Relationships><Relationship Id="r1" Type="http://x/${type}" Target="${target}"/></Relationships>`
  const sld = (x) => `<p:sld><p:cSld><p:spTree>${x}</p:spTree></p:cSld></p:sld>`
  const xfrm = (x) => `<a:xfrm><a:off x="${x}" y="100"/><a:ext cx="900000" cy="400000"/></a:xfrm>`
  // most of the slide's placeholders name an index and a type the layout does not have
  const ph = (idx, words) => `<p:sp><p:nvSpPr><p:cNvPr id="${idx}" name="p${idx}"/><p:nvPr><p:ph type="${words ? 'body' : 'pic'}" idx="${words ? idx : `z${idx}`}"/></p:nvPr></p:nvSpPr><p:spPr/>${words ? `<p:txBody><a:p><a:r><a:t>${words}</a:t></a:r></a:p></p:txBody>` : ''}</p:sp>`
  const layout = Array.from({ length: 12_000 }, (_, k) => `<p:sp><p:nvSpPr><p:cNvPr id="${k}" name="l${k}"/><p:nvPr><p:ph type="body" idx="${k}"/></p:nvPr></p:nvSpPr><p:spPr>${xfrm(k * 700)}</p:spPr></p:sp>`).join('')
  const slide = Array.from({ length: 12_000 }, (_, k) => ph(k, k === 11_999 ? 'Last' : k === 3 ? 'Fourth' : '')).join('')
  const file = writeZip([
    { name: 'ppt/presentation.xml', data: '<p:presentation><p:sldSz cx="9144000" cy="6858000"/></p:presentation>' },
    { name: 'ppt/slides/slide1.xml', data: sld(slide) },
    { name: 'ppt/slides/_rels/slide1.xml.rels', data: rels('../slideLayouts/l.xml', 'slideLayout') },
    { name: 'ppt/slideLayouts/l.xml', data: sld(layout) },
  ])
  let drawn
  const { ms, error } = timed(() => { drawn = imported('a.pptx', file) })
  assert.equal(error, null, error?.message)
  assert.ok(ms < 1500, String(ms))
  assert.ok(drawn.byText('Fourth').xPos + 400 < drawn.byText('Last').xPos, 'each placeholder at its own index\'s place')
})

test('many small pieces of text join in linear time, capped at a note\'s 10,000 characters', () => {
  const described = '@startuml\n[A] as A\n' + 'A : more words\n'.repeat(50000) + '@enduml'
  const { ms, error } = timed(() => importFile({ fileName: 'a.puml', bytes: Buffer.from(described) }))
  assert.equal(error, null)
  assert.ok(ms < 1500, String(ms))
  const { drawn } = importFile({ fileName: 'a.puml', bytes: Buffer.from(described) })
  assert.ok(drawn.plans[0].operations[0].text.length <= 10000)
  const labels = Array.from({ length: 20000 }, (_, k) => `<mxCell id="l${k}" value="w" vertex="1" parent="e"><mxGeometry relative="1"/></mxCell>`).join('')
  const file = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="A" vertex="1" parent="1"><mxGeometry width="80" height="40"/></mxCell><mxCell id="b" value="B" vertex="1" parent="1"><mxGeometry x="200" width="80" height="40"/></mxCell><mxCell id="e" edge="1" source="a" target="b" parent="1"/>${labels}</root></mxGraphModel></diagram></mxfile>`
  assert.ok(timed(() => importFile({ fileName: 'a.drawio', bytes: Buffer.from(file) })).ms < 1500)
  // Long runs that a regex would rescan.
  assert.ok(timed(() => plainText('<'.repeat(5e6))).ms < 300)
  assert.ok(timed(() => cleanText(' '.repeat(5e6))).ms < 300)
})

test('repeated ids, repeated frames and frames left empty draw (with a warning) instead of failing', () => {
  const drawio = `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="A" value="A" vertex="1" parent="1"><mxGeometry width="80" height="40"/></mxCell><mxCell id="A" value="again" vertex="1" parent="1"><mxGeometry x="200" width="80" height="40"/></mxCell></root></mxGraphModel></diagram></mxfile>`
  const one = imported('a.drawio', drawio)
  assert.deepEqual(one.texts, ['A'])
  assert.ok(one.drawn.warnings.some((w) => /repeating another's id/.test(w)))
  const excalidraw = JSON.stringify({ type: 'excalidraw', elements: [{ id: 'x', type: 'rectangle', x: 0, y: 0, width: 50, height: 50 }, { id: 'x', type: 'rectangle', x: 100, y: 0, width: 50, height: 50 }] })
  assert.equal(imported('a.excalidraw', excalidraw).slate.nodes.length, 1)
  const nested = imported('a.dot', 'digraph { subgraph cluster_a { subgraph cluster_b { x [style=invis] } y } y -> z }')
  assert.deepEqual(nested.texts.sort(), ['a', 'y', 'z'])
  const sibling = imported('a.puml', '@startuml\npackage P {\n[a]\n}\npackage P {\n[b]\n}\n@enduml')
  assert.equal(sibling.texts.filter((t) => t === 'P').length, 1, 'a package declared twice is one frame')
  const inner = imported('a.puml', '@startuml\npackage P {\npackage P {\n[a]\n}\n}\n@enduml')
  assert.equal(inner.texts.filter((t) => t === 'P').length, 2)
  // Something no reader foresaw is a refusal (422), never a crash.
  const odd = { type: 'graph', positioned: false, notes: [{ key: 'a', get text() { throw new TypeError('odd') } }], lines: [] }
  assert.throws(() => importPlans(odd, {}), (e) => e instanceof DiagramImportError && e.code === 'diagram_invalid')
})

test('plain text keeps what its author wrote; HTML labels are read as HTML', () => {
  assert.equal(imported('a.dot', 'digraph { a [label="latency < 100ms, p99 > 2s"]; b [label="List<String>"] }').texts.join('|'), 'latency < 100ms, p99 > 2s|List<String>')
  assert.ok(imported('a.dot', 'digraph { a [label=<<b>bold</b> &amp; x>] }').texts.includes('bold & x'))
  assert.deepEqual(imported('a.puml', '@startuml\n[Repo<User>] --> [x < 5 and y > 3]\n@enduml').texts, ['Repo<User>', 'x < 5 and y > 3'])
  const csv = 'Id,Name,Shape Library,Page ID,Contained By,Group,Line Source,Line Destination,Source Arrow,Destination Arrow,Status,Text Area 1\n2,Process,,1,,,,,,,,Queue<Job>\n'
  assert.deepEqual(imported('a.csv', csv).texts, ['Queue<Job>'])
  assert.ok(imported('a.opml', '<opml><body><outline text="A &amp;lt;b&amp;gt; tag"/></body></opml>').texts.includes('A &lt;b&gt; tag'))
  const drawio = (value, style) => `<mxfile><diagram><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="a" value="${value}" style="${style}" vertex="1" parent="1"><mxGeometry width="80" height="40"/></mxCell></root></mxGraphModel></diagram></mxfile>`
  assert.equal(imported('a.drawio', drawio('a &lt; b', '')).texts[0], 'a < b')
  assert.equal(imported('a.drawio', drawio('&lt;b&gt;bold&lt;/b&gt;', 'html=1;')).texts[0], 'bold')
})

test('draw.io: the palette\'s Text has no box, no border means none, pictures are named, pages never overlap, lines to groups and repeats kept', () => {
  const cellXml = (id, value, style, x = 0, y = 0, extra = 'vertex="1" parent="1"') => `<mxCell id="${id}" value="${value}" style="${style}" ${extra}><mxGeometry x="${x}" y="${y}" width="80" height="40"/></mxCell>`
  const file = (cells, name = '') => `<diagram name="${name}"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram>`
  const one = imported('a.drawio', '<mxfile>' + file(
    cellXml('t', 'Words', 'text;html=1;strokeColor=none;fillColor=none;align=center;') +
    cellXml('s', 'Plain', 'rounded=0;strokeColor=none;', 200) +
    cellXml('p', '', 'shape=image;image=https://example.com/a.png;', 400) +
    cellXml('g', '', 'group', 0, 200) +
    cellXml('a', 'A', '', 600) + cellXml('b', 'B', '', 800) +
    '<mxCell id="e1" value="one" edge="1" source="a" target="b" parent="1"/><mxCell id="e2" value="two" edge="1" source="a" target="b" parent="1"/>' +
    '<mxCell id="e3" edge="1" source="g" target="a" parent="1"/><mxCell id="e4" edge="1" source="a" target="a" parent="1"/>',
  ) + '</mxfile>')
  const words = one.byText('Words')
  assert.equal(words.opacity, 0)
  assert.equal(words.borderWidth, 0)
  assert.equal(one.byText('Plain').borderWidth, 0)
  assert.ok(one.drawn.warnings.some((w) => /1 picture is left out/.test(w)))
  assert.equal(one.slate.nodes.filter((n) => n.options.text === '').length, 1, 'only the group a line ends on, as a frame; never an empty box for the picture')
  assert.equal(one.lines.length, 2)
  assert.ok(one.lines.some((l) => l.label === 'one / two'), 'a second line between the same shapes joins its label')
  assert.ok(one.drawn.warnings.some((w) => /from a shape to itself/.test(w)))
  // Pages drawn left of zero still sit side by side.
  const pages = imported('a.drawio', '<mxfile>' + file(cellXml('a', 'on A', '', 0), 'A') + file(cellXml('b', 'on B', '', -900), 'B') + '</mxfile>')
  assert.ok(pages.byText('on B').xPos > pages.byText('on A').xPos + 80)
})

test('PlantUML: a line to a frame\'s alias ends on the frame (no stray note)', () => {
  const { texts, lines } = imported('a.puml', '@startuml\nnode "Server" as S {\n[App]\n}\nS --> [DB]\n@enduml')
  assert.deepEqual(texts.sort(), ['App', 'DB', 'Server'])
  assert.equal(lines.length, 1)
})

test('pasted text and .txt files are read as what they hold', () => {
  assert.equal(formatOf('notes.txt', Buffer.from('digraph { a -> b }')), 'dot')
  assert.equal(formatOf('pasted.md', Buffer.from('<opml version="2.0"><body><outline text="a"/></body></opml>')), 'opml')
  assert.equal(formatOf('pasted.md', Buffer.from('- one\n  - two')), 'outline')
  assert.equal(pastedFileName('graph LR; A{x} --> B'), 'pasted.mmd')
  assert.equal(formatOf(pastedFileName('graph LR; A{x} --> B'), Buffer.from('graph LR; A{x} --> B')), 'mermaid')
})

test('a file is told to be Mermaid by its first line with words', () => {
  for (const gap of ['\n', '\r\n', ' \n']) {
    assert.equal(sniffMermaid(`${gap.repeat(3)}flowchart TD\n a-->b`), true)
    assert.equal(sniffMermaid(`${gap.repeat(3)}x`), false)
  }
})

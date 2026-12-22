// Import a diagram from another tool (server/diagram-import, slates.importDiagram): every format Slatebox
// reads, from a small real file of each (scripts/fixtures/diagram-import), drawn by the engine's own
// applier as native notes, lines and frames (pictures as photo notes: scripts/diagram-import-pictures.test.mjs): shapes, words, colors, positions,
// labels, arrows, dashes and frames survive; what cannot be drawn is named; files past a slate's
// limits, damaged files and other kinds of files are refused in plain words; nothing in a file is run
// or fetched. Then the action: a new private slate that remembers the file, or a draw beside what a
// slate holds, replayed on open canvases.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { LEFT_OUT, leftOutNotice } from '../web/app/imports/api/common/left-out.mjs'
import { importOutcome } from '../web/app/imports/api/common/chat-intents/import-flow.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createDiagramReader } from '../web/app/server/apart/diagrams.mjs'
import { ReadingError } from '../web/app/server/apart/readings.mjs'
import { MermaidError } from '../web/app/imports/api/common/mermaid/errors.mjs'
import { DiagramImportError, formatOf, IMPORT_EXTENSIONS, importFile, importPlans, readDiagram } from '../web/app/server/diagram-import/index.mjs'
import { color, plainText, safeLink } from '../web/app/server/diagram-import/common.mjs'
import { readMiroBoard, miroBoardId } from '../web/app/server/diagram-import/readers/miro.mjs'
import { readDot } from '../web/app/server/diagram-import/readers/dot.mjs'
import { readPlantUml } from '../web/app/server/diagram-import/readers/plantuml.mjs'
import { readExcalidraw } from '../web/app/server/diagram-import/readers/excalidraw.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'
import { IMPORT_ACCEPT, pastedFileName } from '../web/app/imports/api/common/diagram-formats.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const fixture = (name) => readFileSync(new URL(`./fixtures/diagram-import/${name}`, import.meta.url))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** A drawing applied by the engine: the slate, its notes by text, and its lines. */
function draw(drawn) {
  let slate = { options: { name: 'Import' }, nodes: [] }
  for (const plan of drawn.plans) {
    assert.ok(plan.operations.length <= 50, 'plans keep to 50 operations')
    slate = applyPlanToJSON(slate, plan, { userMessage: 'Import a diagram', requireMatches: true }).slate
  }
  const byText = (text) => slate.nodes.find((n) => n.options.text === text)?.options
  const lines = slate.nodes.flatMap((n) => (n.relationships?.associations || []).filter((a) => a.parentId === n.options.id))
  const line = (label) => lines.find((a) => a.label === label)
  const between = (a, b) => lines.find((l) => l.parentId === byText(a)?.id && l.childId === byText(b)?.id)
  return { slate, byText, lines, line, between, drawn }
}
const open = (name, options) => {
  const { format, drawn } = importFile({ fileName: name, bytes: fixture(name), ...options })
  return { format, ...draw(drawn) }
}

test('draw.io: shapes where they were drawn with their colors, the swimlane as a frame behind them, edge labels, arrows and dashes', () => {
  const { format, byText, line, lines, slate, drawn } = open('order-flow.drawio')
  assert.equal(format, 'drawio')
  const cart = byText('Cart')
  assert.equal(cart.shape, 'roundedrectangle')
  assert.equal(cart.backgroundColor, '#d5e8d4')
  assert.equal(cart.borderColor, '#82b366')
  const pay = byText('Pay\ncard or wallet')
  assert.ok(pay, 'an HTML label as plain lines')
  assert.equal(pay.shape, 'diamond')
  assert.equal(pay.foregroundColor, '#333333')
  // Inside the lane: each child's place is the lane's plus its own (40 + 200, 40 + 40).
  assert.equal(pay.xPos - cart.xPos, 180)
  assert.equal(pay.yPos - cart.yPos, -20)
  const receipt = byText('Receipt')
  assert.equal(receipt.shape, 'ellipse')
  assert.equal(receipt.backgroundColor, '#ffffff', 'a draw.io shape with no fill is white, as draw.io draws it')
  assert.equal(receipt.link.data, 'https://example.com/receipts')
  assert.equal(slate.nodes[0].options.text, 'Checkout', 'the lane is drawn first, behind what it holds')
  assert.equal(byText('Retries happen nightly').opacity, 0, 'a text shape is text, with no box')
  assert.equal(line('checkout').showChildArrow, true)
  const paid = line('paid')
  assert.ok(paid, 'a label sitting on an edge is its label')
  assert.equal(paid.lineDash, 'dashed')
  assert.equal(paid.showParentArrow, true)
  assert.equal(lines.length, 2)
  assert.ok(drawn.warnings.some((w) => /loose end/.test(w)), 'a line with one end is left out and named')
})

test('draw.io: compressed pages side by side, and the diagram inside a .drawio.svg and a .drawio.png (never the picture)', () => {
  const two = open('two-pages-compressed.drawio')
  assert.equal(two.slate.nodes.filter((n) => n.options.text === 'Cart').length, 2)
  assert.ok(two.byText('Order flow') && two.byText('Copy'), 'each page under its name')
  for (const name of ['order-flow.drawio.svg', 'order-flow.drawio.png']) {
    const { format, byText, lines } = open(name)
    assert.equal(format, 'drawio', name)
    assert.equal(byText('Cart').backgroundColor, '#d5e8d4', name)
    assert.equal(lines.length, 2, name)
  }
  // A picture with no diagram inside is refused: Slatebox imports diagrams, not pictures.
  const plainPng = Buffer.concat([fixture('order-flow.drawio.png').subarray(0, 33), Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])])
  assert.throws(() => importFile({ fileName: 'photo.png', bytes: plainPng }), { code: 'diagram_unsupported', message: /not pictures/ })
  assert.throws(() => importFile({ fileName: 'logo.svg', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>') }), DiagramImportError)
})

test('Visio: shapes at their places with master sizes, a theme color as white, groups as frames, connectors from the glue', () => {
  const { format, byText, line, slate, drawn } = open('architecture.vsdx')
  assert.equal(format, 'visio')
  assert.equal(drawn.title, 'Architecture')
  const lb = byText('Load balancer')
  assert.equal(lb.width, 192)
  assert.equal(lb.backgroundColor, '#ffcc00')
  assert.equal(byText('Orders').backgroundColor, '#ffffff', 'Themed is computed by Visio: white here')
  assert.equal(slate.nodes[0].options.text, 'Region', 'the group is a frame, behind its shapes')
  assert.ok(byText('Replica'))
  const copies = line('copies')
  assert.equal(copies.showParentArrow, true)
  assert.equal(copies.showChildArrow, true)
  assert.equal(line('reads').showChildArrow, true)
  // The old binary .vsd and the XML .vdx say what to do instead.
  assert.throws(() => formatOf('old.vsd'), { code: 'diagram_unsupported', message: /save it as a \.vsdx/ })
  assert.throws(() => importFile({ fileName: 'drawing', bytes: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]) }), { code: 'diagram_unsupported' })
})

test('Lucidchart CSV: shapes and lines laid out again, containers (Contained By) as frames', () => {
  const { format, byText, between, line, drawn } = open('lucid-export.csv')
  assert.equal(format, 'lucid')
  assert.equal(drawn.title, 'Support flow')
  assert.equal(drawn.frames, 1)
  assert.ok(byText('Tier 1'), 'the swim lane is a frame')
  assert.equal(byText('Bug?').shape, 'diamond')
  assert.ok(byText('Close, with a note'), 'a quoted comma stays in the text')
  assert.equal(between('Triage ticket', 'Bug?').showChildArrow, true)
  assert.ok(line('no'))
  assert.ok(drawn.warnings.some((w) => /Visio/.test(w)))
  // Laid out inside the frame: the frame holds the two shapes it contains.
  const frame = byText('Tier 1')
  for (const text of ['Triage ticket', 'Bug?']) {
    const n = byText(text)
    assert.ok(n.xPos >= frame.xPos && n.yPos >= frame.yPos && n.xPos + n.width <= frame.xPos + frame.width && n.yPos + n.height <= frame.yPos + frame.height, `${text} sits in its frame`)
  }
})

test('Excalidraw: fills, strokes and words; arrow labels, arrowheads and dashes; frames; pictures and free-hand strokes named', () => {
  const { format, byText, line, lines, between, slate, drawn } = open('release-board.excalidraw')
  assert.equal(format, 'excalidraw')
  const plan = byText('Plan')
  assert.equal(plan.shape, 'roundedrectangle')
  assert.equal(plan.backgroundColor, '#a5d8ff')
  assert.equal(plan.borderColor, '#1971c2')
  assert.equal(byText('Ship?').shape, 'diamond')
  assert.equal(byText('Done').backgroundColor, '#ffffff', 'transparent is drawn on white')
  assert.equal(slate.nodes[0].options.text, 'Release 4.2', 'the frame is behind its shapes')
  assert.equal(byText('Owners sign off in the release channel').opacity, 0)
  assert.equal(line('review').lineDash, 'dashed')
  const back = between('Ship?', 'Done')
  assert.equal(back.showParentArrow, true)
  assert.equal(back.showChildArrow, true)
  assert.equal(lines.length, 2)
  assert.ok(drawn.warnings.some((w) => /picture/.test(w)))
  assert.ok(drawn.warnings.some((w) => /free-hand/.test(w)))
  assert.ok(!slate.nodes.some((n) => n.options.image || n.options.photo), 'no pictures')
  // A share link's scene (decrypted in the browser) is the same scene.
  const scene = JSON.parse(fixture('release-board.excalidraw'))
  assert.equal(readExcalidraw({ elements: scene.elements }).notes.length, 5)
})

test('tldraw: geo shapes, sticky notes and text with their colors; frames; arrow bindings; pages side by side', () => {
  const { format, byText, line, drawn } = open('sprint.tldr')
  assert.equal(format, 'tldraw')
  const todo = byText('To do')
  assert.equal(todo.shape, 'rectangle')
  assert.equal(todo.borderColor, '#4465e9', 'tldraw blue')
  const doing = byText('Doing')
  assert.equal(doing.shape, 'ellipse')
  // Children sit in their frame: the frame's place plus their own.
  assert.equal(doing.xPos - todo.xPos, 280)
  assert.equal(line('start').lineDash, 'dotted')
  assert.ok(byText('Fewer meetings'), 'a sticky note')
  assert.ok(byText('Sprint') && byText('Retro'), 'each page under its name')
  assert.ok(byText('Week 1'))
  assert.ok(drawn.warnings.some((w) => /picture/.test(w)))
  assert.ok(drawn.warnings.some((w) => /drawing/.test(w)))
})

test('Graphviz DOT: labels, shapes, fills and font colors; clusters (nested) as frames; edge chains and groups; dir, dashes; rankdir', () => {
  const { format, byText, between, line, drawn } = open('services.dot')
  assert.equal(format, 'dot')
  assert.equal(drawn.title, 'Checkout services')
  assert.equal(drawn.frames, 3, 'Edge, Core and Data')
  assert.equal(byText('API gateway').backgroundColor, '#ffffe0', 'lightyellow')
  assert.equal(byText('CDN\ncache').shape, 'roundedrectangle')
  const payments = byText('payments')
  assert.equal(payments.shape, 'diamond')
  assert.equal(payments.backgroundColor, '#fde2e2')
  assert.equal(payments.foregroundColor, '#7a1f1f')
  assert.equal(byText('orders').backgroundColor, '#e8f0fe', 'the default node attributes')
  assert.equal(byText('Shopper').shape, 'ellipse')
  assert.equal(line('HTTPS').showChildArrow, true)
  assert.ok(between('API gateway', 'orders') && between('API gateway', 'payments'), 'a -> { b c } draws a line to each')
  assert.equal(line('writes').lineDash, 'dashed')
  // dir=back: the arrow points at payments, so the line is drawn from orders to payments.
  const back = between('orders', 'payments')
  assert.ok(back.showChildArrow && !back.showParentArrow, 'dir=back')
  const plain = between('CDN\ncache', 'API gateway')
  assert.ok(!plain.showParentArrow && !plain.showChildArrow)
  assert.ok(!byText('hidden'), 'invisible nodes are not drawn')
  // Left to right: the shopper is left of the gateway.
  assert.ok(byText('Shopper').xPos < byText('API gateway').xPos)
  const db = byText('Orders DB')
  const data = byText('Data')
  const core = byText('Core')
  assert.ok(db.xPos >= data.xPos && data.xPos >= core.xPos && data.xPos + data.width <= core.xPos + core.width, 'Data sits in Core, and the DB in Data')
  assert.throws(() => readDot('digraph { a -> }'), DiagramImportError)
  assert.throws(() => readDot('digraph { a [label="never closed] }'), DiagramImportError)
})

test('PlantUML: components, actors, databases and frames; arrow kinds and labels; preprocessor lines never followed', () => {
  const { format, byText, line, between, drawn } = open('deployment.puml')
  assert.equal(format, 'plantuml')
  assert.equal(drawn.title, 'Deployment')
  assert.ok(byText('Web tier'), 'node "Web tier" { } is a frame')
  assert.equal(byText('Customer').shape, 'circle')
  assert.equal(byText('Storefront').backgroundColor, '#add8e6')
  assert.equal(byText('Orders DB').shape, 'roundedrectangle')
  assert.equal(line('browses').showChildArrow, true)
  assert.equal(line('queries').lineDash, 'dashed', '..> is dashed')
  assert.equal(between('Storefront', 'Orders DB').lineDash, 'dashed', '-[dashed]->')
  const pays = line('pays')
  assert.ok(pays.showParentArrow && pays.showChildArrow)
  assert.ok(drawn.warnings.some((w) => /Preprocessor/.test(w)))
  assert.ok(!byText('not drawn'))
  const map = open('roadmap.puml')
  assert.equal(map.format, 'plantuml')
  assert.equal(map.drawn.mindMap, true)
  assert.ok(map.between('Roadmap', 'Q1') && map.between('Q1', 'Imports') && map.between('Q2', 'Mobile'))
  assert.throws(() => readPlantUml('@startuml\nparticipant Alice\nAlice -> Bob : hi\n@enduml'), { code: 'diagram_unsupported', message: /sequence diagram/ })
  assert.throws(() => readPlantUml('@startuml\nclass Order {\n  id\n}\n@enduml'), { code: 'diagram_unsupported', message: /class diagram/ })
  assert.throws(() => readPlantUml('@startgantt\n[Task] lasts 5 days\n@endgantt'), { code: 'diagram_unsupported' })
  assert.throws(() => readPlantUml('@startuml\nstart\n:one;\nif (ok?) then\n:two;\nendif\nstop\n@enduml'), { code: 'diagram_unsupported', message: /branches/ })
  const steps = draw(importPlans(readPlantUml('@startuml\nstart\n:Write;\n-> review;\n:Ship;\nstop\n@enduml')))
  assert.ok(steps.between('Write', 'Ship'))
  assert.equal(steps.line('review').showChildArrow, true)
})

test('mind maps: OPML, FreeMind (colors, arrow links) and XMind (2020+ and 8, relationships) as Slatebox mind maps', () => {
  const opml = open('ideas.opml')
  assert.equal(opml.format, 'opml')
  assert.equal(opml.drawn.mindMap, true)
  assert.ok(opml.between('Launch ideas', 'Channels') && opml.between('Communities', 'Hacker News'))
  assert.ok(opml.byText('Newsletter & blog'))
  const mm = open('planning.mm')
  assert.equal(mm.format, 'freemind')
  assert.equal(mm.byText('Planning').backgroundColor, '#003366')
  assert.equal(mm.byText('Planning').foregroundColor, '#ffffff')
  assert.equal(mm.byText('Build v1').backgroundColor, '#ffcc00', 'rich text as plain words, with its color')
  assert.equal(mm.line('informs').lineDash, 'dashed', 'an arrow link is a dashed line with its label')
  const x = open('strategy.xmind')
  assert.equal(x.format, 'xmind')
  assert.equal(x.byText('Strategy 2027').backgroundColor, '#2e5aac')
  assert.ok(x.between('Grow', 'Partners') && x.byText('Parking lot'))
  assert.ok(x.line('feeds'))
  assert.ok(x.drawn.warnings.some((w) => /2 sheets/.test(w)))
  assert.ok(!x.byText('Ignored'))
  const x8 = open('strategy-xmind8.xmind')
  assert.ok(x8.between('Strategy 2027', 'Keep') && x8.line('balances'))
})

test('Mermaid and Markdown outlines: the same readers as the Mermaid import', () => {
  const m = open('flow.mmd')
  assert.equal(m.format, 'mermaid')
  assert.equal(m.line('draft').showChildArrow, true)
  assert.equal(m.byText('Ship?').shape, 'diamond')
  const md = open('notes.md')
  assert.equal(md.format, 'outline')
  assert.equal(md.drawn.mindMap, true)
  assert.ok(md.between('Offsite', 'Goals') && md.between('Risks', 'Travel budget'))
  assert.equal(formatOf('readme.md', Buffer.from('# Design\n\n```mermaid\nflowchart TD\n  A --> B\n```\n')), 'mermaid', 'a Markdown file holding Mermaid is Mermaid')
})

test('Miro: sticky notes with Miro\'s colors, shapes, text and cards where they sit (children in their frame); connectors with captions, ends and dashes', () => {
  const read = readMiroBoard(JSON.parse(fixture('miro-board.json')))
  assert.equal(read.title, 'Customer journey')
  const { byText, line, between, slate, drawn } = draw(importPlans(read, { label: 'Miro' }))
  assert.equal(slate.nodes[0].options.text, 'Discover', 'the frame is behind what it holds')
  const sticky = byText('Sees an ad')
  assert.equal(sticky.backgroundColor, '#fff9b1', 'light_yellow')
  const signs = byText('Signs up')
  assert.equal(signs.shape, 'roundedrectangle')
  assert.equal(signs.backgroundColor, '#c9df56')
  // In the frame: centers from its top left, (150, 200) and (500, 200), drawn from their own top left.
  assert.ok(Math.abs((signs.xPos - sticky.xPos) - ((500 - 100) - (150 - 199 / 2))) <= 1)
  assert.ok(sticky.xPos > slate.nodes[0].options.xPos, 'the sticky note sits inside its frame')
  assert.equal(byText('Pays?').shape, 'diamond')
  assert.equal(byText('Week one').opacity, 0)
  assert.ok(byText('Onboarding email\nDay 2'), 'a card: its title and description')
  assert.equal(line('clicks').showChildArrow, true)
  const back = between('Signs up', 'Pays?')
  assert.ok(back.showParentArrow && !back.showChildArrow)
  assert.equal(back.lineDash, 'dashed')
  assert.ok(drawn.warnings.some((w) => /picture/.test(w)))
  assert.ok(drawn.warnings.some((w) => /connector/.test(w)))
  assert.equal(miroBoardId('https://miro.com/app/board/uXjVOab12cd=/?share_link_id=1'), 'uXjVOab12cd=')
  assert.equal(miroBoardId('https://evil.example/app/board/uXjVOab12cd=/'), null)
})

test('the format from the name, else from what the file holds; every extension the picker offers', () => {
  const sniff = (name) => formatOf('upload', fixture(name))
  assert.equal(sniff('order-flow.drawio'), 'drawio')
  assert.equal(sniff('architecture.vsdx'), 'visio')
  assert.equal(sniff('strategy.xmind'), 'xmind')
  assert.equal(sniff('release-board.excalidraw'), 'excalidraw')
  assert.equal(sniff('sprint.tldr'), 'tldraw')
  assert.equal(sniff('services.dot'), 'dot')
  assert.equal(sniff('deployment.puml'), 'plantuml')
  assert.equal(sniff('ideas.opml'), 'opml')
  assert.equal(sniff('planning.mm'), 'freemind')
  assert.equal(sniff('lucid-export.csv'), 'lucid')
  assert.equal(sniff('flow.mmd'), 'mermaid')
  assert.equal(formatOf('export.XML'), 'drawio')
  assert.equal(formatOf('outline.opml.xml', fixture('ideas.opml')), 'opml', 'an .xml file is read for what it is')
  assert.equal(formatOf('x.png'), null)
  for (const ext of ['.drawio', '.vsdx', '.csv', '.excalidraw', '.tldr', '.dot', '.puml', '.mmd', '.opml', '.mm', '.xmind', '.md']) assert.ok(IMPORT_EXTENSIONS.includes(ext), ext)
  // The dialog's file picker offers every ending the server reads (a compound one by its last part).
  for (const ext of IMPORT_EXTENSIONS) assert.ok(IMPORT_ACCEPT.includes('.' + ext.split('.').pop()), ext)
  // Pasted text is named for what it is; a Mermaid graph with a {decision} is not Graphviz.
  assert.equal(pastedFileName('digraph G {\n a -> b\n}'), 'pasted.dot')
  assert.equal(pastedFileName('graph TD\n  A --> B{Ship?}'), 'pasted.mmd')
  assert.equal(formatOf('upload', Buffer.from('graph TD\n  A --> B{Ship?}')), 'mermaid')
  assert.equal(pastedFileName('@startuml\nA --> B\n@enduml'), 'pasted.puml')
  assert.equal(pastedFileName('- one\n  - two'), 'pasted.md')
})

test('limits and damage: refused in plain words before anything is drawn; nothing in a file is run or fetched', () => {
  assert.throws(() => readDiagram('drawio', Buffer.alloc(6 * 1024 * 1024, 32)), { code: 'diagram_too_large' })
  assert.throws(() => readDiagram('drawio', Buffer.alloc(0)), { code: 'diagram_empty' })
  const many = `digraph { ${Array.from({ length: 1001 }, (_, k) => `n${k};`).join(' ')} }`
  assert.throws(() => readDot(many), { code: 'diagram_too_large', message: /1,000/ })
  const lines = `digraph { a; b; ${Array.from({ length: 5001 }, () => 'a -> b;').join(' ')} }`
  assert.throws(() => readDot(lines), { code: 'diagram_too_large' })
  assert.throws(() => readDiagram('drawio', Buffer.from('<!DOCTYPE x [<!ENTITY a "b">]><mxfile/>')), DiagramImportError, 'no entities expand')
  assert.throws(() => readDiagram('excalidraw', Buffer.from('{ not json')), { code: 'diagram_invalid' })
  assert.throws(() => readDiagram('tldraw', Buffer.from('{"records": 3}')), { code: 'diagram_invalid' })
  assert.throws(() => readDiagram('xmind', Buffer.from('PK nope')), { code: 'diagram_invalid' })
  const bomb = writeZip([{ name: 'content.json', data: Buffer.alloc(4 * 1024 * 1024, 32) }])
  assert.throws(() => readDiagram('xmind', bomb), DiagramImportError, 'a zip packed far tighter than a real file is refused')
  assert.throws(() => importFile({ fileName: 'notes.docx', bytes: Buffer.from('hello') }), { code: 'diagram_unsupported' })
  // Text is text: tags and scripts are dropped, links are https only.
  assert.equal(plainText('<script>alert(1)</script><b>Hi</b>&amp;<br>there'), 'Hi&\nthere')
  assert.equal(safeLink('javascript:alert(1)'), undefined)
  assert.equal(safeLink('http://example.com'), undefined)
  assert.equal(color('lightblue'), '#add8e6')
  assert.equal(color('#ABC'), '#aabbcc')
  assert.equal(color('url(x)'), undefined)
})

// ------------------------------------------------------------------ the action

// refused: what the save core left out of what it stored (plain-stored.mjs drawingsLeft)
function world({ refused } = {}) {
  const made = []
  const saves = []
  const runs = []
  const slate = { _id: 'slate-1', shareId: 'board', userId: 'ana', revision: 3, options: { name: 'Board' }, nodes: [{ options: { id: 'n1', text: 'Existing', xPos: 100, yPos: 100, width: 160, height: 80, backgroundColor: '#ffeeaa' }, relationships: { associations: [] } }] }
  const deps = {
    loadUser: async (id) => ({ _id: id, orgId: 'org', ...(id === 'guest' && { isAnonymous: true }) }),
    applySlateOperationPlanToJSON: applyPlanToJSON,
    generateShareId: async () => 'newshare',
    newId: () => 'slateid',
    appOrigin: () => 'https://app.example',
    saveCore: {
      create: async ({ row, source }) => { made.push({ row, source }); return { revision: 1, ...(refused && { refused }) } },
      save: async ({ build, source }) => { const { set } = await build(structuredClone(slate)); saves.push({ set, source }); return { revision: slate.revision + 1, ...(refused && { refused }) } },
    },
    resolveSlateForUser: async (shareId, userId) => (shareId === 'board' ? { slate, canEdit: userId === 'ana' } : null),
    operationRuns: { insertAsync: async (doc) => runs.push(doc) },
  }
  return { deps, registry: createAppRegistry({ deps }), made, saves, runs, slate }
}
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:write'] }

test('slates.importDiagram: a new private slate named after the diagram, remembering the file and its hash; preview saves nothing', async () => {
  const w = world()
  const bytes = fixture('services.dot')
  const out = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'services.dot', data: bytes.toString('base64') })
  assert.equal(out.status, 201)
  assert.equal(out.body.shareId, 'newshare')
  assert.equal(out.body.url, 'https://app.example/canvas/newshare')
  assert.equal(out.body.format, 'dot')
  assert.equal(out.body.frames, 3)
  assert.match(out.body.message, /^Imported a Graphviz diagram: \d+ notes, 6 lines, 3 frames\.$/)
  const { row, source } = w.made[0]
  assert.equal(source, 'import-diagram')
  assert.equal(row.options.name, 'Checkout services')
  assert.equal(row.options.isPrivate, true)
  assert.deepEqual({ ...row.importedFrom, at: undefined }, { format: 'Graphviz', fileName: 'services.dot', sha256: sha(bytes), at: undefined })
  // Text formats as text; a mind map is a mind-map slate.
  const map = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'ideas.opml', text: fixture('ideas.opml').toString('utf8') })
  assert.equal(w.made[1].row.options.mindMapMode, true)
  assert.match(map.body.message, /OPML mind map/)
  const preview = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'order-flow.drawio', data: fixture('order-flow.drawio').toString('base64'), mode: 'preview' })
  assert.equal(preview.body.shareId, null)
  assert.equal(w.made.length, 2)
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'photo.jpg', data: 'AAAA' }), { status: 415 })
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'x.dot', text: 'digraph { a -> }' }), { status: 422 })
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { fileName: 'x.dot', text: 'a', data: 'AAAA' }), { status: 400 })
  await assert.rejects(w.registry.run({ kind: 'person', userId: 'guest', scopes: ['slates:write'] }, 'slates.importDiagram', { fileName: 'x.dot', text: 'digraph { a }' }), { status: 403 })
})

test('Graphviz defaults: each node and line has them, a label that names its node names each', () => {
  const read = (text) => importFile({ fileName: 'a.dot', bytes: Buffer.from(text) }).model
  const { notes, lines } = read(`digraph G {
    node [label="\\N of \\G" shape=record style="filled,rounded" fillcolor=red penwidth=3 "my own"=1]
    edge [label="a\\lb" style=dashed weight=2]
    a; b [label="<p> in | out"]; "$&" [shape=box]
    subgraph { node [label=<x<br/>y> URL="https://slatebox.com/a"]; c; d }
    a -> b -> c [label="own"]; d -> a
  }`)
  assert.deepEqual(notes.map((n) => n.text), ['a of G', 'in\nout', '$& of G', 'x\ny', 'x\ny'])
  assert.ok(notes.every((n) => n.fill === '#ff0000'))
  assert.deepEqual(notes.map((n) => Boolean(n.link)), [false, false, false, true, true])
  assert.deepEqual(lines.map((l) => [l.label, l.dashed]), [['own', true], ['own', true], ['a\nb', true]])
})

test('a Lucid CSV: a row with fewer cells than the header, one with several texts, and arrows', () => {
  const { model } = importFile({ fileName: 'a.csv', bytes: Buffer.from(`Id,Name,Line Source,Line Destination,Source Arrow,Destination Arrow,${Array.from({ length: 400 }, (_, i) => `Text Area ${i + 1}`).join(',')}\n\n1,Process\n2,Process,,,,,One,,Three\n3,Line,1,2,None,Arrow,goes to\n`) })
  assert.deepEqual(model.notes.map((n) => n.text), ['', 'One\nThree'])
  assert.deepEqual(model.lines, [{ from: '1', to: '2', label: 'goes to', startArrow: false, endArrow: true }])
})

test('a PlantUML file with a few lines Slatebox does not read is drawn, one of nearly nothing else is refused', () => {
  const file = (count) => importFile({ fileName: 'a.puml', bytes: Buffer.from(`@startuml\n[One] --> [Two]\n${`${'some words '.repeat(100)}\n`.repeat(count)}@enduml`) })
  assert.equal(file(5).model.notes.length, 2)
  assert.throws(() => file(600), { code: 'diagram_too_large', message: /nothing Slatebox reads/ })
})

test('slates.importDiagram with shareId: drawn beside what the slate holds, ids that never clash, one run per plan for open canvases', async () => {
  const w = world()
  const out = await w.registry.run(ana, 'slates.importDiagram', { shareId: 'board', fileName: 'release-board.excalidraw', data: fixture('release-board.excalidraw').toString('base64') })
  assert.equal(out.status, 201)
  assert.equal(out.body.shareId, 'board')
  assert.equal(out.body.revision, 4)
  const nodes = w.saves[0].set.nodes
  assert.equal(nodes[0].options.text, 'Existing', 'what the slate held stays')
  const ids = nodes.map((n) => n.options.id)
  assert.equal(new Set(ids).size, ids.length)
  const drawnNotes = nodes.slice(1)
  assert.ok(drawnNotes.every((n) => n.options.xPos >= 100 + 160 + 200 - 1), 'to the right of the slate\'s notes')
  assert.equal(w.runs.length, 1, 'one plan, one run')
  assert.equal(w.runs[0].userMessage, 'Import a diagram')
  assert.equal(w.made.length, 0)
  await assert.rejects(w.registry.run({ kind: 'person', userId: 'bo', scopes: ['slates:write'] }, 'slates.importDiagram', { shareId: 'board', fileName: 'x.dot', text: 'digraph { a }' }), { status: 404 })
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { shareId: 'board', projectId: 'p1', fileName: 'x.dot', text: 'digraph { a }' }), { status: 400 })
})

test('slates.importDiagram: a large diagram is laid out beside the app, a small one in it, and both are drawn the same', async () => {
  const lines = Array.from({ length: 90 }, (_, i) => [`n${i % 60}`, `n${(i * 7 + 1) % 60}`])
  const bundle = readFileSync(new URL('../web/app/private/apart/diagrams.cjs', import.meta.url), 'utf8')
  const lay = createDiagramReader({ program: async () => bundle })
  for (const [fileName, text] of [['a.mmd', `flowchart LR\n${lines.map(([a, b]) => `${a} -->|to| ${b}`).join('\n')}`], ['a.dot', `digraph {\n${lines.map(([a, b]) => `${a} -> ${b};`).join('\n')}\n}`]]) {
    const w = world()
    const draw = (input) => w.registry.run(ana, 'slates.importDiagram', input)
    const here = await draw({ fileName, text })
    const jobs = []
    w.deps.layOutDiagram = (job, { person }) => { jobs.push(person); return lay(job, { person }) }
    const there = await draw({ fileName, text })
    assert.deepEqual(jobs, ['ana'])
    assert.deepEqual(there.body, here.body)
    assert.deepEqual(w.made[1].row.nodes, w.made[0].row.nodes)
    await draw({ fileName, text: text.split('\n').slice(0, 4).join('\n') + (fileName === 'a.dot' ? '}' : '') })
    assert.equal(jobs.length, 1)
    w.deps.layOutDiagram = async () => { throw new MermaidError('mermaid_too_large', 'This diagram takes too long to lay out. Split it into smaller diagrams.') }
    await assert.rejects(draw({ fileName, text }), { status: 413, code: 'diagram_too_large', message: /Split it/ })
    w.deps.layOutDiagram = async () => { throw new ReadingError('reading_busy', 503, 'This diagram could not be laid out right now. Try again in a few minutes.') }
    await assert.rejects(draw({ fileName, text }), { status: 503, code: 'reading_busy' })
  }
})

test('slates.importDiagram is one route, one tool and one Meteor method for people and agents', () => {
  const w = world()
  const action = w.registry.get('slates.importDiagram')
  assert.equal(action.mounts.http.path, '/slates/import-diagram')
  assert.equal(action.mounts.http.operationId, 'importDiagram')
  assert.equal(action.tool.name, 'import_diagram')
  assert.deepEqual(action.principals, ['person', 'agent'])
  assert.ok(action.mounts.ddp)
})

test('an import says, once, when pictures or drawings could not be kept: a new slate or an open one, a diagram or Mermaid', async () => {
  const file = { fileName: 'services.dot', data: fixture('services.dot').toString('base64') }
  const mermaid = { mermaid: 'flowchart LR\n  a[One] --> b[Two]' }
  for (const [action, input] of [['slates.importDiagram', file], ['slates.importMermaid', mermaid]]) for (const onto of [{}, { shareId: 'board' }]) {
    const run = async (made) => (await world(made).registry.run(ana, action, { ...input, ...onto })).body
    const whole = await run()
    const cut = await run({ refused: { message: 'x', notes: ['a', 'b'] } })
    assert.deepEqual(cut.warnings, [...whole.warnings, LEFT_OUT], action)
    assert.equal(whole.warnings.includes(LEFT_OUT), false)
    assert.equal(importOutcome(cut, onto).reply, `${whole.message} ${LEFT_OUT}`, 'Ask Slatebox says it too')
    assert.equal(leftOutNotice(cut).text, LEFT_OUT)
    assert.equal(leftOutNotice(whole), null)
  }
})

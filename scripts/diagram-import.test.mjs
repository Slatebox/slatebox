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
import { parseDrawio } from '../web/app/server/diagram-import/readers/drawio.mjs'
import { readTldraw } from '../web/app/server/diagram-import/readers/tldraw.mjs'
import { borderWidthFor } from '../web/app/imports/api/common/drawn-border.mjs'
import { writeZip } from '../web/app/server/diagram-import/zip.mjs'
import { IMPORT_ACCEPT, pastedFileName } from '../web/app/imports/api/common/diagram-formats.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const { getShape } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs').ShapeRegistry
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
  // A line with one end on a shape keeps its other end where it was drawn.
  assert.equal(lines.length, 3)
  const loose = lines.find((l) => l.targetPoint)
  assert.ok(loose, 'its free end stands on the slate')
  assert.ok(!drawn.warnings.some((w) => /loose end|left out/.test(w)), drawn.warnings.join(' | '))
})

test('draw.io: compressed pages side by side, and the diagram inside a .drawio.svg and a .drawio.png (never the picture)', () => {
  const two = open('two-pages-compressed.drawio')
  assert.equal(two.slate.nodes.filter((n) => n.options.text === 'Cart').length, 2)
  assert.ok(two.byText('Order flow') && two.byText('Copy'), 'each page under its name')
  for (const name of ['order-flow.drawio.svg', 'order-flow.drawio.png']) {
    const { format, byText, lines } = open(name)
    assert.equal(format, 'drawio', name)
    assert.equal(byText('Cart').backgroundColor, '#d5e8d4', name)
    assert.equal(lines.length, 3, name)
  }
  // A picture with no diagram inside is refused: Slatebox imports diagrams, not pictures.
  const plainPng = Buffer.concat([fixture('order-flow.drawio.png').subarray(0, 33), Buffer.from([0, 0, 0, 0, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])])
  assert.throws(() => importFile({ fileName: 'photo.png', bytes: plainPng }), { code: 'diagram_unsupported', message: /not pictures/ })
  assert.throws(() => importFile({ fileName: 'logo.svg', bytes: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect/></svg>') }), DiagramImportError)
})

test('Excalidraw: of a very long stroke or line every so-many-th point is kept, its ends, its box and its own pressures among them', () => {
  const many = 9001
  const points = Array.from({ length: many }, (_, k) => [k / 10, (k % 2) * 40])
  const pressures = points.map((_, k) => k / (many - 1))
  const scene = { type: 'excalidraw', elements: [
    { id: 'pen', type: 'freedraw', x: 0, y: 0, width: 900, height: 40, points, pressures },
    { id: 'line', type: 'line', x: 0, y: 500, width: 900, height: 40, points },
  ] }
  for (const given of [scene, JSON.stringify(scene)]) {
    const [pen, line] = readExcalidraw(given).strokes
    assert.equal(pen.points.length, 2000)
    assert.deepEqual([pen.points[0], pen.points.at(-1)], [[0, 0, 0], [900, 0, 1]])
    for (const [x, , pressure] of pen.points) assert.ok(Math.abs(pressure - x / 900) < 0.011, `the pen's pressure at ${x}`)
    assert.ok(line.points.length <= 2000)
    assert.deepEqual([line.points[0].slice(0, 2), line.points.at(-1).slice(0, 2)], [[0, 500], [900, 500]])
  }
  assert.equal(scene.elements[0].points.length, many, 'a drawing handed over as an object is not changed')
  assert.equal(scene.elements.length, 2)
})

test('Excalidraw: a long list of points is cut down while it is still text, to the very points the parsed list gives', () => {
  const points = Array.from({ length: 5003 }, (_, k) => [k / 7, -(k % 13) * 1e-3, 0.5])
  const pen = (more) => ({ id: 'pen', type: 'freedraw', x: 5, y: 7, width: 720, height: 40, angle: 0.4, points, ...more })
  const same = (elements, write = JSON.stringify) => assert.deepEqual(readExcalidraw(write({ type: 'excalidraw', elements })), readExcalidraw(JSON.parse(JSON.stringify({ type: 'excalidraw', elements }))))
  same([pen({ pressures: points.map((_, k) => k / 5002) })])
  // fewer pressures than points: none belongs to a point any more, as before
  same([pen({ pressures: points.slice(0, 2500).map(() => 0.3) })])
  // written over many lines, two strokes, and words that look like a list
  same([pen(), { id: 'say', type: 'text', x: 0, y: 900, width: 300, height: 25, fontSize: 20, text: '"points":[[1,2],[3,4]]' }, pen({ id: 'two', type: 'line', y: 90 })], (scene) => JSON.stringify(scene, null, '\t'))
  // a list that holds anything else is read as it always was
  for (const odd of [['x', 1], null, { x: 1 }, [1], [[1, 2]]]) same([pen({ points: [...points.slice(0, 2500), odd, ...points.slice(2500)] })])
  // exactly as many as a stroke holds, and one more
  for (const count of [2000, 2001]) same([pen({ points: points.slice(0, count) })])
  // a file cut off in the middle of a list is still said to be broken
  assert.throws(() => readExcalidraw(JSON.stringify({ type: 'excalidraw', elements: [pen()] }).slice(0, 60_000)), { message: 'This is not an Excalidraw file: it is not JSON.' })
})

test('draw.io: a drawing looks as it did: every size, width, dash, color, side, turn, group and place, number for number', () => {
  const { byText, between, lines, slate, drawn } = open('refund-review.drawio')
  const near = (a, b, what, by = 0.011) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, in the file ${b}`)
  const ask = byText('Refund asked')
  // The lane stands at 40, 80; what it holds is placed from there.
  const [left, top] = [ask.xPos - 80, ask.yPos - 150]
  const box = (o) => [Math.round((o.xPos - left) * 100) / 100, Math.round((o.yPos - top) * 100) / 100, o.width, o.height]

  // [words, x, y, width, height, shape, fill, border color, border width, border style, size of the words]
  for (const [text, x, y, width, height, shape, fill, stroke, line, dash, size] of [
    ['Refund asked', 80, 150, 160, 70, 'roundedrectangle', '#d5e8d4', '#82b366', 2, 'solid', 16],
    ['Within\n30 days?', 340, 135, 160, 100, 'diamond', '#fff2cc', '#d6b656', 1, 'dashed', 12],
    ['Pay back\ncard or credit', 640, 145, 180, 80, 'rectangle', '#f8cecc', '#b85450', 2, 'solid', 20],
    ['Refund mail', 640, 270, 180, 80, 'custom', '#e1d5e7', '#9673a6', 1, 'solid', 12],
    ['Ledger', 960, 140, 80, 90, 'custom', '#ffffff', '#000000', 1, 'solid', 12],
    ['Late', 340, 420, 120, 60, 'rectangle', '#ffffff', '#000000', 1, 'dotted', 12],
    ['Case 1184\nPriya', 140, 580, 140, 80, 'custom', '#ffffff', '#000000', 1, 'solid', 12],
    ['Cards', 560, 420, 120, 60, 'rectangle', '#ffffff', '#000000', 1, 'solid', 12],
    ['Shop', 40, 80, 820, 300, 'rectangle', 'transparent', '#6c8ebf', 1, 'solid', 14],
    ['refunds', 560, 540, 200, 90, 'rectangle', 'transparent', '#000000', 1, 'solid', 12],
  ]) {
    const o = byText(text)
    assert.ok(o, text)
    assert.deepEqual(box(o), [x, y, width, height], `${text}: its place and size`)
    assert.deepEqual([o.shape, o.backgroundColor, o.borderColor, o.borderStyle ?? 'solid', o.fontSize], [shape, fill === 'transparent' ? o.backgroundColor : fill, stroke, dash, size], text)
    near(borderDrawn(o), line, `${text}: its border's width`)
  }
  const [pay, mail, late, shop] = ['Pay back\ncard or credit', 'Refund mail', 'Late', 'Shop'].map(byText)
  assert.deepEqual(pay.textLines, [null, { fontSize: 12, color: '#b85450', weight: 'bold' }], 'each line of words keeps its own size, color and weight')
  assert.equal(pay.elevation, 'e2', 'a shadow (under it the canvas shows the whole border, so it is stored half as wide)')
  assert.deepEqual([pay.fillGradient.angle, pay.fillGradient.stops.map((s) => s.color)], [90, ['#f8cecc', '#ffffff']], 'from top to bottom')
  assert.deepEqual([mail.opacity, mail.textOpacity], [0.6, 0.6])
  assert.equal(late.rotate.rotationAngle, 15)
  // A lane's header: a band as high as in the file, its name in the band's middle.
  assert.deepEqual([shop.fillGradient.angle, shop.fillGradient.stops.map((s) => [s.offset, s.color])], [90, [[0, '#dae8fc'], [0.1, '#dae8fc'], [0.1, '#ffffff'], [1, '#ffffff']]])
  near(5 + shop.textOffset.y + 0.36 * 14, 15, 'the middle of its capitals', 1.5)
  assert.equal(shop.fontWeight, 700)
  // A lane named down its side.
  const support = byText('Support')
  assert.equal(support.rotate.rotationAngle, 270)
  near(support.xPos - left + support.width / 2, 60, 'in the middle of its band')
  near(support.yPos - top + support.height / 2, 620, 'half way down the lane')
  // Words under their shape, with it in one group.
  const bank = byText('Bank')
  const round = slate.nodes.map((n) => n.options).find((o) => o.shape === 'ellipse')
  assert.deepEqual(box(round), [970, 300, 60, 60])
  assert.ok(bank.yPos >= round.yPos + 55 && bank.groupId && bank.groupId === round.groupId)
  near(bank.xPos + bank.width / 2, round.xPos + 30, 'under its middle', 1)
  assert.deepEqual([byText('Cards').groupId, byText('Cards').fontFamily], [byText('Credit').groupId, 'Courier Prime'])
  assert.ok(byText('Cards').groupId && byText('Cards').groupId !== bank.groupId)
  const title = byText('Refunds, release 4.2')
  assert.deepEqual([title.fontSize, title.fontWeight, title.opacity, title.xPos - left + 5], [32, 700, 0, 42], 'words begin where they did, two pixels in')

  // Lines: width, color, dashes, way, heads and the size of their words.
  const seen = (from, to) => { const l = between(from, to); return [l.lineWidth, l.lineColor, l.lineDash ?? 'solid', l.lineOpacity ?? 1, l.showParentArrow, l.showChildArrow, l.lineType, l.labelFontSize] }
  assert.deepEqual(seen('Refund asked', 'Within\n30 days?'), [3, '#82b366', 'solid', 1, false, true, 'orthogonal', 13])
  assert.deepEqual(seen('Within\n30 days?', 'Pay back\ncard or credit'), [1, '#000000', 'dashed', 1, true, true, 'straight', 18])
  assert.equal(between('Within\n30 days?', 'Pay back\ncard or credit').labelPosition, 0.4)
  assert.deepEqual(seen('Pay back\ncard or credit', 'Ledger').slice(0, 7), [1, '#000000', 'dotted', 0.5, false, false, 'bezier'])
  const free = lines.find((l) => l.targetPoint)
  assert.deepEqual([free.parentId, free.targetPoint.x - left, free.targetPoint.y - top], [late.id, 200, 470])
  assert.equal(lines.length, 6)
  // Words at a line's ends stand there, a relation's signs in words.
  for (const [text, x, y] of [['0..*', 760, 615], ['1', 900, 600]]) {
    const o = byText(text)
    assert.ok(Math.min(Math.abs(o.xPos - left - x), Math.abs(o.xPos + o.width - left - x)) <= 3 && Math.abs(o.yPos + o.height / 2 - top - y) < 30, `${text} beside its end`)
  }
  assert.ok(byText('daily'))

  // What the pen draws: a row's line in the table, the arrow on no shape, the rule.
  const pen = slate.nodes.map((n) => n.options).filter((o) => o.ink)
  assert.deepEqual(pen.map((o) => [o.backgroundColor, o.ink.size]), [['#000000', 1], ['#0050ef', 2], ['#999999', 1]])
  assert.ok(byText('next week').yPos + byText('next week').height / 2 - top < 440 - 10, 'its words stand over it, as they did')

  // What stays out or changes is named, and nothing else is said.
  assert.ok(!byText('Asked in March') && !byText('Old notes'))
  assert.deepEqual(drawn.warnings, [
    '1 hidden thing is left out, as draw.io does not show them.',
    '1 arrowhead of another kind is drawn as a plain arrowhead.',
    '1 line that joins no shapes or runs between lifelines is drawn with the pen: it does not follow a shape you move.',
    '2 ends of relations are written in words (1, 0..1, 1..*, 0..*) beside the line.',
    '1 label at the end of a line stands beside it as words of its own: it does not follow a shape you move.',
  ])
})

test('draw.io: a sequence diagram keeps each message at its height; tables, mind maps and shapes fixed to others keep their places', () => {
  const page = (cells) => `<mxfile><diagram name="p"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`
  const shape = (id, value, style, at, parent = '1') => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}"><mxGeometry ${at} as="geometry"/></mxCell>`
  const edge = (id, value, style, source, target, inside = '') => `<mxCell id="${id}" value="${value}" style="${style}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry">${inside}</mxGeometry></mxCell>`
  const life = 'shape=umlLifeline;html=1;'
  const talk = parseDrawio(page(shape('a', 'Browser', life, 'x="0" y="0" width="100" height="300"') + shape('b', 'Server', life, 'x="200" y="0" width="100" height="300"') +
    shape('b1', '', 'html=1;', 'x="45" y="80" width="10" height="150"', 'b') +
    edge('m1', 'sign in', 'exitY=0.3;', 'a', 'b1') + edge('m2', 'done', 'dashed=1;exitX=0;exitY=1;', 'b1', 'a') + edge('m3', 'ask', 'verticalAlign=bottom;exitY=0.5;', 'a', 'b1')))
  assert.deepEqual(talk.notes.filter((n) => ['Browser', 'Server'].includes(n.text)).map((n) => [n.x, n.y, n.width, n.height]), [[0, 0, 100, 40], [200, 0, 100, 40]], 'a lifeline is its name in a box')
  assert.equal(talk.lines.length, 0)
  const messages = talk.strokes.filter((s) => /m\d$/.test(s.key)).map((s) => [Math.round(s.box.x), Math.round(s.points[0][1]), Math.round(s.box.x + s.box.width)])
  assert.deepEqual(messages, [[50, 90, 245], [50, 230, 245], [50, 150, 245]], 'from line to bar, each at its own height')
  assert.deepEqual(['sign in', 'done'].map((t) => { const n = talk.notes.find((one) => one.text === t); return Math.round(n.y + n.height / 2) }), [90, 230])
  const [on, over] = ['done', 'ask'].map((t) => talk.notes.find((one) => one.text === t))
  assert.ok(on.fill === '#ffffff' && !on.textOnly, 'paper under words the line runs through')
  assert.ok(over.textOnly && over.y + over.height / 2 < 145, 'words aligned to the bottom stand over their line')

  // Shares of the shape it is fixed to, and an offset; a line's end on a point without size.
  const fixed = parseDrawio(page(shape('card', 'Card', '', 'x="100" y="100" width="200" height="80"') +
    '<mxCell id="dot" value="new" style="" vertex="1" parent="card"><mxGeometry x="1" y="0.5" width="40" height="20" relative="1" as="geometry"><mxPoint x="-20" y="-10" as="offset"/></mxGeometry></mxCell>' +
    shape('tip', '', '', 'x="500" y="140" height="1"') + edge('e', '', '', 'card', 'tip', '<mxPoint x="5" y="5" as="targetPoint"/>')))
  const [card, dot] = ['Card', 'new'].map((t) => fixed.notes.find((n) => n.text === t))
  assert.deepEqual([dot.x - card.x, dot.y - card.y], [180, 30])
  assert.deepEqual([fixed.lines[0].toPoint.x - card.x, fixed.lines[0].toPoint.y - card.y], [400, 40.5], 'the place of the shape it names, never an older point the file still holds')

  // Odd values: a flat shape is a plain box and said so, names of JavaScript's own are no colors, huge numbers stay on the slate.
  const odd = importFile({ fileName: 'odd.drawio', bytes: Buffer.from(page(shape('f', 'Flat', 'shape=cylinder3;', 'x="0" y="0" width="900" height="24"') +
    shape('c', 'Far', 'fillColor=constructor;fontColor=__proto__;strokeColor=toString;spacingLeft=1e12;fontSize=1e9;', 'x="1e9" y="-1e12" width="60" height="40"'))) })
  assert.ok(odd.drawn.warnings.includes("1 shape of draw.io's own is drawn as a plain box."), odd.drawn.warnings.join(' | '))
  const kept = odd.drawn.plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { userMessage: 'x', requireMatches: true }).slate, { options: {}, nodes: [] })
  assert.ok(kept.nodes.every((n) => [n.options.xPos, n.options.yPos, n.options.width, n.options.height].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6)))

  // Rows of two tables one above the other: the line joins the tables.
  const table = (id, y) => shape(id, id, 'shape=table;startSize=30;', `x="0" y="${y}" width="200" height="60"`) + shape(`${id}r`, '', 'shape=tableRow;top=0;left=0;right=0;bottom=0;', 'y="30" width="200" height="30"', id)
  const joined = parseDrawio(page(table('orders', 0) + table('parcels', 200) + edge('e', '', 'startArrow=ERone;endArrow=ERzeroToMany;', 'ordersr', 'parcelsr')))
  assert.deepEqual([joined.lines[0].from, joined.lines[0].to, joined.lines[0].startArrow, joined.lines[0].endArrow], ['0:orders', '0:parcels', false, false])
  assert.deepEqual(joined.notes.filter((n) => /^[01]/.test(n.text)).map((n) => n.text), ['1', '0..*'])
  assert.ok(joined.warnings.includes('1 line between rows of two tables joins the tables themselves.'))
})

test('draw.io: a colored page keeps its color behind what stands on it, and what has no place on a slate is named', () => {
  const page = (cells, of = '') => `<mxfile><diagram name="p"><mxGraphModel ${of}><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`
  const at = (x, y, width = 100, height = 50) => `<mxGeometry x="${x}" y="${y}" width="${width}" height="${height}" as="geometry"/>`
  const box = (id, value, style = 'html=1;', where = at(0, 0), parent = '1') => `<mxCell id="${id}" value="${value}" style="${style}" vertex="1" parent="${parent}">${where}</mxCell>`
  const drawn = (cells, of) => {
    const { drawn: made } = importFile({ fileName: 'a.drawio', bytes: Buffer.from(page(cells, of)) })
    return { warnings: made.warnings, notes: made.plans.reduce((slate, plan) => applyPlanToJSON(slate, plan, { userMessage: 'x', requireMatches: true }).slate, { options: {}, nodes: [] }).nodes.map((n) => n.options) }
  }
  const white = 'text;html=1;fontColor=#FFFFFF;fillColor=none;strokeColor=none;'
  const [paper, word] = drawn(box('a', 'Regions', white), 'background="#18427E"').notes
  assert.deepEqual([paper.backgroundColor, paper.borderWidth, paper.text, word.text, word.foregroundColor], ['#18427e', 0, '', 'Regions', '#ffffff'], 'first, so behind the words')
  assert.ok(paper.xPos < word.xPos && paper.yPos < word.yPos && paper.xPos + paper.width > word.xPos + word.width && paper.yPos + paper.height > word.yPos + word.height)
  for (const of of ['', 'background="none"', 'background="#ffffff"', 'background="#FFF"']) assert.equal(drawn(box('a', 'Regions'), of).notes.length, 1, `no paper: ${of}`)
  const wide = drawn(box('a', 'West') + box('b', 'East', 'html=1;', at(9000, 0)), 'background="#18427E"').notes.filter((n) => n.backgroundColor === '#18427e')
  assert.deepEqual([wide.length, wide[0].xPos + wide[0].width], [2, wide[1].xPos], 'larger than a note may be: in pieces, side by side')

  const object = (id, more, cell = '') => `<object id="${id}" label="Box ${id}" ${more}><mxCell style="html=1" vertex="1" parent="1" ${cell}>${at(0, 0)}</mxCell></object>`
  const said = drawn(object('a', 'tooltip="Call Priya first"') + object('b', 'owner="Parcels" cost="40"') + object('c', 'link="data:page/id,x"') + object('d', 'link="data:page/id,y"') + object('f', 'placeholders="1" team="Parcels"').replace('Box f', 'Box %team%') +
    box('g', 'See &lt;a href=&quot;https://example.com/plan&quot;&gt;the plan&lt;/a&gt; $$a^2$$') + box('h', '&lt;img src=&quot;https://example.com/a.png&quot;&gt;Logo') + box('i', 'Server', 'shape=label;html=1;image=https://example.com/a.png;'), 'math="1" backgroundImage="{&quot;src&quot;:&quot;https://example.com/b.png&quot;}"')
  assert.ok(said.notes.some((n) => n.text === 'Box Parcels'))
  assert.deepEqual(said.warnings, [
    "Left out, as they have no place here yet: 1 tooltip, 1 shape's own data, 2 links to other pages, 1 link inside a text, 1 picture inside a text, 1 picture inside a box, 1 page's background picture.",
    '1 text with a formula is written as typed, not set as a formula.',
  ])

  // A shape of draw.io's own that says how lines meet it comes in with that outline; its flowchart signs as a slate's own shapes.
  const signs = drawn(box('a', 'Paid', 'shape=mxgraph.bpmn.event;perimeter=ellipsePerimeter;aspect=fixed;', at(0, 0, 50, 50)) + box('b', 'Late?', 'shape=mxgraph.bpmn.gateway2;perimeter=rhombusPerimeter;', at(100, 0)) + box('c', 'Ready?', 'shape=mxgraph.flowchart.decision;', at(300, 0)))
  assert.deepEqual(signs.notes.map((n) => n.shape), ['circle', 'diamond', 'diamond'])
  assert.deepEqual(signs.warnings, ["2 shapes of draw.io's own are drawn by their outline alone."])

  // One line each way between two shapes: the words of each stand nearer to where it begins.
  const both = parseDrawio(page(box('a', 'Shop') + box('b', 'Bank', '', at(400, 0)) + ['a b asks', 'b a answers'].map((one, k) => { const [source, target, words] = one.split(' '); return `<mxCell id="e${k}" value="${words}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry"/></mxCell>` }).join('')))
  assert.deepEqual(both.lines.map((l) => [l.label, l.look.labelPosition]), [['asks', 0.3], ['answers', 0.3]])

  // An older table's rows and cells are plain boxes; the line between its columns is drawn all the same.
  const old = 'shape=partialRectangle;fillColor=none;top=0;left=0;right=0;bottom=0;'
  const table = parseDrawio(page(box('t', 'Orders', 'shape=table;startSize=30;rowLines=0;', at(0, 0, 250, 60)) + box('r', '', old, at(0, 30, 250, 30), 't') + box('k', 'PK', old, at(0, 0, 30, 30), 'r') + box('n', 'order_id', old, at(30, 0, 220, 30), 'r')))
  assert.deepEqual(table.strokes.map((s) => [s.box.x, s.box.y, s.box.width, s.box.height]), [[30, 30, 0, 30]])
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
  const doodle = slate.nodes.find((n) => n.options.ink)?.options
  assert.deepEqual([doodle.ink.tool, doodle.ink.points.length / 3, Math.round(doodle.xPos - plan.xPos), Math.round(doodle.yPos - plan.yPos)], ['pen', 2, 358, 158], 'the free-hand stroke, drawn where it was (400 - 40 and 240 - 80, less half the pen width there)')
  assert.ok(!slate.nodes.some((n) => n.options.image || n.options.photo), 'no pictures')
  // A share link's scene (decrypted in the browser) is the same scene.
  const scene = JSON.parse(fixture('release-board.excalidraw'))
  assert.equal(readExcalidraw({ elements: scene.elements }).notes.length, 5)
})

/** How wide a note's border is drawn on the canvas, from the engine's own table of shapes (a plain rectangle shows half its line). */
function borderDrawn(o) {
  if (o.shape === 'roundedrectangle' || o.shape === 'custom') return o.borderWidth
  const own = getShape(o.shape)
  const box = own.viewBox.split(' ').map(Number)
  return o.borderWidth * Math.min(o.width / box[2], o.height / box[3]) * (o.shape === 'rectangle' ? 0.5 : 1)
}

test('Excalidraw: a drawing looks as it did: every size, width, dash, color, turn, group and place, number for number', () => {
  const file = 'checkout-review.excalidraw'
  const { elements } = JSON.parse(fixture(file))
  const source = new Map(elements.map((el) => [el.id, el]))
  const { byText, line, between, lines, slate, drawn } = open(file)
  const near = (a, b, what, by = 0.011) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, in the file ${b}`)
  const cart = byText('Cart')
  const [left, top] = [cart.xPos - source.get('cart').x, cart.yPos - source.get('cart').y]

  // Every shape: its place, size, border, dashes, see-through and turn, and its words' size.
  const SHAPES = { rectangle: 'rectangle', ellipse: 'ellipse', diamond: 'diamond', stickynote: 'stickynote' }
  let compared = 0
  for (const el of elements.filter((e) => SHAPES[e.type] && e.boundElements.some((b) => b.type === 'text'))) {
    const words = elements.find((e) => e.containerId === el.id)
    const o = byText(words.text)
    assert.deepEqual([o.xPos - left, o.yPos - top, o.width, o.height], [el.x, el.y, el.width, el.height], `${el.id}: its place and size`)
    assert.equal(o.shape, el.roundness ? 'roundedrectangle' : SHAPES[el.type], el.id)
    if (el.strokeColor === 'transparent' || el.type === 'stickynote') assert.equal(o.borderWidth, 0, el.id)
    else {
      near(borderDrawn(o), el.strokeWidth, `${el.id}: its border's width`)
      assert.equal(o.borderColor, el.strokeColor, el.id)
    }
    assert.equal(o.borderStyle ?? 'solid', el.strokeStyle, el.id)
    assert.equal(o.opacity ?? 1, el.opacity / 100, el.id)
    near(o.rotate?.rotationAngle ?? 0, (el.angle * 180) / Math.PI, `${el.id}: its turn`)
    assert.equal(o.fontSize, words.fontSize, `${el.id}: the size of its words`)
    assert.equal(o.fontColor ?? o.foregroundColor, words.strokeColor, el.id)
    assert.equal(o.textXAlign, { left: 'left', center: 'middle' }[words.textAlign], el.id)
    assert.equal(o.textYAlign, words.verticalAlign, el.id)
    compared += 1
  }
  assert.equal(compared, 8)
  assert.equal(cart.fontFamily, 'Indie Flower')
  assert.equal(byText('Bank').fontFamily, 'Roboto Mono')
  assert.deepEqual([cart.backgroundColor, byText('Bank').backgroundColor, byText('Receipt mail').backgroundColor], ['#a5d8ff', '#ffe4e4', '#ded2ff'], 'a plain fill as it is, a hatched one lighter')

  // Words on their own begin, or end, where they did, as large as they were, and stay in the note they are given.
  const title = byText('Checkout, release 4.2')
  assert.deepEqual([title.fontSize, title.opacity, title.textXAlign, title.xPos + 5 - left], [36, 0, 'left', 0])
  near(title.yPos + title.height / 2 - top, source.get('title').y + source.get('title').height / 2, 'the title is as high as it was', 1)
  assert.ok(title.height >= 36 * 1.3 + 14 && title.width >= source.get('title').width + 14, 'room for its words')
  const right = byText('Next review\nJanuary 12')
  near(right.xPos + right.width - 5 - left, source.get('right').x + source.get('right').width, 'words set to the right end where they did', 1)
  assert.deepEqual([byText('Reviewed with payments on Tuesday').fontFamily, byText('Reviewed with payments on Tuesday').fontSize], ['Arial', 20])

  // The frame: its line, and its name inside with room, clear of what it holds.
  const shop = byText('Shop')
  assert.equal(slate.nodes[0].options.text, 'Shop')
  assert.deepEqual([shop.xPos - left, shop.yPos - top, shop.width, shop.height, shop.shape, borderDrawn(shop), shop.borderColor, shop.borderStyle], [0, 0, 900, 420, 'roundedrectangle', 2, '#bbbbbb', 'solid'])
  assert.ok(5 + shop.textOffset.x >= 12 && 5 + shop.textOffset.y >= 12, 'its name is not in the corner')
  const tight = structuredClone(JSON.parse(fixture(file)))
  tight.elements.find((e) => e.id === 'cart').y = 10
  const raised = readExcalidraw(tight).notes.find((n) => n.key === 'shop')
  assert.deepEqual([raised.y, raised.height], [-34, 454], 'a frame whose first shape sits at its top begins higher, for its name')

  // Lines: width, color, dashes, way, heads and the size of their words.
  for (const [from, to, id] of [['Cart', 'Take payment', 'a1'], ['Take payment', 'Paid?', 'a2'], ['Take payment', 'Bank', 'a3'], ['Paid?', 'Receipt mail', 'a4'], ['Paid?', 'Text message', 'a5']]) {
    const [made, was] = [between(from, to), source.get(id)]
    assert.deepEqual([made.lineWidth, made.lineColor, made.lineDash ?? 'solid', made.lineOpacity ?? 1, made.showParentArrow, made.showChildArrow, made.lineType],
      [was.strokeWidth, was.strokeColor, was.strokeStyle, was.opacity / 100, was.startArrowhead !== null, was.endArrowhead !== null, was.elbowed ? 'orthogonal' : 'straight'], id)
  }
  assert.deepEqual([line('items').labelFontSize, line('charge').labelFontSize], [16, 20])
  // An arrow whose far end is on no shape keeps that end where it was.
  const loose = lines.find((l) => l.parentId === byText('Bank').id)
  const a6 = source.get('a6')
  assert.deepEqual([loose.targetPoint.x - left, loose.targetPoint.y - top, loose.showChildArrow], [a6.x + a6.points.at(-1)[0], a6.y + a6.points.at(-1)[1], true])
  assert.equal(lines.length, 6)

  // What the pen draws: the free-hand ring, and the arrow and the rule that touch no shape.
  const pen = slate.nodes.map((n) => n.options).filter((o) => o.ink)
  assert.deepEqual(pen.map((o) => [o.backgroundColor, o.ink.size]), [['#2f9e44', 2], ['#868e96', 1], ['#e03131', 4.25]])
  const rule = pen[1]
  near(rule.xPos - left, 0, 'the rule begins where it did', 1)
  near(rule.width, 1180, 'and is as long', 1.5)
  near(rule.height, 1, 'and as thin', 0.2)

  // A line that ends where it began is a shape.
  const flag = slate.nodes.map((n) => n.options).find((o) => o.shape === 'custom' && !o.ink)
  assert.deepEqual([flag.xPos - left, flag.yPos - top, flag.width, flag.height, flag.backgroundColor, flag.borderWidth], [980, 380, 160, 80, '#ffd8a8', 2])

  // Groups: what moved together moves together, under an id no other import has; a dashed box round them hides nothing.
  const group = byText('Receipt mail').groupId
  assert.ok(group && byText('Text message').groupId === group)
  assert.equal(slate.nodes.filter((n) => n.options.groupId).length, 2)
  const twice = importFile({ fileName: file, bytes: fixture(file), existingIds: slate.nodes.map((n) => n.options.id) }).drawn
  assert.ok(!JSON.stringify(twice.plans).includes(`"${group}"`), 'the same file brought in again is a group of its own')
  const around = slate.nodes.map((n) => n.options).find((o) => o.width === 240 && o.height === 280)
  assert.deepEqual([around.backgroundColor, around.borderStyle, around.borderWidth], ['transparent', 'dashed', 1])

  // What came in another way, or not at all, is said, each once.
  assert.deepEqual(drawn.warnings, [
    '1 embedded page is left out.',
    '2 hatched fills are drawn as a plain, lighter color.',
    '2 arrowheads of another kind are drawn as a plain arrowhead.',
    "2 lines with bends of their own take Slatebox's own way between the two ends.",
    '2 lines that join no two things are drawn with the pen: they do not follow a shape you move.', "2 lines' words keep their size, but take a slate's own font and color.",
    'A group inside another group is one with the outer group here.',
    "Words in Excalidraw's hand-drawn font are set in Indie Flower.",
    'The hand-drawn wobble of outlines is left out: they are drawn as clean lines.',
  ])
})

test('the width a border is stored with is the width it is drawn, on every shape an import makes', () => {
  for (const shape of ['rectangle', 'roundedrectangle', 'ellipse', 'diamond', 'hexagon', 'parallelogram', 'trapezium', 'triangle', 'star', 'rarrow'])
    for (const [width, height] of [[40, 40], [190, 90], [960, 470], [90, 700]]) {
      const drawn = borderDrawn({ shape, width, height, borderWidth: borderWidthFor(2, shape, width, height) })
      assert.ok(Math.abs(drawn - 2) < 0.02, `${shape} ${width} x ${height}: ${drawn}`)
    }
})

test('Excalidraw: a drawing full of strokes keeps its shapes, takes the strokes a slate has room for and says how many are left out', () => {
  const box = (i) => ({ id: `b${i}`, type: 'rectangle', x: i * 10, y: 0, width: 8, height: 8 })
  const stroke = (i) => ({ id: `s${i}`, type: 'freedraw', x: i, y: 50, strokeWidth: 1, points: Array.from({ length: 40 }, (_, k) => [k, k % 7]) })
  const model = readExcalidraw({ elements: [...Array.from({ length: 950 }, (_, i) => box(i)), ...Array.from({ length: 200 }, (_, i) => stroke(i))] })
  assert.deepEqual([model.notes.length, model.strokes.length], [950, 50])
  assert.ok(model.warnings.includes('150 pen strokes and loose lines are left out: the drawing holds more than a slate takes.'), model.warnings.join(' | '))
  assert.equal(readExcalidraw({ elements: [{ id: 'only', type: 'freedraw', x: 0, y: 0, points: [[0, 0], [30, 30]] }] }).strokes.length, 1)
  const alone = importFile({ fileName: 'ink.excalidraw', bytes: Buffer.from(JSON.stringify({ type: 'excalidraw', elements: [stroke(1)] })) })
  assert.equal(draw(alone.drawn).slate.nodes[0].options.ink.tool, 'pen', 'a drawing of strokes alone is a drawing')
  // Numbers no drawing has are read as none, never refused or drawn wild.
  const odd = readExcalidraw({ elements: [{ ...box(1), strokeWidth: 'x', opacity: 900, angle: null, fontSize: -4, groupIds: 'g' }, { id: 'a', type: 'arrow', x: 0, y: 0, points: [[0, 0], ['x', 1]] }, { id: 'f', type: 'freedraw', points: null }] })
  assert.deepEqual([odd.notes.length, odd.strokes.length, odd.lines.length], [1, 0, 0])
})

test('Excalidraw: small shapes, turned lines and strokes, long outlines and arrows to what is left out keep their look and place', () => {
  const base = { angle: 0, strokeWidth: 2, opacity: 100, strokeColor: '#1e1e1e', backgroundColor: 'transparent', roughness: 0, groupIds: [] }
  const read = (...elements) => draw(importFile({ fileName: 'small.excalidraw', bytes: Buffer.from(JSON.stringify({ type: 'excalidraw', elements: elements.map((el) => ({ ...base, ...el })) })) }).drawn)
  // The file's own line is 2 px wide on a dot as on a box, and a dot grows around its own middle.
  for (const type of ['rectangle', 'ellipse', 'diamond']) {
    const { slate, drawn } = read({ id: 'far', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 }, { id: 'dot', type, x: 200, y: 200, width: 8, height: 8 })
    const [far, dot] = slate.nodes.map((n) => n.options)
    assert.deepEqual([borderDrawn(dot), dot.width, dot.xPos + dot.width / 2 - far.xPos, dot.yPos + dot.height / 2 - far.yPos], [2, 20, 204, 204], type)
    assert.ok(drawn.warnings.includes('1 thing smaller than 20 pixels is drawn 20 pixels large.'))
  }
  // Turned a quarter, 200 wide and flat stands upright, around the same middle.
  for (const el of [{ type: 'freedraw', points: [[0, 0], [100, 10], [200, 0]] }, { type: 'line', points: [[0, 0], [200, 0]] }]) {
    const { slate } = read({ id: 'far', type: 'rectangle', x: 0, y: 0, width: 100, height: 100 }, { id: 'turned', x: 300, y: 300, width: 200, height: 10, angle: Math.PI / 2, ...el })
    const [far, stroke] = slate.nodes.map((n) => n.options)
    assert.ok(stroke.height > 190 && stroke.width < 20, `${el.type} ${stroke.width} x ${stroke.height}`)
    assert.ok(Math.abs(stroke.xPos + stroke.width / 2 - far.xPos - 400) < 6 && Math.abs(stroke.yPos + stroke.height / 2 - far.yPos - 302) < 6, el.type)
  }
  // A closed curve of many points goes the whole way round: its lowest and highest points, and its last quarter, are there.
  for (const count of [12, 40, 279, 600]) {
    const points = Array.from({ length: count + 1 }, (_, k) => [200 * Math.cos((2 * Math.PI * k) / count) - 200, 200 * Math.sin((2 * Math.PI * k) / count)])
    const { slate } = read({ id: 'ring', type: 'line', x: 500, y: 500, width: 400, height: 400, roundness: { type: 2 }, points })
    const [ring] = slate.nodes.map((n) => n.options)
    const drawnPoints = [...ring.vectorPath.matchAll(/[ML]\s*([\d.]+)[ ,]([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
    assert.ok(Math.abs(ring.width - 400) < 6 && Math.abs(ring.height - 400) < 6, `${count}: ${ring.width} x ${ring.height}`)
    const scale = Math.max(...drawnPoints.map(([px]) => px)) / 400
    assert.ok(drawnPoints.some(([px, py]) => px > 320 * scale && py < 120 * scale), `${count}: the last quarter`)
  }
  // An arrow to something that stays out keeps its end where it was.
  const { slate, drawn } = read({ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 60 }, { id: 'web', type: 'embeddable', x: 400, y: 0, width: 100, height: 60 },
    { id: 'to', type: 'arrow', x: 100, y: 30, width: 300, height: 0, points: [[0, 0], [300, 0]], startBinding: { elementId: 'a' }, endBinding: { elementId: 'web' }, link: 'https://example.com/' })
  const line = slate.nodes[0].relationships.associations[0]
  assert.deepEqual([line.targetPoint.x - slate.nodes[0].options.xPos, line.targetPoint.y - slate.nodes[0].options.yPos], [400, 30])
  assert.deepEqual(drawn.warnings, ['1 embedded page is left out.', '1 link is left out: here a shape or words can hold one, a line, a stroke, a picture or a frame can not.'])
  // Three hundred long loose lines all come in.
  assert.equal(read(...Array.from({ length: 300 }, (_, k) => ({ id: `l${k}`, type: 'line', x: 0, y: k * 10, width: 2000, height: 0, points: [[0, 0], [2000, 0]] }))).slate.nodes.length, 300)
  // Lines that swing between the far edges of the canvas take no longer than others: reading is one piece, and the server waits for it.
  const began = performance.now()
  read(...Array.from({ length: 400 }, (_, k) => ({ id: `z${k}`, type: 'line', x: 0, y: k, width: 9, height: 9, points: Array.from({ length: 250 }, (_, i) => [i % 2 ? 400000 : -400000, i]) })))
  assert.ok(performance.now() - began < 5000, `${Math.round(performance.now() - began)} ms`)
})

test('Excalidraw: one wild mark never costs the whole drawing: every plan is one the engine takes', () => {
  const wild = [1e9, -1e9, 1e-9, 'x', null, [], {}, 70000, 'constructor', '__proto__']
  const base = { x: 10, y: 10, width: 120, height: 60, angle: 0, strokeWidth: 2, opacity: 100, fontSize: 20, fontFamily: 5, textAlign: 'left', verticalAlign: 'top', fillStyle: 'hachure', backgroundColor: '#ffc9c9', text: 'words', points: [[0, 0], [60, 40]], groupIds: ['g'], frameId: 'f' }
  const good = { ...base, id: 'good', type: 'rectangle' }
  for (const type of ['rectangle', 'ellipse', 'text', 'arrow', 'line', 'freedraw', 'frame', 'stickynote'])
    for (const key of Object.keys(base))
      for (const value of wild) {
        const odd = { ...base, id: 'odd', type, startBinding: { elementId: 'good' }, [key]: key === 'points' && typeof value === 'number' ? [[0, 0], [value, 5]] : value }
        const { slate } = draw(importFile({ fileName: 'odd.excalidraw', bytes: Buffer.from(JSON.stringify({ type: 'excalidraw', elements: [good, odd] })) }).drawn)
        assert.ok(slate.nodes.some((n) => n.options.width === 120) && !JSON.stringify(slate).includes('NaN'), `${type} ${key} ${JSON.stringify(value)}`)
      }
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

test('tldraw: a drawing looks as it did: every size, color, fill, dash, turn, group and place, number for number', () => {
  const file = 'support-intake.tldr'
  const { records } = JSON.parse(fixture(file))
  const source = new Map(records.map((one) => [one.id.replace(/^shape:/, ''), one]))
  const { byText, between, lines, slate, drawn } = open(file)
  const near = (a, b, what, by = 0.011) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, in the file ${b}`)
  const textOf = (one) => { const words = (node) => node.text ?? (node.content ?? []).map(words).join(node.type === 'doc' ? '\n' : ''); return words(one.props.richText) }
  const mail = byText('Mail arrives')
  const [left, top] = [mail.xPos - 40, mail.yPos - 80]

  // Every shape: its place, size, line, dashes, see-through and turn, and its words' size, font, ink and side.
  const STROKE = { s: 2, m: 3.5, l: 5 }, LABEL = { s: 18, m: 22, l: 26 }, FONT = { draw: 'Indie Flower', sans: 'IBM Plex Sans', serif: 'IBM Plex Serif', mono: 'IBM Plex Mono' }
  const INK = { black: '#1d1d1d', white: '#ffffff', red: '#e03131', blue: '#4465e9', violet: '#ae3ec9', green: '#099268', orange: '#e16919', 'light-blue': '#4ba1f1', 'light-green': '#4cb05e', grey: '#9fa8b2' }
  let compared = 0
  for (const [id, one] of source) {
    if (one.type !== 'geo' || !textOf(one)) continue
    const o = byText(textOf(one)), p = one.props, group = source.get('g')
    const at = one.parentId === 'shape:g' ? { x: one.x + group.x, y: one.y + group.y } : one
    const middle = one.rotation ? [at.x + (p.w / 2) * Math.cos(one.rotation) - (p.h / 2) * Math.sin(one.rotation), at.y + (p.w / 2) * Math.sin(one.rotation) + (p.h / 2) * Math.cos(one.rotation)] : [at.x + p.w / 2, at.y + p.h / 2]
    near(o.xPos + o.width / 2 - left, middle[0], `${id}: across`, 0.51)
    near(o.yPos + o.height / 2 - top, middle[1], `${id}: down`, 0.51)
    assert.deepEqual([o.width, o.height], [p.w, p.h], `${id}: its size`)
    near(borderDrawn(o), STROKE[p.size], `${id}: its line's width`)
    assert.equal(o.borderColor, INK[p.color], id)
    assert.equal(o.borderStyle ?? 'solid', { dashed: 'dashed', dotted: 'dotted' }[p.dash] ?? 'solid', id)
    assert.equal(o.opacity ?? 1, one.opacity, id)
    near(o.rotate?.rotationAngle ?? 0, (one.rotation * 180) / Math.PI, `${id}: its turn`)
    assert.deepEqual([o.fontSize, o.fontFamily, o.foregroundColor], [LABEL[p.size], FONT[p.font], INK[p.labelColor]], `${id}: its words`)
    assert.deepEqual([o.textXAlign, o.textYAlign], [{ start: 'left', middle: 'middle' }[p.align], { middle: 'middle', end: 'bottom' }[p.verticalAlign]], id)
    compared += 1
  }
  assert.equal(compared, 9)
  assert.deepEqual([mail.shape, byText('Order or question?').shape, byText('Shared queue').shape, byText("Carrier's portal").shape], ['rectangle', 'diamond', 'custom', 'custom'], 'a shape a slate has no name for keeps its outline')
  assert.deepEqual([mail.backgroundColor, byText('Order or question?').backgroundColor, byText('Reply template').backgroundColor], ['#dce1f8', '#fcfffe', '#099268'], 'solid, half and full')
  assert.equal(byText('Waits 41 minutes').backgroundColor, 'transparent', 'no fill, and a ring drawn round it stays in sight')
  assert.equal(byText("Carrier's portal").link.data, 'https://example.com/carrier')
  const lookup = byText('Order lookup\nby number')
  assert.deepEqual([lookup.fontWeight, lookup.textLines[1].weight], [700, 'normal'], 'the bold line is bold, the other is not')

  // Words on their own begin where they did, as large as they were; a list keeps its numbers.
  const title = byText('Support intake, as it runs today')
  assert.deepEqual([title.fontSize, title.opacity, title.textXAlign, title.textYAlign, title.xPos + 5 - left, title.yPos + 5 - 8 - top], [44, 0, 'left', 'top', 0, -150], 'its words begin where tldraw writes them: half of what its line is taller than its letters lower')
  const todo = byText('By Friday\n1. Name an evening owner\n2. Put the parcel link in the first reply\n3. Count again')
  assert.deepEqual([todo.fontSize, todo.textLines[1].fontSize, todo.width], [27, 18, 274], 'a heading is larger than the list under it')

  // Sticky notes: their paper, size and turn. The frame: its box, its name inside it.
  const [asks, owns] = [byText('Half of the mail asks where a parcel is'), byText('Nobody owns the queue after 6 pm')]
  assert.deepEqual([owns.shape, owns.backgroundColor, owns.width, owns.height, asks.backgroundColor, asks.height, asks.rotate.rotationAngle], ['stickynote', '#fed49a', 200, 200, '#f7a5a1', 224, -3])
  const desk = byText('Front desk')
  assert.equal(slate.nodes[0].options.text, 'Front desk')
  assert.deepEqual([desk.xPos - left, desk.yPos - top, desk.width, desk.height], [0, 0, 880, 440])

  // Arrows: width, color, dashes, heads, way, and the size and place of their words; one that ends on nothing ends where it did.
  const look = (a, b) => { const l = between(a, b); return [l.lineWidth, l.lineColor, l.lineDash ?? 'solid', l.showParentArrow, l.showChildArrow, l.lineType, l.label ?? '', l.labelFontSize ?? 0] }
  assert.deepEqual(look('Mail arrives', 'Order or question?').slice(0, 6), [3.5, '#1d1d1d', 'solid', false, true, 'straight'])
  assert.deepEqual(look('Order or question?', 'Shared queue'), [2, '#ae3ec9', 'solid', false, true, 'straight', 'a question', 18])
  assert.deepEqual(look('Order or question?', 'Order lookup\nby number'), [3.5, '#1d1d1d', 'dashed', false, true, 'orthogonal', 'an order', 20])
  assert.deepEqual(look('Shared queue', "Carrier's portal"), [5, '#4ba1f1', 'solid', true, true, 'bezier', 'parcels', 24])
  assert.equal(between('Order or question?', 'Order lookup\nby number').labelPosition, 0.4)
  const loose = lines.find((l) => l.label === 'no match')
  assert.deepEqual([loose.targetPoint.x - left, loose.targetPoint.y - top], [770, 395])
  assert.equal(lines.length, 5)

  // What the pen draws, packed or not: the ring, the highlight, the rule and the arrow on no shape.
  const pen = slate.nodes.map((n) => n.options).filter((o) => o.ink)
  assert.deepEqual(pen.map((o) => [o.backgroundColor, o.ink.size, o.opacity ?? 1]), [['#e03131', 5.2, 1], ['#fddd00', 20.16, 0.4], ['#9fa8b2', 2, 1], ['#9fa8b2', 2, 1]])
  near(pen[0].width, 292 + 5.2, 'the ring is as wide', 3)
  near(pen[0].xPos - left, 1130 - 146 - 2.6, 'and where it was', 4)
  near(pen[3].width, 430, 'the arrow is as long', 3)

  // The group moves together, under an id no other import has.
  const group = byText('Reply template').groupId
  assert.ok(group && byText('Parcel page').groupId === group)
  assert.equal(slate.nodes.filter((n) => n.options.groupId).length, 2)

  // What came in another way is said, each once; nothing is left out here.
  assert.deepEqual(drawn.warnings, [
    '1 hatched fill is drawn as a plain color.', '1 lined fill is drawn as a plain color.', '1 highlight lies over what was highlighted, as a see-through stroke.', '1 arrowhead of another kind is drawn as a plain arrowhead.',
    "1 line with a bend of its own takes Slatebox's own way between the two ends.", '1 arrow that joins no two things is drawn with the pen: it does not follow a shape you move.',
    "Words in tldraw's hand-drawn font are set in Indie Flower.", 'The hand-drawn wobble of outlines is left out: they are drawn as clean lines.',
  ])
})

test('tldraw: a stroke reads the same packed or written out; what is odd, turned, nested or of an older file costs nothing else', () => {
  const page = { typeName: 'page', id: 'page:p', name: 'One', index: 'a1' }
  let n = 0
  const shape = (id, type, props, more = {}) => ({ typeName: 'shape', id: `shape:${id}`, type, parentId: 'page:p', index: `a${n += 1}`, x: 0, y: 0, rotation: 0, opacity: 1, props, ...more })
  const read = (...records) => readTldraw({ tldrawFileFormatVersion: 1, schema: {}, records: [page, ...records] })
  const box = (id, x, y, text, more = {}, props = {}) => shape(id, 'geo', { geo: 'rectangle', w: 100, h: 60, text, ...props }, { x, y, ...more })

  // The packed way: a point in 4-byte numbers, then steps of 2 bytes; with the pen's pressure, or without it.
  const bytes = Buffer.alloc(12 + 6 + 6)
  ;[10, 20, 0.5].forEach((v, k) => bytes.writeFloatLE(v, k * 4))
  ;[0x4900, 0xc000, 0, 0x4900, 0x4000, 0x3400].forEach((v, k) => bytes.writeUInt16LE(v, 12 + k * 2)) // +10 -2 0, +10 +2 +0.25
  const flat = Buffer.alloc(8 + 4)
  ;[10, 20].forEach((v, k) => flat.writeFloatLE(v, k * 4))
  ;[0x4900, 0xc000].forEach((v, k) => flat.writeUInt16LE(v, 8 + k * 2))
  const points = (segment) => read(shape('d', 'draw', { segments: [segment], size: 's' })).strokes[0].points
  assert.deepEqual(points({ type: 'free', path: bytes.toString('base64') }), [[10, 20, 0.5], [20, 18, 0.5], [30, 20, 0.75]].map(([x, y, z]) => [x - 10, y, z]))
  assert.deepEqual(points({ type: 'free', path: bytes.toString('base64') }), points({ type: 'free', points: [{ x: 10, y: 20, z: 0.5 }, { x: 20, y: 18, z: 0.5 }, { x: 30, y: 20, z: 0.75 }] }))
  assert.deepEqual(points({ type: 'free', path: flat.toString('base64'), dim: 2 }).length, 2)

  // Two arrows between the same shapes, one each way, keep their words apart; words of their own begin half a line's spare height lower.
  const there = (id, text, from, to) => shape(id, 'arrow', { text, start: { type: 'binding', boundShapeId: `shape:${from}` }, end: { type: 'binding', boundShapeId: `shape:${to}` } })
  const both = read(box('a', 0, 0, 'A'), box('b', 300, 0, 'B'), there('go', 'asks', 'a', 'b'), there('back', 'answers', 'b', 'a'))
  assert.deepEqual(both.lines.map((l) => [l.label, l.look.labelPosition]), [['asks', 0.3], ['answers', 0.3]])
  assert.equal(read(box('a', 0, 0, 'A'), box('b', 300, 0, 'B'), there('go', 'asks', 'a', 'b')).lines[0].look.labelPosition, undefined)
  const [alone] = read(shape('t', 'text', { text: 'Alone', size: 'm', font: 'sans' }, { y: 100 })).notes
  assert.ok(Math.abs(alone.y - (100 - 5 + 4)) < 0.01, String(alone.y))
  // Words stand in the middle of a shape's box, wherever a slate finds room in its outline.
  const slanted = read(box('s', 0, 0, 'Enter', {}, { geo: 'trapezoid', w: 160, h: 100 })).notes[0]
  assert.ok(slanted.outline && slanted.look.textOffset.y < -5, JSON.stringify(slanted.look.textOffset))
  // What reaches out of its frame is said; a bookmark a slate cannot link to is a card with its address; the first tldraw's file is named as that.
  const framed = (x) => read(shape('f', 'frame', { w: 200, h: 200, name: 'F' }), box('in', x, 40, 'In', { parentId: 'shape:f' })).warnings.filter((one) => /reaches out/.test(one))
  assert.deepEqual([framed(20), framed(150)], [[], ['1 shape reaches out of its frame: tldraw cuts off that part, here it is shown.']])
  const kept = read(shape('m', 'bookmark', { url: 'http://wiki.example/plan', w: 300, h: 100 }))
  assert.deepEqual([kept.notes[0].text, kept.notes[0].link], ['http://wiki.example/plan', undefined])
  assert.ok(kept.warnings.includes('1 bookmark or embedded page is drawn as a card without a link: a slate links only to https addresses.'))
  assert.throws(() => readTldraw({ name: 'New Document', document: { version: 15.3, pages: { page: {} } } }), /from the first version of tldraw/)

  // An arrow of an older file, its ends in itself; a shape in a turned group; a shape that is its own parent.
  const old = read(box('a', 0, 0, 'A'), box('b', 300, 0, 'B'), shape('l', 'arrow', { start: { type: 'binding', boundShapeId: 'shape:a', normalizedAnchor: { x: 0.5, y: 0.5 } }, end: { type: 'binding', boundShapeId: 'shape:b' }, arrowheadEnd: 'none' }))
  assert.deepEqual(old.lines.map((l) => [l.from, l.to, l.endArrow]), [['shape:a', 'shape:b', false]])
  const turned = read(shape('g', 'group', {}, { x: 100, y: 100, rotation: Math.PI / 2 }), box('in', 50, 0, 'In', { parentId: 'shape:g' }), box('far', 1000, 0, 'Far')).notes.find((one) => one.text === 'In')
  assert.deepEqual([Math.round(turned.x), Math.round(turned.y), turned.look.rotationAngle, turned.group], [0, 170, 90, 'shape:g'])
  assert.equal(read(box('own', 0, 0, 'Own', { parentId: 'shape:own' }), box('a', 0, 0, 'A')).notes.length, 2)

  // Marks that are no numbers, names every object has, a packed stroke of rubbish: each a plan the engine takes.
  const odd = [null, 'x', NaN, Infinity, -5, 1e12, {}, [], 'constructor']
  for (const type of ['geo', 'note', 'text', 'frame', 'arrow', 'draw', 'highlight', 'line', 'image', 'bookmark'])
    for (const key of ['w', 'h', 'scale', 'size', 'color', 'fill', 'dash', 'font', 'align', 'growY', 'bend', 'segments', 'points', 'start', 'richText', 'geo', 'url', 'crop'])
      for (const value of odd) {
        const props = { geo: 'rectangle', w: 90, h: 50, text: 'Odd', start: { x: 0, y: 0 }, end: { x: 90, y: 9 }, segments: [{ points: [{ x: 1, y: 1 }, { x: 40, y: 9 }] }], points: { a1: { index: 'a1', x: 0, y: 0 }, a2: { index: 'a2', x: 50, y: 5 } }, [key]: value }
        const file = JSON.stringify({ tldrawFileFormatVersion: 1, schema: {}, records: [page, box('good', 0, 0, 'Good'), shape('odd', type, props, { x: key === 'w' ? value : 5 })] })
        const { slate } = draw(importFile({ fileName: 'odd.tldr', bytes: Buffer.from(file) }).drawn)
        assert.ok(slate.nodes.some((one) => one.options.text === 'Good') && !/NaN|null,null/.test(JSON.stringify(slate)), `${type} ${key} ${JSON.stringify(value)}`)
      }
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

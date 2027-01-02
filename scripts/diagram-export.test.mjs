// Diagram files out (imports/api/common/diagram-export): a slate as draw.io, Excalidraw and Mermaid,
// the formats Slatebox also imports. Every golden file (fixtures/diagram-export) is what the writer
// makes for a stored slate (fixtures/mermaid/slates), byte for byte, and Slatebox's own importer
// (server/diagram-import) reads it back as the same diagram: every note's words, place, size, shape
// (as near as the format has), colors and link, every line's ends, words, arrow ends and dashes, and a
// note holding others as a container. Text of any kind survives. A file brought in from draw.io or
// Excalidraw and written out again keeps its structure.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { importFile, readDiagram } from '../web/app/server/diagram-import/index.mjs'
import { cleanText, safeLink } from '../web/app/server/diagram-import/common.mjs'
import { DIAGRAM_FORMATS, DiagramExportError, slateToDiagram, slateToDrawio, slateToExcalidraw } from '../web/app/imports/api/common/diagram-export/index.mjs'
import { diagramOf } from '../web/app/imports/api/common/diagram-export/graph.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const slateFile = (name) => JSON.parse(readFileSync(new URL(`./fixtures/mermaid/slates/${name}.json`, import.meta.url), 'utf8'))
const golden = (name) => readFileSync(new URL(`./fixtures/diagram-export/${name}`, import.meta.url), 'utf8')
const importFixture = (name) => readFileSync(new URL(`./fixtures/diagram-import/${name}`, import.meta.url))
const SLATES = ['basic', 'frames', 'mindmap', 'workshop']

// The shape each format's reader gives back for a slate shape (what the format can say).
const DRAWIO_SHAPE = { larrow: 'rarrow', cylinder: 'roundedrectangle', cloud: 'ellipse', pentagon: 'rectangle', octagon: 'rectangle' }
const EXCALIDRAW_SHAPE = { rectangle: 'rectangle', roundedrectangle: 'roundedrectangle', ellipse: 'ellipse', circle: 'ellipse', diamond: 'diamond' }
const shapeBack = (format, shape, frame) => {
  if (format === 'drawio') return frame ? 'rectangle' : DRAWIO_SHAPE[shape] ?? shape
  return EXCALIDRAW_SHAPE[shape] ?? 'rectangle'
}

/** A read diagram as comparable rows: notes by their words and place, lines by their ends' words. */
function readBack(model) {
  const minX = Math.min(...model.notes.map((n) => n.x))
  const minY = Math.min(...model.notes.map((n) => n.y))
  const byKey = new Map(model.notes.map((n) => [String(n.key), n]))
  const notes = model.notes
    .map((n) => ({ text: n.text, x: Math.round(n.x - minX), y: Math.round(n.y - minY), width: Math.round(n.width), height: Math.round(n.height), shape: n.shape, frame: Boolean(n.frame), link: n.link ?? null }))
    .sort((a, b) => a.y - b.y || a.x - b.x || a.text.localeCompare(b.text))
  const place = (n) => `${Math.round(n.x - minX)},${Math.round(n.y - minY)}`
  const lines = model.lines
    .map((l) => ({ from: place(byKey.get(String(l.from))), to: place(l.toPoint ?? byKey.get(String(l.to))), label: l.label || '', end: l.endArrow !== false, start: Boolean(l.startArrow), dash: l.dashed ? 'dashed' : l.dotted ? 'dotted' : 'solid' }))
    .sort((a, b) => `${a.from}>${a.to}>${a.label}`.localeCompare(`${b.from}>${b.to}>${b.label}`))
  return { notes, lines }
}

/** What the slate should read back as, from the same graph the writers start from. */
function expected(slate, format) {
  // (a draw.io file holds a line whose end stands on the open canvas, an Excalidraw file does not)
  const diagram = diagramOf(slate, { loose: format === 'drawio' })
  const kept = diagram.notes.filter((n) => !(format === 'excalidraw' && n.textOnly && !n.frame && !n.text))
  const minX = Math.min(...kept.map((n) => n.box.x))
  const minY = Math.min(...kept.map((n) => n.box.y))
  const byId = new Map(kept.map((n) => [n.id, n]))
  const notes = kept
    .map((n) => ({
      text: cleanText(n.text),
      x: n.box.x - minX,
      y: n.box.y - minY,
      width: format === 'excalidraw' && n.textOnly ? Math.max(n.box.width, 40) : n.box.width,
      height: format === 'excalidraw' && n.textOnly ? Math.max(n.box.height, 30) : n.box.height,
      shape: n.textOnly ? 'rectangle' : shapeBack(format, n.shape, n.frame),
      frame: format === 'drawio' && n.frame,
      // what the importer takes as a link (https, no quotes or brackets)
      link: safeLink(n.link) ?? null,
    }))
    .sort((a, b) => a.y - b.y || a.x - b.x || a.text.localeCompare(b.text))
  const place = (id) => `${byId.get(id).box.x - minX},${byId.get(id).box.y - minY}`
  const lines = [...diagram.lines.filter((l) => byId.has(l.from) && byId.has(l.to)), ...diagram.loose]
    .map((l) => ({ from: place(l.from), to: l.toPoint ? `${l.toPoint.x - minX},${l.toPoint.y - minY}` : place(l.to), label: cleanText(l.label), end: l.childArrow, start: l.parentArrow, dash: l.dashed ? 'dashed' : l.dotted ? 'dotted' : 'solid' }))
    .sort((a, b) => `${a.from}>${a.to}>${a.label}`.localeCompare(`${b.from}>${b.to}>${b.label}`))
  return { notes, lines }
}

const EXTENSION = { drawio: 'drawio', excalidraw: 'excalidraw' }
const writers = { drawio: slateToDrawio, excalidraw: slateToExcalidraw }

for (const name of SLATES) {
  for (const format of ['drawio', 'excalidraw']) {
    test(`writes ${name} as its golden .${EXTENSION[format]} file, and the importer reads it back as the same diagram`, () => {
      const slate = slateFile(name)
      const out = writers[format](slate)
      assert.equal(out.content, golden(`${name}.${EXTENSION[format]}`))
      // The same slate, the same bytes: a file kept in a repository changes only with the diagram.
      assert.equal(writers[format](structuredClone(slate)).content, out.content)
      const read = importFile({ fileName: `${name}.${EXTENSION[format]}`, bytes: Buffer.from(out.content) })
      assert.equal(read.format, format, 'the file is known by its name')
      assert.deepEqual(readBack(read.model), expected(slate, format))
      assert.deepEqual(read.model.warnings, [], 'the importer has nothing to leave out')
    })
  }
}

test('draw.io keeps fills, borders and font colors, and a link as the shape\'s link', () => {
  const slate = slateFile('basic')
  slate.nodes[2].options.link.data = 'https://example.com/pay?a=1&b=2'
  const read = readDiagram('drawio', Buffer.from(slateToDrawio(slate).content))
  const pay = read.notes.find((n) => n.text.startsWith('Charge #1'))
  assert.equal(pay.text, 'Charge #1 <b>now</b>; send `receipt`', 'markup in words stays words')
  assert.equal(pay.fill, '#d1f2d9')
  assert.equal(pay.stroke, '#2e7d32')
  assert.equal(pay.color, '#102010')
  assert.equal(pay.link, 'https://example.com/pay?a=1&b=2')
  assert.equal(read.notes.find((n) => n.text.startsWith('Card valid?')).text, 'Card valid?\n(Luhn & expiry)')
})

test('a note holding others is a draw.io container: its notes sit inside it, placed from its corner', () => {
  const { content } = slateToDrawio(slateFile('frames'))
  // Team A holds the inner squad, which holds the gateway; each child's place is from its holder.
  assert.match(content, /id="n-teamA" value="Team A \[platform\]" style="[^"]*container=1;[^"]*" vertex="1" parent="1"><mxGeometry x="40" y="40"/)
  assert.match(content, /id="n-inner" value="Inner squad" style="[^"]*container=1;[^"]*" vertex="1" parent="n-teamA"><mxGeometry x="20" y="200"/)
  assert.match(content, /id="n-a2" value="Gateway" style="[^"]*" vertex="1" parent="n-inner"><mxGeometry x="20" y="60"/)
  // Every container comes before what it holds.
  assert.ok(content.indexOf('id="n-teamA"') < content.indexOf('id="n-inner"'))
  assert.ok(content.indexOf('id="n-inner"') < content.indexOf('id="n-a2"'))
})

test('Excalidraw binds words to their shapes and arrows to both ends, both ways', () => {
  const scene = JSON.parse(slateToExcalidraw(slateFile('basic')).content)
  assert.equal(scene.type, 'excalidraw')
  const byId = new Map(scene.elements.map((el) => [el.id, el]))
  for (const el of scene.elements) {
    if (el.type === 'arrow') {
      for (const end of [el.startBinding, el.endBinding]) assert.ok(byId.get(end.elementId).boundElements.some((b) => b.id === el.id), 'each bound shape names its arrow')
      assert.deepEqual(el.points[0], [0, 0])
    }
    if (el.type === 'text' && el.containerId) assert.ok(byId.get(el.containerId).boundElements.some((b) => b.id === el.id), 'each container names its words')
  }
  const dashed = scene.elements.find((el) => el.type === 'arrow' && el.strokeStyle === 'dashed')
  assert.ok(dashed, 'a dashed line stays dashed')
  // Ids are unique, seeds are whole numbers Excalidraw takes.
  assert.equal(byId.size, scene.elements.length)
  for (const el of scene.elements) assert.ok(Number.isInteger(el.seed) && el.seed > 0)
})

test('dashed and dotted lines stay apart in both files (Mermaid has one broken style; these have two)', () => {
  const slate = {
    options: { name: 'Lines' },
    nodes: [
      { options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [{ id: 'a-b', parentId: 'a', childId: 'b', lineDash: 'dashed' }, { id: 'a-c', parentId: 'a', childId: 'c', lineDash: 'dotted' }] } },
      { options: { id: 'b', text: 'B', xPos: 300, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } },
      { options: { id: 'c', text: 'C', xPos: 300, yPos: 200, width: 100, height: 60 }, relationships: { associations: [] } },
    ],
  }
  for (const format of ['drawio', 'excalidraw']) {
    const out = writers[format](slate)
    assert.deepEqual(out.warnings, [], `${format}: nothing to say`)
    const model = readDiagram(format, Buffer.from(out.content))
    const to = (text) => model.lines.find((l) => model.notes.find((n) => String(n.key) === String(l.to)).text === text)
    assert.equal(to('B').dashed, true, `${format}: dashed`)
    assert.ok(!to('B').dotted)
    assert.equal(to('C').dotted, true, `${format}: dotted`)
    assert.ok(!to('C').dashed)
  }
})

test('a text-only note is text in both files, where it was and its size, and a line to it is kept', () => {
  const slate = {
    options: { name: 'Words' },
    nodes: [
      { options: { id: 'title', text: 'Release plan, Q1', opacity: 0, foregroundColor: '#334455', xPos: 0, yPos: 0, width: 300, height: 50 }, relationships: { associations: [{ id: 't-a', parentId: 'title', childId: 'a' }] } },
      { options: { id: 'a', text: 'Ship', xPos: 0, yPos: 200, width: 140, height: 70 }, relationships: { associations: [] } },
    ],
  }
  for (const format of ['drawio', 'excalidraw']) {
    const out = writers[format](slate)
    const read = readDiagram(format, Buffer.from(out.content))
    assert.deepEqual(readBack(read), expected(slate, format), format)
    const title = read.notes.find((n) => n.text === 'Release plan, Q1')
    assert.equal(title.textOnly, true, `${format}: text only`)
    assert.equal(title.color, '#334455', `${format}: its color`)
    assert.equal(read.lines.length, 1, `${format}: the line to it`)
  }
})

test('a note without a border gets none in either file (each tool draws its own dark one otherwise), and reads back without one', () => {
  const note = (id, options) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 160, height: 150, backgroundColor: '#fdeea6', borderColor: '#cccccc', ...options }, relationships: { associations: [] } })
  const slate = { options: { name: 'Borders' }, nodes: [note('none', { borderWidth: 0, borderOpacity: 0 }), note('hidden', { xPos: 300, borderWidth: 3, borderOpacity: 0 }), note('drawn', { xPos: 600, borderWidth: 3 }), note('older', { xPos: 900 })] }
  const cells = slateToDrawio(slate).content
  const strokeOf = (id) => /strokeColor=([^;]+);/.exec(new RegExp(`id="n-${id}"[^>]*style="([^"]*)"`).exec(cells)[1])?.[1]
  assert.deepEqual(['none', 'hidden', 'drawn', 'older'].map(strokeOf), ['none', 'none', '#cccccc', '#cccccc'])
  const scene = JSON.parse(slateToExcalidraw(slate).content)
  const shape = (id) => scene.elements.find((el) => el.id === `n-${id}`)
  assert.deepEqual(['none', 'hidden', 'drawn', 'older'].map((id) => shape(id).strokeColor), ['transparent', 'transparent', '#cccccc', '#cccccc'])
  assert.equal(shape('none').backgroundColor, '#fdeea6')
  for (const format of ['drawio', 'excalidraw']) {
    const read = readDiagram(format, Buffer.from(writers[format](slate).content))
    assert.deepEqual(read.notes.map((n) => Boolean(n.noBorder)), [true, true, false, false], format)
  }
})

test('any words survive: quotes, markup, entities, control characters, Unicode and line breaks', () => {
  const words = ['say "hi" & <wave/>', "it's &amp; ok", 'line one\nline two\n\nline four', 'tab\there\u0001\u0007', '東京 — Émile 🎉 ‮', '<script>alert(1)</script>', ']]>', '%3C &#xa; &lt;']
  const slate = {
    options: { name: '<Odd> "name" & co' },
    nodes: words.map((text, k) => ({ options: { id: `w${k}`, text, xPos: k * 200, yPos: 0, width: 180, height: 80 }, relationships: { associations: k ? [] : [{ id: 'l', parentId: 'w0', childId: 'w1', label: words[1] }] } })),
  }
  for (const format of ['drawio', 'excalidraw']) {
    const model = readDiagram(format, Buffer.from(writers[format](slate).content))
    const texts = model.notes.map((n) => n.text).sort()
    assert.deepEqual(texts, words.map((w) => cleanText(w.trim())).sort(), format)
    assert.equal(model.lines[0].label, cleanText(words[1]), `${format}: a line's words`)
  }
})

test('a file brought in from draw.io or Excalidraw and written out again keeps its structure', () => {
  for (const [file, format] of [['order-flow.drawio', 'drawio'], ['release-board.excalidraw', 'excalidraw']]) {
    const first = importFile({ fileName: file, bytes: importFixture(file) })
    let slate = { shareId: 'again', options: { name: 'Again' }, nodes: [] }
    for (const plan of first.drawn.plans) slate = applyPlanToJSON(slate, plan, { userMessage: 'Import a diagram', requireMatches: true }).slate
    const again = readDiagram(format, Buffer.from(writers[format](slate).content))
    const words = (model) => model.notes.map((n) => n.text).filter(Boolean).sort()
    assert.deepEqual(words(again), words(first.model), `${file}: every note's words`)
    const ends = (model) => {
      const text = new Map(model.notes.map((n) => [String(n.key), n.text]))
      return model.lines.map((l) => `${text.get(String(l.from))} -> ${text.get(String(l.to))} [${l.label || ''}]`).sort()
    }
    assert.deepEqual(ends(again), ends(first.model), `${file}: every line`)
  }
})

test('slateToDiagram names each format\'s file kind, writes Mermaid too, and refuses an empty slate or another format', () => {
  assert.deepEqual(DIAGRAM_FORMATS, ['drawio', 'excalidraw', 'mermaid'])
  const slate = slateFile('basic')
  const drawio = slateToDiagram(slate, 'drawio')
  assert.equal(drawio.extension, 'drawio')
  assert.equal(drawio.mimeType, 'application/vnd.jgraph.mxfile')
  assert.equal(drawio.notes, 6)
  assert.equal(drawio.lines, 7, 'the one with an end on the open canvas too')
  const mermaid = slateToDiagram(slate, 'mermaid')
  assert.equal(mermaid.extension, 'mmd')
  assert.match(mermaid.content, /\nflowchart LR\n/)
  assert.equal(importFile({ fileName: 'x.mmd', bytes: Buffer.from(mermaid.content) }).format, 'mermaid')
  assert.throws(() => slateToDiagram({ options: {}, nodes: [] }, 'drawio'), (e) => e instanceof DiagramExportError && e.code === 'diagram_empty')
  assert.throws(() => slateToDiagram(slate, 'vsdx'), (e) => e instanceof DiagramExportError && e.code === 'bad_format' && e.status === 400)
})

test('what a file cannot hold is said: a line with a loose end, a picture, a shape Excalidraw does not have', () => {
  const slate = slateFile('basic')
  slate.nodes[0].options.image = 'https://example.com/a.png'
  assert.ok(slateToExcalidraw(slate).warnings.includes('1 line with an end on the open canvas is left out: a line in this file joins two shapes.'))
  assert.deepEqual(slateToDrawio(slate).warnings, [
    '1 note holds a picture: it is written as a box with its words, without the picture.',
  ])
  assert.match(slateToExcalidraw(slate).warnings.at(-1), /^Excalidraw draws rectangles, ellipses and diamonds: 2 notes in other shapes are written as rectangles\.$/)
})

test('a drawing or a picture with no words has no place in these files: said once, and a slate of nothing else says what to save', () => {
  const art = { options: { id: 'sun', xPos: 0, yPos: 0, width: 80, height: 80, svgContent: '<svg xmlns="http://www.w3.org/2000/svg"/>' } }
  const photo = { options: { id: 'hall', xPos: 200, yPos: 0, width: 80, height: 80, image: 'https://example.com/hall.jpg' } }
  const words = { options: { id: 'a', text: 'Book the hall', xPos: 400, yPos: 0, width: 200, height: 80 } }
  const blank = { options: { id: 'b', text: '', xPos: 700, yPos: 0, width: 200, height: 80 } }
  for (const format of ['drawio', 'excalidraw']) {
    const says = (...nodes) => { try { return slateToDiagram({ nodes }, format).warnings } catch (error) { assert.ok(error instanceof DiagramExportError); return [error.code, Boolean(error.pictures), error.message] } }
    assert.deepEqual(says(words, art), ['1 drawing or picture without words is left out: save the slate as an SVG or a PNG to keep it.'])
    assert.deepEqual(says(words, art, photo), ['2 drawings or pictures without words are left out: save the slate as an SVG or a PNG to keep them.'])
    assert.deepEqual(says(words, blank), [])
    assert.deepEqual(says(art).slice(0, 2), ['diagram_empty', true])
    assert.match(says(art)[2], format === 'drawio' ? /^draw\.io files hold notes and lines/ : /^Excalidraw files hold notes and lines/)
    assert.deepEqual(says(blank).slice(0, 2), ['diagram_empty', false])
  }
})

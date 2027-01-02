// A slate as a draw.io (diagrams.net) file: one page, each note a shape where it is on the slate
// with its size, shape, fill, border and font colors and its link; a note holding others a container
// they sit in (they move with it in draw.io); each line an edge with its words, arrow ends and dashed
// or dotted style. The same slate writes the same file, byte for byte, so a repository's diff shows
// only what changed. Slatebox's own draw.io import (server/diagram-import/readers/drawio.mjs) reads
// it back as the same diagram (scripts/diagram-export.test.mjs). Pure: no Meteor, no DOM.
import { diagramOf, framesFirst } from './graph.mjs'

// The slate's shapes as draw.io styles (the reader's drawioShape, the other way round).
const SHAPES = {
  rectangle: 'rounded=0;',
  roundedrectangle: 'rounded=1;',
  ellipse: 'ellipse;',
  circle: 'ellipse;aspect=fixed;',
  diamond: 'rhombus;',
  triangle: 'triangle;',
  hexagon: 'shape=hexagon;perimeter=hexagonPerimeter2;fixedSize=1;',
  parallelogram: 'shape=parallelogram;perimeter=parallelogramPerimeter;fixedSize=1;',
  trapezium: 'shape=trapezoid;perimeter=trapezoidPerimeter;fixedSize=1;',
  rarrow: 'shape=singleArrow;',
  larrow: 'shape=singleArrow;direction=west;',
  star: 'shape=mxgraph.basic.star;',
  cylinder: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1;size=12;',
  cloud: 'ellipse;shape=cloud;',
  pentagon: 'shape=mxgraph.basic.pentagon;',
  octagon: 'shape=mxgraph.basic.octagon2;',
}

// XML 1.0 has no place for most control characters, even escaped.
const XML_INVALID = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g
const attr = (value) =>
  String(value ?? '')
    .replace(XML_INVALID, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#xa;')
    .replace(/\r/g, '')
    .replace(/\t/g, '&#x9;')
// A label is HTML (html=1, so draw.io wraps it in its shape): its words escaped, its lines <br>.
const html = (text) => String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r\n?/g, '\n').replace(/\n/g, '<br>')
const cellId = (id) => `n-${id}`

function noteStyle(note) {
  if (note.textOnly && !note.frame) return `text;html=1;whiteSpace=wrap;align=center;verticalAlign=middle;fillColor=none;strokeColor=none;${note.look.color ? `fontColor=${note.look.color};` : ''}`
  const parts = [SHAPES[note.shape] || SHAPES.rectangle, 'whiteSpace=wrap;html=1;']
  if (note.look.fill) parts.push(`fillColor=${note.look.fill};`)
  // (with no strokeColor at all draw.io draws its own dark line)
  if (note.noBorder) parts.push('strokeColor=none;')
  else if (note.look.stroke) parts.push(`strokeColor=${note.look.stroke};`)
  if (note.look.color) parts.push(`fontColor=${note.look.color};`)
  // A note that holds others: its words at the top, out from under what it holds.
  if (note.frame) parts.push('container=1;collapsible=0;verticalAlign=top;')
  return parts.join('')
}

function edgeStyle(line) {
  const parts = ['edgeStyle=orthogonalEdgeStyle;rounded=0;orthogonalLoop=1;jettySize=auto;html=1;']
  parts.push(`endArrow=${line.childArrow ? 'classic' : 'none'};`)
  parts.push(`startArrow=${line.parentArrow ? 'classic' : 'none'};`)
  if (line.dashed) parts.push('dashed=1;')
  else if (line.dotted) parts.push('dashed=1;dashPattern=1 2;')
  if (line.thick) parts.push('strokeWidth=4;')
  if (line.hidden) parts.push('strokeColor=none;')
  return parts.join('')
}

/** The slate as a .drawio file: { content, notes, lines, warnings }. */
export function slateToDrawio(slate, { shareId = slate?.shareId } = {}) {
  const diagram = diagramOf(slate, { loose: true })
  const lines = [...diagram.lines, ...diagram.loose]
  const byId = new Map(diagram.notes.map((n) => [n.id, n]))
  const cells = ['<mxCell id="0" />', '<mxCell id="1" parent="0" />']
  for (const note of framesFirst(diagram.notes)) {
    const holder = diagram.parent.has(note.id) ? byId.get(diagram.parent.get(note.id)) : null
    // Inside a container, a shape's place is from the container's top left.
    const x = holder ? note.box.x - holder.box.x : note.box.x
    const y = holder ? note.box.y - holder.box.y : note.box.y
    const parent = holder ? cellId(holder.id) : '1'
    const geometry = `<mxGeometry x="${x}" y="${y}" width="${note.box.width}" height="${note.box.height}" as="geometry" />`
    const style = attr(noteStyle(note))
    if (note.link) {
      cells.push(`<UserObject label="${attr(html(note.text))}" link="${attr(note.link)}" id="${attr(cellId(note.id))}"><mxCell style="${style}" vertex="1" parent="${attr(parent)}">${geometry}</mxCell></UserObject>`)
    } else {
      cells.push(`<mxCell id="${attr(cellId(note.id))}" value="${attr(html(note.text))}" style="${style}" vertex="1" parent="${attr(parent)}">${geometry}</mxCell>`)
    }
  }
  lines.forEach((line, k) => {
    const end = line.toPoint ? '' : ` target="${attr(cellId(line.to))}"`
    const geometry = line.toPoint ? `<mxGeometry relative="1" as="geometry"><mxPoint x="${line.toPoint.x}" y="${line.toPoint.y}" as="targetPoint" /></mxGeometry>` : '<mxGeometry relative="1" as="geometry" />'
    cells.push(
      `<mxCell id="e-${k + 1}" value="${attr(html(line.label))}" style="${attr(edgeStyle(line))}" edge="1" parent="1" source="${attr(cellId(line.from))}"${end}>${geometry}</mxCell>`
    )
  })
  const name = diagram.name || 'Slate'
  const content = [
    '<mxfile host="Slatebox" type="device">',
    `  <diagram id="${attr(String(shareId || 'slate').slice(0, 80))}" name="${attr(name.slice(0, 200))}">`,
    '    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">',
    '      <root>',
    ...cells.map((cell) => `        ${cell}`),
    '      </root>',
    '    </mxGraphModel>',
    '  </diagram>',
    '</mxfile>',
    '',
  ].join('\n')
  return { content, notes: diagram.notes.length, lines: lines.length, warnings: diagram.warnings, pictures: diagram.pictures }
}

// Save to Canva carries a slate's lines (owner bug 2026-12-04: in the Canva walkthrough a slate arrived
// in Canva with its notes but none of the lines between them). The design Canva imports is the
// editable PowerPoint file slates.saveToCanva makes (canvaFileOf); it now draws every line between two
// notes on the path the canvas draws it (curved, elbow or straight, slateboxjs/lines), with its
// arrowheads, label, color, width, dash and opacity, under the notes as the canvas paints them.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/canva-export-lines.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { canvaFileOf } from '../web/app/server/actions/slate-canva.mjs'
import { slateToEditablePptx } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { lineGeometry } from '../web/app/server/common/slate-export-svg.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'

const PX = 9525
const unzip = (bytes) => {
  const parts = new Map()
  for (const [name, open] of readZip(Buffer.from(bytes))) parts.set(name, /\.(xml|rels)$/.test(name) ? open().toString('utf8') : open())
  return parts
}

/** Well-formed XML: every tag closes in order, attributes are quoted, no stray < or &. */
function wellFormed(xml) {
  const body = xml.replace(/^<\?xml[^>]*\?>\s*/, '')
  const stack = []
  const tag = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/gy
  let m
  let end = 0
  while ((m = tag.exec(body))) {
    end = tag.lastIndex
    if (m[5] !== undefined) continue
    if (m[1]) assert.equal(stack.pop(), m[2], `</${m[2]}> closes the wrong tag`)
    else if (!m[4]) stack.push(m[2])
  }
  assert.equal(end, body.length, `unreadable at ${end}: ${body.slice(end, end + 60)}`)
  assert.deepEqual(stack, [])
}

const note = (id, text, x, y, associations = []) => ({ options: { id, text, xPos: x, yPos: y, width: 160, height: 80, backgroundColor: '#fef3c7' }, relationships: { associations } })

// A slate with notes and every kind of line: curved (the default and "bezier"), elbow
// ("orthogonal"), straight (lineType and the older isStraightLine), with labels, colors, a dash,
// a width, an opacity and arrowheads at either end. A line is kept on both its notes, as the canvas
// keeps it; it is one line.
const L = {
  curved: { id: 'l-curved', parentId: 'a', childId: 'b' },
  elbow: { id: 'l-elbow', parentId: 'a', childId: 'c', lineType: 'orthogonal', lineColor: '#e11d48', label: 'Yes' },
  straight: { id: 'l-straight', parentId: 'a', childId: 'd', lineType: 'straight', lineDash: 'dashed', lineWidth: 4, showParentArrow: true },
  bezier: { id: 'l-bezier', parentId: 'b', childId: 'e', lineType: 'bezier', lineColor: 'rgb(37, 99, 235)', lineOpacity: 0.5, label: 'Then & after' },
  legacyStraight: { id: 'l-legacy', parentId: 'e', childId: 'd', isStraightLine: true, showChildArrow: false, lineDash: 'dotted' },
}
const fixture = () => ({
  shareId: 'lines1',
  options: { name: 'Release flow' },
  nodes: [
    note('a', 'Plan', 0, 0, [L.curved, L.elbow, L.straight]),
    note('b', 'Build', 420, 0, [L.curved, L.bezier]),
    note('c', 'Ship', 420, 320, [L.elbow]),
    note('d', 'Review', 0, 320, [L.straight, L.legacyStraight]),
    note('e', 'Retro', 840, 160, [L.bezier, L.legacyStraight]),
  ],
})
const NAMES = { a: 'Plan', b: 'Build', c: 'Ship', d: 'Review', e: 'Retro' }
const ALL = Object.values(L)

/** Each line group in the slide by its name ("Line Plan to Build"), with its parts. */
function lineGroups(slide) {
  const groups = new Map()
  for (const m of slide.matchAll(/<p:grpSp><p:nvGrpSpPr><p:cNvPr id="\d+" name="Line ([^"]+)"[^>]*\/>[\s\S]*?<\/p:grpSp>/g)) {
    const xml = m[0]
    const shapes = [...xml.matchAll(/<p:sp>[\s\S]*?<\/p:sp>/g)].map((s) => s[0])
    groups.set(m[1], {
      xml,
      index: m.index,
      stroke: shapes.find((s) => /name="Line /.test(s)),
      arrows: shapes.filter((s) => /name="Arrowhead /.test(s)),
      label: shapes.find((s) => /name="Line label /.test(s)),
    })
  }
  return groups
}

async function canvaSlide(slate = fixture()) {
  const { made, what } = await canvaFileOf({ userId: 'owner' }, { latestPresentation: async () => null }, slate, 'design', Date.now() + 30000)
  assert.equal(what, 'slate')
  assert.equal(made.mimeType, 'application/vnd.openxmlformats-officedocument.presentationml.presentation')
  const slide = unzip(made.bytes).get('ppt/slides/slide1.xml')
  wellFormed(slide)
  return { made, slide }
}

test('the file Save to Canva sends carries every line of a slate with notes and lines', async () => {
  const { made, slide } = await canvaSlide()
  const groups = lineGroups(slide)
  assert.equal(groups.size, ALL.length, `one group per line: ${[...groups.keys()].join(', ')}`)
  for (const line of ALL) assert.ok(groups.has(`${NAMES[line.parentId]} to ${NAMES[line.childId]}`), `line ${line.id} is in the file`)
  assert.ok(!made.warnings.some((w) => /lines/i.test(w)), `no line left out: ${made.warnings.join(' | ')}`)
  // Every note is still a shape with its words.
  for (const word of Object.values(NAMES)) assert.match(slide, new RegExp(`<a:t>${word}</a:t>`))
})

test('curved, elbow and straight lines keep their shape: an open path the way the canvas routes it', async () => {
  const groups = lineGroups((await canvaSlide()).slide)
  for (const [, g] of groups) {
    assert.match(g.stroke, /<a:path w="\d+" h="\d+" fill="none">/, 'a line is an open path, never a filled shape')
    assert.match(g.stroke, /<a:noFill\/><a:ln w="\d+" cap="rnd">/)
  }
  const curved = groups.get('Plan to Build').stroke
  assert.match(curved, /<a:cubicBezTo>/, 'a curved line is a curve')
  const bezier = groups.get('Build to Retro').stroke
  assert.match(bezier, /<a:cubicBezTo>/, 'a bezier line is a curve')
  const elbow = groups.get('Plan to Ship').stroke
  assert.doesNotMatch(elbow, /<a:cubicBezTo>/, 'an elbow line has straight runs')
  assert.ok((elbow.match(/<a:lnTo>/g) || []).length >= 2, 'an elbow line turns at least once')
  const straight = groups.get('Plan to Review').stroke
  assert.doesNotMatch(straight, /<a:cubicBezTo>/, 'a straight line is straight')
  assert.equal((straight.match(/<a:lnTo>/g) || []).length, 1, 'a straight line is one straight run')
  // Every point of a straight line lies on it (the older isStraightLine is drawn as the canvas draws it).
  for (const name of ['Plan to Review', 'Retro to Review']) {
    const pts = [...groups.get(name).stroke.matchAll(/<a:pt x="(-?\d+)" y="(-?\d+)"\/>/g)].map((m) => [Number(m[1]), Number(m[2])])
    const [x0, y0] = pts[0]
    const [x1, y1] = pts[pts.length - 1]
    const length = Math.hypot(x1 - x0, y1 - y0)
    for (const [x, y] of pts) assert.ok(Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / length < PX, `${name}: a point off the straight line`)
  }
})

test('arrowheads, labels, colors, widths, dashes and opacity come through', async () => {
  const groups = lineGroups((await canvaSlide()).slide)
  // Arrowheads as filled triangles in the line's color: the child end by default, the parent end when asked, none when turned off.
  assert.equal(groups.get('Plan to Build').arrows.length, 1)
  assert.equal(groups.get('Plan to Ship').arrows.length, 1)
  assert.equal(groups.get('Plan to Review').arrows.length, 2, 'both ends')
  assert.equal(groups.get('Retro to Review').arrows.length, 0, 'showChildArrow false: no arrowhead')
  for (const [, g] of groups) for (const a of g.arrows) {
    assert.match(a, /<a:moveTo>.*<a:lnTo>.*<a:lnTo>.*<a:close\/>/s, 'a triangle')
    assert.match(a, /<\/a:custGeom><a:solidFill>/, 'filled')
  }
  // Colors: the canvas's own for a line that has none (#666666, slateboxjs Relationship), a hex, an rgb() with the line's opacity.
  assert.match(groups.get('Plan to Build').stroke, /<a:ln w="\d+" cap="rnd"><a:solidFill><a:srgbClr val="666666"\/>/)
  const elbow = groups.get('Plan to Ship')
  assert.match(elbow.stroke, /<a:srgbClr val="E11D48"\/>/)
  assert.match(elbow.arrows[0], /<a:srgbClr val="E11D48"\/>/, 'the arrowhead takes the line color')
  const faded = groups.get('Build to Retro')
  assert.match(faded.stroke, /<a:srgbClr val="2563EB"><a:alpha val="50000"\/><\/a:srgbClr>/)
  // Width (canvas units to EMU) and dash.
  const straight = groups.get('Plan to Review').stroke
  assert.match(straight, new RegExp(`<a:ln w="${4 * PX}" cap="rnd">`))
  assert.match(straight, /<a:prstDash val="dash"\/>/)
  assert.match(groups.get('Retro to Review').stroke, /<a:prstDash val="sysDot"\/>/)
  assert.match(groups.get('Plan to Build').stroke, new RegExp(`<a:ln w="${3 * PX}" cap="rnd">`), 'the canvas default width')
  // Labels: real text on the canvas's chip, escaped, and named on the group.
  assert.match(elbow.label, /<a:t>Yes<\/a:t>/)
  assert.match(elbow.xml, /descr="Yes"/)
  assert.match(faded.label, /<a:t>Then &amp; after<\/a:t>/)
  assert.equal(groups.get('Plan to Build').label, undefined, 'no label, no chip')
})

test('lines are painted under the notes, as the canvas paints them', async () => {
  const { slide } = await canvaSlide()
  // (a note's shape is named by its words, as PowerPoint's Selection pane lists it)
  const firstNote = slide.indexOf('name="Plan"')
  assert.ok(firstNote > 0)
  for (const [, g] of lineGroups(slide)) assert.ok(g.index < firstNote, 'a line sits under the notes')
})

test('lines without the canvas layout still come through on the simple path, and nothing outside the frame is drawn', () => {
  const picture = {
    nodes: [{ id: 'a', x: 0, y: 0, w: 100, h: 50 }, { id: 'b', x: 300, y: 0, w: 100, h: 50 }, { id: 'c', x: 0, y: 200, w: 100, h: 50 }],
    lines: [
      { id: 's', from: 'a', to: 'b', straight: true, arrowEnd: true, label: 'go', path: null },
      { id: 'c', from: 'a', to: 'c', straight: false, arrowEnd: true, arrowStart: true, path: null },
      { id: 'gone', from: 'a', to: 'nowhere', path: null },
    ],
  }
  const lines = lineGeometry(picture)
  assert.deepEqual(lines.map((l) => l.id), ['s', 'c'], 'a line to a missing note is left out')
  assert.match(lines[0].d, /^M100,25 L300,25$/)
  assert.match(lines[1].d, /^M[\d.]+,[\d.]+ C/)
  assert.ok(lines[0].end && !lines[0].start && lines[1].start && lines[1].end)
  assert.deepEqual(lines[0].labelAt, { x: 200, y: 25 })
  const slate = { options: { name: 'x' }, nodes: picture.nodes.map((n) => ({ options: { id: n.id, text: n.id, xPos: n.x, yPos: n.y, width: n.w, height: n.h } })) }
  const all = slateToEditablePptx(slate, { frame: { x: -20, y: -20, width: 440, height: 300 }, lines })
  assert.equal(all.lines, 2)
  const slide = unzip(all.bytes).get('ppt/slides/slide1.xml')
  wellFormed(slide)
  assert.match(slide, /<a:t>go<\/a:t>/)
  // A frame round the bottom note only: the top line runs outside it and is not drawn.
  const part = slateToEditablePptx(slate, { frame: { x: -10, y: 120, width: 140, height: 150 }, lines })
  assert.equal(part.lines, 1)
  // An unreadable path is said, not a crash.
  const bad = slateToEditablePptx(slate, { frame: { x: -20, y: -20, width: 440, height: 300 }, lines: [{ id: 'x', from: 'a', to: 'b', d: 'nonsense' }] })
  assert.equal(bad.lines, 0)
  assert.ok(bad.warnings.includes('Some lines could not be drawn and are left out.'))
})

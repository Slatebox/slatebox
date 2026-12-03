// routed-paths.mjs: lines read as drawn. The counts on plain data (the page's reading is collectRouted).
import test from 'node:test'
import assert from 'node:assert/strict'
import { routedReport, segmentThroughBox } from './routed-paths.mjs'

const box = (id, x, y, width = 100, height = 60, text = id) => ({ id, x, y, width, height, text })
const poly = (...xy) => xy.map(([x, y]) => ({ x, y }))

test('segmentThroughBox: through the inside counts; along an edge, short of it or past it does not', () => {
  const b = box('b', 100, 100)
  assert.equal(segmentThroughBox({ x: 0, y: 130 }, { x: 300, y: 130 }, b), true)
  assert.equal(segmentThroughBox({ x: 150, y: 0 }, { x: 150, y: 300 }, b), true)
  assert.equal(segmentThroughBox({ x: 0, y: 100 }, { x: 300, y: 100 }, b), false, 'along the top edge')
  assert.equal(segmentThroughBox({ x: 0, y: 101 }, { x: 300, y: 101 }, b), false, 'inside the inset')
  assert.equal(segmentThroughBox({ x: 0, y: 130 }, { x: 90, y: 130 }, b), false, 'stops short')
  assert.equal(segmentThroughBox({ x: 0, y: 0 }, { x: 300, y: 50 }, b), false, 'passes above')
  assert.equal(segmentThroughBox({ x: 0, y: 90 }, { x: 300, y: 180 }, b), true, 'a diagonal cutting a corner region')
})

test('routedReport: a routed line that goes around a box is clean; one that cuts it is counted', () => {
  // A at left, C at right, B between them; the centre-to-centre segment A→C cuts B (the old metric's count)
  const boxes = [box('A', 0, 100), box('B', 200, 100), box('C', 400, 100)]
  const around = { id: 'l1', source: 'A', target: 'C', commands: 6, lineType: 'orthogonal', points: poly([50, 100], [50, 60], [450, 60], [450, 100]) }
  const through = { id: 'l2', source: 'A', target: 'C', commands: 6, lineType: 'orthogonal', points: poly([100, 120], [250, 120], [400, 120]) }
  const clean = routedReport({ lines: [around], boxes })
  assert.equal(clean.lineThroughBox, 0)
  assert.equal(clean.endsOff, 0)
  const bad = routedReport({ lines: [through], boxes })
  assert.equal(bad.lineThroughBox, 1)
  assert.deepEqual(bad.details.lineThroughBox[0], { line: 'l2', box: 'B', boxText: 'B', lineType: 'orthogonal' })
})

test('routedReport: a straight line is a fallback, kept apart; a line\'s own ends, frames around them and pictures in them never count', () => {
  const boxes = [box('A', 0, 100), box('B', 200, 100), box('C', 400, 100), box('frame', -20, 80, 560, 120), box('icon', 10, 110, 20, 20)]
  const straight = { id: 's', source: 'A', target: 'C', commands: 2, lineType: 'straight', points: poly([100, 130], [400, 130]) }
  const r = routedReport({ lines: [straight], boxes })
  assert.equal(r.lineThroughBox, 0)
  assert.equal(r.fallbackThroughBox, 1)
  assert.equal(r.details.fallbackThroughBox[0].box, 'B')
})

test('routedReport: a line whose ends are not on its notes is reported (the reading is off)', () => {
  const boxes = [box('A', 0, 0), box('C', 400, 0)]
  const off = { id: 'x', source: 'A', target: 'C', commands: 4, points: poly([150, 30], [350, 30]) }
  assert.equal(routedReport({ lines: [off], boxes }).endsOff, 1)
  const reversed = { id: 'y', source: 'A', target: 'C', commands: 4, points: poly([400, 30], [100, 30]) }
  assert.equal(routedReport({ lines: [reversed], boxes }).endsOff, 0, 'drawn either way round')
})

test('routedReport: labels over notes, over line ends and over each other', () => {
  const boxes = [box('A', 0, 0), box('C', 400, 0), box('B', 200, 200)]
  const line = { id: 'l', source: 'A', target: 'C', commands: 4, points: poly([100, 30], [400, 30]) }
  const ok = { lineId: 'l', text: 'reads', x: 220, y: 20, width: 40, height: 18 }
  const onBox = { lineId: 'l', text: 'over B', x: 210, y: 210, width: 40, height: 18 }
  const onPort = { lineId: 'l', text: 'at the end', x: 102, y: 22, width: 40, height: 18 }
  const twin = { lineId: 'l', text: 'twin', x: 230, y: 25, width: 40, height: 18 }
  const r = routedReport({ lines: [line], boxes, labels: [ok, onBox, onPort, twin] })
  assert.equal(r.labelOverBox, 1)
  assert.equal(r.details.labelOverBox[0].box, 'B')
  assert.equal(r.labelOverPort, 1)
  assert.equal(r.details.labelOverPort[0].label, 'at the end')
  assert.equal(r.labelOverLabel, 1)
})

test('routedReport: a curve through a note is a line through it, never a fallback (its path is M, C: two commands too)', () => {
  // the real engine's curved A→C through B on TEST, 2026-12-03 (scale 1)
  const boxes = [box('A', 0, 100, 220, 120), box('B', 400, 100, 220, 120), box('C', 800, 100, 220, 120)]
  const pts = poly([220, 160], [500, 160], [785, 160])
  const curved = { id: 'c', source: 'A', target: 'C', commands: 2, lineType: 'curved', d: 'M220 160C321.5 160 683.5 160 785 160 ', points: pts }
  const r = routedReport({ lines: [curved], boxes })
  assert.equal(r.lineThroughBox, 1)
  assert.equal(r.fallbackThroughBox, 0)
  // the same drawn as one straight segment, its type unread: the router's fallback
  const flat = { ...curved, lineType: null, d: 'M220 160L785 160 ' }
  assert.deepEqual([routedReport({ lines: [flat], boxes }).lineThroughBox, routedReport({ lines: [flat], boxes }).fallbackThroughBox], [0, 1])
  // an orthogonal path of elbows that cuts B is a line through it
  const elbows = { ...curved, lineType: 'orthogonal', d: 'M220 160L500 160L500 170L785 170 ', commands: 4 }
  assert.equal(routedReport({ lines: [elbows], boxes }).lineThroughBox, 1)
})

test('routedReport: a line ending an arrowhead short of its note is on it (24 slate units, at the reading\'s scale)', () => {
  const boxes = [box('A', 0, 0), box('C', 400, 0)]
  const short = { id: 'x', source: 'A', target: 'C', commands: 4, points: poly([100, 30], [380, 30]) }
  assert.equal(routedReport({ lines: [short], boxes, scale: 1 }).endsOff, 0)
  assert.equal(routedReport({ lines: [short], boxes, scale: 0.5 }).endsOff, 1, 'zoomed out, 20px is more than an arrowhead')
})

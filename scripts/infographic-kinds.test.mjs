// Infographic section kinds (A1): exact geometry (bar lengths, ring sweeps, segment widths, funnel
// widths, even timeline spacing), every outline one the engine takes, and parts inside their box.
import { ringShare } from '../web/app/imports/api/common/infographics/components/ring.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { prepareShape } from 'slateboxjs/shapes'
import { KINDS } from '../web/app/imports/api/common/infographics/components/index.mjs'
import { FALLBACK_STYLES } from '../web/app/imports/api/common/infographics/components/fallback-styles.mjs'
import { arcBand, annulusPath, polar } from '../web/app/imports/api/common/infographics/components/geometry.mjs'
import { lineWidth } from '../web/app/imports/api/common/infographics/components/text.mjs'
import { FULL_SUPPORT, BASE_SUPPORT } from '../web/app/imports/api/common/infographics/compile.mjs'
import { factMap } from '../web/app/imports/api/common/infographics/model.mjs'
import { BILL, COMPARE, REMOTE_WORK } from './infographic-compile-fixtures.mjs'

const theme = FALLBACK_STYLES.editorial
function ctxFor(content, support = FULL_SUPPORT, extra = {}) {
  return {
    theme, facts: factMap(content), frame: { w: 1080, h: 1350 }, support, scale: 1, statScale: 1, minText: 11,
    measureLine: lineWidth, icons: {}, scenes: {}, sectionIndex: 0, emphasis: 'normal', cardFill: '#FFFFFF',
    ink: theme.colors.ink, inkMuted: theme.colors.inkMuted, anchorOnCard: theme.colors.anchor, onAnchorCard: theme.colors.onAnchor,
    accent: theme.colors.accents[0], accentText: (c) => c, track: '#E8E4DD', ...extra,
  }
}
const section = (content, id) => content.sections.find((s) => s.id === id)
const BOX = { x: 100, y: 200, w: 600, h: 0 }
const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≈ ${b}`)

test('the registry has every data kind and every chrome kind', () => {
  assert.deepEqual(Object.keys(KINDS).sort(), ['bar', 'callout', 'comparison', 'footer', 'funnel', 'hero', 'legend', 'process', 'ring', 'segmented', 'stat', 'timeline', 'title'])
  for (const kind of Object.values(KINDS)) {
    for (const key of ['check', 'measure', 'layout', 'bindings', 'writeBack', 'present']) assert.equal(typeof kind[key], 'function', `${kind.kind}.${key}`)
  }
})

test('bar: each bar is exactly as long as its value is of the axis maximum', () => {
  const s = section(REMOTE_WORK, 'meetings')
  const parts = KINDS.bar.layout(s.data, BOX, ctxFor(REMOTE_WORK))
  const bars = parts.filter((p) => p.slot === 'bar')
  assert.equal(bars.length, 2)
  near(bars[0].geom.length, 600)
  near(bars[1].geom.length, (8.6 / 11.2) * 600)
  for (const b of bars) {
    near(b.note.width, b.geom.length)
    near(b.geom.length / b.geom.track, b.geom.value / b.geom.max, 1e-9)
  }
  // An axis maximum fact sets the scale; vertical bars measure up from the baseline.
  const c = structuredClone(REMOTE_WORK)
  c.facts.push({ id: 'f-max', text: 'Axis', value: 16, display: '16 h', source: { kind: 'person', ref: 'me' }, status: 'sourced' })
  const v = { ...section(c, 'meetings').data, max: { fact: 'f-max' }, orientation: 'vertical' }
  const vbars = KINDS.bar.layout(v, BOX, ctxFor(c)).filter((p) => p.slot === 'bar')
  near(vbars[0].geom.length / vbars[0].geom.track, 11.2 / 16, 1e-9)
  near(vbars[0].note.height, vbars[0].geom.length)
  near(vbars[0].note.y + vbars[0].note.height, vbars[1].note.y + vbars[1].note.height)
})

test('ring: a percentage is its own share, whatever total is named beside it', () => {
  const facts = (...list) => ({ facts: new Map(list.map((fact) => [fact.id, fact])) })
  const a = { id: 'a', value: 75, unit: '%', display: '75%' }, ref = { fact: 'a' }
  assert.equal(ringShare({ value: ref }, facts(a)), 0.75)
  assert.equal(ringShare({ value: ref, of: ref }, facts(a)), 0.75, '75% of itself is no full ring')
  assert.equal(ringShare({ value: ref, of: { fact: 'b' } }, facts(a, { id: 'b', value: 100, unit: '%', display: '100%' })), 0.75)
  assert.equal(ringShare({ value: ref, of: { fact: 'b' } }, facts(a, { id: 'b', value: 75, unit: 'Gt', display: '75 Gt' })), 0.75)
  assert.equal(ringShare({ value: ref }, facts({ ...a, value: 0.75, unit: '' })), 0.75, 'kept as 0.75')
  assert.equal(ringShare({ value: ref }, facts({ ...a, value: 0.5, display: '0.5%' })), 0.005, 'half a percent')
  assert.equal(ringShare({ value: ref }, facts({ ...a, value: 1, display: '1%' })), 0.01)
  const apples = { id: 'a', value: 30, unit: '', display: '30' }
  assert.equal(ringShare({ value: ref, of: { fact: 'b' } }, facts(apples, { id: 'b', value: 120, unit: '', display: '120' })), 0.25)
  for (const [value, display, share] of [[1, '100%', 1], [0.75, '~75%', 0.75], [0.755, 'about 75.5%', 0.755], [0.375, '37,5 %', 0.375], [75, '75 percent', 0.75], [75, '75 Prozent', 0.75], [75, '75 por ciento', 0.75], [75, '75 pour cent', 0.75], [75, '75% of adults', 0.75]])
    assert.equal(ringShare({ value: ref, of: ref }, facts({ id: 'a', value, unit: '', display })), share, display)
  assert.equal(ringShare({ value: ref, of: { fact: 'b' } }, facts({ id: 'a', value: 3, unit: '', display: '3 (75%)' }, { id: 'b', value: 4, unit: '', display: '4' })), 0.75, 'a number with its percentage behind it is out of its total')
})

test('ring: the arc sweeps exactly share x 360 degrees from twelve o\'clock, inside the ring', () => {
  const s = section(REMOTE_WORK, 'model')
  const parts = KINDS.ring.layout(s.data, BOX, ctxFor(REMOTE_WORK))
  const arc = parts.find((p) => p.slot === 'arc')
  const track = parts.find((p) => p.slot === 'track')
  near(arc.geom.sweep, 0.62 * 360, 1e-9)
  assert.equal(arc.geom.share, 0.62)
  // The arc's note sits inside the ring's note.
  assert.ok(arc.note.x >= track.note.x - 0.01 && arc.note.y >= track.note.y - 0.01)
  assert.ok(arc.note.x + arc.note.width <= track.note.x + track.note.width + 0.01)
  // The band's ends sit on the start and end angles: the round caps stay inside the sweep.
  const { R, r } = arc.geom
  const band = arcBand(R, r, arc.geom.sweep)
  const mid = (R + r) / 2
  const cap = (R - r) / 2
  const half = Math.asin(cap / mid) * (180 / Math.PI)
  // Each round cap's centre is `half` in from its end, so the cap's edge lands on the end angle.
  const angleOf = ([x, y]) => (Math.atan2(x - R, -(y - R)) * (180 / Math.PI) + 360) % 360
  near(angleOf(polar(R, R, mid, half)) - half, 0, 1e-9)
  near(angleOf(polar(R, R, mid, arc.geom.sweep - half)) + half, arc.geom.sweep, 1e-9)
  // The outline starts on the outer edge at that angle (the path is in the band's own box).
  const [, mx, my] = /^M (\S+) (\S+)/.exec(band.d).map(Number)
  near(angleOf([mx + band.box.x, my + band.box.y]), half, 0.05)
  near(Math.hypot(mx + band.box.x - R, my + band.box.y - R), R, 0.02)
  // The drawn band (from its outline) spans the sweep: its box is the ring's at 62%.
  assert.ok(band.box.w <= 2 * R + 0.01 && band.box.h <= 2 * R + 0.01)
  assert.equal(band.capped, true)
  // 100% is the full ring; 0% draws no arc.
  assert.equal(arcBand(50, 38, 360).full, true)
  assert.equal(arcBand(50, 38, 0), null)
})

test('segmented: every segment is its share of the track, and the segments fill it', () => {
  const s = section(REMOTE_WORK, 'savings')
  const parts = KINDS.segmented.layout(s.data, BOX, ctxFor(REMOTE_WORK))
  const segs = parts.filter((p) => p.slot === 'segment')
  assert.deepEqual(segs.map((p) => p.geom.value), [4200, 5100, 1700])
  near(segs.reduce((a, p) => a + p.geom.width, 0), 600, 1e-9)
  segs.forEach((p) => near(p.geom.width, (p.geom.value / 11000) * 600, 1e-9))
  // Side by side, no gap, no overlap.
  near(segs[1].note.x, segs[0].note.x + segs[0].geom.width, 1e-9)
  near(segs[2].note.x, segs[1].note.x + segs[1].geom.width, 1e-9)
})

test('funnel: each band\'s top edge is its share of the first stage, widest first', () => {
  const s = section(COMPARE, 'funnel')
  const bands = KINDS.funnel.layout(s.data, BOX, ctxFor(COMPARE)).filter((p) => p.slot === 'band')
  const first = bands[0].geom.top
  near(bands[1].geom.top / first, 540 / 1200, 1e-9)
  near(bands[2].geom.top / first, 210 / 1200, 1e-9)
  assert.ok(bands.every((b, i) => i === 0 || b.geom.top <= bands[i - 1].geom.top))
  // Each band narrows to the next band's top.
  near(bands[0].geom.bottom, bands[1].geom.top, 1e-9)
})

test('timeline: events are evenly spaced along the rail, across or down', () => {
  const s = section(BILL, 'when')
  const across = KINDS.timeline.layout(s.data, { ...BOX, w: 900 }, ctxFor(BILL)).filter((p) => p.slot === 'dot')
  const gaps = across.slice(1).map((d, i) => d.geom.centre - across[i].geom.centre)
  gaps.forEach((g) => near(g, gaps[0], 1e-9))
  const down = KINDS.timeline.layout({ ...s.data, orientation: 'vertical' }, BOX, ctxFor(BILL)).filter((p) => p.slot === 'dot')
  const steps = down.slice(1).map((d, i) => d.note.y - down[i].note.y)
  steps.forEach((g) => near(g, steps[0], 1e-9))
})

test('process: numbered steps joined by a real connector between each pair (no drawn arrows), a row when there is room, else a column', () => {
  const s = section(BILL, 'steps')
  const row = KINDS.process.layout(s.data, { ...BOX, w: 960 }, ctxFor(BILL))
  const badges = row.filter((p) => p.slot === 'badge')
  assert.deepEqual(badges.map((b) => b.note.text), ['1', '2', '3', '4', '5'])
  assert.equal(row.filter((p) => p.slot === 'arrow').length, 0)
  assert.deepEqual(badges.slice(0, 4).map((b) => b.connectTo && [b.connectTo.slot, b.connectTo.index]), [['badge', 1], ['badge', 2], ['badge', 3], ['badge', 4]])
  assert.equal(badges[4].connectTo, undefined)
  assert.equal(badges[0].connectTo.line.showChildArrow, true)
  assert.ok(badges.every((b) => b.note.y === badges[0].note.y))
  const column = KINDS.process.layout(s.data, { ...BOX, w: 400 }, ctxFor(BILL))
  const down = column.filter((p) => p.slot === 'badge')
  assert.equal(column.filter((p) => p.slot === 'arrow').length, 0, 'no drawn spine')
  assert.equal(down.filter((b) => b.connectTo).length, 4)
  assert.ok(down.every((b) => b.note.x === down[0].note.x))
  assert.ok(down.every((b, i) => i === 0 || b.note.y > down[i - 1].note.y))
})

test('comparison: one mark or cell per row and column; the highlighted column has its card', () => {
  const s = section(COMPARE, 'table')
  const parts = KINDS.comparison.layout(s.data, BOX, ctxFor(COMPARE))
  const cells = parts.filter((p) => p.slot === 'mark' || p.slot === 'cell')
  assert.equal(cells.length, 4 * 2)
  assert.deepEqual(parts.filter((p) => p.slot === 'mark').map((p) => p.geom.mark), ['yes', 'yes', 'no', 'yes', 'partial', 'yes'])
  assert.equal(parts.filter((p) => p.slot === 'colcard').length, 1)
  assert.deepEqual(parts.filter((p) => p.slot === 'cell').map((p) => p.note.text), ['Per seat', 'Free'])
  assert.ok(KINDS.comparison.check({ columns: [{ label: 'a' }, { label: 'b' }], rows: [{ label: 'r', cells: [{ mark: 'yes' }] }] }, {}).length)
})

test('every outline a kind draws is one the engine takes, at the proportions of its note', () => {
  const all = [
    ...[REMOTE_WORK, BILL, COMPARE].flatMap((c) => c.sections.filter((s) => KINDS[s.kind] && s.kind !== 'footer' && s.kind !== 'title').flatMap((s) => KINDS[s.kind].layout(s.data, { ...BOX, h: s.kind === 'hero' ? 420 : 0 }, ctxFor(c, FULL_SUPPORT, { heroHeight: 420 })))),
  ]
  let custom = 0
  for (const p of all) {
    assert.ok(p.note.width >= 20 && p.note.height >= 20, `${p.slot} is at least 20 x 20`)
    if (!p.note.shape || typeof p.note.shape !== 'object') continue
    custom += 1
    const prepared = prepareShape(p.note.shape)
    assert.equal(prepared.ok, true, `${p.slot}: ${prepared.message}`)
    // The normalized outline has the note's proportions, so the engine draws it unstretched.
    near(prepared.shape.aspect, p.note.width / p.note.height, 0.02 * Math.max(1, p.note.width / p.note.height))
  }
  assert.ok(custom > 10)
  assert.equal(prepareShape({ name: 'ring', d: annulusPath(60, 44), fillRule: 'evenodd' }).ok, true)
})

test('a kind\'s measured height is the height its layout uses, and its parts stay in its box', () => {
  const ctx = ctxFor(REMOTE_WORK, BASE_SUPPORT)
  for (const c of [REMOTE_WORK, BILL, COMPARE]) {
    for (const s of c.sections.filter((x) => ['stat', 'bar', 'ring', 'segmented', 'process', 'timeline', 'comparison', 'funnel'].includes(x.kind))) {
      const kctx = { ...ctx, facts: factMap(c) }
      const h = KINDS[s.kind].measure(s.data, kctx).heightFor(BOX.w)
      const parts = KINDS[s.kind].layout(s.data, { ...BOX, h }, kctx)
      for (const p of parts) {
        const pad = p.note.preset === 'text' ? 7 : 0
        assert.ok(p.note.x + pad >= BOX.x - 0.5 && p.note.x + p.note.width - pad <= BOX.x + BOX.w + 0.5, `${s.id} ${p.slot}-${p.index} within the width`)
        assert.ok(p.note.y + pad >= BOX.y - 0.5 && p.note.y + p.note.height - pad <= BOX.y + h + 0.5, `${s.id} ${p.slot}-${p.index} within the height`)
      }
    }
  }
})

test('kinds write words back into their data and leave numbers to the fact sheet', () => {
  const s = section(REMOTE_WORK, 'savings')
  assert.equal(KINDS.segmented.writeBack(s.data, { slot: 'label', index: 2 }, 'Everything else').items[2].label, 'Everything else')
  assert.equal(KINDS.segmented.writeBack(s.data, { slot: 'value', index: 2 }, '$2k'), null)
  assert.deepEqual(KINDS.segmented.bindings(s.data)['value-2'], { fact: 'f-other' })
  const t = section(BILL, 'when')
  assert.equal(KINDS.timeline.writeBack(t.data, { slot: 'when', index: 0 }, 'Day zero').events[0].when, 'Day zero')
})

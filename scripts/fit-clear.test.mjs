// The camera's fit clear of docked panels (web/app/imports/api/common/fit-clear.mjs): each panel is its own
// obstacle. The owner's report (2026-12-04): a drill-chain slate with the trail bar (top left) and the recipe
// chips + Listen (bottom left) opened at 29%, squeezed into the strip right of one box merged from both.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearView, contentOf, freeRegions, overlaps, panelsOn, toScreen } from '../web/app/imports/api/common/fit-clear.mjs'

// Prod slate 2YpZTbDGBYhMESmux's note boxes (x, y, width, height).
const BOXES = [
  [64, 136, 1417, 572], [879, 188, 250, 146], [103, 188, 250, 146], [456, 188, 320, 146], [1232, 192, 210, 138],
  [804, 424, 320, 260], [431, 481, 270, 146], [88, 481, 240, 146], [1227, 485, 230, 138], [984, 202, 40, 36],
  [208, 202, 40, 36], [596, 202, 40, 36], [188, 495, 40, 36], [-486, 136, 460, 329], [1602, 136, 320, 166],
  [944, 488, 40, 25], [546, 495, 40, 36], [1317, 202, 40, 36], [1322, 495, 40, 36],
]
const NODES = BOXES.map(([x, y, width, height]) => ({ options: { x, y, width, height } }))

// The engine's fit (PanZoom.fit): padding 50, the canvas's aspect, never past 100%, centred.
function engineFit(content, size) {
  const zoom = Math.min(size.w / (content.width + 100), size.h / (content.height + 100), 1)
  const cx = content.x + content.width / 2
  const cy = content.y + content.height / 2
  return { x: cx - size.w / 2 / zoom, y: cy - size.h / 2 / zoom, width: size.w / zoom, height: size.h / zoom }
}
const zoomOf = (view, size) => size.w / view.width
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5

test('contentOf matches the engine fit: 19 notes span x -486..1922, y 136..708', () => {
  assert.deepEqual(contentOf(NODES), { x: -486, y: 136, width: 2408, height: 572 })
})

test('contentOf reads sizes as the engine does: missing takes the default, zero stays zero', () => {
  assert.deepEqual(contentOf([{ options: { x: 10, y: 20 } }]), { x: 10, y: 20, width: 100, height: 60 })
  assert.deepEqual(contentOf([{ options: { x: 10, y: 20, width: 0, height: 0 } }, { options: { x: 50, y: 60, width: 10, height: 10 } }]),
    { x: 10, y: 20, width: 50, height: 50 })
  assert.equal(contentOf([]), null)
})

test('the owner window: trail top-left + chips and Listen bottom-left keep the engine fit (was 29%)', () => {
  // 1.5x pixel ratio window: canvas 1695 x 870 css px, trail to x 959, chips and Listen along the bottom left.
  const size = { w: 1695, h: 870 }
  const content = contentOf(NODES)
  const view = engineFit(content, size)
  const reserved = [
    { x: 8, y: 8, width: 951, height: 30 }, // trail bar
    { x: 10, y: 800, width: 270, height: 28 }, // Synced with chip
    { x: 290, y: 800, width: 210, height: 28 }, // Kept by chip
    { x: 10, y: 836, width: 105, height: 28 }, // Listen to a call
  ]
  const next = clearView({ content, view, size, reserved })
  const shown = next || view
  const zoom = zoomOf(shown, size)
  assert.ok(zoom > 0.6, `zoom ${zoom.toFixed(3)} should be near the engine fit ${zoomOf(view, size).toFixed(3)}, never 0.29`)
  const box = toScreen(content, shown, size)
  for (const p of reserved) assert.ok(!overlaps(box, p), 'the diagram is clear of every panel')
  // Centred across the canvas, not pushed into the right half.
  assert.ok(Math.abs(box.x + box.width / 2 - size.w / 2) < 2, `centred (box ${JSON.stringify(box)})`)
})

test('the TEST reproduction: Ask Slatebox open (canvas 944 wide) fits the band between trail and chips, not 16%', () => {
  const size = { w: 944, h: 670 }
  const content = contentOf(NODES)
  const view = engineFit(content, size)
  const reserved = [
    { x: 8, y: 8, width: 700, height: 30 }, // trail (narrower canvas, wraps less)
    { x: 10, y: 600, width: 270, height: 28 },
    { x: 290, y: 600, width: 210, height: 28 },
    { x: 10, y: 636, width: 105, height: 28 },
  ]
  const next = clearView({ content, view, size, reserved })
  const shown = next || view
  const zoom = zoomOf(shown, size)
  // The band 50..588 tall, the full 944 wide: width-bound at 944 / 2508 = 0.376.
  assert.ok(zoom > 0.35, `zoom ${zoom.toFixed(3)} (was 0.16)`)
  const box = toScreen(content, shown, size)
  for (const p of reserved) assert.ok(!overlaps(box, p))
  assert.ok(inside(box, { x: 0, y: 0, width: size.w, height: size.h }), 'all of the diagram on the canvas')
})

test('a panel that really covers the diagram still moves it clear, into the largest free part', () => {
  const size = { w: 1000, h: 600 }
  const content = { x: 0, y: 0, width: 800, height: 400 }
  const view = engineFit(content, size)
  const reserved = [{ x: 0, y: 0, width: 300, height: 600 }] // a tall panel down the left side
  const next = clearView({ content, view, size, reserved })
  assert.ok(next, 'refits')
  const box = toScreen(content, next, size)
  assert.ok(!overlaps(box, reserved[0]))
  assert.ok(box.x >= 312 - 0.5, 'right of the panel and its gap')
  assert.ok(Math.abs(zoomOf(next, size) - (1000 - 312) / 900) < 1e-9)
})

test('panels each count alone: two corner panels leave the middle band free', () => {
  const size = { w: 1000, h: 800 }
  const panels = panelsOn([{ x: 0, y: 0, width: 600, height: 40 }, { x: 0, y: 740, width: 400, height: 60 }], size)
  const regions = freeRegions(panels, size, 12)
  assert.ok(regions.some((r) => r.x === 0 && r.width === 1000 && r.y === 52 && r.height === 728 - 52), 'full-width band between them')
  for (const r of regions) for (const p of panels) assert.ok(!overlaps(r, p))
})

test('no panels, or panels clear of the diagram, keep the view', () => {
  const size = { w: 1000, h: 600 }
  const content = { x: 0, y: 0, width: 400, height: 200 }
  const view = engineFit(content, size)
  assert.equal(clearView({ content, view, size, reserved: [] }), null)
  assert.equal(clearView({ content, view, size, reserved: [{ x: 0, y: 0, width: 200, height: 30 }] }), null)
  assert.equal(clearView({ content, view, size, reserved: [{ x: -500, y: -500, width: 100, height: 100 }] }), null, 'off-canvas panel ignored')
})

test('small content never zooms past 100%, centred in the free part', () => {
  const size = { w: 1000, h: 600 }
  const content = { x: 0, y: 0, width: 200, height: 100 }
  const view = engineFit(content, size)
  const reserved = [{ x: 350, y: 0, width: 300, height: 300 }] // over the middle top, where the content sits
  const next = clearView({ content, view, size, reserved })
  assert.ok(next)
  assert.ok(zoomOf(next, size) <= 1 + 1e-9)
  const box = toScreen(content, next, size)
  assert.ok(!overlaps(box, reserved[0]))
})

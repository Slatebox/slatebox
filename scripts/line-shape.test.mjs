// A line from the + menu is drawn (2026-12-23: it was stored with border 0, 0 high and with the last note's shadow, and
// each of the three alone draws nothing). line-shape.spec.mjs looks at the pixels.
//   node --import ./scripts/one-engine.mjs --test scripts/line-shape.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { CANVAS, contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'
import { LINE_COLOR, LINE_HEIGHT, LINE_PATH, borderWidthKey, customShapePackage, isLineShape, lineLook, shapePackage, stickyShapePackages } from '../web/app/imports/api/common/note-style.mjs'

const addNote = readFileSync(new URL('../web/app/imports/ui/components/node/addNote.js', import.meta.url), 'utf8')

test('a line has a box with a height, a border that shows, no fill, and is drawn across the middle of its box', () => {
  const look = lineLook()
  assert.ok(look.height >= 12, 'a box 0 high is not drawn at all')
  assert.ok(look.borderWidth > 0 && look.borderOpacity > 0 && look.opacity > 0)
  assert.equal(look.backgroundColor, 'transparent')
  // the engine draws an outline of no height in its own 100 by 60 frame, and keeps a custom one's border as thick as set
  assert.deepEqual([look.shape, look.vectorPath, look.fillRule], ['custom', 'M0,30 L100,30', 'nonzero'])
  assert.equal(isLineShape(look), true)
  assert.equal(isLineShape({ vectorPath: 'roundedrectangle' }), false)
  assert.equal(isLineShape(undefined), false)
})

test('its color reads on the light canvas and on the dark one', () => {
  for (const scheme of ['light', 'dark']) assert.ok(contrast(LINE_COLOR, CANVAS[scheme].background) >= 3, `${scheme}: ${contrast(LINE_COLOR, CANVAS[scheme].background)}`)
})

test('the next line looks like the last one, but never like one that shows nothing', () => {
  const next = lineLook({ borderWidth: 6, borderColor: '#cc3300', borderOpacity: 0.5, borderStyle: '-', height: 80, filters: { vect: 'postItNote' } })
  assert.deepEqual([next.borderWidth, next.borderColor, next.borderOpacity, next.borderStyle, next.height, next.filters], [6, '#cc3300', 0.5, '-', LINE_HEIGHT, undefined])
  const shown = lineLook({ borderWidth: 0, borderOpacity: 0 })
  assert.deepEqual([shown.borderWidth, shown.borderColor, shown.borderOpacity], [3, LINE_COLOR, 1])
})

test('a note changed to the Line shape gets the same line, and loses the shadow', () => {
  const steps = shapePackage({ path: 'M0,0 L200,0', hint: 'line', width: 200, height: 0 }, { filters: { vect: 'postItNote' }, borderWidth: 0 })
  // (what it wore before goes with it: the last test here)
  assert.deepEqual(steps[0].data.beforeLine, { borderWidth: 0, borderColor: '#cccccc', borderOpacity: 1, borderStyle: null, effect: 'postItNote' })
  delete steps[0].data.beforeLine
  assert.deepEqual(steps[0], { type: 'onNodeShapeChanged', data: { shape: 'custom', vectorPath: LINE_PATH, fillRule: 'nonzero', hint: 'line', width: 200, height: LINE_HEIGHT } })
  const border = Object.fromEntries(steps.filter((s) => s.type === 'onNodeBorderPropertiesChanged').map((s) => [s.data.prop, s.data.val]))
  assert.deepEqual(border, { borderWidth: 3, borderColor: LINE_COLOR, borderOpacity: 1 })
  assert.ok(borderWidthKey(border.borderWidth))
  assert.deepEqual(steps.at(-1), { type: 'onNodeEffectChanged', data: { filter: { apply: 'vect', id: '' } } })
  assert.equal(shapePackage({ hint: 'line', width: 200 }, {}).some((s) => s.type === 'onNodeEffectChanged'), false)
})

test('the + menu gives the line its look after the last note was copied, and a note never copies a line', () => {
  const branch = addNote.slice(addNote.indexOf("shape.key === 'line'"), addNote.indexOf('} else {', addNote.indexOf("shape.key === 'line'")))
  assert.match(branch, /setDimens\([\s\S]*delete nodeOpts\.filters[\s\S]*Object\.assign\(nodeOpts, lineLook\(/)
  // (after the design's filter: a page of a design, or what lies on one, is not a note to take after either)
  assert.match(addNote, /noteBase\(notes, noteStyle\) \{\n\s*\/\/[^\n]*\n\s*const ownNotes = notes\.filter\(\(\{ options \}\) => !options\?\.page && !options\?\.design\)\n\s*return withoutSolid\(cloneDeep\(\[\.\.\.ownNotes\]\.reverse\(\)\.find\(\(n\) => !isLineShape\(n\.options\)\)/)
})

// What the engine does with these packages (Invoker.ts): a shape change is merged into the note's options.
const wear = (options, packages) => packages.reduce((o, { type, data }) => {
  if (type === 'onNodeShapeChanged') return { ...o, ...data, vectorPath: data.vectorPath ?? data.shape }
  if (type === 'onNodeBorderPropertiesChanged') return { ...o, [data.prop]: data.val }
  if (type === 'onNodeEffectChanged') return { ...o, filters: { ...o.filters, vect: data.filter.id || null } }
  return o
}, options)
const LINE = { path: 'M0,0 L200,0', hint: 'line', width: 200, height: 0 }
const SQUARE = { path: 'M0,0 L10,0 L10,10 L0,10 Z', hint: 'rect', width: 100, height: 100 }
const border = ({ borderWidth, borderColor, borderOpacity, borderStyle, filters }) => [borderWidth, borderColor, borderOpacity, borderStyle, filters?.vect || null]

test('a note changed to Line and on to another shape gets its own border and shadow back (it kept the line\'s)', () => {
  const sticky = { shape: 'stickynote', width: 160, height: 150, backgroundColor: '#fdeea6', borderWidth: 0, borderColor: '#aabbcc', borderOpacity: 0, borderStyle: null, filters: { vect: 'postItNote' } }
  const red = { ...sticky, shape: 'ellipse', borderWidth: 6, borderColor: '#cc3300', borderOpacity: 0.5, borderStyle: '-', filters: {} }
  for (const note of [sticky, red]) {
    const line = wear(note, shapePackage(LINE, note))
    assert.ok(isLineShape(line))
    assert.deepEqual(border(line).slice(0, 3), [3, LINE_COLOR, 1])
    const square = wear(line, shapePackage(SQUARE, line))
    assert.deepEqual(border(square), border(note))
    assert.equal(square.beforeLine, null)
    // Line pressed twice: still the note's own
    const twice = wear(line, shapePackage(LINE, line))
    assert.deepEqual(border(wear(twice, shapePackage(SQUARE, twice))), border(note))
  }
  const line = wear(red, shapePackage(LINE, red))
  assert.deepEqual(border(wear(line, stickyShapePackages(line))), [6, '#cc3300', 0.5, '-', 'postItNote'])
  // an icon: a sticky note gets the outline an icon gets, as it does with no line in between
  const thin = wear(sticky, shapePackage(LINE, sticky))
  const icon = { name: 'Rocket', d: 'M0 0 L10 0 L5 10 Z', aspect: 1 }
  assert.deepEqual(border(wear(thin, customShapePackage(icon, thin))), border(wear(sticky, customShapePackage(icon, sticky))))
})

test('a border somebody gave the line stays, and a line from the + menu keeps the only thing seen of it', () => {
  const note = { shape: 'ellipse', borderWidth: 1, borderColor: '#111111', borderOpacity: 1, filters: {} }
  const line = { ...wear(note, shapePackage(LINE, note)), borderColor: '#0055ff' }
  assert.deepEqual(border(wear(line, shapePackage(SQUARE, line))).slice(0, 3), [3, '#0055ff', 1])
  const added = lineLook()
  assert.deepEqual(shapePackage(SQUARE, added), [{ type: 'onNodeShapeChanged', data: { shape: SQUARE.path, hint: 'rect', width: 100, height: 100 } }])
})

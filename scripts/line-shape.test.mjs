// A line from the + menu is drawn (2026-12-23: it was stored with border 0, 0 high and with the last note's shadow, and
// each of the three alone draws nothing). line-shape.spec.mjs looks at the pixels.
//   node --import ./scripts/one-engine.mjs --test scripts/line-shape.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { CANVAS, contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'
import { LINE_COLOR, LINE_HEIGHT, LINE_PATH, borderWidthKey, isLineShape, lineLook, shapePackage } from '../web/app/imports/api/common/note-style.mjs'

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

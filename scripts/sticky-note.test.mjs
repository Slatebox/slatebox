// The tool dock's Sticky Note (owner, 2026-11-24): "the post it note svg object should be the shape of the default
// note that is added - not these square svgs ... no border, ... a yellow sticky note color, and then also use the
// sticky note drop shadow effect right away". The look is one function (noteStyle.mjs stickyNoteLook) used by the
// dock's addNote; the dock tile is drawn as that note. Restated on 2026-12-23 for what the owner asked then: the shape
// is the original sticky note's (its corner curling up, common/sticky-shape.mjs), "not a rounded rect" and not a note
// with a folded corner. Its color, no border and its shadow stay as they were.
//   node --test scripts/sticky-note.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { STICKY_NOTE, stickyNoteLook, noteAt, presetNoteStyle } from '../web/app/imports/ui/common/noteStyle.mjs'
import { DEFAULT_SWATCHES, DARK_TEXT } from '../web/app/imports/api/common/note-style.mjs'
import { createRequire } from 'node:module'
import { stickyPlan } from '../web/app/imports/api/common/sticky-plan.mjs'
import { contrast } from '../web/app/imports/ui/common/canvasTheme.mjs'

const getBounds = createRequire(new URL('../web/app/package.json', import.meta.url))('svg-path-bounds')

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('a sticky note is the default note: the original outline, 160 wide, as tall as noteAt makes it', () => {
  for (const style of [null, presetNoteStyle(null), { ...presetNoteStyle(null), fontSize: 40 }]) {
    const look = stickyNoteLook(style)
    const plain = noteAt(style, { x: 0, y: 0 })
    assert.equal(look.shape, 'stickynote')
    assert.equal(look.vectorPath, 'stickynote-curl')
    assert.equal(look.shapeHint, 'stickynote')
    assert.deepEqual([plain.shape, plain.vectorPath, plain.shapeHint], [look.shape, look.vectorPath, look.shapeHint])
    assert.deepEqual([look.width, look.height], [plain.width, plain.height])
  }
  assert.deepEqual([stickyNoteLook(null).width, stickyNoteLook(null).height], [160, 150])
})

test('the sticky is as big as the default note for the font size it is given (the last note\'s)', () => {
  // The slate's default is 18px but the copied note is 60px: the default note at 60px is larger.
  const style = presetNoteStyle(null)
  const big = noteAt({ ...style, fontSize: 60 }, { x: 0, y: 0 })
  assert.deepEqual([big.width, big.height], [264, 248])
  assert.deepEqual([stickyNoteLook(style, 60).width, stickyNoteLook(style, 60).height], [264, 248])
  assert.equal(stickyNoteLook(null, 60).height, 248)
  // A small or missing size never makes it smaller than the default note.
  assert.equal(stickyNoteLook(style, 12).height, 150)
  assert.equal(stickyNoteLook(style, undefined).height, 150)
  assert.equal(stickyNoteLook(style, 'x').height, 150)
})

test('sticky yellow (the palette Lemon) with dark text that reads at AA and AAA', () => {
  const lemon = DEFAULT_SWATCHES.find((s) => s.name === 'Lemon').colour
  assert.equal(STICKY_NOTE.backgroundColor, lemon)
  assert.equal(lemon, '#fdeea6')
  const look = stickyNoteLook(null)
  assert.equal(look.backgroundColor, lemon)
  assert.equal(look.foregroundColor, DARK_TEXT)
  assert.equal(look.fontColor, DARK_TEXT)
  assert.ok(contrast(DARK_TEXT, lemon) >= 7, `text contrast ${contrast(DARK_TEXT, lemon)}`)
})

test('no border, and the "Sticky note" effect (postItNote) already on', () => {
  const look = stickyNoteLook(null)
  assert.equal(look.borderWidth, 0)
  assert.equal(look.borderOpacity, 0)
  assert.deepEqual(look.filters, { vect: 'postItNote' })
})

test('the dock makes the sticky from that look, whatever the last note was, and keeps its own outline', () => {
  const addNote = app('imports/ui/components/node/addNote.js')
  const branch = addNote.slice(addNote.indexOf("shape.key === 'stickyNote'"), addNote.indexOf('} else {', addNote.indexOf("shape.key === 'stickyNote'")))
  // Applied after setDimens (which copies the last note), so the last note's colour, border or square path never win.
  // Its height follows the font size it really has (copied from the last note), not the slate's default.
  assert.match(branch, /setDimens\([^)]*\)\s*\n\s*Object\.assign\(nodeOpts, stickyNoteLook\(slate\?\.noteStyle, nodeOpts\.fontSize\)\)/)
  // The shapeHint step must not turn it back into the old "stickyNote" shape.
  assert.match(addNote, /\['comment', 'addText', 'stickyNote', 'note'\]\.includes\(shape\.key\)/)
})

test('the dock tile is drawn as the note it makes: the original sticky note, first in the menu, filled sticky yellow, with a shadow', () => {
  const shapes = app('imports/ui/components/node/defaultShapes.js')
  assert.equal(shapes.match(/key: '([^']+)'/)[1], 'stickyNote')
  const entry = shapes.slice(shapes.indexOf("key: 'stickyNote'"))
  assert.match(entry, /iconFill: '#fdeea6'/)
  // It fills the 24 box like the other tiles; one outline, with no folded corner (the owner: "not the right one").
  const path = entry.match(/path:\s*'([^']+)'/)[1]
  const [x0, y0, x1, y1] = getBounds(path)
  assert.ok(x1 - x0 >= 18 && y1 - y0 >= 17, `tile is ${x1 - x0} x ${y1 - y0}`)
  assert.ok(x0 >= 0 && y0 >= 0 && x1 <= 24 && y1 <= 24, 'inside the 24 box')
  assert.equal((path.match(/M/g) || []).length, 1, 'one outline')
  // The lower left corner stands off the bottom, as the note's does.
  const corner = path.split('C')[2].trim().split(/[\s,Z]+/).map(Number).slice(4, 6)
  assert.ok(y1 - corner[1] > 0.8 && corner[0] - x0 < 3, `the corner curls up (${corner})`)
  for (const file of ['imports/ui/components/node/QuickNodeActions.jsx', 'imports/ui/components/stylebar/AddTools.jsx']) {
    const src = app(file)
    assert.match(src, /iconFill/, file)
    assert.match(src, /drop-shadow/, file)
  }
})

test('the engine\'s sticky preset (exec/MCP add_nodes preset "sticky") is the same yellow and text colour, and is given the outline here', (t) => {
  // The engine has no app palette, so it carries the colours itself; this keeps the two from drifting.
  let src
  try {
    src = readFileSync(new URL('../web/app/node_modules/slateboxjs/src/core/NoteDefaults.ts', import.meta.url), 'utf8')
  } catch {
    t.skip('slateboxjs source not linked')
    return
  }
  const sticky = src.slice(src.indexOf('sticky: Object.freeze('))
  assert.match(sticky, new RegExp(`backgroundColor: "${STICKY_NOTE.backgroundColor}"`, 'i'))
  assert.match(sticky, new RegExp(`foregroundColor: "${STICKY_NOTE.foregroundColor}"`, 'i'))
  // Its own shape is a rounded note's; the app gives the preset the sticky note's (api/common/sticky-plan.mjs).
  const [made] = stickyPlan({ operations: [{ kind: 'add_nodes', count: 1, preset: 'sticky' }] }).operations
  assert.equal(made.shape, 'stickynote')
  assert.match(sticky, /effect: "postItNote"/)
})

// The tile's icon has its fold as a second piece: handed over as a note's outline, the fold was a hole over the words
// (drawn notes, from 2026-11-24 on).
const { default: defaultShapes } = await import('../web/app/imports/ui/components/node/defaultShapes.js')
const { default: noteOutline } = await import('../web/app/imports/ui/components/node/noteOutline.mjs')
const { default: KINDS } = await import('../web/app/server/methods/ai/generation-kinds-data.mjs')
const { adhocKind } = await import('../web/app/imports/api/common/adhoc-kind.mjs')
const pieces = (path) => path.match(/m/gi).length

test('no default shape gives a note an outline with a hole in it', () => {
  for (const shape of defaultShapes) assert.equal(pieces(noteOutline(shape)), 1, shape.key)
  const sticky = defaultShapes.find((s) => s.key === 'stickyNote')
  const rounded = defaultShapes.find((s) => s.key === 'roundedRect')
  assert.equal(noteOutline(sticky), pieces(sticky.path) === 1 ? sticky.path : rounded.path)
  assert.equal(noteOutline(rounded), rounded.path)
})

test('every shape a kind names for the notes it draws is a default shape', () => {
  const named = JSON.stringify([KINDS, adhocKind()]).match(/"defaultShapes":\{[^}]*\}/g).flatMap((found) => Object.values(JSON.parse(`{${found}}`).defaultShapes))
  assert.ok(named.includes('stickyNote'))
  for (const key of named) assert.ok(defaultShapes.some((s) => s.key === key), key)
})

test('no kind of slate puts a branch\'s words in an ellipse: it is as large as their box, and the corners stuck out', async () => {
  const { default: adhoc } = await import('../web/app/imports/api/common/adhoc-kind.mjs')
  const shapes = [...KINDS, adhoc()].map((kind) => kind.ai?.decisionTree?.inline?.defaultShapes?.category).filter(Boolean)
  assert.deepEqual([shapes.length, [...new Set(shapes)]], [4, ['roundedRect']])
})

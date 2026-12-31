// A line added to a design that takes two lines does not leave one short word alone on the second ("Bring a friend and something warm to /
// drink"): the two are of about one length. The words, their size and what else is on the page stay as they were, and no line is added.
// Where the letters stand is read from the layout a canvas and an export draw them with (note-words.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { runDesignAction } from '../web/app/imports/api/common/design/actions.mjs'
import { readPages, wordsOf } from '../web/app/imports/api/common/design/pages.mjs'
import { evenWidth } from '../web/app/imports/api/common/design/room.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { layoutNote } from '../web/app/server/common/note-words.mjs'
import { DESIGN_FONTS_HERE } from './fixtures/design-page.mjs'

const rowsOf = (o) => layoutNote({ text: o.text, w: o.width, h: o.height, shape: 'rectangle', fontFamily: o.fontFamily, weight: o.fontWeight, fontSize: o.fontSize, lineHeight: o.lineHeight, alignX: o.textXAlign, alignY: o.textYAlign }, (node, weight) => noteFont({ family: node.fontFamily, weight: weight ?? node.weight })).lines.map(({ text }) => text)
const LONG = 'Bring a friend and something warm to drink'
/** A page with a headline and three lines in one column, set from one side. */
const page = (align) => [{ options: { id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 1080, height: 1080, backgroundColor: '#c8372d', page: { v: 1, unit: 'px', w: 1080, h: 1080 }, pageName: 'Post' } },
  ...[['head', 'Hiring', 60, 160], ['one', 'A line cook and two servers', 420, 52], ['two', 'Pomelo', 520, 52], ['three', 'From March 1', 620, 52]].map(([id, text, y, fontSize]) => ({ options: { id, text, pageId: 'p', xPos: 160, yPos: y, width: 760, height: fontSize * 1.6, fontSize, fontFamily: 'PT Sans', fontWeight: 400, lineHeight: 1.3, backgroundColor: 'transparent', foregroundColor: '#fff4df', textXAlign: align, textYAlign: 'middle' } }))]
const added = (nodes, text) => { const out = runDesignAction('addWords', { text }, { slate: { nodes }, target: { ids: ['p'], page: 'p' } }); assert.ok(out.ops, out.say); return applyPlanToJSON({ options: { id: 's' }, nodes: structuredClone(nodes) }, { message: 'Added', operations: out.ops }, { fonts: DESIGN_FONTS_HERE }).slate.nodes.at(-1).options }

test('an added line of two lines leaves no short word alone, from the left, from the right and in the middle', () => {
  for (const align of ['left', 'right', 'middle']) {
    // (centered lines have the whole page's width)
    const long = align === 'middle' ? `${LONG} there` : LONG, o = added(page(align), long), rows = rowsOf(o)
    assert.equal(o.text, long)
    assert.equal(o.fontSize, 52)
    assert.equal(rows.length, 2)
    assert.ok(rows[1].split(' ').length > 2, `${align}: ${rows.join(' / ')}`)
    // it begins, ends or is centered where the other lines are
    const at = { left: o.xPos, right: o.xPos + o.width - 760, middle: o.xPos + o.width / 2 - 380 }[align]
    assert.ok(Math.abs(at - 160) < 10, `${align}: ${o.xPos} ${o.width}`)
  }
})

test('a break somebody typed, a line that fits and two full lines stay as they are', () => {
  assert.deepEqual(rowsOf(added(page('left'), 'Bring a friend and something warm to\ndrink')), ['Bring a friend and something warm to', 'drink'])
  assert.equal(rowsOf(added(page('left'), 'Bring a friend')).length, 1)
  const like = { fontSize: 52, fontFamily: 'PT Sans', textXAlign: 'left' }
  for (const text of ['Free parking behind the church, and the bus stops right at the door', 'Bring a friend and something warm to\ndrink', 'Bring a friend']) assert.equal(evenWidth({ ...like, text }, 820), 820, text)
  assert.ok(evenWidth({ ...like, text: LONG }, 820) < 820)
})

test('a line that only just fits on one line is drawn on one', () => {
  for (const fontSize of [52, 54, 56, 58, 60, 62]) {
    const nodes = page('middle').map(({ options }) => ({ options: { ...options, ...(options.fontSize === 52 && { fontSize, fontFamily: 'Inter', fontWeight: 500 }) } }))
    const rows = rowsOf(added(nodes, 'Doors open an hour before we start'))
    assert.ok(rows.length === 1 || rows.at(-1).includes(' '), `${fontSize}: ${rows.join(' / ')}`)
  }
})

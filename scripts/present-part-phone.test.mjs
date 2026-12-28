// A step about a drawn part (a note with holes in it) on a phone held upright: the part is whole on screen, flat and in
// 3D, never a corner of it beside a label.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { litOnScreen, stepForScreen } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { holedNotes, slateNoteBoxes } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { withoutPlates } from '../web/app/imports/ui/components/presentations/liftMoves.mjs'

const PHONE = { w: 390, h: 844 }
const note = (id, xPos, yPos, width, height, more = {}) => ({ options: { id, xPos, yPos, width, height, shape: 'rectangle', backgroundColor: '#ffffff', text: '', ...more }, relationships: { associations: [] } })
const hole = (id, x, y, r) => note(id, x - r, y - r, 2 * r, 2 * r, { shape: 'ellipse', solidKind: 'cut' })
const slate = (fontSize, gap = 0, kind = 'cut') => ({ options: { containerStyle: { backgroundColor: '#f3efe6' } }, nodes: [
  note('flange', 458, 222, 684, 356, { backgroundColor: '#ff6a3d' }), hole('bore', 800, 400, 84), hole('left', 532, 400, 33), hole('right', 1068, 400, 33),
  note('bolts', 210 - gap, 60, 300, 84, { text: 'M10 bolts, two', fontSize }), note('cable', 1090 + gap, 60, 300, 84, { text: 'Cable, 29 mm', fontSize }), note('size', 430, 640, 740, 70, { text: '120 mm', fontSize: 34, backgroundColor: 'transparent' }),
].map((one) => (one.options.solidKind ? { ...one, options: { ...one.options, solidKind: kind } } : one)) })
const onPhone = (doc) => {
  const [step] = JSON.parse(JSON.stringify(cameraDeck(doc, [{ nodeIds: doc.nodes.map((n) => n.options.id), narrative: 'Held up', duration: 3000 }]))).steps
  const { boxes } = slateNoteBoxes(doc.nodes)
  return { box: stepForScreen(step, PHONE, { boxes }).box, lit: litOnScreen(step, PHONE, boxes).lit, boxes }
}
const holds = (box, b) => b.x >= box.x - 1 && b.y >= box.y - 1 && b.x + b.width <= box.x + box.width + 1 && b.y + b.height <= box.y + box.height + 1

test('all of the step is on a phone while its words can be read', () => {
  const { box, lit, boxes } = onPhone(slate(27))
  for (const [id, b] of boxes) assert.ok(holds(box, b), `${id} is cut: ${JSON.stringify(box)}`)
  assert.ok(lit === 'all' || lit.length === boxes.size, JSON.stringify(lit))
})
test('words too small for that: the part alone, whole, and as large as it goes', () => {
  const { box, lit, boxes } = onPhone(slate(16, 300))
  assert.ok(holds(box, boxes.get('flange')), JSON.stringify(box))
  assert.ok(box.width < 750, JSON.stringify(box))
  assert.ok(lit.includes('flange') && !lit.includes('bolts'), JSON.stringify(lit))
})
test('a slate with no hole in anything is read as it always was: close to its title', () => {
  const { box, boxes } = onPhone(slate(27, 0, null))
  assert.ok(!holds(box, boxes.get('flange')))
})
test('the part is the note its holes are in, and the 3D camera keeps it, not only its holes', () => {
  const { boxes } = slateNoteBoxes(slate(27).nodes)
  assert.deepEqual([...holedNotes(boxes)], ['flange'])
  const held = withoutPlates([...boxes.keys()], boxes, holedNotes(boxes))
  assert.ok(held.includes('flange'), held.join())
})
test('a card with an icon on it, in 3D on a phone: the camera keeps the card, whose words it is about, not the icon alone', () => {
  const held = (...nodes) => { const { boxes } = slateNoteBoxes(nodes); return withoutPlates([...boxes.keys()], boxes, holedNotes(boxes)) }
  const card = note('card', 0, 0, 380, 140, { text: 'Write alone', fontSize: 17 }), icon = note('icon', 170, 20, 40, 38)
  assert.deepEqual(held(card, icon), ['card', 'icon'])
  // a board, or a frame with a title, is still left out: its cards have the words
  assert.deepEqual(held(note('board', -50, -50, 2000, 600, { text: 'Our plan', fontSize: 30 }), card, icon), ['card', 'icon'])
  assert.deepEqual(held(note('tray', -50, -50, 2000, 600), card), ['card'])
  assert.deepEqual(held(note('tray', -50, -50, 2000, 600), icon), ['icon'])
})

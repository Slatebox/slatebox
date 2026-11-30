// The product's default note looks (owner, 2026-11-30: "sticky notes across all of the homepage", and the app
// matches the site): where nothing names a look, a note is a sticky note and a deliberate shape is a card
// (api/common/note-look.mjs). A person's, a preset's or a slate's own look always wins.
//   node --test scripts/note-look.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { STICKY_PAPER, DARK_TEXT, NOTE_FONT, cardEdge, cardStyle, stickyStyle, cardOptions } from '../web/app/imports/api/common/note-look.mjs'
import { parseMermaid, diagramPlans, NOTE_STYLE } from '../web/app/imports/api/common/mermaid/index.mjs'
import { nativeSlateFromBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { STICKY_NOTE, presetNoteStyle, noteAt } from '../web/app/imports/ui/common/noteStyle.mjs'
import { DEFAULT_CARD_LOOK, cardEdge as engineCardEdge } from 'slateboxjs/workshops/model'
import { DEFAULT_SWATCHES, DARK_TEXT as PALETTE_DARK_TEXT } from '../web/app/imports/api/common/note-style.mjs'
import { readFileSync } from 'node:fs'

const notesOf = (plan) => plan.plans.flatMap((p) => p.operations).filter((o) => o.kind === 'add_nodes')

test('the two looks: a sticky note (paper, dark words, Manrope, no border, post-it shadow) and a card (fill, deeper 2px edge, shadow)', () => {
  assert.equal(STICKY_PAPER, '#fdeea6')
  assert.equal(STICKY_PAPER, STICKY_NOTE.backgroundColor)
  assert.equal(NOTE_FONT, 'Manrope')
  assert.deepEqual(stickyStyle(), { backgroundColor: '#fdeea6', foregroundColor: DARK_TEXT, fontFamily: 'Manrope', borderWidth: 0, borderOpacity: 0, effect: 'postItNote' })
  assert.deepEqual(cardStyle('#f2d695'), { backgroundColor: '#f2d695', borderColor: cardEdge('#f2d695'), borderWidth: 2, borderOpacity: 1, fontFamily: 'Manrope', effect: 'dropShadow' })
  assert.equal(cardEdge('#fdeea6'), '#9d9467')
  assert.equal(cardEdge('rgba(0,0,0,0)'), undefined)
  assert.deepEqual(cardOptions('#d8e7df').filters, { vect: 'dropShadow' })
})

test('the looks use the palette\'s Lemon and dark text, and the module imports nothing (the site copies it as it is)', () => {
  assert.equal(STICKY_PAPER, DEFAULT_SWATCHES.find((s) => s.name === 'Lemon').colour)
  assert.equal(DARK_TEXT, PALETTE_DARK_TEXT)
  const source = readFileSync(new URL('../web/app/imports/api/common/note-look.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /^import /m)
})

test('the app and the engine agree on the card look (the engine draws board cards with it)', () => {
  assert.equal(DEFAULT_CARD_LOOK.backgroundColor, STICKY_PAPER)
  assert.equal(DEFAULT_CARD_LOOK.textColor, DARK_TEXT)
  assert.equal(DEFAULT_CARD_LOOK.borderColor, cardEdge(STICKY_PAPER))
  assert.equal(DEFAULT_CARD_LOOK.borderWidth, 2)
  assert.equal(DEFAULT_CARD_LOOK.effect, 'dropShadow')
  for (const fill of ['#f2d695', '#d8e7df', '#123456']) assert.equal(engineCardEdge(fill), cardEdge(fill))
})

test('a new note with no preset is a sticky note; a preset\'s fill stays as chosen, with no effect added', () => {
  const plain = noteAt(presetNoteStyle(null), { x: 0, y: 0 })
  assert.equal(plain.backgroundColor, STICKY_PAPER)
  assert.equal(plain.fontColor, DARK_TEXT)
  assert.deepEqual(plain.filters, { vect: 'postItNote' })
  const branded = noteAt(presetNoteStyle({ categoryStyles: [{ backgroundColor: '#123456' }] }), { x: 0, y: 0 })
  assert.equal(branded.backgroundColor, '#123456')
  assert.equal(branded.filters, undefined)
})

test('Mermaid on a slate with no notes: a flowchart\'s steps are cards, a mind map\'s ideas sticky notes, all in Manrope', () => {
  assert.equal(NOTE_STYLE.backgroundColor, STICKY_PAPER)
  const flow = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask] --> b{Over 500?}\n  b --> c[Pay]\n  style c fill:#cfe3d6')))
  for (const note of flow) {
    assert.equal(note.style.fontFamily, 'Manrope', note.text)
    assert.equal(note.style.effect, 'dropShadow', note.text)
    assert.equal(note.style.borderWidth, 2, note.text)
  }
  const ask = flow.find((n) => n.text === 'Ask'), pay = flow.find((n) => n.text === 'Pay')
  assert.equal(ask.style.backgroundColor, STICKY_PAPER)
  assert.equal(ask.style.borderColor, cardEdge(STICKY_PAPER))
  // The diagram's own fill is kept; its edge is that fill's deeper shade, and the canvas picks its words' colour.
  assert.equal(pay.style.backgroundColor, '#cfe3d6')
  assert.equal(pay.style.borderColor, cardEdge('#cfe3d6'))
  assert.equal(pay.style.foregroundColor, undefined)

  const mind = notesOf(diagramPlans(parseMermaid('mindmap\n  root((Onboarding))\n    a[Accounts]\n    b[Data]')))
  const root = mind.find((n) => n.text === 'Onboarding'), idea = mind.find((n) => n.text === 'Accounts')
  assert.equal(idea.style.effect, 'postItNote')
  assert.equal(idea.style.borderWidth, 0)
  assert.equal(idea.style.fontFamily, 'Manrope')
  // A circle is a deliberate shape: a card.
  assert.equal(root.style.effect, 'dropShadow')
})

test('Mermaid on a slate with notes takes after its last note: its colours, no default look added', () => {
  const look = { backgroundColor: '#ff8800', borderColor: '#112233', foregroundColor: '#000000' }
  const [note] = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask]'), { noteStyle: look }))
  assert.deepEqual(note.style, look)
})

test('a drawn brief\'s steps are cards: their fills kept, rounded, a deeper 2px edge, Manrope, a shadow', () => {
  const board = nativeSlateFromBrief('Intake → Review\nIntake → Ask for details')
  assert.equal(board.nodes.length, 3)
  for (const { options: o } of board.nodes) {
    assert.equal(o.shapeHint, 'roundedrectangle')
    assert.equal(o.borderWidth, 2)
    assert.equal(o.borderColor, cardEdge(o.backgroundColor))
    assert.equal(o.fontFamily, 'Manrope')
    assert.deepEqual(o.filters, { vect: 'dropShadow' })
    assert.equal(o.foregroundColor, '#243b32')
  }
  assert.deepEqual(board.nodes.map((n) => n.options.backgroundColor), ['#f2d695', '#d8e7df', '#d8e7df'])
})

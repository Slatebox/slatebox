// The product's default note looks (owner, 2026-11-30: "sticky notes across all of the homepage", and the app
// matches the site): where nothing names a look, a note is a sticky note and a deliberate shape is a card
// (api/common/note-look.mjs). A person's, a preset's or a slate's own look always wins.
//   node --test scripts/note-look.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { STICKY_PAPER, DARK_TEXT, NOTE_FONT, cardEdge, cardStyle, stickyStyle, cardOptions } from '../web/app/imports/api/common/note-look.mjs'
import { parseMermaid, diagramPlans, lastNoteLook, syncPlans, canonicalFromModel, canonicalGraph, NOTE_STYLE } from '../web/app/imports/api/common/mermaid/index.mjs'
import { createRequire } from 'node:module'
import { nativeSlateFromBrief } from '../web/app/imports/api/common/native-diagram-brief.mjs'
import { STICKY_NOTE, presetNoteStyle, noteAt, dockNoteStyle, presetLook } from '../web/app/imports/ui/common/noteStyle.mjs'
import { contrast, CANVAS } from '../web/app/imports/ui/common/canvasTheme.mjs'
import { DEFAULT_CARD_LOOK, cardEdge as engineCardEdge } from 'slateboxjs/workshops/model'
import { DEFAULT_SWATCHES, DARK_TEXT as PALETTE_DARK_TEXT } from '../web/app/imports/api/common/note-style.mjs'
import { readFileSync, readdirSync } from 'node:fs'

const notesOf = (plan) => plan.plans.flatMap((p) => p.operations).filter((o) => o.kind === 'add_nodes')

test('the two looks: a sticky note (paper, dark words, Manrope, no border, post-it shadow) and a card (fill, deeper 2px edge, shadow)', () => {
  assert.equal(STICKY_PAPER, '#fdeea6')
  assert.equal(STICKY_PAPER, STICKY_NOTE.backgroundColor)
  assert.equal(NOTE_FONT, 'Manrope')
  assert.deepEqual(stickyStyle(), { backgroundColor: '#fdeea6', foregroundColor: DARK_TEXT, fontFamily: 'Manrope', borderWidth: 0, borderOpacity: 0, effect: 'postItNote' })
  assert.deepEqual(cardStyle('#f2d695'), { backgroundColor: '#f2d695', borderColor: cardEdge('#f2d695'), borderWidth: 2, borderOpacity: 1, fontFamily: 'Manrope', effect: 'dropShadow' })
  assert.equal(cardEdge('#fdeea6'), '#90885f')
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

// Review 2026-11-30: the card edge reads (3:1) on every paper, and on the light canvas.
test('a card\'s edge stands at least 3:1 off its paper and off the light canvas', () => {
  for (const swatch of DEFAULT_SWATCHES.filter((s) => contrast(s.colour, '#000000') > 9)) {
    const edge = cardEdge(swatch.colour)
    assert.ok(contrast(edge, swatch.colour) >= 3, `${swatch.name} ${swatch.colour} edge ${edge}: ${contrast(edge, swatch.colour).toFixed(2)}`)
    assert.ok(contrast(edge, CANVAS.light.background) >= 3, swatch.name)
  }
})

// Review 2026-11-30: the sticky note has no border (the owner's sticky, 2026-11-24: "no border"). What sets it off the
// light canvas is its post-it shadow, so that is what is checked there: the shadow is on, and its core (the engine's
// postItNote, black at 50% over the canvas, offset 4px past a 2px blur) stands 3:1 or more off the canvas.
test('the default sticky stands off the light canvas by its shadow, at 3:1 or more', () => {
  const plain = presetNoteStyle(null)
  assert.equal(plain.effect, 'postItNote')
  assert.deepEqual(noteAt(plain, { x: 0, y: 0 }).filters, { vect: 'postItNote' })
  // The engine as the app ships it (its built canvas), wherever its package is installed.
  const dist = new URL('./', import.meta.resolve('slateboxjs/workshops/model'))
  const engine = readdirSync(dist).filter((f) => f.endsWith('.mjs')).map((f) => readFileSync(new URL(f, dist), 'utf8')).join('\n')
  const shadow = /postItNote[^]{0,400}?drop-shadow\(0 (\d+)px (\d+)px rgba\(0,\s*0,\s*0,\s*([\d.]+)\)\)/.exec(engine)
  assert.ok(shadow, 'the engine\'s postItNote is a drop shadow')
  const [, offset, blur, alpha] = shadow.map(Number)
  assert.ok(offset > blur, 'the shadow\'s core shows past its blur')
  const core = Math.round(255 * (1 - alpha))
  const ink = '#' + core.toString(16).padStart(2, '0').repeat(3)
  assert.ok(contrast(ink, CANVAS.light.background) >= 3, `shadow core ${ink} on ${CANVAS.light.background}: ${contrast(ink, CANVAS.light.background).toFixed(2)}`)
  assert.ok(contrast(plain.backgroundColor, CANVAS.dark.background) >= 3)
})

// Review 2026-11-30 (nit): the tool dock's first shape on a fresh slate is the sticky note's, not a flat fill with the
// engine's grey edge; a team's preset adds no effect.
test('the dock\'s first shape on a fresh slate: no border, the post-it shadow', () => {
  assert.deepEqual([dockNoteStyle(null).borderWidth, dockNoteStyle(null).filters], [0, { vect: 'postItNote' }])
  const branded = dockNoteStyle(presetNoteStyle({ categoryStyles: [{ backgroundColor: '#123456' }] }))
  assert.equal(branded.filters, undefined)
  assert.equal(branded.borderWidth, undefined)
})

// Review 2026-11-30: a slate whose last note is the default sticky keeps its look in an import (type, border, shadow),
// not flat Lemon notes.
test('Mermaid takes after a last note\'s whole look: colours, type, border width and shadow', () => {
  const sticky = { options: { id: 'n1', text: 'Hi', backgroundColor: STICKY_PAPER, fontColor: DARK_TEXT, fontFamily: 'Manrope', borderWidth: 0, filters: { vect: 'postItNote' } } }
  const look = lastNoteLook([sticky])
  assert.deepEqual(look, { backgroundColor: STICKY_PAPER, borderColor: undefined, foregroundColor: DARK_TEXT, fontFamily: 'Manrope', borderWidth: 0, effect: 'postItNote' })
  const [note] = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask]'), { noteStyle: look }))
  assert.deepEqual(note.style, { backgroundColor: STICKY_PAPER, foregroundColor: DARK_TEXT, fontFamily: 'Manrope', borderWidth: 0, borderOpacity: 0, effect: 'postItNote' })
})

// Review 2026-11-30: a step a synced diagram adds wears the look its neighbours wear, never flat Lemon.
test('a step a synced diagram adds into a frame wears its neighbours\' card look', () => {
  const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
  let slate = { shareId: 'demo', revision: 1, options: { name: 'Drawn' }, nodes: [] }
  for (const plan of diagramPlans(parseMermaid('flowchart LR\n  subgraph repo["Team"]\n    a["Ask"]\n  end')).plans) slate = applyPlanToJSON(slate, plan, { userMessage: 'import', requireMatches: true }).slate
  const desired = canonicalFromModel(parseMermaid('flowchart LR\n  subgraph repo["Team"]\n    a["Ask"]\n    b["Pay"]\n  end'))
  const synced = syncPlans(desired, { current: slate, base: canonicalGraph(slate) })
  const added = notesOf(synced).filter((op) => op.text === 'Pay')
  assert.equal(added.length, 1, 'the new step is added')
  const ask = slate.nodes.find((n) => n.options.text === 'Ask').options
  for (const op of added) {
    assert.equal(op.style.fontFamily, 'Manrope')
    assert.equal(op.style.effect, 'dropShadow')
    assert.equal(op.style.borderWidth, 2)
    assert.equal(op.style.backgroundColor, ask.backgroundColor)
  }
})

test('a sync onto a slate with no notes of its own to follow adds cards, not flat notes', async () => {
  const { importNoteStyle } = await import('../web/app/imports/api/common/mermaid/plan.mjs')
  const style = importNoteStyle(undefined)
  assert.deepEqual([style.backgroundColor, style.borderColor, style.borderWidth, style.fontFamily, style.effect], [STICKY_PAPER, cardEdge(STICKY_PAPER), 2, 'Manrope', 'dropShadow'])
})

// Review 2026-11-30: on an empty slate a team's preset wins over the default look; the last note wins over both.
test('Mermaid on an empty slate takes the team\'s preset; a team with none gets the default look', () => {
  const preset = presetLook({ categoryStyles: [{ backgroundColor: '#1f5fbf' }], categoryFont: 'Georgia' })
  assert.deepEqual(preset, { backgroundColor: '#1f5fbf', foregroundColor: '#ffffff', fontFamily: 'Georgia' })
  assert.equal(presetLook(null), undefined)
  assert.equal(presetLook({ categoryFont: 'Georgia' }), undefined)
  const [blue] = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask]'), { preset }))
  assert.deepEqual([blue.style.backgroundColor, blue.style.foregroundColor, blue.style.fontFamily, blue.style.effect], ['#1f5fbf', '#ffffff', 'Georgia', undefined])
  const last = { backgroundColor: '#ff8800', borderColor: '#112233', foregroundColor: '#000000' }
  const [orange] = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask]'), { noteStyle: last, preset }))
  assert.equal(orange.style.backgroundColor, '#ff8800')
  const [plain] = notesOf(diagramPlans(parseMermaid('flowchart LR\n  a[Ask]'), { preset: undefined }))
  assert.equal(plain.style.effect, 'dropShadow')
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

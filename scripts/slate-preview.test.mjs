import assert from 'node:assert/strict'
import test from 'node:test'
import { createBudgetWorkshop, nightTransfer, workshopToSlate } from 'slateboxjs/workshops/model'
import { slatePreview } from '../web/app/imports/api/common/slate-preview.mjs'
import { CARD_LOOK_SINCE, cardsPredateLook, workshopNoteStyle, workshopStyle } from '../web/app/imports/api/common/workshop-look.mjs'

const stored = () => ({
  shareId: 'abc', options: { name: 'Design partner pilot · $600 launch budget' }, nodes: [],
  creative: { revision: 2, model: { kind: 'workshop', version: 1, workshop: createBudgetWorkshop() } },
})
const ids = preview => preview.nodes.map(n => n.options.id)

test('a workshop slate is previewed as its canvas draws it: the same notes, in the app’s note style, where the canvas puts them', () => {
  const slate = stored(), before = structuredClone(slate)
  const preview = slatePreview(slate)
  // Exactly the artwork attachWorkshop keeps on the live canvas, at the place an empty slate gives it. This stored
  // slate has no creation time: it was made before the card look, and its boards keep the look they had.
  assert.equal(cardsPredateLook(slate), true)
  const canvas = workshopToSlate(slate.creative.model.workshop, { native: true, origin: { x: 40, y: 40 }, style: workshopStyle([], { plainCards: true }) })
  assert.deepEqual(preview.nodes, canvas.nodes)
  assert.deepEqual(ids(preview).filter(id => /^(lane|card)-/.test(id)),
    ['lane-reserve', 'card-fund-1', 'card-fund-2', 'lane-calls', 'card-fund-0', 'lane-newsletter', 'lane-pilot'])
  for (const lane of ['reserve', 'calls', 'newsletter', 'pilot']) {
    assert.ok(ids(preview).includes('column-' + lane), 'the lane column the canvas draws behind ' + lane)
    assert.ok(ids(preview).includes('caption-' + lane), 'the line under ' + lane)
  }
  const caption = preview.nodes.find(n => n.options.id === 'caption-reserve').options
  assert.equal(caption.text, '$400 · unallocated')
  const card = preview.nodes.find(n => n.options.id === 'card-fund-1').options
  // A slate with no notes of its own draws its cards as a plain canvas note, and its lanes in the
  // app's lane style. (Restated 2026-11-19: cards used to take the lane style.) A slate made before
  // the card look keeps this (review 2026-11-30): its cards are drawn from its model each time.
  assert.equal(card.fontFamily, 'Arial, sans-serif')
  assert.equal(card.backgroundColor, '#f0f0f0')
  assert.equal(card.filters, undefined)
  assert.equal(preview.nodes.find(n => n.options.id === 'lane-reserve').options.fontFamily, 'Manrope')
  assert.equal(preview.options.containerStyle.backgroundColor, '#ffffff')
  assert.equal(preview.drawnFromModel, true)
  assert.deepEqual(slate, before, 'the stored slate is not changed')
})

// Owner 2026-11-30 (the sticky/card look everywhere), and the review: a slate made since the card look draws its cards
// in it; one made before keeps its look, its picture too.
test('a slate made since the card look previews its cards in it (the sticky paper, a 3:1 edge, a shadow); one made before keeps its look', () => {
  const made = (created) => ({ ...stored(), created })
  const card = (slate) => slatePreview(slate).nodes.find(n => n.options.id === 'card-fund-1').options
  const fresh = card(made(CARD_LOOK_SINCE + 60_000))
  assert.deepEqual([fresh.backgroundColor, fresh.borderColor, fresh.borderWidth, fresh.fontFamily, fresh.filters], ['#fdeea6', '#90885f', 2, 'Manrope', { vect: 'dropShadow' }])
  for (const old of [made(CARD_LOOK_SINCE - 60_000), made(new Date(CARD_LOOK_SINCE - 86_400_000)), stored()]) {
    const plain = card(old)
    assert.deepEqual([plain.backgroundColor, plain.fontFamily, plain.filters], ['#f0f0f0', 'Arial, sans-serif', undefined])
  }
  // A new slate not saved yet (no creation time, no board) wears the card look when a board is added.
  assert.equal(cardsPredateLook({ shareId: 'n', options: {}, nodes: [] }), false)
  assert.equal(cardsPredateLook({ ...stored(), created: CARD_LOOK_SINCE }), false)
})

test('the preview follows the saved model after a move', () => {
  const slate = stored()
  slate.creative.model.workshop.cards.find(card => card.id === 'fund-1').laneId = 'newsletter'
  const preview = slatePreview(slate)
  const moved = preview.nodes.find(n => n.options.id === 'card-fund-1').options
  const lane = preview.nodes.find(n => n.options.id === 'lane-newsletter').options
  assert.equal(moved.xPos, lane.xPos)
  assert.equal(preview.nodes.find(n => n.options.id === 'caption-newsletter').options.text, '$200 · 1 placement')
})

test('a map is previewed with its stations joined, as on the canvas', () => {
  const preview = slatePreview({ options: {}, nodes: [], creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop: nightTransfer } } })
  const links = preview.nodes.flatMap(n => n.relationships.associations.map(link => link.parentId + '>' + link.childId))
  assert.ok(links.length > 0)
  assert.ok(links.every(link => /^column-.+>column-.+$/.test(link)), 'lines run between station zones')
})

test('a drawing that later gained a workshop shows both: its own notes, and the workshop beside them', () => {
  const note = (id, xPos) => ({ options: { id, text: 'Kept', xPos, yPos: 300, width: 150, height: 80 }, relationships: { associations: [] } })
  const drawing = slatePreview({ options: { containerStyle: { backgroundColor: '#eeeee3' } }, nodes: [note('a', 100)] })
  assert.deepEqual(drawing.nodes, [note('a', 100)])
  assert.equal(drawing.options.containerStyle.backgroundColor, '#eeeee3')
  assert.equal(drawing.drawnFromModel, undefined)

  const both = slatePreview({ ...stored(), nodes: [note('a', 100), note('b', 500)], nativeCanvasDrawing: true })
  assert.deepEqual(both.nodes.slice(0, 2), [note('a', 100), note('b', 500)], 'the drawing keeps its own notes, first and unchanged')
  const workshop = both.nodes.slice(2)
  assert.ok(workshop.length > 0 && workshop.every(n => /^(lane|card|caption|column)-/.test(n.options.id)))
  // To the right of the drawing's rightmost note (500 + 150), level with its top: where the canvas puts it.
  assert.equal(Math.min(...workshop.map(n => n.options.xPos)), 650 + 80 + 2)
  assert.equal(Math.min(...workshop.map(n => n.options.yPos)), 300)

  // A slate that has recorded where its workshop sits is previewed with the workshop there.
  const placed = slatePreview({ ...stored(), options: { workshopOrigin: { x: 1000, y: -200 } }, nodes: [note('a', 100)] })
  assert.equal(Math.min(...placed.nodes.slice(1).map(n => n.options.xPos)), 1002)
  assert.equal(Math.min(...placed.nodes.slice(1).map(n => n.options.yPos)), -200)
})

test('a stored note that carries a workshop note’s name is the slate’s own note: it is drawn, once, and so is the workshop’s', () => {
  const mine = { options: { id: 'card-fund-1', text: 'A note of my own', xPos: 0, yPos: 0, width: 10, height: 10 }, relationships: { associations: [] } }
  const preview = slatePreview({ ...stored(), nodes: [mine] })
  assert.deepEqual(preview.nodes.filter(n => n.options.id === 'card-fund-1'), [mine])
  assert.equal(preview.nodes.filter(n => n.options.text === 'Second $200').length, 1)
})

test('a slate whose model cannot be drawn still previews without throwing', () => {
  for (const creative of [{ model: { kind: 'listening-room', mix: 0.4 } }, { model: { kind: 'workshop', workshop: { lanes: 'nope' } } }, { model: null }, undefined]) {
    const preview = slatePreview({ options: {}, creative })
    assert.deepEqual(preview.nodes, [])
    assert.equal(preview.options.containerStyle.backgroundColor, '#ffffff')
  }
})

test('a slate whose own notes already carry workshop names is previewed with all of them and the whole workshop', () => {
  const note = id => ({ options: { id, text: 'Mine: ' + id, xPos: 0, yPos: 0, width: 150, height: 80 }, relationships: { associations: [] } })
  const preview = slatePreview({ ...stored(), nodes: [note('card-fund-1'), note('lane-reserve'), note('plain')], nativeCanvasDrawing: true })
  // The slate's own three notes, first and unchanged.
  assert.deepEqual(preview.nodes.slice(0, 3), [note('card-fund-1'), note('lane-reserve'), note('plain')])
  const all = ids(preview)
  assert.equal(new Set(all).size, all.length, 'no two notes of the preview share an id')
  // The workshop's own notes of those names are drawn under other ids, with the workshop's text.
  const workshop = preview.nodes.slice(3)
  assert.equal(workshop.find(n => n.options.id === 'card-fund-1--2').options.text, 'Second $200')
  assert.equal(workshop.find(n => n.options.id === 'lane-reserve--2').options.text, createBudgetWorkshop().lanes.find(lane => lane.id === 'reserve').label)
  assert.equal(workshop.length, slatePreview(stored()).nodes.length)
})


test('cards are drawn as the slate’s own notes: the first note with words on it, or the card look on a slate with none', async () => {
  const { workshopCardLook, workshopStyle } = await import('../web/app/imports/api/common/workshop-look.mjs')
  // The note a new slate starts with (createSlate.js): stored in v1 form.
  const welcome = { options: { id: 'w', text: 'Welcome!', xPos: 0, yPos: 0, width: 140, height: 60, backgroundColor: '#699bc3',
    foregroundColor: 'rgba(255, 255, 255, 0.87)', fontFamily: 'Manrope', fontSize: '14pt', vectorPath: 'roundedrectangle', borderWidth: 0 }, relationships: { associations: [] } }
  assert.deepEqual(workshopCardLook([{ options: { id: 'e', text: '' } }, welcome]), {
    backgroundColor: '#699bc3', textColor: 'rgba(255, 255, 255, 0.87)', fontFamily: 'Manrope', fontSize: 19, borderWidth: 0, cornerRadius: 10,
  })
  // A live note, as the engine holds it.
  assert.deepEqual(workshopCardLook([{ options: { text: 'Hi', backgroundColor: '#f0f0f0', fontColor: '#000000', fontFamily: 'Arial, sans-serif', fontSize: 14, borderColor: '#cccccc', borderWidth: 1, shape: 'rectangle' } }]),
    { backgroundColor: '#f0f0f0', textColor: '#000000', fontFamily: 'Arial, sans-serif', fontSize: 14, borderColor: '#cccccc', borderWidth: 1, cornerRadius: 0 })
  // A slate with no notes, made before the card look: the engine's plain note, the one a double-click makes.
  assert.deepEqual(workshopCardLook([], { plainCards: true }), { backgroundColor: '#f0f0f0', textColor: '#000000', fontFamily: 'Arial, sans-serif', fontSize: workshopNoteStyle.fontSize, borderColor: '#cccccc', borderWidth: 1, cornerRadius: 0 })
  assert.equal(workshopStyle([], { plainCards: true }).card.backgroundColor, '#f0f0f0')
  assert.equal(workshopStyle([], { plainCards: true }).plainCards, true)
  // Made since (owner 2026-11-30, the sticky/card look everywhere): the card look (the engine's DEFAULT_CARD_LOOK)
  // in the app's note type.
  assert.deepEqual(workshopCardLook([]), { backgroundColor: '#fdeea6', textColor: '#1b1f1d', fontFamily: 'Manrope', fontSize: workshopNoteStyle.fontSize,
    borderColor: '#90885f', borderWidth: 2, cornerRadius: 10, effect: 'dropShadow' })
  assert.equal(workshopStyle([]).card.backgroundColor, '#fdeea6')
  assert.equal(workshopStyle([]).plainCards, undefined)
  // (what was a card, kept as a note when its board was deleted under somebody's writing: the board comes back in its own look)
  const kept = { options: { ...welcome.options, id: 'kept-card-a1-x7k2m9qz', text: 'Book the room' } }
  assert.deepEqual(workshopStyle([kept]), workshopStyle([]))
  assert.deepEqual(workshopStyle([kept, welcome]), workshopStyle([welcome]))
  // A note's shadow comes with its look, on a slate made since the card look only.
  const sticky = [{ options: { text: 'Hi', backgroundColor: '#fdeea6', fontColor: '#1b1f1d', filters: { vect: 'postItNote' } } }]
  assert.equal(workshopCardLook(sticky).effect, 'postItNote')
  assert.equal(workshopCardLook(sticky, { plainCards: true }).effect, undefined)
  // The preview of a slate with a note draws its cards in that note's colors, as the canvas does.
  // (a board stored before its look was kept with it: the note stands on its left, so it was there first)
  const held = { ...stored(), nodes: [welcome], nativeCanvasDrawing: true }
  const preview = slatePreview({ ...held, options: { ...held.options, workshopOrigin: { x: 220, y: 0 } } })
  const card = preview.nodes.find(n => n.options.id === 'card-fund-1').options
  assert.equal(card.backgroundColor, '#699bc3')
  assert.equal(card.foregroundColor, 'rgba(255, 255, 255, 0.87)')
  const lane = preview.nodes.find(n => n.options.id === 'lane-reserve').options
  assert.equal(lane.foregroundColor, workshopNoteStyle.textColor)
  // No place stored to tell by: the board's own look.
  assert.equal(slatePreview(held).nodes.find(n => n.options.id === 'card-fund-1').options.backgroundColor, '#f0f0f0')
})

// A board keeps the look it was made in. Until 2026-12-31 its cards took the look of the slate's first note at every opening: a drawing that
// landed beside a board gave them its title's dark fill and big letters once the slate was loaded again, and one card lay over the next.
const TITLE = { options: { id: 'plan-titulo', text: 'PLAN DE LANZAMIENTO', xPos: 1340, yPos: -4, width: 740, height: 116, backgroundColor: '#163b5c', foregroundColor: '#ffffff', fontFamily: 'Inter', fontSize: 26, borderWidth: 0, vectorPath: 'roundedrectangle' }, relationships: { associations: [] } }
const STICKY = { options: { id: 'mine', text: 'Our colors', xPos: 0, yPos: 40, width: 200, height: 120, backgroundColor: '#ffd1dc', foregroundColor: '#222222', fontFamily: 'Inter', fontSize: 30, borderWidth: 0, vectorPath: 'roundedrectangle' }, relationships: { associations: [] } }
const cardsOf = (slate) => slatePreview(slate).nodes.map(({ options }) => options).filter(({ id }) => /(^|:)card-/.test(id)).map(({ id, height, backgroundColor, fontFamily, fontSize }) => ({ id, height, backgroundColor, fontFamily, fontSize }))
const NEW = CARD_LOOK_SINCE + 864e5

test('a board keeps its own look whatever is drawn beside it later, a board made before that was kept with it too', async () => {
  const { componentPlacing } = await import('../web/app/imports/api/common/component-add.mjs'), week = () => ({ version: 1, title: 'Lanzamiento', lanes: [{ id: 'a', label: 'Preparación' }, { id: 'b', label: 'Listo' }], cards: [{ id: 'c1', label: 'Definir la propuesta de valor', laneId: 'a' }, { id: 'c2', label: 'Preparar la ficha en tiendas', laneId: 'a' }] })
  const made = componentPlacing({ nodes: [] }, week()), slate = { created: NEW, options: { workshopOrigin: made.origin }, nodes: [], creative: made.set.creative }
  const old = structuredClone(slate); delete old.creative.cards // (as every board stored until now)
  for (const one of [slate, old]) {
    const alone = cardsOf(one), after = cardsOf({ ...one, nodes: [TITLE] })
    assert.equal(alone.length, 2)
    assert.deepEqual(after, alone, 'a title drawn beside it changes nothing')
    assert.deepEqual(cardsOf({ ...one, nodes: [TITLE], options: { workshopOrigin: { x: 3000, y: 0 } } }).map((card) => [card.fontFamily, card.fontSize]), alone.map((card) => [card.fontFamily, card.fontSize]), 'its letters are its own wherever it stands')
  }
  // moved past the drawing by hand: what was kept with it still says so
  assert.deepEqual(cardsOf({ ...slate, nodes: [TITLE], options: { workshopOrigin: { x: 3000, y: 0 } } }), cardsOf(slate))
})

test('a board put on a slate that has notes takes their colors then and keeps them, never their letters or their size', async () => {
  const { componentPlacing } = await import('../web/app/imports/api/common/component-add.mjs')
  const board = { version: 1, title: 'Ours', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'a' }] }
  const first = componentPlacing({ nodes: [STICKY] }, structuredClone(board)), slate = { created: NEW, options: { workshopOrigin: first.origin }, nodes: [STICKY], creative: first.set.creative }
  const [card] = cardsOf(slate)
  assert.deepEqual([card.backgroundColor, card.fontFamily, card.fontSize, card.height], ['#ffd1dc', 'Manrope', 18, 76])
  // the note changed, went, or stands behind a title now; and a second board made from here on has its own answer
  for (const nodes of [[TITLE, STICKY], [TITLE], [], [{ ...STICKY, options: { ...STICKY.options, backgroundColor: '#000000' } }]]) assert.deepEqual(cardsOf({ ...slate, nodes }), [card])
  // stored before it was kept: the note that was there stands on the board's left, whatever comes first now
  const old = structuredClone(slate); delete old.creative.cards
  assert.deepEqual(cardsOf({ ...old, nodes: [TITLE, STICKY] }), [card])
  const second = componentPlacing({ ...slate, nodes: [TITLE] }, structuredClone(board))
  assert.equal(second.set['boards.' + second.boardId].cards.backgroundColor, '#163b5c')
})

test('a card a person gave a look of its own keeps it', async () => {
  const board = { version: 1, title: 'Ours', lanes: [{ id: 'a', label: 'To do' }, { id: 'b', label: 'Done' }], cards: [{ id: 'c1', label: 'One', laneId: 'a', look: { backgroundColor: '#112233', textColor: '#ffffff' } }], look: 'studio' }
  const slate = { created: NEW, options: { workshopOrigin: { x: 40, y: 40 } }, nodes: [TITLE], creative: { revision: 0, model: { kind: 'workshop', version: 1, workshop: board } } }
  assert.equal(cardsOf(slate)[0].backgroundColor, '#112233')
})

test('the library slates whose board was made to look like their notes keep that, the copies made until now too', async () => {
  const { leadsCards } = await import('../web/app/imports/api/common/workshop-look.mjs'), { librarySlateContent } = await import('../web/app/server/library/slate-pack.mjs')
  const { LIBRARY_SLATES } = await import('../web/app/imports/api/common/library-slates/index.mjs'), { applyPlanToJSON } = await import('slateboxjs/operations')
  const withBoard = LIBRARY_SLATES.filter((entry) => typeof entry.board === 'function')
  assert.ok(withBoard.length >= 6)
  for (const entry of withBoard) {
    const { slate } = librarySlateContent(entry, applyPlanToJSON), lead = slate.nodes.find(({ options }) => String(options.text ?? '').trim()).options
    assert.ok(leadsCards(lead.id), `${entry.slug}: ${lead.id}`)
    const now = { ...slate, created: NEW }, old = structuredClone(now); delete old.creative.cards
    assert.equal(cardsOf(now)[0].backgroundColor, lead.backgroundColor, entry.slug)
    assert.deepEqual(cardsOf(old), cardsOf(now), entry.slug)
  }
})

import { DEFAULT_CARD_LOOK, DEFAULT_NOTE_STYLE, workshopCardLookOf } from 'slateboxjs/workshops/model'
import { KEPT_NOTE } from './kept-note.mjs'

// How a workshop's lanes are drawn on the app's canvas: the family, size and corners of the
// note a new slate starts with (createSlate.js), with dark text because lanes keep the
// workshop's own pale fills. Cards are drawn in the look their board was made in (workshopStyle below).
export const workshopNoteStyle = {
  fontFamily: 'Manrope',
  fontSize: 18,
  laneFontSize: 20,
  captionFontSize: 14,
  textColor: '#1d2b2a',
  borderColor: '#c5ccc4',
  borderWidth: 1,
  cornerRadius: 10,
}

const lanePitch = 244

// How many lanes sit side by side on a canvas this wide. One to a row on a phone, so card text
// stays at its full size; on a wider canvas as many as fit at 70% or more. A map keeps its
// stations where its author put them; one made in the studio look goes one step under the other on a phone.
export function lanesPerRow(width, workshop) {
  const lanes = workshop.lanes.length
  if (workshop.lanes[0].station && !(workshop.look && width < 600)) return undefined
  if (width < 600) return 1
  const fit = Math.floor(width / (lanePitch * 0.7))
  return fit >= lanes ? undefined : Math.max(2, fit)
}

// The layout a board of columns is drawn in on a canvas this wide. On a phone a board made in the studio look has
// columns as wide as the screen leaves (342 of 390 points, 24 free on each side), as its steps and its lines have.
export function columnLayout(width, workshop) {
  const perRow = lanesPerRow(width, workshop)
  return { lanesPerRow: perRow, ...(workshop.look && perRow === 1 && { laneWidth: 342 }) }
}

// Where the workshop sits on a slate that has not recorded a place for it: to the right of the
// slate's own notes, level with their top, or near the corner of an empty slate. The same rule
// attachWorkshop applies on the canvas.
export function workshopOrigin(options, nodes) {
  const saved = options?.workshopOrigin
  if (Number.isFinite(saved?.x) && Number.isFinite(saved?.y)) return { x: saved.x, y: saved.y }
  const notes = (nodes ?? []).filter(node => Number.isFinite(node?.options?.xPos) && Number.isFinite(node?.options?.yPos))
  if (!notes.length) return { x: 40, y: 40 }
  const right = Math.max(...notes.map(({ options: o }) => o.xPos + (Number(o.width) || 0)))
  const top = Math.min(...notes.map(({ options: o }) => o.yPos))
  return { x: Math.round(right + 80), y: Math.round(top) }
}

// A note's type size as the canvas reads it: a number of pixels, or "14pt" as createSlate stores it.
function pixels(size) {
  if (typeof size === 'number') return size
  const match = /^([\d.]+)\s*(pt|px)?$/.exec(String(size ?? '').trim())
  if (!match) return undefined
  return Math.round(Number(match[1]) * (match[2] === 'pt' ? 4 / 3 : 1))
}

// When the card look (the engine's DEFAULT_CARD_LOOK) became the board's default (owner 2026-11-30: the
// sticky/card look everywhere). A board's cards are never stored: they are drawn from its model each time
// a slate opens or its picture is drawn. So a slate made before this keeps the look its boards had then
// (cardsPredateLook), and only slates made since wear the card look.
export const CARD_LOOK_SINCE = Date.UTC(2026, 11, 1, 2, 0)

/**
 * Whether a slate's boards were made before the card look: its creation time (`created`, milliseconds or a
 * Date) is earlier than CARD_LOOK_SINCE, or it holds a board and has no creation time at all (a slate so old
 * the event log cannot date it). A new slate not saved yet holds no board and has none: it wears the card look.
 */
export function cardsPredateLook(slate) {
  const created = slate?.created instanceof Date ? slate.created.getTime() : Number(slate?.created)
  if (slate?.created !== undefined && slate?.created !== null && Number.isFinite(created)) return created < CARD_LOOK_SINCE
  const holdsBoard = slate?.creative?.model?.kind === 'workshop' || Object.values(slate?.boards ?? {}).some(b => b?.model?.kind === 'workshop')
  return holdsBoard
}

// The note a slate's cards follow: its first with words on it (never a comment note, a picture, or what was a card itself).
const followed = (nodes) => (nodes ?? []).map(node => node?.options ?? {}).find(o => String(o.text ?? '').trim() && !o.isComment && !o.image && !String(o.id ?? '').startsWith(KEPT_NOTE))

// The shadows a card takes from the slate's note it follows.
const CARD_EFFECTS = ['postItNote', 'dropShadow']

// What a card that follows these notes looks like: the first one with words on it, its shadow included, so a card and
// a note side by side are the same kind of thing (which notes a board follows: workshopStyle below). With none, the card
// look (the engine's DEFAULT_CARD_LOOK: the sticky paper, a 2px edge in a deeper shade of it, rounded corners, a soft
// shadow; common/note-look.mjs), in the app's note type. A slate made before the card look (`plainCards`,
// cardsPredateLook) draws them as it did then: the engine's plain note, no shadow.
// Accepts stored notes (xPos, foregroundColor, vectorPath) and live ones (x, fontColor, shape).
export function workshopCardLook(nodes, { plainCards = false } = {}) {
  const note = followed(nodes)
  if (!note) {
    // At the app's reading size, so a card on a phone stays readable at 100%.
    if (!plainCards) return { ...DEFAULT_CARD_LOOK, fontFamily: workshopNoteStyle.fontFamily, fontSize: workshopNoteStyle.fontSize }
    const plain = DEFAULT_NOTE_STYLE
    return { backgroundColor: plain.backgroundColor, textColor: plain.fontColor, fontFamily: plain.fontFamily, fontSize: workshopNoteStyle.fontSize,
      borderColor: plain.borderColor, borderWidth: plain.borderWidth, cornerRadius: 0 }
  }
  // A sticky note's own outline is a note's, never a card's: a board beside it keeps its rounded cards.
  const rounded = [note.vectorPath, note.shape, note.shapeHint].some(value => /rounded|^stickynote-curl$/i.test(String(value ?? '')))
  const look = workshopCardLookOf({
    backgroundColor: note.backgroundColor, textColor: note.fontColor ?? note.foregroundColor, fontFamily: note.fontFamily,
    fontSize: pixels(note.fontSize), borderColor: note.borderColor, borderWidth: note.borderWidth,
  })
  const effect = !plainCards && CARD_EFFECTS.includes(note.filters?.vect) ? note.filters.vect : undefined
  return look || rounded ? { ...look, cornerRadius: rounded ? workshopNoteStyle.cornerRadius : 0, ...(effect && { effect }) } : undefined
}

// The whole look of the first note with words among these, letters too, or null.
const wholeLook = (nodes) => (followed(nodes) ? workshopCardLook(nodes) ?? null : null)

/**
 * What a board's cards take over from the slate it is put on, once, when it is made: the first note's colors, edge, corners and
 * shadow, or null for the board's own look. Kept beside its model (`cards`), so nothing drawn or moved later changes it. Never
 * the letters: a card's type and height are the board's own.
 */
export function cardsMade(nodes) {
  const { fontFamily: _family, fontSize: _size, ...colors } = wholeLook(nodes) ?? {}
  return Object.keys(colors).length ? colors : null
}

// The notes six library slates have for their board to look like (library-slates), and a lesson's question over its board (server/learn/course-pack.mjs).
const LEADS = new Set(['sync-checkin-note-1', 'okr-key-now', 'rel-key-now', 'rfc-questions', 'retro-step-1', 'sprint-step-1'])
/** Whether this note was made for a board's cards to look like. */
export const leadsCards = (id) => LEADS.has(id) || /-prompt$/.test(String(id ?? ''))

/**
 * The same for a board stored before that was kept with it (2026-12-31). A course's and a library slate's board was made together
 * with its notes to look like them: it keeps all of that. Any other follows a note that was there before it, as it has: a board is
 * put on the right of what a slate holds, and what is drawn later comes on the board's right, so only a note wholly on its left is
 * surely older. Its letters too: long cards were laid out in them, and in the board's own larger ones a card can grow over the next.
 * With no such note, or no place stored to tell by, the board's own look.
 */
function cardsBefore(nodes, { origin, learn }) {
  if (learn) return wholeLook(nodes)
  const lead = (nodes ?? []).find((node) => leadsCards(node?.options?.id))
  if (lead) return wholeLook([lead])
  return wholeLook((nodes ?? []).filter(({ options: o } = {}) => o && (o.x ?? o.xPos) + Number(o.width) <= origin?.x))
}

/** What tells how a stored board's cards look (workshopStyle `board`). `board`: as slateBoards has it; the first one's place only where the slate stored one. */
export const boardLook = (slate, { id, cards, learn, origin }) => ({ cards, learn, origin: id === 'main' ? slate?.options?.workshopOrigin : origin })

// The style a workshop is drawn in on a slate holding `nodes`: the lanes in the app's lane style, the cards in the look the
// board was made in. `board`: the board as it is stored (boardLook); left out, one that is being made now. `plainCards`: the
// slate was made before the card look, and every board on it (a kit's too) draws its cards as it did then. `cardDefault`: the
// cards follow no note, so a board made in the studio look (Workshop.look) gives them their column's own paper.
export function workshopStyle(nodes, { plainCards = false, board } = {}) {
  const kept = !board ? cardsMade(nodes) : board.cards === undefined ? cardsBefore(nodes, board) : board.cards
  if (!kept) return { ...workshopNoteStyle, card: workshopCardLook([], { plainCards }), cardDefault: true, ...(plainCards && { plainCards: true }) }
  const { effect, ...look } = kept, { fontFamily, fontSize } = workshopNoteStyle
  return { ...workshopNoteStyle, card: { fontFamily, fontSize, ...look, ...(effect && !plainCards && { effect }) }, ...(plainCards && { plainCards: true }) }
}

/** The style each of a slate's boards is drawn in, from its own notes: (board as slateBoards has it) → style. */
export const boardsStyle = (own, slate) => (board) => workshopStyle(own, { plainCards: cardsPredateLook(slate), board: boardLook(slate, board) })

/** The style each board on a canvas was drawn in: engine → Map(board id → style). */
export const drawnStyles = new WeakMap()

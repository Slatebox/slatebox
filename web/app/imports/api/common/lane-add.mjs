// A card added on the board itself ("+ Add a card" under each column's cards): which boards take one, the change it is sent
// as, and where it will stand. The page (ui/components/workshop/laneAdd.mjs) and the server (server/methods/workshop-play.mjs)
// read the same rules here, so what the page offers is what the server takes.
import { applyWorkshopEdits, workshopLanePlaces, workshopLayout } from 'slateboxjs/workshops/model'

/** The most a card's words can be when they come from the board (workshop-play.mjs `words`). */
export const CARD_WORDS = 200
/** The most a card holds (the engine's cards; scripts/board-add-card.test.mjs holds the two together). */
export const CARD_HOLDS = 80

/**
 * Whether the board has columns a person fills with cards: a board of plain columns, or a sales pipeline. Not a map (its cards
 * travel), a check or a question to answer (its cards are the answers), nor a board whose cards are numbers, dates or places.
 */
export const takesNewCards = (board) => Boolean(board?.lanes?.length) && !board.lanes[0].station && !board.quiz && !board.callout && (!board.kind || board.kind === 'pipeline')

/** What was typed, as a card keeps it: one line, no space around it. Never cut: a card that is too long is said to be (wordsLeft). */
export const cardWords = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/** What to say of a card's length while it is written: null while there is room, `over` once it holds no more. */
export function wordsLeft(words) {
  if (words.length <= CARD_HOLDS - 10) return null
  const over = words.length > CARD_HOLDS
  return { over, text: `${words.length} of ${CARD_HOLDS} characters${over ? '. Make it shorter to add it.' : ''}` }
}

/**
 * A name of its own for a new card: the page gives it, and the server keeps it. So the card is the same one on both from
 * the start, whoever else adds one at that moment, and a change that arrives twice makes one card.
 */
export const newCardId = () => 'c' + Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => (n % 36).toString(36)).join('')

/** The change that adds a card with `label`, called `cardId`, to the end of a column. */
export const addCardChange = (laneId, label, cardId) => ({ edits: [{ kind: 'add_card', lane: { id: laneId }, label }], laneId, ...(cardId && { cardId }) })

const only = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).sort().join() === keys
/** Whether edits are that change and nothing more: one card, a column by its id, words. */
export const isCardAdd = (edits) => Array.isArray(edits) && edits.length === 1 && edits[0]?.kind === 'add_card' && only(edits[0], 'kind,label,lane') &&
  only(edits[0].lane, 'id') && typeof edits[0].label === 'string' && Boolean(cardWords(edits[0].label)) && edits[0].label.length <= CARD_WORDS

/** `after` (`before` and one card more) with that card called `cardId`. */
export function nameNewCard(before, after, cardId) {
  const had = new Set(before.cards.map((card) => card.id))
  return { ...after, cards: after.cards.map((card) => (had.has(card.id) ? card : { ...card, id: cardId })) }
}

/** The board with the card on it, by its own rules: { workshop, cardId }, or { reason } when it takes none there. */
export function withNewCard(board, laneId, label, cardId = null) {
  if (!takesNewCards(board)) return { reason: 'Cards are not added to this board here.' }
  const made = applyWorkshopEdits(board, addCardChange(laneId, label).edits)
  if ('refused' in made) return { reason: made.refused.reason }
  if (cardId) return { workshop: nameNewCard(board, made.workshop, cardId), cardId }
  const had = new Set(board.cards.map((card) => card.id))
  return { workshop: made.workshop, cardId: made.workshop.cards.find((card) => !had.has(card.id))?.id }
}

/**
 * Where the next card of each column will stand (board coordinates): [{ laneId, column, slot, reason }]. A column is always
 * drawn one card taller than the fullest one, so the place under its last card is free. `reason`: why it takes none (full);
 * `bin`: it is where cards are thrown away, so it does not ask for new ones.
 * `kit`: a pipeline's own drawing (slateboxjs/boards), which says where its cards stand.
 */
export function cardSlots(board, layout, kit = null) {
  if (!takesNewCards(board)) return []
  const { row, top, height } = workshopLayout
  const places = kit ? null : new Map(workshopLanePlaces(board, { layout }).places.map((place) => [place.laneId, place]))
  const parts = kit ? kit.places(board, layout).parts : null
  const bins = new Set((board.behaviour?.rules ?? []).filter((rule) => rule.kind === 'bin' && rule.on !== false).map((rule) => rule.lane))
  return board.lanes.map((lane) => {
    const made = withNewCard(board, lane.id, 'New card')
    if (kit) {
      const column = parts.find((part) => part.name === 'column-' + lane.id)
      const next = made.cardId && kit.places(made.workshop, layout).parts.find((part) => part.name === 'card-' + made.cardId)
      return { laneId: lane.id, column: box(column), slot: next ? box(next) : null, reason: made.reason ?? null }
    }
    const place = places.get(lane.id), held = board.cards.filter((card) => card.laneId === lane.id).length
    return { laneId: lane.id, column: { ...box(place), top: place.y + top }, slot: { x: place.x + 8, y: place.y + top + held * row, width: place.width - 16, height }, reason: made.reason ?? null }
  }).map((one) => ({ ...one, bin: bins.has(one.laneId), column: { ...one.column, top: one.column.top ?? one.column.y + top } }))
}
const box = ({ x, y, width, height }) => ({ x, y, width, height })

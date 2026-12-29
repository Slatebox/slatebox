// Deleting a board: the words every way of it says (its menu, the Delete key, the conversation, an agent), and what counts as
// a board of one's own on a student's copy of a class's slate. The server's part is server/boards-away.
import { MAIN_BOARD } from './slate-boards.mjs'

export const BOARD_AWAY_WORDS = Object.freeze({
  menu: 'Board menu',
  remove: 'Delete board',
  keep: 'Keep it',
  undo: 'Undo',
  label: 'Delete the board',
  gone: 'This board is off the slate already.',
  taken: 'Something else stands where that board was, so it stays off.',
  full: 'This slate holds as many boards as it can now, so the board stays off. Delete another one first.',
  late: 'That board was deleted too long ago to bring it back.',
  view: 'You can look at this slate, not change it.',
  ofClass: 'Only whoever runs this class can delete this board.',
  ofTeacher: 'This board came with your teacher’s slate, so it stays.',
  failed: 'The board could not be deleted. Try again.',
})

const cards = (n) => (n === 1 ? '1 card' : `${n} cards`)
const quoted = (title) => `“${String(title || 'Board').trim() || 'Board'}”`

/** What is asked before a board with others' work goes: { title, words }. */
export const boardAwayAsk = ({ title, cards: n = 0 }) => ({
  title: `Delete ${quoted(title)}?`,
  words: n ? `Others worked on this board. Its ${cards(n)} ${n === 1 ? 'goes' : 'go'} with it. Undo brings all of it back.` : 'Others worked on this board. Undo brings it back.',
})
/** What is said once it is off. */
export const boardAwaySaid = ({ title }) => `Deleted ${quoted(title)}.`

/**
 * Whether a board on a student's own copy of a class's slate is one they added themselves: it was put there after the copy was
 * made. (A copy keeps the time its boards were made at. A first board without one came with the slate.)
 */
export function addedToCopy(slate, board) {
  const made = Number(new Date(slate?.created ?? NaN)), added = Number(new Date(board?.createdAt ?? NaN))
  return Number.isFinite(made) && Number.isFinite(added) && added > made
}

/** The canvas's names of a board's cards: how comments and dots name them. */
export const cardNotesOf = (board) => (board?.model?.workshop?.cards ?? []).map((card) => `${board.id === MAIN_BOARD ? '' : board.id + ':'}card-${card.id}`)

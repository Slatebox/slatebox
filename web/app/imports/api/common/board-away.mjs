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
  changed: 'The slate changed since you read it. Read it again, then delete the board.',
  taken: 'Something else stands where that board was, so it stays off.',
  full: 'This slate holds as many boards as it can now, so the board stays off. Delete another one first.',
  late: 'That board was deleted too long ago to bring it back.',
  waits: 'Keep or discard what waits here first, then ask again.',
  stays: 'The board stays.',
  view: 'You can look at this slate, not change it.',
  ofClass: 'Only whoever runs this class can delete this board.',
  ofTeacher: 'This board came with your teacher’s slate, so it stays.',
  byPerson: 'A whole board is deleted by the person themselves: they say "delete this board" in Ask Slatebox, or choose Delete board in the board\'s menu. Tell them so.',
  failed: 'That did not work. Try again.',
})

/** The page's own event: a Keep of this person took boards off. detail: { shareId, gone: boardsKeptOff }. */
export const BOARDS_KEPT_OFF = 'slatebox:boards-kept-off'

const cards = (n) => (n === 1 ? '1 card' : `${n} cards`)
const quoted = (title) => `“${String(title || 'Board').trim() || 'Board'}”`

const named = ({ title, cards: n = 0 }) => `${quoted(title)}${n ? ` with its ${cards(n)}` : ''}`
/** What keeping an agent's wish to delete a board does, in words. */
export const boardGoes = (board) => `Deletes the board ${named(board)}. Undo brings it back.`
const boardsGo = (boards) => (boards.length < 2 ? boards.map(boardGoes).join('')
  : `Deletes ${boards.length} boards: ${boards.slice(0, -1).map(named).join(', ')} and ${named(boards.at(-1))}. Undo brings them back.`)

/**
 * What keeping all of these waiting actions of one agent does that the canvas doesn't show, in words, '' for nothing: every board it
 * deletes, by name, and the real size the slate ends with (the latest). actions: as published (publicAction alsoSets), oldest first.
 */
export function alsoDone(actions) {
  const boards = [], sizes = []
  for (const { items, alsoSets } of actions ?? []) {
    const going = (items ?? []).filter((item) => item.kind === 'board' && item.state === 'pending')
    boards.push(...going)
    const size = going.reduce((words, board) => words.replace(boardGoes(board), ''), alsoSets ?? '').trim()
    if (size) sizes.push(size)
  }
  return [boardsGo(boards), sizes.at(-1)].filter(Boolean).join(' ')
}

/** What is asked before a board with others' work goes: { title, words }. */
export const boardAwayAsk = ({ title, cards: n = 0 }) => ({
  title: `Delete ${quoted(title)}?`,
  words: n ? `Others worked on this board. Its ${cards(n)} ${n === 1 ? 'goes' : 'go'} with it. Undo brings all of it back.` : 'Others worked on this board. Undo brings it back.',
})
/** What is said once it is off. */
export const boardAwaySaid = ({ title }) => `Deleted ${quoted(title)}.`
/** What a person agrees to before an agent that edits directly takes a board off. */
export const boardAwayAgreed = ({ title, cards: n = 0 }) => `Deletes the board ${quoted(title)}${n ? ` with its ${cards(n)}` : ''}.`
export const boardAwayReply = (gone) => `${boardAwaySaid(gone)} Undo brings it back.`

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

/**
 * The boards a Keep took off, of what agents suggested: [{ actionId, boardId, title }]. shown: the actions as they stood when Keep
 * was pressed; kept: suggestions.decide's answer.
 */
export const boardsKeptOff = (shown, kept) => (kept ?? []).flatMap(({ actionId, itemId }) =>
  (shown?.find((action) => action.actionId === actionId)?.items ?? []).filter((item) => item.id === itemId && item.kind === 'board').map(({ boardId, title }) => ({ actionId, boardId, title })))

/**
 * The same step for one of those. Its first Undo is that suggestion's own (decide(input): suggestions.decide), so the agent's list says it
 * was undone; the page hears of the board as of anybody's.
 */
export const keptAwayStep = ({ actionId, boardId }, { decide, call, off, on }) => awayStep({ id: actionId, boardId }, {
  off,
  on: (answer) => { if (answer) on(answer) },
  call: async (method, ...args) => {
    if (method !== 'boards.putBack' || args[0] !== actionId) return call(method, ...args)
    const { undone, left } = await decide({ decision: 'undo', actionId })
    if (!undone?.length) throw Object.assign(new Error('stays off'), { reason: left?.[0]?.reason || BOARD_AWAY_WORDS.failed })
    return null
  },
})

/**
 * A deleted board as one step of the canvas's undo history (recordHostStep). gone: { id, boardId } as 'boards.delete' answered;
 * call(method, ...args): a method on this slate; off(answer) and on(answer): the page takes the board off, or has it again.
 */
export function awayStep({ id, boardId }, { call, off, on }) {
  let kept = id // null while the board is on the slate
  // Refused by the server: the step can do nothing any more, unless only the connection was away.
  const step = (work) => async () => {
    try { return await work() } catch (error) { return { ok: false, message: error?.reason || BOARD_AWAY_WORDS.failed, ...(!error?.reason && { keep: true }) } }
  }
  return {
    label: BOARD_AWAY_WORDS.label,
    undo: step(async () => {
      if (!kept) return { ok: false, message: null }
      const answer = await call('boards.putBack', kept)
      kept = null
      on(answer)
      return { ok: true }
    }),
    redo: step(async () => {
      if (kept) return { ok: false, message: null }
      const answer = await call('boards.delete', boardId, true)
      kept = answer.id
      off(answer)
      return { ok: true }
    }),
  }
}

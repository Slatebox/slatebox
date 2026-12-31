// A board deleted from its slate, and brought back: without Meteor (meteor.js gives the stores).
//
// The board's record as it is stored (its cards, rules, lines, trades, the last changes of who moved what) is kept apart from the
// slate for AWAY_DAYS, never on it: copies, exports and what is published would carry it along. Undo puts that same record back
// under the same id; ids are never given out again (slate-boards.mjs boardOffSet), so a link, a comment or a dot that names one of
// its cards finds it again, and never finds another board's. Those stay stored while it is away; nothing shows or counts them.
//
// The record is written before the slate is, so a server that stops in between leaves a row of no use and never a board that is
// gone for good.
import { BOARD_AWAY_WORDS as SAID, addedToCopy, cardNotesOf } from '../../imports/api/common/board-away.mjs'
import { sharedSaveConditions } from '../methods/native-slate-save.mjs'
import { boardBackSet, boardOffSet, boardPlaceFree, boardTitle, slateBoards, storedBoard } from '../../imports/api/common/slate-boards.mjs'

/** How long a deleted board can be brought back (the index on `at` takes the row then: indexes/sweeps.mjs). */
export const AWAY_DAYS = 30

const refusal = (code, reason) => Object.assign(new Error(reason), { code, reason })
export const isRefusal = (error) => typeof error?.reason === 'string' && typeof error?.code === 'string'

/**
 * Who may take a board off a slate they may edit: null, or the one sentence why not.
 *   student: whether this person is a student here; ofClass: whether the slate is one of a class; runs: whether they manage its
 *   class. A student's own slate is theirs; on their copy of the class's, the boards that came with it stay.
 */
export function awayRefusal({ slate, board, userId, student, ofClass, runs }) {
  const own = Boolean(userId) && slate.userId === userId
  if (student) {
    if (!own) return SAID.ofClass
    return slate.classCopy && !addedToCopy(slate, board) ? SAID.ofTeacher : null
  }
  return ofClass && !own && !runs ? SAID.ofClass : null
}

// What the right to change the slate rests on, held at the save too.
const conditionsOf = (slate, { userId = null }) => ({ userId: slate.userId ?? null, orgId: slate.orgId ?? null, ...sharedSaveConditions(slate, userId) })

/**
 * rows      the boardsAway collection (raw)
 * saveCore  the slate save core
 * standing  (userId, slate) → { student, ofClass, runs } (awayRefusal)
 * othersIn  ({ slate, board, userId, notes }) → whether somebody else worked on it (notes: its cards, as comments name them)
 */
export function createBoardsAway({ rows, saveCore, standing, othersIn, newId, now = Date.now }) {
  const boardOn = (slate, id) => slateBoards(slate).find((board) => board.id === id) ?? null

  /** Why this person can't delete this board, or null. */
  const mayNot = async (slate, board, userId) => awayRefusal({ slate, board, userId, ...await standing(userId, slate) })

  return {
    mayNot,
    /** The boards of a slate this person may take off: { [boardId]: null | the sentence why not }. */
    async whichMay(slate, userId) {
      const is = await standing(userId, slate)
      return Object.fromEntries(slateBoards(slate).map((board) => [board.id, awayRefusal({ slate, board, userId, ...is })]))
    },
    /**
     * Takes a board off. sure: they were asked and said yes. expectedRevision: only while the slate is at this revision.
     * → { asks: { title, cards } } when others worked on it and nobody was asked yet, else { id, boardId, title, revision }
     */
    async take({ slate, boardId, actor, conditions = conditionsOf(slate, actor), sure = false, source = 'workshop', expectedRevision }) {
      const board = boardOn(slate, boardId)
      if (!board) throw refusal('gone', SAID.gone)
      const no = await mayNot(slate, board, actor.userId)
      if (no) throw refusal('refused', no)
      const title = boardTitle(board)
      if (!sure && await othersIn({ slate, board, userId: actor.userId, notes: cardNotesOf(board) })) return { asks: { title, cards: board.model.workshop.cards?.length ?? 0 } }
      const id = newId()
      const drop = () => rows.deleteOne({ _id: id }).catch(() => {})
      let saved, changed = false
      try {
        saved = await saveCore.save({
          slateId: slate._id, actor, source, conditions,
          build: async (current) => {
            const kept = storedBoard(current, boardId)
            changed = expectedRevision !== undefined && (current.revision ?? 0) !== expectedRevision
            if (!kept || changed) return null
            // (what is kept is the board this very write takes off: the save core makes both again when the slate moved)
            await rows.replaceOne({ _id: id }, { slateId: slate._id, boardId, by: actor.userId ?? null, at: new Date(now()), ...kept }, { upsert: true })
            return { set: boardOffSet(current, boardId), inc: { nativeConversationRevision: 1 } }
          },
        })
      } catch (error) { await drop(); throw error }
      if (!saved.saved) { await drop(); throw changed ? refusal('changed', SAID.changed) : refusal('gone', SAID.gone) }
      return { id, boardId, title, revision: saved.revision }
    },
    /** Puts a board back as it was, for whoever took it off (anyone: for anybody who may change the slate). → { boardId, title, revision } */
    async back({ slate, id, actor, conditions = conditionsOf(slate, actor), anyone = false }) {
      const row = typeof id === 'string' ? await rows.findOne({ _id: id, slateId: slate._id, ...(!anyone && { by: actor.userId ?? null }) }) : null
      if (!row) throw refusal('late', SAID.late)
      const { boardId, record, origin } = row
      let why = null
      const saved = await saveCore.save({
        slateId: slate._id, actor, source: 'undo', conditions,
        build: (current) => {
          why = boardPlaceFree(current, boardId) ? null : boardOn(current, boardId) || !slateBoards(current).length ? SAID.taken : SAID.full
          return why ? null : { set: boardBackSet(current, boardId, { record, origin }), inc: { nativeConversationRevision: 1 } }
        },
      })
      if (why || !saved.saved) throw refusal('taken', why ?? SAID.taken)
      await rows.deleteOne({ _id: id }).catch(() => {})
      return { boardId, title: boardTitle(record), revision: saved.revision }
    },
  }
}

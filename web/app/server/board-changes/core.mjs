// Who changed what on a slate's boards, and when ("what did he move yesterday?"): one row for each save that changed a
// board, written after the save and never waited for by the person who made it. Without Meteor (meteor.js wires the stores).
//
// Kept: the account's id and kind and, for an agent, which program it is; never a name. Names are looked up when it is
// read, so a deleted account leaves none and a new name is the one read. The cards' own words are the slate's: rows go
// after KEPT_DAYS, past MOST_SAVES of a slate, and with the slate (trash/core.mjs purgeSelectors).
//
// Read by those who see names on the slate: its team (common/slate-people.mjs seesTeamList) and an owner who is of the team or
// has none, once they may open it. Asked anew at every read, so whoever leaves the team reads none of it from then on, on a
// slate they made there either. Whoever has only a link, somebody it is shared with by name and a student read none of it.
import { changeSentence, noteOfCard, singleChanges } from '../../imports/api/common/board-change-words.mjs'
import { agentBrand } from '../../imports/api/common/agent-made.mjs'
import { membershipRoleIn } from '../../imports/api/common/classroom.mjs'
import { MAIN_BOARD, boardTitle, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { outsideName } from '../common/outside-names.mjs'
import { isMemberOf } from '../teams/memberships.mjs'
import { inSlateTeam } from '../common/slate-people.mjs'
import { UNLOGGED_SOURCES } from '../audit/slate-entries.mjs'
import { changesOfSave } from './between.mjs'
import { KEPT_DAYS, MOST_SAVES } from './limits.mjs'

/** An account that is deleted, as the changes it made name it. */
export const GONE = 'A former teammate'
const inside = (name) => (name === GONE ? 'a former teammate' : name)
/** The oldest rows past MOST_SAVES go at every such save of a slate, so a slate holds a few more at most. */
const TRIM_EVERY = 20

/** Who saved, as a row keeps it. */
export function savedBy(actor) {
  const kind = ['person', 'guest', 'agent'].includes(actor?.kind) ? actor.kind : 'person'
  const by = { kind, userId: typeof actor?.userId === 'string' ? actor.userId : null }
  if (kind !== 'agent') return by
  const token = typeof actor.tokenId === 'string' ? actor.tokenId : ''
  const ours = actor.builtin === 'slatebox' || token.startsWith('chat:') || token.startsWith('agent:slatebox:')
  return { ...by, agent: ours ? 'Slatebox' : agentBrand(actor.tokenName) }
}

/**
 * → keep(change): told of every save (slate-save-core.mjs onWrite: { kind, slate, set, actor, source, revision, at, session }).
 * It never rejects. In a caller's transaction the row is written with it, so an edit that is taken back leaves none.
 *   rows: the boardChanges collection (raw)
 */
export function createBoardChangeKeeper({ rows, now = Date.now, onError = () => {} }) {
  async function trim(slateId) {
    const [over] = await rows.find({ slateId }, { projection: { at: 1 }, sort: { at: -1 }, skip: MOST_SAVES, limit: 1 }).toArray()
    if (over) await rows.deleteMany({ slateId, at: { $lte: over.at } })
  }
  return async function keep({ kind, slate, set, actor, source, revision, at, session }) {
    try {
      if (kind !== 'saved' || !slate?._id || UNLOGGED_SOURCES.includes(source)) return false
      const changed = changesOfSave(slate, set)
      if (!changed) return false
      const next = revision ?? (slate.revision ?? 0) + 1
      const row = { slateId: slate._id, revision: next, at: new Date(at ?? now()), by: savedBy(actor), items: changed.items, ...(changed.more && { more: changed.more }) }
      await rows.replaceOne({ _id: `${slate._id}:${next}` }, row, { upsert: true, ...(session && { session }) })
      if (!session && next % TRIM_EVERY === 0) await trim(slate._id)
      return true
    } catch (error) {
      onError(error, slate?._id)
      return false
    }
  }
}

/**
 * deps: { rows: the boardChanges collection (raw), findUsers(ids) → accounts (NAME_FIELDS and VIEWER_FIELDS),
 *   guestName(account, slate) → the name a guest has on that slate for everyone there, or '', now }
 */
export function createBoardChanges({ rows, findUsers, guestName = () => '', now = Date.now }) {
  function nameOf(account, slate, by) {
    if (!account) return by.kind === 'guest' ? 'A guest' : GONE
    // (an account without a name is "Teammate": never the first part of its address; a student is said as classmates see them)
    return account?.isAnonymous === true ? guestName(account, slate) || 'A guest' : outsideName(account, slate)
  }
  function whoOf(by, accounts, slate, reader) {
    const mine = by.userId && by.userId === reader.userId
    const name = nameOf(accounts.get(by.userId), slate, by)
    if (by.kind !== 'agent') return mine && reader.kind === 'person' ? 'You' : name
    const whose = mine && reader.kind === 'person' ? 'your agent' : `${inside(name)}’s agent`
    if (by.agent === 'Slatebox') return `The Slatebox agent (for ${mine && reader.kind === 'person' ? 'you' : inside(name)})`
    return by.agent ? `${by.agent} (${whose})` : whose[0].toUpperCase() + whose.slice(1)
  }

  /** Whether this reader sees who changed what: { userId, kind } of someone who may open the slate already. */
  async function reads(slate, reader) {
    if (!reader?.userId || !slate?._id || reader.kind === 'guest') return false
    const [account] = await findUsers([reader.userId])
    // (somebody who is a student in this team reads no classmate's moves, on a board of their own either)
    if (!inSlateTeam(account ?? null, slate) || account.isAnonymous === true || account.isDisabled === true || membershipRoleIn(account, slate.orgId) === 'student') return false
    // (who made the slate and left its team since is outside it)
    return !slate.orgId || isMemberOf(account, slate.orgId)
  }

  /**
   * → null for who may not read it, else { count, changes: [{ changeId, at, who, by: person | guest | agent, text, cardId?,
   * boardId?, noteId?, here }] }, newest first. noteId: the card's note on the canvas; here: whether the card is still on the board.
   */
  async function list(slate, reader, { skip = 0, limit = 20 } = {}) {
    if (!await reads(slate, reader)) return null
    const since = new Date(now() - KEPT_DAYS * 86_400_000)
    const saves = await rows.find({ slateId: slate._id, at: { $gt: since } }, { sort: { at: -1, revision: -1 }, limit: MOST_SAVES }).toArray()
    const all = singleChanges(saves.reverse().map(({ _id, at, by, items, more }) => ({ id: _id, at: new Date(at).getTime(), by, items, more })))
    const page = all.slice(Math.max(0, skip), Math.max(0, skip) + Math.min(Math.max(1, limit), 50))
    const ids = [...new Set(page.map(({ by }) => by.userId).filter(Boolean))]
    const accounts = new Map((ids.length ? await findUsers(ids) : []).map((user) => [user._id, user]))
    const boards = new Map(slateBoards(slate).map((board) => [board.id, { title: boardTitle(board), cards: new Set((board.model.workshop.cards ?? []).map((card) => card.id)) }]))
    return {
      count: all.length,
      changes: page.map(({ id, at, by, item, more }) => {
        const who = whoOf(by, accounts, slate, reader)
        const base = { changeId: id, at: new Date(at).toISOString(), who, by: by.kind }
        if (!item) return { ...base, text: `${who} made ${more} more ${more === 1 ? 'change' : 'changes'} at the same time`, here: false }
        const boardId = item.board ?? MAIN_BOARD
        return {
          ...base,
          text: changeSentence(who, item, { board: boards.size > 1 ? boards.get(boardId)?.title ?? '' : '' }),
          boardId,
          ...(item.card && { cardId: item.card, noteId: noteOfCard(item) }),
          here: Boolean(item.card && boards.get(boardId)?.cards.has(item.card)),
        }
      }),
    }
  }

  return { list, reads }
}

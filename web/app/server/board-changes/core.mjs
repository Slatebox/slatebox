// Who changed what on a slate's boards, and when ("what did he move yesterday?"): one row for each save that changed a
// board, written after the save and never waited for by the person who made it. Without Meteor (meteor.js wires the stores).
//
// Kept: who saved, by the account's id and kind, for an agent which program it is, and for what no person did (a sync with
// Linear, a recipe, Slack, Google Drive, Slatebox's own agent) only that; never a name. Names are looked up when it is
// read, so a deleted account leaves none and a new name is the one read. The cards' own words are the slate's: rows go
// after KEPT_DAYS, past MOST_SAVES of a slate, and with the slate (trash/core.mjs purgeSelectors), and the words of a card
// that is no longer on the board are not told.
//
// Read by those who see names on the slate: its team (common/slate-people.mjs seesTeamList) and an owner who is of the team or
// has none, once they may open it. Asked anew at every read, so whoever leaves the team reads none of it from then on, on a
// slate they made there either. Whoever has only a link, somebody it is shared with by name and a student read none of it.
// Where a quiz's chips and an estimate's marker went says the answer: whoever may not edit the slate is told of no such
// board, and of nothing on a check step of a course.
import { changeSentence, DELETED, noteOfCard, singleChanges } from '../../imports/api/common/board-change-words.mjs'
import { agentBrand } from '../../imports/api/common/agent-made.mjs'
import { membershipRoleIn } from '../../imports/api/common/classroom.mjs'
import { MAIN_BOARD, boardTitle, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { outsideName } from '../common/outside-names.mjs'
import { isMemberOf } from '../teams/memberships.mjs'
import { inSlateTeam } from '../common/slate-people.mjs'
import { UNLOGGED_SOURCES } from '../audit/slate-entries.mjs'
import { BLANK, changesOfSave, labelOf, tellsAnswers } from './between.mjs'
import { KEPT_DAYS, MOST_SAVES } from './limits.mjs'

/** An account that is deleted, as the changes it made name it. */
export const GONE = 'A former teammate'
const inside = (name) => (name === GONE ? 'a former teammate' : name)
/** The row that says since when changes are kept on this server; it has no slate and no `at`, so no limit takes it. */
export const SINCE = 'since'
/** Notes since when changes are kept, at the first start with them; every later one leaves it as it is. */
export const noteSince = (rows, now = Date.now()) => rows.updateOne({ _id: SINCE }, { $setOnInsert: { since: new Date(now) } }, { upsert: true })
/** How long after a save in a transaction the rows past MOST_SAVES go: by then it is through, or taken back. */
const AFTER_MS = 5000

// What saved that is no person and nobody's own agent, by the id its saves carry (recipePrincipal, SYNC_TOKEN_ID, slack.mjs,
// google.mjs, conversation.mjs, chat-actions/run.mjs, teammate.mjs, live/principal.mjs) → the name it is told under
const SOURCES = [
  ['linear', /^cards:linear$/, 'From Linear'],
  ['slack', /^connector:slack:/, 'From Slack'],
  ['google', /^connector:google:/, 'From Google Drive'],
  ['recipe', /^recipe:/, 'A recipe'],
  ['slatebox', /^(chat|session|agent:slatebox|agent:live):/, 'Slatebox’s agent'],
]
const SAID = Object.fromEntries(SOURCES.map(([id, , said]) => [id, said]))

/** Who saved, as a row keeps it: { kind, userId } of a person or guest, { kind, userId, agent } of a person's own agent, { kind, source } of the rest. */
export function savedBy(actor) {
  const kind = ['person', 'guest', 'agent'].includes(actor?.kind) ? actor.kind : 'person'
  const userId = typeof actor?.userId === 'string' ? actor.userId : null
  if (kind !== 'agent') return { kind, userId }
  const token = typeof actor.tokenId === 'string' ? actor.tokenId : ''
  const source = SOURCES.find(([, id]) => id.test(token))?.[0] ?? { recipe: 'recipe', slatebox: 'slatebox' }[actor.builtin]
  return source ? { kind, source } : { kind, userId, agent: agentBrand(actor.tokenName) }
}

// A change made without a connection reaches the server later: the page says how long it waited (never when: its clock may be wrong).
const LONGEST_WAIT = KEPT_DAYS * 86_400_000

/**
 * → keep(change): told of every save (slate-save-core.mjs onWrite: { kind, slate, set, actor, source, revision, at, made, session }).
 * It never rejects. In a caller's transaction the row is written with it, so an edit that is taken back leaves none.
 * made: { waited: ms } of a change that waited for a connection.
 *   rows: the boardChanges collection (raw); later(fn, ms): run it once, some time after
 */
export function createBoardChangeKeeper({ rows, later = (fn, ms) => setTimeout(fn, ms).unref?.(), onError = () => {} }) {
  /** Takes away what is past the newest MOST_SAVES of a slate. */
  async function trim(slateId) {
    const [over] = await rows.find({ slateId }, { projection: { at: 1, revision: 1 } }).sort({ at: -1, revision: -1 }).skip(MOST_SAVES).limit(1).toArray()
    if (over) await rows.deleteMany({ slateId, $or: [{ at: { $lt: over.at } }, { at: over.at, revision: { $lte: over.revision } }] })
  }
  const tidied = (slateId) => trim(slateId).catch((error) => onError(error, slateId))
  return async function keep({ kind, slate, set, actor, source, revision, at, made, session }) {
    try {
      if (kind !== 'saved' || !slate?._id || UNLOGGED_SOURCES.includes(source)) return false
      const changed = changesOfSave(slate, set)
      if (!changed) return false
      const arrived = new Date(at)
      const known = Number.isFinite(made?.waited) && made.waited >= 0 && made.waited <= LONGEST_WAIT
      const row = {
        slateId: slate._id, revision, at: known ? new Date(arrived.getTime() - made.waited) : arrived, by: savedBy(actor), items: changed.items,
        ...(changed.more && { more: changed.more }), ...(made && { arrived }),
      }
      await rows.replaceOne({ _id: `${slate._id}:${revision}` }, row, { upsert: true, ...(session && { session }) })
      if (session) later(() => tidied(slate._id), AFTER_MS)
      else await tidied(slate._id)
      return true
    } catch (error) {
      onError(error, slate?._id)
      return false
    }
  }
}

/**
 * Which card (or board) a kept change means, now that a card added by an agent or by chat may get the number of one that is gone:
 * each number's lives are counted. A life goes on only with the words it had last. With other words a new one begins, whether or not
 * the card was seen to go (a save is told with MOST_ITEMS changes, and what lay on a board that went is not told at all), or an
 * earlier one goes on that was left with just these words (Undo). In doubt an old change is so told as a deleted card's. That a card has
 * no words proves nothing: where one that had some may have gone since it was last told of, a blank one is another card.
 * saves: in the order they were saved, each { items }. → { saves: the same with a `life` on every card they name,
 *   now(board, card, words) → the life of the card that has this number today, by the words it has now }
 */
export function cardLives(saves) {
  const lives = new Map()
  const of = (key) => { if (!lives.has(key)) lives.set(key, { life: 0, last: 0, words: null, left: new Map(), worded: false, gaps: '' }); return lives.get(key) }
  // how often cards may have gone untold: in a save that says `more`, and with their board
  let untold = 0
  const boardGaps = new Map()
  const gapsOf = (board) => `${untold}/${boardGaps.get(board) ?? 0}`
  const hides = (one) => one.words === BLANK && one.worded
  const isSame = (one, words, board) => one.words === words && !(hides(one) && (one.off || one.gaps !== gapsOf(board)))
  const goesOn = (key, words, board = key) => {
    const one = of(key)
    if (one.words !== null && !isSame(one, words, board)) {
      if (!hides(one)) one.left.set(one.words, one.life)
      one.life = one.left.get(words) ?? (one.last += 1)
      one.worded = false
      // (it goes on: these words are its last no more, once it gets others)
      one.left.delete(words)
    }
    one.words = words
    one.worded ||= words !== BLANK
    one.off = false
    one.gaps = gapsOf(board)
  }
  const boardOf = (item) => item.board ?? MAIN_BOARD
  const keyOf = (item, card = item.card) => `${boardOf(item)}\n${card}`
  const lifeOf = (board, life = '') => `${lives.get(board)?.life ?? 0}/${life}`
  const marked = saves.map((save) => {
    // each card's own change first: what else the save names it in has the words it had before it (over, off) or after it (under, on)
    const before = new Map(), seen = new Set()
    const items = save.items.map((item) => {
      const board = boardOf(item)
      if (item.did === 'board-added') goesOn(board, item.label)
      if (item.did === 'board-removed') of(board).words = item.label
      if (item.did === 'title') of(board).words = item.to
      if (item.did === 'board-added' || item.did === 'board-removed') boardGaps.set(board, (boardGaps.get(board) ?? 0) + 1)
      if (!item.card) return { ...item, life: lifeOf(board) }
      const key = keyOf(item)
      if (!before.has(key)) before.set(key, { ...of(key) })
      seen.add(key)
      if (item.did === 'added') of(key).off = true
      goesOn(key, item.did === 'renamed' ? item.from : item.label, board)
      Object.assign(of(key), { words: item.label, off: item.did === 'removed', worded: of(key).worded || item.label !== BLANK })
      return { ...item, life: lifeOf(board, of(key).life) }
    })
    const named = (item, one, earlier) => {
      if (!one?.card) return one
      const key = keyOf(item, one.card), was = earlier && before.get(key)
      if (was) return { ...one, life: lifeOf(boardOf(item), was.words === null || was.words === one.label ? was.life : 'unknown') }
      seen.add(key)
      goesOn(key, one.label, boardOf(item))
      return { ...one, life: lifeOf(boardOf(item), of(key).life) }
    }
    const out = { ...save, items: items.map((item) => ({ ...item, ...('under' in item && { under: named(item, item.under) }), ...('over' in item && { over: named(item, item.over, true) }),
      ...(item.on && { on: item.on.map((one) => named(item, one)) }), ...(item.off && { off: item.off.map((one) => named(item, one, true)) }) })) }
    // (what the save itself names was there before and after it)
    if (save.more) { untold += 1; for (const key of seen) of(key).gaps = gapsOf(key.split('\n')[0]) }
    return out
  })
  const now = (board, card, words) => {
    const one = card ? lives.get(`${board}\n${card}`) : null
    if (!card || !one) return lifeOf(board, card ? 0 : '')
    return lifeOf(board, words === undefined || isSame(one, words, board) ? one.life : one.left.get(words) ?? 'unknown')
  }
  return { saves: marked, now }
}

/**
 * deps: { rows: the boardChanges collection (raw), findUsers(ids) → accounts (NAME_FIELDS and VIEWER_FIELDS),
 *   guestName(account, slate) → the name a guest has on that slate for everyone there, or '',
 *   mayReadOthers(userId, slate) → false for a student on it, whichever account they have (slate-versions/emptied-for.mjs),
 *   onCourse(slate) → whether it is a check step of its project's course (learn/check-copy.mjs), now }
 */
export function createBoardChanges({ rows, findUsers, guestName = () => '', mayReadOthers = async () => true, onCourse = async () => false, now = Date.now }) {
  function nameOf(account, slate, by) {
    if (!account) return by.kind === 'guest' ? 'A guest' : GONE
    // (an account without a name is "Teammate": never the first part of its address; a student is said as classmates see them)
    return account.isAnonymous === true ? guestName(account, slate) || 'A guest' : outsideName(account, slate)
  }
  function whoOf(by, accounts, slate, reader) {
    if (by.source) return SAID[by.source] ?? 'Slatebox'
    const mine = Boolean(by.userId) && by.userId === reader.userId && reader.kind === 'person'
    const name = nameOf(accounts.get(by.userId), slate, by)
    if (by.kind !== 'agent') return mine ? 'You' : name
    const whose = mine ? 'your agent' : `${inside(name)}’s agent`
    return by.agent ? `${by.agent} (${whose})` : whose[0].toUpperCase() + whose.slice(1)
  }

  /** Whether this reader sees who changed what: { userId, kind } of someone who may open the slate already. */
  async function reads(slate, reader) {
    if (!reader?.userId || !slate?._id) return false
    const [account] = await findUsers([reader.userId])
    // (somebody who is a student in this team reads no classmate's moves, on a board of their own either)
    if (!inSlateTeam(account ?? null, slate) || account.isAnonymous === true || account.isDisabled === true || membershipRoleIn(account, slate.orgId) === 'student') return false
    // (who made the slate and left its team since is outside it)
    if (slate.orgId && !isMemberOf(account, slate.orgId)) return false
    return mayReadOthers(reader.userId, slate)
  }

  /** An item as it may be told now: a card that is on its board no more goes without its words, also where another change names it. */
  function told(item, boards, lost, isGone) {
    const at = item.board ?? MAIN_BOARD
    const said = (one) => (one && isGone(at, one) ? { card: one.card, gone: true } : one)
    const out = { ...item }
    if (item.card && isGone(at, item)) {
      out.gone = true
      delete out.label
    }
    if ('under' in item) out.under = said(item.under)
    if (item.on) out.on = item.on.map(said)
    if (item.off) out.off = item.off.map(said)
    if (item.did.startsWith('board-') && isGone(at, item)) { out.gone = true; delete out.label }
    // (a rule's sentence may name a card)
    if (item.did.startsWith('rule-')) for (const end of ['from', 'to']) if (out[end]) for (const words of lost) out[end] = out[end].split(words).join(DELETED)
    return out
  }

  /**
   * → null for who may not read it, else { count, since, changes: [{ changeId, at, who, by: person | guest | agent, source?, text,
   * cardId?, boardId?, noteId?, here, arrived? }] }, newest first. noteId: the card's note on the canvas; here: whether the card
   * is still on the board; since: from when on changes are kept; arrived: when a change made without a connection was saved.
   * canEdit: whether the reader may edit the slate.
   */
  async function list(slate, reader, { skip = 0, limit = 20, canEdit = false } = {}) {
    if (!await reads(slate, reader)) return null
    const now_ = slateBoards(slate)
    const boards = new Map(now_.map((board) => [board.id, { title: boardTitle(board), cards: new Map((board.model.workshop.cards ?? []).filter(Boolean).map((card) => [card.id, labelOf(card)])) }]))
    const secret = new Set(canEdit ? [] : now_.filter((board) => tellsAnswers(board.model.workshop)).map((board) => board.id))
    if (!canEdit && (now_.every((board) => secret.has(board.id)) || await onCourse(slate))) return null
    const mayTell = (item) => canEdit || (!item.quiet && !secret.has(item.board ?? MAIN_BOARD))

    const oldest = now() - KEPT_DAYS * 86_400_000
    const [begun, found] = await Promise.all([
      rows.findOne({ _id: SINCE }),
      rows.find({ slateId: slate._id, at: { $gt: new Date(oldest) } }).sort({ at: -1, revision: -1 }).limit(MOST_SAVES).toArray(),
    ])
    const since = Math.max(oldest, begun?.since ? new Date(begun.since).getTime() : 0, found.length === MOST_SAVES ? new Date(found.at(-1).at).getTime() : 0)
    // (counted over every change, also those this reader is not told of)
    // (in the order they were saved: a change that waited for a connection stands at an earlier time)
    const lives = cardLives(found.sort((a, b) => a.revision - b.revision))
    // a card that is on its board no more, or whose number another card has by now
    const isGone = (board, { card, life }) => (card ? !boards.get(board)?.cards.has(card) : !boards.has(board)) || life !== lives.now(board, card, boards.get(board)?.cards.get(card))
    const saves = lives.saves.sort((a, b) => a.at - b.at || a.revision - b.revision).map(({ _id, at, by, items, more, arrived }) => ({
      id: _id, at: new Date(at).getTime(), by, more, items: items.filter(mayTell).map((item) => (arrived ? { ...item, offline: new Date(arrived).toISOString() } : item)),
    })).filter((save) => save.items.length)
    // the words of the cards that are gone, longest first
    const lost = [...new Set(saves.flatMap(({ items }) => items.filter((item) => item.card && isGone(item.board ?? MAIN_BOARD, item))
      .flatMap((item) => [item.label, item.did === 'renamed' ? item.from : null])))].filter((words) => words && words.length > 2).sort((a, b) => b.length - a.length)

    const all = singleChanges(saves)
    const page = all.slice(Math.max(0, skip), Math.max(0, skip) + Math.min(Math.max(1, limit), 50))
    const ids = [...new Set(page.map(({ by }) => by.userId).filter(Boolean))]
    const accounts = new Map((ids.length ? await findUsers(ids) : []).map((user) => [user._id, user]))
    return {
      count: all.length,
      since: new Date(since).toISOString(),
      changes: page.map(({ id, at, by, item, more }) => {
        const who = whoOf(by, accounts, slate, reader)
        const base = { changeId: id, at: new Date(at).toISOString(), who, by: by.kind, ...(by.source && { source: by.source }) }
        if (!item) return { ...base, text: `${who} made ${more} more ${more === 1 ? 'change' : 'changes'} at the same time`, here: false }
        const boardId = item.board ?? MAIN_BOARD
        // (a number that means another card by now is not given: neither a press nor an agent goes to that one)
        const gone = Boolean(item.card) && isGone(boardId, item), another = gone && Boolean(boards.get(boardId)?.cards.has(item.card))
        return {
          ...base,
          text: changeSentence(who, told(item, boards, lost, isGone), { board: boards.size > 1 ? boards.get(boardId)?.title ?? '' : '' }),
          boardId,
          ...(item.card && !another && { cardId: item.card, noteId: noteOfCard(item) }),
          here: Boolean(item.card) && !gone,
          ...(item.offline && { arrived: item.offline }),
        }
      }),
    }
  }

  /** What those who saved (`actors`: slateEvents) are called to this reader, each once: { others: how many, names }, or null for who is told no names here. */
  async function called(slate, reader, actors) {
    if (!await reads(slate, reader)) return null
    const all = actors.map((actor) => (actor.passedOn ? null : savedBy(actor)))
    const ids = [...new Set(all.map((by) => by?.userId).filter(Boolean))]
    const accounts = new Map((ids.length ? await findUsers(ids) : []).map((user) => [user._id, user]))
    // (a page may pass on what somebody else changed: whose it was is not on the save)
    const names = [...new Set(all.map((by) => (by ? whoOf(by, accounts, slate, reader).replace(/^From /, '') : 'Somebody else')))]
    const known = names.filter((name) => name !== 'Somebody else')
    const said = known.length ? known : names
    return { others: said.length, names: said }
  }

  return { list, reads, called }
}

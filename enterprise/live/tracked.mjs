// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// After the call: its actions as a table people track, sent to their issue tracker, and the slate's
// meetings as a memory the next one can ask ("when did we decide X?").
//   Action table   every action the agent heard on this slate's calls (the ledger's action rows, never
//                  one a person deleted), each with its owner as said and the team member it names
//                  (matchOwner: one member only, never a guess between two), its due date, and its
//                  status: the lane its card stands in on the Action items board (components.mjs
//                  LIVE_BOARDS.actions: To do, Doing, Done). The board is the table on the slate: a
//                  card people move is the action's status, for people and agents alike.
//   Push           a few actions at a time (PUSH_LIMITS.perPush) handed to an issue tracker invited on
//                  the slate (Linear, Jira, GitHub, GitLab: an outside agent whose card can open an
//                  issue) as one plain request. Its answer lands as action cards that wait for
//                  Approve: a draft first, made only once a person approves it.
//   Memory         the slate's calls are one series: each call's decisions, actions and open
//                  questions with the time into the call they came up, newest call first, and the
//                  points whose words match a question, each cited by its call's date and that time.
// Paraphrases of at most 8 words and speaker labels only, as the ledger holds: never what was said.
// Pure.
import { normalKey, shortDate } from '../recipes/_shared/text.mjs'
import { isOpen } from './ledger.mjs'
import { cardLabel, clockOf } from './components.mjs'
import { sameWords } from './recap.mjs'
import { PUSH_LIMITS } from '../common/live/protocol.mjs'

export { PUSH_LIMITS }

export const ACTION_STATUSES = Object.freeze(['todo', 'doing', 'done'])
export const MEMORY_LIMITS = Object.freeze({ meetings: 20, defaultMeetings: 10, perKind: 24, matches: 12, query: 200, matchAt: 0.5 })
// the board's lanes by their words, where the lane rows are gone (a board a person rebuilt)
const LANE_WORDS = Object.freeze({ 'to do': 'todo', todo: 'todo', doing: 'doing', 'in progress': 'doing', done: 'done' })

/** An action's id across calls: its call and its ledger key ("<sessionId>/point:book-the-venue"). */
export const actionIdOf = (sessionId, key) => `${sessionId}/${key}`
/** → { sessionId, key } | null */
export function parseActionId(id) {
  const text = String(id ?? '')
  const at = text.indexOf('/')
  if (at < 1 || at === text.length - 1) return null
  const sessionId = text.slice(0, at)
  const key = text.slice(at + 1)
  if (!/^[A-Za-z0-9_:-]{1,80}$/.test(sessionId) || !/^point:[a-z0-9-]{1,40}$/.test(key)) return null
  return { sessionId, key }
}

/**
 * Which status a lane is: by the lane rows the agent keeps (Map lane id → status), else by its words.
 * A lane people added (Blocked) is no status of ours: null.
 */
export function statusOfLane(laneId, { laneStatus = new Map(), lanes = [] } = {}) {
  if (!laneId) return null
  if (laneStatus.has(laneId)) return laneStatus.get(laneId)
  const lane = lanes.find((l) => l.id === laneId)
  return lane ? LANE_WORDS[normalKey(lane.label)] || null : null
}

/** The lane a status moves a card into: the agent's lane row for it, else the board's lane of those words. */
export function laneFor(status, { laneStatus = new Map(), lanes = [] } = {}) {
  for (const [id, s] of laneStatus) if (s === status && lanes.some((l) => l.id === id)) return id
  return lanes.find((l) => LANE_WORDS[normalKey(l.label)] === status)?.id || null
}

const nameWords = (text) => normalKey(text).split(' ').filter(Boolean)

/**
 * The team member an owner's name says, when exactly one fits: the whole name, else the first name,
 * else an email's name part. members: [{ userId, name, email? }]. → { userId, name } | null
 */
export function matchOwner(owner, members = []) {
  const said = nameWords(owner)
  if (!said.length || !members.length) return null
  const whole = said.join(' ')
  const tries = [
    (m) => nameWords(m.name).join(' ') === whole,
    (m) => said.length === 1 && nameWords(m.name)[0] === said[0],
    (m) => said.length === 1 && typeof m.email === 'string' && nameWords(m.email.split('@')[0]).join(' ') === whole,
  ]
  for (const fits of tries) {
    const found = members.filter((m) => m && m.userId && fits(m))
    if (found.length === 1) return { userId: found[0].userId, name: String(found[0].name || '').slice(0, 80) }
    if (found.length > 1) return null
  }
  return null
}

const iso = (value) => (value instanceof Date ? value.toISOString() : typeof value === 'string' ? value : null)

/**
 * The action table: every open action row of the slate's calls, oldest call first, each in the order
 * it came up.
 *   meetings  [{ sessionId, startedAt, rows: ledger rows, cards: Map(ledger key → card id) }]
 *   board     { cards: [{ id, laneId }], lanes: [{ id, label }], laneStatus: Map } | null (the Action items board)
 *   members   the team, for matchOwner
 * → [{ actionId, sessionId, key, text, owner, ownerUserId, ownerName, due, status, lane, onBoard, said, meetingAt, pushed }]
 */
export function actionTable(meetings = [], { board = null, members = [] } = {}) {
  const cardsById = new Map((board?.cards || []).map((c) => [c.id, c]))
  const out = []
  const ordered = [...meetings].sort((a, b) => new Date(a.startedAt || 0) - new Date(b.startedAt || 0))
  for (const meeting of ordered) {
    const rows = (meeting.rows || []).filter((r) => isOpen(r) && r.kind === 'action').sort((a, b) => (a.firstAt || 0) - (b.firstAt || 0) || a.key.localeCompare(b.key))
    for (const row of rows) {
      const card = cardsById.get(meeting.cards?.get?.(row.key))
      const status = card ? statusOfLane(card.laneId, board) : null
      const owner = row.data?.owner || null
      const member = owner ? matchOwner(owner, members) : null
      out.push({
        actionId: actionIdOf(meeting.sessionId, row.key), sessionId: meeting.sessionId, key: row.key,
        text: String(row.data?.text || ''), owner, ownerUserId: member?.userId || null, ownerName: member?.name || null,
        due: row.data?.due || null, status, lane: card ? (board.lanes.find((l) => l.id === card.laneId)?.label || null) : null,
        onBoard: Boolean(card), said: clockOf(row.firstAt), meetingAt: iso(meeting.startedAt),
        pushed: row.data?.pushed ? { system: String(row.data.pushed.system || ''), cardId: row.data.pushed.cardId || null, at: iso(row.data.pushed.at) } : null,
      })
    }
  }
  return out
}

/** Which actions a push sends when none are named: the oldest not done and not sent yet, a few at a time. */
export function toPush(table = [], { actionIds = null, max = PUSH_LIMITS.perPush } = {}) {
  if (Array.isArray(actionIds) && actionIds.length) {
    const want = new Set(actionIds)
    return table.filter((a) => want.has(a.actionId)).slice(0, max)
  }
  return table.filter((a) => a.status !== 'done' && !a.pushed).slice(0, max)
}

const oneLine = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * The plain request an issue tracker's agent gets (it plans the issues, which wait as cards):
 * one issue for each action, its words the title, the owner and due date in the description.
 * where: the person's words for where they go ("team ENG", "acme/web"); the call's day when they are all one call's.
 * It opens with "Create",
 * which is how the trackers' cards know a change is asked for (gallery.mjs ISSUE_WORDS).
 */
export function pushRequest(items = [], { where = '' } = {}) {
  const place = oneLine(where, PUSH_LIMITS.where)
  const days = [...new Set(items.map((a) => a.meetingAt).filter(Boolean))]
  const from = days.length === 1 ? ` from the call on ${shortDate(days[0])}` : days.length > 1 ? ' from the calls' : ' from the call'
  const head = `Create ${items.length === 1 ? 'one issue' : `${items.length} issues, one for each action item`}${from}${place ? ` in ${place}` : ''}. Use the action's words as the issue title. Put the owner and the due date in the description.`
  const lines = items.map((a, i) => `${i + 1}. ${oneLine(a.text, 120)}${a.owner ? ` (owner: ${oneLine(a.ownerName || a.owner, 60)})` : ''}${a.due ? ` (due ${a.due})` : ''}`)
  return [head, ...lines].join('\n').slice(0, PUSH_LIMITS.request)
}

/**
 * Which proposed card is which action: by its title's words (a card the tracker titled nearly as the
 * action said), or the one card for the one action. → Map(actionId → card)
 */
export function matchCards(items = [], cards = []) {
  const out = new Map()
  if (items.length === 1 && cards.length === 1) return out.set(items[0].actionId, cards[0])
  const free = [...cards]
  for (const item of items) {
    let best = null
    let score = 0
    for (const card of free) {
      const title = card?.preview?.title || card?.label || ''
      const s = normalKey(title).includes(normalKey(item.text)) ? 1 : sameWords(title, item.text)
      if (s > score) {
        best = card
        score = s
      }
    }
    if (best && score >= 0.5) {
      out.set(item.actionId, best)
      free.splice(free.indexOf(best), 1)
    }
  }
  return out
}

const KIND_WORD = Object.freeze({ decision: 'Decided', action: 'Agreed to do', question: 'Asked' })

/** "Decided in the call on Nov 23 (started by Ana), 4:12 into it." */
export function citeOf(kind, meeting, at) {
  const when = meeting.startedAt ? `the call on ${shortDate(meeting.startedAt)}` : 'a call'
  const who = meeting.startedBy ? ` (started by ${meeting.startedBy})` : ''
  return `${KIND_WORD[kind] || 'Said'} in ${when}${who}, ${at} into it.`
}

const points = (rows, kind) => rows.filter((r) => isOpen(r) && r.kind === kind)
  .sort((a, b) => (a.firstAt || 0) - (b.firstAt || 0) || a.key.localeCompare(b.key))
  .slice(0, MEMORY_LIMITS.perKind)

/**
 * The slate's calls as a memory, newest first, and the points that answer a question.
 *   meetings  [{ sessionId, startedAt, endedAt, startedBy, summary, rows }]
 *   query     words to look for (a question: "when did we decide the venue?")
 * → { meetings: [{ sessionId, startedAt, endedAt, startedBy, summary, decisions, actions, questions }], matches }
 * A match: { sessionId, kind, text, meetingAt, at, cite }, best first, then newest.
 */
export function meetingMemory(meetings = [], { query = '' } = {}) {
  const newest = [...meetings].sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0))
  const shaped = newest.map((m) => {
    const rows = m.rows || []
    const by = (r) => (r.speakers?.length ? r.speakers.slice(0, 2).join(', ') : null)
    return {
      sessionId: m.sessionId, startedAt: iso(m.startedAt), endedAt: iso(m.endedAt), startedBy: m.startedBy || null, summary: m.summary || null,
      decisions: points(rows, 'decision').map((r) => ({ text: r.data.text, at: clockOf(r.firstAt), by: by(r), status: r.data.status || 'agreed' })),
      actions: points(rows, 'action').map((r) => ({ actionId: actionIdOf(m.sessionId, r.key), text: r.data.text, at: clockOf(r.firstAt), owner: r.data.owner || null, due: r.data.due || null })),
      questions: points(rows, 'question').map((r) => ({ text: r.data.text, at: clockOf(r.firstAt), by: by(r) })),
    }
  })
  const asked = askedWords(query)
  if (!asked.length) return { meetings: shaped, matches: [] }
  const matches = []
  for (const [i, m] of newest.entries()) {
    for (const kind of ['decision', 'action', 'question']) {
      for (const row of points(m.rows || [], kind)) {
        const score = shareFound(asked, row.data.text)
        if (score < MEMORY_LIMITS.matchAt) continue
        const at = clockOf(row.firstAt)
        matches.push({ score, order: i, sessionId: m.sessionId, kind, text: row.data.text, meetingAt: iso(m.startedAt), at, cite: citeOf(kind, m, at) })
      }
    }
  }
  matches.sort((a, b) => b.score - a.score || a.order - b.order)
  return { meetings: shaped, matches: matches.slice(0, MEMORY_LIMITS.matches).map(({ score: _s, order: _o, ...m }) => m) }
}

// the words of a question that name its subject ("when did we decide the venue" → venue)
const ASK_WORDS = new Set(['when', 'what', 'who', 'where', 'why', 'how', 'which', 'did', 'do', 'does', 'we', 'i', 'you', 'they', 'us', 'our', 'decide', 'decided', 'agree', 'agreed', 'say', 'said', 'about', 'the', 'a', 'an', 'of', 'to', 'for', 'and', 'or', 'in', 'on', 'at', 'by', 'with', 'is', 'are', 'was', 'were', 'be', 'it', 'this', 'that', 'last', 'time', 'call', 'meeting', 'ask', 'asked', 'owns', 'own', 'owner'])
const askedWords = (query) => [...new Set(normalKey(String(query ?? '').slice(0, MEMORY_LIMITS.query)).split(' ').filter((w) => w && !ASK_WORDS.has(w)))]
// the share of the question's words a point says (a word matches its plural or past form too)
function shareFound(asked, text) {
  const said = new Set(normalKey(text).split(' ').filter(Boolean))
  const has = (w) => said.has(w) || [...said].some((s) => s.length > 3 && w.length > 3 && (s.startsWith(w) || w.startsWith(s)))
  return asked.filter(has).length / asked.length
}

/** The card's words after its owner or due date changed (components.mjs actionCard's). */
export const actionLabel = (text, owner, due) => cardLabel(text, [owner || 'no owner yet', due && `due ${shortDate(due + 'T00:00:00Z')}`])

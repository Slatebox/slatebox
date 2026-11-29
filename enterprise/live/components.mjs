// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The call's smart components: native boards from the library (add_component), filled from the
// ledger with workshop_edits through the recipes' board reconcile (server/recipes/reconcile.mjs
// reconcileBoard), so a card a person moved, renamed or removed is theirs from then on, and a fresh
// board's lanes are renamed to these (only while it is fresh: no cards, no lane the agent keeps).
//   Decision log    team-board, lanes Proposed, Agreed and Final. A decision lands in Proposed or
//                   Agreed (the fold's status); the agent never places or moves a card into Final:
//                   only a person marks a decision final. (A board rule cannot say so: the engine's
//                   gate reads a card's fields and a lane board's cards carry none, so it refuses
//                   gate { needs: ['by'] } there. The agent's own edits are held to it instead,
//                   refuseAgentLanes, and the log's legend note says it.) Who decided and when is
//                   in the card's words ("Book the lake house · Ana · 4:12") and its fields { by, at }.
//   Action items    team-board, lanes To do, Doing and Done; cards { owner, due }, in To do.
//   Open questions  triage renamed Open, Parked and Answered; a question about a topic people
//                   stopped the agent on is parked.
//   Pros and cons   pros-cons (Pros, Cons, Questions) for a topic the call weighed (at least one pro
//                   and one con), or one people asked for (make-procon).
//   Recap           team-board renamed Decisions, Actions and Open questions, when the call ends (recap.mjs).
// A slate holds at most 8 boards (the app's MAX_BOARDS, checked by live-components): a board the slate has no room for is not
// added (planBoards). Decision and action rows are also notes on the mind map (desired.mjs), with
// who said them and when in the note's detail. Pure.
import { shortDate } from '../recipes/_shared/text.mjs'
import { isOpen, slugOf } from './ledger.mjs'

export const BOARD_LIMITS = Object.freeze({
  // the most boards one slate holds (the app's MAX_BOARDS, imports/api/common/slate-boards.mjs)
  perSlate: 8,
  // a board's cards (the engine's limit for a workshop), and a card's words
  cards: 24,
  label: 80,
  // pros-cons boards the agent adds by itself (asked-for ones come first and count too)
  procon: 3,
})

const lanes = (...pairs) => Object.freeze(pairs.map(([key, label]) => Object.freeze({ key, label })))
export const LIVE_BOARDS = Object.freeze({
  decisions: Object.freeze({ component: 'team-board', title: 'Decision log', lanes: lanes(['proposed', 'Proposed'], ['agreed', 'Agreed'], ['final', 'Final']) }),
  actions: Object.freeze({ component: 'team-board', title: 'Action items', lanes: lanes(['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']) }),
  questions: Object.freeze({ component: 'triage', title: 'Open questions', lanes: lanes(['open', 'Open'], ['parked', 'Parked'], ['answered', 'Answered']) }),
  procon: Object.freeze({ component: 'pros-cons', title: 'Pros and cons', lanes: lanes(['pros', 'Pros'], ['cons', 'Cons'], ['questions', 'Questions']) }),
  recap: Object.freeze({ component: 'team-board', title: 'Recap', lanes: lanes(['decisions', 'Decisions'], ['actions', 'Actions'], ['questions', 'Open questions']) }),
})
// Lanes the agent never puts a card in: they are people's to fill.
export const PEOPLE_ONLY_LANES = Object.freeze({ decisions: Object.freeze(['final']) })
// The order boards are added in when the slate has room for only some.
export const BOARD_ORDER = Object.freeze(['decisions', 'actions', 'questions', 'recap'])

export const DECISION_LEGEND = 'Decision log: move a decision to Final once it is settled. Only people do that; the agent never moves a decision to Final.'

/** Milliseconds from the call's start as "4:12" (or "1:04:12"). */
export function clockOf(ms) {
  const total = Math.max(0, Math.floor((Number(ms) || 0) / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const sec = String(total % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

const oneLine = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim()

/**
 * A card's words: what it is, then its details joined by " · ", within 80 characters. The details
 * stay whole; the words are cut (with an ellipsis) to make room.
 */
export function cardLabel(text, details = [], max = BOARD_LIMITS.label) {
  const tail = details.map(oneLine).filter(Boolean).join(' · ')
  const head = oneLine(text)
  const room = tail ? max - tail.length - 3 : max
  if (room < 12) return (tail ? `${head.slice(0, max - 1)}` : head).slice(0, max)
  const cut = head.length > room ? `${head.slice(0, room - 1).trimEnd()}…` : head
  return (tail ? `${cut} · ${tail}` : cut).slice(0, max)
}

const who = (row) => (row.speakers?.length ? row.speakers.slice(0, 2).join(', ') : 'someone')
const dueWords = (due) => (due ? `due ${shortDate(due + 'T00:00:00Z')}` : null)

/** A decision's card: in Proposed or Agreed, never Final; fields { by, at }. */
export function decisionCard(row) {
  const by = who(row)
  const at = clockOf(row.firstAt)
  return { key: row.key, label: cardLabel(row.data.text, [by, at]), lane: row.data?.status === 'proposed' ? 'proposed' : 'agreed', fields: { by, at } }
}

/** An action's card, in To do: fields { owner, due } (as said; null when nobody said). */
export function actionCard(row) {
  const owner = row.data?.owner || null
  const due = row.data?.due || null
  return { key: row.key, label: cardLabel(row.data.text, [owner || 'no owner yet', dueWords(due)]), lane: 'todo', fields: { owner, due } }
}

/** A question's card: Open, or Parked when people stopped the agent on its topic. */
export function questionCard(row, stopped = new Set()) {
  return { key: row.key, label: cardLabel(row.data.text, [who(row)]), lane: row.data?.topic && stopped.has(row.data.topic) ? 'parked' : 'open', fields: { by: who(row), at: clockOf(row.firstAt) } }
}

const byTime = (a, b) => (a.firstAt || 0) - (b.firstAt || 0) || a.key.localeCompare(b.key)
// the first 24, so a card once on a board stays there (never pushed off by a later one)
const firstCards = (rows, make) => rows.sort(byTime).slice(0, BOARD_LIMITS.cards).map(make)

/** A board as reconcileBoard takes it, from its spec. */
const boardOf = (key, spec, cards, title = spec.title) => ({ key, component: spec.component, title, lanes: spec.lanes.map((l) => ({ ...l })), cards })

/** The key of a topic's pros and cons board. */
export const proconKey = (topicKey) => `procon:${slugOf(String(topicKey).replace(/^topic:/, ''))}`

/**
 * The boards the ledger wants, most wanted first (BOARD_ORDER, then pros and cons): each
 * { key, component, title, lanes, cards: [{ key, label, lane, fields }] }. Only boards with
 * something to hold, apart from a pros and cons board people asked for (it may start empty).
 */
export function desiredBoards(rows = []) {
  const open = rows.filter(isOpen)
  const stopped = new Set(open.filter((r) => r.kind === 'topic' && r.data?.stopped).map((r) => r.key))
  const boards = []
  const decisions = open.filter((r) => r.kind === 'decision')
  if (decisions.length) boards.push(boardOf('decisions', LIVE_BOARDS.decisions, firstCards(decisions, decisionCard)))
  const actions = open.filter((r) => r.kind === 'action')
  if (actions.length) boards.push(boardOf('actions', LIVE_BOARDS.actions, firstCards(actions, actionCard)))
  const questions = open.filter((r) => r.kind === 'question')
  if (questions.length) boards.push(boardOf('questions', LIVE_BOARDS.questions, firstCards(questions, (r) => questionCard(r, stopped))))
  // pros and cons: asked for first, then the topics the call weighed
  const topics = open.filter((r) => r.kind === 'topic').sort(byTime)
  const under = (topic, kind) => open.filter((r) => r.kind === kind && r.data?.topic === topic.key)
  const asked = topics.filter((t) => t.data?.procon)
  const weighed = topics.filter((t) => !t.data?.procon && !t.data?.stopped && under(t, 'pro').length && under(t, 'con').length).slice(0, BOARD_LIMITS.procon)
  for (const topic of [...asked, ...weighed]) {
    const cards = [
      ...under(topic, 'pro').sort(byTime).map((r) => ({ key: r.key, label: cardLabel(r.data.text, [who(r)]), lane: 'pros', fields: { by: who(r) } })),
      ...under(topic, 'con').sort(byTime).map((r) => ({ key: r.key, label: cardLabel(r.data.text, [who(r)]), lane: 'cons', fields: { by: who(r) } })),
      ...under(topic, 'question').sort(byTime).map((r) => ({ key: r.key, label: cardLabel(r.data.text, [who(r)]), lane: 'questions', fields: { by: who(r) } })),
    ].slice(0, BOARD_LIMITS.cards)
    boards.push(boardOf(proconKey(topic.key), LIVE_BOARDS.procon, cards, oneLine(topic.data.text).slice(0, 100)))
  }
  return boards
}

/**
 * Which of the wanted boards this window may save: every board the agent already has on the slate,
 * and new ones in order while the slate has room (8 boards a slate, people's boards counted).
 *   wanted    desiredBoards (and the recap's)
 *   onSlate   how many boards the slate holds now
 *   ours      Set of board keys the agent already has on this slate
 * → { boards, skipped: [key] }
 */
export function planBoards(wanted = [], { onSlate = 0, ours = new Set(), max = BOARD_LIMITS.perSlate } = {}) {
  let room = Math.max(0, max - onSlate)
  const boards = []
  const skipped = []
  for (const board of wanted) {
    if (ours.has(board.key)) boards.push(board)
    else if (room > 0) {
      room -= 1
      boards.push(board)
    } else skipped.push(board.key)
  }
  return { boards, skipped }
}

/** The spec a board key is made from ('procon:<topic>' boards share one). */
export const specOf = (key) => LIVE_BOARDS[String(key).startsWith('procon:') ? 'procon' : key] || null

/**
 * The agent's edits to a board, held to its people-only lanes: an add or a move into one of them
 * (Final on the decision log) is never sent, whatever reconcile asked for.
 *   key      the board's key; laneIds  Map(lane key → the lane's id on the board)
 * → { edits, refused: count }
 */
export function refuseAgentLanes(key, edits = [], laneIds = new Map()) {
  const closed = new Set((PEOPLE_ONLY_LANES[key] || []).flatMap((lane) => [laneIds.get(lane), lane]).filter(Boolean))
  if (!closed.size) return { edits, refused: 0 }
  const target = (edit) => (typeof edit.lane === 'object' && edit.lane ? edit.lane.id : edit.lane)
  const kept = edits.filter((edit) => !((edit.kind === 'add_card' || edit.kind === 'move_card') && closed.has(target(edit))))
  return { edits: kept, refused: edits.length - kept.length }
}

// What the voting bar shows, from the viewer's vote view (votes.forSlate, the same view votes.get
// gives a token) and the note selected on the canvas. Pure, so the bar and its tests read the same.
// The rules themselves are imports/api/common/voting.mjs: the bar only asks them.
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { castRefusal, clock, noteLabel, timerView, VOTE_LIMITS } from '../../../api/common/voting.mjs'

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

export const BUDGET_CHOICES = Object.freeze([1, 2, 3, 4, 5, 6, 8, 10])
export const TIMER_CHOICES = Object.freeze([0, 1, 2, 3, 5, 10, 15])
// The results the bar lists before "Show all".
export const TOP_RESULTS = 5

/** The view's round as the rules read it (the bar has the viewer's own dots only). */
function roundForRules(view, me) {
  const round = view?.round
  if (!round) return null
  const notes = (round.mine || []).flatMap((row) => Array(row.dots).fill(row.noteId))
  return { status: round.status, budget: round.budget, perNote: round.perNote, ballots: notes.length ? { [me]: { notes } } : {} }
}

/** The timer at `now` (the server's time on this screen), as the bar says it. */
export function timerLine(timer, now) {
  if (!timer) return null
  let state = timer.state
  let left = timer.left
  if (state === 'running' && timer.endsAt) {
    const view = timerView({ state: 'running', seconds: timer.seconds, endsAt: Date.parse(timer.endsAt) }, now)
    state = view.state
    left = view.left
  }
  const label = state === 'done' ? 'Time is up' : state === 'paused' ? `${clock(left)} paused` : clock(left)
  return { state, left, text: label }
}

/**
 * The bar: whether it shows, its lines and the controls this viewer has. selectedIds: the notes
 * selected on the canvas (one may take a dot). setup: someone who may run it opened "Vote and timer".
 */
export function barModel(view, { selectedIds = [], selectedLabel = '', now = Date.now(), setup = false, me = 'me', allResults = false } = {}) {
  const round = view?.round || null
  const timer = timerLine(view?.timer || null, now)
  const canRun = Boolean(view?.canRun)
  const canVote = Boolean(view?.canVote)
  const show = Boolean(round || timer || (setup && canRun))
  // canAsk false: they run the vote by a project's link, and asking the Slatebox agent takes a right of their own
  const out = { show, timer, canRun, canVote, canAsk: canRun && view?.canAsk !== false, setup: Boolean(setup && canRun), round: null, note: null, results: [] }
  if (!round) return out
  const status = round.status
  out.round = {
    status,
    title: status === 'revealed' ? 'Vote results' : 'Dot vote',
    rules: round.rules || [],
    left: round.left,
    // Before the reveal everyone sees the turnout, never the tallies.
    turnout: `${plural(round.voters, 'person', 'people')} voted`,
    mine: status === 'open' && canVote ? `${round.left} of ${plural(round.budget, 'dot')} left` : null,
  }
  const one = selectedIds.length === 1 ? selectedIds[0] : null
  if (status === 'open' && canVote) {
    if (!one) out.note = { hint: selectedIds.length > 1 ? 'Select one note to vote on it.' : 'Select a note to put a dot on it.' }
    else {
      const rules = roundForRules(view, me)
      const mine = (round.mine || []).find((row) => row.noteId === one)?.dots || 0
      const refusal = castRefusal(rules, me, one)
      out.note = {
        noteId: one,
        mine,
        // The rule's own sentence when a dot is refused (no dots left, the note is full).
        add: refusal ? { disabled: true, why: refusal.message } : { disabled: false },
        remove: mine > 0,
        label: selectedLabel || 'A note with no words',
        text: mine ? `Your dots here: ${mine}` : 'No dot of yours here',
      }
    }
  }
  if (status === 'revealed') {
    const all = round.results || []
    out.results = allResults ? all : all.slice(0, TOP_RESULTS)
    // "Show all" while more results are hidden.
    out.moreResults = allResults ? 0 : Math.max(0, all.length - TOP_RESULTS)
    out.summaryTaskId = round.summaryTaskId || null
  }
  return out
}

/**
 * What a dot would go on: the notes selected on the canvas, or the card selected on a board (a retro,
 * pros and cons, must/should/could), named as the canvas names its note (card-<id>, or <board>:card-<id>
 * on a further board), which is the id the server takes. selectedLabel: the one note's words, so the bar
 * (and a screen reader) says which note the dot goes on.
 */
export function voteSelection(frame, boards = [], slate = null) {
  const cardsByNode = new Map()
  for (const board of boards || []) {
    const names = workshopNodeIds.of(board?.boardId && board.boardId !== 'main' ? board.boardId : undefined)
    for (const card of board?.model?.cards || []) if (card?.id) cardsByNode.set(names.card(card.id), card)
  }
  let selectedIds = ['node', 'nodes'].includes(frame?.kind) ? (frame.ids || []).filter(Boolean) : []
  if (!selectedIds.length) {
    const picked = (boards || []).find((board) => board?.selection?.kind === 'card' && board.selection.id)
    if (picked) selectedIds = [workshopNodeIds.of(picked.boardId && picked.boardId !== 'main' ? picked.boardId : undefined).card(picked.selection.id)]
  }
  let selectedLabel = ''
  if (selectedIds.length === 1) {
    const one = selectedIds[0]
    const card = cardsByNode.get(one)
    const node = card ? { options: { text: card.label } } : slate?.v2?.getNode?.(one) || (slate?.nodes?.allNodes || []).find((n) => n?.options?.id === one)
    selectedLabel = noteLabel(node)
  }
  return { selectedIds, selectedLabel }
}

/** The setup's choices, checked by the same rules the server uses. */
export function setupInput({ budget, perNote, minutes }) {
  const input = { budget, perNote: Math.min(perNote, budget) }
  if (minutes) input.seconds = Math.min(VOTE_LIMITS.seconds.max, Math.round(minutes * 60))
  return input
}

/**
 * What a call that went through celebrates (api/common/delight.mjs DELIGHT_EVENTS.vote): a dot put on a note ripples
 * that note; the reveal is a burst. Taking a dot back, clearing, starting or summing up celebrate nothing.
 * → { event, at } | null
 */
export function voteDelight(method, input = {}) {
  if (method === 'votes.cast' && !input?.remove && input?.noteId) return { event: 'cast', at: { nodeId: input.noteId } }
  if (method === 'votes.reveal') return { event: 'reveal', at: { reason: 'revealed' } }
  return null
}

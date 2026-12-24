// Dot voting and the shared timer: the rules, as data. Pure, so the voting bar on the canvas, the
// server (server/voting/core.mjs), every token surface (votes.* and timer.set: REST, MCP, exec and
// the CLI) and the tests ask the same functions. As the board rulebook does, a refusal and the bar's
// caption are sentences made from the rule (voteRuleLines, castRefusal), never stored, so they
// cannot drift from what the rule does.
//
// The rules:
//   - A round has a budget: each person has that many dots, and puts at most perNote of them on
//     one note. An agent votes as its person: its dots come out of that person's budget, so a
//     person with many agents still has one budget.
//   - Dots go on notes that are on the slate. Taking a dot back gives it back to the budget.
//   - While the round is open, nobody sees the tallies: each voter sees their own dots, and
//     everyone sees how many people have voted. Reveal closes the round and shows the tallies
//     (how many dots each note has), never who put them there.
//   - Starting, revealing and clearing a round, and the timer, are for people who may edit the
//     slate (and their agents). Voting is for anyone who may edit or comment.
//   - The timer is shared: start, pause, resume and reset show the same time on every screen.
//     It does not end the round; the person running the session reveals when they are ready.

import { withoutTags } from './mermaid/text-scan.mjs'

export const VOTE_LIMITS = Object.freeze({
  budget: { min: 1, max: 20, default: 3 },
  perNote: { min: 1, max: 20, default: 1 },
  // the timer, in seconds: 10 seconds to 2 hours
  seconds: { min: 10, max: 7200 },
  // people (with their agents) who may hold dots in one round
  voters: 500,
  // the most results a read gives
  results: 100,
  // a note's words, as a result names it
  label: 80,
})

export const ROUND_STATES = Object.freeze(['open', 'revealed'])
export const TIMER_STATES = Object.freeze(['running', 'paused', 'done'])
export const TIMER_ACTIONS = Object.freeze(['start', 'pause', 'resume', 'reset'])

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** A round's settings, filled in and checked. Throws the sentence a person is given. */
export function roundSettings({ budget, perNote } = {}) {
  const b = budget ?? VOTE_LIMITS.budget.default
  const p = perNote ?? Math.min(VOTE_LIMITS.perNote.default, b)
  const whole = (n, { min, max }) => Number.isInteger(n) && n >= min && n <= max
  if (!whole(b, VOTE_LIMITS.budget)) throw new Error(`Give each person ${VOTE_LIMITS.budget.min} to ${VOTE_LIMITS.budget.max} dots.`)
  if (!whole(p, VOTE_LIMITS.perNote)) throw new Error(`Allow ${VOTE_LIMITS.perNote.min} to ${VOTE_LIMITS.perNote.max} dots on one note.`)
  if (p > b) throw new Error('A note cannot take more dots than a person has.')
  return { budget: b, perNote: p }
}

/** The round's rules as the bar says them, and as a refusal explains them. */
export function voteRuleLines(round) {
  if (!round) return []
  const lines = [`Each person has ${plural(round.budget, 'dot')}${round.perNote < round.budget ? `, at most ${round.perNote} on one note` : ''}.`]
  lines.push(round.status === 'revealed' ? 'Voting is closed. The results are showing.' : 'Results stay hidden until the reveal.')
  return lines
}

/** A voter's dots in a round: { [noteId]: count }. */
export function dotsOf(round, voterId) {
  const notes = round?.ballots?.[voterId]?.notes || []
  const mine = {}
  for (const id of notes) mine[id] = (mine[id] || 0) + 1
  return mine
}

/** How many dots a voter has left. */
export function dotsLeft(round, voterId) {
  if (!round) return 0
  return Math.max(0, round.budget - (round.ballots?.[voterId]?.notes?.length || 0))
}

/**
 * Whether this voter may add (or take back) a dot on this note now: null when they may, else
 * { code, status, message }. The one check: the server for people and agents, the bar to grey out.
 */
export function castRefusal(round, voterId, noteId, { remove = false, noteExists = true } = {}) {
  if (!round) return { status: 409, code: 'no_vote', message: 'There is no vote on this slate. Someone who can edit it starts one.' }
  if (round.status !== 'open') return { status: 409, code: 'vote_closed', message: 'Voting is closed: the results are showing.' }
  const mine = dotsOf(round, voterId)
  if (remove) {
    if (!mine[noteId]) return { status: 409, code: 'no_dot_here', message: 'You have no dot on that note.' }
    return null
  }
  if (!noteExists) return { status: 404, code: 'not_found', message: 'There is no note with that id on this slate.' }
  if (!dotsLeft(round, voterId)) return { status: 409, code: 'no_dots_left', message: `You have used all ${plural(round.budget, 'dot')}. Take one back to move it.` }
  if ((mine[noteId] || 0) >= round.perNote)
    return { status: 409, code: 'note_full', message: round.perNote === 1 ? 'You already have a dot on that note.' : `You already have ${round.perNote} dots on that note, the most one note takes.` }
  const voters = Object.keys(round.ballots || {})
  if (!voters.includes(voterId) && voters.length >= VOTE_LIMITS.voters)
    return { status: 409, code: 'too_many_voters', message: `A vote takes up to ${VOTE_LIMITS.voters} people.` }
  return null
}

/** The round after one dot is added or taken back (the check has passed). */
// A ballot never stores a name. In a rehearsal, keep the origin of each dot private
// so removing a vote cannot turn a delegated vote into a learner's own contribution.
export function withCast(round, voterId, noteId, { remove = false, agent = false } = {}) {
  const own = round.ballots?.[voterId]
  const notes = [...(own?.notes || [])]
  const agentDots = round.teamDrill ? [...(own?.agentDots || notes.map(() => false))] : null
  if (remove) {
    const index = notes.lastIndexOf(noteId)
    notes.splice(index, 1)
    agentDots?.splice(index, 1)
  } else {
    notes.push(noteId)
    agentDots?.push(agent)
  }
  const ballots = { ...(round.ballots || {}) }
  if (notes.length) ballots[voterId] = { notes, ...(agentDots?.some(Boolean) && { agentDots }) }
  else delete ballots[voterId]
  return { ...round, ballots }
}

/** The tallies: [{ noteId, dots }], most dots first (then the note voted on first). Only shown once revealed. */
export function tallies(round) {
  const counts = new Map()
  for (const ballot of Object.values(round?.ballots || {}))
    for (const id of ballot.notes || []) counts.set(id, (counts.get(id) || 0) + 1)
  return [...counts.entries()].map(([noteId, dots]) => ({ noteId, dots })).sort((a, b) => b.dots - a.dots)
}

/** How many people have voted, and how many dots are on the slate. Shown while the round is open too. */
export function turnout(round) {
  const ballots = Object.values(round?.ballots || {})
  return { voters: ballots.filter((ballot) => ballot.notes?.length).length, dots: ballots.reduce((sum, ballot) => sum + (ballot.notes?.length || 0), 0) }
}

// ---- the timer -------------------------------------------------------------------------------

/** The timer as a screen shows it at `now`: state, the seconds left and when it ends. */
export function timerView(timer, now) {
  if (!timer) return null
  if (timer.state === 'paused') return { state: 'paused', seconds: timer.seconds, left: Math.ceil(timer.leftMs / 1000), endsAt: null }
  const leftMs = Math.max(0, timer.endsAt - now)
  return { state: leftMs > 0 ? 'running' : 'done', seconds: timer.seconds, left: Math.ceil(leftMs / 1000), endsAt: new Date(timer.endsAt).toISOString() }
}

/** The stored timer after an action at `now`. Throws the sentence a person is given. */
export function nextTimer(timer, action, { seconds, now }) {
  const view = timerView(timer, now)
  switch (action) {
    case 'start': {
      const s = seconds ?? timer?.seconds
      if (!Number.isInteger(s) || s < VOTE_LIMITS.seconds.min || s > VOTE_LIMITS.seconds.max)
        throw new Error(`Set the timer from ${VOTE_LIMITS.seconds.min} seconds to ${VOTE_LIMITS.seconds.max / 3600} hours.`)
      return { state: 'running', seconds: s, endsAt: now + s * 1000, leftMs: null }
    }
    case 'pause':
      if (view?.state !== 'running') throw new Error('The timer is not running.')
      return { ...timer, state: 'paused', leftMs: timer.endsAt - now, endsAt: null }
    case 'resume':
      if (view?.state !== 'paused') throw new Error('The timer is not paused.')
      return { ...timer, state: 'running', endsAt: now + timer.leftMs, leftMs: null }
    case 'reset':
      return null
    default:
      throw new Error('Start, pause, resume or reset the timer.')
  }
}

/** mm:ss (or h:mm:ss) for the bar. */
export function clock(seconds) {
  const s = Math.max(0, Math.ceil(seconds || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rest = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${rest}` : `${m}:${rest}`
}

// ---- a note's words, for a result --------------------------------------------------------------

/** A note's words on one line, without markup, at most VOTE_LIMITS.label characters. */
export function noteLabel(node) {
  const raw = String(node?.options?.text ?? '')
  const text = withoutTags(raw).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()
  return text.length > VOTE_LIMITS.label ? text.slice(0, VOTE_LIMITS.label - 1) + '…' : text
}

/**
 * What one voter sees of the slate's vote and timer at `now` (votes.get, the bar). Before the
 * reveal: the rules, their own dots, how many have voted. After: the tallies too, each with its
 * note's words (data written by people) when the note is still on the slate.
 */
export function voteView(doc, voterId, { now, nodes = [] } = {}) {
  const round = doc?.round || null
  const byId = new Map((nodes || []).map((node) => [node?.options?.id, node]))
  const out = {
    round: null,
    timer: timerView(doc?.timer || null, now),
  }
  if (!round) return out
  const mine = dotsOf(round, voterId)
  out.round = {
    id: round.id,
    status: round.status,
    budget: round.budget,
    perNote: round.perNote,
    rules: voteRuleLines(round),
    startedBy: round.startedBy || '',
    startedAt: new Date(round.startedAt).toISOString(),
    revealedAt: round.revealedAt ? new Date(round.revealedAt).toISOString() : null,
    left: dotsLeft(round, voterId),
    mine: Object.entries(mine).map(([noteId, dots]) => ({ noteId, dots })),
    ...turnout(round),
    summaryTaskId: round.summary?.taskId || null,
  }
  if (round.status === 'revealed')
    out.round.results = tallies(round)
      .filter((row) => byId.has(row.noteId))
      .slice(0, VOTE_LIMITS.results)
      .map((row) => ({ ...row, text: noteLabel(byId.get(row.noteId)) }))
  return out
}

/**
 * The words the Slatebox agent is asked with for "Summarize votes": the tallies by note id (the agent
 * reads the notes' words from the slate itself, so nothing a person wrote is put in the request).
 * At most 500 characters, the agent task limit.
 */
export function summaryRequest(results, { voters, dots }) {
  const top = (results || []).slice(0, 8)
  const head = `Summarize this slate's dot vote (${plural(dots, 'dot')} from ${plural(voters, 'person', 'people')}). Most voted notes, by note id: `
  const tail = '. Add one decision note beside the top note: the winners in order with their dots, and the next step. Change no other note.'
  let list = top.map((row) => `${row.noteId} (${row.dots})`)
  while (list.length > 1 && (head + list.join(', ') + tail).length > 500) list = list.slice(0, -1)
  return (head + list.join(', ') + tail).slice(0, 500)
}

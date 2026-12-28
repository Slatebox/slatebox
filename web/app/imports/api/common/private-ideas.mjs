// Private ideas (a private round): the rules, as data. Pure, so the ideas bar on the canvas, the server
// (server/ideas/core.mjs), every token surface (ideas.*: REST, MCP, exec and the CLI) and the tests ask
// the same functions. A refusal and the bar's caption are sentences made from the rule, never stored.
//
// The rules:
//   - Someone who may edit the slate starts a round, with an optional question ("What went well?")
//     and anonymous on or off (on unless they say otherwise).
//   - While the round is open, everyone who may edit or comment writes ideas that only they see:
//     their ideas are kept on the server, never in the slate or its live document, so no other
//     screen, agent or the collaboration room gets their words. Everyone sees how many ideas, from
//     how many people, are in. An agent writes as its person, from the same allowance.
//   - Reveal puts every idea on the slate as a note, all at once. Anonymous: the notes carry no
//     name and come in a shuffled order, and the round keeps no author once revealed. Named: each
//     note ends with its author's name.
//   - After the reveal, Group ideas asks the Slatebox agent to sort the revealed notes into themes,
//     as an agent task (it spends agent requests, as every Slatebox agent task does). The grouping
//     is a draft: suggestions people keep or discard; nothing is saved until they keep it.

import { withoutTags } from './mermaid/text-scan.mjs'
import { stickyStyle } from './note-look.mjs'
export const IDEA_LIMITS = Object.freeze({
  // ideas one person (with their agents) keeps in one round
  perPerson: 20,
  // people who may hold ideas in one round
  people: 300,
  // an idea's words
  text: 280,
  // the round's question
  prompt: 160,
})

export const IDEA_ROUND_STATES = Object.freeze(['open', 'revealing', 'revealed'])

// How revealed ideas are drawn: sticky notes in a grid beside the slate's notes.
export const IDEA_NOTE = Object.freeze({ width: 220, height: 160, gap: 24, columns: 6 })
export const IDEA_NOTE_STYLE = Object.freeze({ ...stickyStyle('#fff2a8'), foregroundColor: '#1f2a22', fontSize: 18 })
const EMPTY_ORIGIN = Object.freeze({ x: 5000, y: 5000 })

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** Plain words, as written (3² stays 3²): no markup, no control characters, one space between words, at most max characters. */
export function plainWords(text, max) {
  return withoutTags(String(text ?? '').normalize('NFC'))
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
    .trim()
}

/** A round's settings, filled in and checked. */
export function ideaRoundSettings({ prompt, anonymous } = {}) {
  return { prompt: plainWords(prompt, IDEA_LIMITS.prompt), anonymous: anonymous !== false }
}

/** The rules of a round, as the bar says them. */
export function ideaRuleLines(round) {
  if (!round) return []
  if (round.status !== 'open') return [round.anonymous ? 'Revealed without names.' : 'Revealed with names.']
  return [
    `Only you see your ideas until the reveal (up to ${IDEA_LIMITS.perPerson} each).`,
    round.anonymous ? 'They are shown without names.' : 'They are shown with your name.',
  ]
}

const own = (round, userId) => (round?.ideas || []).filter((idea) => idea.by === userId)

/** Why this idea may not be added (or taken back), or null when it may. */
export function ideaRefusal(round, userId, { text, remove = null } = {}) {
  if (!round) return { status: 409, code: 'no_round', message: 'There is no private round on this slate. Someone who can edit it starts one.' }
  if (round.status !== 'open') return { status: 409, code: 'round_closed', message: 'This round was revealed. Ideas are notes on the slate now.' }
  if (remove) {
    if (!own(round, userId).some((idea) => idea.id === remove)) return { status: 404, code: 'not_found', message: 'You have no idea with that id in this round.' }
    return null
  }
  const words = plainWords(text, Infinity)
  if (!words || words.length > IDEA_LIMITS.text) return { status: 400, code: 'invalid_request', message: `Write an idea of 1 to ${IDEA_LIMITS.text} characters.` }
  if (own(round, userId).length >= IDEA_LIMITS.perPerson)
    return { status: 409, code: 'too_many_ideas', message: `You have ${IDEA_LIMITS.perPerson} ideas in this round, the most one person keeps. Take one back to add another.` }
  const people = new Set((round.ideas || []).map((idea) => idea.by))
  if (!people.has(userId) && people.size >= IDEA_LIMITS.people)
    return { status: 409, code: 'round_full', message: `${IDEA_LIMITS.people} people have ideas in this round, the most one round holds.` }
  return null
}

/** The round with this idea added, or taken back (remove: its id). */
export function withIdea(round, userId, { id, text, at, remove = null, agent = false }) {
  if (remove) return { ...round, ideas: (round.ideas || []).filter((idea) => !(idea.id === remove && idea.by === userId)) }
  return { ...round, ideas: [...(round.ideas || []), { id, by: userId, ...(round.teamDrill && agent && { agent: true }), text: plainWords(text, IDEA_LIMITS.text), at }] }
}

/** How many ideas, from how many people. */
export function ideaTurnout(round) {
  if (!round) return { ideas: 0, people: 0 }
  if (round.status === 'revealed') return { ideas: round.count ?? 0, people: round.people ?? 0 }
  const ideas = round.ideas || []
  return { ideas: ideas.length, people: new Set(ideas.map((idea) => idea.by)).size }
}

const iso = (at) => (at ? new Date(at).toISOString() : null)

/**
 * What one viewer sees of the round: its question and rules, their own ideas and the turnout. Never
 * anyone else's words or who wrote what: before the reveal those stay on the server, and after it
 * they are the notes on the slate.
 */
export function ideasView(doc, userId) {
  const round = doc?.round
  if (!round) return { round: null }
  const { ideas, people } = ideaTurnout(round)
  const mine = round.status === 'revealed' ? [] : own(round, userId).map((idea) => ({ id: idea.id, text: idea.text }))
  return {
    round: {
      id: round.id,
      status: round.status,
      prompt: round.prompt || '',
      anonymous: Boolean(round.anonymous),
      rules: ideaRuleLines(round),
      startedBy: round.startedBy || '',
      startedAt: iso(round.startedAt),
      revealedAt: iso(round.revealedAt),
      mine,
      left: round.status === 'open' ? IDEA_LIMITS.perPerson - mine.length : 0,
      ideas,
      people,
      noteIds: round.status === 'revealed' ? [...(round.noteIds || [])] : [],
      clusterTaskId: round.cluster?.taskId || null,
    },
  }
}

/** The id prefix every note one round reveals shares: what Group ideas names. */
export const ideaNotePrefix = (roundId) => `idea-${String(roundId).replace(/[^A-Za-z0-9]/g, '').slice(0, 24)}-`

// A stable shuffle (by a hash of each idea's id), so an anonymous reveal's order says nothing of who
// wrote what, and the same round reveals in the same order on a retry.
function hash(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/**
 * The plan that puts a round's ideas on the slate: one sticky note each, in a grid to the right of
 * the slate's notes (or at the canvas's middle on an empty slate). names(userId) gives an author's
 * name for a named round. Answers { operations, noteIds }.
 */
export function revealPlan(round, { nodes = [], names = () => '' } = {}) {
  const ideas = [...(round?.ideas || [])]
  if (round?.anonymous !== false) ideas.sort((a, b) => hash(round.id + a.id) - hash(round.id + b.id))
  else ideas.sort((a, b) => (a.at ?? 0) - (b.at ?? 0))
  const placed = (nodes || []).map((node) => node?.options).filter((o) => o && Number.isFinite(o.xPos) && Number.isFinite(o.yPos))
  const origin = placed.length
    ? { x: Math.max(...placed.map((o) => o.xPos + (Number(o.width) || 0))) + 160, y: Math.min(...placed.map((o) => o.yPos)) }
    : EMPTY_ORIGIN
  const { width, height, gap } = IDEA_NOTE
  const columns = Math.max(1, Math.min(IDEA_NOTE.columns, Math.ceil(Math.sqrt(ideas.length))))
  const prefix = ideaNotePrefix(round.id)
  const operations = []
  const noteIds = []
  ideas.forEach((idea, i) => {
    const id = prefix + (i + 1)
    const name = round.anonymous === false ? plainWords(names(idea.by), 60) : ''
    noteIds.push(id)
    operations.push({
      kind: 'add_nodes',
      count: 1,
      ids: [id],
      shape: 'stickynote',
      text: name ? `${idea.text}\n— ${name}` : idea.text,
      x: Math.round(origin.x + (i % columns) * (width + gap)),
      y: Math.round(origin.y + Math.floor(i / columns) * (height + gap)),
      width,
      height,
      style: { ...IDEA_NOTE_STYLE },
    })
  })
  return { operations, noteIds }
}

/**
 * What the Slatebox agent is asked to group a revealed round: the notes by their id prefix and
 * count, never anyone's words (the agent reads those from the slate), at most 500 characters.
 */
export function clusterRequest(round) {
  const count = round?.count ?? round?.noteIds?.length ?? 0
  return (
    `Group the ${plural(count, 'idea')} revealed in this slate's private round (the notes whose ids start with ${ideaNotePrefix(round.id)}) into a few themes. ` +
    'Add one heading note per theme and move each idea note under its theme. Keep every idea\'s words. Change no other note.'
  ).slice(0, 500)
}

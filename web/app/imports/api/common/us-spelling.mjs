// US spelling for what the agent shows a visitor (copy rule: American English everywhere). The prompts ask for it; at a
// low reasoning effort the model still slips now and then ("centre", "favourites", "colour"), so the start conversation's
// questions, chips and plan pass through here before anyone sees them or a board is drafted from them.
// Only whole words from a fixed list change, keeping their case (centre → center, Colour → Color, ORGANISE → ORGANIZE),
// plus the -isation family (organisation → organization). A word the person typed, or that the site they named uses
// (keep), is left as it is where it appears in the same case: it may be a name, such as the Centre Pompidou or their
// Organisation's own spelling (Centre stays in "Garden Centre"; the agent's own lowercase centre still becomes center). Pure.

export { usSpelling } from './architecture/spelling.mjs'
import { usSpelling } from './architecture/spelling.mjs'

/** A start turn ({ kind: 'ask', question, suggestions? } or { kind: 'plan', plan, summary }) in US spelling. */
export function usSpellingTurn(turn, { keep = '' } = {}) {
  if (!turn || typeof turn !== 'object') return turn
  const us = (value) => usSpelling(value, { keep })
  if (turn.kind === 'ask') return { ...turn, question: us(turn.question), ...(turn.suggestions && { suggestions: turn.suggestions.map(us) }) }
  if (turn.kind !== 'plan' || !turn.plan) return turn
  const { plan } = turn
  return {
    ...turn,
    summary: us(turn.summary),
    plan: {
      ...plan,
      title: us(plan.title), blurb: us(plan.blurb),
      ...(plan.read && { read: us(plan.read) }), ...(plan.next && { next: us(plan.next) }),
      boards: (plan.boards || []).map((board) => ({ ...board, name: us(board.name), brief: us(board.brief), why: us(board.why) })),
    },
  }
}

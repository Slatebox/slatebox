// US spelling for what the agent shows a visitor (copy rule: American English everywhere). The prompts ask for it; at a
// low reasoning effort the model still slips now and then ("centre", "favourites", "colour"), so the start conversation's
// questions, chips and plan pass through here before anyone sees them or a board is drafted from them.
// Only whole words from a fixed list change, keeping their case (centre → center, Colour → Color, ORGANISE → ORGANIZE),
// plus the -isation family (organisation → organization). A word the person typed, or that the site they named uses
// (keep), is left as it is where it appears in the same case: it may be a name, such as the Centre Pompidou or their
// Organisation's own spelling (Centre stays in "Garden Centre"; the agent's own lowercase centre still becomes center). Pure.

export { usSpelling } from './architecture/spelling.mjs'
import { usSpelling } from './architecture/spelling.mjs'

// The agent answers in the person's language ("Unser Umzug ins neue Büro"), and words of another one are not English ones misspelled
// (the French "centre", the German "Programme"). Told by the small words every sentence has.
const ENGLISH = /\b(?:the|and|of|for|your|you|with|should|which|what|who|how|this|to|is|are)\b/gi
const OTHER = /[äöüßñçœøåãõ¿¡]|\b(?:der|das|und|für|mit|ein|eine|ist|wer|wie|le|les|une|des|pour|avec|vos|votre|est|qui|el|una|para|con|por|del|il|gli|della|che|het|een|voor|os|uma|och|att)\b/gi
const count = (text, pattern) => text.match(pattern)?.length ?? 0
const lead = (text) => count(text, ENGLISH) - count(text, OTHER)
/** Whether an answer is in English: more English words than others; where it is too short to say, as what the person wrote (said). */
const inEnglish = (words, said) => (lead(words.filter(Boolean).join(' ')) || lead(String(said ?? ''))) > 0

/** A start turn ({ kind: 'ask', question, suggestions? } or { kind: 'plan', plan, summary }) in US spelling, when it is in English. */
export function usSpellingTurn(turn, { keep = '' } = {}) {
  if (!turn || typeof turn !== 'object') return turn
  const { plan: its } = turn
  if (!inEnglish([turn.question, ...(turn.suggestions ?? []), turn.summary, its?.title, its?.blurb, ...(its?.boards ?? []).flatMap((board) => [board.name, board.brief, board.why])], keep)) return turn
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

// Notes a board's reveal rule keeps hidden until the board is answered (slateboxjs workshops/learnRules.ts). On the canvas a
// reader does not see them before that; a picture or file of a slate is handed on to readers, so it leaves them out too.
import { revealRule } from 'slateboxjs/workshops/model'
import { revealDue } from 'slateboxjs/workshops/learn'
import { slateBoards } from './slate-boards.mjs'
import { waitingWords } from './waiting-words.mjs'
import { withoutTags } from './mermaid/text-scan.mjs'
import { answersIn } from './answer-words.mjs'

/** The ids of the slate's notes that still wait for an answer, by its boards as they are saved. */
export const waitingNotes = (slate) => new Set(slateBoards(slate).flatMap((board) => waitingOn(board.model.workshop)))

/** The ids one board still hides. */
export function waitingOn(workshop) {
  const rule = revealRule(workshop)
  if (!rule?.notes?.length) return []
  // (what a host has let one person see is that person's, and never on the saved board)
  try { return revealDue(workshop, rule.after, false) ? [] : rule.notes } catch { return rule.notes /* a board this build cannot read */ }
}

/** The ids of every note a board's reveal rule has to do with, whether it hides them now or not. */
export const heldNotes = (slate) => new Set(slateBoards(slate).flatMap((board) => revealRule(board.model.workshop)?.notes ?? []))

const plain = (text) => withoutTags(String(text ?? ''))
/**
 * The ids of what a style wrote on the slate (its titles, captions and numbers) out of those notes' words, while the board was
 * answered, that no note in sight says (answer-words.mjs).
 */
export function quotingArt(nodes, hidden) {
  const out = new Set()
  if (!hidden.size) return out
  const isArt = (options) => typeof options?.styleRole === 'string' && options.styleRole !== ''
  const all = (nodes || []).map((node) => node?.options).filter(Boolean), art = all.filter((options) => isArt(options) && options.text && !hidden.has(options.id))
  if (!art.length) return out
  const told = answersIn(all.filter((options) => hidden.has(options.id)).map((options) => plain(options.text)), all.filter((options) => !hidden.has(options.id) && !isArt(options)).map((options) => plain(options.text)), { everyNumber: true })
  for (const options of art) if (told(plain(options.text))) out.add(options.id)
  return out
}

/**
 * A slate about to be drawn, without those notes (or the ones named in hidden), what a style wrote out of them, and the lines that end on them. waiting: how many notes were left out.
 * told: the notes a style's words are judged by, where the drawing also has some of its own (a timeline's years).
 */
export function withoutWaitingNotes(drawn, slate, hidden = waitingNotes(slate), told = drawn.nodes) {
  if (!hidden.size) return drawn
  const left = drawn.nodes.filter((node) => !hidden.has(node?.options?.id)), art = quotingArt(told, hidden)
  return { ...drawn, nodes: art.size ? left.filter((node) => !art.has(node?.options?.id)) : left, waiting: drawn.nodes.length - left.length }
}

/** What Mermaid text says of them: it is the slate's own source, and holds them. */
export const waitingInText = (slate) => {
  const ids = waitingNotes(slate), held = (slate?.nodes || []).filter((node) => ids.has(node?.options?.id)).length
  return held ? [`This text also holds notes a board still hides: ${waitingWords(held)[0]}.`] : []
}

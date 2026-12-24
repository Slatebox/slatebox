// A message on a slate that holds a board as well as (or before) a design: is it a design's, or the board's? The board's own
// conversation could only change the board, so "make a flyer for our team offsite, April 9, Pine Lodge" came back as an empty
// preview (2026-12-24). A new design is made beside the board, as on a slate of plain notes; what is said while a design is
// spoken about is that design's; everything else, and whatever the board reads about itself, stays the board's. Pure.
import { startAsk } from './say.mjs'
import { plainDesign } from './request.mjs'
import { talksAboutBoard } from '../slate-ask.mjs'

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Said of the board itself while a design is spoken about: "what is on this board?", "add a card about parking".
const OF_BOARD = /\b(?:the|this|that|a|an|my|our|each|every|new)\s+(?:[\w-]+\s+)?(?:board|swimlane|lane|column)s?\b|^\s*(?:please\s+)?(?:add|create|move)\b[^,.]*\bcards?\b/i
const INTO = /\b(?:to|into|in|under|onto|on)\s+(?:the\s+|this\s+|that\s+|my\s+|our\s+)?(?:[\p{L}\p{N}&’'-]+\s+){0,4}?(?:lane|column|stage|station|board|list)s?\s*[.!]*$/iu

/** Whether the words end by putting what they ask for onto a board: "… in the Doing column", "… to To do". */
export function intoBoard(message, boards = []) {
  const text = String(message ?? '').trim()
  if (INTO.test(text)) return true
  return boards.flatMap(({ model }) => model?.lanes ?? []).map((lane) => String(lane?.label ?? '').trim()).filter(Boolean)
    .some((label) => new RegExp(`\\s(?:to|into|in|under|onto)\\s+(?:the\\s+)?["“]?${escape(label)}["”]?\\s*[.!]*$`, 'i').test(text))
}

/**
 * boards: the slate's boards ({ model }); reads(message): whether the board's own sentences read it; choosing: designs wait to be
 * chosen; selected: a page, or something on one, is; held: a board, or something on one, is; talking: the newest reply is a design's.
 * → 'make' a new design · 'talk' about the one there is · null, the board's
 */
export function besideBoard(message, { boards = [], reads = () => false, choosing = false, selected = false, held = false, talking = false } = {}) {
  const text = String(message ?? '').trim()
  if (!text) return null
  const fresh = Boolean(startAsk(text) ?? plainDesign(text)) && !intoBoard(text, boards)
  // (designs waiting to be chosen: a new ask is answered by the choice itself, which says how to leave it)
  if (fresh) return choosing ? 'talk' : 'make'
  if (!choosing && !selected && !(talking && !held)) return null
  if (OF_BOARD.test(text) || (reads(text) && boards.some(({ model }) => talksAboutBoard(text, model)))) return null
  return 'talk'
}

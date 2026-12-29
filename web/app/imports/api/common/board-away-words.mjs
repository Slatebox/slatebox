// "Delete this board", "remove the Sprint retro board from the slate": whether a chat message asks for a whole board to go,
// and which. Read before anything else reads it, by rule and never by a model. Pure: `boards` are the page's boards
// ({ boardId, focus, selection, model }), as in board-pick.mjs.
import { boardNames, politely } from './board-pick.mjs'

const words = (text) => String(text ?? '').toLowerCase().replace(/×/g, ' x ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const VERB = /^(?:delete|remove|trash|bin|scrap|get rid of|throw away|throw out|take (?:off|away|down)|take(?= .+ (?:off|away|down)\b)) (.+)$/
const TAIL = / (?:please|now|completely|entirely|for good|from (?:this|the|my|our) (?:slate|canvas)|off (?:this|the|my|our) (?:slate|canvas)|off|away|down)$/
const HEAD = /^(?:this|that|the|my|our|whole|entire) /

/** → null, { board } or { ask: boards } when it can't be told which. chosen: the board they picked for these words. */
export function boardAwayAsked(boards, message, chosen = null) {
  let rest = VERB.exec(words(String(message ?? '').trim().replace(politely, '')))?.[1]
  if (!rest || !boards.length) return null
  while (TAIL.test(rest)) rest = rest.replace(TAIL, '')
  while (HEAD.test(rest)) rest = rest.replace(HEAD, '')
  if (rest === 'board') {
    if (chosen) return { board: chosen }
    const held = boards.length === 1 ? boards[0] : boards.find((board) => board.focus) ?? boards.find((board) => board.selection)
    return held ? { board: held } : { ask: boards }
  }
  const called = rest.replace(/^board (?:called|named|titled) /, '').replace(/ board$/, '')
  const named = boards.filter(({ model }) => boardNames(model).some((name) => name === rest || name === called))
  if (!named.length) return null
  // (its bare name may be a card's or a column's too: those are the board's own to read)
  const bare = called === rest
  if (bare && boards.some(({ model }) => [...(model?.lanes ?? []), ...(model?.cards ?? [])].some(({ label }) => words(label) === rest))) return null
  if (chosen && named.includes(chosen)) return { board: chosen }
  return named.length === 1 ? { board: named[0] } : { ask: named }
}

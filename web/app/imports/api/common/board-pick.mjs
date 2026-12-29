// Which board a chat message is about, on a slate of many boards (boards S4a, plan §2.4). In order:
// 1. the board in focus (the gear's "Change this board");
// 2. the board of the card or lane selected on the canvas;
// 3. a board the message names ("on the Sprint board, add a column called Blocked");
// 4. the only board on the slate;
// 5. otherwise a message for the slate itself (notes, a drawing, a question) goes to the slate;
//    A picture ("draw a fox") goes to the slate before any of these, even beside one board, unless its words name
//    something on a board: a card called Fox, a lane, the board's title, or a change to it;
//    Notes asked for ("add a few plain notes") go to the slate too, beside the boards, unless they are put into a
//    lane: then to the board that has it;
// 6. and only a change to a board makes the chat ask: "Which board, Retro or Sprint?", one chip per board.
// Pure: `boards` are the page's boards ({ boardId, focus, selection, model }), first board first.
import { noteRequest, noteRequestProblem } from './note-requests.mjs'
import { asksWhatElse } from './board-focus.mjs'
import { mayBeDrawingHere } from './drawings-here.mjs'
import { talksAboutBoard } from './slate-ask.mjs'

// "Impact × effort" is said "impact x effort": the sign is the letter.
const words = text => String(text ?? '').toLowerCase().replace(/×/g, ' x ').replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim()
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** What a person may call a board: its title, and the part before a colon ("Retro" of "Retro: Q3 launch"). */
export function boardNames(model) {
  const title = String(model?.title ?? '').trim()
  const names = new Set([words(title), words(title.split(':')[0])].filter(Boolean))
  return [...names].sort((a, b) => b.length - a.length)
}

/**
 * A board the message names, and the message without the naming: "On the Sprint board, add a column
 * called Blocked" → Sprint and "add a column called Blocked". At the start ("on Sprint:", "in the Retro
 * board,") or at the end ("… on the Sprint board"). Null when no board, or more than one, is named so.
 */
export function boardInMessage(boards, message) {
  const text = String(message ?? '').trim()
  const found = []
  for (const board of boards) {
    for (const name of boardNames(board.model)) {
      const said = name.split(' ').map(escape).join('[^a-z0-9]+')
      const start = new RegExp('^(?:on|in|to|for)\\s+(?:the\\s+)?' + said + '(?:\\s+board)?\\s*[,:\\-–—]\\s*', 'i')
      const end = new RegExp('(?<!\\s)\\s+(?:on|in|to|for)\\s+(?:the\\s+)?' + said + '(?:\\s+board)?\\s*[.!]?$', 'i')
      // Or after the board's parts it names ("make the columns in Impact × effort more pronounced"), unless another board
      // has a column of that name ("the cards in Backlog" on a slate with a Backlog board and a Backlog column).
      const middle = new RegExp('(?<=\\b(?:columns?|lanes?|quadrants?|squares?|headers?|borders?|stages?))\\s+(?:on|in|of)\\s+(?:the\\s+)?' + said + '(?:\\s+board)?(?=\\s)', 'i')
      const laneElsewhere = boards.some(other => other !== board && (other.model?.lanes ?? []).some(lane => words(lane.label) === name))
      const hit = start.exec(text) ?? end.exec(text) ?? (laneElsewhere ? null : middle.exec(text))
      if (hit) { found.push({ board, rest: (text.slice(0, hit.index) + ' ' + text.slice(hit.index + hit[0].length)).trim() }); break }
    }
  }
  return found.length === 1 && found[0].rest ? found[0] : null
}

/** How a request may begin before it says what it asks for. */
export const politely = /^(?:(?:can|could|would|will) you\s+|please\s+|i(?:'|’)?d like (?:you to\s+)?|i (?:want|need) (?:you to\s+)?|we need\s+|let(?:'|’)?s\s+)*/i
// The things a board holds: a message about them (or put into them) is a change to a board.
const boardThings = /\b(?:boards?|lanes?|columns?|cards?|stages?|stations?|tokens?|deals?|tasks?|swimlanes?|wip|limits?|rules?)\b/i
// Something put into a part of a board, with no comma between: "… to the Doing lane".
const into = /\s(?:to|into|in|under|on|onto)\s/i
const boardPart = /\b(?:lanes?|columns?|stages?|stations?|cards?|boards?)\b/i
const intoBoardThing = text => text.split(',').some(part => {
  const at = into.exec(part)
  return at !== null && boardPart.test(part.slice(at.index + at[0].length - 1))
})
// Notes thought up about something ("add 3 notes about risks", "brainstorm some stickies on hiring").
// (the count is taken once, as long as it goes: (?=(…))\1)
const notesAbout = /^(?:add|make|create|write|draw|put|give me|brainstorm|suggest|jot down|list)\s+(?=((?:(?:a few|a couple(?: of)?|an|a|some|several|more|\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+)*))\1(?:(?:more|new|other|extra|regular|ordinary|plain|sticky)\s+)*(?:sticky notes?|stickies|notes?|post-?its?|ideas?)\s+(?:about|on|around|covering|listing|for)\s+\S/i
// A drawing for the slate: "draw a flowchart of onboarding", steps typed out with arrows.
const drawingWords = /^(?:draw|sketch|diagram|map out|chart)\b/i

// Notes asked for however it is said ("add some plain notes with ideas for the offsite", "a couple more regular notes
// under the budget"): the verb, then how many and what kind (taken once, as in notesAbout), then what they are.
const notesFirst = /^(?:(?:just|also|now)\s+)?(?:add|make|create|write|draw|put|place|drop|give me|jot down|stick|(?:throw|toss|pop) in|(?=(?:\S+\s+){1,3}(?:notes?|stickies|post-?its?)(?:\s+(?:please|here))*[.!]?$))\s*(?=((?:(?:a|an|another|one|some|several|few|couple|pair|bunch|of|more|\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|new|other|extra|regular|ordinary|plain|blank|empty|normal|simple|sticky|separate|loose)\s+)*))\1(?:stickies|notes?|post-?its?)(?![\w-])(?!\s+(?:columns?|lanes?|sections?|boards?|cards?|stages?)\b)/i
// Said of where they go, not into a board: "next to the boards", "below the plan", "not cards", "not on a board".
const besideBoards = /\b(?:beside|next to|alongside|outside|near|around|under|below|above|by|between|apart from|separate from)\s+(?:(?:the|this|that|these|those|my|our|all|of|any|both|two|three)\s+)*(?:boards?|plans?)\b|\b(?:not|never|instead of|rather than)\s+(?:as\s+|on\s+|in\s+)?(?:(?:a|the|any|my|our)\s+)?(?:cards?|boards?)\b/gi
const putInto = /\b(?:to|into|in|inside|under)\s+(?:the\s+|my\s+|our\s+)?["“'‘]?/gi
// Onto a board called by a part of its title: "add a note to Retro: buy milk", "add a few notes to the budget". On its own,
// "on" says what they are about ("add notes on events"); "on the Events lane" is a place.
const putOnto = /\b(?:to|into|in|onto|on(?=\s+(?:(?:the|my|our)\s|["“'‘])))\s+(?:the\s+|my\s+|our\s+)?["“'‘]?([^"”'’:,.!?]+?)["”'’]?\s*(?:[:,.!?]|$)/gi
const anyBoard = new Set(['board', 'boards', 'plan', 'plans', 'map', 'chart', 'slate', 'notes', 'team', 'our', 'the'])

/** Whether a board's title has all these words, and one of them says which board it is. */
const partOfTitle = (board, said) => {
  const title = words(board.model?.title).split(' ')
  return said.length > 0 && said.every(word => title.includes(word)) && said.some(word => word.length > 2 && !anyBoard.has(word))
}

/** The boards a message puts its notes into, by a lane, card or step of theirs, or by a part of their title: "add two notes to Went well". */
function boardsPutInto(boards, message) {
  const after = [...String(message).matchAll(putInto)].map(hit => words(message.slice(hit.index + hit[0].length, hit.index + hit[0].length + 200)) + ' ')
  const onto = [...String(message).matchAll(putOnto)].map(hit => words(hit[1]).replace(/ (?:boards?|cards?|columns?|lanes?|stages?|steps?)$/, ''))
  const labels = board => Object.values(board.model ?? {}).filter(Array.isArray).flat().map(item => words(item?.label)).filter(label => label.length >= 2)
  const into = boards.filter(board => labels(board).some(label => onto.includes(label) || after.some(said => said.startsWith(label + ' '))))
  return into.length ? into : boards.filter(board => onto.some(said => partOfTitle(board, said.split(' '))))
}

/** Whether a message asks for notes of the slate's own: not for a card, a lane or anything else of a board. */
export function asksForNotes(message) {
  const bare = String(message ?? '').trim().replace(politely, '')
  return notesFirst.test(bare) && !intoBoardThing(bare.replace(besideBoards, ' '))
}

/**
 * Whether a message is for the slate itself, not for one of its boards: notes (by number, by name or
 * about something), a drawing, or a question that names nothing a board holds. `kind` is how the slate's
 * conversation reads it (nativeRequestKind): only a plain drawing request ('draw') can be the slate's here;
 * a new board, an interactive route or a library entry is read elsewhere.
 */
export function forTheSlate(message, kind = 'draw') {
  const text = String(message ?? '').trim()
  if (!text || kind !== 'draw' || asksWhatElse(text)) return false
  if (asksForNotes(text)) return true
  const bare = text.replace(politely, '')
  if (intoBoardThing(bare)) return false
  if (noteRequest(text) || noteRequestProblem(text)) return true
  if (notesAbout.test(bare) || drawingWords.test(bare) || /→|->/.test(text)) return true
  return /\?$/.test(text) && !boardThings.test(text)
}

// Whether the words name something on this board: its title, a lane, card, step or path of it, or a change to it.
function namesOnBoard(board, message) {
  const model = board.model ?? {}
  const said = ` ${words(message)} `
  const labels = Object.values(model).filter(Array.isArray).flat().map(item => words(item?.label)).filter(label => label.length >= 2)
  return [...boardNames(model), ...labels].some(name => said.includes(` ${name} `)) || talksAboutBoard(message, model)
}

/**
 * The board a message goes to: `{ board, message }` (the message less any naming of the board), or
 * `{ ask: boards }` when the chat has to ask which, or `{ slate: true, message }` when the message is for
 * the slate itself (forTheSlate; `kind` is nativeRequestKind's reading of it), so asking "Which board?" would
 * change nothing. `chosen`: a board the person picked for this message.
 */
export function pickBoard(boards, message, chosen = null, kind = 'draw') {
  if (chosen) return { board: chosen, message }
  if (kind === 'draw' && mayBeDrawingHere(message)) {
    const naming = boards.filter(board => namesOnBoard(board, message))
    if (!naming.length) return { slate: true, message }
    if (naming.length === 1) return { board: naming[0], message: boardInMessage(naming, message)?.rest ?? message }
  }
  if (boards.length <= 1) return { board: boards[0] ?? null, message }
  const held = boards.find(board => board.preview) ?? boards.find(board => board.focus) ?? boards.find(board => board.selection)
  // Notes with a card or a lane selected are the slate's as much as with nothing selected, unless they go "here".
  const notes = kind === 'draw' && asksForNotes(message)
  if (held && !(notes && !held.preview && !held.focus && !/\s(?:here|(?:to|in|into|on|under)\s+(?:it|this))[.!]?$/i.test(message))) return { board: held, message }
  const named = boardInMessage(boards, message)
  if (named) return { board: named.board, message: named.rest }
  // (into a part of a board that is called one, "on the QA card", as well)
  if (notes || (kind === 'draw' && notesFirst.test(String(message ?? '').trim().replace(politely, '')))) {
    const into = boardsPutInto(boards, message)
    if (into.length) return into.length === 1 ? { board: into[0], message } : { ask: into }
  }
  if (forTheSlate(message, kind)) return { slate: true, message }
  return { ask: boards }
}

/** The chat's question when it can't tell: "Which board, Retro or Sprint?" */
export function whichBoard(boards) {
  const titles = boards.map(board => String(board.model?.title ?? 'Board'))
  return 'Which board, ' + (titles.length > 1 ? titles.slice(0, -1).join(', ') + ' or ' + titles.at(-1) : titles[0]) + '?'
}

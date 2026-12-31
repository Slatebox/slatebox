// A request for something new on the slate itself, asked on a slate that holds a board (growth tick 49).
// The launch-day slates (?ref=hn, ?ref=producthunt) open on a launch plan. Before this, a message the
// plan's own sentences did not read ("Make a mind map of a product launch", "Add three launch risks as
// notes next to the plan") went to the board's agent turn (workshops.laneChat / mapChat), which can only
// edit that board, so it answered "I can't" and offered a different board. Such a message is now drawn
// beside the board by the slate's own conversation (canvasConversation.*), as on a slate with no board.
// Pure: no Meteor, no engine, so the browser and node tests read the same function.
import { MESSAGE_MAX, fitsWords } from './words-limit.mjs'

// What a person asks for: a drawing of a kind no board here is, or notes.
const drawingKinds = /\b(?:mind\s*-?\s*maps?|flow\s*-?\s*charts?|diagrams?|org(?:ani[sz]ation(?:al)?)?\s+charts?|concept\s+maps?|sequence\s+diagrams?|venn|fishbone|wireframes?|sketch(?:es)?)\b/i
const noteWords = /\b(?:sticky\s+notes?|stickies|post-?its?|notes?)\b/i
// How the request opens: adding or drawing something. "Turn this into", "move", "rename" and "remove"
// are about what is already there, so they stay with the board.
const opener = /^(?:(?:hey|ok(?:ay)?|so|now)[,\s]+)?(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:add|put|make|create|draw|sketch|write|jot(?:\s+down)?|drop|generate|give\s+me|build|brainstorm|map(?:\s+out)?|show\s+me|i\s+(?:want|need)|i(?:'|’)?d\s+like|let(?:'|’)?s\s+(?:add|make|draw|brainstorm))\b/i
const brainstorm = /^(?:please\s+)?(?:let(?:'|’)?s\s+)?brainstorm\b/i
// Where the notes go: beside the board, on the slate.
const placement = /\b(?:beside|next\s+to|alongside|outside|near|around|by\s+the\s+(?:board|plan)|on\s+(?:the|this)\s+(?:slate|canvas)|separate(?:ly)?)\b/i
const convert = /\b(?:turn|convert|change|switch|transform)\b[^.?!]{0,60}\binto\b/i

// A drawing kind named among the first few words: "Architecture diagram of …", "Mind map of …", "An org chart for …".
const namedUpFront = new RegExp(`^(?:(?:an?|the|our|my|a\\s+quick|a\\s+simple)\\s+)?(?:[\\w&/+-]+\\s+){0,3}?${drawingKinds.source}`, 'i')
// Two or more things weighed against each other: "Compare Postgres vs Mongo", "Postgres versus Mongo", "pros and cons of …".
const comparison = /^(?:please\s+)?(?:(?:can|could|would)\s+you\s+)?compare\b|\b(?:vs\.?|versus)\s+\w|\bpros\s+(?:and|&)\s+cons\b/i
// A question about what is on the board stays with the board's turn ("Why is QA on the critical path?").
const question = /^(?:why|what|how|when|where|who|which|is|are|does|do|did|should|will|would)\b|\?\s*$/i
const asksAboutBoard = (words) => question.test(words) && !/^(?:(?:can|could|would|will)\s+you)\b/i.test(words)

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Whether the message names one of the board's lanes or cards (a word-bounded label of 3+ letters). */
function namesBoardPart(message, board) {
  const labels = [...(board?.lanes || []), ...(board?.cards || [])].map(item => String(item?.label || '').trim()).filter(label => label.length >= 3)
  return labels.some(label => new RegExp('(?:^|[^\\w])' + escape(label) + '(?:$|[^\\w])', 'i').test(message))
}

// Canvas effort A/B on the ?ref=hn launch slate (2026-12-05, 12 of 60 asks drew nothing): "Architecture of a real-time
// chat app …", "AWS architecture for an e-commerce site" and "Data pipeline architecture: …" named no drawing kind the
// lines above knew, "Mind map of launch ideas for our product …" names the plan's Product lane in passing, and "Build vs
// buy for our analytics dashboard" its Build card. They reached the plan's own turn, which refused ("does not fit that
// kind of board", "use a lane workshop instead") or proposed renaming the board to the ask. A drawing asked for is now
// the slate's unless the message is clearly about the board itself.
const moreKinds = /\b(?:architectures?|comparisons?|roadmaps?|timelines?|swot|matrix|matrices|journey\s+maps?|user\s+flows?|plans?|charts?|graphs?|outlines?)\b/i
// "The plan", "this plan", "the launch plan": the board on the launch slate, not a plan to draw.
const boardPlan = /\b(?:(?:this|the|that|my|our)\s+(?:launch\s+)?plan|launch\s+plan)\b/i
// "Plan" as a verb ("Plan the QA week", "Plan a beta week before launch"): a change to the plan on the board, not a plan to draw.
const planVerb = /^(?:please\s+)?(?:let(?:'|’)?s\s+)?plan\b|\bplan\s+(?=(?:the|our|my|this|that|a|an|out|ahead)\b)/gi
const kindNamed = (words) => drawingKinds.test(words) || moreKinds.test(words.replace(boardPlan, ' ').replace(planVerb, ' '))
// Where the board itself is named as the place of a new drawing ("beside the board", "next to the plan"): not about the board.
const besideBoard = /\b(?:beside|next\s+to|alongside|outside|near|by|separate\s+from|apart\s+from)\s+(?:(?:this|the|that|my|our)\s+)?(?:launch\s+)?(?:board|plan|lanes?)\b/gi
// The board's own parts and words: its lanes, columns, cards, the board or plan itself, its critical path and launch line.
const boardWords = /\b(?:lanes?|swim\s*lanes?|columns?|cards?|(?:this|the|that|my|our)\s+(?:board|workshop)|critical\s+path|red\s+line|launch\s+(?:day|line|date))\b/i
// Opens with a change to what is already there: rename, move, remove, a duration or a date.
const boardVerb = /^(?:(?:hey|ok(?:ay)?|so|now)[,\s]+)?(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:rename|retitle|re-?name|call\s+(?:it|this|the\s+board)|title\s+(?:it|this)|move|drag|remove|delete|swap|shift|push|pull|slip|delay|reorder|sort|assign|reassign|mark|undo|redo|archive|unarchive|resize|recolou?r|colou?r|extend|shorten|lengthen|split|merge|finish|complete|check\s+off|tick\s+off|un-?block|block)\b/i
// Asks to add a part of the board: "add a column", "add another lane", "add a card to …".
// Reshapes the board itself: "Make this a roadmap", "Make it a timeline with quarters", "Reshape this into …", "Redo the plan
// for a book launch" (smart components: chat reshapes the board's structure and rules).
const reshapeBoard = /^(?:(?:hey|ok(?:ay)?|so|now)[,\s]+)?(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:make|reshape|restructure|redo|rework|rebuild|recast|reorgani[sz]e|rearrange|change|adapt|repurpose|rewrite)\s+(?:this|it|the\s+(?:board|workshop|(?:launch\s+)?plan))\b/i
const addPart = /\b(?:add|insert|create|make|put)\s+(?:(?:a|an|another|one\s+more|new|\d+|two|three|four|five)\s+)*(?:new\s+)?(?:lanes?|swim\s*lanes?|columns?|cards?|rows?|milestones?|rules?|limits?|tasks?)\b/i
/** How many of the board's lanes and cards the message names. */
function boardPartsNamed(message, board) {
  const labels = [...new Set([...(board?.lanes || []), ...(board?.cards || [])].map(item => String(item?.label || '').trim().toLowerCase()).filter(label => label.length >= 2))]
  return labels.filter(label => new RegExp(`(?:^|[^\\w])${escape(label)}(?:$|[^\\w])`, 'i').test(message)).length
}

/**
 * Whether the person is clearly talking about the board itself: a question about it, "turn this into …", a change of
 * what is on it (rename, move, remove, a duration), a new lane, column or card, its own words (this board, the
 * critical path), two of its lanes and cards named, or one with no drawing asked for. One lane or card named in passing
 * in a drawing ask ("Mind map of launch ideas for our product") is not.
 */
export function talksAboutBoard(message, board) {
  const words = String(message ?? '').trim()
  if (!words) return false
  if (convert.test(words) || asksAboutBoard(words) || boardVerb.test(words) || reshapeBoard.test(words) || addPart.test(words)) return true
  if (boardWords.test(words.replace(besideBoard, ' '))) return true
  // Two of its lanes and cards, or one with no drawing asked for ("Make Build 8 days").
  const named = boardPartsNamed(words, board)
  return named >= 2 || (named === 1 && !kindNamed(words) && !comparison.test(words))
}

/**
 * A drawing the person asked for by its kind (diagram, flowchart, mind map, architecture, comparison, roadmap, a plan for
 * something …) or as two things weighed against each other, that is not about the board itself.
 */
export function asksForDrawingKind(message, board) {
  const words = String(message ?? '').trim()
  if (!words || !fitsWords(words, MESSAGE_MAX)) return false
  if (!(kindNamed(words) || comparison.test(words))) return false
  return !talksAboutBoard(words, board)
}

/**
 * Whether a message the board could not read asks for a new drawing or notes on the slate, beside the
 * board: a drawing of another kind (mind map, flowchart, diagram …), a brainstorm, or notes that are not
 * put in one of the board's lanes. `board` is the workshop model ({ lanes, cards }).
 */
export function asksForSlateDrawing(message, board) {
  const words = String(message ?? '').trim()
  if (!words || !fitsWords(words, MESSAGE_MAX) || convert.test(words)) return false
  if (brainstorm.test(words)) return true
  if (asksForDrawingKind(words, board)) return true
  // Asked the way people type a prompt, with no verb (launch rehearsal, growth tick 62: "Architecture diagram of our
  // SaaS: web app, API, database, queue, workers" and "Compare Postgres vs Mongo for our app" were refused by the
  // launch plan's turn after about 30 s): a drawing kind among the first words, or a comparison, about something
  // that is not the board's.
  if (!asksAboutBoard(words) && !namesBoardPart(words, board) && (namedUpFront.test(words) || comparison.test(words))) return true
  if (!opener.test(words)) return false
  if (drawingKinds.test(words)) return true
  if (!noteWords.test(words)) return false
  // "Add a note to Engineering" is the board's (a card in that lane); "… next to the plan" is the slate's.
  return placement.test(words) || !namesBoardPart(words, board)
}

/**
 * After the board's own agent turn: whether its slate draws the request instead. An answer in words is drawn only when the agent
 * marked it as one that is not about this board (`elsewhere`, lane-chat.mjs), never by the words of the request: those were read
 * in English only, and a right answer in German was thrown away for a drawing that failed (TEST, 2026-12-31).
 */
export function drawnInstead(answer, message, board) {
  if (!answer) return false
  if (!answer.workshop) return Boolean(answer.reply) && answer.elsewhere === true
  return unaskedRename(message, board, answer.workshop) && slateAskAfterRefusal(message, board)
}

/**
 * Whether a request the board's turn made a mere new name of is one to draw on the slate (growth tick 62).
 * Not a question about the board, not a change to one of its lanes or cards, not "turn this into …", and a request
 * of a few words at least. The slate's conversation still answers a question in words.
 */
export function slateAskAfterRefusal(message, board) {
  const words = String(message ?? '').trim()
  if (!words || !fitsWords(words, MESSAGE_MAX) || convert.test(words) || asksAboutBoard(words)) return false
  if (namesBoardPart(words, board) || talksAboutBoard(words, board)) return false
  return words.split(/\s+/).length >= 3
}

/**
 * The board's turn proposed only a new name for the board, and the person did not ask for one (A/B 2026-12-05: "AWS
 * architecture for an e-commerce site" came back as "Proposed renaming the board to 'AWS architecture for an e-commerce
 * site'"). `before` and `after` are the workshop model before and as proposed.
 */
const asksToName = /\b(?:re-?name|retitle|title|call(?:ed)?|name(?:d|n|ns)?|(?:um)?benenn\p{L}*|nenne?|titel|nombres?|renombra\p{L}*|llama\p{L}*|t[ií]tulo|renomme\p{L}*|appelle\p{L}*|nom|titre|rinomina\p{L}*|nome)(?!\p{L})/iu
export function unaskedRename(message, before, after) {
  if (!before || !after || asksToName.test(String(message ?? ''))) return false
  if (String(after.title ?? '') === String(before.title ?? '')) return false
  // Everything but the title the same (lanes, cards, rules, launch day, clock …); a key order that differs only keeps the proposal.
  const parts = (model) => JSON.stringify({ ...model, title: null })
  return parts(after) === parts(before)
}

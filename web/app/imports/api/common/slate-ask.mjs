// A request for something new on the slate itself, asked on a slate that holds a board (growth tick 49).
// The launch-day slates (?ref=hn, ?ref=producthunt) open on a launch plan. Before this, a message the
// plan's own sentences did not read ("Make a mind map of a product launch", "Add three launch risks as
// notes next to the plan") went to the board's agent turn (workshops.laneChat / mapChat), which can only
// edit that board, so it answered "I can't" and offered a different board. Such a message is now drawn
// beside the board by the slate's own conversation (canvasConversation.*), as on a slate with no board.
// Pure: no Meteor, no engine, so the browser and node tests read the same function.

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

/**
 * Whether a message the board could not read asks for a new drawing or notes on the slate, beside the
 * board: a drawing of another kind (mind map, flowchart, diagram …), a brainstorm, or notes that are not
 * put in one of the board's lanes. `board` is the workshop model ({ lanes, cards }).
 */
export function asksForSlateDrawing(message, board) {
  const words = String(message ?? '').trim()
  if (!words || words.length > 1200 || convert.test(words)) return false
  if (brainstorm.test(words)) return true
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
 * After the board's own agent turn answered in words only (no change, no other board named): whether the request is
 * one to draw on the slate instead, so a launch visitor's own ask never ends on "this board can't" (growth tick 62).
 * Not a question about the board, not a change to one of its lanes or cards, not "turn this into …", and a request
 * of a few words at least. The slate's conversation still answers a question in words.
 */
export function slateAskAfterRefusal(message, board) {
  const words = String(message ?? '').trim()
  if (!words || words.length > 1200 || convert.test(words) || asksAboutBoard(words)) return false
  if (namesBoardPart(words, board)) return false
  return words.split(/\s+/).length >= 3
}

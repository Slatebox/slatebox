// "A board of my open PRs", "Show me a board of my Linear issues": the person's own items from a tool they connected, on a
// board of this slate (tool-boards.mjs, server/tool-boards make), with no agent asked and nothing charged. Only this one
// sentence, whole, is read here, as it can mean nothing else. Any other wording, in any language, goes to the agent, which
// says by its meaning whether the real items are wanted (server/own-facts.mjs) and has the page ask for them in these words.
// MIT, pure (no Meteor): scripts/tool-boards.test.mjs.
import { toolOfBoard } from '../tool-boards.mjs'

const ITEMS = '(?:all )?(?:my|our) (?:open )?(?:(?:git ?hub|linear|jira) )?(?:open )?(?:prs|pull[- ]requests|issues|tickets)(?: (?:in|from|on) (?:git ?hub|linear|jira))?'
const BOARD = '(?:kanban )?(?:board|kanban)', HERE = '(?: (?:here|on this slate))?(?:,? please)?[.!]?$'
const START = '^(?:please |can you |could you )?'
const ASKS = [
  new RegExp(`${START}(?:(?:i want|i need|i(?:['’]d| would) like|make|create|build|give me|show me|show|open|start|add|put up) )?(?:a |the |my )?${BOARD} (?:of|with|for) ${ITEMS}${HERE}`, 'i'),
  new RegExp(`${START}(?:put|show|bring) ${ITEMS} on (?:a|the) ${BOARD}${HERE}`, 'i'),
]

/** { message } for that sentence where it says which tool, else null. */
export function matchToolBoard(message) {
  const words = String(message ?? '').replace(/\s+/g, ' ').trim()
  return ASKS.some((ask) => ask.test(words)) && toolOfBoard({ words: [words], asked: true })?.subject ? { message: words } : null
}

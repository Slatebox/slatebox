// Every door that drafts a board for a person (For you, a start page tile, a start conversation, an outside agent's
// smartComponents.draft, the board builder) asks here first, so one rule holds for all of them (tool-boards.mjs): a board
// about a connected tool never gets made-up cards. An idea of ours says which tools it reads, and one sentence of a person
// can only mean it: known before; else the draft itself says whether only the person has what goes on it (own-facts.mjs). No Meteor.
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { exampleSource, lanesBoard, sourceWords, toolOfBoard, toolSource, workSubject } from '../../imports/api/common/tool-boards.mjs'
import { matchToolBoard } from '../../imports/api/common/chat-intents/tool-board.mjs'
import { deciding, isOneExample, ownFactsOn, toolSaid } from '../own-facts.mjs'
import { withoutCards } from './board.mjs'

/**
 * → { board, source, say? }: the board as it is kept, where its cards come from, and what is missing on it where that is so.
 *   tools, uses, words, asked   as toolOfBoard reads them
 *   title                       the board's name
 *   draft()                     the agent's draft, already held to the quality gate; never called where it is known before
 *                               that a tool holds what goes on the board (nothing is asked of a model, so nothing is charged)
 */
export async function boardFor({ tools, uses = [], words, asked = false, title, draft }) {
  const known = !asked || !ownFactsOn() || uses?.length || words.some((line) => matchToolBoard(line)) ? toolOfBoard({ tools, uses, words, asked }) : null
  const ofTool = (tool) => ({ board: validateWorkshop(lanesBoard(tool, title)), source: toolSource(tool) })
  if (known?.subject) return ofTool(known)
  const { value: drafted, own } = await deciding(draft)
  const tool = known ?? toolSaid(own, tools)
  if (tool?.subject) return ofTool(tool)
  if (tool) return { board: withoutCards(drafted), source: toolSource(tool) }
  // (of what only the person knows it holds theirs, or one example: draftBy)
  const theirs = own?.kind === 'missing' && drafted?.kind !== 'grid' && !isOneExample(own, drafted)
  return { board: drafted, source: { from: theirs ? 'person' : 'examples' }, ...(own?.say && { say: own.say }) }
}

/**
 * A board described in the board builder's chat ("lanes for GitHub bugs with a limit of three"): one whose cards are in a tool
 * comes with its lanes and no cards, and says so in the preview; Keep fills it (fillToolBoards). Null for any other, which is
 * kept as it was drafted.
 *   own       what the draft decided (own-facts.mjs), null where none was made
 *   workshop  the draft
 */
export function describedBoard({ tools, message, own = null, workshop: drafted = null }) {
  const tool = ownFactsOn() && !matchToolBoard(message) ? toolSaid(own, tools) : toolOfBoard({ tools, words: [message], asked: true })
  if (!tool) return own?.kind === 'missing' && drafted ? { workshop: drafted, source: isOneExample(own, drafted) ? exampleSource(drafted) : null, said: own.say } : null
  const many = workSubject(tool.ref, tool.subject)?.what[1]
  if (!many && !drafted) return null
  const workshop = many ? validateWorkshop(lanesBoard(tool, `My ${tool.name} ${many}`)) : withoutCards(drafted)
  const source = toolSource(tool)
  const lanes = workshop.lanes.map((lane) => lane.label).join(', ')
  const next = many ? `It holds no cards yet: keep it, and Slatebox puts your own ${many} from ${tool.name} on it.` : sourceWords(source).text
  return { workshop, source, said: `“${workshop.title}”: ${lanes}. ${next}` }
}

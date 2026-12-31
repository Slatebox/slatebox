import { catalogEntry } from 'slateboxjs/catalog'
import { ruleSentence } from 'slateboxjs/workshops/behaviour'
import languageOf from '../../imports/api/common/tongue.mjs'
import { moveAnywaySentence } from '../../imports/api/common/move-anyway.mjs'
import { laneEditFormats, proposeLaneReply } from '../../imports/api/common/lane-conversation.mjs'
import { gridEditFormats } from '../../imports/api/common/grid-chat.mjs'
import { reshapeBoard, withoutDeadKeep } from '../../imports/api/common/board-reshape.mjs'
import { codePromptText, promptText } from '../ai-control/prompts/index.mjs'

// The description is a prompt (tool.propose_workshop_edits); laneTool() sends the published one.
export const laneChangeTool = {
  name:'propose_workshop_edits',
  description:codePromptText('tool.propose_workshop_edits'),
  parameters:{
    type:'object', additionalProperties:false, required:['reply'],
    properties:{
      reply:{type:'string', minLength:1, maxLength:1200},
      commands:{type:'array', minItems:1, maxItems:12, items:{type:'string',minLength:1,maxLength:1000}},
      // A request this board can't do that another kind of board does: named, never forced (Boards S2a).
      recommend:{type:'object', additionalProperties:false, required:['component','why'], properties:{
        component:{type:'string', minLength:1, maxLength:60, description:'A catalog component id, such as sales-pipeline, budget, team-board or launch-plan.'},
        why:{type:'string', minLength:1, maxLength:300},
      }},
      // A request that is not about this board: the slate's own conversation draws it (slate-ask.mjs drawnInstead).
      elsewhere:{type:'boolean', description:'true only when the request is not about this board or its cards: another drawing, a comparison, a plan or notes beside it. Then no commands. A request that names a card or a column of this board is about the board, also when the board cannot do it (a photo on a card): say so in the reply and leave this out.'},
      // THIS board in a new structure (a quarter timeline, roadmap lanes, a kanban), every card kept (board-reshape.mjs).
      reshape:{type:'object', additionalProperties:false, required:['lanes'], properties:{
        as:{type:'string', enum:['same','lanes'], description:'same keeps the board kind; lanes makes it plain columns (a launch plan as a kanban, roadmap or timeline).'},
        title:{type:'string', minLength:1, maxLength:120},
        lanes:{type:'array', minItems:2, maxItems:5, description:'The new columns in order.', items:{type:'object', additionalProperties:false, required:['label'], properties:{
          label:{type:'string', minLength:1, maxLength:60},
          from:{type:'string', minLength:1, maxLength:64, description:'@id of the current column this one continues: it keeps its cards and rules.'},
          capacity:{type:'integer', minimum:1, maximum:24},
        }}},
        placements:{type:'array', maxItems:48, description:'Where each card goes: @id of the card and the label of a new column.', items:{type:'object', additionalProperties:false, required:['card','lane'], properties:{
          card:{type:'string', minLength:1, maxLength:200}, lane:{type:'string', minLength:1, maxLength:60},
        }}},
      }},
    },
  },
}

export const laneTool = () => ({ ...laneChangeTool, description: promptText('tool.propose_workshop_edits') })

// The lane chat's instructions (workshop.lane.system): the command formats are the reader's own.
// A grid sheet's are its own (grid-chat.mjs gridEditFormats): a page, a grid, tiles in cells, pages, rules and print.
// A matrix board's two axes (x across, y up), or null.
const matrixAxes = (board) => {
  if (board?.nest?.layout !== 'matrix' || !Array.isArray(board.nest.axes)) return null
  const [x, y] = board.nest.axes.map(id => (board.nest.fields ?? []).find(field => field.id === id))
  return x?.label && y?.label ? { x, y } : null
}

// A board's own fields, which its reader takes too (nest-chat.mjs, board-chat.mjs) but the plain formats never named: a
// goal's team on a board of owners, a deal's amount on a pipeline. Growth tick 26 (2026-12-02, prod): asked for goals with
// owners on Goals & owners and for deals on the Sales pipeline, the agent added goals no team owned and deals with "no
// amount yet" (or the amount in the deal's name), since it was never told how to say either.
export function boardEditFormats(board) {
  const formats = []
  // a tree (an org chart, goals, a discovery tree): a card goes under another by its reader's own sentence (nest-chat.mjs);
  // growth tick 60: asked to add two people to the reorg sandbox, the agent knew only "Move CARD to LANE" and declined
  if (board?.nest?.layout === 'tree') formats.push('Move CARD under CARD')
  const owners = (board?.nest?.owners ?? []).map(owner => owner?.label).filter(label => typeof label === 'string' && label.trim())
  if (owners.length) formats.push('Give CARD to TEAM (TEAM is one of ' + owners.join(', ') + ')')
  if (board?.kind === 'pipeline') formats.push('Add deal NAME for $AMOUNT to LANE', 'Price CARD at $AMOUNT')
  // A launch plan's line and its tasks' days, which its reader takes (plan-chat.mjs, board-chat.mjs) but the agent was never
  // told (audit 2026-12-06): asked to move launch to Thursday, it could only rename or move cards between teams.
  if (board?.kind === 'launch-plan') {
    const line = board.launch?.name === 'go-live' ? 'go-live' : 'launch'
    formats.push(`Move ${line} to DAY (a weekday such as Thursday, a date such as Thu, Dec 17, or day N)`, 'Make CARD N days', 'Start CARD N days later', 'CARD waits on CARD')
  }
  // An impact × effort matrix (growth tick 60): its scores and squares, which its reader takes (nest-chat.mjs) but the
  // agent was never told, so it could only park new ideas in Not scored yet.
  const axes = matrixAxes(board)
  if (axes) formats.push(`Score CARD ${axes.y.label} N, ${axes.x.label} N (each 1 to 10)`, 'Move CARD to Do now, Plan it, Later or Skip')
  return formats
}

// a matrix's squares as its reader sorts them (nest-chat.mjs: a score of 5 or more is high): [id, label, x high, y high]
const SQUARES = [['do-now', 'Do now', false, true], ['plan', 'Plan it', true, true], ['later', 'Later', false, false], ['skip', 'Skip', true, false]]

/**
 * What on the board is already full (growth tick 60): a column at its limit, a matrix square its rule caps. Sent to the
 * lane chat beside the board (fullNow), so it never proposes a card where the board's rules will refuse it (the sales
 * pipeline's Proposal and impact × effort's Do now open full). → sentences, or [] when nothing is full
 */
export function boardFull(board) {
  if (!board || !Array.isArray(board.lanes) || !Array.isArray(board.cards)) return []
  const rules = (board.behaviour?.rules ?? []).filter(rule => rule && rule.on !== false && rule.severity !== 'warn')
  const lanes = board.lanes.flatMap(lane => {
    const caps = [lane.capacity, ...rules.filter(rule => rule.kind === 'capacity' && rule.where === lane.id).map(rule => rule.max)]
      .filter(max => Number.isInteger(max) && max >= 0)
    if (!caps.length) return []
    const max = Math.min(...caps)
    const held = board.cards.filter(card => card.laneId === lane.id && !card.parentId).length
    return held >= max ? [`${lane.label} holds ${held} of ${max}: add or move no cards there`] : []
  })
  const axes = matrixAxes(board)
  if (!axes) return lanes
  const scored = board.cards.filter(card => card.laneId === board.lanes[0]?.id && Number.isFinite(card.fields?.[axes.x.id]) && Number.isFinite(card.fields?.[axes.y.id]))
  const squares = rules.filter(rule => rule.kind === 'quadrant' && Number.isInteger(rule.max)).flatMap(rule => {
    const square = SQUARES.find(([id]) => id === rule.quadrant)
    if (!square) return []
    const [, label, across, up] = square
    const held = scored.filter(card => (card.fields[axes.x.id] >= 5) === across && (card.fields[axes.y.id] >= 5) === up).length
    return held >= rule.max ? [`${label} holds ${held} of ${rule.max}: score no more cards into it`] : []
  })
  return [...lanes, ...squares]
}
/**
 * The board as its agent is given it: its rules in the sentences people read, never as data, so no name of a field
 * ("noSkip") reaches an answer. A rule without a sentence, and a board without rules, stay as they are.
 */
export function boardForAgent(board) {
  if (board?.kind === 'grid' || !board?.behaviour?.rules?.length) return board
  try {
    const { behaviour, ...rest } = board
    return { ...rest, rules: behaviour.rules.filter(rule => rule.on !== false).map(rule => ruleSentence(rule, board) + (rule.severity === 'warn' ? ' (a reminder: it stops nothing)' : '')) }
  } catch { return board }
}
export const laneSystemValues = (board) => ({ editFormats: (board?.kind === 'grid' ? gridEditFormats : [...laneEditFormats, ...boardEditFormats(board)]).join('; ') })
export const laneInstructions = (board) => promptText('workshop.lane.system', laneSystemValues(board))

// A component the AI named: kept only when it is a catalogue entry (an unknown id is dropped).
function recommendOf(input) {
  const named = input?.recommend
  if (!named || typeof named.component !== 'string' || typeof named.why !== 'string' || !named.why.trim() || named.why.length > 300) return null
  return catalogEntry(named.component) ? { component: named.component, why: named.why.trim() } : null
}

// message: what the person wrote, whose language the board's own line about a refused move is said in
export function prepareLaneReply(input, workshop, selection, message = '') {
  const recommend = recommendOf(input)
  const commands = input?.elsewhere === true && !input.commands?.length ? undefined : input?.commands
  if (typeof input?.reply !== 'string' || !input.reply.trim() || input.reply.length > 1200 ||
      (commands !== undefined && (!Array.isArray(commands) || commands.length < 1 || commands.length > 12))) throw Error('Invalid workshop proposal.')
  // THIS board in a new structure: every card kept, then the limits and rules said for the new columns (commands, by
  // their names). One preview with Keep and Discard; Keep saves it again from `reshape` on the board as stored.
  if (input.reshape !== undefined) return reshapeReply(input, workshop)
  // A reply that only recommends another kind of board: words and the component, no proposal (and so no Keep in its words).
  if (commands === undefined) {
    if (!input?.recommend && input?.elsewhere !== true) throw Error('Invalid workshop proposal.')
    return { reply: withoutDeadKeep(input.reply), workshop: null, ...(recommend ? { recommend } : input.elsewhere === true && { elsewhere: true }) }
  }
  let next = workshop
  let override = null
  // A grid sheet's print command is an action the page runs (gridPrint.js), not a change of the board.
  let action = null
  for (const command of commands) {
    const made = proposeLaneReply(next, command, selection)
    if (made.action) action = made.action
    if (made.workshop) next = made.workshop
    if (made.override) override = made
  }
  if (action && next === workshop) return { reply: withoutDeadKeep(input.reply), workshop: null, action, ...(recommend && { recommend }) }
  // A move the rules refuse, offered as "Move anyway": said in the board's words, alone (move-anyway.mjs).
  if (override) {
    if (commands.length > 1) throw Error(override.reply)
    const { card, lane, sentence } = override.override
    return { reply: moveAnywaySentence(card, lane, sentence, languageOf([card, lane].reduce((words, name) => words.replaceAll(name, ' '), message))), workshop: next, override: override.override, ...(recommend && { recommend }) }
  }
  return { reply: input.reply.trim(), workshop: next, ...(action && { action }), ...(recommend && { recommend }) }
}

function reshapeReply(input, workshop) {
  const commands = input.commands ?? []
  const made = reshapeBoard(workshop, input.reshape, commands)
  return { reply: (input.reply.trim() + ' ' + made.said).slice(0, 1200), workshop: made.workshop, reshape: { spec: input.reshape, ...(commands.length && { commands }) } }
}

/** Words for the person that propose nothing (a plain-text answer): no Keep in them, as no Keep is shown. */
export { withoutDeadKeep }

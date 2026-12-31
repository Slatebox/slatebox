// A board reshaped in place by chat (smart components: chat reshapes structure and drag rules, one rulebook): new
// columns for THIS board (a quarter timeline, roadmap lanes, a kanban) with every card moved into them. Behavior is
// data, so a reshape is the same board with a new structure, never another component beside it.
//
// It keeps every card. A card the mapping does not place, or one a column's limit has no room for, waits in
// "Unsorted"; none is ever dropped. A column that comes from one the board had (`from`) keeps its id, so the rules and
// limits on it stay; the rules of a column that goes go with it (the rulebook's dropLane). A launch plan made into
// plain columns leaves its time behind (task lengths, the launch day and its time rules: it is a different kind of
// board), and what waited on what becomes lines between the cards. The page shows it as the usual preview with Keep
// and Discard; Keep saves it as one step of the person's undo history (creativeSlates.reshape).
//
// The same reading runs on the page (the preview), on the server (the save, made again from the spec on the board as
// stored) and for an agent (slates.applyOperations reshape_workshop, and smartComponents.refine), so all three make
// the same board.
import { businessKind, rulebook, validateWorkshop } from 'slateboxjs/workshops/model'
import { listed, said } from './plain-words.mjs'
import { proposeLaneReply } from './lane-conversation.mjs'

export const RESHAPE_LIMITS = Object.freeze({ lanes: 5, label: 60, placements: 48 })
export const UNSORTED = 'Unsorted'

// The kinds a reshape takes: a board of plain columns (any structure), and a plan, pipeline, budget or hiring plan made
// into plain columns. A launch plan may also keep being a plan with new team lanes.
const INTO_LANES = new Set(['launch-plan', 'pipeline', 'budget', 'hiring-plan'])
const SAME_KIND = new Set([undefined, 'launch-plan'])

// What a kind leaves behind when it becomes plain columns, in the person's words.
const LEFT_BEHIND = {
  'launch-plan': ['task lengths', 'the launch day', 'the plan’s time rules'],
  'hiring-plan': ['hire costs and dates', 'the plan’s time rules'],
  pipeline: ['deal amounts', 'stage odds', 'the forecast'],
  budget: ['amounts', 'the total'],
}

const fail = sentence => { throw Object.assign(new Error(sentence), { code: 'reshape-refused' }) }
const text = (value, most) => typeof value === 'string' && value.trim() && value.trim().length <= most && !/[<>\u0000-\u001f\u007f]/.test(value) ? value.trim().replace(/\s+/g, ' ') : null
const slug = label => label.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'lane'
const key = label => label.toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The reshape as asked (the board agent's tool, an agent's action), read strictly against `board`: `{ as, title?,
 * lanes: [{ label, from?, capacity? }], placements: [{ card, lane }] }`. `card` is a card's id ("@id" too) or its exact
 * name; `lane` the label of one of the new lanes. Throws a sentence for the agent or the person.
 */
export function readReshape(input, board) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('Say the board’s new columns.')
  const extra = Object.keys(input).find(name => !['as', 'title', 'lanes', 'placements'].includes(name))
  if (extra) fail('A reshape says its columns, where the cards go, and optionally a new title and kind.')
  const as = input.as === undefined ? (SAME_KIND.has(board.kind) ? 'same' : 'lanes') : input.as
  if (as !== 'same' && as !== 'lanes') fail('A reshape keeps the board’s kind (same) or makes it plain columns (lanes).')
  const title = input.title === undefined ? undefined : text(input.title, 120) ?? fail('A title has 1 to 120 characters of plain text.')
  if (!Array.isArray(input.lanes) || input.lanes.length < 2 || input.lanes.length > RESHAPE_LIMITS.lanes) fail('A board has 2 to 5 columns.')
  const laneIds = new Set(board.lanes.map(lane => lane.id))
  const seen = new Set(), fromSeen = new Set()
  const lanes = input.lanes.map(raw => {
    const lane = typeof raw === 'string' ? { label: raw } : raw
    if (!lane || typeof lane !== 'object' || Array.isArray(lane)) fail('Each column has a label.')
    const extraKey = Object.keys(lane).find(name => !['label', 'from', 'capacity'].includes(name))
    if (extraKey) fail('A column has a label, the column it comes from (from) and a limit (capacity).')
    const label = text(lane.label, RESHAPE_LIMITS.label) ?? fail('A column’s name has 1 to 60 characters of plain text.')
    if (seen.has(key(label))) fail('Two columns are called ' + said(label) + '.')
    seen.add(key(label))
    const out = { label }
    if (lane.from !== undefined && lane.from !== null) {
      const from = typeof lane.from === 'string' ? lane.from.replace(/^@/, '') : ''
      const match = laneIds.has(from) ? from : board.lanes.find(item => key(item.label) === key(String(lane.from)))?.id
      if (!match) fail('There is no column ' + said(String(lane.from)) + ' on this board to keep.')
      if (fromSeen.has(match)) fail('Only one new column can come from ' + said(board.lanes.find(item => item.id === match).label) + '.')
      fromSeen.add(match)
      out.from = match
    }
    if (lane.capacity !== undefined && lane.capacity !== null) {
      if (!Number.isInteger(lane.capacity) || lane.capacity < 1 || lane.capacity > 24) fail('A column holds from 1 to 24 cards.')
      out.capacity = lane.capacity
    }
    return out
  })
  const placements = input.placements === undefined ? [] : input.placements
  if (!Array.isArray(placements) || placements.length > RESHAPE_LIMITS.placements) fail('Say where each card goes, once.')
  const placed = new Map()
  for (const raw of placements) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.card !== 'string' || typeof raw.lane !== 'string') fail('Each placement names a card and a column.')
    const ref = raw.card.trim().replace(/^@/, '')
    const card = board.cards.find(item => item.id === ref) ?? board.cards.find(item => key(item.label) === key(raw.card))
    if (!card) fail('There is no card ' + said(raw.card.trim()) + ' on this board.')
    const lane = lanes.find(item => key(item.label) === key(raw.lane)) ?? (key(raw.lane) === key(UNSORTED) ? { label: UNSORTED } : null)
    if (!lane) fail(said(raw.lane.trim()) + ' is not one of the new columns.')
    placed.set(card.id, lane.label)
  }
  return { as, ...(title && { title }), lanes, placements: [...placed].map(([card, lane]) => ({ card, lane })) }
}

/** The capacity a lane's rules hold it to (its own limit and a capacity rule), or Infinity. */
function limitOf(lane, behaviour) {
  const rules = (behaviour?.rules ?? []).filter(rule => rule && rule.on !== false && rule.severity !== 'warn' && rule.kind === 'capacity' && rule.where === lane.id)
  return Math.min(lane.capacity ?? Infinity, ...rules.map(rule => rule.max).filter(Number.isInteger))
}

/** Whether this board takes a reshape: not a map, a release plan, a startup experience, a quiz, a ranking or a kit board. */
export function workshopReshapes(board) {
  if (!board?.lanes?.length || board.lanes.some(lane => lane.station)) return false
  if (board.kind === 'release-plan' || board.experience || board.quiz || board.rank) return false
  const business = businessKind(board)
  return !business || INTO_LANES.has(business)
}

/**
 * The board reshaped: `{ workshop, moved, unsorted, left, said }`. `workshop` is validated and holds every card the
 * board had; `unsorted` the cards that wait in Unsorted; `left` what a kind change leaves behind; `said` the board's
 * own sentence about it, for the reply. Throws a sentence when the board can't take this reshape.
 */
export function reshapeWorkshop(input, asked) {
  const board = validateWorkshop(input)
  if (board.lanes.some(lane => lane.station)) fail('A map changes by its stations and paths. Describe a step or a path instead.')
  if (!workshopReshapes(board)) fail('This board keeps its shape. Ask for a new board beside it instead.')
  const business = businessKind(board)
  const spec = readReshape(asked, board)
  // a board of plain columns is plain columns either way: its rules and limits on kept columns stay
  const same = spec.as === 'same' || !board.kind
  if (same && !SAME_KIND.has(board.kind)) fail('A ' + business.replace('-', ' ') + ' keeps its own columns. It can become plain columns instead.')
  const plain = !same || !board.kind
  if (!plain && spec.lanes.some(lane => lane.capacity)) fail('A launch plan’s lanes hold any number of tasks.')

  // The new columns: one that comes from an old one keeps its id (and its rules); a new one never takes an old id.
  // nor a card's id: "@qa" names one thing on the board (a launch plan's cards are qa, build … and so are its new columns)
  const taken = new Set([...board.lanes.map(lane => lane.id), ...board.cards.map(card => card.id)])
  const fresh = label => { let id = slug(label); for (let n = 2; taken.has(id); n++) id = slug(label) + '-' + n; taken.add(id); return id }
  const lanes = spec.lanes.map(lane => {
    const old = lane.from && board.lanes.find(item => item.id === lane.from)
    const kept = old && same ? { ...old, label: lane.label } : { id: lane.from ?? fresh(lane.label), label: lane.label }
    // a plain column keeps no business fields (a stage's odds, a team's money)
    const out = plain ? { id: kept.id, label: kept.label, ...(old?.capacity !== undefined && same && { capacity: old.capacity }) } : kept
    if (lane.capacity !== undefined) out.capacity = lane.capacity
    return out
  })
  const goneLanes = board.lanes.filter(lane => !lanes.some(item => item.id === lane.id))
  let behaviour = same ? board.behaviour : undefined
  let order = board.lanes.map(lane => lane.id)
  if (behaviour) for (const lane of goneLanes) {
    behaviour = rulebook().dropLane(behaviour, lane.id, order)
    order = order.filter(id => id !== lane.id)
  }

  // Where each card goes: its placement, else the column its own column became, else Unsorted. A column at its limit
  // sends the rest to Unsorted, in the board's order.
  const byLabel = new Map(lanes.map(lane => [key(lane.label), lane]))
  const successor = new Map(spec.lanes.filter(lane => lane.from).map(lane => [lane.from, byLabel.get(key(lane.label))]))
  const placed = new Map(spec.placements.map(item => [item.card, item.lane]))
  let unsortedLane = byLabel.get(key(UNSORTED)) ?? null
  const unsortedOf = () => {
    if (!unsortedLane) {
      if (lanes.length >= RESHAPE_LIMITS.lanes) fail('Every card needs a column, and a board has at most five: name four columns so the rest can wait in Unsorted, or place every card.')
      unsortedLane = { id: fresh(UNSORTED), label: UNSORTED }
      lanes.push(unsortedLane)
    }
    return unsortedLane
  }
  const held = new Map()
  const fits = lane => (held.get(lane.id) ?? 0) < limitOf(lane, behaviour)
  const moved = [], unsorted = []
  const cards = board.cards.map(card => {
    const wanted = placed.has(card.id) ? (key(placed.get(card.id)) === key(UNSORTED) ? unsortedOf() : byLabel.get(key(placed.get(card.id)))) : successor.get(card.laneId) ?? null
    let lane = wanted && fits(wanted) ? wanted : null
    if (!lane) { lane = unsortedOf(); if (!fits(lane)) fail(said(UNSORTED) + ' is full. Raise its limit or place the cards in other columns.') }
    held.set(lane.id, (held.get(lane.id) ?? 0) + 1)
    if (lane === unsortedLane) unsorted.push(card.label)
    const from = board.lanes.find(item => item.id === card.laneId)
    if (from.id !== lane.id || from.label !== lane.label) moved.push({ card: card.id, label: card.label, from: from.label, to: lane.label })
    // a reshape settles every card where it now is: a mark of a move made anyway named the old columns
    const { override: _override, ...rest } = card
    let next = { ...rest, laneId: lane.id }
    if (next.allowedLaneIds) {
      const allowed = next.allowedLaneIds.map(id => lanes.find(item => item.id === id)?.id).filter(Boolean)
      if (allowed.includes(lane.id) && same) next.allowedLaneIds = [...new Set(allowed)]
      else delete next.allowedLaneIds
    }
    if (plain && business) {
      // plain columns: the card as a card is, without its plan, deal or budget fields
      next = Object.fromEntries(Object.entries(next).filter(([name]) => ['id', 'label', 'laneId', 'look', 'asNote', 'noteId'].includes(name)))
    }
    return next
  })

  const out = { version: 1, title: spec.title ?? board.title, lanes, cards }
  if (same && board.kind) {
    // a launch plan with new team lanes: its kind, its day, its clock and its rules stay
    for (const name of ['kind', 'launch', 'clock']) if (board[name] !== undefined) out[name] = board[name]
  }
  if (behaviour?.rules?.length) out.behaviour = behaviour
  if (board.appearance) out.appearance = board.appearance
  if (board.look) out.look = board.look
  const keptIds = new Set(lanes.map(lane => lane.id))
  if (board.signals) {
    const signals = board.signals.filter(signal => keptIds.has(signal.laneId))
    if (signals.length) out.signals = signals
  }
  if (board.presentationOrder) {
    const order = board.presentationOrder.filter(id => keptIds.has(id))
    if (order.length) out.presentationOrder = [...order, ...lanes.map(lane => lane.id).filter(id => !order.includes(id))]
  }
  if (plain && board.weigh && keptIds.has(board.weigh.for) && keptIds.has(board.weigh.against)) out.weigh = board.weigh
  else for (const card of out.cards) if (!business) delete card.points
  // What waited on what (a launch plan) stays as lines between the cards; a plain board keeps its lines.
  const lines = [...(board.lines ?? [])]
  if (plain && business) {
    for (const card of board.cards) for (const need of card.dependsOn ?? []) {
      if (lines.length >= 96) break
      lines.push({ id: need + '->' + card.id, parentId: need, childId: card.id, showChildArrow: true })
    }
  }
  if (lines.length) out.lines = lines
  if (board.callout) out.callout = board.callout

  let workshop
  try { workshop = validateWorkshop(out) } catch (error) { fail(String(error?.message || 'That shape does not make a board.')) }
  // Never a card lost: the board holds every card it had, by id.
  const ids = new Set(workshop.cards.map(card => card.id))
  if (workshop.cards.length !== board.cards.length || board.cards.some(card => !ids.has(card.id))) fail('That reshape would lose a card, so it was not made.')
  const left = plain && business ? LEFT_BEHIND[business] ?? [] : []
  return { workshop, moved, unsorted, left, said: reshapeSaid(workshop, unsorted, left, board.cards.length) }
}

/**
 * A reshape and the commands said after it for the new columns (their limits and rules, by name), made on `workshop`:
 * the board the preview shows, the person's Keep saves (creativeSlates.reshape) and an agent's reshape_workshop makes,
 * each from the same words. → { workshop, said, unsorted, left }, or throws the board's sentence.
 */
export function reshapeBoard(workshop, reshape, commands = [], actor) {
  const made = reshapeWorkshop(workshop, reshape)
  let next = made.workshop
  for (const command of commands) {
    const step = proposeLaneReply(next, command, null, actor)
    // a reshape settles every card where the new columns put it: nothing is moved past a rule in the same step
    if (step.override) throw Object.assign(Error(step.reply), { code: 'reshape-refused' })
    if (step.workshop) next = step.workshop
  }
  // the commands keep every card too
  const ids = new Set(next.cards.map(card => card.id))
  if (made.workshop.cards.some(card => !ids.has(card.id))) fail('That reshape would lose a card, so it was not made.')
  return { workshop: next, said: made.said, unsorted: made.unsorted, left: made.left, moved: made.moved }
}

/** The board's own sentence about a reshape: where the cards went, what waits in Unsorted, what stays behind. */
export function reshapeSaid(workshop, unsorted, left, total) {
  const columns = workshop.lanes.map(lane => {
    const n = workshop.cards.filter(card => card.laneId === lane.id).length
    return lane.label + ' (' + n + ')'
  })
  return ['All ' + total + (total === 1 ? ' card is' : ' cards are') + ' kept: ' + listed(columns) + '.',
    unsorted.length ? listed(unsorted.map(said)) + (unsorted.length === 1 ? ' waits' : ' wait') + ' in ' + said(UNSORTED) + ' for you to place.' : '',
    left.length ? 'Plain columns leave ' + listed(left) + ' behind; Undo brings them back.' : '',
  ].filter(Boolean).join(' ')
}

// "Make this a roadmap", "reshape this into a timeline by quarter", "redo the launch plan as a kanban", "turn this board
// into Now, Next, Later": the board itself in a new shape, never another board beside it.
const reshapeVerb = '(?:make|reshape|restructure|redo|rework|rebuild|recast|reorgani[sz]e|rearrange|turn|convert|change|transform|switch|organi[sz]e|split|lay\\s+out|regroup)'
const theBoard = '(?:this|it|that|the\\s+(?:board|workshop|kanban|(?:launch\\s+)?plan|columns|lanes|cards)|this\\s+(?:board|workshop|kanban|(?:launch\\s+)?plan))'
const reshapeAsk = new RegExp('^(?:(?:hey|ok(?:ay)?|so|now)[,\\s]+)?(?:please\\s+)?(?:(?:can|could|would|will)\\s+you\\s+)?(?:please\\s+)?' + reshapeVerb + '\\s+' + theBoard +
  '\\s+(?:in(?:to)?|as|to|by|a|an|with|around)\\b', 'i')
const shapeWord = /\b(?:roadmap|timeline|kanban|quarters?|q[1-4]|months?|weeks?|sprints?|columns?|lanes?|stages?|now\s*,?\s*next|swimlanes?|phases?|backlog|halves|h[12])\b/i
// A drawing for the slate ("turn this into a mind map of the roadmap", "a flowchart with lanes") or a look ("the board to
// dark mode") is not a new structure for the board: it keeps the routing it had before reshapes (the slate, or a
// component that draws it).
const notAShape = /\b(?:mind\s*-?\s*maps?|flow\s*-?\s*charts?|diagrams?|charts?|graphs?|presentations?|slides?|decks?|mermaid|org\s*charts?|sketch(?:es)?|drawings?|pictures?|images?|dark|light|colou?rs?|themes?|fonts?)\b/i
/** Whether a message asks to reshape the board itself. */
export function asksReshape(message) {
  const words = String(message ?? '').trim()
  return words.length <= 300 && reshapeAsk.test(words) && shapeWord.test(words) && !notAShape.test(words)
}

/**
 * A reply that proposes nothing has no Keep button, so it never tells the person to keep anything ("Keep the proposal if
 * you want to rebuild it", "A proposal remains private until you keep it"): those sentences are taken out, so the words
 * always match the controls. The rest of the reply stays as the agent wrote it.
 */
export function withoutDeadKeep(reply) {
  const words = String(reply ?? '').trim()
  const sentences = words.match(/[^.!?]+(?:[.!?]+|$)/g) ?? [words]
  // Keep the control, not keep the word: "The limit keeps it focused" and "To keep this simple, …" are advice and stay.
  const dead = sentence => /\b(?:keep|kept|keeps|keeping)\b/i.test(sentence) && (
    /\b(?:proposal|proposed|preview|button|discard|until)\b/i.test(sentence) ||
    /^\s*(?:then\s+)?(?:press|click|tap|hit|choose|select|use)\s+keep\b/i.test(sentence) ||
    /^\s*(?:just\s+|then\s+)?keep\s+(?:it|this|them|that|the\s+(?:change|changes|edit|edits|new\s+\w+))\s*(?:[.!]|$|\s+(?:to|if|and|when)\b)/i.test(sentence))
  const kept = sentences.filter(sentence => !dead(sentence)).join('').replace(/\s{2,}/g, ' ').trim()
  return kept || 'Nothing on the board has changed.'
}

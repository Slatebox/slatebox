// What only the person knows (their tickets, their colleagues, what they shipped, their customers and numbers) is never made up
// (owner, 2026-12-26). Whether an ask needs such facts is told by its meaning, which no list of words can: so the agent says
// it in the call that draws, before it draws, in a field every drawing tool carries. No second call.
//
//   ownFacts       not_needed   everything else: drawn as ever, and nothing here changes a word of it
//                  missing      they want their real ones and those are nowhere: an empty structure or one short question;
//                               a board of lanes has theirs alone, or one card that says it is an example
//                  examples     made-up ones are wanted, or a bare board: drawn, and said to be examples
//   ownFactsSay    the sentence the person reads with the last two, in their language
//   exampleWord    "Example" in their language, as it stands in the drawing
//   ownFactsFrom   the tool that holds them, where one was named: its board or its Connect button is offered
//
// One function for every door: withOwnFacts(tool) puts the field in, readOwnFacts(arguments) reads it, and heldBack, unmarked
// and boardBy do the little that code can be sure of. On by default; settings.ownFacts.on: false or SLATEBOX_OWN_FACTS=0 turns it
// off, and every tool is then sent as it was before. No Meteor, pure: scripts/own-facts.test.mjs.
import { AsyncLocalStorage } from 'node:async_hooks'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { promptText } from './ai-control/prompts/index.mjs'
import { WORK_TOOLS, isConnected, toolOfBoard, workSubject } from '../imports/api/common/tool-boards.mjs'
import { takeOff, withoutCards } from './tool-boards/board.mjs'

export const OWN_FACTS = Object.freeze(['not_needed', 'missing', 'examples'])
const FIELDS = ['ownFacts', 'ownFactsSay', 'exampleWord', 'ownFactsFrom']

export function ownFactsOn(settings = globalThis.Meteor?.settings, env = globalThis.process?.env) {
  const said = String(env?.SLATEBOX_OWN_FACTS ?? '').trim().toLowerCase()
  return said ? !['0', 'false', 'off'].includes(said) : settings?.ownFacts?.on !== false
}

/** The texts of the decision, in the order they are sent. */
export const OWN_FACTS_WORDS = Object.freeze(['own.facts', 'own.facts.missing', 'own.facts.examples', 'own.facts.not'])

/** A drawing tool with the decision in it, first, so that it is made before anything is written. As it was where this is off. */
// words(id): the text of a prompt, where a version of it is tried out (ai-control/fixtures/canvas.mjs).
// short: the same question in the fewest words, for a request that every character is budgeted of (infographics/cost.mjs): the fact sheet
// draws nothing, so what a made-up entry looks like and which tool holds the real ones are not asked there.
export function withOwnFacts(tool, { on = ownFactsOn(), words = promptText, short = false } = {}) {
  if (!on) return tool
  const { properties = {}, required = [], ...rest } = tool.parameters ?? {}
  if (short) return { ...tool, parameters: { ...rest, type: 'object', required: ['ownFacts', ...required], properties: {
    ownFacts: { type: 'string', enum: [...OWN_FACTS], description: words('own.facts.sheet') },
    ownFactsSay: { type: 'string', description: words('own.facts.sheet.say') },
    ...properties,
  } } }
  return { ...tool, parameters: { ...rest, type: 'object',
    required: ['ownFacts', ...required],
    properties: {
      ownFacts: { type: 'string', enum: [...OWN_FACTS], description: OWN_FACTS_WORDS.map((id) => words(id)).join('\n') },
      ownFactsSay: { type: 'string', maxLength: 400, description: words('own.facts.say') },
      exampleWord: { type: 'string', maxLength: 24, description: 'With examples, or the one example card of a board: the word for "Example" in their language, exactly as the drawing has it.' },
      ownFactsFrom: { type: 'string', maxLength: 60, description: 'With missing: the tool that holds what they want, when they named one now or in an earlier turn ("Jira", "Zendesk", "GitHub issues", "GitHub pull requests").' },
      ...properties,
    } } }
}

// A board is drafted several calls below the door that asked for it (a For you idea, a start conversation, an agent's
// smartComponents.draft): the draft says here what was decided, and the door reads it.
const asking = new AsyncLocalStorage()
/** What fn answers, and what was decided on the way: { value, own | null }. */
export async function deciding(fn) {
  const held = { own: null }
  return { value: await asking.run(held, fn), own: held.own }
}
export const decided = (own) => { const held = asking.getStore(); if (held) held.own = own }
/** Whether the draft being read right now has nothing to put on its board but what only the person knows. */
export const nothingGiven = () => asking.getStore()?.own?.kind === 'missing'

const line = (value, most) => String(typeof value === 'string' ? value : '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, most)
// said where the agent left its own sentence out
const SAY = { one: 'The one card is an example. Paste your real ones here, and they go on the board.', missing: 'Slatebox does not have the real ones, so it made none up. Paste them here, and it draws those.', examples: 'These are examples: put your own in their place.' }

// some models send their arguments as text
const opened = (given) => { try { return typeof given === 'string' ? JSON.parse(given) : given } catch { return null } }
/** → { own: { kind, say, word, from }, args }: the decision, and the tool's own arguments without it. */
export function readOwnFacts(sent) {
  const given = opened(sent), args = { ...(given && typeof given === 'object' ? given : {}) }
  const kind = OWN_FACTS.includes(args.ownFacts) ? args.ownFacts : 'not_needed'
  const word = line(args.exampleWord, 24)
  const own = { kind, say: kind === 'not_needed' ? null : line(args.ownFactsSay, 400) || SAY[kind], word: kind === 'not_needed' ? null : /^[\p{L}\p{M} ]+$/u.test(word) ? word : kind === 'examples' ? 'Example' : null, from: kind === 'missing' ? line(args.ownFactsFrom, 60) || null : null }
  for (const field of FIELDS) delete args[field]
  return { own, args }
}

// "PROJ-101", "WEB-214": letters, a dash and a number of their own
const NUMBERED = /(?<![\p{L}\p{N}_-])(\p{Lu}[\p{Lu}\p{N}]{1,9})-(\d{1,6})(?![\p{L}\p{N}_-])/gu
/**
 * The ticket numbers of one tool in a drawing that nobody gave: at least two with the same letters. One alone, or two of
 * different kinds, may well be a standard, a law or a model of something.
 */
export function strangeNumbers(texts, known) {
  const held = String(known ?? '').toLowerCase(), found = new Map()
  for (const text of texts) for (const [whole, letters] of String(text ?? '').matchAll(NUMBERED)) if (!held.includes(whole.toLowerCase())) found.set(letters, (found.get(letters) ?? new Set()).add(whole))
  return [...found.values()].filter((numbers) => numbers.size > 1).flatMap((numbers) => [...numbers])
}

/**
 * What code can be sure of, against what the agent said:
 *   missing and still numbers nobody gave   → { instead: say, why }   nothing is drawn (a design is asked for once more: why)
 *   not_needed and such numbers             → { why }            asked once more, with the reason; then its word stands
 *   else null
 */
export function heldBack(own, texts, known) {
  if (own?.kind !== 'missing' && own?.kind !== 'not_needed') return null
  const strange = strangeNumbers(texts, known)
  if (!strange.length) return null
  const why = promptText('own.facts.again', { numbers: strange.slice(0, 4).join(', ') })
  return own.kind === 'missing' ? { instead: own.say, why } : { why }
}

const holds = (text, word) => String(text ?? '').toLowerCase().includes(word.toLowerCase())
/** The words of a drawing's first note with the mark before them, where examples nowhere say that they are: { from, to } or null. */
export function unmarked(own, texts) {
  if (own?.kind !== 'examples') return null
  const words = texts.filter((text) => String(text ?? '').trim())
  return !words.length || words.some((text) => holds(text, own.word)) ? null : { from: words[0], to: `${own.word}: ${words[0]}` }
}

const NOBODYS = () => false
/** "Example: mend fence" over a thing the person listed (isListed: exec/named-list.mjs) without the mark: it is theirs. Any other words as they are. */
export function theirs(own, text, isListed = NOBODYS) {
  const [, mark, rest] = /^\s*([^:：\n]{1,24})[:：]\s*(\S[^\n]*)$/u.exec(String(text ?? '')) ?? []
  return own?.kind === 'examples' && mark?.trim().toLowerCase() === own.word.toLowerCase() && isListed(rest) ? rest : text
}
/** The words of a drawing that name a thing of theirs an example: [{ from, to }]. */
export const wronglyMarked = (own, texts, isListed) => texts.map((from) => ({ from, to: theirs(own, from, isListed) })).filter(({ from, to }) => from !== to)

/** The tool that holds them, where one was named that Slatebox reads or the person connected: { ref, name, subject | null, connected } or null. */
export function toolSaid(own, tools = []) {
  if (own?.kind !== 'missing' || !own.from) return null
  const ref = Object.keys(WORK_TOOLS).find((key) => WORK_TOOLS[key].say.test(own.from) || WORK_TOOLS[key].is.test(own.from))
  if (!ref) return toolOfBoard({ tools, words: [own.from] })
  const { name, subjects } = WORK_TOOLS[ref]
  return { ref, name, subject: subjects.prs && /pull|\bprs?\b/i.test(own.from) ? 'prs' : 'issues', connected: isConnected(name, tools) }
}

/**
 * Where the facts are, for the answer: { connect } the name of a tool to connect, { toolBoard } the words that put its real
 * items on this slate, or {}. tools: the person's connected ones; may: whether a tool of theirs is read here.
 */
export function wayTo(own, { tools = [], may = true } = {}) {
  const tool = may ? toolSaid(own, tools) : null
  if (!tool?.subject) return {}
  return tool.connected ? { toolBoard: `a board of my ${tool.name} ${workSubject(tool.ref, tool.subject).what[1]}` } : { connect: tool.name }
}

const CARD = 80
/** Cards the agent made up, named as the examples they are. */
const markCards = (own, workshop, there, isListed) => {
  const mark = (given) => { const label = theirs(own, given, isListed); return isListed?.(label) || holds(label, own.word) ? label : `${own.word}: ${label}`.slice(0, CARD) }
  return { ...workshop, cards: workshop.cards.map((card) => (!card.label || there.has(card.id) ? card : { ...card, label: mark(card.label) })) }
}

// "Example: …" as the agent wrote it, where it left the word itself out
const EXAMPLE = /^\s*(example|sample|beispiel|ejemplo|exemple|exemplo|esempio|voorbeeld)\s*[:：]\s*\S/iu
const flat = (text) => ` ${(String(text ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).join(' ')} `
// written without spaces between the words
const RUN_ON = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u
/**
 * Whether a card is a thing the person wrote, as theirsIn(what they wrote, the names of the board and its lanes)(label) says it: the
 * card's words stand there, in whatever order and with another ending ("Müllers Dach" is the card "Müller: Dach", "schmidt anna" is
 * "Anna Schmidt"); or those before its comma or dash do, where that is a name and no word for what is wanted ("Candidate: …").
 */
function theirsIn(said, places) {
  const plain = String(said ?? '').normalize('NFKD').replace(/\p{M}/gu, ''), text = flat(said), wrote = text.trim().split(' '), named = new Set(places.map(flat))
  const ending = (one, word) => Math.min(one.length, word.length) > 3 && !/\p{N}/u.test(one + word) && Math.abs(one.length - word.length) < 3 && (one.startsWith(word) || word.startsWith(one))
  const known = (word) => (RUN_ON.test(word) ? text.includes(word) : wrote.some((one) => one === word || ending(one, word)))
  // ("Müllers", "Ana's": a name in the genitive)
  const owned = (word) => plain.split(/[^\p{L}\p{N}]+/u).includes(`${word[0].toUpperCase()}${word.slice(1)}s`)
  const stand = (part) => {
    const words = flat(part).trim().split(' ').filter(Boolean)
    if (!words.length || named.has(flat(part))) return false
    if (text.includes(flat(part)) || (RUN_ON.test(part) && words.every(known))) return true
    // ("Sr.", "of", "la" are no names; a number of one figure may be anything)
    const telling = words.filter((word) => word.length > 2 || /\p{N}/u.test(word))
    return words.length > 1 ? (telling.length ? telling : words).every(known) : owned(words[0])
  }
  const name = (part) => flat(part).trim().includes(' ') || RUN_ON.test(part) || /\p{N}/u.test(part) || !plain.split(/[^\p{L}\p{N}]+/u).includes(flat(part).trim())
  return (label) => { const [head, rest] = label.split(/[,:(–—]|\s-\s/u); return stand(label) || (rest !== undefined && stand(head) && name(head)) }
}
/**
 * A board of what only the person has (candidates, customers, orders), none read from a tool: the cards they gave and no others;
 * with none given, one card in the first lane that says it is an example, in their language; without that word, its lanes alone.
 *   said   what the person wrote: a card is theirs when they listed it or its words stand there (theirsIn)
 */
function ownBoard(own, workshop, isListed, said) {
  const wrote = theirsIn(said, [workshop.title, ...workshop.lanes.map((lane) => lane.label)])
  const given = ({ label }) => !EXAMPLE.test(label) && (isListed(label) || wrote(label))
  const cards = workshop.cards.filter((card) => card.label), others = (kept) => workshop.cards.filter((card) => !kept.includes(card)).map((card) => card.id)
  const mine = cards.filter(given)
  if (mine.length) return takeOff(workshop, others(mine))
  const one = cards.find((card) => EXAMPLE.test(card.label)) ?? cards[0], word = own.word ?? EXAMPLE.exec(one?.label ?? '')?.[1]
  if (!one || !word) return withoutCards(workshop)
  const bare = takeOff(workshop, others([one])), [first] = bare.lanes
  if (bare.cards.length !== 1) return withoutCards(workshop)
  const { allowedLaneIds: may, ...card } = bare.cards[0]
  const label = holds(card.label, word) ? card.label : `${word}: ${card.label}`.slice(0, CARD)
  try { return validateWorkshop({ ...bare, cards: [{ ...card, label, laneId: first.id, ...(may?.includes(first.id) && { allowedLaneIds: may }) }] }) } catch { return withoutCards(workshop) }
}
/** Whether a board's cards are that one example. */
export const isOneExample = (own, workshop) => own?.kind === 'missing' && workshop?.cards?.length === 1 && (EXAMPLE.test(workshop.cards[0].label) || Boolean(own.word) && holds(workshop.cards[0].label, own.word))
/** What was decided of a drafted board: one whose only card says it is an example lacks theirs, whatever else it said. */
export const ownOfDraft = (own, workshop) => (own.kind !== 'missing' && workshop?.cards?.length === 1 && EXAMPLE.test(workshop.cards[0].label)
  ? { ...own, kind: 'missing', say: own.say ?? SAY.one, word: EXAMPLE.exec(workshop.cards[0].label)[1] } : own)

/** A drafted board by what was decided: examples named as such, one that lacks theirs as ownBoard says; a page of tiles and a map as they are. */
export function draftBy(own, workshop, isListed = NOBODYS, said = '') {
  if (!workshop?.cards?.length || workshop.kind) return workshop
  if (own?.kind === 'missing') return ownBoard(own, workshop, isListed, said)
  return own?.kind === 'examples' ? markCards(own, workshop, new Set(), isListed) : workshop
}

/**
 * One turn of a board's own conversation by what was decided: { reply, workshop | null, … }. With nothing given, a change that
 * would add cards or steps is not proposed and the sentence stands alone; added examples say what they are, in the answer too.
 *   known     what the person wrote and what the board holds, as heldBack reads it
 *   isListed  whether words are a thing the person listed (exec/named-list.mjs): never named an example
 */
export function turnBy(own, turn, before, known = '', isListed = NOBODYS) {
  const there = new Set((before?.cards ?? []).map((card) => card.id)), steps = new Set((before?.lanes ?? []).map((lane) => lane.id))
  const added = [...(turn.workshop?.cards ?? []).filter((card) => !there.has(card.id)), ...(turn.workshop?.lanes ?? []).filter((lane) => lane.station && !steps.has(lane.id))]
  if (own?.kind === 'missing' && added.length || heldBack(own, added.map((one) => one.label), known)?.instead) return { reply: own.say, workshop: null }
  if (own?.kind !== 'examples' || !added.length) return turn
  // (all of them things the person listed: nothing here is an example)
  if (added.every((one) => isListed(theirs(own, one.label, isListed)))) return { ...turn, ...(!turn.reshape && { workshop: markCards(own, turn.workshop, there, isListed) }) }
  const reply = holds(turn.reply, own.word) ? turn.reply : `${turn.reply} ${own.say}`.slice(0, 1200)
  // a rebuilt board is made again from its own words as it is kept, so its cards stay as they are and the answer says it
  return { ...turn, reply, ...(!turn.reshape && { workshop: markCards(own, turn.workshop, there, isListed) }) }
}

/** One turn as the agent sent it: with nothing given and no change beside it, its question alone; else its proposal (prepare), by turnBy. */
export function turnOf(given, { prepare, before, known = '', isListed }) {
  const { own, args } = readOwnFacts(given)
  const changes = [args.commands, args.edits, args.reshape].some((one) => (Array.isArray(one) ? one.length > 0 : Boolean(one)))
  return own.kind === 'missing' && !changes ? { reply: own.say, workshop: null } : turnBy(own, prepare(args), before, known, isListed)
}

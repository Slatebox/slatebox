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
import { wroteIn } from '../imports/api/common/tongue.mjs'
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
// said where the agent left its own sentence out, in the language they wrote in
const SAY = {
  en: { one: 'The one card is an example. Paste your real ones here, and they go on the board.', missing: 'Slatebox does not have the real ones, so it made none up. Paste them here, and it draws those.', examples: 'These are examples: put your own in their place.', word: 'Example' },
  es: { one: 'La única tarjeta es un ejemplo. Pega aquí las tuyas y pasan al tablero.', missing: 'Slatebox no tiene los datos reales, así que no inventó ninguno. Pégalos aquí y los dibuja.', examples: 'Son ejemplos: pon los tuyos en su lugar.', word: 'Ejemplo' },
  pt: { one: 'O único cartão é um exemplo. Cole aqui os seus e eles vão para o quadro.', missing: 'O Slatebox não tem os dados reais, por isso não inventou nenhum. Cole-os aqui e ele os desenha.', examples: 'São exemplos: coloque os seus no lugar deles.', word: 'Exemplo' },
  fr: { one: 'La seule carte est un exemple. Collez les vôtres ici et elles iront sur le tableau.', missing: 'Slatebox n’a pas les vraies données et n’en a donc inventé aucune. Collez-les ici et il les dessinera.', examples: 'Ce sont des exemples : mettez les vôtres à la place.', word: 'Exemple' },
  de: { one: 'Die eine Karte ist ein Beispiel. Füge deine echten hier ein, dann kommen sie auf das Board.', missing: 'Slatebox hat die echten Angaben nicht und hat deshalb keine erfunden. Füge sie hier ein, dann werden sie gezeichnet.', examples: 'Das sind Beispiele: Setze deine eigenen an ihre Stelle.', word: 'Beispiel' },
}
// wrote: their messages, the newest first: the first that tells its language counts. In one Slatebox has no sentence in, nothing is said of
// examples (the drawing itself names them); a question that is the whole answer is never left empty.
const sayingOf = (kind, wrote) => { const lang = [wrote].flat().map(wroteIn).find(Boolean), nobody = ![wrote].flat().some((one) => String(one ?? '').trim()); return lang || nobody || kind !== 'examples' ? SAY[lang ?? 'en'][kind] : null }
// ("Example" over a table somebody asked for in German: the agent's word for it is set in the language they write)
const inTheirs = (word, wrote) => { const lang = [wrote].flat().map(wroteIn).find(Boolean); return lang && SAY[lang] && Object.values(SAY).some((one) => one.word.toLowerCase() === word.toLowerCase()) ? SAY[lang].word : word }
const wordOf = (wrote) => SAY[[wrote].flat().map(wroteIn).find(Boolean) ?? 'en'].word

// some models send their arguments as text
const opened = (given) => { try { return typeof given === 'string' ? JSON.parse(given) : given } catch { return null } }
/** → { own: { kind, say, word, from }, args }: the decision, and the tool's own arguments without it. wrote: what the person wrote, for a sentence the agent left out. asked: the question it put before, where one stands. */
export function readOwnFacts(sent, wrote = '', asked = null) {
  const given = opened(sent), args = { ...(given && typeof given === 'object' ? given : {}) }
  const kind = OWN_FACTS.includes(args.ownFacts) ? args.ownFacts : 'not_needed'
  const word = line(args.exampleWord, 24)
  const own = { kind, say: kind === 'not_needed' ? null : line(args.ownFactsSay, 400) || (kind === 'missing' && asked) || sayingOf(kind, wrote), word: kind === 'not_needed' ? null : /^[\p{L}\p{M} ]+$/u.test(word) ? inTheirs(word, wrote) : kind === 'examples' ? wordOf(wrote) : null, from: kind === 'missing' ? line(args.ownFactsFrom, 60) || null : null }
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
 * Whether a card may be something the person wrote (standsIn(what they wrote, the names of its lanes)(label)): one word of its
 * own is enough (one in the board's title too: the agent puts their names there), in any case, order or ending and without its accents ("Müllers Dach" is the card "Müller: Dach").
 * A made-up card too many costs a press, a lost name costs trust: so this asks for no more, and never whether a word is a name.
 */
function standsIn(said, places, { whole = false } = {}) {
  // ("O’Brien" is written "OBrien" too)
  const both = (text) => flat(`${text} ${String(text).replace(/(?<=\p{L})['’](?=\p{L})/gu, '')}`).trim().split(' ').filter(Boolean)
  const same = (a, b) => a === b || (Math.min(a.length, b.length) > 2 && !/\p{N}/u.test(a + b) && Math.abs(a.length - b.length) < 3 && (a.startsWith(b) || b.startsWith(a)))
  const wrote = both(said), text = flat(said), named = both(places.join(' '))
  const pairs = (word) => (word.length < 2 ? [word] : Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2)))
  return (label) => {
    const own = both(label).filter((word) => !named.some((one) => same(one, word)))
    const long = own.filter((word) => word.length > 2 || RUN_ON.test(word))
    // (a card of short words alone, "Bo Li" or "42", is asked for by those)
    const asked = long.length ? long : own, there = (word) => (RUN_ON.test(word) ? pairs(word).some((pair) => text.includes(pair)) : wrote.some((one) => same(one, word)))
    // whole: all its words, for a board where one in common says nothing ("Bakery sign" on a board to launch a bakery)
    return whole ? asked.length > 0 && asked.every(there) : asked.some(there)
  }
}
// what is no word of theirs on a card: the names of the lanes, and the mark
const placesOf = (own, { lanes, cards }) => [...lanes.map((lane) => lane.label), own.word ?? '', ...cards.map((card) => EXAMPLE.exec(card.label ?? '')?.[1] ?? '')]
/**
 * A board of what only the person has (candidates, customers, orders), none read from a tool. The agent is told to put on the cards they
 * gave and no others; code takes cards off only when none of them holds a word of theirs. Then one is left, in the first lane, that
 * says it is an example, in their language; without that word, the lanes alone. In every doubt the board stays as it was drafted.
 *   said   what the person wrote
 */
function ownBoard(own, workshop, isListed, said) {
  const cards = workshop.cards.filter((card) => card.label), others = (kept) => workshop.cards.filter((card) => !kept.includes(card)).map((card) => card.id)
  const stands = standsIn(said, placesOf(own, workshop))
  if (!isOneExample(own, workshop) && cards.some(({ label }) => isListed(label) || stands(label))) return workshop
  const one = cards.find((card) => EXAMPLE.test(card.label)) ?? cards[0], word = own.word ?? EXAMPLE.exec(one?.label ?? '')?.[1]
  if (!one || !word) return withoutCards(workshop)
  const bare = takeOff(workshop, others([one])), [first] = bare.lanes
  if (bare.cards.length !== 1) return withoutCards(workshop)
  const { allowedLaneIds: may, ...card } = bare.cards[0]
  const label = holds(card.label, word) ? card.label : `${word}: ${card.label}`.slice(0, CARD)
  try { return validateWorkshop({ ...bare, cards: [{ ...card, label, laneId: first.id, ...(may?.includes(first.id) && { allowedLaneIds: may }) }] }) } catch { return withoutCards(workshop) }
}
/**
 * Whether the person's own are among a drafted board's cards: those they listed or wrote out with all their words, and on a board of
 * what only they have also one that holds a word of theirs (as ownBoard reads it). Such cards are never cleared together (tool-boards.mjs, `some`).
 */
export function holdsTheirs(own, workshop, isListed = NOBODYS, said = '') {
  if (!workshop?.cards?.length || workshop.kind || isOneExample(own, workshop)) return false
  // only what the agent itself calls examples is cleared by one press, and not where a card of theirs stands among it
  if (own?.kind !== 'examples') return true
  const stands = standsIn(said, placesOf(own, workshop), { whole: true })
  return workshop.cards.some(({ label }) => label && (isListed(label) || stands(label)))
}
/** Whether a board's cards are that one example. */
export const isOneExample = (own, workshop) => own?.kind === 'missing' && workshop?.cards?.length === 1 && (EXAMPLE.test(workshop.cards[0].label) || Boolean(own.word) && holds(workshop.cards[0].label, own.word))
/** What was decided of a drafted board: one whose only card says it is an example lacks theirs, whatever else it said. */
export const ownOfDraft = (own, workshop, wrote = '') => (own.kind !== 'missing' && workshop?.cards?.length === 1 && EXAMPLE.test(workshop.cards[0].label)
  ? { ...own, kind: 'missing', say: own.say ?? sayingOf('one', wrote), word: EXAMPLE.exec(workshop.cards[0].label)[1] } : own)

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
  const reply = !own.say || holds(turn.reply, own.word) ? turn.reply : `${turn.reply} ${own.say}`.slice(0, 1200)
  // a rebuilt board is made again from its own words as it is kept, so its cards stay as they are and the answer says it
  return { ...turn, reply, ...(!turn.reshape && { workshop: markCards(own, turn.workshop, there, isListed) }) }
}

/** One turn as the agent sent it: with nothing given and no change beside it, its question alone; else its proposal (prepare), by turnBy. */
export function turnOf(given, { prepare, before, known = '', isListed, wrote = '' }) {
  const { own, args } = readOwnFacts(given, wrote)
  const changes = [args.commands, args.edits, args.reshape].some((one) => (Array.isArray(one) ? one.length > 0 : Boolean(one)))
  return own.kind === 'missing' && !changes ? { reply: own.say, workshop: null } : turnBy(own, prepare(args), before, known, isListed)
}

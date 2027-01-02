// The idea: what a design is before anyone draws it. One answer holds the words cut into pieces and up to three ideas,
// each a different named move with its own page color, its type and its places in hundredths of the page. This file is
// the answer's shape, what the request carries, and what code holds the answer to. Pure.
import { distance, hexOf, hslOf } from './color.mjs'
import { pairList } from './pairs.mjs'
import { dateLine } from '../../imports/api/common/design/request.mjs'
import { readsAs } from './given.mjs'
import { asidesOf } from './asides.mjs'
import { greetingTold } from './sayings.mjs'
import { spellingOf } from './spelling.mjs'
import { thingList } from './things/index.mjs'

export const MOVES = Object.freeze(['inside', 'swap', 'close', 'many', 'split', 'edges', 'path', 'type'])
export const SLOTS = Object.freeze(['page', 'words', 'main', 'second', 'loud'])
export const SIDES = Object.freeze(['left', 'top', 'right', 'bottom'])

const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const string = (description) => ({ type: 'string', ...(description && { description }) })
const number = { type: 'number' }
const list = (items, description) => ({ type: 'array', ...(description && { description }), items })
const oneOf = (values, description) => ({ type: 'string', enum: [...values], ...(description && { description }) })

// Every key required, nothing extra allowed, and no counts: some providers refuse a schema that has them.
export const IDEA_SCHEMA = object({
  question: string('one short question about what a reader will miss, or empty'),
  // (sorted out first, so that it is not on the page by habit; only their words decide what is missed: words.mjs)
  notes: list(string(), 'what they wrote for you and not for the reader'),
  words: list(object({ n: { type: 'integer' }, text: string(), by: oneOf(['them', 'ours']), level: oneOf(['headline', 'second', 'small']) })),
  ideas: list(object({
    move: oneOf(MOVES),
    idea: string('one sentence'),
    thing: string('the one from ourThings it shows, by that name; empty when none is right, and for type'),
    picture: string('what is drawn, its view and its size; empty for type'),
    touch: string('where words and picture meet'),
    empty: string('the part left empty'),
    colors: object({ page: string(), words: string(), main: string(), second: string(), loud: string() }),
    type: string('the id of a pair from the list'),
    art: object({ left: number, top: number, width: number, height: number, off: list(oneOf(SIDES)) }),
    places: list(object({ n: { type: 'integer' }, left: number, top: number, width: number, height: number, align: oneOf(['left', 'center', 'right']), on: oneOf(['page', 'main']) })),
  }), 'exactly as many as asked for'),
})

/** The page's margins in hundredths of its sides: a story keeps clear of what the phone draws over it. */
export function safeOf(design) {
  if (design.id === 'story') return { left: 5, right: 5, top: 14, bottom: 35 }
  const even = Math.round((Math.min(design.page.width, design.page.height) * 6) / design.page.width)
  const tall = Math.round((Math.min(design.page.width, design.page.height) * 6) / design.page.height)
  return { left: even, right: even, top: tall, bottom: tall }
}

/** What the idea step is told beside its instructions. recent: the person's last ideas, a line each. */
export function ideaRequest(design, { count, ownLine, recent = [], examples = [] }) {
  const { repairs, doubts } = spellingOf(design), notes = asidesOf(design), greeting = greetingTold(design)
  return {
    request: design.words,
    // code puts these right whatever comes back (words.mjs); told, the model neither works around them nor mends the rest
    ...(repairs.length && { spelling: repairs.map(({ from, to }) => ({ typed: from, write: to })) }),
    ...(doubts.length && { twoReadings: doubts }),
    // what code keeps off the page, and what it puts on one that does not say it (asides.mjs, sayings.mjs): told, there is nothing to put right
    ...(notes.length && { notForThePage: notes.map(({ said }) => said) }),
    ...(greeting && { greeting }),
    kind: design.label,
    // (made by itself beside this one, from the same words: none of it here)
    ...(design.apart && { madeApartNeverOnIt: design.apart }),
    page: { width: design.page.width, height: design.page.height, size: design.page.said, keepWordsClear: safeOf(design) },
    ideas: design.noPictures ? `${count}, all of type alone` : count > 1 ? `${count}, one of them type` : '1',
    // what they said before, and what their slate says: facts from there may be used, and nothing is asked for twice
    ...(design.known && { saidBefore: design.known.slice(-4000) }),
    ...(design.quoted.length && { exactWords: design.quoted }),
    ...(design.colors.length && { theirColors: design.colors.map(({ said, hex, exact }) => (exact ? hex : `${said}, such as ${hex}`)) }),
    ...(design.avoid.length && { colorsTheyDoNotWant: design.avoid.map(({ said }) => said) }),
    ...(design.dates.length && { calendar: design.dates.map(dateLine) }),
    ...(design.noPictures && { noPictures: true }),
    ...(design.photoPlace && { photoPlace: true }),
    ...((design.only || !ownLine) && { onlyTheirWords: true }),
    typePairs: pairList(),
    // drawn already, and set on the page by code: what an idea names from here costs no drawing and can't come out wrong
    ...(!design.noPictures && !design.photoPlace && { ourThings: thingList() }),
    ...(design.like && { moreLikeThis: `${design.like} Keep what it is about; each idea says it in its own way.` }),
    ...(recent.length && { doNotRepeat: recent.slice(0, 5) }),
    ...(examples.length && { examples: 'The pictures show how finished we want it. Make something that looks like none of them.', recipes: examples.map(({ recipe }) => recipe) }),
  }
}

const finite = (value, fallback) => (Number.isFinite(value) ? value : fallback)
const within = (value, min, max) => Math.min(max, Math.max(min, value))
/** A box in hundredths, inside a page and a little past it. */
const box = (raw, { spill = 0 } = {}) => {
  const left = within(finite(raw?.left, 0), -spill, 95), top = within(finite(raw?.top, 0), -spill, 95)
  return { left, top, width: within(finite(raw?.width, 100), 5, 100 + spill - left), height: within(finite(raw?.height, 100), 3, 100 + spill - top) }
}

/** One idea, put in order: null when it can't be used at all. */
function readIdea(raw, words, design) {
  if (!raw || typeof raw !== 'object' || !MOVES.includes(raw.move)) return null
  const colors = Object.fromEntries(SLOTS.map((slot) => [slot, hexOf(raw.colors?.[slot])]))
  if (!colors.page || !colors.words) return null
  for (const slot of SLOTS) colors[slot] ??= colors.words
  const type = raw.move === 'type' || design.noPictures || !(String(raw.picture ?? '').trim() || String(raw.thing ?? '').trim())
  const places = new Map()
  for (const place of Array.isArray(raw.places) ? raw.places : []) {
    if (!words.some((w) => w.n === place?.n) || places.has(place.n)) continue
    places.set(place.n, { ...box(place), align: ['left', 'center', 'right'].includes(place.align) ? place.align : 'left', on: !type && place.on === 'main' ? 'main' : 'page' })
  }
  const line = (text, most) => String(text ?? '').replace(/[\s{}<>]+/g, ' ').trim().slice(0, most)
  return {
    // (thing: null in an answer from before there was a list to choose from)
    move: type ? 'type' : raw.move, idea: line(raw.idea, 300), thing: type || raw.thing === undefined ? null : line(raw.thing, 60), picture: type ? '' : line(raw.picture, 500) || line(raw.thing, 60), touch: line(raw.touch, 300), empty: line(raw.empty, 160),
    colors, pair: String(raw.type ?? ''),
    art: { ...box(raw.art, { spill: 15 }), off: [...new Set((Array.isArray(raw.art?.off) ? raw.art.off : []).filter((side) => SIDES.includes(side)))] },
    places,
  }
}

const samePage = (a, b) => distance(a.colors.page, b.colors.page) < 60

/** The ideas in an answer, and what is wrong with them as a set, in words for the one retry. */
export function checkIdeas(answer, words, design, { count = 3 } = {}) {
  const read = (Array.isArray(answer) ? answer : []).slice(0, 6).map((raw) => readIdea(raw, words, design)).filter(Boolean)
  const wrong = []
  if (read.length < Math.min(2, count)) wrong.push(`give ${count} ideas, each with a move from the list, five colors as #rrggbb, and a place for every piece of words`)
  const pictures = read.filter((idea) => idea.move !== 'type')
  pictures.forEach((idea, i) => {
    if (pictures.slice(0, i).some((other) => other.move === idea.move)) wrong.push(`two ideas use the move "${idea.move}": every idea uses a different one`)
  })
  read.forEach((idea, i) => { if (read.slice(0, i).some((other) => samePage(other, idea))) wrong.push('two ideas have the same page color: give each its own') })
  if (count > 1 && !design.noPictures && read.length && !read.some((idea) => idea.move === 'type')) wrong.push('one idea is always type alone')
  if (/\bchess|\bking lies\b/i.test(read.map((idea) => idea.idea + idea.picture).join(' ')) && !/chess/i.test(design.words)) wrong.push('the chessboard was our example, not an idea for this')
  const unwanted = design.avoid.filter(({ hex }) => read.some((idea) => SLOTS.some((slot) => hslOf(idea.colors[slot]).c > 0.12 && readsAs(idea.colors[slot], hex))))
  if (unwanted.length) wrong.push(`they do not want ${unwanted.map(({ said }) => said).join(' or ')}`)
  return { ideas: read, wrong: [...new Set(wrong)] }
}

/** The set that is made: different moves, one of type alone, no more than asked for. Type first: it needs no drawing. */
export function chooseIdeas(ideas, design, { count = 3 } = {}) {
  const fits = (idea) => !design.avoid.some(({ hex }) => hslOf(idea.colors.page).c > 0.12 && readsAs(idea.colors.page, hex))
  const usable = ideas.filter(fits)
  const pool = usable.length ? usable : ideas
  const out = []
  for (const idea of pool) {
    if (out.length === count) break
    if (idea.move === 'type' ? !design.noPictures && out.some((other) => other.move === 'type') : out.some((other) => other.move === idea.move)) continue
    out.push(idea)
  }
  const first = out[0]
  // there is always one of type alone: it is the surest, and the first a person sees
  if (first && !out.some((idea) => idea.move === 'type')) {
    const type = { ...first, move: 'type', idea: 'Their words, set large.', picture: '', touch: '', places: new Map() }
    if (out.length === count && count > 1) out.pop()
    out.unshift(type)
  }
  return out.sort((a, b) => (a.move === 'type' ? 0 : 1) - (b.move === 'type' ? 0 : 1))
}

/** Their colors, exactly, over whatever the idea chose. Every one of them is somewhere it is seen. */
export function withTheirColors(idea, design) {
  if (!design.colors.length) return idea
  const colors = { ...idea.colors }
  const fixed = new Set()
  const put = (slot, hex) => { colors[slot] = hex; fixed.add(slot) }
  const order = idea.move === 'type' ? ['page', 'words', 'loud'] : ['page', 'main', 'second', 'words']
  const rest = []
  for (const color of design.colors) {
    const said = color.said.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    if (new RegExp(`${said}\\s+(?:back(?:ground|drop)|page|paper|fondo|fundo|fond|hintergrund)|(?:background|page|fondo|fundo|fond|hintergrund)\\s+(?:in\\s+|is\\s+)?${said}`, 'i').test(design.words) && !fixed.has('page')) put('page', color.hex)
    else if (new RegExp(`${said}\\s+(?:text|words|letters|letra|texto)`, 'i').test(design.words) && !fixed.has('words')) put('words', color.hex)
    else rest.push(color)
  }
  for (const { hex, exact } of rest) {
    const has = order.find((slot) => !fixed.has(slot) && (exact ? distance(colors[slot], hex) < 40 : readsAs(colors[slot], hex)))
    if (has) { if (exact) put(has, hex); else fixed.add(has); continue }
    const slot = order.find((each) => !fixed.has(each))
    if (slot) put(slot, hex)
  }
  return { ...idea, colors, fixed }
}

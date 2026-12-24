// "Describe a drawing": the words that ask for one, the drawing a person has selected, and the slate's own colors to draw
// in. Shared by Ask Slatebox (server), the canvas (ShapeMaker) and the actions. Pure: no Meteor, no engine, no DOM.
// Drawing itself is slateboxjs/draw, run by server/shapes/drawing-core.mjs.
import { holdParts } from './design/held.mjs'
import { diagramPhrase, diagramWord, eitherWord, knownWord, personWord, pictureWord, seen, tokens, withoutCompounds, unseenWord, workWord } from './drawing-words.mjs'

export const MAX_DRAWING_WORDS = 600
// What a drawing sent back to be changed may weigh: what slateboxjs/draw accepts back (DRAW_LIMITS.maxChars).
export const MAX_DRAWING_CHARS = 60000

const words = (message) => String(message ?? '').replace(/\s+/g, ' ').trim()

// The words for a picture itself, asked for by name.
const PICTURE = '(?:drawings?|illustrations?|pictures?|images?|pics?|sketch(?:es)?|doodles?|cartoons?|paintings?|art ?works?|clip[\\s-]?art|svgs?|stickers?|mascots?|emblems?|badges?|logos?|icons?|scenes?|portraits?)'
const POLITE = '(?:(?:hey|hi|ok|okay|yo|so|now|and|pls|plz|please|kindly|just)[,\\s]+)*(?:(?:can|could|would|will) (?:you|u)\\s+(?:please\\s+|pls\\s+|plz\\s+)?|i(?:\'|’)?d (?:like|love)(?: you)? to\\s+|i (?:want|need)(?: you)? to\\s+|let(?:\'|’)?s\\s+)?'
const ME = '(?:me\\s+|us\\s+)?'
const COUNT = '(?:an?|another|one|some|the|two|three|four|five|six|a few|a couple(?: of)?|several|a pair of|\\d+)'
const DRAW = '(?:draw|drwa|darw|sketch|skecth|illustrate|ilustrate|doodle|paint)'
// "make me a cute picture of ..."; the words before the picture's name are its own, so "a flowchart with icons" is not one.
const NAMED = new RegExp(`^${POLITE}(?:(?:${DRAW}|make|create|design|generate|add|put|give|gimme)\\s+${ME}|i\\s+(?:want|need)\\s+|i(?:'|’)?d (?:like|love)\\s+)(?:(${COUNT})\\s+)?((?:[\\w'’-]+,?\\s+){0,5}?)(${PICTURE})(?:\\s+(of|with|showing|for|that|in|where)\\s+(\\S.*))?$`, 'i')
const BARE = new RegExp(`^${POLITE}${DRAW}\\s+${ME}(?:(${COUNT})\\s+)?(\\S.*)$`, 'i')
// Where the thing asked for ends and what is around it begins.
const AROUND = /,|\b(?:of|with|without|in|on|at|over|under|beneath|behind|beside|near|by|next|above|below|inside|outside|around|through|across|along|into|onto|from|to|for|and|or|but|that|who|which|while|as|against|among|wearing|holding|riding|playing|eating|drinking|sitting|standing|reading|chasing|looking|waving|jumping|flying|running|walking|sleeping|carrying|driving|surfing|dancing|climbing|made)\b|\b\w{3,}ing(?=\s+(?:an?|the|his|her|its|their|some|two|three)\b)/i
// The slate's own things, which a picture cannot know: "draw a picture of our launch plan" is still notes.
const OURS = /\b(?:(?:this|these|the|our|my)\s+(?:[\w-]+\s+)?(?:slate|board|notes?|canvas|diagram|plan|roadmap|process|team|flow|workflow|architecture))\b/i
const SAYING = /\bpaint\s+(?:me\s+|us\s+)?an?\s+(?:[\w-]+\s+)?picture\s+of\s+(?:our|the|this|these|where|what|how|why)\b/i
// Where the picture goes, which is not part of it.
const ONTO = /\s+(?:to|on|onto)\s+(?:the|this|my|our)\s+(?:slate|canvas|board)(?=[.!?]*$)/i
// "a slice of pizza", "a pair of shoes": the thing is what there is some of.
const SOME_OF = /^(?:[\w-]+ )?(?:bunch|pair|slice|piece|pile|group|bowl|cup|glass|bottle|basket|bouquet|herd|flock|pack|row) of (?:an? |the )?/i
const MANY = /^(?:some|two|three|four|five|six|a few|a couple|several|a pair|\d)/i

// Nothing in these words is for notes or a diagram.
const plain = (text) => !diagramPhrase(text) && !tokens(text).some((word) => diagramWord(word) || workWord(word))
// A phrase that names a thing to see: one on the list, or, for one thing of a kind the list does not hold, words that say how it looks.
const nameable = (phrase, { one, look }) => {
  const words = tokens(phrase)
  if (!words.length) return false
  // "a pyramid in the desert" is one to see; "a pyramid" alone may be a diagram
  if (words.some(eitherWord)) return one && seen(look) && words.every((word) => !eitherWord(word) || pictureWord(word))
  // The last word is the thing: "a race car", never "a tennis bracket". Or the one before what it does: "a man juggling".
  const thing = words.at(-1)
  return pictureWord(thing) || (/ing$/.test(thing) && words.length > 1 && pictureWord(words.at(-2))) || (one && seen(look))
}

// "draw a cute picture of a dog", "design a badge with a mountain", "make a fox sticker".
function namedPicture(text) {
  const [, count = '', before = '', name, joined, rest = ''] = NAMED.exec(text) || []
  if (!name) return null
  const own = before.trim()
  // "a flowchart with icons", "a note with a picture of a cat", "icons on each step": the picture is a part of something else
  if (own && (!plain(own) || tokens(own).some(eitherWord) || AROUND.test(own.replace(/^(?:waving|flying|sleeping|dancing|running)\s/i, '')))) return false
  if (!joined) return tokens(own).some(pictureWord)
  if (/^the$/i.test(count) || /\b(?:photos?|photographs?|screenshots?)\b/i.test(text)) return false
  const words = tokens(rest)
  // "paint a picture of our quarter" is a way of saying "tell me"; "paint a picture of the sea" is not
  if (SAYING.test(text) && !words.some(pictureWord)) return false
  if (diagramPhrase(rest) || words.some(diagramWord)) return false
  // Icons, stickers and badges for the notes' own subjects are put on notes, and so is anything asked for in numbers.
  if (/s$/i.test(name) || !count || MANY.test(count) || joined === 'for') return plain(rest) && (joined !== 'for' || !MANY.test(count)) && (Boolean(count) || words.some(pictureWord))
  const subject = tokens(rest.split(AROUND)[0])
  return subject.some(pictureWord) || !subject.some((word) => workWord(word) && !personWord(word))
}

/**
 * What the words alone say of a message: 'picture' ("draw me a rocket over a city at night", "an illustration of ..."
 * asked to be made, "make a badge with a mountain"), 'notes' (a diagram, a plan, ideas, anything written as steps, and
 * all that is not asked to be drawn), or 'unsure': something to draw that no list here holds ("draw a quokka", "draw a
 * raid log"). A list of words cannot tell those two apart, so the chat's own agent turn does (exec-chat.mjs
 * PICTURE_CHOICE), in the one call it makes anyway.
 */
export function drawingRead(message) {
  const text = withoutCompounds(drawingRequest(message).describe.replace(/(?:[\s,]+(?:please|pls|plz|thanks|thank you|thx|now|again|here|instead|too|quickly|today))*[\s.!?]*$/i, ''))
  if (text.length < 9 || text.length > MAX_DRAWING_WORDS || /[→\n:;]|->/.test(String(message).trim()) || OURS.test(text)) return 'notes'
  const named = namedPicture(text)
  if (named !== null) return named ? 'picture' : 'notes'
  const [, count = '', thing] = BARE.exec(text) || []
  // capital letters are a name for something at work: "draw a CRM", "draw an API"
  if (!thing || !plain(thing) || /\babout\b/i.test(thing) || /\b(?!UFO|TV|VW|BMX|DJ|USA|NASA)[A-Z]{2,}\b/.test(thing)) return 'notes'
  const [first] = thing.replace(SOME_OF, '').split(AROUND)
  // "a running horse", "a sleeping fox": the doing comes first, and the thing after it
  const phrase = first.trim() || thing.replace(AROUND, ' ').trim().split(AROUND)[0]
  if (nameable(phrase, { one: /^(?:an?|another|one)$/i.test(count), look: thing })) {
    // every word of it is known: never "a chore wheel", "a mad sad glad" (a look, and no thing) or "a ladder of inference"
    const [, of = ''] = /^\s*of\s+(.*)$/i.exec(thing.replace(SOME_OF, '').slice(first.length)) || []
    return [...tokens(phrase), ...tokens(of.split(AROUND)[0])].every(knownWord) ? 'picture' : 'unsure'
  }
  return tokens(phrase).some((word) => eitherWord(word) || unseenWord(word)) ? 'notes' : 'unsure'
}
/** Whether a message asks for a picture beyond doubt: drawn at once, with no agent asked first. */
export const drawingAsk = (message) => drawingRead(message) === 'picture'
/** Whether it may be one: it goes to the slate's own conversation, the only one that can draw it. */
export const mayBeDrawing = (message) => drawingRead(message) !== 'notes'

const SLATE_COLORS = /,?\s*(?:and\s+)?(?:drawn\s+)?(?:in|with|using|to match|matching|match)\s+(?:the|this|our|my)\s+(?:slate|board|canvas|brand|team)(?:'s|’s)?(?:\s+(?:own\s+)?(?:colou?rs?|palette|style|look))?/i
/** What a chat message asks to draw: { describe, slateColors }, the words about the slate's own colors taken out of the picture's. */
export function drawingRequest(message) {
  const text = words(message)
  const slateColors = SLATE_COLORS.test(text)
  return { describe: (slateColors ? text.replace(SLATE_COLORS, '').trim() : text).replace(ONTO, ''), slateColors }
}

const CHANGE = new RegExp(`^${POLITE}(make|change|turn|re-?colou?r|paint|colou?r|give|add|remove|take|replace|swap|draw|redraw|put|use|set|try|lighten|darken|brighten|simplify|now|more|less|fewer|without|with|get rid of|(?:a (?:bit|little)|slightly|much)(?=\\s+(?:\\w+er|more|less)\\b))\\b\\s*(.*)$`, 'i')
// What is done to the note that holds the drawing, or beside it, not to the picture.
const TO_THE_NOTE = /\b(?:bigger|smaller|larger|wider|narrower|taller|shorter|resize|(?:move|align|center|centre) (?:it|this|the (?:note|drawing))|delete|duplicate|copy|connect(?:ed|ion|or)?|lines? (?:to|from|between)|arrows? (?:to|from|between)|notes?|stick(?:y|ies)|labels?|captions?|text|group|ungroup|lock|unlock|border|link|comment|slate|board|canvas|rotate|(?:next to|beside|below|under|above) (?:it|this|the drawing))\b/i
// The picture, or someone or something in it: "on his head", "in the sky", "make it", "give her".
const IN_IT = /\b(?:it|its|him|his|her|hers|them|their|this|that|the)\b|\bin (?:front|back)\b|\b(?:back|fore)ground\b/i
/** Whether a message, with one drawing selected, says how to change it: "make the sky purple". Something new for the slate ("add three risks") is not a change to the picture. */
export function drawingChangeAsk(message) {
  const text = words(message)
  const [, verb, rest = ''] = CHANGE.exec(text) || []
  if (!verb || text.length < 4 || text.length > MAX_DRAWING_WORDS || TO_THE_NOTE.test(text) || /[→:]|->/.test(text)) return false
  if (/^(?:remove|take|delete)\s+(?:it|this|that)(?:\s+(?:away|off|out))?[.!]?$/i.test(text)) return false
  const said = withoutCompounds(rest)
  if (!plain(said)) return false
  if (IN_IT.test(said) || !/^(?:make|add|draw|put|give|paint|turn|change)$/i.test(verb)) return true
  // A thing with nothing said of the picture: only what can be drawn into one ("add a moon"), and never a new picture of its own.
  return /^(?:add|put|give)$/i.test(verb) && !drawingAsk(message) && !tokens(said).some(eitherWord) && (tokens(said).some(pictureWord) || seen(said))
}

/** The drawing a note holds, or null: { svg, title }. An infographic's own pieces carry color tokens; those are not drawings to redraw. */
export function drawingOf(options) {
  const svg = options?.svgContent
  if (typeof svg !== 'string' || !svg || svg.length > MAX_DRAWING_CHARS || !options.artwork || typeof options.artwork !== 'object') return null
  if (options.artwork.tokens && Object.keys(options.artwork.tokens).length) return null
  return { svg, title: /<title>([^<]{1,200})<\/title>/.exec(svg)?.[1]?.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&') || 'Drawing' }
}

/** The one drawing selected, when a message asks to change it: { noteId, svg, title } or null. */
export function selectedDrawing(board, selection) {
  if (selection?.kind !== 'notes' || selection.count !== 1 || selection.ids?.length !== 1) return null
  const found = drawingOf((board?.nodes || []).find((node) => node?.options?.id === selection.ids[0])?.options)
  return found && { noteId: selection.ids[0], ...found }
}

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i
const long = (hex) => (hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex).toLowerCase()
const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
const apart = (a, b) => Math.hypot(...rgb(a).map((n, i) => n - rgb(b)[i]))
const lively = (hex) => { const c = rgb(hex); return Math.max(...c) - Math.min(...c) }

/**
 * The slate's own colors, to draw in: what its notes and lines are painted with, the most used first, near repeats
 * dropped. Colors with some life in them come before greys. [] on a slate with none of its own to give.
 *   nodes: v1 notes ({ options }); style: an extra list to put first (a brand, a presentation style)
 */
export function slatePalette(nodes, { style = [], limit = 6 } = {}) {
  const uses = new Map()
  const count = (value, weight) => {
    if (typeof value !== 'string' || !HEX.test(value.trim())) return
    const hex = long(value.trim())
    uses.set(hex, (uses.get(hex) || 0) + weight)
  }
  for (const { options: o } of (nodes || []).filter((node) => node?.options && !node.options.isComment)) {
    count(o.backgroundColor, 3)
    count(o.lineColor, 1)
    if (Number(o.borderWidth) > 0) count(o.borderColor, 1)
    if (o.text) count(o.foregroundColor, 1)
  }
  const ranked = [...uses].sort((a, b) => b[1] - a[1]).map(([hex]) => hex)
  const picked = []
  for (const hex of [...style.filter((c) => typeof c === 'string' && HEX.test(c)).map(long), ...ranked.filter((c) => lively(c) >= 24), ...ranked.filter((c) => lively(c) < 24)])
    if (picked.length < limit && picked.every((other) => apart(other, hex) > 28)) picked.push(hex)
  // greys alone say nothing about how the slate looks
  return picked.some((hex) => lively(hex) >= 24) ? picked : []
}

// how a message is read, for the parts of the page that are there for everybody (drawings-here.mjs)
holdParts({ drawingRead })

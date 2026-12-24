// What a sentence asks for, when a design is there to draw for: the kind of art, the words that must be real text, and
// whether it means a drawing the person has already. Pure.
import { drawingRequest } from '../drawings.mjs'

const clean = (message) => String(message ?? '').replace(/\s+/g, ' ').trim()
const QUOTED = /^["“]([^"”]{1,80})["”]/
const SAYS = /[,\s]*\b(?:that\s+(?:says|reads)|which\s+(?:says|reads)|saying|reading|with\s+the\s+(?:words?|text|title|headline|caption|phrase))\s*:?\s*/gi

/** Words the design should say, taken out of what is drawn: 'a market at night that says "Night market"' → { describe: 'a market at night', words: 'Night market' } */
export function wordsApart(message) {
  const text = clean(message)
  const found = [...text.matchAll(SAYS)]
  for (const says of found) {
    const rest = text.slice(says.index + says[0].length)
    const quoted = QUOTED.exec(rest)
    if (quoted) return { describe: clean(`${text.slice(0, says.index)} ${rest.slice(quoted[0].length)}`).replace(/\s+([.,!?])/g, '$1'), words: quoted[1].trim() }
  }
  // unquoted, only what ends the sentence can be told from the picture; "a fox reading a book" says nothing
  const says = found.filter((one) => !/^[,\s]*reading/i.test(one[0])).at(-1)
  const plain = says ? text.slice(says.index + says[0].length).replace(/[.!?]+$/, '').trim() : ''
  if (!plain || says.index < 3 || plain.length > 60 || /,/.test(plain)) return { describe: text, words: null }
  return { describe: text.slice(0, says.index).trim(), words: plain }
}

const KINDS = [
  ['pattern', /\b(?:(?:seamless|repeating|tileable|repeat)\s+)?(?:patterns?|wallpaper|wrapping paper)\b/i],
  ['border', /\b(?:borders?|(?:picture |photo |decorative |floral |leafy |fancy )frames?)\b/i],
  ['icons', /\b(?:icon set|set of (?:six |6 |matching )?icons|(?:six|6) (?:matching )?icons)\b/i],
  ['logo', /\b(?:logo(?: mark)?s?|logomark|emblem)\b/i],
  ['sticker', /\bstickers?\b/i],
  ['scene', /\b(?:scenes?|backgrounds?|backdrops?|landscapes?)\b/i],
]
const MAKE = /^(?:(?:hey|ok|okay|please|pls|now|and|so|just)[,\s]+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?)?(?:draw|sketch|illustrate|paint|doodle|make|create|design|generate|add|put|give|i (?:want|need)|i(?:'|’)?d like)\b/i
// Kinds of a thing on a slate that are no picture: "add a border to this note", "make a pattern library", "add a background color".
const NOT_ART = /\b(?:border|frame)\s+(?:colou?r|width|style|radius|(?:to|around|on) (?:it\b|(?:this|the|these|all|my|our|every|each) (?:notes?|box|shape|text|photos?|pictures?|images?|logo)))|\bbackground\s+(?:colou?r|to)\b|\b(?:design|usage|behaviou?r|architecture|traffic) patterns?\b|\bpattern library\b|\b(?:remove|delete|hide)\b/i

const DRAWS = /^(?:(?:hey|ok|okay|please|pls|now|and|so|just)[,\s]+)*(?:(?:can|could|would|will) you\s+(?:please\s+)?)?(?:draw|sketch|illustrate|paint|doodle)\s+\S/i
// What is made of words or lines, whatever verb asks for it.
const WRITTEN = /\b(?:diagrams?|flow ?charts?|charts?|graphs?|tables?|timelines?|time lines?|mind ?maps?|maps? of (?:our|the|my) (?:process|system|team|users?|customers?)|lists?|boards?|plans?|roadmaps?|process(?:es)?|workflows?|matrix|matrices|quadrants?|gantt|kanban|org charts?|notes?|cards?|lines?|arrows?|connectors?|steps?|agendas?|logs?|architecture|wireframes?)\b/i
// "Draw attention to the headline", "paint the background navy": the words of drawing, with nothing to draw.
const NOT_DRAWN = /\b(?:draw|paint)\s+(?:more\s+)?(?:attention|focus|(?:the\s+)?eyes?\s+(?:to|toward)|(?:people|visitors|customers|traffic)\s+(?:to|toward|in|into)|a conclusion|inspiration)\b|\bpaint\s+(?:the|this|that|these|those|it|them|my|our|all|every|each)\b(?:\s+\S+){0,3}\s+(?:(?:dark|light|pale|deep|bright)\s+)?(?:white|black|gr[ae]y|red|orange|yellow|green|teal|blue|navy|purple|violet|pink|brown|beige|cream|gold|#[0-9a-f]{3,8})[.!]*$/i
// "Make the logo bigger", "put the title below the logo", "make it darker with a border": something here is changed or
// placed, and nothing new is asked for. Read from what stands between the verb and the kind.
const HERE = /\b(?:the|this|that|these|those|my|our|your|its|it|their)\b|\b(?:above|below|over|under|on|onto|in|into|for|to|of|with|without|behind|beside|around|near|from|at|as)\b|\band (?:an?|some)\b|\b(?:bigger|smaller|larger|darker|lighter|brighter|thicker|thinner|wider|narrower|taller|shorter|softer|bolder)\b/i
// "Make the background a beach at dusk scene": the page's background becomes a new picture.
const BACKGROUND_TO = /^\s*(?:the|this|our|my)\s+(?:page(?:['’]s)?\s+)?background\s+(?:into\s+)?(?=an?\s)/i
// What may follow a kind that is itself the thing made; "a landscape flyer", "a logo slot" and "sticker notes" are not art.
const THEN = /^\s*(?:$|[.,;:!?("“]|(?:of|with|for|in|on|at|to|from|by|behind|around|along|across|over|under|beside|above|below|between|that|which|where|showing|featuring|using|like|as|and|or|here|please|saying|reading|made|based|inspired|full|art|artwork|designs?|drawings?|pictures?|illustrations?|images?|scenes?|marks?|ideas?|sets?|packs?|sheets?)\b)/i
// A background of a color alone is a color, not a picture.
const COLOR_ONLY = /^\s*(?:(?:an?|some|me|us|plain|solid|flat|simple|soft|light|dark|pale|deep|bright|warm|cool|gradient|transparent|white|black|gr[ae]y|red|orange|yellow|green|teal|blue|navy|purple|violet|pink|brown|beige|cream|gold|colou?red|new|different|#[0-9a-f]{3,8})\s+)*$/i

/** The kind of art a request to make something names, or null. */
export function kindAsked(message) {
  const text = clean(message)
  const verb = MAKE.exec(text)
  if (!verb || NOT_ART.test(text) || NOT_DRAWN.test(text)) return null
  const rest = text.slice(verb[0].length).replace(BACKGROUND_TO, ' ')
  const draws = DRAWS.test(text)
  for (const [kind, words] of KINDS) {
    const found = words.exec(rest)
    if (!found) continue
    const before = rest.slice(0, found.index)
    const after = rest.slice(found.index + found[0].length)
    // "draw our cat as a sticker" makes a picture whatever it names; "draw a flow chart on a blue background" does not
    if (draws ? WRITTEN.test(before) : HERE.test(before) || !THEN.test(after)) continue
    if (/^background/i.test(found[0]) && COLOR_ONLY.test(before) && /\b(?!(?:an?|some|me|us|new|different|simple)\b)[\w#]+/i.test(before)) continue
    return kind
  }
  return null
}

/**
 * "Draw a market at dusk": a request to draw where a design is waiting for a picture. Elsewhere "market" may be a team's
 * (drawings.mjs drawingRead); beside a design it is for the agent to say, and with a picture slot selected it is a picture.
 */
export const drawsSomething = (message) => DRAWS.test(clean(message)) && !NOT_DRAWN.test(clean(message)) && !WRITTEN.test(wordsApart(message).describe)

// "use my fox drawing", "put my drawing of a fox here", "add the fox I drew".
const MINE = [
  /^(?:please\s+)?(?:use|put|add|place|bring(?: in)?|insert|reuse|drop)\s+(?:in\s+)?(?:my|our)\s+(.{2,60}?)\s+(?:drawing|picture|sticker|pattern|scene|border|logo|art|illustration)s?\b/i,
  /^(?:please\s+)?(?:use|put|add|place|bring(?: in)?|insert|reuse|drop)\s+(?:in\s+)?(?:my|our)\s+(?:drawing|picture|sticker|pattern|scene|border|logo|art|illustration)s?\s+(?:of|with)\s+(?:an?\s+|the\s+)?(.{2,60}?)(?:\s+(?:here|again|on|in|to|into)\b.*)?[.!?]*$/i,
  /^(?:please\s+)?(?:use|put|add|place|bring(?: in)?|insert|reuse|drop)\s+(?:in\s+)?(?:the|that)\s+(.{2,60}?)\s+(?:i|we)\s+(?:drew|made)\b/i,
]
/** The words that find a drawing the person has, when a message asks for one of theirs; else null. */
export function ownDrawingAsked(message) {
  const text = clean(message)
  for (const ask of MINE) {
    const found = ask.exec(text)?.[1]?.trim()
    if (found) return found
  }
  return null
}

// "rename my fox drawing to Den": what a message asks of the drawings the person keeps, never of the slate.
const KEPT = [
  ['list', /^(?:please\s+)?(?:show|list)\s+(?:me\s+)?(?:all\s+)?my drawings[.!?]*$|^(?:what|which) drawings do i have\b/i],
  ['rename', /^(?:please\s+)?rename my (?<q>.{2,60}?) drawing (?:to|as) ["“]?(?<title>[^"”]{1,60}?)["”]?[.!]*$/i],
  ['share', /^(?:please\s+)?share my (?<q>.{2,60}?) drawing with (?:my|our|the) team[.!]*$/i],
  ['unshare', /^(?:please\s+)?(?:stop sharing|unshare) my (?<q>.{2,60}?) drawing(?: with (?:my|our|the) team)?[.!]*$/i],
  ['remove', /^(?:please\s+)?(?:remove|delete|take) my (?<q>.{2,60}?) drawing (?:from|out of) my drawings[.!]*$/i],
  ['restore', /^(?:please\s+)?(?:bring back|restore) my (?<q>.{2,60}?) drawing[.!]*$/i],
]
/** → { does, q?, title? } or null */
export function keptAsked(message) {
  const text = clean(message)
  for (const [does, words] of KEPT) {
    const found = words.exec(text)
    if (found) return { does, ...found.groups }
  }
  return null
}

const RECOLOR = /^(?:please\s+)?(?:recolou?r|repaint|update|make|match)\s+(?:all\s+)?(?:(?:the|my|our|its|these|this design['’]s)\s+)?(?:drawings?|art|illustrations?|pictures?)\s+(?:to\s+)?(?:(?:match|fit|wear|use|in|with)\s+)?(?:(?:the|this|our|its)\s+)?(?:design|look|brand|page)(?:['’]s)?(?:\s+(?:new\s+)?colou?rs?)?[.!]*$/i
/** "Recolor the drawings to match the design": the colors the design has now, with no agent asked. */
export const recolorAsked = (message) => RECOLOR.test(clean(message))

/** Everything a request for art says: { describe, kind, words, slateColors }. kind: one chosen by hand, which the words never overrule. */
export function artRequest(message, { kind = null } = {}) {
  const asked = drawingRequest(message)
  const { describe, words } = wordsApart(asked.describe)
  return { describe, words, slateColors: asked.slateColors, kind: kind ?? kindAsked(message) }
}

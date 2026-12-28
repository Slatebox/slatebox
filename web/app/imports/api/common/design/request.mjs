// A design a person asks for: a post, a flyer, an invitation, a menu, a card, a badge. It is drawn on the slate as notes on a
// page of its own size, with their own words on it (server/exec/design-draft.mjs).
//
// Whether something is a design is the agent's to say, not this file's: on /new its plan names the design
// (start-interview.mjs readPlan `design`), and in Ask Slatebox its answer does (exec-chat.mjs). One thing is settled here,
// so that a person need not wait for the agent: a first message that is plainly and only a design (plainDesign).
//
//   plainDesign(text)     the design a first message asks for and nothing else ("make me a flyer for our bake sale"), or null
//   opensDesign(text)     whether a message opens by asking for one, for the talk no agent can answer
//   designNamed(text)     whether their words name a design: no site is guessed from the names on it
//   designOf(labels)      the design an agent's answer names ("flyer", or ["flyer", "poster"])
//   designSpec(turns, design)  its page (their size, else the kind's), the colors, quoted words and dates they gave
//   designBrief(turns)    what Ask Slatebox is asked to draw: the kind, then everything they said, in order
//   briefTurns(message)   those words again, out of such a brief
//
// Pure: no Meteor, no engine, and small, since the start page reads it in the browser.
import { WORDS_MAX, MESSAGE_MAX, fitsWords } from '../words-limit.mjs'

const IN = 96 // canvas units to an inch, as the printable sheet has it; a pixel is one unit
const page = (width, height, said) => Object.freeze({ width, height, said })
const PAGES = Object.freeze({
  portrait: page(1080, 1350, '1080 x 1350 px'),
  square: page(1080, 1080, '1080 x 1080 px'),
  story: page(1080, 1920, '1080 x 1920 px'),
  wide: page(1920, 1080, '1920 x 1080 px'),
  letter: page(816, 1056, '8.5 x 11 inches'),
  a3: page(1123, 1587, 'A3'), a4: page(794, 1123, 'A4'), a5: page(559, 794, 'A5'), a6: page(397, 559, 'A6'),
  card: page(5 * IN, 7 * IN, '5 x 7 inches'),
  small: page(3.5 * IN, 2 * IN, '3.5 x 2 inches'),
  badge: page(4 * IN, 3 * IN, '4 x 3 inches'),
  photo: page(8 * IN, 8 * IN, '8 x 8 inches'),
  strip: page(2 * IN, 6 * IN, '2 x 6 inches'),
  postcard: page(6 * IN, 4 * IN, '6 x 4 inches'),
  label: page(3 * IN, 2 * IN, '3 x 2 inches'),
  ticket: page(5.5 * IN, 2 * IN, '5.5 x 2 inches'),
  banner: page(1920, 640, '1920 x 640 px'),
  hanger: page(4.25 * IN, 11 * IN, '4.25 x 11 inches'),
  booklet: page(5.5 * IN, 8.5 * IN, '5.5 x 8.5 inches'),
  sticker: page(3 * IN, 3 * IN, '3 x 3 inches'),
})

/** The kinds, with the page each has when they give no size. The agent names one by its label. */
export const DESIGNS = Object.freeze([
  { id: 'story', label: 'story', page: 'story' },
  { id: 'business-card', label: 'business card', page: 'small' },
  { id: 'badge', label: 'badge', page: 'badge' },
  { id: 'place-card', label: 'place card', page: 'small' },
  { id: 'postcard', label: 'postcard', page: 'postcard' },
  { id: 'gift-card', label: 'gift certificate', page: 'ticket' },
  { id: 'certificate', label: 'certificate', page: 'wide-letter' },
  { id: 'invitation', label: 'invitation', page: 'card' },
  { id: 'menu', label: 'menu', page: 'letter' },
  { id: 'photo-page', label: 'photo book page', page: 'photo' },
  { id: 'cover', label: 'cover', page: 'photo' },
  { id: 'bookmark', label: 'bookmark', page: 'strip' },
  { id: 'ticket', label: 'ticket', page: 'ticket' },
  { id: 'label', label: 'label', page: 'label' },
  { id: 'thumbnail', label: 'thumbnail', page: 'wide' },
  { id: 'banner', label: 'banner', page: 'banner' },
  { id: 'flyer', label: 'flyer', page: 'letter' },
  { id: 'poster', label: 'poster', page: 'letter' },
  { id: 'sign', label: 'sign', page: 'letter' },
  { id: 'door-hanger', label: 'door hanger', page: 'hanger' },
  { id: 'program', label: 'program', page: 'booklet' },
  { id: 'announcement', label: 'announcement', page: 'card' },
  { id: 'sticker', label: 'sticker', page: 'sticker' },
  { id: 'shirt', label: 't-shirt design', page: 'portrait' },
  { id: 'logo', label: 'logo', page: 'square' },
  { id: 'ad', label: 'ad', page: 'portrait' },
  { id: 'card', label: 'card', page: 'card' },
  { id: 'post', label: 'post', page: 'portrait' },
])
export const DESIGN_LABELS = Object.freeze([...DESIGNS.map((kind) => kind.label), 'design'])
const BY_ID = Object.freeze(Object.fromEntries(DESIGNS.map((kind) => [kind.id, kind])))
const BY_LABEL = Object.freeze(Object.fromEntries(DESIGNS.map((kind) => [kind.label, kind])))
const usualPage = (kind) => (kind.page === 'wide-letter' ? page(11 * IN, 8.5 * IN, '11 x 8.5 inches') : PAGES[kind.page])

/** The kinds and their pages as the agent reads them: "816 x 1056 (8.5 x 11 inches): menu, flyer, poster, sign". */
export const pageLines = () => {
  const by = new Map()
  for (const kind of DESIGNS) { const { width, height, said } = usualPage(kind), size = `${width} x ${height}${said.endsWith('px') ? '' : ` (${said})`}`; by.set(size, [...(by.get(size) ?? []), kind.label]) }
  return [...by].map(([size, labels]) => `${size}: ${labels.join(', ')}`).join('; ')
}

/** The design an answer names, by label or a list of them (at most four): { id, label, also? }, or null when it names none. */
export function designOf(named) {
  const labels = [...new Set((Array.isArray(named) ? named : [named]).filter((label) => typeof label === 'string').map((label) => label.trim().toLowerCase()).filter((label) => label && !/^(?:no|none|null|false)$/.test(label)))].slice(0, 4)
  const [first, ...also] = labels.map((label) => { const { id, label: name } = BY_LABEL[label] ?? { id: 'post', label: 'design' }; return { id, label: name } })
  return first ? { ...first, ...(also.length && { also }) } : null
}

// ---- a first message that is plainly a design -------------------------------------------------------------------------

// The one shape settled without the agent: an opening, a design's name, one short subject ("for our church bake sale"), and
// after it nothing but dates, times, prices and a street address. It is a closed shape, not a reading: anything else in the
// message, whatever it says, sends it to the agent, which costs a few seconds.
const PLAIN = Object.freeze([
  ['flyer', 'fl[iy]er|leaflet'], ['invitation', '(?:(?:birthday|wedding|party|graduation) )?invitation'], ['card', '(?:birthday|thank[ -]you|christmas|anniversary|get[ -]well) card'],
  ['logo', 'logo'], ['business-card', 'business card'], ['postcard', 'postcard'], ['gift-card', 'gift certificate'], ['door-hanger', 'door hanger'], ['sign', '(?:yard|shop) sign'], ['post', '(?:instagram|facebook|linkedin) post'],
])
const LEAD = '(?:(?:please )?(?:(?:can|could) you )?(?:please )?(?:make|create|design|draw)(?: me| us)? |(?:i|we) (?:need|want) |i[\'’]?d like )?(?:an? )?'
const DAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)days?'
const MONTH = '(?:jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|aug(?:ust)?|sept(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
// a subject is nouns: a small word in it, a day or a month starts another part of the sentence
const NOUN = `(?!(?:an?|the|my|our|and|or|but|then|to|by|due|with|that|who|when|if|is|are|it|we|you|i|he|she|they|in|on|at|of|from|as|not|no|how|what|${DAY}|${MONTH})(?![\\p{L}'’-]))\\p{L}[\\p{L}'’-]*`
const CLOCK = '\\d{1,2}(?::\\d{2})?(?: ?[ap]m)?'
const FACT = [
  `(?:(?:on|this|next|every) )?${DAY}`, `(?:on )?(?:${MONTH} \\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)? ${MONTH})(?:,? 20\\d{2})?`,
  `(?:(?:at|from) )?${CLOCK} ?(?:-|–|to|until) ?(?:${CLOCK}|noon|midnight)`, `at ${CLOCK}`, '\\d{1,2}(?::\\d{2}| ?[ap]m|:\\d{2} ?[ap]m)', '(?:at )?(?:noon|midnight)',
  '(?:for )?free', `[$€£]\\d+(?:[.,]\\d{2})?(?: each| (?:an?|per) ${NOUN})?`, `(?:at )?\\d{1,5} (?:${NOUN} ){1,3}(?:st|street|ave|avenue|rd|road|ln|lane|dr|drive|blvd)\\.?`,
].join('|')
const OPENS = `^${LEAD}(?:${PLAIN.map(([, name], i) => `(?<k${i}>${name})`).join('|')})(?![\\p{L}'’-])`
const PLAINLY = new RegExp(`${OPENS} for (?:my|our|an?|the) ${NOUN}(?: ${NOUN}){0,2}(?:(?:, ?| )(?:${FACT}))*[.!]?$`, 'iu')

// what follows a design's name when it is the thing itself: its subject or nothing, never a noun ("a flyer drop schedule")
const ITSELF = '(?=\\s*(?:$|[.,;:!?(\\n])|\\s+(?:for|of|with|on|in|at|to|from|about|that|saying|says|showing|announcing|and)(?!\\p{L}))'
/** Whether words open by asking for a design: with no agent to ask, they never get a board of tasks. */
export const opensDesign = (text) => new RegExp(OPENS + ITSELF, 'iu').test(String(text ?? '').trim())
/** The design a talk's first message plainly asks for and nothing else: { id, label } | null, and then the agent says. */
export function plainDesign(text) {
  const match = PLAINLY.exec(String(text ?? '').trim().slice(0, 301).replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' '))
  if (!match || String(text).trim().length > 300) return null
  const [id] = PLAIN[Object.keys(match.groups).findIndex((key) => match.groups[key] !== undefined)]
  return { id, label: BY_ID[id].label }
}

// A design's name in what comes before their list ("jar labels for my honey, wildflower, 12 oz"), with no longer name around
// it ("flyer tasks: ..."), or asked of the agent anywhere ("can you make a flyer?"): the names on a design are not brands
// whose site to look for (interview-core.mjs).
const NAMED = /(?<![\p{L}-])(?:(?:fl[iy]er|leaflet|brochure|poster|invitation|menu(?: board)?|price list|badge|name tag|label|sticker|banner|logo|bookmark|postcard|business card|ad|ticket)s?|invite|(?:[\p{L}'’-]+ )card|post|sign|certificate|(?:book|cook|album) ?cover|thumbnail|door hanger|announcement|(?:instagram|insta|\d+ ?x ?\d+) story|(?:wedding|ceremony|concert|play|church) program(?:me)?)(?=\s*$|\s+(?:for|of|with|on|in|at|to|from|about|that|saying|says|showing|announcing|and)(?!\p{L}))/iu
const NAMED_ELSEWHERE = /(?<!\p{L})(?:הזמנה|פלאייר|פלייר|כרזה|פוסטר|תפריט|دعوة|ملصق|قائمة (?:ال)?طعام)(?!\p{L})|邀请函|邀請函|招待状|초대장|メニュー|菜单|菜單|메뉴|海报|海報|ポスター|포스터|(?<!\p{L})(?:приглашени|меню|афиш|листовк|speisekarte|einladung|flugblatt|plakat|cartaz|cartel(?!\p{L})|affiche|volante|folleto|panfleto|ulotk|zaproszeni|invitaci|convite|invito|volantin|faire-part)/iu
const ASKED = new RegExp(`\\b(?:can|could) (?:you|u) (?:please )?(?:make|create|design|draw|do)(?: me| us)? (?:an? )?(?:${DESIGN_LABELS.join('|')})\\b`, 'i')
/** Whether their words name a design. */
export function designNamed(text) {
  const words = String(text ?? '').slice(0, 2000), head = words.split(/[,，、:：.\n]/)[0]
  return NAMED.test(head) || NAMED_ELSEWHERE.test(head) || ASKED.test(words)
}

// ---- what they gave to put on it -------------------------------------------------------------------------------------

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/

const NUMBER = '(\\d{1,4}(?:[.,]\\d{1,2})?)'
const UNITS = 'in(?:ch(?:es)?)?\\b|["”″]|f(?:t|oot|eet)\\b|[\'’′]|cm\\b|mm\\b|m\\b|px\\b|pixels?\\b'
const SIZE = new RegExp(`(?<![\\d.$€£])${NUMBER}\\s*(${UNITS})?\\s*(?:x|×|by|\\*)\\s*${NUMBER}(?!\\d)(?:\\s*(${UNITS}))?`, 'giu')
// Sizes people write with no unit; any other bare "2 x 1" is an offer, not a page ("tacos 2x1").
const BARE = new Set(['3.5x2', '2x3.5', '4x3', '3x4', '4x6', '6x4', '5x7', '7x5', '5x5', '6x9', '9x6', '8x8', '8x10', '10x8', '8.5x11', '11x8.5', '8.5x14', '11x14', '11x17', '17x11', '12x12', '12x18', '18x12', '18x24', '24x18', '24x36', '36x24', '16x20', '20x16', '5.5x8.5'])
const UNIT = { in: IN, ft: 12 * IN, m: IN / 0.0254, cm: IN / 2.54, mm: IN / 25.4, px: 1 }
const unitOf = (said) => (!said ? null : /^(?:in|["”″])/i.test(said) ? 'in' : /^(?:f|['’′])/i.test(said) ? 'ft' : /^cm/i.test(said) ? 'cm' : /^mm/i.test(said) ? 'mm' : /^m/i.test(said) ? 'm' : 'px')
const UNIT_SAID = { in: 'inches', ft: 'feet', m: 'meters' }
const MOST = 4800
const LEAST = 120
// What a shape or a size word stands beside when it is the page's: the design, "format", or nothing more. "square post",
// "in landscape", "5 x 7, simple"; never "Town Square", "my landscape business", "a 5x5 tournament" or "prints, 4x6 for $1".
const PIECE = '(?:posts?|stor(?:y|ies)|flyers?|fliers?|posters?|invit\\w+|menus?|cards?|badges?|labels?|signs?|banners?|stickers?|tickets?|certificates?|covers?|pages?|photos?|images?|pictures?|graphics?|ads?|logos?|programs?|postcards?|handouts?|leaflets?|brochures?|bookmarks?|infographics?|thumbnails?|volantes?|carte[ls]\\w*|affiches?|plakate?|instagram|facebook|linkedin|social|format|shape|size|orientation|mode|layout|version|paper|ratio)'
const OF_THE_PAGE = `(?=\\s*(?:$|[.,;:!?)\\]–—\\n]|[- ]?(?:a[3-6]|letter|tabloid|${PIECE})\\b|(?:for|with|in|on|and|please|pls|that|to|of|at|about)\\b(?!\\s*[$€£\\d])))`
const SHAPE = OF_THE_PAGE.replace('for|with|in|on|and|please|pls|that|to|of|at|about', 'for|with|please|pls')
const FLAT = new RegExp(`(?<![\\p{L}-])(?:landscape|horizontal(?:ly)?|sideways|querformat|apaisad[oa]|paysage|orizzontale|liggend)${SHAPE}|(?<![\\p{L}-])wide(?=[- ]${PIECE}\\b)`, 'iu')
const TALL = new RegExp(`(?<![\\p{L}-])(?:vertical(?:ly)?|hochformat|staand|portrait(?=\\s*(?:format|orientation|mode|layout|[.,;]|$)))${SHAPE}|(?<![\\p{L}-])tall(?=[- ]${PIECE}\\b)`, 'iu')
const SQUARE = new RegExp(`(?<!\\p{L})(?<!\\b(?:the|town|city|market|main|public|per|village|central|old|times|union|\\d+) )squared?${SHAPE}|(?<!\\p{L})(?:cuadrad[oa]|quadrad[oa]|quadratisch\\p{L}*|carrée?|quadrat[oa]|vierkante?)(?!\\p{L})|正方形`, 'iu')
// "Herald Square" is a place
const squareAsked = (words) => { const match = SQUARE.exec(words); return Boolean(match) && !(/^S/.test(match[0]) && /\p{Lu}[\p{L}'’.-]*\s+$/u.test(words.slice(0, match.index))) }
const RATIO = (w, h) => new RegExp(`(?<![\\d:.])${w} ?: ?${h}${OF_THE_PAGE}`, 'i')
const NINE16 = RATIO(9, 16), SIXTEEN9 = RATIO(16, 9), FOUR5 = RATIO(4, 5), ONE1 = RATIO(1, 1)
const AFTER_PIECE = new RegExp(`\\b${PIECE},?\\s*$`, 'i')
const IS_THE_PAGE = new RegExp(`^${OF_THE_PAGE}`, 'iu')

/** Which way round they want it: 'wide', 'tall' or null. */
export const turnAsked = (text) => (FLAT.test(String(text ?? '')) ? 'wide' : TALL.test(String(text ?? '')) ? 'tall' : null)
const turned = (p, way) => ((way === 'wide' && p.width < p.height) || (way === 'tall' && p.width > p.height) ? { width: p.height, height: p.width, said: `${p.said}, ${way}` } : { width: p.width, height: p.height, said: p.said })

// The size they gave in numbers. Two of them are goods on sale ("photo prints, 4x6 for $1, 8x10 for $5"), not a page.
function numbersAsked(words) {
  const sizes = [...words.matchAll(SIZE)].flatMap((match) => {
    const w = Number(match[1].replace(',', '.')), h = Number(match[3].replace(',', '.'))
    const after = words.slice(match.index + match[0].length)
    const given = unitOf(match[4]) ?? unitOf(match[2]) ?? (w >= 200 && h >= 200 ? 'px' : null)
    const unit = given ?? (BARE.has(`${w}x${h}`) && (IS_THE_PAGE.test(after) || AFTER_PIECE.test(words.slice(0, match.index))) ? 'in' : null)
    if (!unit || !(w > 0 && h > 0) || /^\s*(?:photo |canvas |framed )?(?:prints?|rugs?|frames?|rooms?|sheds?|booths?|tents?|tables?|canvas(?:es)?)\b/i.test(after)) return []
    return [{ w, h, unit }]
  })
  const [first] = sizes
  if (!first || sizes.some(({ w, h }) => w !== first.w || h !== first.h)) return null
  let [width, height] = [first.w * UNIT[first.unit], first.h * UNIT[first.unit]]
  const k = Math.min(1, MOST / Math.max(width, height)) * Math.max(1, LEAST / Math.min(width, height))
  ;[width, height] = [Math.round(width * k), Math.round(height * k)]
  return Math.max(width, height) <= MOST + 200 ? { width, height, said: `${first.w} x ${first.h} ${UNIT_SAID[first.unit] ?? first.unit}` } : null
}

// "cover for my presentation", "a title slide", "deck cover": as wide as the screen it is shown on
const SLIDE = /\b(?:title|opening|cover|first|closing) slides?\b(?! ?shows?\b)|\b(?:presentation|keynote|slide ?show|slides?|(?:pitch|slide|sales) deck|deck)(?:'s)? cover\b|\bcovers? (?:slide |page |image )?(?:for|of|to) (?:(?:my|our|the|a|an|this|his|her|their) )?(?:[\p{L}-]+ ){0,2}(?:presentation|keynote|slides?|slide ?show|deck|talk)\b/iu
// ... and not for another piece ("a flyer for my presentation"), but for one that only says what the presentation is about ("cover for my
// presentation about menus"); nor where the cover is what one pays at a door ("$10 cover for the rooftop deck")
const OTHER_PIECE = /\b(?:flyers?|fliers?|posters?|invit(?:ation|e)s?|(?:post)?cards?|menus?|posts?)\b/i
const ITS_COVER = /\bcovers? (?:slide |page |image )?(?:for|of|to) (?:my|our|the|a|this) (?:[\p{L}-]+ ){0,2}(?:presentation|keynote)\b/iu
const AT_THE_DOOR = /(?:[$€£] ?\d[\d.,]*|\d[\d.,]* ?(?:[$€£]|dollars?|bucks?|euros?|pounds?)|\bno) covers?\b|\bcover charge\b|\b(?:rooftop|roof|pool|sun|back|wooden) deck\b/i
function slideAsked(words) {
  const at = words.search(SLIDE), plainly = words.search(ITS_COVER)
  return at >= 0 && !AT_THE_DOOR.test(words) && !OTHER_PIECE.test(plainly >= 0 ? words.slice(0, plainly) : words)
}
/** The page size they gave in numbers or by name, or null. → { width, height, said } in canvas units */
export function sizeAsked(text) {
  const words = String(text ?? '')
  const numbers = numbersAsked(words)
  if (numbers) return numbers
  const named = /(?<!\baudi )\b(?:din[ -]?)?a([3-6])\b(?! team| level| students?| wagyu)/i.exec(words)
  const turn = (p) => turned(p, turnAsked(words))
  if (named) return turn(PAGES[`a${named[1]}`])
  if (/\b(?:us )?letter[ -]?size[d]?\b|\bletter (?:page|paper)\b/i.test(words)) return turn(PAGES.letter)
  if (/\btabloid(?:[ -]?size[d]?)?\b(?! (?:news|press|story|stories|headline))/i.test(words)) return turn(page(11 * IN, 17 * IN, '11 x 17 inches'))
  if (/\bhalf[ -](?:page|sheet|letter)\b/i.test(words)) return turn(page(5.5 * IN, 8.5 * IN, '5.5 x 8.5 inches'))
  if (NINE16.test(words) || /\bstory[ -](?:size|format|shape)d?\b|\b(?:instagram|insta|ig|facebook|whatsapp|snapchat|tiktok) stor(?:y|ies)\b/i.test(words)) return { ...PAGES.story }
  if (SIXTEEN9.test(words) || /\bwidescreen\b/i.test(words)) return { ...PAGES.wide }
  if (FOUR5.test(words)) return { ...PAGES.portrait }
  if (slideAsked(words) && !squareAsked(words) && !ONE1.test(words)) return { ...PAGES.wide }
  if (ONE1.test(words) || squareAsked(words)) return { ...PAGES.square }
  return null
}

/** The infographic frame (infographics/contract.mjs) nearest the shape they gave, or null: a story, a wide page, a printed one. */
export function frameAsked(text) {
  const size = sizeAsked(text) ?? (turnAsked(text) === 'wide' ? PAGES.wide : null)
  if (!size) return null
  const ratio = size.width / size.height
  return [['story', 9 / 16], ['wide', 16 / 9], ['a4', 210 / 297]].find(([, shape]) => Math.abs(ratio / shape - 1) <= 0.1)?.[0] ?? null
}

const COLORS = Object.freeze({
  red: '#c8372d', crimson: '#b3202c', maroon: '#6d1f2b', burgundy: '#6b1f33', pink: '#e98bab', 'hot pink': '#e8398d', rose: '#d9778d', coral: '#f0745c', peach: '#f6b48f', orange: '#ec7a1c', terracotta: '#c4643f', amber: '#eda31d', yellow: '#f5cf2f', mustard: '#d6a21e', gold: '#c39a3a', golden: '#c39a3a',
  green: '#2f7d4f', 'dark green': '#1f3d2b', 'forest green': '#23492f', 'sage green': '#9caf88', sage: '#9caf88', olive: '#7a7d3a', mint: '#a9dcc3', lime: '#a4cf3a', emerald: '#1c8a5c', teal: '#157a7c', turquoise: '#2bb3a8', aqua: '#5cc6cf',
  blue: '#2b62b8', 'light blue': '#a9cdec', 'baby blue': '#b7d6ee', 'sky blue': '#7dbde8', 'dark blue': '#17325c', 'royal blue': '#2a4fbf', navy: '#14264a', 'navy blue': '#14264a', purple: '#6d3fa0', violet: '#7a4fc0', lavender: '#b9a6dc', lilac: '#c4aede', plum: '#6b2f5b', magenta: '#c4318b',
  brown: '#6f4a2f', chocolate: '#4b2e1f', tan: '#cfae86', beige: '#e8dcc5', cream: '#f7efdc', ivory: '#fbf7ea', white: '#ffffff', black: '#141414', gray: '#7d828a', grey: '#7d828a', charcoal: '#33383f', silver: '#b9bec5',
  rojo: '#c8372d', azul: '#2b62b8', verde: '#2f7d4f', amarillo: '#f5cf2f', amarelo: '#f5cf2f', giallo: '#f5cf2f', negro: '#141414', preto: '#141414', nero: '#141414', blanco: '#ffffff', branco: '#ffffff', bianco: '#ffffff', naranja: '#ec7a1c', laranja: '#ec7a1c', rosa: '#e98bab', morado: '#6d3fa0', roxo: '#6d3fa0', dorado: '#c39a3a', dourado: '#c39a3a',
  rouge: '#c8372d', bleu: '#2b62b8', vert: '#2f7d4f', jaune: '#f5cf2f', noir: '#141414', blanc: '#ffffff', rot: '#c8372d', blau: '#2b62b8', grün: '#2f7d4f', gelb: '#f5cf2f', schwarz: '#141414', weiß: '#ffffff', weiss: '#ffffff', rood: '#c8372d', blauw: '#2b62b8', groen: '#2f7d4f', geel: '#f5cf2f', zwart: '#141414',
  赤: '#c8372d', 青: '#2b62b8', 緑: '#2f7d4f', 红: '#c8372d', 蓝: '#2b62b8', 绿: '#2f7d4f',
})
const COLOR_NAMES = Object.keys(COLORS).sort((a, b) => b.length - a.length)
const COLOR_WORDS = new RegExp(`(?<![\\p{L}])(${COLOR_NAMES.filter((name) => !CJK.test(name)).join('|')})(?![\\p{L}])|(${COLOR_NAMES.filter((name) => CJK.test(name)).join('|')})色`, 'giu')
const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi
// "orange tabby", "white feet", "lots of white space" and "the Blue Door" are not colors asked for: a color word is one when it
// stands on its own ("green and friendly", "in navy") or beside a part of the design ("cream text", "one yellow circle").
const COLORED = /^(?:\s*(?:$|[.,;:!?)"”\/&+-])|\s+(?:and|or|with|on|but|please|pls|as|for|if|y|e|et|und|con|com|avec|mit|en|em|accents?|backgrounds?|backdrop|text|letters?|lettering|words?|type|font|headline|title|border|frame|circles?|squares?|dots?|stripes?|lines?|shapes?|stars?|hearts?|ribbon|banner|theme|colou?rs?|tones?|palette|paper|page|ink|look|style|design|fondo|texto|letras|fundo|fond|texte|hintergrund|schrift)\b)/iu
// "Mr Brown", "Tom White": a surname, its first name or title in front of it
const SURNAME = /(?<![\p{L}])\p{Lu}[\p{L}.'’-]*\s+$/u
const GERMAN = /^(?:rot|blau|grün|gelb|schwarz|weiß|weiss|rosa)$/i
const NO_COLOR = /\b(?:no|not|without|avoid|never|sin|sem|sans|ohne|kein\w*|senza|geen)\s+(?:any\s+)?$/i

// "House red, glass 8", "Salsa verde 4": in a list with prices a color word inside a priced line is what is sold, unless it is said as a color
const PRICES = /(?:[$€£]\s?\d+(?:[.,]\d\d)?|\b\d{1,3}(?:[.,]\d\d)?)(?=\s*(?:[,;.)\n]|$))/g
const PRICED = /^[^.;:\n\d$€£]{0,28}(?:[$€£]\s?\d|\d{1,3}(?:[.,]\d\d)?\s*(?:[,;.)\n]|$))/
const AS_COLOR = /(?:\b(?:in|on|with|use|using|and|or|make it|colou?rs?|background|text|en|con|y|em|com|e|et|avec|mit|und)|[:(])\s*$/i
/** The colors they asked for and the ones they turned down: { asked: [{ said, hex, exact? }], avoid: [...] }. */
export function colorsAsked(text) {
  const words = String(text ?? '')
  const asked = []
  const avoid = []
  for (const match of words.matchAll(HEX)) {
    const hex = match[0].length === 4 ? `#${[...match[0].slice(1)].map((c) => c + c).join('')}` : match[0]
    if (!asked.some((item) => item.hex === hex.toLowerCase())) asked.push({ said: match[0], hex: hex.toLowerCase(), exact: true })
  }
  let refusedTo = -1
  const priceList = (words.match(PRICES) ?? []).length >= 4
  for (const match of words.matchAll(COLOR_WORDS)) {
    const said = (match[1] ?? match[2]).toLowerCase()
    // "no pink or blue": the second color is turned down with the first
    const rest = words.slice(match.index + match[0].length)
    if (match[1] && (!COLORED.test(rest) || /^\p{Lu}/u.test(match[1]) && /^\s+\p{Lu}/u.test(rest) && !/^\s+[A-Z]{2,}/.test(rest))) continue
    if (match[1] && /^\p{Lu}\p{Ll}/u.test(match[1]) && !GERMAN.test(match[1]) && SURNAME.test(words.slice(0, match.index).replace(/\b(In|On|With|And|Or|Use|Make|Colou?rs?|All|Dark|Light|Bright|Background|Text)(?=\s+$)/, (word) => word.toLowerCase()))) continue
    if (priceList && PRICED.test(rest) && !AS_COLOR.test(words.slice(0, match.index)) && /[\p{L}]\s+$/u.test(words.slice(0, match.index))) continue
    const refused = NO_COLOR.test(words.slice(0, match.index)) || (refusedTo >= 0 && /^[\s,]*(?:or|and|nor|ni|ou|oder|o|e)?[\s,]*$/i.test(words.slice(refusedTo, match.index)) && refusedTo !== match.index)
    if (refused) refusedTo = match.index + match[0].length
    // "Dark green background #1F3D2B": the color they gave exactly is that one
    if (!refused && /^[^.;\n#]{0,24}#[0-9a-f]{3,6}\b/i.test(words.slice(match.index + match[0].length)) && !/[,;]/.test(words.slice(match.index + match[0].length).split('#')[0])) continue
    const list = refused ? avoid : asked
    if (!list.some((item) => item.said === said)) list.push({ said, hex: COLORS[said] ?? COLORS[match[2]] })
  }
  return { asked, avoid }
}

/** Words they put in quotation marks: they go on the design exactly as written. */
export function quotedWords(text) {
  const out = []
  for (const match of String(text ?? '').matchAll(/"([^"\n]{1,200})"|“([^”\n]{1,200})”|„([^“”\n]{1,200})[“”]|«\s?([^»\n]{1,200}?)\s?»|「([^」\n]{1,200})」/g)) {
    const said = (match[1] ?? match[2] ?? match[3] ?? match[4] ?? match[5]).trim()
    if (said && !out.includes(said)) out.push(said)
  }
  return out
}

const MONTHS = [
  ['january', 'jan', 'enero', 'janeiro', 'janvier', 'januar', 'jänner', 'gennaio', 'januari', 'stycznia'], ['february', 'feb', 'febrero', 'fevereiro', 'février', 'fevrier', 'februar', 'febbraio', 'februari', 'lutego'],
  ['march', 'mar', 'marzo', 'março', 'marco', 'mars', 'märz', 'maerz', 'maart', 'marca'], ['april', 'apr', 'abril', 'avril', 'aprile', 'kwietnia'], ['may', 'mayo', 'maio', 'mai', 'maggio', 'mei', 'maja'],
  ['june', 'jun', 'junio', 'junho', 'juin', 'juni', 'giugno', 'czerwca'], ['july', 'jul', 'julio', 'julho', 'juillet', 'juli', 'luglio', 'lipca'], ['august', 'aug', 'agosto', 'août', 'aout', 'augustus', 'sierpnia'],
  ['september', 'sept', 'sep', 'septiembre', 'setembro', 'septembre', 'settembre', 'września'], ['october', 'oct', 'octubre', 'outubro', 'octobre', 'oktober', 'ottobre', 'października'],
  ['november', 'nov', 'noviembre', 'novembro', 'novembre', 'listopada'], ['december', 'dec', 'diciembre', 'dezembro', 'décembre', 'decembre', 'dezember', 'dicembre', 'grudnia'],
]
const MONTH_OF = Object.freeze(Object.fromEntries(MONTHS.flatMap((names, i) => names.map((name) => [name, i]))))
const alternatives = (names) => [...names].sort((a, b) => b.length - a.length).join('|')
const MONTH_WORDS = alternatives(Object.keys(MONTH_OF))
const DATE = new RegExp(`(?<![\\p{L}\\d])(?:(${MONTH_WORDS})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?!\\d|:|\\s*(?:am|pm)\\b)|(\\d{1,2})(?:st|nd|rd|th|er|º|\\.)?\\s+(?:of\\s+|de\\s+)?(${MONTH_WORDS}))(?![\\p{L}])(?:,?\\s+(?:de\\s+)?(20\\d{2}))?`, 'giu')

/** The dates they gave, each with the weekday it falls on: the next such day from `now` when they gave no year. */
export function datesAsked(text, now = new Date()) {
  const out = []
  for (const match of String(text ?? '').matchAll(DATE)) {
    const month = MONTH_OF[(match[1] ?? match[4]).toLowerCase()]
    const day = Number(match[2] ?? match[3])
    if (day < 1 || day > 31) continue
    let year = match[5] ? Number(match[5]) : now.getFullYear()
    if (!match[5] && new Date(year, month, day, 23, 59) < now) year += 1
    const date = new Date(Date.UTC(year, month, day))
    if (date.getUTCMonth() !== month) continue
    const item = { said: match[0].trim(), year, month, day, weekday: date.getUTCDay() }
    if (!out.some((other) => other.month === month && other.day === day)) out.push(item)
  }
  return out.slice(0, 6)
}
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const dateLine = ({ year, month, day, weekday }) => `${MONTH_NAMES[month]} ${day}, ${year} is a ${DAY_NAMES[weekday]}`

/**
 * What the drawing must keep to, read from what they said, turn by turn: { id, label, page: { width, height, said, asked },
 * pieces?, colors, avoid, quoted, dates, noPictures, only }. The latest turn that says something of the size, the colors or
 * the exact words is the one that counts.
 */
export function designSpec(turns, design, now = new Date()) {
  if (!design) return null
  const said = (Array.isArray(turns) ? turns : [turns]).map((turn) => String(turn ?? ''))
  const words = said.join('\n')
  const latest = (read, found) => said.map(read).filter(found).at(-1) ?? null
  const kind = BY_ID[design.id] ?? BY_ID.post
  const sizeOf = (id, texts) => {
    const size = texts.map(sizeAsked).filter(Boolean).at(-1)
    if (size) return { ...size, asked: true }
    const way = texts.map(turnAsked).filter(Boolean).at(-1) ?? null
    return { ...turned(usualPage(BY_ID[id] ?? BY_ID.post), way), asked: Boolean(way) }
  }
  // each piece at the size given beside its own name, else its own ("an Instagram story and an A5 flyer")
  const all = design.also?.length ? [{ id: kind.id, label: design.label ?? kind.label }, ...design.also] : null
  const at = all?.map(({ label }) => words.toLowerCase().indexOf(label)) ?? []
  const pieces = all?.map(({ id, label }, i) => ({ id, label, page: sizeOf(id, [at[i] < 0 ? '' : words.slice(Math.max(0, ...at.filter((n) => n >= 0 && n < at[i]).map((n) => n + 4)), Math.min(...at.filter((n) => n > at[i]), words.length))]) }))
  const colors = latest(colorsAsked, ({ asked }) => asked.length)?.asked ?? []
  return {
    id: kind.id, label: design.label ?? kind.label,
    page: pieces?.[0].page ?? sizeOf(kind.id, said), ...(pieces && { pieces }),
    colors, avoid: (latest(colorsAsked, ({ avoid }) => avoid.length)?.avoid ?? []).filter((no) => !colors.some((color) => color.said === no.said)),
    quoted: latest(quotedWords, (list) => list.length) ?? [], dates: datesAsked(words, now),
    noPictures: /\bno (?:pictures?|photos?|images?|drawings?|illustrations?|graphics?)\b/i.test(words),
    only: /\bnothing else\b|\bonly (?:those|these|that|this)(?: words| text)?\b|\bjust (?:those|these) words\b/i.test(words),
  }
}

const MAX_BRIEF = MESSAGE_MAX
const oneSpace = (text) => String(text ?? '').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
const aLabel = (label) => `${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label}`
/** "a flyer", "a flyer, a poster and an invitation". */
export const designSaid = ({ label, also = [] }) => { const all = [label, ...also.map((item) => item.label)].map(aLabel); return all.length > 1 ? `${all.slice(0, -1).join(', ')} and ${all.at(-1)}` : all[0] }
const LABEL = `(?:${DESIGN_LABELS.join('|')})`
const DRAWN = new RegExp(`^Draw an? ${LABEL}(?:(?:, | and )an? ${LABEL}){0,3}: ?`, 'i')
const LATER = '\n(Later words change earlier ones.)'
const FROM = /\nFrom ([\w-]+(?:\.[\w-]+)+): ([^\n]*)$/

/** How many characters of theirs a design's brief surely holds in one message, as a round number for them to read. */
export const designRoom = (design) => Math.min(WORDS_MAX, Math.floor((MAX_BRIEF - designBrief([''], design).length) / 50) * 50)

/**
 * What Ask Slatebox is asked to draw: "Draw a flyer: " and everything they said, whole and in order, with one line that later
 * words change earlier ones. site: { host, says }, what their own site gave the agent. Null when that is more than one
 * request holds: their words are never cut.
 */
export function designBrief(turns, design, site = null) {
  const said = (Array.isArray(turns) ? turns : [turns]).map(oneSpace).filter(Boolean)
  const after = said.length > 1 ? LATER : ''
  const brief = `Draw ${designSaid(design)}: ${said.join('\nThen: ')}`
  if (!fitsWords(brief + after, MAX_BRIEF)) return null
  const more = site?.says ? `\nFrom ${site.host}: ${oneSpace(site.says).replace(/\n/g, ' ')}` : ''
  return brief + more.slice(0, Math.max(0, MAX_BRIEF - brief.length - after.length)) + after
}

/** The person's own words in such a brief, turn by turn, and what their site gave: { turns, site }. Any other message is one turn. */
export function briefTurns(message) {
  const whole = String(message ?? '').trim()
  if (!DRAWN.test(whole)) return { turns: [whole], site: '' }
  const said = whole.replace(DRAWN, '').replace(LATER, '')
  return { turns: said.replace(FROM, '').split('\nThen: '), site: FROM.exec(said)?.[2] ?? '' }
}

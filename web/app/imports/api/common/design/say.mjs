// What a sentence asks of a design, by rule: each action's own closed shapes, and nothing else. A sentence that says
// anything more, or names a thing that is not there for sure, is null, and the agent reads it. English. Pure.
//
//   readAsk(text, ctx)   → { id, input, target } or null. ctx: { pages, selected, page, choosing, last }
//     pages     readPages'; selected: readSelected's; page: the page in view (its id); choosing: the names of the designs
//               waiting to be chosen; last: the ids of the notes the last reply changed ("it", with nothing selected)
//     now: today, for "June 12"
//     target    { ids, page } what it is about: exactly the notes, and the page they are on
//   startAsk(text)       the design a sentence plainly asks to have made: { id, label } or null
import { cleanRequest } from '../chat-intents/words.mjs'
import { DESIGNS, colorsAsked, designSpec, sizeAsked, turnAsked } from './request.mjs'
import { findFonts, fontNamed } from './fonts/find.mjs'
import { PALETTES, feelOf, paletteNamed } from './palettes.mjs'
import { SIZES, boxOf, saidSize } from './sizes.mjs'
import { sizesSaid } from './sizes-said.mjs'
import { alone } from './alone.mjs'
import { ANY_NAME, ageSaid, codeSaid, nameOn, noReason, otherwise, sumSaid } from './plainly.mjs'
import { isRemark, saysLook } from './remarks.mjs'
import { heard, mended, slipped } from './heard.mjs'
import { leftOver, talked, thisNotThat, twice } from './not-that.mjs'
import { kindOf, setOf, spoken, thingsSaid, wordAt, wordsOf } from './pages.mjs'
import { hasStarters } from '../make/kinds.mjs'
import { MONTHS } from '../make/days.mjs'
import { inEnglish } from './own-tongue.mjs'
import { readMake } from '../make/read.mjs'
import { photoShape, shapeOn } from './photo-shapes.mjs'
import { daysIn, daysOn, meantOf, pairOn, pieceOn, placeOn, readFacts, same, saysSuch, timesIn, timesOn, typed } from './facts.mjs'
import { MESSAGE_MAX, fitsWords } from '../words-limit.mjs'

const re = (source, flags = 'iu') => new RegExp(`^(?:${source})$`, flags)
const IT = '(?:it|this|that|these|those|them|this one|that one|these ones|(?:the|this|that|these|those) (?:selected )?(?:thing|things|note|notes))'
const PAGE_WORD = '(?:page|design|poster|flyer|invitation|card|post|story|menu|sign|ticket|certificate|label|whole (?:page|thing)|everything)'
const THE = '(?:the|our|my|all the|all of the) [\\p{L}\\p{N}\'’&%$€£-]+(?: [\\p{L}\\p{N}\'’&%$€£-]+){0,3}?'
const THING = `(?<thing>${IT}|(?:this|that) ${PAGE_WORD}|${THE})`
// a font, a style, a color or a time is how words look or when they start, never words to put in their place
const A_LOOK = /^(?:not )?(?:bold(?:er)?|italics?|upright|all cap(?:s|itals)|cap(?:s|itals)|uppercase|lowercase|underlined|regular|normal|plain|something .*|(?:an? )?.* (?:font|colou?r|typeface))$/i
const LITTLE = '(?:a (?:little|bit|touch|tad|little bit|hair)|slightly|a lot|much|way)'
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 }
// a photo pointed at by the word for it: "this photo" is the one that is selected
const PHOTO = `(?<thing>${IT}|(?:this|that) (?:photo|picture|image|pic)|${THE})`
const thisPhoto = (thing) => (/^(?:this|that) /i.test(thing ?? '') ? 'it' : thing)
const SHAPED = '(?<shape>circle|circular|round|arch(?:way)?|arched|heart|rounded (?:corners?|edges?|rectangle)|torn (?:paper|edges?|piece of paper))'
const shapeSaid = (said) => (/^(?:circ|round$)/i.test(said) && !/corner|edge/i.test(said) ? 'circle' : /^arch/i.test(said) ? 'arch' : /^heart/i.test(said) ? 'heart' : /^(?:torn|ripped|ragged)/i.test(said) ? 'torn' : /^(?:round|soft)/i.test(said) ? 'rounded' : 'plain')
/** Whether a photo that is meant (the one selected, else those on the page in view) wears such a shape: else "remove the circle" is about a circle somebody drew. */
function wears(said, ctx) {
  const photos = (ctx.selected && ctx.selected.kind !== 'page' ? ctx.selected.notes : pageOfCtx(ctx)?.parts ?? []).filter((o) => kindOf(o) === 'photo').map(shapeOn)
  return /^shape$/i.test(said) ? photos.some((id) => id !== 'plain') : photos.includes(shapeSaid(said)) && Boolean(photoShape(shapeSaid(said)))
}
const isIt = (thing) => !thing || re(IT).test(thing)
const isPageWord = (thing) => re(`(?:the|this|that|our|my) ${PAGE_WORD}`).test(thing ?? '')
const howMuch = (said) => (/little|bit|touch|tad|slightly|hair/i.test(said ?? '') ? 'little' : /lot|much|way/i.test(said ?? '') ? 'lot' : 'some')
const DARKER = /^(?:darker|lighter)$/i

// ---- a design asked for ----------------------------------------------------------------------------------------------

const LEAD = '(?:(?:make|create|design|draw|do|start|write|build) (?:me |us )?|(?:i|we) (?:need|want|would like) |i[\'’]?d like |(?:a|an) (?=\\p{L}))?'
// Names that are a design wherever they stand, and names that are one only with a word that says so ("a card" is a card on a
// board, "a birthday card" is not).
const SURE = [
  ['invitation', '(?:[\\p{L}-]+ ){0,2}(?:invitations?|invites?)(?! only)|save[- ]the[- ]date(?: card)?'], ['flyer', '(?:[\\p{L}-]+ )?(?:fl[iy]er|leaflet)s?'], ['poster', '(?:[\\p{L}-]+ )?posters?'],
  ['newsletter', '(?:[\\p{L}-]+ )?news ?letters?|bolet[ií]n(?: informativo)?|boletim(?: informativo)?|rundbrief|gemeindebrief'],
  // ("resume" by itself is what a person says to go on)
  ['resume', '(?:(?:job|acting|nursing|teaching|first) )?(?:(?<=(?:an?|my|our|new|page|make|create|design|draw|write|build|me|us|need|want|like|simple|modern|job|acting|nursing|teaching|first) )resumes?|cvs?|curriculum vitae)'], ['menu', '(?:(?:dinner|lunch|brunch|drinks?|cocktail|wine|dessert|coffee|bar|cafe|restaurant|wedding|tasting|food truck|kids) )?menu(?: board)?'], ['business-card', 'business cards?'], ['postcard', 'postcards?'],
  ['certificate', '(?:(?!gift )[\\p{L}-]+ )?certificates?'], ['logo', 'logo(?: mark)?s?'], ['gift-card', 'gift (?:certificate|card|voucher)s?'], ['door-hanger', 'door hangers?'], ['bookmark', 'bookmarks?'],
  ['sticker', '(?:[\\p{L}-]+ )?stickers?'], ['place-card', 'place cards?'], ['badge', 'name (?:badge|tag)s?'], ['label', '(?:jar|bottle|product|candle|honey|jam|wine|gift) (?:label|tag)s?'],
  ['sign', '(?:yard|shop|door|store|welcome|parking|sale|open house|garage sale|lost (?:cat|dog)) signs?'], ['ticket', '(?:concert|raffle|event|show|theater|theatre|drink|movie|party) tickets?'],
  ['card', '(?:birthday|thank[ -]you|christmas|holiday|anniversary|get[ -]well|greeting|valentine\'?s?|mother\'?s day|father\'?s day|sympathy|congratulations|new baby|wedding|recipe) cards?'],
  ['story', '(?:instagram|insta|ig|facebook|whatsapp|snapchat|tiktok) stor(?:y|ies)'], ['post', '(?:instagram|insta|ig|facebook|linkedin|social(?: media)?|square) posts?'],
  ['program', '(?:wedding|concert|theater|theatre|funeral|church|recital) program(?:me)?s?'], ['thumbnail', '(?:youtube|video) thumbnails?'], ['cover', '(?:book|album|cook ?book|magazine|podcast) covers?'], ['banner', '(?:[\\p{L}-]+ )?banners?'],
]
// after the name: its subject, or nothing. "a flyer distribution plan", "poster campaign tasks" and "menu of options" are not designs
const SUBJECT = '(?=$|(?<=invit(?:e|es|ation|ations))\\s+to (?:our|my|an?|the) |[,.;:!?(\\n]|\\s+(?:for|with|about|that|which|saying|says|showing|announcing|to (?:announce|invite|say|thank|sell|hand out|print|put|celebrate|promote|advertise)|on|at|in|from|by)(?![\\p{L}]))'
const START = new RegExp(`^${LEAD}(?:an? |the |our |my |some |another |new )?(?:(?:new|simple|nice|beautiful|fun|quick|small|big|elegant|printable|cute|cool|modern|colorful|square|funny|plain|classy|one[- ]page|a[3-6]|\\d(?:\\.\\d)? ?x ?\\d+(?:\\.\\d)?)(?: in(?:ch(?:es)?)?)? ){0,2}(?:${SURE.map(([, name], i) => `(?<k${i}>${name})`).join('|')})${SUBJECT}`, 'iu')
// words in front of a sure name, or after it, that make it work about designs and not one
const WORK = /\b(?:for each|per (?:column|person|task|week)|plans?|planning|campaigns?|tasks?|to-?dos?|checklist|schedule|timeline|roadmap|backlog|kanban|retro(?:spective)?|board|workflow|flow ?chart|process|mind ?map|diagram|agenda|tracker|pipeline|budget|survey|poll|brainstorm(?:ing)?|ideas?|steps?|comparison|pros and cons|swot|course|lesson|quiz|presentation|deck|slides?|spreadsheet|table|database|templates?|strategy|approval|distribution|inventory|list of|ideas for)\b/i
const NOT_FIRST = /^(?:plan|track|review|list|organi[sz]e|schedule|compare|collect|map|discuss|assign|brainstorm|invite|remind|email|send|share|present|find|search|rename|delete|remove|move|connect|add|put|change|print|download|open|show|explain|who|what|when|where|why|how|is|are|do|does|can|should|will)\b/i
/** The kind a sure name says, by its own words anywhere they stand alone. */
export const kindNamed = (said) => {
  const words = String(said ?? '').trim()
  for (const [id, name] of [...SURE, ['story', '(?:instagram )?stor(?:y|ies)'], ['post', '(?:square )?posts?'], ['card', 'cards?'], ['ticket', 'tickets?'], ['sign', 'signs?'], ['label', 'labels?'], ['badge', 'badges?'], ['banner', 'banners?'], ['cover', 'covers?'], ['program', 'programs?'], ['thumbnail', 'thumbnails?']])
    if (re(name).test(words)) return DESIGNS.find((kind) => kind.id === id)
  return null
}
const POLITE = /^(?:please |(?:can|could|would) you (?:please )?|help me |let['’]?s |(?:hey|hi) slatebox,? )+/i
// a whole resume below or above a line that asks for a business card, however that is put and however long the resume is
const RESUME_PART = /^\s*(?:(?:work|professional|relevant) )?(?:experience|employment(?: history)?|(?:work )?history|education|skills)\s*:?\s*$/imu
function resumeCard(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean)
  const asks = lines.length > 5 && [lines[0], lines.at(-1)].find((line) => line.length <= 160 && /(?<!\p{L})(?:business|visiting) card(?!\p{L})/iu.test(line))
  return Boolean(asks) && !NOT_FIRST.test(asks.replace(POLITE, '')) && (RESUME_PART.test(text) || /(?<!\p{L})(?:r[eé]sum[eé]|cv)(?!\p{L})/iu.test(asks))
}
// the way people type it, with what goes on it right behind: "coffee cart menu, espresso 3, cortado 3.75", "biz card for my lawn care,
// Greg Mills, 555-0166", "apartment for rent flyer, 2 bed, $1450". Only with the prices, the phone or the numbers there
const FOLLOWED = new RegExp(`^${LEAD}(?:an? |our |my |new )?(?:(?!(?:the|this|that|to|or|make|made)(?!\\p{L}))[\\p{L}'’&-]+ ){0,5}?(?<name>fl[iy]er|poster|menu|price list|(?:business|biz|visiting|calling) cards?|certificate(?= of (?:completion|achievement|appreciation|attendance|merit|participation|excellence)(?!\\p{L})))(?![\\p{L}'’-])(?! of (?!completion|achievement|appreciation|attendance|merit|participation|excellence))(?<rest>.*)$`, 'iu')
const REACHED = /[\p{L}\d._%+-]+@[\p{L}\d-]+\.|(?<!\d)\d{3}[ .-]?\d{4}(?!\d)|(?<!\d)\+?\d[\d ().-]{7,}\d/u
const PRICED = /\p{L}\)? \+?[$€£]?\d+(?:[.,]\d{1,2})?(?= ?(?:$|[,.;(]| (?:and|from|each)(?!\p{L})))/gu
function withFacts(words) {
  const { name, rest } = FOLLOWED.exec(words)?.groups ?? {}
  if (!name || WORK.test(words.slice(0, words.length - rest.length)) || WORK.test(rest.split(/[,:]/)[0])) return null
  const id = /card/i.test(name) ? REACHED.test(rest) && 'business-card' : /menu|list/i.test(name) ? (rest.match(PRICED) ?? []).length > 1 && 'menu' : /certificate/i.test(name) ? 'certificate' : /^ ?[,:]/.test(rest) && /\d/.test(rest) && (/poster/i.test(name) ? 'poster' : 'flyer'), kind = id && DESIGNS.find((one) => one.id === id)
  return kind ? { id: kind.id, label: kind.label } : null
}
export function startAsk(text) {
  if (resumeCard(String(text ?? '').slice(0, 20000))) { const { id, label } = DESIGNS.find((kind) => kind.id === 'business-card'); return { id, label } }
  const words = String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().replace(POLITE, '')
  if (!words || !fitsWords(words, MESSAGE_MAX) || NOT_FIRST.test(words)) return null
  const match = START.exec(words)
  if (!match) return withFacts(words)
  const at = SURE.findIndex((_, i) => match.groups[`k${i}`] !== undefined)
  const head = match[0]
  // work about designs, said before the subject or as the subject itself; a thing announced may well be a plan or a course
  if (WORK.test(head) || /^\s+(?:for|about) (?:each|every|the (?:tasks?|board|backlog|retro))\b/i.test(words.slice(head.length)) || /\b(?:board|kanban|diagram|flow ?chart|mind ?map)\s*[.!?]*$/i.test(words)) return null
  const kind = DESIGNS.find(({ id }) => id === SURE[at][0])
  return { id: kind.id, label: kind.label }
}

/** What an empty slate is told, read as the page that asked "what should we make?" reads it: "yard sale flyer Saturday 9 to 2", "we're getting married, Ana and Luis, June 5". Only a kind there are finished designs of. */
export function doorAsk(text) {
  const { kinds } = readMake(String(text ?? '')), kind = kinds.length === 1 && (hasStarters(kinds[0]) || kinds[0] === 'newsletter') ? DESIGNS.find(({ id }) => id === kinds[0]) : null
  return kind ? { id: kind.id, label: kind.label } : null
}

// ---- reading what is asked of a thing --------------------------------------------------------------------------------

const WHERE = { 'top left': [0, 0], 'top right': [1, 0], 'bottom left': [0, 1], 'bottom right': [1, 1], 'top': [null, 0], 'bottom': [null, 1], 'left': [0, null], 'right': [1, null], 'middle': [0.5, 0.5], 'center': [0.5, 0.5] }
const ORDINAL = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, left: 1, 'left one': 1, middle: 2, right: 3, last: -1, one: 1, two: 2, three: 3, 1: 1, 2: 2, 3: 3 }
const ORD = Object.keys(ORDINAL).sort((a, b) => b.length - a.length).join('|')
const oneColor = (said) => { const { asked } = colorsAsked(said); return asked.length === 1 ? asked[0] : null }
const COLOR = '(?<color>[\\p{L}]+(?: [\\p{L}]+)?|#[0-9a-f]{3,6})'
const escaped = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Each row: [id, pattern, read(groups, ctx, whole) → input or null, what it may be about]
// about: 'page' (the page), 'words', 'photo', 'drawing', 'any' (a thing on a page), 'many', 'none'
// (a time as it is written on the Continent: "16h", "16h30", "16 Uhr", "a las 18:00", "11:00 a 15:00")
const CLOCK_THERE = '\\d{1,2}(?: ?(?:h|[:.]) ?\\d{2}| ?h)?(?: (?:Uhr|heures|horas))?', OWN_CLOCK = `(?:(?:um|ab|à|dès|a las|desde las|alle|dalle|às) )?${CLOCK_THERE}(?: ?(?:bis|a|à|al|-|–) ?${CLOCK_THERE})?`, ONE_CLOCK = new RegExp(`^${OWN_CLOCK}$`, 'iu')
const say = (id, about, source, read = () => ({})) => ({ id, about, pattern: re(source), read })
// asked about a print, the answer says what a print shop will miss
const forPrint = (words) => (/ print/i.test(words) ? { print: true } : {})
const SAYS = [
  say('undo', 'none', '(?:undo|go back|take it back|revert)(?: (?:that|it|this|the last (?:one|change)))?|put it back(?: (?:how|the way) it was)?'),
  // making the choice
  say('more', 'choose', '(?:show me |give me |make |i want |can i see )?(?:three|3|some|a few) (?:more|others|new ones)|(?:show me )?(?:more|others|other ones)|something else|none of (?:these|them)|start over'),
  say('more', 'choose', `(?:show me |give me |make )?(?:(?:three|some) )?more like (?:the )?(?<n>${ORD}|this|that)(?: one)?`, ({ n }) => ({ like: ORDINAL[n.toLowerCase()] ?? 0 })),
  say('more', 'none', '(?:bring|get|put|show me) (?:back )?(?:the )?(?:other (?:two|ones|designs)|others)(?: (?:back|again))?', (_, { chosen }) => (chosen ? { back: true } : null)),
  say('pick', 'choose', `(?:(?:i )?(?:use|like|love|prefer|want|take|pick|choose|keep)|(?:let['’]?s )?go with)? ?(?:the )?(?<n>${ORD})(?: one| design)?(?:,? (?:but |and |only )?(?:make it |in |with |(?<=but |and )(?=it[’']?s |it is |change |the ))(?<then>.{2,120}))?`, ({ n, then }) => ({ n: ORDINAL[n.toLowerCase()], ...(then && { then }) })),
  say('pick', 'choose', '(?:(?:use|keep|take|pick|choose|go with) )(?:this|that|it|this one|that one)|this one|that one|yes,? (?:this|that) one', () => ({ n: 0 })),

  // the page itself
  say('sizes', 'page', '(?:(?:now |also )?(?:make|create|do|give me|i (?:need|want)|we (?:need|want)) )?(?<list>an? .{3,80}?) (?:of|from|out of) (?:it|this|that|this one|this page|the page)', ({ list }) => kindsIn(list)),
  say('sizes', 'page', `(?:make|turn) (?:it|this|this page|the page) into (?<list>an? .{3,60}?)(?: (?:too|as well|also))?`, ({ list }) => kindsIn(list)),
  say('sizes', 'page', '(?:(?:make|do|give me|i (?:need|want)|we (?:need|want)) )?(?:the )?same(?: one| thing| design)?(?:,? but)? (?:as|for|in) (?<list>an? .{3,60}?)(?: (?:too|as well|also))?', ({ list }) => kindsIn(list)),
  say('size', 'page', `(?:(?:make|turn|change|set|resize) (?<thing>${IT}|(?:the|this) ${PAGE_WORD}) ?(?:to|into|in)? ?|(?:in|as) )(?:an? )?(?<size>.{2,30}?)(?: (?:size|page|format))?(?: instead)?`, ({ size }) => pageSizeSaid(size)),
  say('addPage', 'page', 'add (?:a |an |another |one more )?(?:new |blank |empty |second |third )?(?<what>back|back (?:page|side)|page)(?: to (?:it|this))?', ({ what }) => ({ back: /back/i.test(what) })),
  say('addPage', 'page', 'add (?:a |an |another |one more )?(?:new |second |third )?(?<what>back|back (?:page|side)|page) (?:for|with|about|that has|showing) (?<about>.{2,200})', ({ what, about }) => ({ back: /back/i.test(what), about })),
  // (the name of the page, never words that are printed on it)
  say('renamePage', 'page', '(?:rename|call|name) (?:this|the|my|our) (?:page|design)(?: (?:to|as|into))? ["“”]?(?<name>[^"“”\\n]{1,60}?)["“”]?', ({ name }) => ({ name })),
  say('copyPage', 'page', '(?:copy|duplicate|make a copy of) (?:this|the) (?:page|design)|another page like this(?: one)?'),
  say('removePage', 'pages', '(?:delete|remove|take out|get rid of) (?:the |this )?(?:(?<which>back|front|first|second|third|last|(?!(?:the|this|that|our|my|a|an|whole|entire) )[\\p{L}]+) page|(?<side>back)|page (?<n>\\d))', ({ which, side, n }) => ({ which: (side ?? which ?? (n && Number(n)) ?? 'this') })),
  say('removePage', 'page', '(?:delete|remove|take out|get rid of|erase) (?:this|the|that|my|our) (?:whole |entire )?(?:page|design)'),
  say('pageOrder', 'pages', `(?:put|move|make) (?:(?:the |my |our )?(?<which>(?!(?:the|this|that|our|my) )[\\p{L}]+(?: [\\p{L}]+)?) page|(?:the|this|that|my|our) page) (?:(?:to )?(?:the )?)?(?<to>first|second|third|last|front|end|start|beginning)`, ({ which = 'this', to }) => ({ which, to: { first: 1, front: 1, start: 1, beginning: 1, second: 2, third: 3, last: -1, end: -1 }[to.toLowerCase()] })),
  say('brand', 'page', '(?:use|put|apply|add|match|make it match) (?:our|my|the team[\'’]?s) (?:brand|branding|brand kit|brand (?:colors?|fonts?)|colors and fonts)(?: (?:on|to) (?:it|this|the page|this page|(?<all>all of (?:them|it)|everything|every page|all (?:the )?pages)))?', ({ all }) => (all ? { all: true } : {})),
  // a palette by the name its button has: "use the Pine colors" (2026-12-28: "pine" was heard as "pink")
  say('colors', 'page', `(?:(?:use|try|give (?:it|me)|show me|go with|switch (?:it )?to|change (?:it |the colou?rs )?to|make it|put it in|do it in|i want|what about|how about) )?(?:the |your )?(?<name>${PALETTES.map(({ name }) => name.toLowerCase()).join('|')}) (?:colou?rs|palette|colou?r scheme)`, ({ name }) => ({ palette: paletteNamed(name).id })),
  say('colors', 'page', '(?:(?:try|show me|give me|i want|what about|how about) )?(?:some |a few )?(?:other|different|new|more) colou?rs?|change the colou?rs|(?:try|show me) (?:other|different) (?:palettes?|color schemes?)'),
  say('colors', 'page', `(?:make (?:${IT}|(?:the|this) ${PAGE_WORD}|the colou?rs) )?(?:${LITTLE} |much )?(?<feel>warmer|cozier|cooler|colder|brighter|livelier|calmer|softer|more colorful|darker)(?: colou?rs)?`, ({ feel }) => ({ feel: feelOf(feel) })),
  say('colors', 'page', `(?:use|try|(?:make|change|turn|paint|colou?r) (?:this page|it|this|everything|the whole page|(?:the|our|my) ${PAGE_WORD})(?: (?:to|into|in))?|do it in|put it in) (?<list>[\\p{L}# ]+?(?:,? and [\\p{L}# ]+?)?)(?: colou?rs)?`, ({ list }, _, whole) => { if (/^(?:mon|tues|wednes|thurs|fri|satur|sun)days?$/i.test(list) && /^(?:make|change|turn) /i.test(whole) && !/colou?rs?$/i.test(whole)) return null; const named = paletteNamed(list); const { asked } = colorsAsked(list); return named ? { palette: named.id } : asked.length && restIsColors(list, asked) ? { colors: asked.map(({ hex }) => hex), said: list.trim().toLowerCase() } : null }),
  say('look', 'page', `(?:make (?:${IT}|(?:the|this) ${PAGE_WORD}) )?(?:${LITTLE} )?(?<feel>bolder|quieter|louder|simpler|plainer|cleaner|more (?:formal|playful|elegant|modern|serious|fun|festive|romantic|minimal|traditional|striking|dramatic)|less (?:formal|busy|serious|plain|loud))`, ({ feel }) => ({ feel: feel.toLowerCase() })),
  say('look', 'page', '(?:(?:try|show me|give me|i want) )?(?:a |some )?(?:other|another|different|new) (?:looks?|styles?|versions?|ideas?|layouts?)|(?:try|do) something (?:else|different)'),
  say('background', 'page', `(?:put (?:${IT}|the page) on|(?:make|change|set|turn|paint|colou?r) the (?:background|page|paper)(?: colou?r)?(?: to)?|use) (?:an? )?${COLOR}(?: (?:background|paper|page))?`, ({ color }, _, whole) => (/^use/i.test(whole) && !/(?:background|paper|page)$/i.test(whole) ? null : oneColor(color) && { color: oneColor(color).hex, said: color })),
  say('background', 'page', `(?:an? )?${COLOR} background`, ({ color }) => oneColor(color) && { color: oneColor(color).hex, said: color }),
  say('ownPhoto', 'page', '(?:put|use|add) (?:our|my|a|one of our|one of my)(?: own)? (?:photo|picture)s? (?:behind (?:it|everything|the words|this)|as the background|in the background)', () => ({ behind: true })),
  say('ownPhoto', 'page', '(?:use|add|put(?: in)?|upload|insert) (?:our|my|his|her|their|one of (?:our|my|his|her|their)|some of (?:our|my|his|her|their))(?: own)? (?:photo|picture)s?(?: (?:on|to|in|for) (?:it|this|the page|here))?'),
  // (the logo of their team's brand kit goes on without a file; this is for another one)
  say('ownPhoto', 'page', '(?:choose|pick|use|upload|add|take) (?:an?|another|a (?:different|new)|my own|our own|the) logo file', () => ({ logo: true, file: true })),
  // a logo is a picture they have, never the words "our logo"; that of somebody else ("the sponsor's logo") is a file they choose
  say('ownPhoto', 'page', `(?:use|add|put(?: in)?|place|include|upload|insert|show) (?:(?:our|my) (?:own )?(?:(?:shop|store|school|club|studio|firm|agency|church|office|restaurant|cafe|café|bakery|gym|clinic|department)(?:['’]?s)? )?|(?:our|my|the) (?:own )?(?:(?:team|company|brand|business|organi[sz]ation)(?:['’]?s)? )?)logo(?: (?:on|to|in|at|onto|for) (?:it|this|there|here|(?:the|a|this) .{2,40}))?`, () => ({ logo: true })),
  say('ownPhoto', 'page', `(?:use|add|put(?: in)?|place|include|upload|insert|show) (?:our|my|his|her|their|the) (?!words? |text )(?:[\\p{L}'’-]+ ){0,2}logo(?: (?:on|to|in|at|onto|for) (?:it|this|there|here|(?:the|a|this) .{2,40}))?`, () => ({ logo: true, file: true })),
  say('findPicture', 'page', '(?:find|look for|search for|get)(?: me| us)? (?:an? |some )?(?:picture|photo|image)s? (?:of|with|showing) (?<query>.{2,60})', ({ query }) => ({ query })),
  say('check', 'page', '(?:is (?:it|this|this page|the page|everything) (?:ready|ok|okay|good|right|fine)(?: (?:to (?:print|send|post|share|go)|for (?:print(?:ing)?|the printer)))?|check (?:it|this|this page|the page|the design|my design|for (?:problems|mistakes))|(?:is )?(?:anything|something) wrong(?: with (?:it|this))?|does everything fit|can (?:people|you|everyone) read (?:it|everything)|will (?:it|this) print (?:well|ok|okay|right))', (_, __, whole) => forPrint(whole)),
  say('print', 'page', '(?:get|make) (?:it|this|this page|the page|them) (?:ready to print|ready for (?:the printer|print(?:ing)?)|print[- ]ready)|print (?:it|this|this page|them)|a (?:print|printer[\'’]?s) file', () => ({})),
  // "print the A4", "is the poster ready to print?", "download the story"
  say('check', 'page', '(?:is|check|look at) (?<onPage>the [^"“”]{2,30}?)(?: (?:ready|ok|okay)(?: (?:to (?:print|send|post|share|go)|for (?:print(?:ing)?|the printer)))?)?', ({ onPage }, _, whole) => (/^is /i.test(whole) && !/ (?:ready|ok|okay)(?: |$)/i.test(whole) ? null : { onPage, ...forPrint(whole) })),
  say('print', 'page', 'print (?<onPage>the [^"“”]{2,30}?)|(?:get|make) (?<onPage2>the [^"“”]{2,30}?) (?:ready to print|ready for (?:the printer|print(?:ing)?)|print[- ]ready)', ({ onPage, onPage2 }) => ({ onPage: onPage ?? onPage2 })),
  say('download', 'page', '(?:download|export) (?<onPage>the [^"“”]{2,30}?)(?: (?:as|in|to) (?:an? )?(?<as>pdf|png|svg|picture|image|jpe?g|powerpoint|pptx))?', ({ onPage, as }) => ({ onPage, as: as ? (/pic|image|jpe?g/i.test(as) ? 'png' : /power/i.test(as) ? 'pptx' : as.toLowerCase()) : null })),
  say('print', 'page', '(?:print )?(?<n>two|three|four|six|eight|ten|twelve|\\d{1,2}) (?:on|to|per) (?:a|the|each|one) (?:sheet|page)', ({ n }) => ({ perSheet: NUM[n.toLowerCase()] ?? Number(n) })),
  say('download', 'page', '(?:send|give) (?:it to me|me (?:it|this|the page|the design))(?: (?:as|in) (?:an? )?(?<as>pdf|png|svg|picture|image|jpe?g|powerpoint|pptx))|(?:i need|(?:(?:can|could) i )?have|get me|give me) (?:it as )?an? (?<file>pdf|png|svg|jpe?g|powerpoint)(?: (?:of|for) (?:it|this|this page|the page|the design))?', ({ as, file }) => { const kind = (as ?? file).toLowerCase(); return { as: /pic|image|jpe?g/.test(kind) ? 'png' : /power/.test(kind) ? 'pptx' : kind } }),
  say('download', 'page', '(?:download|save|export|get) (?:it|this|this page|the page|the design|them)(?: (?:as|in|to) (?:an? )?(?<as>pdf|png|svg|picture|image|jpe?g|powerpoint|pptx))?', ({ as }, _, whole) => (/^(?:save|get)/i.test(whole) && !as ? null : { as: as ? (/pic|image|jpe?g/i.test(as) ? 'png' : /power/i.test(as) ? 'pptx' : as.toLowerCase()) : null })),
  say('share', 'page', '(?:send|give|get) me (?:a|the) link(?: to (?:it|this|share))?|let (?:anyone|everyone|people) (?:see|open|view) (?:it|this)|share (?:it|this)(?: with a link)?', (_, __, whole) => ({ anyone: /^let/i.test(whole) })),
  say('present', 'page', '(?:show|present) (?:the pages|these pages|them|it|this) as (?:slides|a presentation|a slide ?show)|present (?:this page|these pages|the pages?|all (?:the )?pages)'),
  say('sendOut', 'page', 'send (?:it|this|this page|the page) to (?<to>canva|figma|adobe(?: express)?|google drive|dropbox|google slides)', ({ to }) => ({ to })),

  // a photo
  say('crop', 'photo', `(?:crop|zoom(?: in)?(?: on)?) ?(?:${THING} )?(?:${LITTLE} )?(?:closer|tighter|in|in closer|more)(?: ${LITTLE})?|zoom in(?: on ${THING.replace('thing', 'thing2')})?|closer`, ({ thing, thing2 }, _, whole) => ({ by: 'closer', much: howMuch(whole), thing: thing ?? thing2 })),
  say('crop', 'photo', `(?:crop ${THING} (?:wider|looser|out|less)|zoom out(?: on ${THING.replace('thing', 'thing2')})?|show more of ${THING.replace('thing', 'thing3')}|wider)`, ({ thing, thing2, thing3 }, _, whole) => ({ by: 'wider', much: howMuch(whole), thing: thing ?? thing2 ?? thing3 })),
  say('crop', 'photo', `(?:crop|cut) ${PHOTO} (?:to|into) an? (?<shape>square|portrait|landscape|wide (?:shape|strip))|(?:crop to a|make (?:it|this) a?) ?(?<shape2>square)`, ({ thing, shape, shape2 }) => ({ shape: (shape ?? shape2).toLowerCase().split(' ')[0], thing: thisPhoto(thing) })),
  // (straight edges are what a photo has with no shape: "take the circle off")
  say('photoShape', 'photo', `(?:crop|cut|put|place|set|fit|show|frame|turn|make|shape) ${PHOTO} (?:(?:in|into|to|inside|as|like|with) )?(?:(?:the )?(?:shape|form) of )?(?:an? |the )?(?:${SHAPED})(?:[- ]shaped?| frame)?|(?:give ${PHOTO.replace('thing', 'thing2')}|add|with) (?:an? )?(?<edge>round(?:ed)?|soft(?:er)?|torn|ripped|ragged|straight|square|sharp|plain) (?:corners?|edges?)|(?<round>round|soften) (?:off )?(?:the |its )?(?:corners?|edges?)(?: (?:of|on) ${PHOTO.replace('thing', 'thing3')})?|(?<tear>tear|rip) (?:the |its )?edges?(?: (?:of|on) ${PHOTO.replace('thing', 'thing4')})?|(?:take|remove|get rid of) (?:off )?(?:the |its )(?<off>circle|arch|heart|shape|torn edges?|round(?:ed)? corners?)(?: off)?|crop (?:in)?to an? ${SHAPED.replace('shape', 'shape2')}`, ({ thing, thing2, thing3, thing4, shape, shape2, edge, round, tear, off }, ctx) => (off && !wears(off, ctx) ? null : { thing: thisPhoto(thing ?? thing2 ?? thing3 ?? thing4), shape: off ? 'plain' : round ? 'rounded' : tear ? 'torn' : shapeSaid(shape ?? shape2 ?? edge) })),
  say('mirror', 'photo', `(?:mirror|flip) ${PHOTO}(?: over| around)?(?: (?<way>(?:from )?(?:left to right|side to side|top to bottom)|horizontally|vertically|sideways|across))?|(?:show|make) ${PHOTO.replace('thing', 'thing2')} (?:mirrored|flipped|the other way (?:around|round))`, ({ thing, thing2, way }) => ({ thing: thisPhoto(thing ?? thing2), way: /top|vertical/i.test(way ?? '') ? 'down' : 'across' })),
  // ("tilt it" is about the frame, below; "straighten it" of a frame that is tilted puts that straight)
  say('straighten', 'photo', `(?:straighten|level) ${PHOTO}(?: out| up)?(?: (?<much>${LITTLE}))?(?: to the (?<way>left|right))?(?: (?:by )?(?<deg>\\d{1,2}(?:\\.\\d)?) ?(?:degrees?|°))?(?: to the (?<way2>left|right))?|(?:turn|rotate|tilt) ${PHOTO.replace('thing', 'thing2')}(?: (?<much2>${LITTLE}))?(?: to the (?<way3>left|right))?(?: (?:by )?(?<deg2>\\d{1,2}(?:\\.\\d)?) ?(?:degrees?|°))?(?: to the (?<way4>left|right))? (?:in|inside|within) (?:its|the) frame`, ({ thing, thing2, much, much2, way, way2, way3, way4, deg, deg2 }) => { const to = way ?? way2 ?? way3 ?? way4, by = Number(deg ?? deg2 ?? (howMuch(much ?? much2) === 'lot' ? 6 : 2)), exact = deg ?? deg2; return { thing: thisPhoto(thing ?? thing2), by: /left/i.test(to ?? '') ? -by : by, ...(!exact && { loose: true }), ...(!exact && !to && !much && !thing2 && { plain: true }) } }),
  say('fillPage', 'photo', `(?:fill|cover) the (?:whole )?page(?: with ${THING})?|make ${THING.replace('thing', 'thing2')} (?:fill|cover) the (?:whole )?page|(?:make (?:it|this) )?(?:full page|full bleed|edge to edge)`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('cutOut', 'photo', `cut (?:it|this|them|him|her) out|cut out (?:the background|${THING})|(?:remove|take out|get rid of|erase) the background(?: (?:of|from) (?:(?:this|that|my|our) (?:photo|picture|image)|${THING.replace('thing', 'thing2')}))?`, ({ thing, thing2 }) => ({ thing: /background/.test(thing ?? '') ? undefined : thing ?? thing2 })),
  say('swap', 'photo', `(?:swap|replace|change|switch) ${THING} (?:for|with|to) (?:another|a different|a new)(?: (?:one|photo|picture))?|(?:swap|replace|change) (?<thing2>the (?:photo|picture))|(?:use |try )?(?:another|a different) (?:photo|picture)|swap it`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('swap', 'photo', `(?:swap|replace|change|switch) ${THING} (?:for|with|to) (?:the (?:one|photo|picture)) (?:of|with|showing) (?<other>.{2,60})`, ({ thing, other }) => ({ thing, other })),

  // a drawing
  say('redraw', 'drawing', `(?:draw|make|do) ${THING} again(?:,? (?:but )?(?<how>.{2,120}))?|redraw ${THING.replace('thing', 'thing2')}(?:,? (?:but )?(?<how2>.{2,120}))?`, ({ thing, thing2, how, how2 }) => ({ thing: thing ?? thing2, how: how ?? how2 ?? '' })),
  // ("change the drawing", "another drawing", "swap a drawing": the one that is there)
  say('redraw', 'drawing', '(?:change|swap|replace) (?:a|the|this|that) (?:drawing|illustration)|(?:(?:use|try|give me|show me|i want|i[\'’]?d like) )?(?:another|a different|a new|other) (?:drawing|illustration)s?', () => ({ thing: 'the drawing', how: '', to: '', swap: true })),
  say('redraw', 'drawing', `(?:swap|replace) ${THING}(?: (?:for|with) (?<to>.{2,120}))?`, ({ thing, to }) => ({ thing, how: '', to: /^(?:another|something else|a different|a new)(?: (?:one|drawing|picture))?$/i.test(to ?? '') ? '' : to ?? '', swap: true })),
  say('recolorDrawing', 'drawing', `(?:use|give ${THING}|put (?<thing2>it) in) (?:our|the page[\'’]?s|the design[\'’]?s|the same) colou?rs(?: (?:on|for|in) (?<thing3>it|this|${THE}))?`, ({ thing, thing2, thing3 }) => ({ thing: thing ?? thing2 ?? thing3, own: true })),
  say('draw', 'page', '(?:draw|sketch|paint) (?<describe>(?!(?:it|this|that|them|these|those)(?![\\p{L}]))(?:an? |some |two |three |a few |more )?(?!.*(?: again))[\\p{L}].{2,200})', ({ describe }) => ({ describe })),

  // words
  say('words', 'found', '(?:change|replace|switch|make) ["“](?<from>[^"”]{1,200})["”] (?:to|with|into|say) ["“](?<to>[^"”]{1,200})["”]', ({ from, to }) => ({ from, to })),
  say('words', 'found', '(?:change|replace) (?<from>[^"“”]{2,80}?) (?:to|with) (?<to>[^"“”]{1,120})', ({ from, to }) => (isIt(from) || isPageWord(from) || A_LOOK.test(to) || saysLook(to) && !saysLook(from) ? null : { from, to, exact: true })),
  // "change March 6 to March 7", and the page says "Sat 6 March"
  say('words', 'facts', '(?:change|move|switch) (?<from>[^"“”]{3,40}?) to (?<to>[^"“”]{3,40})', ({ from, to }, ctx) => { const page = pageOfCtx(ctx), day = page && meantOf(daysOn(page), 'day|date'), [was, had, next] = [day?.text ?? '', from, to].map((one) => readFacts(one, ctx.now)); return next?.day?.full && Object.keys(next).length === 1 && had?.day?.full && had.day.bare === was?.day?.bare ? { facts: next } : null }),
  // "change the date from October 8 to October 9"
  say('words', 'found', '(?:change|move|switch) (?:the |our )?(?:date|day|time|start|end|place|address|venue|location|names?|title|price|phone|number|email) from ["“]?(?<from>[^"“”]{1,80}?)["”]? to ["“]?(?<to>[^"“”]{1,120})["”]?', ({ from, to }) => ({ from, to, exact: true })),
  // "rename Lou to Lou Ann", "Otis is spelled Ottis"
  say('words', 'found', 'rename (?<from>[^"“”]{2,80}?) (?:to|as) (?<to>[^"“”]{1,120})|(?<from2>[^"“”]{2,40}?) (?:is|should be) (?:spelled|spelt|written)(?: as)? (?<to2>[^"“”]{1,60})', ({ from, to, from2 = from, to2 = to }) => (isIt(from2) || isPageWord(from2) || /^(?:the|my|our|his|her|their) /i.test(from2) || /^(?:wrong|with|right|like|in|incorrectly|correctly)(?![\p{L}])/iu.test(to2) ? null : { from: from2, to: to2, exact: true })),
  // "change the time to 16h", "16 Uhr", "a las 18:00", where the page has its time the way they write it
  say('words', 'found', `(?:change|move|switch|set) the (?:time|start) to (?<p>${OWN_CLOCK})`, ({ p }, ctx) => { const own = pageOfCtx(ctx)?.parts.filter((o) => /^(?:time|hours)$/i.test(o.partName ?? '') && ONE_CLOCK.test(wordsOf(o))) ?? [], was = own.length === 1 ? wordsOf(own[0]) : null, lead = was && !/^\p{L}/u.test(p) ? /^(?:\p{L}+ )+(?=\d)/u.exec(was)?.[0] ?? '' : ''; return was ? { from: was, to: `${lead}${p}`, exact: true } : null }),
  // "change the name to Sam", where the name stands in a line with other words (plainly.mjs)
  say('words', 'found', `(?:(?:change|replace|switch|set) (?:the|his|her|their|my|our) names? (?:to|with)|(?:his|her|their|the|my|our) names? (?:is|are|should be|has to be)(?: actually| now)?) (?<p>[^"“”]{1,60})`, ({ p }, ctx) => { const { from } = A_LOOK.test(p) || oneColor(p) || fontNamed(p) || NO_NAME.test(p) || isRemark(p) ? {} : nameSaid(p, ctx) ?? {}; return from ? { from, to: p.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) } : null }),
  say('words', 'words', `(?:change|replace|switch|set) (?<thing>the (?:title|headline|heading|header|name|line)) (?:to|with) (?<p>[^"“”]{1,120})`, ({ thing, p }, ctx) => (/name$/i.test(thing) && nameSaid(p, ctx)?.none || A_LOOK.test(p) || oneColor(p) || fontNamed(p) || /^\d+(?: ?(?:pt|px|points?))?$/i.test(p) || /^(?:the|something|another|a (?:different|new)) /i.test(p) || (/name$/i.test(thing) ? isRemark : saysLook)(p) ? null : { thing, to: p, whole: true })),
  say('words', 'words', `(?:make|change|have) ${THING} (?:say|to say|read|to read) (?:["“](?<q>[^"”]{1,300})["”]|(?<p>[^"“”]{1,120}))`, ({ thing, q, p }) => (/^(?:some|any)thing(?!\p{L})/iu.test(p ?? '') ? null : { thing, to: q ?? p, whole: true })),
  say('words', 'words', `(?:change|replace|switch|set) ${THING} (?:to|with) ["“](?<q>[^"”]{1,300})["”]`, ({ thing, q }) => ({ thing, to: q, whole: true })),
  // "it's at The Crown not the anchor": a place, a day or a time for the one that stands there
  say('words', 'facts', '(?<to>.{4,120}?),? (?:(?:and )?not|instead of)(?: (?<how>at|on|in))? (?<from>[^"“”]{1,80})', ({ to: said, from, how }, ctx) => { const page = pageOfCtx(ctx), nth = page && sameMonth(page, said, from), to = nth ?? said, next = page && !/(?<!\p{L})(?:not|is|are) *$/iu.test(to) && (readFacts(to.replace(/,? now$/i, ''), ctx.now) ?? readFacts(to.replace(/,? now$/i, '').replace(/^(it(?:['’]s| is)) (?=(?:the )?\p{Lu})/u, '$1 at '), ctx.now)); return next && !next.quiet && !next.loose && !next.reply && !next.names && Object.keys(next).length === 1 && (nth || insteadOf(page, next, from, how)) ? { facts: next.place ? { place: { ...next.place, not: from.trim() } } : next } : null }),
  say('words', 'found', '(?:(?:(?:the|our|my|his|her|their) [\\p{L}\'’ ]{2,30}?|it|that|this|we|he|she|they)(?: (?:is|are|starts?|begins?|opens?|(?:should|must|has to|needs to) (?:be|say|read|start))|[\'’](?:s|re))(?: (?:at|on|for|with|by|from|called|spelled|turning))?|for|from|with|by) (?<to>[^"“”]{1,80}?),? (?:(?:and )?not|instead of)(?: (?:at|on|for|with|by|from))? (?<from>[^"“”]{1,80})', ({ from, to }, ctx) => {
    if (/\bnot\b/i.test(to)) return null
    // ("she's the founder not the owner", of a card that says "Owner")
    const said = (words) => ctx.pages.some(({ parts }) => parts.some((o) => alone(words, 'giu').exec(wordsOf(o)))), short = from.replace(/^(?:the|an?) (?=\S)/i, ''), bare = short !== from && !said(from) && said(short)
    return { from: bare ? short : from, to: to.replace(/,? now$/i, '').replace(bare ? /^(?:the|an?) (?=\S)/i : /^$/, ''), word: true }
  }),
  // a dish's price: "make the lamb 24", "soup is $10", "the bread costs 5"
  say('words', 'words', '(?:(?:make|change|set|put) )?(?<dish>[^"“”\\d]{2,60}?)(?:[\'’]s)?(?: price)?(?: (?:is|are|costs?|to|at|for|now))* (?<price>[$€£]? ?\\d{1,4}(?:[.,]\\d{1,2})?(?: ?€)?)(?: now| each)?', ({ dish, price }, ctx) => priceOf(dish, price, ctx)),
  // "the title should be Summer sale"
  say('words', 'words', '(?:the|our|my) (?:title|headline|heading) (?:(?<says>should (?:say|read)|needs to say|has to say|must say)|should be|is|has to be) (?<p>[^"“”]{2,80})', ({ says, p }) => (/^(?:not|too|so|very|more|less|a (?:bit|little|lot)|in|on|at|under|above|below)(?!\p{L})/iu.test(p) || !says && !/\p{Lu}/u.test(p) || /^something(?!\p{L})/iu.test(p) ? null : { thing: 'the headline', to: p.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), whole: true })),
  // "his name is Samuel", where the design has a place for one name
  say('words', 'words', "(?:his|her|their|the) name (?:is|should be|has to be)(?: actually| now)? (?<p>[^\"“”]{1,60})", ({ p }, ctx) => (/^(?:wrong|too|not|on|in|missing|bigger|spelled|spelt|misspelled)(?!\p{L})/iu.test(p) || isRemark(p) || /^\P{Lu}+$/u.test(p) && p.split(' ').length > 3 || pageOfCtx(ctx)?.parts.filter((o) => /^name$/i.test(o.partName ?? '') && wordsOf(o)).length !== 1 ? null : { thing: 'the name', to: p.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), whole: true })),
  // "he is turning 6", "it's 30% off now", "cookies are $3": the one place that says so (plainly.mjs)
  say('words', 'found', '.+', (_, ctx, whole) => { const page = pageOfCtx(ctx); for (const one of page ? [page, ...setOf(ctx.pages, page).filter(({ id }) => id !== page.id)] : []) { const found = ageSaid(whole, one) ?? sumSaid(whole, one) ?? codeSaid(whole, one); if (found?.from) return found } return null }),
  say('addWords', 'page', '.+', (_, ctx, whole) => { const text = sumSaid(whole, pageOfCtx(ctx))?.add; return text ? { text } : null }),
  // a fact of the page: its day, its time, where it is, who to reply to, whose it is (facts.mjs reads it, from the words as they were typed)
  // ("also Sunday May 2" beside the day that is there is a line of its own, as they said it)
  say('addWords', 'page', '(?:on |at )?(?<text>(?!(?:it|that|we|the|our|move|change|make|set|put|add|reply|rsvp|call|text|email)(?![\\p{L}])).{3,120})', ({ text }, ctx) => { const facts = ctx.again && ctx.facts(), page = facts && pageOfCtx(ctx); return page && !facts.reply && !facts.names && !facts.quiet && !facts.day?.none && ['day', 'time', 'place'].some((kind) => facts[kind] && saysSuch(page, { [kind]: facts[kind] })) ? { text: text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) } : null }),
  say('words', 'facts', '.+', (_, { facts }) => (facts() ? { facts: facts() } : null)),
  say('rewrite', 'words', `(?:make ${THING} |(?:say|write) (?<thing2>it) )?(?:${LITTLE} )?(?<how>shorter|friendlier|funnier|simpler|clearer|longer|warmer|more (?:formal|friendly|personal|fun|polite|direct)|less (?:formal|wordy))`, ({ thing, thing2, how }) => ({ thing: thing ?? thing2, how: how.toLowerCase() })),
  say('rewrite', 'words', `(?:(?:translate|put|write|say) ${THING} )?(?:in|into|to) (?<how>spanish|french|german|italian|portuguese|dutch|polish|swedish|danish|norwegian|finnish|turkish|japanese|korean|chinese|hindi|ukrainian|russian|greek|czech|english)`, ({ thing, how }) => ({ thing, how: `in ${how[0].toUpperCase()}${how.slice(1).toLowerCase()}` })),
  say('rewrite', 'words', '(?:rewrite|reword|rephrase) (?<thing>it|this|that|these|the .{2,40})|say (?:it|this) (?:another|a different) way', ({ thing }) => ({ thing, how: 'another way' })),
  say('addWords', 'page', '(?:add|write|put) ["“](?<text>[^"”]{1,300})["”](?: (?<side>under|below|above|over|beside|next to) (?<by>the .{2,40}|it|this))?(?: at the (?:bottom|end|foot))?(?: (?:on|to) (?:it|the page|this page|(?<only>(?:the|this) (?:invitation|flyer|poster|card|menu|post|story))(?: only)?))?', ({ text, side, by, only }) => ({ text, ...(only && { only: true }), ...(side && { side: /above|over/i.test(side) ? 'above' : /beside|next/i.test(side) ? 'beside' : 'under' }), ...(by && { by }) })),
  say('addWords', 'page', '(?:add|write|put(?: in)?) (?:a|another|one more) (?:new )?line(?: that says|that reads|,? saying|,? reading|:| with(?= ["“]))[: ]*["“]?(?<text>[^"“”]{2,200})["”]?', ({ text }) => ({ text: text.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()) })),
  say('addWords', 'page', '(?:add|put|include|write|show) (?:our|my|the) (?:insta(?:gram)?|tik ?tok|facebook|twitter|threads|youtube|handle)(?: (?:handle|page|account))?(?: (?:is|on it))?:? (?<text>@[\\p{L}\\p{N}_.]{2,40})', ({ text }) => ({ text })),
  say('addWords', 'page', '(?:add|write|put in) (?<what>(?:the |our |my |an? )(?:address|date|time|website|phone number|email|hashtag|price|name|location|dress code|rsvp(?: line)?|deadline|line (?:about|for|that says) .{2,80}|sentence (?:about|for) .{2,80}))(?: (?<side>under|below|above|beside) (?<by>the .{2,40}|it|this))?', ({ what, side, by }) => ({ what, ...(side && { side: /above/i.test(side) ? 'above' : /beside/i.test(side) ? 'beside' : 'under' }), ...(by && { by }) })),
  say('font', 'words', `(?:(?:set|put|make|change|write) ${THING} (?:in|to|into) (?<name>[\\p{L}0-9 ]{3,30}?)(?: font)?|use (?<name2>[\\p{L}0-9 ]{3,30}?)(?: font)?(?: (?:for|on) (?<thing2>it|this|these|${THE}))?)`, ({ thing, thing2, name, name2 }) => { const font = fontNamed(name ?? name2); return font && { thing: thing ?? thing2, font: font.name } }),
  say('font', 'words', `(?:(?:make|set|put|change|turn|try) ${THING} (?:in|to|into) |use |try |i want |give me |show me )(?:an? |some )?(?<like>[\\p{L}][\\p{L} -]{2,30}?) (?:fonts?|typefaces?|lettering)(?: (?:for|on) (?<thing2>it|this|these|${THE}))?`, ({ thing, thing2, like }) => (/^(?:(?:some |an)?other|different|new|same|our|the|that|this|nicer?|better)(?![\p{L}])/iu.test(like) || !findFonts(like).length ? null : { thing: thing ?? thing2, like: like.toLowerCase() })),
  say('font', 'words', `(?:(?:try|show me|use|give me|i want) )?(?:another|a different|a new|some other|some different|some new|other|different|new) fonts?(?: (?:for|on) ${THING})?|(?:change|swap|switch) (?:the|its) fonts?(?: of ${THING.replace('thing', 'thing2')})?`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('font', 'words', 'match (?<as>the (?:names?|title|headline|heading|date|other words|rest))(?:[\'’]s font)?|(?:use |make (?:it|this) )?the same font as (?<as2>the .{2,30})', ({ as, as2 }) => ({ as: as ?? as2 })),
  say('textStyle', 'words', `(?:(?:make|change|turn|switch) ${THING} (?:to |into )?|(?:set|put) ${THING.replace('thing', 'thing2')} in |in )?(?<no>not |no )?(?<how>bold|bolder|italics?|upright|all capitals|all caps|capitals|caps|uppercase|lowercase|underlined|regular|normal|plain)`, ({ thing, thing2, no, how }) => styleSaid(how, Boolean(no), thing ?? thing2)),
  say('textStyle', 'words', `(?:put |leave |add )?(?:${LITTLE} )?(?<more>more|less) (?:space|room) between (?:the |its )?(?<of>letters|lines)(?: (?:of|in) ${THING})?|(?:space (?:out )?the (?<of2>letters|lines)(?: out)?)`, ({ more, of, of2, thing }) => ({ thing, spacing: (of ?? of2).toLowerCase(), more: !/less/i.test(more ?? 'more') })),
  say('fitWords', 'words', `(?:make|get|let) (?:${THING}|the text) (?:fit|fit (?:in|on) (?:the|its) (?:box|page|line))|fit (?:the )?(?<thing2>words|text|it|them) (?:to|in|into) (?:the|its) (?:box|page)|make (?:everything|it all) fit`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('textSize', 'words', `(?:make ${THING} |set ${THING.replace('thing', 'thing2')} (?:in|to|at) )?(?:size )?(?<size>\\d{1,3}(?:\\.\\d)?) ?(?<unit>pt|points?|px)?`, ({ thing, thing2, size, unit }, _, whole) => (unit || /^(?:size|make|set)/i.test(whole) ? { thing: thing ?? thing2, size: Number(size), unit: /^px$/i.test(unit ?? '') ? 'px' : unit ? 'pt' : null } : null)),

  // anything on a page
  say('grow', 'any', `(?:make ${THING} )?(?<much>${LITTLE} )?(?<way>bigger|larger|smaller)(?: ${LITTLE})?`, ({ thing, way }, _, whole) => ({ thing, by: /small/i.test(way) ? 'smaller' : 'bigger', much: howMuch(whole), ...(/^(?:all )?(?:of )?(?:the )?(?:words|text|letters|lettering)$/i.test(thing ?? '') && { all: true }) })),
  // "make the headline stand out more": larger, and in bold where there is no room (act.mjs textSize)
  say('grow', 'any', `(?:make|let|have) ${THING} (?:(?<much>${LITTLE}) )?(?:more )?(?:to )?(?:stand out|pop(?: out)?|jump out|(?:be )?(?:more )?(?:prominent|visible|noticeable|eye[- ]catching|important))(?: (?:more|better|a (?:little|bit|lot)(?: more)?))?`, ({ thing }, _, whole) => (isPageWord(thing) ? null : { thing, by: 'bigger', much: howMuch(whole), stand: true })),
  say('grow', 'any', `make ${THING} (?<times>twice|three times|half) (?:as (?:big|large)|the size)|(?:double|halve) (?:its|the) size|half the size|twice (?:as big|the size)`, ({ thing }, _, whole) => ({ thing, times: /three/i.test(whole) ? 3 : /twice|double/i.test(whole) ? 2 : 0.5 })),
  say('color', 'any', `(?:make|colou?r|paint|turn|change) ${THING}(?: to| into)? ${COLOR}`, ({ thing, color }) => { const one = oneColor(color); return DARKER.test(color) ? { thing, shift: color.toLowerCase() } : one && { thing, color: one.hex, said: color } }),
  say('color', 'any', `(?:${LITTLE} )?(?<shift>darker|lighter)`, ({ shift }) => ({ shift: shift.toLowerCase() })),
  say('color', 'any', `change the colou?r (?:of ${THING} )?to ${COLOR}`, ({ thing, color }) => { const one = oneColor(color); return one && { thing, color: one.hex, said: color } }),
  say('color', 'any', '(?:make (?:it|them|these) )?(?:the )?(?:same colou?r as|match) (?<as>the .{2,30})', ({ as }) => ({ as })),
  say('color', 'any', '(?:(?:change|pick|try|give (?:it|them)) )?(?:another|a different|a new) colou?r|change (?:the|its) colou?r', () => ({})),
  say('fade', 'any', `(?:fade ${THING}(?: (?:out|back))?(?: ${LITTLE})?|make ${THING.replace('thing', 'thing2')} (?:${LITTLE} )?(?:more )?(?:see[- ]through|transparent|faint(?:er)?)|(?:more )?see[- ]through)`, ({ thing, thing2 }, _, whole) => ({ thing: thing ?? thing2, much: howMuch(whole) })),
  say('fade', 'any', `make ${THING} (?:less see[- ]through|solid|opaque|stronger|(?<pct>\\d{1,3}) ?% (?<what>see[- ]through|transparent|solid|opaque))`, ({ thing, pct, what }, _, whole) => ({ thing, to: pct ? (/solid|opaque/i.test(what) ? Number(pct) : 100 - Number(pct)) / 100 : /less/i.test(whole) ? null : 1, ...(/less/i.test(whole) && { less: true }) })),
  say('move', 'any', `(?:move|nudge|push|shift|bring|drag) ${THING} (?:${LITTLE} )?(?:to the |further |more )?(?<way>up|down|left|right|higher|lower)(?: ${LITTLE}| more| further)?|(?:${LITTLE} )?(?<way2>higher|lower)|(?:${LITTLE} )?(?:more )?to the (?<way3>left|right)`, ({ thing, way, way2: other, way3, way2 = other ?? way3 }, _, whole) => ({ thing, way: { higher: 'up', lower: 'down' }[(way ?? way2).toLowerCase()] ?? (way ?? way2).toLowerCase(), much: howMuch(whole) })),
  say('move', 'any', `(?:put|move|place|center) ${THING} (?:(?:in|at|to|on) (?:the )?)(?<spot>middle|center|top left|top right|bottom left|bottom right|top|bottom|left|right)(?: corner)?(?:(?<=left|right) (?:hand )?side)?(?: of the page)?`, ({ thing, spot }) => ({ thing, spot: WHERE[spot.toLowerCase()] })),
  say('turn', 'any', `(?:turn|flip|put) ${THING} upside down`, ({ thing }) => ({ thing, by: 180 })),
  say('turn', 'any', `(?:tilt|rotate|turn) ${THING}(?: (?<much>${LITTLE}))?(?: (?:to the )?(?<way>left|right))?(?: (?:by )?(?<deg>-?\\d{1,3}) ?(?:degrees?|°))?|(?<flat>straighten) ${THING.replace('thing', 'thing2')}(?: out| up)?`, ({ thing, thing2, much, way, deg, flat }) => (flat ? { thing: thing2, to: 0 } : { thing, by: (deg ? Number(deg) : much ? (howMuch(much) === 'lot' ? 20 : 4) : 6) * (/left/i.test(way ?? '') ? -1 : 1) })),
  say('order', 'any', `(?:put|move|send|bring|push) ${THING} (?:(?<way>behind|in front of|under|over|on top of) (?<than>the .{2,30}|everything(?: else)?|it)|(?:to the )?(?<end>front|back|forward|backward|forwards|backwards))|(?<end2>bring forward|send back|bring to front|send to back)`, ({ thing, way, than, end, end2 }) => (/^(?:under|over)$/i.test(way ?? '') && (pieceSaid(than) || pieceSaid(thing) || /(?:title|headline|heading|names?|words|text|reply|rsvp|line)$/i.test(than ?? '')) ? null : { thing, to: way ? (/behind|under/i.test(way) ? 'behind' : 'front of') : /front|forward/i.test(end ?? end2) ? 'front' : 'back', ...(than && !/^everything|^it$/i.test(than) && { than }) })),
  say('align', 'many', `(?:line|align) ${THING}(?: up)?(?: (?:on|to|at|along) (?:the |their )?(?<side>left|right|top|bottom|middle|center)s?)?|line (?:them|these) up`, ({ thing, side }) => ({ thing, side: side?.toLowerCase() ?? null })),
  say('align', 'any', `(?:cent(?:er|re)) ${THING}|align (?:it )?(?<side1>left|right|cent(?:er|re))|align ${THING.replace('thing', 'thing2')} (?:(?:to|on|at) the )?(?<side2>left|right|cent(?:er|re))(?: (?:side|edge))?`, ({ thing: one, thing2, side1, side2, thing = one ?? thing2, side = side1 ?? side2 }) => ({ thing, side: side ? side.toLowerCase().replace('centre', 'center') : 'center', page: true })),
  say('space', 'many', `space ${THING}(?: out)?(?: evenly)?(?: (?<way>across|down|sideways|up and down))?|(?:even out|even up) the (?:spaces|gaps)|(?:same|equal|even) (?:space|gaps?) between (?:them|these)`, ({ thing, way }) => ({ thing, way: /down/i.test(way ?? '') ? 'down' : way ? 'across' : null })),
  say('group', 'many', `group ${THING}(?: together)?|(?<off>ungroup|let go of) ${THING.replace('thing', 'thing2')}|let go of the group|(?<off2>ungroup)`, ({ thing, thing2, off, off2 }, _, whole) => ({ thing: thing ?? (/the group/i.test(thing2 ?? '') ? undefined : thing2), off: Boolean(off ?? off2) || /^let go/i.test(whole) })),
  say('lock', 'any', `(?<off>un)?lock ${THING}(?: (?:in place|down))?`, ({ thing, off }) => ({ thing, off: Boolean(off) })),
  say('copyThing', 'any', `(?:copy|duplicate) ${THING}|(?:make |add |put )?another (?:one )?(?:of these|of those|of them|of it|one|like (?:it|this))(?: (?:on|to) the (?<side>left|right|top|bottom))?|another ${'(?<what>[\\p{L}]+)'}(?: (?:on|to) the (?<side2>left|right))?`, ({ thing, side, side2, what }) => (what && !/^(?:one)$/i.test(what) ? { thing: `the ${what}`, side: side2 ?? null } : { thing, side: (side ?? side2)?.toLowerCase() ?? null })),
  // "remove the marshmallows line", 'take out “bring a towel”': the one line that has these words, whole when they name the line, else the words alone
  say('remove', 'any', '(?:remove|delete|erase|take (?:out|off|down)|get rid of|drop|cut|lose) (?:["“](?<quote>[^"”]{2,200})["”]|(?:the |that )?(?:(?:line|part|bit|sentence) (?:about|with|that says|on|saying) (?<about>[^"“”]{2,80})|(?<line>[^"“”]{2,80}?) (?:line|part|bit|sentence)))', ({ quote, about, line }, ctx) => lineWith(pageOfCtx(ctx), quote ?? (about ?? line).replace(/^(?:the|our|my) /i, ''), Boolean(quote))),
  // "remove Black tie": words that are a line of the page
  say('remove', 'any', '(?:remove|delete|erase|take (?:out|off|down)|get rid of|drop) (?<said>[^"“”]{2,80})', ({ said }, ctx) => (pageOfCtx(ctx)?.parts.filter((o) => wordsOf(o) && same(wordsOf(o)) === same(said)).length === 1 ? { thing: `the ${said}` } : null)),
  say('remove', 'any', `(?:remove|delete|erase|take (?:out|off|down)|get rid of|drop) ${THING}|take ${THING.replace('thing', 'thing2')} (?:out|off)`, ({ thing: thing1, thing2 }, ctx) => { const thing = thing1 ?? thing2, page = pageOfCtx(ctx); return /^(?:the |their |our )?names?$/iu.test(thing) && page && thingsSaid(page, 'the name').some((o) => !/^(?:name|first|second|to)$/i.test(o.partName ?? '') && !ANY_NAME.test(wordsOf(o).replace(/\s+/g, ' ').trim())) ? null : { thing } }),
  // words to put on it, said without quotation marks: "add black tie", "put Kids welcome on it"
  say('addWords', 'page', '(?:(?:add|include|mention|write) (?:that )?|(?:(?:also|please) )?(?<put>put|say) (?:that )?|it should (?:also )?say (?:that )?)(?<text>[^"“”]{3,120}?)(?: (?<side>under|below|above) (?<by>the .{2,40}|it|this))?(?<on> (?:on|to|at the bottom of) (?:it|the (?:page|design|invitation|flyer|poster|card|menu|post|story)|this(?: page)?)| at the (?:bottom|end|foot))?(?: (?:too|as well))?', ({ put, text, side, by, on }, _, whole) => (WORDS_TO_ADD(text) && (!put || on || /^say/i.test(put)) && (on || !/ (?:to|in|into) (?:my|our|the) \p{L}+$/iu.test(whole)) ? { text: text.replace(/^(?:the |a )?price(?: is| of|:)? (?=[$€£] ?\d)/iu, '').replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), ...(/ (?:the|this) (?!page|design|(?:bottom|end|foot)$)/i.test(on ?? '') && { only: true }), ...(side && { side: /above/i.test(side) ? 'above' : 'under' }), ...(by && { by }) } : null)),
]
// what somebody wants printed, and not a thing to be drawn, found, set up or thought of
const A_THING = /(?<!\p{L})(?:photos?|pictures?|images?|drawings?|illustrations?|logos?|borders?|frames?|backgrounds?|colou?rs?|space|room|margins?|pages?|icons?|qr|codes?|shapes?|lines?|arrows?|tables?|charts?|graphs?|gradients?|shadows?|textures?|patterns?|stickers?|sticky|notes?|cards?|columns?|lanes?|rows?|votes?|voting|tasks?|timers?|comments?|labels?|buttons?|links?|video|music|sound|animation|integrations?|connectors?|agents?|recipes?|members?|teammates?|people to|slides?|slate|board|boards|template|component|details?|information|info|text|words|something|anything|stuff|more|fonts?|emoji|confetti|balloons?|flowers?|stars|hearts|leaves)(?!\p{L})/iu
/** The one line of a page with these words in it: { thing } the whole line, or { thing, words } when it says more than what they quoted. Null when there is none, or more than one. */
function lineWith(page, said, quoted) {
  const plain = (words) => same(words).replace(/[.!,]+$/, ''), found = page?.parts.filter((o) => kindOf(o) === 'words' && (plain(wordsOf(o)) === plain(said) || wordAt(wordsOf(o), plain(said)) >= 0)) ?? []
  if (found.length !== 1) return null
  const whole = !quoted || plain(wordsOf(found[0])) === plain(said)
  return { thing: `the ${wordsOf(found[0])}`, ...(!whole && { words: said.replace(/[.!,]+$/, '') }) }
}
/** "The 19th, not the 18th" on a page of one day: that day of the same month, else null. */
function sameMonth(page, to, from) {
  const nth = (words) => /(?:^| )the (\d{1,2})(?:st|nd|rd|th)$/i.exec(words.trim())?.[1] ?? null, days = [...new Set(daysOn(page).map((one) => readFacts(one.text)?.day?.bare))]
  return nth(to) && nth(from) && days.length === 1 && days[0]?.endsWith(` ${nth(from)}`) ? days[0].replace(/\d+$/, nth(to)) : null
}
/** "It's on the 4th" of a page that says April 3 is April 4, and "the ceremony starts at 4:30" is the line "Ceremony at 4" where there is one. */
function ofThisPage(facts, text, ctx) {
  const page = facts?.day || facts?.time ? pageOfCtx(ctx) : null
  if (!page) return facts
  const nth = facts.day ? /^(?:(\p{L}+day),? )?the (\d{1,2})(?:st|nd|rd|th)$/iu.exec(facts.day.line) : null, was = nth && meantOf(daysOn(page), 'day|date')
  const said = was && !was.several ? readFacts(was.text, ctx.now)?.day : null, [, month, day] = /^(\p{L}+) (\d{1,2})(?!\d)/u.exec(said?.bare ?? '') ?? []
  if (month) {
    const n = Number(nth[2]), at = MONTHS.indexOf(month), other = n < Number(day) ? MONTHS[(at + 1) % 12] : MONTHS[(at + 11) % 12], next = readFacts([nth[1], `${month} ${n}`, said.year].filter(Boolean).join(', '), ctx.now)?.day
    // ("the 2nd", of a page that says April 30: which month is not ours to say)
    if (Math.abs(n - Number(day)) > 20) return { ...facts, day: { ...facts.day, which: [`${month} ${n}`, `${other} ${n}`] } }
    // (the month is the page's, and so is the order of the two)
    if (next) { const { order: _, ...day } = next; return { ...facts, day } }
  }
  const [, of] = facts.time && !facts.time.of ? /^\s*(?:the |our )?(ceremony|party|show|wedding|shower)(?!\p{L})/iu.exec(text) ?? [] : []
  return of && new RegExp(`(?<!\\p{L})${of}(?: (?:starts?|begins?|is))?(?: at)? \\d`, 'iu').test(page.parts.map(wordsOf).join('\n')) ? { ...facts, time: { ...facts.time, of: of.toLowerCase() } } : facts
}
/** Whether what they say it is not stands on the page as what this fact is: its place, its day or its time. */
function insteadOf(page, facts, from, how) {
  const [kind] = Object.keys(facts), was = kind === 'place' ? [placeOn(page)] : kind === 'day' ? daysOn(page) : timesOn(page)
  // (a line that says "in the orchard" is changed word for word)
  if (kind === 'place' && how && was[0] && wordAt(was[0].text, `${how} ${from}`) >= 0) return false
  return was.some((one) => one && (one.several ?? [one]).length === 1 && ([from, from.replace(/^(?:the|our|a) (?=\S{3})/i, '')].some((words) => wordAt(one.text, words) >= 0) || kind !== 'place' && Boolean(readFacts(from)?.[kind]) && same(readFacts(from)[kind].bare ?? readFacts(from)[kind].from) === same(kind === 'day' ? readFacts(one.text)?.day?.bare : one.from)))
}
/** The price beside a dish of a menu, and what it is now, with the money sign it had. */
function priceOf(dish, price, ctx) {
  const page = pageOfCtx(ctx), name = same(dish).replace(/^the (?:price of )?(?:the )?/, '')
  const found = page?.parts.filter((o) => /^dish \d+$/i.test(o.partName ?? '') && (same(wordsOf(o)) === name || wordAt(wordsOf(o), name) >= 0)) ?? []
  const beside = found.length === 1 ? page.parts.find((o) => same(o.partName) === same(found[0].partName).replace('dish', 'price')) : null
  if (!beside || !/^\s*[$€£]? ?\d/.test(beside.text ?? '')) return null
  // ("the paella is 15", of 14 €: the sign stays where it stands)
  const [, before = '', after = ''] = /^\s*([$€£] ?)?\d[\d.,]*( ?[€£$])?/.exec(beside.text) ?? []
  return { thing: `the ${beside.partName}`, to: /^\d[\d.,]*$/.test(price) ? `${before}${price}${after}` : price, whole: true, of: wordsOf(found[0]) }
}
function WORDS_TO_ADD(text) {
  // (a dress code is no code, and "Note: bring a coat" no note)
  const words = text.trim()
  return !A_THING.test(words.replace(/^(?:please )?note:|(?<!\p{L})dress code(?!\p{L})/iu, '')) && !/^(?:an?|the|some|another|our|my|your|his|her|their|its|it|this|that|these|those|few|several|one|two|three|four|five|\d+) (?!.*\d)/iu.test(words) && /\S\s+\S/u.test(words) && /\p{L}{2,}/u.test(words) && !/[?]/.test(words)
}

function restIsColors(list, asked) {
  let rest = list.toLowerCase()
  for (const { said } of asked) rest = rest.replace(said.toLowerCase(), ' ')
  return !rest.replace(/\b(?:and|with|a|an|the|dark|light|bright|pale|deep)\b|[,\s]/g, '')
}
const inList = (label) => { const one = SIZES.find(({ name }) => name.toLowerCase() === label.toLowerCase()); return one ? { ...boxOf(one), said: saidSize(one).replace(/ in$/, ' inches') } : null }
function kindsIn(list) {
  const parts = list.split(/,\s*(?:and\s+)?|\s+and\s+/i).map((one) => one.trim().replace(/^(?:an?|the|one|another)\s+/i, '')).filter(Boolean)
  const out = parts.map((part) => {
    const size = sizeAsked(part), bare = part.replace(/\b(?:a[3-6]|\d+(?:\.\d+)? ?x ?\d+(?:\.\d+)?(?: ?(?:in|px|mm|cm))?|letter[- ]size)\b/gi, '').trim()
    const kind = kindNamed(bare || part)
    if (!kind) return null
    // the size of that name in the page bar's own list first: "a poster" is the one its Size panel makes
    const page = size ?? inList(kind.label) ?? designSpec([''], { id: kind.id, label: kind.label }).page
    return { kind: kind.id, name: kind.label[0].toUpperCase() + kind.label.slice(1), width: page.width, height: page.height, said: page.said }
  })
  return out.length && out.length <= 6 && out.every(Boolean) ? { sizes: out } : null
}
function pageSizeSaid(said) {
  const size = sizeAsked(said)
  const left = said.replace(/\b(?:din[ -]?)?a[3-6]\b|\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|cm|mm|px|["”])?\s*(?:x|×|by)\s*\d+(?:[.,]\d+)?\s*(?:in(?:ch(?:es)?)?|cm|mm|px|["”])?|\b(?:us )?letter(?:[ -]?size)?\b|\btabloid\b|\bhalf (?:page|sheet|letter)\b|\bsquare\b|\b\d+ ?: ?\d+\b|\bwidescreen\b|\b(?:instagram |insta )?story\b|\b(?:landscape|wide|portrait|tall|vertical|horizontal|sideways)\b|\b(?:instead|please|size|format|shape)\b/gi, '').trim()
  const named = !size && (left || (/^(?:instagram |insta )?story$/i.test(said.trim()) && 'story')) ? kindNamed(left || 'story') : null, page = named && inList(named.label)
  if (page) return { width: page.width, height: page.height, said: page.said, name: named.label[0].toUpperCase() + named.label.slice(1) }
  if (left) return null
  if (size) return { width: size.width, height: size.height, said: size.said }
  const turn = turnAsked(said) ?? (/^(?:wide|landscape|sideways|horizontal)$/i.test(said) ? 'wide' : /^(?:tall|portrait|vertical)$/i.test(said) ? 'tall' : null)
  if (/^letter$/i.test(said)) return { width: 816, height: 1056, said: '8.5 x 11 inches' }
  return turn ? { turn } : null
}
function styleSaid(how, no, thing) {
  const word = how.toLowerCase()
  if (/^bold/.test(word)) return { thing, fontWeight: no ? 400 : 700 }
  if (/^italic/.test(word)) return { thing, fontStyle: no ? 'normal' : 'italic' }
  if (/caps|capitals|uppercase/.test(word)) return { thing, textTransform: no ? 'none' : 'uppercase' }
  if (word === 'lowercase') return { thing, textTransform: no ? 'none' : 'lowercase' }
  if (/^(?:upright|regular|normal|plain)$/.test(word) && !no) return { thing, fontWeight: 400, fontStyle: 'normal', textTransform: 'none' }
  return null
}

// ---- the thing it is about -------------------------------------------------------------------------------------------

const KINDS = { words: ['words', 'note'], photo: ['photo'], drawing: ['drawing', 'photo'], any: ['photo', 'drawing', 'words', 'note'], many: null }
const pointed = (notes, page) => ({ ids: notes.map((o) => o.id), page: page?.id ?? null })

/**
 * Of several pages, the one somebody means who has selected none and named none: for a printer the design's page made for paper, before a
 * post or a story, else the one in view. → { page, chose: 'paper' | 'view' }, for the reply to say so. Null: there is nothing to choose.
 */
function handedOver(row, { pages, selected, given = null, said }, here) {
  // (a page Slatebox selected itself, as it came, was chosen by nobody)
  if (pages.length < 2 || (selected?.page && !(selected.kind === 'page' && selected.page.id === given))) return null
  const from = here ?? (setOf(pages, pages[0]).length === pages.length ? pages[0] : null)
  if (!from) return null
  const printed = row.id === 'print' || (row.id === 'check' && /(?<!\p{L})print/iu.test(said ?? '')), paper = printed && from.size.unit === 'px' ? setOf(pages, from).find(({ size }) => size.unit !== 'px') : null
  return { page: paper ?? from, chose: paper ? 'paper' : 'view' }
}
/** The page a page's action is about: the selected one, the one in view, or the only one. */
const pageOfCtx = ({ pages, selected, page }) => selected?.page ?? pages.find((one) => one.id === page) ?? (pages.length === 1 ? pages[0] : null)
// (what "the name is …" says of the name, and is none: "the name is wrong")
const NO_NAME = /^(?:\d|(?:wrong|too|not|on|in|at|under|above|below|missing|bigger|smaller|spelled|spelt|misspelled|the|something|another|a (?:different|new|bit|little))(?!\p{L}))/iu
const nameSaid = (to, ctx) => { const page = pageOfCtx(ctx); return page ? nameOn([page, ...setOf(ctx.pages, page).filter(({ id }) => id !== page.id)], to) : null }
function whichPage(pages, which, here) {
  const said = String(which).toLowerCase()
  const set = here ? setOf(pages, here) : pages
  const list = set.length > 1 ? set : pages
  if (said === 'this') return here
  // a page alone has no back and no second page; another design on the slate is not its back
  if (here && set.length < 2 && ['front', 'first', 'back', 'second', 'third', 'last'].includes(said)) return null
  const at = { front: 0, first: 0, back: list.length > 1 ? list.length - 1 : null, second: 1, third: 2, last: list.length - 1 }[said] ?? (/^\d$/.test(said) ? Number(said) - 1 : undefined)
  const named = list.filter((page) => wordAt(page.name, said) >= 0 || page.parts.some((o) => kindOf(o) !== 'words' && wordAt(o.artwork?.title ?? '', said) >= 0))
  if (said === 'back') return named.find((page) => /back/i.test(page.name)) ?? (at === null ? null : list[at])
  if (at !== undefined) return at === null ? null : list[at] ?? null
  return named.length === 1 ? named[0] : null
}

/** → { target } or null when what is meant is not there for sure; { ask: true } when there are several pages it may be. */
function aboutOf(row, input, ctx) {
  const { pages, selected, last = [] } = ctx
  let page = pageOfCtx(ctx)
  // (a card's front that is all picture says nothing: what is asked of its words is about the side that has them)
  if (page && !selected && ['addWords', 'remove', 'textSize', 'grow', 'font', 'textStyle', 'color'].includes(row.id) && !isPageWord(input.thing) && !page.parts.some((o) => kindOf(o) === 'words')) page = setOf(pages, page).find(({ parts }) => parts.some((o) => kindOf(o) === 'words')) ?? page
  if (row.about === 'none' || row.about === 'choose') return { target: { ids: [], page: null } }
  if (row.about === 'pages') {
    const one = whichPage(pages, input.which, page)
    return one ? { target: pointed([one.options], one) } : null
  }
  if (row.about === 'page') {
    const meant = pageSaid(ctx.said, ctx, page)
    if (input.onPage) {
      const kind = new RegExp(`^the ${PAGE_WORD}$`, 'i').test(input.onPage) ? meant : null, one = pageCalled(input.onPage, pages, page) ?? kind?.page
      if (one) return { target: pointed([one.options], one) }
      if (!kind) return null
    }
    if (meant?.none && page) return { none: meant.none, target: pointed([page.options], page) }
    if (meant?.page) return { target: pointed([meant.page.options], meant.page) }
    if (meant?.several) return { ask: true, target: { ids: [], page: null } }
    // with a part of the page selected, "it" is that part, not its page
    if (selected && selected.kind !== 'page' && row.strict) return null
    if (['check', 'print', 'download'].includes(row.id)) { const one = handedOver(row, ctx, page); if (one) return { target: pointed([one.page.options], one.page), chose: one.chose } }
    if (page) return { target: pointed([page.options], page) }
    return pages.length > 1 ? { ask: true, target: { ids: [], page: null } } : null
  }
  if (row.about === 'found') {
    if (!input.word) return foundOn(input, ctx, page)
    const where = page ? [page] : pages
    // (whole words only; "not 6" is a 6 that stands alone, never the one in "16" or "6:30", and only when there is one)
    // ("its otto not otis": in the letters they typed, else in any)
    // (the other sides of a card, when the one in view does not say it)
    const says = (one) => one.parts.some((o) => alone(input.from, 'giu').exec(wordsOf(o))), side = page && (!selected || selected.kind === 'page') && !says(page) ? setOf(pages, page).find(says) : null
    const among = selected && ['words', 'note'].includes(selected.kind) ? selected.notes : (side ? [side] : where).flatMap(({ parts }) => parts), named = (flags) => among.filter((o) => alone(input.from, flags).exec(wordsOf(o)))
    const exact = named('gu'), flags = exact.length ? 'gu' : 'giu', found = exact.length ? exact : named('giu')
    if (found.length && [...wordsOf(found[0]).matchAll(alone(input.from, flags))].length !== 1) return null
    return found.length === 1 ? { target: pointed(found, pages.find((one) => one.parts.includes(found[0]))) } : null
  }
  if (row.about === 'facts') {
    // (something else selected, a board note or a photo, is what a short sentence is about)
    if (!page || (selected && !selected.page)) return null
    if (input.facts.loose && timesOn(page).length) return null
    // ("Weekends" is no date and no weekday)
    if (input.facts.day?.full === false && !input.facts.day.which && !/days?(?!\p{L})|^(?:(?:Mon|Tues?|Weds?|Thu(?:rs?)?|Fri|Sat|Sun)\.?(?:,? (?:and|to|&) |, ?| ?[-–/] ?| |$)){2,7}$/iu.test(input.facts.day.line)) return null
    // ("Theo is seven" is his age)
    const { of, from } = input.facts.time ?? {}
    if (of && from && !/noon|midnight|[ap]\.?m|:|clock|past|quarter/i.test(from) && page.parts.some((o) => /^(?:name|first|second|host|to|from)$/i.test(o.partName ?? '') && wordAt(wordsOf(o), of) >= 0)) return null
    if (input.facts.quiet && ctx.choosing?.length) return null
    // (a card's front may say nothing: the page of it that has such a line is the one meant)
    const on = [page, ...setOf(pages, page)].find((one) => saysSuch(one, input.facts)) ?? page
    return on.parts.some((o) => kindOf(o) === 'words') ? { target: pointed([on.options], on) } : null
  }
  const fits = (notes) => notes.length && (!KINDS[row.about] || notes.every((o) => KINDS[row.about].includes(kindOf(o)))) && (row.about !== 'many' || notes.length > 1 || input.off || row.id === 'group')
  const thing = input.thing
  const which = () => (row.id === 'grow' && page ? { target: { ids: [], page: page.id } } : null) // "bigger", and nothing says what: it is asked
  const notesLast = last.length ? pages.flatMap(({ options, parts }) => [options, ...parts]).filter((o) => last.includes(o.id)) : []
  // "the story" is the page that is one, wherever a story stands; the one in view or selected only when a page is all it says
  const byName = ['remove', 'copyThing', 'lock'].includes(row.id) ? pageCalled(thing, pages, page) : null, named = byName ? { page: byName } : isPageWord(thing) ? pageSaid(thing, ctx, page) : null
  if (named?.none && page) return { none: named.none, target: pointed([page.options], page) }
  if (named?.several) return { ask: true, target: { ids: [], page: null } }
  const pageMeant = named?.page ? named.page : selected?.kind === 'page' ? selected.page : isPageWord(thing) ? page : !selected && thing && notesLast.length === 1 && kindOf(notesLast[0]) === 'page' ? pages.find(({ id }) => id === notesLast[0].id) : null
  if (selected?.kind === 'page' && !thing && row.id === 'grow') return which()
  if (pageMeant && (byName || isIt(thing) || isPageWord(thing))) { const whole = ofPage(row, input, pageMeant); if (whole) return whole }
  if (isIt(thing)) {
    if (selected && selected.kind !== 'page') return fits(selected.notes) ? { target: pointed(selected.notes, selected.page) } : null
    if (selected?.kind === 'page') {
      // a page selected and "it" said of a photo or words: only when the page has just one of them
      const own = row.about === 'photo' || row.about === 'drawing' ? selected.page.parts.filter((o) => kindOf(o) === row.about) : []
      return own.length === 1 ? { target: pointed(own, selected.page) } : which()
    }
    const notes = last.length ? pages.flatMap(({ parts }) => parts).filter((o) => last.includes(o.id)) : []
    if (notes.length === last.length && fits(notes)) return { target: pointed(notes, pages.find((one) => one.parts.includes(notes[0]))) }
    if (!thing && row.about !== 'photo') return which()
    const own = page && row.about === 'photo' ? page.parts.filter((o) => kindOf(o) === 'photo') : []
    return own.length === 1 ? { target: pointed(own, page) } : null
  }
  if (/^the (?:background|paper)$/i.test(thing)) return page && row.id === 'lock' ? { target: pointed([page.options], page) } : null
  if (isPageWord(thing)) return null
  // the view is on the ones to choose from, so no page of the slate is: the words are still about one of its designs
  if (!page && ctx.choosing?.length && pages.some((one) => fits(thingsSaid(one, thing)))) return { ask: true, target: { ids: [], page: null } }
  // (the day and the time as their page has them, in a line with other words or on their own: not a weekday in the headline)
  const piece = page && pieceSaid(thing)
  // ("remove the address" with the front of a card in view: it is on the back)
  const at = piece && !pieceOn(page, piece).length ? setOf(pages, page).find((one) => pieceOn(one, piece).length === 1) ?? page : page
  const one = piece && (piece === 'day' || piece === 'time' ? meantOf(pieceOn(at, piece), piece === 'day' ? 'day|date' : 'time|hours') : row.id === 'remove' && pieceOn(at, piece).length === 1 ? pieceOn(at, piece)[0] : null)
  const found = one?.o ? [one.o] : page ? thingsSaid(at, thing) : []
  // (a dish that is taken out takes its words and its price along)
  const [, row_] = (row.id === 'remove' && found.length === 1 && /^dish (\d+)$/i.exec(found[0].partName ?? '')) || []
  if (row_) found.push(...at.parts.filter((o) => new RegExp(`^(?:about|price) ${row_}$`, 'i').test(o.partName ?? '')))
  return found.length && fits(found) ? { target: pointed(found, at), named: true } : null
}

// Names a page has when it is a kind of page; "Letter", "Front" and "Page 2" say nothing of what it is for.
const A_KIND = /^(?:poster|flyer|invitation|card|post|story|menu|sign|ticket|certificate|label)$/i
/**
 * The page a word names ("the story"): { page }, { several } when two are called that, { none: "story" } when there is none and the
 * page in view is another kind, or null when the word is "page" or fits the one in view.
 */
function pageSaid(said, { pages, selected }, here) {
  const word = new RegExp(`(?<![\\p{L}])(?:the|our|my|this|that) (?<word>${PAGE_WORD})(?![\\p{L}])`, 'iu').exec(said ?? '')
  if (!word || !A_KIND.test(word.groups.word) || !pages.length) return null
  const name = word.groups.word.toLowerCase(), called = (list) => list.filter((page) => wordAt(page.name, name) >= 0)
  const mine = here ? called(setOf(pages, here)) : [], all = mine.length ? mine : called(pages)
  if (all.length > 1) return all.includes(selected?.page) ? { page: selected.page } : all.includes(here) ? { page: here } : { several: true }
  if (all.length) return { page: all[0] }
  // (a story is one size and no other: "the story" is no letter or A4 that happens to be in view)
  return here && (A_KIND.test(here.name) || name === 'story') && !(/^this|^that/i.test(word[0])) ? { none: name } : null
}
/** The page with this very name ("the front", "the inside right", "the A4"), of the design in view first. Null when it is a thing on a page. */
function pageCalled(thing, pages, here) {
  const name = /^the (.{2,40}?)(?: page)?$/i.exec(thing ?? '')?.[1]
  if (!name || (here && thingsSaid(here, thing).length)) return null
  const called = (list) => list.filter((page) => same(spoken(page.name)) === same(name) || same(page.name) === same(name)), mine = called(here ? [here, ...setOf(pages, here).filter(({ id }) => id !== here.id)] : [])
  const all = mine.length ? mine : called(pages)
  return all.length === 1 ? all[0] : null
}
/** The words somebody quotes from a page: on the page in view, else on the pages that go with it, else anywhere. Every place they stand, when they are a name. */
function foundOn({ from, to, exact }, { pages, selected }, page) {
  if (selected && ['words', 'note'].includes(selected.kind)) { const mine = selected.notes.filter((o) => wordAt(wordsOf(o), from) >= 0); if (mine.length) return { target: pointed(mine, selected.page ?? null) } }
  const levels = page ? [[page], setOf(pages, page), pages] : [pages]
  for (const level of levels) {
    const found = level.flatMap(({ parts }) => parts).filter((o) => wordAt(wordsOf(o), from) >= 0)
    if (!found.length) continue
    const on = pages.find((one) => one.parts.includes(found[0]))
    // (the same line on each of its sizes is one line)
    const alike = new Set(found.map((o) => pages.find((one) => one.parts.includes(o)))).size === found.length && new Set(found.map((o) => same(o.text))).size === 1
    if (found.length === 1 || alike || /^\p{Lu}|^["“]/u.test(from) && !/^\d/.test(from) || !exact && new Set(found.map((o) => same(o.text))).size === 1) return { target: pointed(found.filter((o) => on.parts.includes(o)), on) }
    return { target: pointed(found, on), many: found.length }
  }
  return null
}

/** A change to a thing, said of the page itself: "delete it" with the page selected, "lock this page", "try some other fonts". Null for what a page has no such change for. */
function ofPage(row, input, page) {
  const all = [page.options, ...page.parts], words = page.parts.filter((o) => kindOf(o) === 'words')
  if (row.id === 'remove') return { as: 'removePage', target: pointed([page.options], page) }
  if (row.id === 'copyThing' && !input.side) return { as: 'copyPage', target: pointed([page.options], page) }
  if (row.id === 'lock') return { target: pointed(all, page) }
  if (['move', 'grow'].includes(row.id)) return { target: pointed([page.options], page) }
  if (row.id === 'font' && words.length) {
    // a font said by name is every word's on it; others to choose from are for the letters it is seen by
    const top = [...words].sort((a, b) => Number(b.fontSize) - Number(a.fontSize))[0]
    return { target: pointed(input.font ? words : words.filter((o) => o.fontFamily === top.fontFamily), page) }
  }
  return null
}
const PIECES = [['day', 'date|day'], ['time', '(?:start |end )?(?:time|hours?)'], ['place', 'address|place|location|venue'], ['phone', 'phone|(?:phone )?number'], ['email', 'e-?mail(?: address)?'], ['website', 'website|web address|site']].map(([id, words]) => [id, new RegExp(`^the (?:${words})$`, 'i')])
/** What a page says that a thing names: "the address" → 'place'. Null for anything else. */
const pieceSaid = (thing) => PIECES.find(([, pattern]) => pattern.test(String(thing ?? '').replace(/^(?:my|our) /i, 'the ')))?.[0] ?? null
const own = (ctx) => ({ now: new Date(), pages: [], selected: null, page: null, choosing: null, chosen: false, last: [], ...ctx })
/** Their own apostrophes: the sentence is read with straight ones, and what goes on a page is what they typed. */
function asTyped(input, text) {
  const raw = String(text), straight = raw.replace(/[‘’]/g, "'")
  if (raw === straight) return input
  const own = (words) => { const at = words.includes("'") ? straight.toLowerCase().indexOf(words.toLowerCase()) : -1; return at < 0 ? words : [...words].map((letter, i) => (letter === "'" ? raw[at + i] : letter)).join('') }
  return Object.fromEntries(Object.entries(input).map(([key, value]) => [key, ['to', 'text', 'title'].includes(key) && typeof value === 'string' ? own(value) : value]))
}
/** What a sentence asks of a design. ctx is described at the top of the file. What nobody reads whole is read once more without what people say around it. */
const LETTER_SAID = /^[^"“”]*(?<!\p{L})(?:(?:with|without|has|have|needs?|takes?|spelled|starts with|ends (?:in|with)|no|not|just) (?:an? |the |one |two |only )?(?:letter )?(?:capital )?[b-z](?:['’]?s)?|(?:one|two|double) [b-z](?:['’]?s)?)(?=\s*(?:$|[,.!?;)]|not |at the end|in it))/iu
export function readAsk(typed_, given = {}) {
  const found = asSaid(typed_, given), page = found ? null : pageOfCtx(own(given))
  // ("mach es grün", "cambia la fecha al 9 de octubre")
  const english = page && !given.choosing?.length ? inEnglish(typed_, { words: page.parts.map(wordsOf).filter(Boolean), now: given.now }) : null
  return found ?? (english ? asSaid(english, given) : null)
}
function asSaid(typed_, given) {
  // ("omg its 7 not 5": the 7 alone; where it begins is not certain, the agent reads the whole sentence)
  const page = pageOfCtx(own(given)), one = thisNotThat(typed_, page)
  if (one?.agent) return null
  const found = readWhole(one?.as ?? typed_, given), prints = found && [found.input?.to, found.input?.text, ...(found.input?.told?.choices ?? [])].filter((words) => typeof words === 'string')
  if (prints?.length && page && prints.some((words) => talked(typed_, words, page))) return null
  // ("Kristin with an i", "Sara, no h": a letter named to say how a word is spelled is never printed)
  if (prints?.some((words) => LETTER_SAID.test(words))) return null
  if (found && page && /\snot\s|\b(?:instead of|rather than)\s/i.test(typed_) && leftOver(typed_, page, found)) return null
  const { from, to, whole, facts } = found?.input ?? {}
  // ("its 20" is no hour, of a page that says "5 pm")
  if (/^(?:1[3-9]|2\d)$/.test(facts?.time?.from ?? '') && page && !timesOn(page).some((time) => /^(?:1[3-9]|2\d)[:.]|^0/.test(time.from))) return null
  return (one || /\snot\s/i.test(typed_)) && from && to && !whole && page?.parts.some((o) => found.target.ids.includes(o.id) && twice(wordsOf(o), from, to)) ? null : found
}
function readWhole(typed_, given) {
  const ctx = own(given), page = pageOfCtx(ctx), text = page ? slipped(typed_, page) : typed_, told = page && !ctx.choosing?.length ? heard(text, { ...ctx, page }) : null
  if (told && !told.again) return hearing(told, page, given)
  // ("oh and it's Sunday": what stands before it is no words to print)
  const found = (told?.first ? plainAsk(told.again, given) : null) ?? plainAsk(text, given) ?? (told ? plainAsk(told.again, given) : null)
  if (told?.adds && (!found || found.id === 'addWords' || (found.id === 'words' && found.input.facts?.place && !pieceOn(page, 'place').length))) return hearing(told.adds, page, given)
  if (found || !page) return found
  // (a slip of typing in what tells what to do; what is to be printed is never touched)
  const right = mended(text, page), again = right && readAsk(right.text, given), prints = again && JSON.stringify([again.input.to, again.input.text, again.input.facts, again.input.about, again.input.describe, again.input.query]).toLowerCase()
  return again && !right.fixed.some((word) => prints.includes(word)) ? again : null
}
/** What a correction comes to (heard.mjs): the row that reads it, the action itself, or what is asked. */
function hearing({ as, does, told }, page, given) {
  if (told) return { id: 'words', input: { told }, target: pointed([page.options], page) }
  if (does) return { id: does.id, input: does.input, target: { ids: does.ids, page: page.id }, ...(does.named && { named: true }) }
  // (what is selected is what the sentence is about, and the words it names are of the whole page)
  return plainAsk(as, { ...given, selected: null })
}
function plainAsk(text, given) {
  const found = readOne(text, given)
  // ("change plants to flowers because we have none": a word is changed for a word. A whole line may say why)
  if (found?.id === 'words' && found.input.from && !/\s\S+\s/.test(found.input.from) && found.input.to && !/["“”]/.test(text)) return { ...found, input: { ...found.input, to: noReason(found.input.to) } }
  if (found) return found
  const clean = cleanRequest(typed(text)), ctx = own(given)
  if (!clean || clean.length > 300) return null
  for (const words of otherwise(clean, pageOfCtx(ctx))) {
    const again = readOne(words, given)
    // (a line to print is every word of it, the reason too: never a part)
    if (again && !(again.id === 'addWords' && !clean.toLowerCase().endsWith(words.toLowerCase()))) return { ...again, input: asTyped(again.input, text) }
  }
  return null
}
const PAIR_OF = new RegExp(`((?:change|replace|switch|set) the )name( (?:to|with) [\\p{L}'’-]{2,24} (?:and|&) [\\p{L}'’-]{2,24}[.!]?\\s*)$`, 'iu')
function readOne(text, given) {
  const ctx = own(given)
  // ("change the name to Wren and Oscar", of two)
  const two = pageOfCtx(ctx)
  if (two && PAIR_OF.test(text ?? '') && pairOn(two)) text = String(text).replace(PAIR_OF, '$1names$2')
  let read
  ctx.facts = () => (read === undefined ? (read = ofThisPage(readFacts(text, ctx.now), text, ctx)) : read)
  // ("also Sunday May 2": one more, never instead of what is there)
  ctx.again = /^\s*(?:(?:ok|okay|oh|please)[, ]+)*(?:and|also|plus)[, ]/iu.test(String(text))
  const clean = ctx.said = cleanRequest(typed(text)).replace(/^(?:now|then|also|ok|okay|and|actually|maybe),? /i, '').replace(/ (?:now|instead|maybe)$/i, '')
  if (!clean || clean.length > 300) return null
  // ("text Sam instead": whose number that is was not said, so it never stands beside the one it is instead of)
  if (/^(?:text|call|ring|phone|e-?mail|ask(?: for)?|rsvp to|reply to) [^\d@]{1,60} instead[.!]?$/iu.test(typed(text).trim())) return null
  const kind = ctx.selected?.kind ?? null
  // (the same design in other sizes, however many and however it is said: what no row's pattern has to know)
  const other = ctx.pages.length ? sizesSaid(cleanRequest(typed(text)), pageOfCtx(ctx)) : null, whose = other && aboutOf({ id: 'sizes', about: 'page' }, {}, ctx)
  if (whose && !whose.none) return { id: 'sizes', input: { ...other, once: true }, target: whose.target, ...(whose.ask && { ask: 'page' }) }
  for (const row of SAYS) {
    if (row.about === 'choose' && !ctx.choosing?.length) continue
    if (row.about !== 'none' && row.about !== 'choose' && !ctx.pages.length) continue
    const match = row.pattern.exec(clean)
    if (!match) continue
    const groups = match.groups ?? {}
    const input = row.read(groups, ctx, clean)
    if (!input) continue
    // one word for two things: with words or a photo selected "warmer", "simpler" and "square" are about those
    if (['colors', 'look'].includes(row.id) && input.feel && kind === 'words') continue
    if (row.id === 'colors' && input.colors && kind && kind !== 'page') continue
    if (row.id === 'size' && kind === 'photo') continue
    if (row.id === 'swap' && isIt(input.thing) && kind && kind !== 'photo') continue
    if (row.id === 'redraw' && input.swap && kind !== 'drawing' && !/drawing|illustration|sketch/i.test(input.thing)) continue
    if (row.id === 'draw' && (DRAW_NOT.test(input.describe) || (/^paint/i.test(clean) && PAINTED.test(input.describe)))) continue
    const about = aboutOf(row, input, ctx)
    if (!about) continue
    const { thing, onPage, ...rest } = input // eslint-disable-line no-unused-vars
    if (about.chose) rest.chose = about.chose
    // ("make the story blue" with the invitation in view, or "make this page blue", is said of that page alone)
    if (['colors', 'background'].includes(row.id) && (/\bthis page\b/i.test(clean) || (about.target.page && pageOfCtx(ctx) && about.target.page !== pageOfCtx(ctx).id))) rest.only = true
    // (a headline that also says when it is keeps that: act.mjs words)
    if (rest.whole && /^the (?:title|headline|heading|header|name)$/i.test(thing) && about.target.ids.some((id) => ctx.pages.some(({ parts }) => parts.some((o) => o.id === id && (daysIn(wordsOf(o)).length || timesIn(wordsOf(o)).length))))) rest.head = true
    if (row.id === 'remove' && pieceSaid(thing)) { rest.piece = pieceSaid(thing); const here = pageOfCtx(ctx), on = ctx.pages.find(({ id }) => id === about.target.page); if (here && on && here !== on) rest.page = spoken(on.name) }
    if (about.none) return { id: 'words', input: { none: about.none }, target: about.target }
    if (['found', 'facts'].includes(row.about) && about.target.page && !input.word) { const here = pageOfCtx(ctx), on = ctx.pages.find(({ id }) => id === about.target.page); if (here && on !== here) rest.page = spoken(on.name) }
    if (about.many) return { id: 'words', input: { ...rest, many: about.many }, target: about.target }
    const settled = finish(about.as ?? row.id, rest, about, ctx)
    if (settled?.input) settled.input = asTyped(settled.input, text)
    if (settled) return { ...settled, ...(about.ask && { ask: 'page' }), ...(about.named && { named: true }) }
  }
  if (ctx.choosing?.length) return namedChoice(clean, ctx.choosing)
  return null
}
const DRAW_NOT = /\b(?:line|lines|arrows?|box(?:es)?|circles? around|flow|flow ?chart|diagram|map|chart|graph|board|table|timeline|plan|process|workflow|org chart|mind ?map|note|notes|attention|people|a crowd|a blank|conclusions?|names? out|the eye)\b/i
// "paint the door blue": a thing there in a color
const PAINTED = new RegExp(`^${THE} (?:in )?${COLOR}$`, 'iu')

function namedChoice(clean, choosing) {
  const match = new RegExp(`^(?:(?:use|take|pick|choose|keep|go with|i like|i want) )?(?:the )?(?<name>${choosing.flatMap(({ name, also = [] }) => [name, ...also]).map(escaped).sort((a, b) => b.length - a.length).join('|')})(?: one| design)?(?:,? (?:but |and )?(?:make it |in |with )(?<then>.{2,120}))?$`, 'iu').exec(clean)
  if (!match) return null
  const said = match.groups.name.toLowerCase()
  const found = choosing.map((one, i) => [one, i]).filter(([{ name, also = [] }]) => [name, ...also].some((word) => word.toLowerCase() === said))
  return found.length === 1 ? { id: 'pick', input: { n: found[0][1] + 1, ...(match.groups.then && { then: match.groups.then }) }, target: { ids: [], page: null } } : null
}

// "bigger" is a size of words or of a thing, "blue" a color of words or of a drawing, by what it is about.
function finish(id, input, { target }, ctx) {
  const notes = ctx.pages.flatMap(({ options, parts }) => [options, ...parts]).concat(ctx.selected?.notes ?? []).filter((o, i, all) => target.ids.includes(o.id) && all.indexOf(o) === i)
  const kinds = new Set(notes.map(kindOf))
  if (id === 'grow') return { id: kinds.size === 1 && kinds.has('words') ? 'textSize' : 'resize', input, target }
  if (id === 'color' && kinds.size === 1 && kinds.has('drawing')) return { id: 'recolorDrawing', input, target }
  if (id === 'color' && kinds.has('photo')) return null
  return { id, input, target }
}

/** A change to what is there, though no row here reads it ("make it pop a bit"): the agent's to answer, or by hand, and never a note of those words. */
export function asksChange(text) {
  const words = cleanRequest(String(text ?? ''))
  return words.length <= 80 && /^(?:make|turn|change|set|put|move|nudge|shift|delete|remove|erase|lock|unlock|copy|duplicate|resize|shrink|enlarge|rotate|tilt|flip|center|centre|align|replace|swap|switch|use|try|give|fix|tidy|clean)(?![\p{L}])/iu.test(words) && !/^\p{L}+(?: me| us)? (?:an?|some|\d+|two|three|four|five) (?!(?:other|different|new|little|bit)(?![\p{L}]))/iu.test(words)
    && /(?<![\p{L}])(?:it|its|this|that|them|these|those|page|design|fonts?|colou?rs?|words|text|letters|lettering|title|headline|names|date|time|photo|picture|drawing|background|layout|look|style)(?![\p{L}])/iu.test(words) && !/(?<![\p{L}])(?:notes?|board|cards?|lanes?|columns?|lines?|arrows?|project|slate|course|presentation)(?![\p{L}])/iu.test(words)
}

/** A palette's other names, for picking one by its color ("the blue one"). */
export const paletteWords = Object.freeze(Object.fromEntries(PALETTES.map(({ id }) => [id, { sky: ['blue', 'light blue'], rose: ['pink'], meadow: ['green', 'light green'], ember: ['red', 'orange'], sunday: ['yellow'], clay: ['brown', 'tan', 'terracotta'], plum: ['purple', 'burgundy'], night: ['navy', 'dark blue', 'blue'], pine: ['dark green', 'green'], citrus: ['lime', 'yellow'], pool: ['teal', 'turquoise', 'blue'], linen: ['cream', 'beige', 'white'], lilac: ['purple', 'lavender'], ink: ['black', 'black and white', 'cream'] }[id] ?? []])))

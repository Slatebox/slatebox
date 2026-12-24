// What a sentence asks of a design, by rule: each action's own closed shapes, and nothing else. A sentence that says
// anything more, or names a thing that is not there for sure, is null, and the agent reads it. English. Pure.
//
//   readAsk(text, ctx)   → { id, input, target } or null. ctx: { pages, selected, page, choosing, last }
//     pages     readPages'; selected: readSelected's; page: the page in view (its id); choosing: the names of the designs
//               waiting to be chosen; last: the ids of the notes the last reply changed ("it", with nothing selected)
//     target    { ids, page } what it is about: exactly the notes, and the page they are on
//   startAsk(text)       the design a sentence plainly asks to have made: { id, label } or null
import { cleanRequest } from '../chat-intents/words.mjs'
import { DESIGNS, colorsAsked, designSpec, sizeAsked, turnAsked } from './request.mjs'
import { findFonts, fontNamed } from './fonts/find.mjs'
import { PALETTES, feelOf, paletteNamed } from './palettes.mjs'
import { SIZES, boxOf, saidSize } from './sizes.mjs'
import { alone } from './alone.mjs'
import { kindOf, setOf, thingsSaid, wordAt, wordsOf } from './pages.mjs'

const re = (source, flags = 'iu') => new RegExp(`^(?:${source})$`, flags)
const IT = '(?:it|this|that|these|those|them|this one|that one|these ones|(?:the|this|that|these|those) (?:selected )?(?:thing|things|note|notes))'
const PAGE_WORD = '(?:page|design|poster|flyer|invitation|card|post|story|menu|sign|ticket|certificate|label|whole (?:page|thing)|everything)'
const THE = '(?:the|our|my|all the|all of the) [\\p{L}\\p{N}\'’&-]+(?: [\\p{L}\\p{N}\'’&-]+){0,3}?'
const THING = `(?<thing>${IT}|(?:this|that) ${PAGE_WORD}|${THE})`
// a font, a style, a color or a time is how words look or when they start, never words to put in their place
const A_LOOK = /^(?:not )?(?:bold(?:er)?|italics?|upright|all cap(?:s|itals)|cap(?:s|itals)|uppercase|lowercase|underlined|regular|normal|plain|something .*|(?:an? )?.* (?:font|colou?r|typeface))$/i
const LITTLE = '(?:a (?:little|bit|touch|tad|little bit|hair)|slightly|a lot|much|way)'
const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, eight: 8, ten: 10, twelve: 12 }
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
  ['menu', '(?:(?:dinner|lunch|brunch|drinks?|cocktail|wine|dessert|coffee|bar|cafe|restaurant|wedding|tasting|food truck|kids) )?menu(?: board)?'], ['business-card', 'business cards?'], ['postcard', 'postcards?'],
  ['certificate', '(?:[\\p{L}-]+ )?certificates?'], ['logo', 'logo(?: mark)?s?'], ['gift-card', 'gift (?:certificate|card|voucher)s?'], ['door-hanger', 'door hangers?'], ['bookmark', 'bookmarks?'],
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
export function startAsk(text) {
  const words = String(text ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim().replace(/^(?:please |(?:can|could|would) you (?:please )?|help me |let['’]?s |(?:hey|hi) slatebox,? )+/i, '')
  if (!words || words.length > 1200 || NOT_FIRST.test(words)) return null
  const match = START.exec(words)
  if (!match) return null
  const at = SURE.findIndex((_, i) => match.groups[`k${i}`] !== undefined)
  const head = match[0]
  // work about designs, said before the subject or as the subject itself; a thing announced may well be a plan or a course
  if (WORK.test(head) || /^\s+(?:for|about) (?:each|every|the (?:tasks?|board|backlog|retro))\b/i.test(words.slice(head.length)) || /\b(?:board|kanban|diagram|flow ?chart|mind ?map)\s*[.!?]*$/i.test(words)) return null
  const kind = DESIGNS.find(({ id }) => id === SURE[at][0])
  return { id: kind.id, label: kind.label }
}

// ---- reading what is asked of a thing --------------------------------------------------------------------------------

const WHERE = { 'top left': [0, 0], 'top right': [1, 0], 'bottom left': [0, 1], 'bottom right': [1, 1], 'top': [null, 0], 'bottom': [null, 1], 'left': [0, null], 'right': [1, null], 'middle': [0.5, 0.5], 'center': [0.5, 0.5] }
const ORDINAL = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, left: 1, 'left one': 1, middle: 2, right: 3, last: -1, one: 1, two: 2, three: 3, 1: 1, 2: 2, 3: 3 }
const ORD = Object.keys(ORDINAL).sort((a, b) => b.length - a.length).join('|')
const CLOCK_SAID = '(?:\\d{1,2}(?::\\d{2})?(?: ?[ap]\\.?m\\.?)?|noon|midnight|(?:half past |quarter (?:past|to) )?(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?: thirty| fifteen)?(?: o[\'’]clock)?(?: ?[ap]\\.?m\\.?)?)'
/** What a time belongs to: null for the thing itself ("it", "the party", "the start"), else its own word ("dinner", "show", "doors"). */
const whatStarts = (said) => { const word = String(said ?? '').toLowerCase().replace(/^(?:the|our) /, '').replace(/(?: (?:now|time|starts?|begins?|opens?|is|are|kicks?|off))+$/, '').trim(); return !word || /^(?:it|this|that|we|now|party|event|start|starting|time|wedding|ceremony|shower|birthday|celebration|gathering|open day|meeting)$/.test(word) ? null : word }
const oneColor = (said) => { const { asked } = colorsAsked(said); return asked.length === 1 ? asked[0] : null }
const COLOR = '(?<color>[\\p{L}]+(?: [\\p{L}]+)?|#[0-9a-f]{3,6})'
const escaped = (text) => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Each row: [id, pattern, read(groups, ctx, whole) → input or null, what it may be about]
// about: 'page' (the page), 'words', 'photo', 'drawing', 'any' (a thing on a page), 'many', 'none'
const say = (id, about, source, read = () => ({})) => ({ id, about, pattern: re(source), read })
const SAYS = [
  say('undo', 'none', '(?:undo|go back|take it back|revert)(?: (?:that|it|this|the last (?:one|change)))?|put it back(?: (?:how|the way) it was)?'),
  // making the choice
  say('more', 'choose', '(?:show me |give me |make |i want |can i see )?(?:three|3|some|a few) (?:more|others|new ones)|(?:show me )?(?:more|others|other ones)|something else|none of (?:these|them)|start over'),
  say('more', 'choose', `(?:show me |give me |make )?(?:(?:three|some) )?more like (?:the )?(?<n>${ORD}|this|that)(?: one)?`, ({ n }) => ({ like: ORDINAL[n.toLowerCase()] ?? 0 })),
  say('more', 'none', '(?:bring|get|put|show me) (?:back )?(?:the )?(?:other (?:two|ones|designs)|others)(?: (?:back|again))?', (_, { chosen }) => (chosen ? { back: true } : null)),
  say('pick', 'choose', `(?:(?:i )?(?:use|like|love|prefer|want|take|pick|choose|keep)|(?:let['’]?s )?go with)? ?(?:the )?(?<n>${ORD})(?: one| design)?(?:,? (?:but |and |only )?(?:make it |in |with )(?<then>.{2,120}))?`, ({ n, then }) => ({ n: ORDINAL[n.toLowerCase()], ...(then && { then }) })),
  say('pick', 'choose', '(?:(?:use|keep|take|pick|choose|go with) )(?:this|that|it|this one|that one)|this one|that one|yes,? (?:this|that) one', () => ({ n: 0 })),

  // the page itself
  say('sizes', 'page', '(?:(?:now |also )?(?:make|create|do|give me|i (?:need|want)|we (?:need|want)) )?(?<list>an? .{3,80}?) (?:of|from|out of) (?:it|this|that|this one|this page|the page)', ({ list }) => kindsIn(list)),
  say('sizes', 'page', `(?:make|turn) (?:it|this|this page|the page) into (?<list>an? .{3,60}?)(?: (?:too|as well|also))?`, ({ list }) => kindsIn(list)),
  say('sizes', 'page', '(?:(?:make|do|give me|i (?:need|want)|we (?:need|want)) )?(?:the )?same(?: one| thing| design)?(?:,? but)? (?:as|for|in) (?<list>an? .{3,60}?)(?: (?:too|as well|also))?', ({ list }) => kindsIn(list)),
  say('size', 'page', `(?:(?:make|turn|change|set|resize) (?<thing>${IT}|(?:the|this) ${PAGE_WORD}) ?(?:to|into|in)? ?|(?:in|as) )(?:an? )?(?<size>.{2,30}?)(?: (?:size|page|format))?(?: instead)?`, ({ size }) => pageSizeSaid(size)),
  say('addPage', 'page', 'add (?:a |an |another |one more )?(?:new |blank |empty |second |third )?(?<what>back|back (?:page|side)|page)(?: to (?:it|this))?', ({ what }) => ({ back: /back/i.test(what) })),
  say('addPage', 'page', 'add (?:a |an |another |one more )?(?:new |second |third )?(?<what>back|back (?:page|side)|page) (?:for|with|about|that has|showing) (?<about>.{2,200})', ({ what, about }) => ({ back: /back/i.test(what), about })),
  say('copyPage', 'page', '(?:copy|duplicate|make a copy of) (?:this|the) (?:page|design)|another page like this(?: one)?'),
  say('removePage', 'pages', '(?:delete|remove|take out|get rid of) (?:the |this )?(?:(?<which>back|front|first|second|third|last|(?!(?:the|this|that|our|my|a|an|whole|entire) )[\\p{L}]+) page|(?<side>back)|page (?<n>\\d))', ({ which, side, n }) => ({ which: (side ?? which ?? (n && Number(n)) ?? 'this') })),
  say('removePage', 'page', '(?:delete|remove|take out|get rid of|erase) (?:this|the|that|my|our) (?:whole |entire )?(?:page|design)'),
  say('pageOrder', 'pages', `(?:put|move|make) (?:(?:the |my |our )?(?<which>(?!(?:the|this|that|our|my) )[\\p{L}]+(?: [\\p{L}]+)?) page|(?:the|this|that|my|our) page) (?:(?:to )?(?:the )?)?(?<to>first|second|third|last|front|end|start|beginning)`, ({ which = 'this', to }) => ({ which, to: { first: 1, front: 1, start: 1, beginning: 1, second: 2, third: 3, last: -1, end: -1 }[to.toLowerCase()] })),
  say('brand', 'page', '(?:use|put|apply|add|match|make it match) (?:our|my|the team[\'’]?s) (?:brand|branding|brand kit|brand (?:colors?|fonts?)|colors and fonts)(?: (?:on|to) (?:it|this|the page|this page|(?<all>all of (?:them|it)|everything|every page|all (?:the )?pages)))?', ({ all }) => (all ? { all: true } : {})),
  say('colors', 'page', '(?:(?:try|show me|give me|i want|what about|how about) )?(?:some |a few )?(?:other|different|new|more) colou?rs?|change the colou?rs|(?:try|show me) (?:other|different) (?:palettes?|color schemes?)'),
  say('colors', 'page', `(?:make (?:${IT}|(?:the|this) ${PAGE_WORD}|the colou?rs) )?(?:${LITTLE} |much )?(?<feel>warmer|cozier|cooler|colder|brighter|livelier|calmer|softer|more colorful|darker)(?: colou?rs)?`, ({ feel }) => ({ feel: feelOf(feel) })),
  say('colors', 'page', '(?:use|try|(?:make|change|turn|paint|colou?r) (?:it|this|this page|the (?:whole )?page)(?: (?:to|into|in))?|do it in|put it in) (?<list>[\\p{L}# ]+?(?:,? and [\\p{L}# ]+?)?)(?: colou?rs)?', ({ list }) => { const named = paletteNamed(list); const { asked } = colorsAsked(list); return named ? { palette: named.id } : asked.length && restIsColors(list, asked) ? { colors: asked.map(({ hex }) => hex) } : null }),
  say('look', 'page', `(?:make (?:${IT}|(?:the|this) ${PAGE_WORD}) )?(?:${LITTLE} )?(?<feel>bolder|quieter|louder|simpler|plainer|cleaner|more (?:formal|playful|elegant|modern|serious|fun|festive|romantic|minimal|traditional|striking|dramatic)|less (?:formal|busy|serious|plain|loud))`, ({ feel }) => ({ feel: feel.toLowerCase() })),
  say('look', 'page', '(?:(?:try|show me|give me|i want) )?(?:a |some )?(?:other|another|different|new) (?:looks?|styles?|versions?|ideas?|layouts?)|(?:try|do) something (?:else|different)'),
  say('background', 'page', `(?:put (?:${IT}|the page) on|(?:make|change|set|turn|paint|colou?r) the (?:background|page|paper)(?: colou?r)?(?: to)?|use) (?:an? )?${COLOR}(?: (?:background|paper|page))?`, ({ color }, _, whole) => (/^use/i.test(whole) && !/(?:background|paper|page)$/i.test(whole) ? null : oneColor(color) && { color: oneColor(color).hex, said: color })),
  say('background', 'page', `(?:an? )?${COLOR} background`, ({ color }) => oneColor(color) && { color: oneColor(color).hex, said: color }),
  say('ownPhoto', 'page', '(?:put|use|add) (?:our|my|a|one of our|one of my)(?: own)? (?:photo|picture)s? (?:behind (?:it|everything|the words|this)|as the background|in the background)', () => ({ behind: true })),
  say('ownPhoto', 'page', '(?:use|add|put in|upload|insert) (?:our|my|one of (?:our|my)|some of (?:our|my))(?: own)? (?:photo|picture)s?(?: (?:on|to|in|for) (?:it|this|the page|here))?'),
  say('findPicture', 'page', '(?:find|look for|search for|get)(?: me| us)? (?:an? |some )?(?:picture|photo|image)s? (?:of|with|showing) (?<query>.{2,60})', ({ query }) => ({ query })),
  say('check', 'page', '(?:is (?:it|this|this page|the page|everything) (?:ready|ok|okay|good|right|fine)(?: (?:to (?:print|send|post|share|go)|for (?:print(?:ing)?|the printer)))?|check (?:it|this|this page|the page|the design|my design|for (?:problems|mistakes))|(?:is )?(?:anything|something) wrong(?: with (?:it|this))?|does everything fit|can (?:people|you|everyone) read (?:it|everything)|will (?:it|this) print (?:well|ok|okay|right))'),
  say('print', 'page', '(?:get|make) (?:it|this|this page|the page|them) (?:ready to print|ready for (?:the printer|print(?:ing)?)|print[- ]ready)|print (?:it|this|this page|them)|a (?:print|printer[\'’]?s) file', () => ({})),
  say('print', 'page', '(?:print )?(?<n>two|three|four|six|eight|ten|twelve|\\d{1,2}) (?:on|to|per) (?:a|the|each|one) (?:sheet|page)', ({ n }) => ({ perSheet: NUM[n.toLowerCase()] ?? Number(n) })),
  say('download', 'page', '(?:send|give) (?:it to me|me (?:it|this|the page|the design))(?: (?:as|in) (?:an? )?(?<as>pdf|png|svg|picture|image|jpe?g|powerpoint|pptx))|(?:i need|(?:(?:can|could) i )?have|get me|give me) (?:it as )?an? (?<file>pdf|png|svg|jpe?g|powerpoint)(?: (?:of|for) (?:it|this|this page|the page|the design))?', ({ as, file }) => { const kind = (as ?? file).toLowerCase(); return { as: /pic|image|jpe?g/.test(kind) ? 'png' : /power/.test(kind) ? 'pptx' : kind } }),
  say('download', 'page', '(?:download|save|export|get) (?:it|this|this page|the page|the design|them)(?: (?:as|in|to) (?:an? )?(?<as>pdf|png|svg|picture|image|jpe?g|powerpoint|pptx))?', ({ as }, _, whole) => (/^(?:save|get)/i.test(whole) && !as ? null : { as: as ? (/pic|image|jpe?g/i.test(as) ? 'png' : /power/i.test(as) ? 'pptx' : as.toLowerCase()) : null })),
  say('share', 'page', '(?:send|give|get) me (?:a|the) link(?: to (?:it|this|share))?|let (?:anyone|everyone|people) (?:see|open|view) (?:it|this)|share (?:it|this)(?: with a link)?', (_, __, whole) => ({ anyone: /^let/i.test(whole) })),
  say('present', 'page', '(?:show|present) (?:the pages|these pages|them|it|this) as (?:slides|a presentation|a slide ?show)'),
  say('sendOut', 'page', 'send (?:it|this|this page|the page) to (?<to>canva|figma|adobe(?: express)?|google drive|dropbox|google slides)', ({ to }) => ({ to })),

  // a photo
  say('crop', 'photo', `(?:crop|zoom(?: in)?(?: on)?) ?(?:${THING} )?(?:${LITTLE} )?(?:closer|tighter|in|in closer|more)(?: ${LITTLE})?|zoom in(?: on ${THING.replace('thing', 'thing2')})?|closer`, ({ thing, thing2 }, _, whole) => ({ by: 'closer', much: howMuch(whole), thing: thing ?? thing2 })),
  say('crop', 'photo', `(?:crop ${THING} (?:wider|looser|out|less)|zoom out(?: on ${THING.replace('thing', 'thing2')})?|show more of ${THING.replace('thing', 'thing3')}|wider)`, ({ thing, thing2, thing3 }, _, whole) => ({ by: 'wider', much: howMuch(whole), thing: thing ?? thing2 ?? thing3 })),
  say('crop', 'photo', `(?:crop|cut) ${THING} (?:to|into) an? (?<shape>square|circle|portrait|landscape|wide (?:shape|strip))|(?:crop to a|make (?:it|this) a?) ?(?<shape2>square)`, ({ thing, shape, shape2 }) => (/circle/i.test(shape ?? '') ? null : { shape: (shape ?? shape2).toLowerCase().split(' ')[0], thing })),
  say('fillPage', 'photo', `(?:fill|cover) the (?:whole )?page(?: with ${THING})?|make ${THING.replace('thing', 'thing2')} (?:fill|cover) the (?:whole )?page|(?:make (?:it|this) )?(?:full page|full bleed|edge to edge)`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('cutOut', 'photo', `cut (?:it|this|them|him|her) out|cut out (?:the background|${THING})|(?:remove|take out|get rid of|erase) the background(?: (?:of|from) ${THING.replace('thing', 'thing2')})?`, ({ thing, thing2 }) => ({ thing: /background/.test(thing ?? '') ? undefined : thing ?? thing2 })),
  say('swap', 'photo', `(?:swap|replace|change|switch) ${THING} (?:for|with|to) (?:another|a different|a new)(?: (?:one|photo|picture))?|(?:swap|replace|change) (?<thing2>the (?:photo|picture))|(?:use |try )?(?:another|a different) (?:photo|picture)|swap it`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
  say('swap', 'photo', `(?:swap|replace|change|switch) ${THING} (?:for|with|to) (?:the (?:one|photo|picture)) (?:of|with|showing) (?<other>.{2,60})`, ({ thing, other }) => ({ thing, other })),

  // a drawing
  say('redraw', 'drawing', `(?:draw|make|do) ${THING} again(?:,? (?:but )?(?<how>.{2,120}))?|redraw ${THING.replace('thing', 'thing2')}(?:,? (?:but )?(?<how2>.{2,120}))?`, ({ thing, thing2, how, how2 }) => ({ thing: thing ?? thing2, how: how ?? how2 ?? '' })),
  say('recolorDrawing', 'drawing', `(?:use|give ${THING}|put (?<thing2>it) in) (?:our|the page[\'’]?s|the design[\'’]?s|the same) colou?rs(?: (?:on|for|in) (?<thing3>it|this|${THE}))?`, ({ thing, thing2, thing3 }) => ({ thing: thing ?? thing2 ?? thing3, own: true })),
  say('draw', 'page', '(?:draw|sketch|paint) (?<describe>(?!(?:it|this|that|them|these|those)(?![\\p{L}]))(?:an? |some |two |three |a few |more )?(?!.*(?: again))[\\p{L}].{2,200})', ({ describe }) => ({ describe })),

  // words
  say('words', 'found', '(?:change|replace|switch|make) ["“](?<from>[^"”]{1,200})["”] (?:to|with|into|say) ["“](?<to>[^"”]{1,200})["”]', ({ from, to }) => ({ from, to })),
  say('words', 'found', '(?:change|replace) (?<from>[^"“”]{2,80}?) (?:to|with) (?<to>[^"“”]{1,120})', ({ from, to }) => (isIt(from) || isPageWord(from) || A_LOOK.test(to) ? null : { from, to, exact: true })),
  say('words', 'words', `(?:make|change|have) ${THING} (?:say|to say|read|to read) (?:["“](?<q>[^"”]{1,300})["”]|(?<p>[^"“”]{1,120}))`, ({ thing, q, p }) => ({ thing, to: q ?? p, whole: true })),
  say('words', 'words', `(?:change|replace|switch|set) ${THING} (?:to|with) ["“](?<q>[^"”]{1,300})["”]`, ({ thing, q }) => ({ thing, to: q, whole: true })),
  say('words', 'found', '(?:(?:the|our|my|his|her|their) [\\p{L}\'’ ]{2,30}?|it|that|this|we)(?: (?:is|are|starts?|begins?|opens?|(?:should|must|has to|needs to) (?:be|say|read|start))|[\'’](?:s|re))(?: (?:at|on))? (?<to>[^"“”]{1,80}?),? (?:(?:and )?not|instead of)(?: (?:at|on))? (?<from>[^"“”]{1,80})', ({ from, to }) => (/\bnot\b/i.test(to) ? null : { from, to, word: true })),
  say('words', 'clock', `(?:(?<of>it|we|(?:the |our )?[\\p{L}-]+(?: [\\p{L}-]+)?)(?:['’]s)? )?(?:now )?(?:(?:starts?|begins?|opens?|is|are|kicks? off)(?: (?:now )?at)?|at) (?<clock>${CLOCK_SAID})(?: now| instead)?`, ({ of, clock }, _, whole) => ((/^\d{1,2}$/.test(clock) && !/(?:at|starts?|begins?|opens?|off) (?:at )?\d+/i.test(whole)) || /^(?:make|change|set|put|move|add|write|what|who|when)(?![\p{L}])/iu.test(of ?? '') ? null : { clock, of: whatStarts(of) })),
  say('words', 'clock', `(?:change|move|set|make|push|bring) (?:(?<it>it|this|that)|(?:the |our )?(?:(?:start(?:ing)?(?: |$))?(?:time|start)(?: (?:of|for) (?<of>(?:the |our )?[\\p{L}-]+))?|(?<of2>[\\p{L}-]+)(?: time)?)) (?:to|at|back to|up to) (?<clock>${CLOCK_SAID})(?: now| instead)?`, ({ it, of, of2, clock }) => ((it || of2) && /^\d{1,2}$/.test(clock) && !of ? null : { clock, of: whatStarts(of ?? of2) })),
  say('rewrite', 'words', `(?:make ${THING} |(?:say|write) (?<thing2>it) )?(?:${LITTLE} )?(?<how>shorter|friendlier|funnier|simpler|clearer|longer|warmer|more (?:formal|friendly|personal|fun|polite|direct)|less (?:formal|wordy))`, ({ thing, thing2, how }) => ({ thing: thing ?? thing2, how: how.toLowerCase() })),
  say('rewrite', 'words', `(?:(?:translate|put|write|say) ${THING} )?(?:in|into|to) (?<how>spanish|french|german|italian|portuguese|dutch|polish|swedish|danish|norwegian|finnish|turkish|japanese|korean|chinese|hindi|ukrainian|russian|greek|czech|english)`, ({ thing, how }) => ({ thing, how: `in ${how[0].toUpperCase()}${how.slice(1).toLowerCase()}` })),
  say('rewrite', 'words', '(?:rewrite|reword|rephrase) (?<thing>it|this|that|these|the .{2,40})|say (?:it|this) (?:another|a different) way', ({ thing }) => ({ thing, how: 'another way' })),
  say('addWords', 'page', '(?:add|write|put) ["“](?<text>[^"”]{1,300})["”](?: (?<side>under|below|above|over|beside|next to) (?<by>the .{2,40}|it|this))?(?: on (?:it|the page|this page))?', ({ text, side, by }) => ({ text, ...(side && { side: /above|over/i.test(side) ? 'above' : /beside|next/i.test(side) ? 'beside' : 'under' }), ...(by && { by }) })),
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
  say('grow', 'any', `(?:make ${THING} )?(?<much>${LITTLE} )?(?<way>bigger|larger|smaller)(?: ${LITTLE})?`, ({ thing, way }, _, whole) => ({ thing, by: /small/i.test(way) ? 'smaller' : 'bigger', much: howMuch(whole) })),
  say('grow', 'any', `make ${THING} (?<times>twice|three times|half) (?:as (?:big|large)|the size)|(?:double|halve) (?:its|the) size|half the size|twice (?:as big|the size)`, ({ thing }, _, whole) => ({ thing, times: /three/i.test(whole) ? 3 : /twice|double/i.test(whole) ? 2 : 0.5 })),
  say('color', 'any', `(?:make|colou?r|paint|turn|change) ${THING}(?: to| into)? ${COLOR}`, ({ thing, color }) => { const one = oneColor(color); return DARKER.test(color) ? { thing, shift: color.toLowerCase() } : one && { thing, color: one.hex, said: color } }),
  say('color', 'any', `(?:${LITTLE} )?(?<shift>darker|lighter)`, ({ shift }) => ({ shift: shift.toLowerCase() })),
  say('color', 'any', `change the colou?r (?:of ${THING} )?to ${COLOR}`, ({ thing, color }) => { const one = oneColor(color); return one && { thing, color: one.hex, said: color } }),
  say('color', 'any', '(?:make (?:it|them|these) )?(?:the )?(?:same colou?r as|match) (?<as>the .{2,30})', ({ as }) => ({ as })),
  say('color', 'any', '(?:(?:change|pick|try|give (?:it|them)) )?(?:another|a different|a new) colou?r|change (?:the|its) colou?r', () => ({})),
  say('fade', 'any', `(?:fade ${THING}(?: (?:out|back))?(?: ${LITTLE})?|make ${THING.replace('thing', 'thing2')} (?:${LITTLE} )?(?:more )?(?:see[- ]through|transparent|faint(?:er)?)|(?:more )?see[- ]through)`, ({ thing, thing2 }, _, whole) => ({ thing: thing ?? thing2, much: howMuch(whole) })),
  say('fade', 'any', `make ${THING} (?:less see[- ]through|solid|opaque|stronger|(?<pct>\\d{1,3}) ?% (?<what>see[- ]through|transparent|solid|opaque))`, ({ thing, pct, what }, _, whole) => ({ thing, to: pct ? (/solid|opaque/i.test(what) ? Number(pct) : 100 - Number(pct)) / 100 : /less/i.test(whole) ? null : 1, ...(/less/i.test(whole) && { less: true }) })),
  say('move', 'any', `(?:move|nudge|push|shift|bring|drag) ${THING} (?:${LITTLE} )?(?:to the |further |more )?(?<way>up|down|left|right|higher|lower)(?: ${LITTLE}| more| further)?|(?:${LITTLE} )?(?<way2>higher|lower)|(?:${LITTLE} )?(?:more )?to the (?<way3>left|right)`, ({ thing, way, way2: other, way3, way2 = other ?? way3 }, _, whole) => ({ thing, way: { higher: 'up', lower: 'down' }[(way ?? way2).toLowerCase()] ?? (way ?? way2).toLowerCase(), much: howMuch(whole) })),
  say('move', 'any', `(?:put|move|place|center) ${THING} (?:(?:in|at|to|on) (?:the )?)(?<spot>middle|center|top left|top right|bottom left|bottom right|top|bottom)(?: corner)?(?: of the page)?`, ({ thing, spot }) => ({ thing, spot: WHERE[spot.toLowerCase()] })),
  say('turn', 'any', `(?:turn|flip|put) ${THING} upside down`, ({ thing }) => ({ thing, by: 180 })),
  say('turn', 'any', `(?:tilt|rotate|turn) ${THING}(?: (?<much>${LITTLE}))?(?: (?:to the )?(?<way>left|right))?(?: (?:by )?(?<deg>-?\\d{1,3}) ?(?:degrees?|°))?|(?<flat>straighten) ${THING.replace('thing', 'thing2')}(?: out| up)?`, ({ thing, thing2, much, way, deg, flat }) => (flat ? { thing: thing2, to: 0 } : { thing, by: (deg ? Number(deg) : much ? (howMuch(much) === 'lot' ? 20 : 4) : 6) * (/left/i.test(way ?? '') ? -1 : 1) })),
  say('order', 'any', `(?:put|move|send|bring|push) ${THING} (?:(?<way>behind|in front of|under|over|on top of) (?<than>the .{2,30}|everything(?: else)?|it)|(?:to the )?(?<end>front|back|forward|backward|forwards|backwards))|(?<end2>bring forward|send back|bring to front|send to back)`, ({ thing, way, than, end, end2 }) => ({ thing, to: way ? (/behind|under/i.test(way) ? 'behind' : 'front of') : /front|forward/i.test(end ?? end2) ? 'front' : 'back', ...(than && !/^everything|^it$/i.test(than) && { than }) })),
  say('align', 'many', `(?:line|align) ${THING}(?: up)?(?: (?:on|to|at|along) (?:the |their )?(?<side>left|right|top|bottom|middle|center)s?)?|line (?:them|these) up`, ({ thing, side }) => ({ thing, side: side?.toLowerCase() ?? null })),
  say('align', 'any', `(?:cent(?:er|re)) ${THING}|align (?:it )?(?<side>left|right|cent(?:er|re))`, ({ thing, side }) => ({ thing, side: side ? side.toLowerCase().replace('centre', 'center') : 'center', page: true })),
  say('space', 'many', `space ${THING}(?: out)?(?: evenly)?(?: (?<way>across|down|sideways|up and down))?|(?:even out|even up) the (?:spaces|gaps)|(?:same|equal|even) (?:space|gaps?) between (?:them|these)`, ({ thing, way }) => ({ thing, way: /down/i.test(way ?? '') ? 'down' : way ? 'across' : null })),
  say('group', 'many', `group ${THING}(?: together)?|(?<off>ungroup|let go of) ${THING.replace('thing', 'thing2')}|let go of the group|(?<off2>ungroup)`, ({ thing, thing2, off, off2 }, _, whole) => ({ thing: thing ?? (/the group/i.test(thing2 ?? '') ? undefined : thing2), off: Boolean(off ?? off2) || /^let go/i.test(whole) })),
  say('lock', 'any', `(?<off>un)?lock ${THING}(?: (?:in place|down))?`, ({ thing, off }) => ({ thing, off: Boolean(off) })),
  say('copyThing', 'any', `(?:copy|duplicate) ${THING}|(?:make |add |put )?another (?:one )?(?:of these|of those|of them|of it|one|like (?:it|this))(?: (?:on|to) the (?<side>left|right|top|bottom))?|another ${'(?<what>[\\p{L}]+)'}(?: (?:on|to) the (?<side2>left|right))?`, ({ thing, side, side2, what }) => (what && !/^(?:one)$/i.test(what) ? { thing: `the ${what}`, side: side2 ?? null } : { thing, side: (side ?? side2)?.toLowerCase() ?? null })),
  say('remove', 'any', `(?:remove|delete|erase|take out|get rid of|drop) ${THING}|take ${THING.replace('thing', 'thing2')} (?:out|off)`, ({ thing, thing2 }) => ({ thing: thing ?? thing2 })),
]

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

/** The page a page's action is about: the selected one, the one in view, or the only one. */
const pageOfCtx = ({ pages, selected, page }) => selected?.page ?? pages.find((one) => one.id === page) ?? (pages.length === 1 ? pages[0] : null)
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
  const page = pageOfCtx(ctx)
  if (row.about === 'none' || row.about === 'choose') return { target: { ids: [], page: null } }
  if (row.about === 'pages') {
    const one = whichPage(pages, input.which, page)
    return one ? { target: pointed([one.options], one) } : null
  }
  if (row.about === 'page') {
    // with a part of the page selected, "it" is that part, not its page
    if (selected && selected.kind !== 'page' && row.strict) return null
    if (page) return { target: pointed([page.options], page) }
    return pages.length > 1 ? { ask: true, target: { ids: [], page: null } } : null
  }
  if (row.about === 'found') {
    const where = page ? [page] : pages
    // (whole words only; "not 6" is a 6 that stands alone, never the one in "16" or "6:30", and only when there is one)
    const has = input.word ? (o) => alone(input.from, 'gu').exec(wordsOf(o)) : (o) => wordAt(wordsOf(o), input.from) >= 0
    const found = (selected && ['words', 'note'].includes(selected.kind) ? selected.notes : where.flatMap(({ parts }) => parts)).filter(has)
    if (input.word && [...wordsOf(found[0]).matchAll(alone(input.from, 'gu'))].length !== 1) return null
    return found.length === 1 ? { target: pointed(found, pages.find((one) => one.parts.includes(found[0]))) } : null
  }
  if (row.about === 'clock') return page ? { target: pointed([page.options], page) } : null
  const fits = (notes) => notes.length && (!KINDS[row.about] || notes.every((o) => KINDS[row.about].includes(kindOf(o)))) && (row.about !== 'many' || notes.length > 1 || input.off || row.id === 'group')
  const thing = input.thing
  const which = () => (row.id === 'grow' && page ? { target: { ids: [], page: page.id } } : null) // "bigger", and nothing says what: it is asked
  const notesLast = last.length ? pages.flatMap(({ options, parts }) => [options, ...parts]).filter((o) => last.includes(o.id)) : []
  const pageMeant = selected?.kind === 'page' ? selected.page : isPageWord(thing) ? page : !selected && thing && notesLast.length === 1 && kindOf(notesLast[0]) === 'page' ? pages.find(({ id }) => id === notesLast[0].id) : null
  if (selected?.kind === 'page' && !thing && row.id === 'grow') return which()
  if (pageMeant && (isIt(thing) || isPageWord(thing))) { const whole = ofPage(row, input, pageMeant); if (whole) return whole }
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
  const found = page ? thingsSaid(page, thing) : []
  return found.length && fits(found) ? { target: pointed(found, page), named: true } : null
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
const own = (ctx) => ({ pages: [], selected: null, page: null, choosing: null, chosen: false, last: [], ...ctx })
/** What a sentence asks of a design. ctx is described at the top of the file. */
export function readAsk(text, given = {}) {
  const ctx = own(given)
  const clean = cleanRequest(text).replace(/^(?:now|then|also|ok|okay|and|actually|maybe),? /i, '').replace(/ (?:now|instead|maybe)$/i, '')
  if (!clean || clean.length > 300) return null
  const kind = ctx.selected?.kind ?? null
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
    if (row.id === 'draw' && (DRAW_NOT.test(input.describe) || (/^paint/i.test(clean) && PAINTED.test(input.describe)))) continue
    const about = aboutOf(row, input, ctx)
    if (!about) continue
    const { thing, ...rest } = input
    const settled = finish(about.as ?? row.id, rest, about, ctx)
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

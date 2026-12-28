// The words side of the open picture search (pictures/search.mjs), pure: which records answer a search. Which of them may be
// shown is safety.mjs.

/** Lower case, no accents, single spaces. */
export const foldWords = (value) =>
  String(value ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/judgem/g, 'judgm').trim() // museums spell it both ways

/** Markup and line breaks out of a museum's text, cut to `max`. */
export const plainText = (value, max = 200) => {
  const text = String(value ?? '').replace(/<[^<>]*>/g, ' ').replace(/[<>\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

// One word as compared: a plural meets its singular ("lighthouses", "cities", "boxes", "dogs").
const ODD = new Map(Object.entries({ men: 'man', women: 'woman', children: 'child', people: 'person', feet: 'foot', teeth: 'tooth', geese: 'goose', mice: 'mouse', oxen: 'ox',
  leaves: 'leaf', wolves: 'wolf', calves: 'calf', knives: 'knife', loaves: 'loaf', potatoes: 'potato', tomatoes: 'tomato', heroes: 'hero', volcanoes: 'volcano', buffaloes: 'buffalo', mangoes: 'mango' }))
// fishermen: fisherman; not a specimen, not a human
const NO_MEN = /^(?:o|se|sta|acu|hy|regi|abdo|speci|cycla|bitu|albu|dol)men$/, NO_MAN = /^(?:hu|ger|ro|nor|sha|cai|talis|otto|brah)man$/
export function stem(word) {
  if (ODD.has(word)) return ODD.get(word)
  if (word.length > 5 && word.endsWith('men') && !NO_MEN.test(word)) return `${word.slice(0, -2)}an`
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) return word.slice(0, -1)
  return word
}

const ONE_TO_MANY = new Map([...ODD].map(([many, one]) => [one, many]))
/** The same words with the last one in the plural ("palm tree" → "palm trees"); null where it is one, or is not a plain word of Latin letters. */
export function inPlural(query) {
  const said = String(query ?? '').trim()
  const last = /\p{L}+$/u.exec(said)?.[0]
  const word = foldWords(last)
  if (!/^[a-z]{3,}$/.test(word) || stem(word) !== word || word.endsWith('s')) return null
  const many = ONE_TO_MANY.get(word) ?? (/.{2}man$/.test(word) && !NO_MAN.test(word) ? `${word.slice(0, -2)}en` : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : /(?:x|z|ch|sh)$/.test(word) ? `${word}es` : `${word}s`)
  return `${said.slice(0, -last.length)}${many}`
}

// Words of a request that say nothing about what the picture shows.
const EMPTY = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'and', 'or', 'with', 'for', 'to', 'by', 'from', 'some', 'my', 'our',
  'picture', 'pictures', 'photo', 'photos', 'photograph', 'photographs', 'image', 'images', 'stock', 'free'])

const stems = (text) => foldWords(text).split(' ').filter(Boolean).map(stem)

/** The words a search is about ("a photo of two dogs" → two, dog). All of them when none is left. */
export function searchWords(query) {
  const all = foldWords(query).split(' ').filter(Boolean)
  const said = all.filter((word) => !EMPTY.has(word))
  return [...new Set((said.length ? said : all).map(stem))]
}

/** "a photo of the lighthouse" without the words that only ask: "lighthouse". */
export const thingAsked = (query) => String(query ?? '').trim().replace(/^(?:(?:an?|the|some)\s+)?(?:pictures?|photos?|photographs?|images?)\s+of\s+(?:(?:an?|the|some)\s+)?(?=\S)/i, '')

export const MOST_WORDS = 3
export const MOST_LETTERS = 40
const CAPITAL = /^\p{Lu}/u
// Scripts written without spaces: a whole sentence there is one "word". Three words are about six characters.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}ー々]/gu
const MOST_UNSPACED = 6
const YEAR = /^1[5-9]\d{2}s?$|^20\d{2}s?$/
/** Numbers: none where nobody typed them; typed, one of two digits or a year ("1920s car"), never a code, a date or a telephone number. */
const plainNumbers = (words, typed) => {
  const numbers = words.filter((word) => /\p{N}/u.test(word))
  return !numbers.length || (typed && numbers.length === 1 && ((numbers[0].match(/\p{N}/gu)).length <= 2 || YEAR.test(numbers[0])))
}
/**
 * Whether these words may be sent to a collection or to Wikipedia: one to three plain words, 40 letters at most, for every search. Never
 * an address, a code or telephone number, a sentence of somebody's slate, or a name typed as one. typed: a person typed them into a search box, where
 * one capital after the first word is a place ("Eiffel Tower") and two are a name; where nobody did, one is enough ("Maria Lopez"), and
 * first names are looked for as well (safety.mjs mayGoOutUnasked).
 */
export function mayGoOut(query, { typed = false } = {}) {
  const said = String(query ?? '').trim()
  const words = said.split(/\s+/)
  if (!said || said.length > MOST_LETTERS || foldWords(said).split(' ').length > MOST_WORDS || !/^[\p{L}\p{M}\p{N}'’ -]+$/u.test(said)) return false
  if (!plainNumbers(foldWords(said).split(' '), typed) || (said.match(UNSPACED)?.length ?? 0) > (typed ? MOST_UNSPACED : 0)) return false
  return words.slice(1).filter((word) => CAPITAL.test(word)).length <= (typed ? 1 : 0)
}

// What a collection calls its paintings, prints, drawings and photographs; and what is a thing though one of those words stands beside it.
const PICTURES = /\b(?:paintings?|prints?|drawings?|photographs?|photography|watercolou?rs?|negatives?|transparenc(?:y|ies)|posters?|etchings?|engravings?|lithographs?|woodcuts?|pastels?|gouaches?|sketch(?:book)?s?|portfolios?|albums?|bound volume|manuscripts?|books?|oil on|scrolls?)\b/i
const THINGS = /\b(?:vases?|vessels?|ceramics?|porcelain|pottery|textiles?|coins?|medals?|sculptures?|jewelry|furniture|metalwork|glass|costumes?|lacquer|embroider(?:y|ed)|lace|tapestr(?:y|ies)|armou?r|matrix|plates?|woodblock \(|miniature)\b/i
/** 'picture' or 'thing' by what its collection says a work is; undefined where it says nothing this knows. */
export function kindOf(said) {
  const texts = (said ?? []).filter((text) => typeof text === 'string' && text.trim())
  if (!texts.length) return undefined
  return texts.some((text) => PICTURES.test(text)) && !texts.some((text) => THINGS.test(text)) ? 'picture' : 'thing'
}
// A search that names a thing to hold, wear or look at from all sides asks for things ("sunflower bowl", "gold coin").
const NAMED_THINGS = new Set(stems(`bowl vase cup jar jug pot teapot plate dish bottle pitcher box basket coin medal ring necklace bracelet brooch pendant jewelry crown clock watch
  chair table cabinet desk throne mirror lamp candlestick chandelier quilt carpet rug tapestry textile fabric lace embroidery kimono dress costume robe hat shoe fan mask armor helmet sword
  shield dagger sculpture statue statuette figurine bust carving relief tile mosaic amulet spoon knife violin guitar lute piano harp porcelain ceramic pottery glass silver bronze ivory jade furniture doll toy puppet`))
export const asksForThing = (words) => words.some((word) => NAMED_THINGS.has(word))

/** How much of the search a record's own words (title, maker, labels, kind) say, and its title and labels alone: 0 to 1 each. */
export function relevance(words, record) {
  const share = (texts) => {
    const have = new Set(stems(texts.join(' ')))
    return words.length ? words.filter((word) => have.has(word)).length / words.length : 0
  }
  return { all: share([record.title, record.by, ...(record.labels || []), ...(record.words || [])]), title: share([record.title, ...(record.labels || [])]) }
}

// A subject label among this many or fewer says what a picture is of; among more, what is somewhere in it.
const FEW_LABELS = 12
// The Art Institute writes this where nobody has described the picture: materials, not what it shows.
const said = (alt) => (/^a work made of\b/i.test(alt ?? '') ? '' : alt ?? '')
// "花" stands inside "四季花卉圖": those scripts have no spaces to find a word by.
const UNSPACED_WORD = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー々]+$/u
function has(texts) {
  const all = foldWords(texts.filter(Boolean).join(' '))
  const have = new Set(all.split(' ').map(stem))
  return (word) => have.has(word) || (UNSPACED_WORD.test(word) && all.includes(word))
}
// The word, and not the thing: "Miss Rose", "Saint-Cloud", "Church Street", a bookplate or a portrait of somebody of that name.
const CALLED = 'mr|mrs|miss|ms|dr|sir|lady|lord|madame|mlle|mme|saint|st'
// A page of a sketchbook is a few lines, or nothing one can see.
const SKETCH_PAGE = /\b(?:sketch|scrap)book\b/i
const PLACED = 'street|avenue|road|square|lane|row'
const OF_SOMEBODY = /\b(?:portrait of|bookplate)\b/i
const onlyName = (title, word) => OF_SOMEBODY.test(title) || new RegExp(`\\b(?:${CALLED}) ${word}s?\\b|\\b(?:mr|mrs|miss|dr) \\w+ ${word}s?\\b|\\b${word}s? (?:${PLACED})\\b`).test(foldWords(title))

/**
 * How surely a picture shows what was asked, the best first (1 to 4), and within a step the more `sure`: named in the title, and by a second text:
 *   1 a picture whose title or subjects name it     2 a picture that has it somewhere, one subject of many, or a page of a sketchbook
 *   3 a thing whose title or subjects name it       4 only its maker, its kind or a long text says the word, or not all words are said
 * things: the search asks for a thing, so things are as good as pictures.
 */
export function shows(words, record, { things = asksForThing(words) } = {}) {
  const labels = (record.labels || []).filter((label) => !/\(colou?r\)/i.test(label))
  const title = has([record.title, ...(record.titles || [])])
  const subject = has(labels)
  const written = has([said(record.alt)])
  const about = has([record.about])
  const named = (word) => title(word) && (subject(word) || written(word) || !onlyName(record.title, word))
  if (!words.length || !words.every((word) => named(word) || subject(word) || written(word))) return { step: 4, sure: 0 }
  // in the title, and said by a second text: 2 for each word
  const sure = words.reduce((sum, word) => sum + (named(word) ? 1 + Number(subject(word) || written(word) || about(word)) : 0), 0)
  if (record.kind === 'thing' && !things) return { step: 3, sure }
  const plainly = words.every((word) => named(word) || (subject(word) && labels.length <= FEW_LABELS))
  return { step: plainly && !SKETCH_PAGE.test(record.title) ? 1 : 2, sure }
}

// The same picture again, or the next sheet of the same set: one maker, and titles that differ in a number, a bracket or a word; or a
// title of more than one word that is the same whoever made it ("Agony in the Garden"), up to where it goes on ("(recto): …", "; …", "from a …": not
// "Racing Scenes: …", a set of different pictures).
const NOT_SAID = /\([^()]*\)|\[[^[\]]*\]/g
const wordsOf = (title) => new Set(stems(title.replace(NOT_SAID, ' ').replace(/\d+/g, ' ')).filter((word) => !EMPTY.has(word)))
const nearly = (record) => {
  const title = String(record.title ?? ''), by = String(record.by ?? '')
  // ("Rembrandt (Rembrandt van Rijn)" is Rembrandt van Rijn)
  return { by: foldWords(/\(([^()]+)\)/.exec(by)?.[1] ?? by), said: wordsOf(title), lead: wordsOf(title.split(/(?<=\)):|;| from an? /i)[0]) }
}
const shared = (a, b) => { const both = [...a].filter((word) => b.has(word)).length; return { both, share: both / (a.size + b.size - both || 1) } }
const alike = (a, b) => {
  if (a.by === b.by && shared(a.said, b.said).share >= 0.6) return true
  const { both, share } = shared(a.lead, b.lead)
  return share === 1 && both > 1
}

// So many that surely show it are a page by themselves; with fewer, pictures that have it somewhere make it up to this many, and things
// only where not even two pictures show it.
const GOOD_FEW = 4
/**
 * The records of one search in the order they are shown, and how many of them the first page holds.
 * lanes: each collection's records, best first by its own count. They take turns within a step, so no one of them fills the page.
 */
export function inOrder(words, lanes, limit) {
  const things = asksForThing(words)
  const judged = lanes.map((lane) => lane.map((record) => ({ record, near: nearly(record), ...shows(words, record, { things }) })))
  const ordered = []
  for (const step of [1, 2, 3, 4]) {
    const turns = judged.map((lane) => lane.filter((one) => one.step === step).sort((a, b) => b.sure - a.sure))
    for (let i = 0; turns.some((lane) => i < lane.length); i += 1) for (const lane of turns) if (lane[i]) ordered.push(lane[i])
  }
  const first = []
  const again = []
  for (const one of ordered) (first.some((other) => alike(one.near, other.near)) ? again : first).push(one)
  const upTo = (step) => first.filter((one) => one.step <= step).length
  const page = upTo(1) >= GOOD_FEW ? upTo(1) : upTo(2) > 1 ? Math.min(upTo(2), GOOD_FEW) : upTo(3) ? Math.min(upTo(3), GOOD_FEW) : first.length + again.length
  return { records: [...first, ...again].map(({ record }) => record), first: Math.min(limit, page) }
}

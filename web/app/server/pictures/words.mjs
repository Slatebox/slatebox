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
export function stem(word) {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`
  if (word.length > 4 && /(?:ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2)
  if (word.length > 3 && word.endsWith('s') && !/(?:ss|us|is)$/.test(word)) return word.slice(0, -1)
  return word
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

/** How much of the search a record's own words (title, maker, labels, kind) say, and its title and labels alone: 0 to 1 each. */
export function relevance(words, record) {
  const share = (texts) => {
    const have = new Set(stems(texts.join(' ')))
    return words.length ? words.filter((word) => have.has(word)).length / words.length : 0
  }
  return { all: share([record.title, record.by, ...(record.labels || []), ...(record.words || [])]), title: share([record.title, ...(record.labels || [])]) }
}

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

/** How much of the search a record's own words (title, maker, labels, kind) say, and its title and labels alone: 0 to 1 each. */
export function relevance(words, record) {
  const share = (texts) => {
    const have = new Set(stems(texts.join(' ')))
    return words.length ? words.filter((word) => have.has(word)).length / words.length : 0
  }
  return { all: share([record.title, record.by, ...(record.labels || []), ...(record.words || [])]), title: share([record.title, ...(record.labels || [])]) }
}

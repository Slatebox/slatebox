// Numbers written as words, read as their digits ("forty" → 40, "nineteen sixty-nine" → 1969), so that a line that says a number
// is the same line either way. English only: in another language the digits are what is read. Pure.
const ONES = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 }
const TENS = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 }
const BIG = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 }
const names = (...sets) => sets.flatMap(Object.keys).join('|')
const RUN = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:${names(ONES, TENS)})|an?(?=\\s+(?:hundred|${names(BIG)})))(?:(?:[\\s-]+|\\s+and\\s+)(?:${names(ONES, TENS, BIG)}|hundred))*(?![\\p{L}\\p{N}])`, 'giu')

/** The number a row of number words says, or null when they are several numbers side by side. */
function valueOf(words) {
  let total = 0, part = null, last = null
  for (const word of words) {
    if (word in BIG) { if (part === null || (last && last <= BIG[word])) return null; total += part * BIG[word]; last = BIG[word]; part = null; continue }
    if (word === 'hundred') { if (part === null || part >= 100) return null; part *= 100; continue }
    const n = TENS[word] ?? ONES[word]
    if (part === null) part = n
    // (sixty-nine, two hundred and four; "nineteen sixty-nine", "twenty twenty-four" are years)
    else if (part % 100 === 0 && part > 0 ? true : part % 10 === 0 && part % 100 >= 20 && n < 10 && n > 0) part += n
    else if (part >= 10 && part < 100 && n >= 10) part = part * 100 + n
    else return null
  }
  return total + (part ?? 0)
}

/** The text with every number that is written as words in digits. "one" by itself is no number unless it is what is said ("It is one."). */
export const withDigits = (text) => String(text ?? '').replace(RUN, (found, at, whole) => {
  const words = found.toLowerCase().split(/[\s-]+/).filter((word) => word !== 'and').map((word) => (word === 'a' || word === 'an' ? 'one' : word))
  if (words.length === 1 && words[0] === 'one' && !(/(?:^|[:=]|\b(?:is|was|be|are|just|only|exactly|about))\s*$/i.test(whole.slice(0, at)) && /^\s*(?:$|[.,;:!?)])/.test(whole.slice(at + found.length)))) return found
  const value = valueOf(words)
  if (value !== null) return String(value)
  // (several side by side, "two, three" said without the comma: each by itself)
  return found.replace(/[a-z]+/gi, (word) => { const n = ONES[word.toLowerCase()] ?? TENS[word.toLowerCase()]; return n === undefined || n === 1 ? word : String(n) })
})

const TIMES = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, million: 1e6, bn: 1e9, b: 1e9, billion: 1e9, t: 1e12, trillion: 1e12 }
const NUMBER = /(?<![\p{L}\p{N}.,])([-−]|minus\s+)?(\d+(?:[.,]\d+)*)(?:\s?(%|per\s?cent(?!\p{L}))|((?:k|mn?|bn?|t)|\s?(?:thousand|million|billion|trillion))(?![\p{L}\p{N}])|(?![\p{L}\p{N}]))/giu
/** → [{ value, percent, before, after }]: every number a line says, with the words beside it. */
export function numbersIn(text) {
  const line = withDigits(text)
  return [...line.matchAll(NUMBER)].map(({ 0: found, 1: minus, 2: digits, 3: percent, 4: times, index }) => {
    const plain = (/^\d{1,3}(?:\.\d{3}){2,}$/.test(digits) ? digits.replaceAll('.', '') : digits.replace(/,(?=\d{3}(?!\d))/g, '')).replace(',', '.')
    return { value: (minus ? -1 : 1) * Number(plain) * (TIMES[times?.trim().toLowerCase()] ?? 1), percent: Boolean(percent), plain: digits, before: line.slice(0, index), after: line.slice(index + found.length) }
  }).filter(({ value }) => Number.isFinite(value))
}

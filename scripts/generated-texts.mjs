// Long texts made up from a seed, for the tests of readers (long-texts.test.mjs, page-readers.test.mjs): words, lines and
// marks in any order and any number. The same seed makes the same texts.
const PIECES = ['a', 'word', 'two words ', '7', ' ', '\t', '\n', '"', '\'', '(', ')', '[', ']', '{', '}', '<', '>', '/', '\\', '-', '_', '#', '=', ':', ';', ',', '.', '*', '|', '&', '@', '$', '%', '!', '?', '`', '~', 'é', '界']

/** next(n) → a whole number from 0 up to n, the same ones for the same seed. */
export function numbers(seed = 1) {
  return (n) => {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) % n
  }
}
/** A short text of up to most of these parts. */
export const mixed = (next, parts, most = 12) => Array.from({ length: 1 + next(most) }, () => parts[next(parts.length)]).join('')

/** count texts of length characters: half are pieces in any order, half a few pieces each many times over. start stays first. */
export function longTexts(length, { count = 8, seed = 5, start = '', pieces = PIECES } = {}) {
  const next = numbers(seed)
  return Array.from({ length: count }, (_, at) => {
    const out = [start]
    let size = start.length
    while (size < length) {
      const piece = at % 2 ? mixed(next, pieces, 4) : pieces[next(pieces.length)]
      const text = piece.repeat(1 + next(at % 2 ? 3 : Math.ceil(length / 3 / piece.length)))
      out.push(text)
      size += text.length
    }
    return out.join('').slice(0, length)
  })
}

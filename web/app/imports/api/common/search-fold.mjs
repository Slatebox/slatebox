// What somebody looks for and what was written are compared in the same letters: CO2 finds CO₂, m2 finds m² and ㎡, 1/2 finds ½,
// and the other way round. Only the comparing: what is shown and stored stays as it was typed (kept-text.mjs).

/** A text as it is compared: plain letters and digits, lowercase. */
export const searchFold = (text) => String(text ?? '').normalize('NFKC').replace(/⁄/g, '/').toLowerCase()

export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const LONGEST = 6 // letters one sign can stand for, as far as anyone types them ("viii", "tel", "m/s2")
const PATTERN_BYTES = 30000 // MongoDB takes 32,764 bytes
const bytes = (text) => new TextEncoder().encode(text).length
// ㉑, ⒉ and ⑴ read as 21, 2. and (1): never looked for as such, or the 21 in "21/2" would hide 2½
const COUNTED = /^\(?\d{1,2}[.)]?$/

// what each letter, or short run of letters, is also written as: '2' → ² ₂ ２ …, 'tm' → ™. Made once, when somebody first searches.
let written = null
function writtenForms() {
  if (written) return written
  written = new Map()
  const last = 0x1ffff
  for (let code = 0xa0; code <= last; code += 1) {
    if (code === 0xac00) code = 0xd7a4 // Hangul folds to itself
    if (code === 0xd800) code = 0xe000
    const sign = String.fromCodePoint(code)
    if (sign.normalize('NFKC') === sign.normalize('NFC') && sign !== '⁄') continue
    const plain = searchFold(sign)
    if (!plain || plain === sign || plain.length > LONGEST || (plain.length > 1 && COUNTED.test(plain)) || (plain !== ' ' && /^\s|\p{M}/u.test(plain))) continue
    written.set(plain, [...(written.get(plain) ?? []), sign])
  }
  return written
}

function formsOf(said, all) {
  const forms = writtenForms()
  const one = (char) => {
    const others = (forms.get(char) ?? []).filter((sign) => all || sign.length === 1)
    if (!others.length) return escapeRegex(char)
    // two-unit signs stand beside the class: a RegExp without "u" would take their halves
    const inClass = [char, ...others.filter((sign) => sign.length === 1)].map((sign) => sign.replace(/[\]\\^-]/, '\\$&')).join('')
    const beside = others.filter((sign) => sign.length > 1)
    return beside.length ? `(?:[${inClass}]|${beside.join('|')})` : `[${inClass}]`
  }
  let out = ''
  for (let at = 0; at < said.length;) {
    let take = Math.min(LONGEST, said.length - at)
    while (take > 1 && !forms.has(said.slice(at, at + take))) take -= 1
    const run = said.slice(at, at + take)
    const letters = [...run].map(one).join('')
    out += take > 1 ? `(?:${letters}|${forms.get(run).map(escapeRegex).join('|')})` : letters
    at += take
  }
  return out
}

/** The source of a pattern (for MongoDB's $regex or a RegExp, with "i") that finds these words however their letters are written. */
export function writtenAs(words) {
  // as typed first, always: whatever finds itself today goes on doing so
  const typed = escapeRegex(String(words ?? ''))
  for (const all of [true, false]) {
    const out = `(?:${typed}|${formsOf(searchFold(words), all)})`
    if (bytes(out) <= PATTERN_BYTES) return out
  }
  return typed
}

/** For a Mongo selector: { $regex, $options } that finds these words. */
export const wordsPattern = (words) => ({ $regex: writtenAs(words), $options: 'i' })

const ONE_WORD = /^[\p{L}\p{N}_]+$/u
const plainOf = (word) => { const plain = searchFold(word); return plain !== word.normalize('NFC').toLowerCase() && ONE_WORD.test(plain) ? plain : null }
// between two words: a space, "-", "/", "+", "→" …, but not a sign that is letters itself (㎡, ™)
const BETWEEN = /[^\p{L}\p{N}\p{M}_\p{So}]+/u
const partsOf = (text) => String(text ?? '').replace(/\p{So}/gu, (sign) => (ONE_WORD.test(sign.normalize('NFKC')) ? sign : ' ')).split(BETWEEN).filter(Boolean)

/** The words of a text that are read in other letters than they are written ("CO₂-free" → "co2"), for an index kept beside them. */
export const plainForms = (text) => [...new Set(partsOf(text).map(plainOf).filter(Boolean))]

const AS_TYPED = /"|(?:^|\s)-/ // a "phrase" or a -word

/**
 * For names compared directly, as a text search over their words would find them: the whole of what is asked, or any word of it that can
 * be written in other letters, where a word begins (a word of one or two letters: whole). Null for a "phrase" or a -word.
 */
export function namePattern(asked) {
  const said = String(asked ?? '').trim().slice(0, 100)
  if (!said || AS_TYPED.test(said)) return null
  const all = [...new Set([said, ...partsOf(said).filter((word) => /\d/.test(word) || plainOf(word))])]
  const $regex = all.map((words) => `(?:^|[^\\p{L}\\p{N}])${writtenAs(words)}${words.length < 3 ? '(?:$|[^\\p{L}\\p{N}])' : ''}`).join('|')
  return bytes($regex) <= PATTERN_BYTES ? { $regex, $options: 'i' } : { $regex: `(?:^|[^\\p{L}\\p{N}])${writtenAs(said)}`, $options: 'i' }
}

/** What to ask MongoDB's text search (any of the words, every "phrase", none of the -words): both forms of a word. */
export function askedBothWays(asked) {
  return String(asked ?? '').replace(/-?"([^"]*)"|\S+/g, (part, phrase) => {
    if (phrase !== undefined) return part // in quotes: as typed
    const minus = part.startsWith('-') ? '-' : ''
    // (of a -word in several parts, "-CO₂-free", nothing more is left out than was asked)
    const plain = minus ? [plainOf(part.slice(1))].filter(Boolean) : plainForms(part)
    return [part, ...plain.map((word) => minus + word)].join(' ')
  })
}

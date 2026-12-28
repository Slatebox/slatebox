// What somebody looks for and what was written are compared in the same letters: CO2 finds CO₂, m2 finds m² and ㎡, 1/2 finds ½,
// and the other way round. Only the comparing: what is shown and stored stays as it was typed (kept-text.mjs).

/** A text as it is compared: plain letters and digits, lowercase. */
export const searchFold = (text) => String(text ?? '').normalize('NFKC').replace(/⁄/g, '/').toLowerCase()

export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const LONGEST = 6 // letters one sign can stand for, as far as anyone types them ("viii", "tel", "m/s2")
const PATTERN_LIMIT = 24000 // MongoDB takes 32,764 bytes

// what each letter, or short run of letters, is also written as: '2' → ² ₂ ２ …, 'tm' → ™. Made once, when somebody first searches.
let written = null
function writtenForms() {
  if (written) return written
  written = new Map()
  const last = 0x1ffff
  for (let code = 0xa0; code <= last; code += 1) {
    if (code === 0xac00) code = 0xd7a4 // Hangul folds to itself
    if (code === 0xd800) code = 0xe000
    if (code === 0x20000) break
    const sign = String.fromCodePoint(code)
    if (sign.normalize('NFKC') === sign.normalize('NFC') && sign !== '⁄') continue
    const plain = searchFold(sign)
    if (!plain || plain === sign || plain.length > LONGEST || (plain !== ' ' && /^\s|\p{M}/u.test(plain))) continue
    written.set(plain, [...(written.get(plain) ?? []), sign])
  }
  return written
}

/** The source of a pattern (for MongoDB's $regex or a RegExp, with "i") that finds these words however their letters are written. */
export function writtenAs(words) {
  const forms = writtenForms()
  const said = searchFold(words)
  const one = (char) => {
    const others = forms.get(char)
    if (!others) return escapeRegex(char)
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
  return out.length <= PATTERN_LIMIT ? out : escapeRegex(String(words))
}

/** For a Mongo selector: { $regex, $options } that finds these words. */
export const wordsPattern = (words) => ({ $regex: writtenAs(words), $options: 'i' })

const ONE_WORD = /^[\p{L}\p{N}_]+$/u
const plainOf = (word) => { const plain = searchFold(word); return plain !== word.normalize('NFC').toLowerCase() && ONE_WORD.test(plain) ? plain : null }

/** The words of a text that are read in other letters than they are written ("CO₂" → "co2"), for an index kept beside them. */
export const plainForms = (text) => [...new Set(String(text ?? '').split(/\s+/).map((word) => plainOf(word.replace(/^\p{P}+|\p{P}+$/gu, ''))).filter(Boolean))]

/** What to ask MongoDB's text search (any of the words, every "phrase", none of the -words): both forms of a word. */
export function askedBothWays(asked) {
  return String(asked ?? '').replace(/-?"([^"]*)"|\S+/g, (part, phrase) => {
    if (phrase !== undefined) return part // in quotes: as typed
    const bare = part.replace(/^-/, ''), plain = plainOf(bare)
    return plain ? `${part} ${part.startsWith('-') ? '-' : ''}${plain}` : part
  })
}

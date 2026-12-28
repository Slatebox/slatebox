// Words that are shown or stored stay as they were written: 3² is not 32, ½ is not 1⁄2, H₂O is not H2O (NFC).
// What only compares, searches or checks a text reads its folded form instead (NFKC): never keep that one.

const FULL_BRACKET = /[\uff1c\uff1e\ufe64\ufe65]/
const FULL_FORMS = /[\uff01-\uff5e\ufe50-\ufe6b]/g

/**
 * A text to keep. Where it holds an angle bracket in a full-width or small form, its full-width letters and signs become the
 * plain ones, so that whoever strips or closes markup after this sees every bracket ("＜/data＞" is "</data>").
 */
export function keptText(text) {
  const written = String(text ?? '').normalize('NFC')
  return FULL_BRACKET.test(written) ? written.replace(FULL_FORMS, (char) => char.normalize('NFKC')) : written
}

/** The same letters in their full-width and plain form are the same words (Ａ and A); x² and x2 are not. */
export const plainWidth = (text) => String(text ?? '').normalize('NFC').replace(FULL_FORMS, (char) => char.normalize('NFKC'))

/**
 * For words that are only ever cut, never refused for their length: the longest beginning of `written` whose folded form is at
 * most `max` characters, so that a sign that folds longer costs its own place and the rest stays as written.
 */
export function cutToFold(written, fold, max) {
  const whole = (text) => (/[\uD800-\uDBFF]$/.test(text) ? text.slice(0, -1) : text)
  const start = whole(written.slice(0, max))
  if (max === Infinity || fold(start).length <= max) return start
  let low = 0
  let high = start.length
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2)
    if (fold(start.slice(0, middle)).length <= max) low = middle
    else high = middle
  }
  return whole(start.slice(0, low))
}

/**
 * For words that are refused past a limit: at most `max` characters of a text to keep. Its folded form can be many times as long (one sign becomes 18 letters), and that is
 * the one every check reads, up to the same limit: where it fills the limit, it is what is kept, so nothing passes unread.
 */
export const keptWithin = (written, folded, max) => (folded.length >= max && folded.length > written.length ? folded : written).slice(0, max)

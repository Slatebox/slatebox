// Every list a person downloads as a CSV file, one line at a time. The one writer of them: scripts/lists-one-writer.test.mjs
// finds a list written any other way. Pure: used by pages and by the server.
//
// A spreadsheet should show what people wrote. It reads a value that begins with = + - or @ as a sum, so such a value gets a '
// before it and stays words, as it always has here. A number stays a number, below zero too.
//
// Some spreadsheets split a list at semicolons or tabs (Excel does where a comma is the decimal mark), so a value may also
// begin in the middle of one of ours. There a dash, a phone number or a name after a semicolon stays as it was written, and
// only what a spreadsheet would really work out gets the mark.
const SIGN = '[=+\\-@\\uff1d\\uff0b\\uff0d\\uff20]'
// what nobody sees: spaces of every kind, line breaks, signs without a width
const UNSEEN = '\\s\\p{Cc}\\p{Cf}\\p{DI}\\u2800'
const SIGN_FIRST = new RegExp(`^[${UNSEEN}]*${SIGN}`, 'u')
const BEGINS = new RegExp(`(^|[;,\\t\\r\\n])(?=(?:(?![\\t\\r\\n])[${UNSEEN}"])*${SIGN})`, 'gu')
const EQUALS = new RegExp(`^[${UNSEEN}"]*[=\\uff1d]`, 'u')
// a name with a bracket after it, another sheet or another file: more than words and plain numbers
const WORKS = /(?=[|[]|\p{L}[\d_.]*\s*\(|![\p{L}\p{N}_$]|'\s*!|#[\p{L}$'])/gu
const lastOf = (text) => { let last = -1; for (const { index } of text.matchAll(WORKS)) last = index; return last }
const NUMBER = /^-\d+(?:\.\d+)?%?$/

const textOf = (value) => (value === null || value === undefined ? '' : value instanceof Date ? value.toISOString() : String(value))
const quoted = (text) => (/[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)

/** Whether the first sign of a value that a person can see is one a spreadsheet begins a sum with. */
export const beginsWithSign = (value) => SIGN_FIRST.test(textOf(value))

/** One line of a list, without its end: the values between commas. */
export function csvLine(values) {
  const texts = values.map(textOf)
  return texts.map((text, n) => {
    if (typeof values[n] === 'number') return text
    // (split at semicolons, a value runs on into the ones after it)
    let last = null
    const words = text.replace(BEGINS, (split, _split, at) => {
      last ??= lastOf(`${text},${texts.slice(n + 1).join(',')}`)
      const from = at + split.length
      const stays = last < from && (split === '' ? NUMBER.test(text) : !EQUALS.test(text.slice(from)))
      return stays ? split : `${split}'`
    })
    return quoted(/^[\t\r]/.test(words) ? `'${words}` : words)
  }).join(',')
}

/** One value by itself. */
export const csvCell = (value) => csvLine([value])

/** A whole list: its lines, each with its end. */
export const csvOf = (lines, end = '\r\n') => lines.map((values) => csvLine(values) + end).join('')

// Whether a file's first bytes begin an SVG: an optional XML declaration, comments and an optional
// doctype, then <svg. Read once from left to right.
const HEAD_BYTES = 4096
const space = /\s/

export function startsAsSvg(bytes) {
  const text = bytes.subarray(0, HEAD_BYTES).toString('utf8')
  let at = 0
  const skipSpace = () => { while (at < text.length && space.test(text[at])) at++ }
  const starts = (word) => text.slice(at, at + word.length).toLowerCase() === word
  // Goes to just after the next `mark`, or says there is none.
  const past = (mark, from) => {
    const found = text.indexOf(mark, from)
    if (found < 0) return false
    at = found + mark.length
    skipSpace()
    return true
  }
  skipSpace()
  if (starts('<?xml') && !past('>', at + 5)) return false
  while (starts('<!--')) if (!past('-->', at + 4)) return false
  if (starts('<!doctype svg') && !past('>', at + 13)) return false
  return starts('<svg') && at + 4 < text.length && (text[at + 4] === '>' || space.test(text[at + 4]))
}

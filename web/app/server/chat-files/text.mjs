// The words of a plain text file: UTF-8, UTF-16 with its mark, or the older Western encoding Excel still writes a CSV in.
// Pure.
const MARKS = [[[0xef, 0xbb, 0xbf], 'utf-8'], [[0xff, 0xfe], 'utf-16le'], [[0xfe, 0xff], 'utf-16be']]

/** The text, or null when the bytes are none. */
export function textIn(bytes) {
  const marked = MARKS.find(([mark]) => mark.every((byte, i) => bytes[i] === byte))
  if (marked) return new TextDecoder(marked[1]).decode(bytes).replace(/^\ufeff/, '')
  if (bytes.includes(0)) return null
  try {
    return onlyWords(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return onlyWords(new TextDecoder('windows-1252').decode(bytes))
  }
}

// Bytes that happen to decode are no text when many of them are control characters.
function onlyWords(text) {
  const head = text.slice(0, 65_536)
  const marks = head.match(/[\u0001-\u0008\u000e-\u001a\u001c-\u001f\u0080-\u009f]/g)?.length ?? 0
  return marks > head.length / 100 ? null : text
}

/** As it is read: line ends and control characters put right, no more than two empty lines. (A gap is looked at once, from its start.) */
export const plainWords = (text) => text.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/(?<![ \t])[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim()

// A field that takes so many characters (maxLength) lets the browser cut a longer paste without a word. This is the word: what
// is said when that happens, or ''. The field itself does as it always did. Pure.
export function pasteCutLine(field, pasted) {
  if (!field || !['INPUT', 'TEXTAREA'].includes(field.tagName) || field.type === 'password' || field.readOnly || !(field.maxLength > 0)) return ''
  const words = String(pasted ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '')
  const picked = Math.max(0, (field.selectionEnd ?? 0) - (field.selectionStart ?? 0))
  const over = field.value.length - picked + words.length - field.maxLength
  if (over <= 0) return ''
  const n = (value) => value.toLocaleString('en-US')
  return `This field takes ${n(field.maxLength)} characters. The last ${n(Math.min(over, words.length))} of what you pasted ${Math.min(over, words.length) === 1 ? 'was' : 'were'} left out.`
}

// Words as they are drawn: for the words of a page's picture (design/page-words.mjs) and the words a link
// brings (first-slate-route.mjs). Small and on its own: the second one is in every page's first load.

// Signs that are not drawn (where a word may break, which way it reads, one asked for as a picture): nobody sees them, nobody finds a word with them
// in it, and a text could be written in them alone. Only what joins or parts letters in writing that is joined, and what makes one emoji of several, stays.
const UNDRAWN = /[\p{Default_Ignorable_Code_Point}\ufff9-\ufffb\u2800]+/gu
const JOINED = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Khmer}\p{Script=Myanmar}]/u
const PICTURED = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\u20e3#*0-9]/u
const FLAGS = new Set(['gbeng', 'gbsct', 'gbwls'].map((name) => String.fromCodePoint(...Array.from(name, (letter) => 0xe0000 + letter.charCodeAt(0)), 0xe007f)))
/** A text without the signs in it that are not drawn. */
export const drawnText = (text) => text.replace(UNDRAWN, (signs, at) => {
  const before = Array.from(text.slice(Math.max(0, at - 2), at)).at(-1) ?? '', after = at + signs.length < text.length
  if (/^[\u200c\u200d]$/.test(signs) && after && JOINED.test(before)) return signs
  if (/^(?:[\ufe0e\ufe0f]|\ufe0f?\u200d)$/.test(signs) && PICTURED.test(before) && (after || !signs.endsWith('\u200d'))) return signs
  return before === '\u{1f3f4}' && FLAGS.has(signs) ? signs : ''
})

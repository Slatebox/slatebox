// "a" or "an" before a word, by how it sounds (posture 2026-12-11, edges B12: the Mermaid dialog said "Ready: a impact ×
// effort board"). A word in capitals (ER, C4, SVG) is said letter by letter: "an ER diagram", "a C4 diagram". Pure.

const LETTER_AN = new Set('AEFHILMNORSX')
// vowel letters that sound like "you" or "w", and silent h's
const SAYS_A = /^(?:uni|use|usu|uti|ura|ure|uro|eu|ewe|one\b|once\b|ubiq)/i
const SAYS_AN = /^(?:hour|honest|honor|heir)/i

/** "an" or "a" for the word that follows. */
export function aOrAn(word) {
  const text = String(word ?? '').trim()
  if (!text) return 'a'
  const first = text.split(/[\s-]/)[0]
  if (/^[A-Z][A-Z0-9]+$/.test(first) || /^[A-Z][0-9]/.test(first)) return LETTER_AN.has(first[0]) ? 'an' : 'a'
  if (SAYS_AN.test(text)) return 'an'
  if (SAYS_A.test(text)) return 'a'
  return /^[aeiou]/i.test(text) ? 'an' : 'a'
}

/** The word with its article: "an impact × effort board". */
export const withArticle = (word) => `${aOrAn(word)} ${word}`

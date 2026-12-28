// The order a line of words stands in, from the left, where some are read from the right: Hebrew and Arabic, and numbers written in Arabic
// digits. The renderer sets a line that begins at the left by the Unicode rules for such lines (UAX 9); these are the same rules, for a line
// that says nothing of its own about its order. What the server takes apart itself (set-text.mjs) stands as it puts it. Pure: no fonts, no files.
import { inColor, lettersOf, mayRunWide } from './letters.mjs'
import { asSeen } from './served-fonts.mjs'
import { visualPieces } from './set-text.mjs'

/** Letters and signs that may change the order of a line. */
export const FROM_RIGHT = /[\u0590-\u08ff\u200f\ufb1d-\ufdff\ufe70-\ufefc\u{10800}-\u{10fff}\u{1e800}-\u{1efff}]/u
// Signs that show nothing and set an order of their own: nothing here says which comes of it.
const TURNS = /[\u061c\u200e\u202a-\u202e\u2066-\u2069]/u
// (the names are the rules' own)
const KINDS = [
  ['AN', /[\u0600-\u0605\u0660-\u0669\u066b\u066c\u06dd\u08e2]/u],
  ['EN', /[0-9\u00b2\u00b3\u00b9\u06f0-\u06f9\u2070\u2074-\u2079\u2080-\u2089\u2488-\u249b\uff10-\uff19]/u],
  ['ES', /[+\-\u207a\u207b\u208a\u208b\u2212\ufb29\uff0b\uff0d]/u],
  ['ET', /[#$%\u00a2-\u00a5\u00b0\u00b1\u066a\u2030-\u2034\u20a0-\u20cf\u2213\uff03-\uff05\uffe0\uffe1\uffe5\uffe6]/u],
  ['CS', /[,./:\u00a0\u060c\u202f\u2044\uff0c\uff0e\uff0f\uff1a]/u],
  ['ON', /[\u0606\u0607\u060e\u060f\u06de\u06e9\ufd3e-\ufd4f]/u],
  ['AL', /[\u0600-\u07bf\u0860-\u08ff\ufb50-\ufdff\ufe70-\ufefc\u{1ec70}-\u{1efff}]/u],
  ['R', FROM_RIGHT],
  ['L', /[\p{L}\p{Mc}\p{Nl}\p{Nd}]/u],
]
const kindOf = (letter) => { const first = String.fromCodePoint(letter.codePointAt(0)); return inColor(letter) ? 'ON' : KINDS.find(([, signs]) => signs.test(first))?.[0] ?? 'ON' }
const PAIRS = new Map([['(', ')'], ['[', ']'], ['{', '}']])

// (past so many brackets in one line nothing here is said of its order)
const MOST_PAIRS = 64

/** Each letter of a line with its level: 0 from the left, 1 from the right, 2 a number among those. null: not known. */
function levelsOf(text) {
  const letters = lettersOf(text), kinds = letters.map(kindOf), many = kinds.length
  const run = (from, ...of) => { let to = from; while (to < many && of.includes(kinds[to])) to += 1; return to }
  let strong = 'L'
  for (let i = 0; i < many; i++) {
    if (kinds[i] === 'L' || kinds[i] === 'R' || kinds[i] === 'AL') strong = kinds[i]
    else if (kinds[i] === 'EN' && strong === 'AL') kinds[i] = 'AN'
  }
  for (let i = 0; i < many; i++) if (kinds[i] === 'AL') kinds[i] = 'R'
  for (let i = 1; i < many - 1; i++) if (kinds[i - 1] === kinds[i + 1] && ((kinds[i] === 'ES' && kinds[i - 1] === 'EN') || (kinds[i] === 'CS' && (kinds[i - 1] === 'EN' || kinds[i - 1] === 'AN')))) kinds[i] = kinds[i - 1]
  for (let i = 0; i < many; i++) if (kinds[i] === 'ET') { const to = run(i, 'ET'); if (kinds[i - 1] === 'EN' || kinds[to] === 'EN') kinds.fill('EN', i, to); i = to - 1 }
  strong = 'L'
  for (let i = 0; i < many; i++) {
    if (kinds[i] === 'ES' || kinds[i] === 'ET' || kinds[i] === 'CS') kinds[i] = 'ON'
    if (kinds[i] === 'L' || kinds[i] === 'R') strong = kinds[i]
    else if (kinds[i] === 'EN' && strong === 'L') kinds[i] = 'L'
  }
  // (a number stands among those from the right)
  const way = (kind) => (kind === undefined || kind === 'L' ? 'L' : kind === 'ON' ? null : 'R')
  // Two brackets go the way of what they hold and of what stands before them.
  const open = [], pairs = []
  for (const [i, letter] of letters.entries()) {
    if (kinds[i] !== 'ON') continue
    if (PAIRS.has(letter)) open.push(i)
    else { const at = open.findLastIndex((one) => PAIRS.get(letters[one]) === letter); if (at >= 0) { pairs.push([open[at], i]); open.length = at } }
  }
  if (pairs.length > MOST_PAIRS || open.length > MOST_PAIRS) return null
  for (const [from, to] of pairs.sort((a, b) => a[0] - b[0])) {
    const inside = kinds.slice(from + 1, to).map(way)
    if (inside.includes('L')) kinds[from] = kinds[to] = 'L'
    else if (inside.includes('R')) kinds[from] = kinds[to] = kinds.slice(0, from).map(way).findLast(Boolean) ?? 'L'
  }
  for (let i = 0; i < many; i++) if (kinds[i] === 'ON') { const to = run(i, 'ON'), before = way(kinds[i - 1]); kinds.fill(before === way(kinds[to]) ? before : 'L', i, to); i = to - 1 }
  return letters.map((letter, i) => ({ text: letter, level: kinds[i] === 'L' ? 0 : kinds[i] === 'R' ? 1 : 2 }))
}

/** A line the renderer sets as it is, from the left: [{ text, back } | { space: how many }]; back: read from the right. Spaces between two pieces stand apart. null: not known. */
function setAsItIs(text) {
  const levels = levelsOf(text), pieces = []
  if (!levels) return null
  for (const { text: letter, level } of levels) {
    const last = pieces.at(-1)
    if (last?.level === level) last.text += letter
    else pieces.push({ text: letter, level })
  }
  for (const level of [2, 1]) for (let i = 0; i < pieces.length; i++) {
    if (pieces[i].level < level) continue
    let end = i
    while (end < pieces.length && pieces[end].level >= level) end += 1
    pieces.splice(i, end - i, ...pieces.slice(i, end).reverse())
    i = end
  }
  return pieces.flatMap(({ text: all, level }) => {
    const text = all.replaceAll('\u200f', ''), back = level === 1, words = text.trim(), before = text.length - text.trimStart().length, after = words ? text.length - text.trimEnd().length : 0
    const parts = [...(before ? [{ space: before }] : []), ...(words ? [{ text: words, back }] : []), ...(after ? [{ space: after }] : [])]
    return back ? parts.reverse() : parts
  })
}

/**
 * The pieces of a line in the order they are seen, from the left: [{ emoji } | { text, back } | { space: how many }], or null when that is not known.
 * apart: whether the server takes the line apart itself, as it does one with an emoji, or whose letters may run wider than their room.
 */
export function seenPieces(text) {
  if (!FROM_RIGHT.test(text)) return visualPieces(text)
  if (TURNS.test(text)) return null
  if (!lettersOf(text).some(inColor) && !mayRunWide(text)) return setAsItIs(text)
  // (set: which of those the server sets by themselves a piece is of)
  const pieces = visualPieces(text).map((piece, set) => (piece.text ? setAsItIs(piece.text) : [piece])?.map((one) => ({ ...one, set })) ?? null)
  return pieces.includes(null) ? null : pieces.flat()
}

const LETTERS_FROM_RIGHT = /^[\p{Script=Hebrew}\p{Script=Arabic}\p{M}]+$/u
/** The same for a line whose words are drawn one by one as outlines (served-fonts.mjs). one: of a word of both kinds only its own place is known. */
export const outlinedPieces = (text) => asSeen(text.split(' ')).flatMap((word, i) => [...(i ? [{ space: 1 }] : []), ...(word ? [{ text: word, back: LETTERS_FROM_RIGHT.test(word), one: FROM_RIGHT.test(word) && !LETTERS_FROM_RIGHT.test(word) }] : [])])

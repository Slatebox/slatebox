// Lines of a picture's text the renderer (librsvg) does not set well by itself. It draws every letter as an outline
// in the text's own color, so an emoji would come out as a dark blot; and it lets a line run past its note when its
// font is wider than the canvas's (data-room says how wide it may be). Here such lines are found in an SVG and taken
// apart into what stands beside what; the renderer's process (render-svg.mjs) then measures the pieces in its own
// fonts, draws each emoji once, in color, and sets the line again. Pure: text in, pieces out.
import { inColor, lettersOf, RIGHT_TO_LEFT } from './letters.mjs'

/** The letters a line, and what sets it, may have at most to be taken apart. */
const MOST_LETTERS = 2000
/** The letters all such lines of a picture may have: they are looked at one by one here, on the server's own thread. */
const MOST_APART = 60_000

// What the renderer takes, in µs, for one letter and square (measured with text that does not repeat: a Chinese character has
// the most strokes), for an emoji and square, and once for each different emoji it makes or piece of words it measures.
// A rare Chinese character is looked for in more fonts, and none may hold it.
const COST = { latin: 12, han: 36, rare: 108, other: 18, emoji: 150, different: 1200 }
const isHan = (code) => (code >= 0x2e80 && code < 0x3000) || (code >= 0x3400 && code < 0xa000) || (code >= 0xf900 && code < 0xfb00) || (code >= 0xd840 && code < 0xd890)
const isRare = (code) => (code >= 0x3400 && code < 0x4dc0) || (code >= 0xf900 && code < 0xfb00) || (code >= 0xd840 && code < 0xd890)
const isLatin = (code) => code < 0x590 || (code >= 0x1e00 && code < 0x2c00)

/** How often a picture's letters are gone through: again for each square of 2000 points; drawing each where it stands takes as long as one and a half times more. */
export const passesOver = ({ width, height }) => Math.max(1, Math.ceil(width / 2000)) * Math.max(1, Math.ceil(height / 2000)) + 1.5

/**
 * About how long a picture's text keeps the renderer, in µs. Words written as outlines cost nothing here. width, height: the
 * picture's points; set: linesToSet's; latin: what a Latin letter costs (0: only the others count).
 */
export function textWork(svg, { width, height }, set = null, { latin = COST.latin } = {}) {
  let each = 0
  const after = (text, from) => {
    const found = svg.indexOf(text, from)
    return found < 0 ? svg.length : found
  }
  for (let at = 0; at < svg.length;) {
    const open = after('<', at)
    for (let i = at; i < open; i++) {
      const code = svg.charCodeAt(i)
      // (the second half of a character is no letter of its own)
      if (code < 0xdc00 || code > 0xdfff) each += isLatin(code) ? latin : isRare(code) ? COST.rare : isHan(code) ? COST.han : COST.other
    }
    // (a style sheet is not drawn)
    at = after('>', svg.startsWith('<style', open) ? after('</style', open) : open) + 1
  }
  return passesOver({ width, height }) * (each + COST.emoji * (set?.emoji ?? 0)) + COST.different * (set?.different ?? 0)
}
/** The most of it an export may be: eight seconds of everybody's turn. */
export const MOST_WORK = 8e6

const NUMBER = /^\p{Nd}/u
const LETTER = /\p{L}/u
// A cheap look first: most pictures have none.
const MAYBE = /[\p{Emoji_Presentation}\p{Regional_Indicator}\ufe0f\u20e3]| data-room=/u
const EMOJI = /[\p{Emoji_Presentation}\p{Regional_Indicator}\ufe0f\u20e3]/u

const SIGNS = /^[%‰$€£¥₪°]$/
const CLOSES = { '(': ')', '[': ']', '{': '}', '«': '»', '“': '”', '‘': '’', '‹': '›', '"': '"' }
/**
 * Brackets and quotes go together, as Unicode has it for brackets (UAX 9, N0): the line's way, or, with nothing but words the
 * other way inside and before them, that way. Else "(GDPR) 2026" in a Hebrew line would come out as "GDPR) 2026)".
 */
function pairsTogether(letters, base) {
  const open = [], pairs = []
  let before = base
  for (const [i, letter] of letters.entries()) {
    if (letter.way !== null) before = letter.way
    letter.goes = letter.way ?? (letter.number ? (before === 0 ? 0 : 1) : null)
    const from = open.findLastIndex((one) => one.closes === letter.text)
    if (from >= 0) {
      pairs.push([open[from].i, i])
      open.length = from
    } else if (CLOSES[letter.text] && open.length < 63) open.push({ i, closes: CLOSES[letter.text] })
  }
  // in the order they open: one that is settled counts for those after it
  for (const [first, last] of pairs.sort((a, b) => a[0] - b[0])) {
    const inside = new Set(letters.slice(first + 1, last).map((one) => one.goes))
    if (!inside.has(0) && !inside.has(1)) continue
    let earlier = first - 1
    while (earlier >= 0 && letters[earlier].goes === null) earlier -= 1
    const way = inside.has(base) || (letters[earlier]?.goes ?? base) === base ? base : 1 - base
    for (const one of [letters[first], letters[last]]) one.pair = one.goes = way
  }
}

/**
 * A line as pieces from left to right, [{ emoji } | { text } | { space: how many }], in the order a browser shows
 * them on a line that starts at the left: words read from right to left stand in that order around an emoji too.
 * fromRight: on a line that starts at the right, where other words and numbers are what stands apart.
 */
export function visualPieces(line, { fromRight = false } = {}) {
  // Each letter: which way it goes (1 to the left), or null for one that goes with its neighbours.
  const letters = lettersOf(line).map((text) => {
    const emoji = inColor(text)
    return { text, emoji, way: emoji ? null : text === '\u200e' ? 0 : RIGHT_TO_LEFT.test(text) && !/^[\u0660-\u0669\u06f0-\u06f9]/.test(text) ? 1 : LETTER.test(text) ? 0 : null, number: !emoji && NUMBER.test(text) }
  })
  // (a % or a currency sign beside a number is part of it, as in Hebrew; Arabic writes it after)
  for (const [i, letter] of letters.entries()) if (SIGNS.test(letter.text) && (letters[i - 1]?.number || letters[i + 1]?.number) && !/\p{Script=Arabic}/u.test(line)) letter.number = true
  pairsTogether(letters, fromRight ? 1 : 0)
  if (fromRight) {
    let strong = 1 // the way of the last word: a number after a Latin one goes on with it
    for (const letter of letters) {
      if (letter.way !== null) strong = letter.way
      letter.after = strong
      letter.way = letter.way === 1 ? 1 : letter.way === 0 || letter.number || letter.pair === 0 ? 2 : letter.pair ?? null
    }
    for (let i = 0; i < letters.length; i++) {
      if (letters[i].way !== null) continue
      let end = i
      while (end < letters.length && letters[end].way === null) end += 1
      const inside = end === i + 1 && letters[i - 1]?.number && letters[end]?.number && /[.,:/-]/.test(letters[i].text)
      const way = letters[i - 1]?.way === 2 && letters[end]?.way === 2 && (inside || letters[i - 1].after === 0) ? 2 : 1
      for (; i < end; i++) letters[i].way = way
      i -= 1
    }
  } else if (letters.some((letter) => letter.way === 1)) {
    // A number goes on the way of the words before it, its own digits still left to right (level 2).
    let before = 0
    for (const letter of letters) {
      if (letter.way !== null) before = letter.way
      else if (letter.number && before === 1) letter.way = 2
      else if (letter.number) letter.way = 0
      else if (letter.pair !== undefined) letter.way = letter.pair
    }
    // What stands between two that go left goes left; anything else goes with the line.
    for (let i = 0; i < letters.length; i++) {
      if (letters[i].way !== null) continue
      let end = i
      while (end < letters.length && letters[end].way === null) end += 1
      const way = i > 0 && end < letters.length && letters[i - 1].way && letters[end].way ? 1 : 0
      // (a point or a colon inside a number stays in it)
      const inside = end === i + 1 && letters[i - 1]?.way === 2 && letters[end]?.way === 2 && /[.,:/-]/.test(letters[i].text)
      for (; i < end; i++) letters[i].way = inside ? 2 : way
      i -= 1
    }
  } else for (const letter of letters) letter.way = 0
  const pieces = []
  for (const { text, emoji, way } of letters) {
    const kind = emoji ? 'emoji' : /^\s/.test(text) ? 'space' : 'text'
    const last = pieces.at(-1)
    const beside = last && last.kind !== 'emoji' && !emoji && last.way === way
    if (beside && last.kind === 'text' && kind === 'space') last.after += text
    else if (beside && last.kind === kind) {
      last.text += last.after + text
      last.after = ''
    } else pieces.push({ kind, text, way, after: '' })
  }
  // The spaces that ended a run of words stand apart: the renderer drops them from a text's ends.
  const parted = pieces.flatMap(({ kind, text, way, after }) => (after ? [{ kind, text, way }, { kind: 'space', text: after, way }] : [{ kind, text, way }]))
  // From the deepest level up, each stretch at that level or past it is turned round.
  for (const level of [2, 1]) {
    for (let i = 0; i < parted.length; i++) {
      if (parted[i].way < level) continue
      let end = i
      while (end < parted.length && parted[end].way >= level) end += 1
      parted.splice(i, end - i, ...parted.slice(i, end).reverse())
      i = end
    }
  }
  // A sign at the end of words that go left keeps to them (U+200F, which shows nothing) when they are set alone.
  const ends = (text) => [text.at(0), text.at(-1)].every((ch) => RIGHT_TO_LEFT.test(ch))
  return parted.map(({ kind, text, way }) => (kind === 'emoji' ? { emoji: text } : kind === 'space' ? { space: text.length } : { text: way === 1 && !ends(text) ? `\u200f${text}\u200f` : text }))
}

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
/** A value's characters, or null for an entity of the file's own. */
function plain(value) {
  let odd = false
  const text = value.replace(/&(#x?[0-9a-f]+|\w+);/gi, (_, name) => {
    if (NAMED[name]) return NAMED[name]
    const code = /^#x/i.test(name) ? parseInt(name.slice(2), 16) : name[0] === '#' ? Number(name.slice(1)) : NaN
    if (code > 0 && code <= 0x10ffff) return String.fromCodePoint(code)
    odd = true
    return ''
  })
  return odd ? null : text
}

// A text is taken apart only when all that sets it is known here: anything else (a transform, a style, a class, a
// path to follow) stays as it is.
const KNOWN = new Set(['x', 'y', 'text-anchor', 'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'xml:lang', 'fill', 'fill-opacity', 'opacity', 'data-room', 'direction'])
const NUMERIC = /^-?\d+(\.\d+)?(px)?$/
function attributes(source) {
  const out = {}
  const rest = source.replace(/\s+([\w:-]+)=("([^"]*)"|'([^']*)')/g, (_, name, _q, a, b) => {
    out[name] = plain(a ?? b)
    return ''
  })
  return rest.trim() || Object.entries(out).some(([name, value]) => value === null || !KNOWN.has(name)) ? null : out
}

function lineOf(set, text) {
  if (!['x', 'y', 'font-size'].every((name) => NUMERIC.test(set[name] ?? '')) || !['letter-spacing', 'opacity', 'fill-opacity', 'data-room'].every((name) => set[name] === undefined || NUMERIC.test(set[name]))) return null
  if (set.fill === 'none' || !(parseFloat(set['font-size']) > 0)) return null
  const { x, y, 'text-anchor': anchor = 'start', 'font-size': size, 'letter-spacing': spacing = '0', opacity, 'fill-opacity': fillOpacity, 'data-room': room, direction, ...style } = set
  const fromRight = direction === 'rtl' // (such a line starts at its right side)
  return { x: parseFloat(x), y: parseFloat(y), size: parseFloat(size), anchor: fromRight ? { start: 'end', end: 'start' }[anchor] ?? anchor : anchor, spacing: parseFloat(spacing), opacity: opacity ?? null, fillOpacity: fillOpacity ?? null, room: room ? parseFloat(room) : null, style, pieces: visualPieces(text.replace(/\s+/g, ' ').trim(), { fromRight }) }
}

/**
 * The lines of an SVG's text that hold emoji, or have only so much room, taken apart, or null when none does.
 * → { parts: [svg | line] }: the SVG in order, each such line in place of its <text>:
 *   { x, y, size, anchor, spacing, opacity, fillOpacity, room, style: its other attributes, pieces: visualPieces }
 * emoji: how many there are; different: how many emoji and pieces of words are not the same; more: there were more such
 * lines than are taken apart (as many as MOST_WORK allows), left as they were.
 */
export function linesToSet(svg) {
  if (!MAYBE.test(svg)) return null
  const parts = []
  const different = new Set()
  let from = 0
  let emoji = 0
  let letters = 0
  let more = false
  for (const found of svg.matchAll(/<text\b([^<>]*)>([^<]*(?:<tspan\b[^<>]*>[^<]*<\/tspan>[^<]*)*)<\/text>/g)) {
    if (found[1].length > MOST_LETTERS || !(EMOJI.test(found[2]) || found[1].includes(' data-room='))) continue
    const set = attributes(found[1])
    if (!set) continue
    // One line, or lines that each say only where they start.
    const spans = [...found[2].matchAll(/<tspan\b([^<>]*)>([^<]*)<\/tspan>/g)]
    if (spans.some(([, own, text]) => own.length > MOST_LETTERS || text.length > MOST_LETTERS) || (!spans.length && found[2].length > MOST_LETTERS)) continue
    if (spans.length && found[2].replace(/<tspan\b[^<>]*>[^<]*<\/tspan>/g, '').trim()) continue
    const lines = (spans.length ? spans.map(([, own, text]) => ({ own: attributes(own), text: plain(text) })) : [{ own: {}, text: plain(found[2]) }])
      .map(({ own, text }) => (own && text !== null && Object.keys(own).every((name) => name === 'x' || name === 'y') ? lineOf({ ...set, ...own }, text) : null))
    if (lines.includes(null)) continue
    letters += found[2].length
    more = letters > MOST_APART || different.size * COST.different > MOST_WORK
    if (more) break
    for (const line of lines) for (const piece of line.pieces) {
      if (piece.emoji) emoji += 1
      if (piece.emoji || piece.text) different.add(piece.emoji || piece.text)
    }
    parts.push(svg.slice(from, found.index), ...lines)
    from = found.index + found[0].length
  }
  return parts.length ? { parts: [...parts, svg.slice(from)], emoji, different: different.size, more } : null
}

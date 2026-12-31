// A note's words laid out the way the canvas lays them out (slateboxjs core/Node.ts, wrapText.ts and
// Typography.ts), from the view's note (server/mcp/slate-view.mjs) and a font (note-fonts.mjs):
//   the letters its text case draws; words wrapped between words at the note's width; a word too wide
//   for the line kept whole, the text shrunk to fit it (a web address breaks after its slashes and
//   dots); a note that grows taller for its words; the block set against the side it is aligned to.
// Lines are broken in one place, here (fill), for the words of a slate and for the plain paragraphs of a signed
// record's PDF (wrapWords, attestations/render.mjs).
// Pure: every width comes from the font it is given.

const SHRINK_FLOOR = 0.3
const SOFT_FLOOR = 0.5
const BREAK_AFTER = /(?<=[/.\-_?&=#])(?=.)/u

/**
 * Text as an SVG file may hold it. Pasted words can carry control characters and halves of characters,
 * which XML refuses (one ends the whole file) and the canvas shows nothing for; a slide's own line break
 * (a vertical tab) is a space, as the canvas breaks words there.
 */
export const plainText = (text) => String(text ?? '').replace(/[\v\f]/g, ' ').replace(/[^\P{Cc}\t\n\r]|\p{Cs}|[\uFFFE\uFFFF]/gu, '')

/** The characters drawn for a note's text under its text case, as CSS text-transform draws them. */
export function displayText(text, transform) {
  if (transform === 'uppercase') return text.toUpperCase()
  if (transform === 'lowercase') return text.toLowerCase()
  if (transform === 'capitalize') return text.replace(/(^|[\s\-‐-―([{"'“‘/])(\p{Ll})/gu, (_, before, letter) => before + letter.toUpperCase())
  return text
}

/**
 * The most, from `least` (always taken) to `all`, that fits, where more is never narrower. It is looked for from `guess` in
 * steps that double, then by halves, so nothing much longer than what fits is ever measured.
 */
function mostThatFits(fits, least, all, guess) {
  let low = least
  let high = all + 1
  let step = 1
  for (let next = Math.min(all, Math.max(least + 1, guess)); high - low > 1 && next > low && next < high; step *= 2) {
    if (fits(next)) {
      low = next
      if (high <= all) break
      next = Math.min(all, low + step)
    } else {
      high = next
      if (low > least) break
      next = high - step
    }
  }
  while (high - low > 1) {
    const half = (low + high) >> 1
    if (fits(half)) low = half
    else high = half
  }
  return low
}

// So few things left are measured together first.
const FEW = 40

/**
 * `count` things in a row (words, the letters of a word) set in lines: on each as many as fit(from, to) says do, one at least.
 * guess: how many the first line may take. past: how many more to look at past what fits, where one of them can have no
 * width of its own. → [[from, to], …]
 */
function fill(count, fit, { guess = 2, past = 0 } = {}) {
  const lines = []
  for (let from = 0; from < count;) {
    const left = count - from
    let n = left
    if (left > 1 && !(left <= FEW && fit(from, count))) {
      const fits = (k) => fit(from, from + k)
      const all = left <= FEW ? left - 1 : left
      n = mostThatFits(fits, 1, all, guess)
      for (let k = Math.min(all, n + past); k > n; k--) if (fits(k)) n = k
      guess = n
    }
    lines.push([from, from + n])
    from += n
  }
  return lines
}

// Letters as people see them: a heart and what makes it red, a family, an accent on its letter. One of more than
// LONGEST_LETTER parts (no real one is) is taken apart again.
const LONGEST_LETTER = 40
const letterOf = new Intl.Segmenter('en', { granularity: 'grapheme' })
const PLAIN = /^[\x20-\x7e]*$/

/** Where each letter of a word ends. */
function letterEnds(word) {
  const ends = []
  let at = 0
  const parts = PLAIN.test(word) ? word : Array.from(letterOf.segment(word), ({ segment }) => segment)
  for (const part of parts) for (const letter of part.length > LONGEST_LETTER ? part : [part]) ends.push(at += letter.length)
  return ends
}

// A letter with no width of its own (an accent, a joiner) can make a longer line the one that fits: so far past a cut is
// looked at too (never needed in a word of plain letters).
const PAST = 6

/** A word in pieces no wider than maxWidth, each as many of its letters as fit, one at least. */
function cutWord(word, maxWidth, width) {
  const ends = letterEnds(word)
  const part = (from, to) => word.slice(from ? ends[from - 1] : 0, ends[to - 1])
  return fill(ends.length, (from, to) => width(part(from, to)) <= maxWidth, { guess: 8, past: PLAIN.test(word) ? 0 : PAST }).map(([from, to]) => part(from, to))
}

/** Plain text in lines no wider than maxWidth (width(text) says how wide a line is), a longer word cut between its letters. */
export function wrapWords(text, maxWidth, width) {
  const out = []
  for (const paragraph of String(text || '').split(/\r?\n/)) {
    let words = []
    const end = () => {
      out.push(...fill(words.length, (from, to) => width(words.slice(from, to).join(' ')) <= maxWidth).map(([from, to]) => words.slice(from, to).join(' ')))
      words = []
    }
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const parts = cutWord(word, maxWidth, width)
      // a word too long for a line of its own begins one, and other words may follow its last part
      if (parts.length > 1) {
        end()
        out.push(...parts.slice(0, -1))
      }
      words.push(parts.at(-1))
    }
    if (words.length) end()
    else out.push('')
  }
  while (out.length && out[out.length - 1] === '') out.pop()
  return out
}

/** One paragraph's words as the pieces a line is made of. joined: no space before it (part of a longer word). */
function tokensOf(text, width, measure) {
  const floor = width / SHRINK_FLOOR
  const tokens = []
  // (as the canvas measures a word it cuts: letter by letter)
  const cut = (word) => cutWord(word, width, (part) => [...part].reduce((sum, letter) => sum + measure(letter), 0))
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = measure(word)
    if (w <= width / SOFT_FLOOR) {
      tokens.push({ text: word, width: w, joined: false })
      continue
    }
    const pieces = word.split(BREAK_AFTER).filter(Boolean)
    let first = true
    for (const piece of pieces.length > 1 ? pieces : [word]) {
      const whole = measure(piece)
      for (const part of whole <= floor ? [piece] : cut(piece)) {
        tokens.push({ text: part, width: part === piece ? whole : measure(part), joined: !first })
        first = false
      }
    }
  }
  return tokens
}

/** The pieces in lines no wider than wrapAt. */
function linesOf(tokens, wrapAt, space) {
  const widthOf = (from, to) => {
    let width = tokens[from].width
    for (let i = from + 1; i < to; i++) width = width + (tokens[i].joined ? 0 : space) + tokens[i].width
    return width
  }
  return fill(tokens.length, (from, to) => widthOf(from, to) <= wrapAt).map(([from, to]) => ({
    text: tokens.slice(from, to).map((token, i) => (i && !token.joined ? ` ${token.text}` : token.text)).join(''),
    width: widthOf(from, to),
  }))
}

const TAPERED = { diamond: 0.6, triangle: 0.55, star: 0.5, ellipse: 0.82, circle: 0.82 }

/** The part of the note its words wrap and shrink to (area), and the box they are placed in (place). */
function areasOf(node, height) {
  const inset = node.textInset || [0, 0, 0, 0]
  const [left, right, top, bottom] = inset
  const narrow = (a) => ({ x: a.x + a.w * left, y: a.y + a.h * top, w: a.w * (1 - left - right), h: a.h * (1 - top - bottom) })
  if (node.textBox) {
    const [x, y, w, h] = node.textBox
    const box = narrow({ x: x * node.w, y: y * height, w: w * node.w, h: h * height })
    return { area: box, place: box }
  }
  const share = TAPERED[node.shape] || 1
  const room = node.linkRoom || 0
  return {
    area: narrow({ x: (node.w * (1 - share)) / 2 + room, y: (height * (1 - share)) / 2, w: node.w * share - 2 * room, h: height * share }),
    place: narrow({ x: 0, y: 0, w: node.w, h: height }),
  }
}

/** The box a note's words are placed in, in the note's own. */
export const placeOf = (node) => areasOf(node, node.h).place

/**
 * Where a note's words go, in the note's own box (0, 0 is its top left corner).
 * fontOf(node, weight) → a font of note-fonts.mjs.
 * → null with no words, else { height: the note's height once it has grown for them,
 *   lines: [{ text, x, y (the baseline), width, size, color, weight, font }], shrink: null | { scale, x, y } }
 */
export function layoutNote(node, fontOf) {
  const words = displayText(plainText(node.text), node.textTransform)
  if (!words.trim()) return null
  const base = node.fontSize
  const spacing = node.letterSpacing || 0
  const styles = node.textLines || null
  const maxWidth = Math.max(24, areasOf(node, node.h).area.w - 14)

  // The words in lines. The whole text shares one wrap width; paragraphs with their own style wrap each at theirs.
  const paragraphs = words.split('\n').map((text, i) => {
    const style = styles?.[i] || null
    const size = style?.fontSize || base
    const font = fontOf(node, style?.weight ?? null)
    const measure = (word) => (font.width(word, Boolean(spacing)) + spacing * [...word].length) * size
    const space = (font.space + spacing) * size
    return { size, font, space, color: style?.color || null, weight: style?.weight ?? null, tokens: tokensOf(text, maxWidth, measure) }
  })
  const widest = (list) => list.reduce((max, p) => p.tokens.reduce((m, t) => Math.max(m, t.width), max), 0)
  const wrapAtFor = (list) => Math.min(Math.max(maxWidth, widest(list)), maxWidth / SHRINK_FLOOR)
  const shared = styles ? null : wrapAtFor(paragraphs)
  let fit = 1
  const lines = []
  for (const p of paragraphs) {
    const wrapAt = shared ?? wrapAtFor([p])
    fit = Math.min(fit, Math.max(SHRINK_FLOOR, Math.min(1, maxWidth / wrapAt)))
    const made = linesOf(p.tokens, wrapAt, p.space)
    for (const line of made.length ? made : [{ text: '', width: 0 }]) lines.push({ ...line, size: p.size, font: p.font, color: p.color, weight: p.weight })
  }

  // The step from each line to the next.
  const { alignX, alignY } = node
  const leading = (node.lineHeight || 1.3) * base
  const stepOf = (above, line) => (!styles ? leading
    : alignY === 'top' ? 1.2 * above.size + 0.1 * line.size
      : alignY === 'bottom' ? 0.35 * above.size + 0.95 * line.size
        : 0.65 * (above.size + line.size))
  let extra = 0
  for (let i = 1; i < lines.length; i++) {
    lines[i].dy = stepOf(lines[i - 1], lines[i])
    extra += lines[i].dy
  }
  // A line's baseline from the point its text is placed at: hung from its top, on it, or centred on it.
  const drop = (line) => (alignY === 'top' ? 0.8 * line.font.ascent : alignY === 'bottom' ? 0 : (line.font.ascent - line.font.descent) / 2) * line.size

  let y = 0
  let top = Infinity
  let bottom = -Infinity
  let block = 0
  for (const line of lines) {
    y += line.dy || 0
    line.y = y + drop(line)
    if (!line.text) continue
    top = Math.min(top, line.y - line.font.ascent * line.size)
    bottom = Math.max(bottom, line.y + line.font.descent * line.size)
    block = Math.max(block, line.width)
  }

  // A note grows taller for its words, never shorter; a custom outline keeps its shape and a note whose size is meant (sized) its
  // height, and the words shrink.
  const needed = Math.ceil((bottom - top) * fit) + 14
  const height = !node.textBox && !node.sized && needed > node.h + 1 ? needed : node.h
  const { area, place } = areasOf(node, height)
  const [dx, dyNudge] = node.textOffset || [0, 0]
  const x = (alignX === 'left' ? place.x + 5 : alignX === 'right' ? place.x + place.w - 5 : place.x + place.w / 2) + dx
  const at = (alignY === 'top' ? place.y + 5 : alignY === 'bottom' ? place.y + place.h - 5 - extra : place.y + place.h / 2 - extra / 2) + dyNudge
  for (const line of lines) {
    line.y += at
    line.x = alignX === 'left' ? x : alignX === 'right' ? x - line.width : x - line.width / 2
  }

  // Words that still do not fit shrink about the edge they are aligned to.
  let shrink = null
  const free = Math.min((area.w - 12) / block, (area.h - 10) / (bottom - top))
  if (area.w > 12 && area.h > 10 && free < 0.999) {
    shrink = {
      scale: Math.max(SHRINK_FLOOR, free),
      x,
      y: alignY === 'top' ? at + top : alignY === 'bottom' ? at + bottom : at + (top + bottom) / 2,
    }
  }
  return { height, lines: lines.filter((line) => line.text), shrink }
}

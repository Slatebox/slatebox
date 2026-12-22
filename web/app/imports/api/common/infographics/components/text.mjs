// Text measure for the infographic compiler (owner AppA, A1). The compiler runs on the server, in
// the browser and in node tests, without fonts to measure, so widths are estimated per character
// class and family and err wide: a note sized from them always holds its words on the canvas. The
// browser may pass a real measure (ctx.measureText) instead.
//
// What the engine does with a note's text (SlateboxJS Node.fitHeightToText, and
// presentationCompose engineTextHeight): wraps it at the note's width less 14, draws each line at
// lineHeight x size (1.3 until the engine's typography keys land) and pads it by 7 on each side.

/** The engine's text padding on each side of a note. */
export const TEXT_PAD = 7
/** The engine's line height before the typography keys (E3). */
export const ENGINE_LINE_HEIGHT = 1.3

// Advance per character class, as a share of the font size, for each theme family (measured high).
const FAMILY = {
  Inter: 1, Manrope: 1.01, 'Space Grotesk': 1.0, Fraunces: 1.03, Lora: 0.97, Anton: 0.78, 'IBM Plex Mono': 1.08,
}
const CLASS = { upper: 0.68, lower: 0.54, digit: 0.6, space: 0.27, narrow: 0.3, wide: 0.9, other: 0.62 }

function classOf(ch) {
  if (ch === ' ') return CLASS.space
  if (/[0-9]/.test(ch)) return CLASS.digit
  if (/[ilj.,:;'!|’‘()[\]]/.test(ch)) return CLASS.narrow
  if (/[mwMW@%&]/.test(ch)) return CLASS.wide
  if (/[A-Z]/.test(ch)) return CLASS.upper
  if (/[a-z]/.test(ch)) return CLASS.lower
  return CLASS.other
}
// Laying a page out asks this of every character many times over, so the plain ones are worked out once.
const PLAIN = Array.from({ length: 128 }, (_, code) => classOf(String.fromCharCode(code)))
const advance = (ch) => PLAIN[ch.codePointAt(0)] ?? classOf(ch)

const transformed = (text, textCase) => {
  if (textCase === 'uppercase') return String(text).toUpperCase()
  if (textCase === 'lowercase') return String(text).toLowerCase()
  return String(text)
}

/**
 * Estimated width of one line. style: { family, size, weight, tracking (em), case }.
 */
export function lineWidth(text, style) {
  const t = transformed(text, style.case)
  const fam = FAMILY[style.family] ?? 1.02
  const weight = Number(style.weight) || 400
  const bold = 1 + Math.max(0, weight - 400) / 100 * 0.022
  let w = 0
  for (const ch of t) w += advance(ch)
  return w * fam * bold * style.size + Math.max(0, t.length - 1) * (style.tracking || 0) * style.size
}

/** The lines `text` wraps into at width `max` (words whole; each written line starts a new one). */
export function wrapLines(text, style, max, measure = lineWidth) {
  const lines = []
  for (const para of String(text ?? '').split('\n')) {
    const words = para.trim().split(/\s+/).filter(Boolean)
    if (!words.length) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const next = line ? `${line} ${word}` : word
      if (line && measure(next, style) > max) {
        lines.push(line)
        line = word
      } else line = next
    }
    lines.push(line)
  }
  return lines.length ? lines : ['']
}

/**
 * What a text note needs: → { width (the widest line, without padding), height (the note's height,
 * padding included), lines, longestWord }. `lineHeight` is the multiple the engine draws with.
 */
export function measureText(text, style, maxWidth, { lineHeight = ENGINE_LINE_HEIGHT, measure = lineWidth } = {}) {
  const inner = Math.max(8, maxWidth - 2 * TEXT_PAD)
  const lines = wrapLines(text, style, inner, measure)
  const width = Math.max(0, ...lines.map((line) => measure(line, style)))
  const longestWord = Math.max(0, ...String(text ?? '').split(/\s+/).filter(Boolean).map((word) => measure(word, style)))
  const height = Math.ceil(lines.length * style.size * lineHeight + 2 * TEXT_PAD)
  return { width, height, lines: lines.length, longestWord, fits: longestWord <= inner }
}

/** The largest size ≤ style.size (and ≥ min) at which text fits w x h. → size */
export function fitSize(text, style, w, h, { min = 11, lineHeight = ENGINE_LINE_HEIGHT, measure = lineWidth } = {}) {
  for (let size = style.size; size > min; size *= 0.94) {
    const m = measureText(text, { ...style, size }, w, { lineHeight, measure })
    if (m.fits && m.height <= h) return Math.round(size * 10) / 10
  }
  return min
}

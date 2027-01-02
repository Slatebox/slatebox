/* eslint-disable no-param-reassign -- the drawing's elements are styled in place */
// The words a board writes on the slate itself, beside its columns: its name, its question, a plan's dates and sums. Their colors
// are made for a white slate. On a slate with a background of its own they take one that reads there (4.5:1 at least), chosen
// from that background; where no one color would (a photo, or a gradient from light to dark), they get a ring or a card of white
// behind them. The canvas (boardWordsOn.mjs) and every picture, file and app that draws a board (server/common/board-paint.mjs) ask here.
// A color that is not the board's own standard one, as a designed board's, is left as it is. Nothing is saved.
import { CANVAS, contrast, followsTheme, mix, parseColor, toHex } from './canvasTheme.mjs'

const READS = 4.5
const PAPER = '#ffffff'
const share = (value) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1)
// the standard colors of such words, by the engine's names for them (slateboxjs boardLayer layerInk, boardChrome chromeInk)
// a note of the board's own without a box (a column's count, a gauge's words) has its words in this
const NOTE_INK = '#1d2b2a'
const STANDARD = /^var\(--slatebox-board-(?:title|canvas-ink|ink|accept|half|refuse|launch), *#[0-9a-f]{6}\)$/i

/**
 * What such words stand on: { colors } (each opaque, all of a gradient's), or { photo: true }. Null on a white slate.
 * drawn: how much of the background the drawing shows, 'all', 'file' (a photo is left out: the color under it) or 'color' (that alone).
 */
export function groundOf(containerStyle, drawn = 'all') {
  const style = drawn === 'color' ? { backgroundColor: containerStyle?.backgroundColor } : typeof containerStyle === 'string' ? { backgroundColor: containerStyle } : containerStyle
  if (followsTheme(style)) return null
  const over = (value, under, part = 1) => { const color = parseColor(value); return color && mix({ ...color, a: 1 }, under, color.a * share(part)) }
  const base = over(style.backgroundColor || PAPER, PAPER), read = (color, part) => (base ? over(String(color ?? '').trim().replace(/\s+[\d.]+%$/, ''), base, part) : null)
  const placed = Array.isArray(style.backgroundGradientStops) ? style.backgroundGradientStops : []
  const stops = placed.length > 1 ? placed.map((stop) => read(stop?.color, stop?.opacity)) : (Array.isArray(style.backgroundGradientColors) ? style.backgroundGradientColors : []).map((color) => read(color))
  const blends = style.backgroundColorAsGradient && stops.length > 1
  // (a color by its name or in another way of writing it isn't read here: judged as a photo is)
  if (blends ? stops.includes(null) : !base || (drawn === 'all' && style.backgroundImage && style.backgroundImage !== 'none')) return { photo: true }
  const flat = blends ? stops : [base]
  const glows = (Array.isArray(style.backgroundGlows) ? style.backgroundGlows : []).flatMap((glow) => {
    const color = parseColor(glow?.color)
    return color ? flat.map((under) => mix({ ...color, a: 1 }, under, color.a * share(glow.opacity ?? 0))) : []
  })
  return { colors: [...flat, ...glows] }
}

/** The color words of `ink` take on this ground: null when they read as they are, { ink }, or { ink, behind } for a ring or a card behind them. */
export function inkOnGround(ink, ground) {
  const own = parseColor(ink)
  if (!ground || !own) return null
  if (ground.photo) return { ink, behind: PAPER }
  const least = (color) => Math.min(...ground.colors.map((under) => contrast(color, under)))
  if (least(own) >= READS) return null
  // a color that says something (a launch, a sum in green) keeps its hue
  const says = Math.max(own.r, own.g, own.b) - Math.min(own.r, own.g, own.b) >= 40
  const tones = says ? [PAPER, '#000000'].flatMap((to) => [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((amount) => toHex(mix(to, own, amount)))) : []
  const found = [...tones, CANVAS.dark.ink, PAPER, '#000000'].find((color) => least(color) >= READS)
  return found ? { ink: found } : { ink, behind: PAPER }
}

/** Whether a column is painted: one without a fill (a number line, its tray) leaves its words on the slate's own background. */
export const isPainted = (fill) => fill !== 'transparent' && fill !== 'none'

/**
 * A drawing's notes (as a file or an app has them) with the words of such notes in a color for this ground, where they stand beside
 * the columns: a pipeline's forecast over its board.
 */
export function noteWordsOn(nodes, ground) {
  if (!ground) return nodes
  const columns = nodes.map(({ options }) => options).filter(({ id, backgroundColor }) => /(?:^|:)column-/.test(id) && isPainted(backgroundColor))
  return nodes.map((node) => {
    const { id, text, backgroundColor, foregroundColor, xPos, yPos, width, height } = node.options, x = xPos + width / 2, y = yPos + height / 2
    if (!/(?:^|:)(?:caption|gauge|lane)-/.test(id) || !text?.trim() || backgroundColor !== 'transparent' || foregroundColor !== NOTE_INK) return node
    const look = columns.some((one) => x > one.xPos && x < one.xPos + one.width && y > one.yPos && y < one.yPos + one.height) ? null : inkOnGround(NOTE_INK, ground)
    return look ? { ...node, options: { ...node.options, foregroundColor: look.ink, ...(look.behind && { backgroundColor: look.behind }) } } : node
  })
}

/** Whether a painted color is the board's own standard one for words on the slate ('var(--slatebox-board-title, #1f3d33)'). */
export const isStandardInk = (color) => STANDARD.test(String(color ?? '').trim())
/** The color itself in such a name: 'var(--slatebox-board-title, #1f3d33)' → '#1f3d33'. */
export const plainInk = (color) => /, *([^)]+)/.exec(color)?.[1] ?? color

// on words whose color is set here: the color they had
const MARK = 'data-sb-on-ground'
// (the engine's own ring, slateboxjs boardLayer)
const RING = { 'stroke-width': 4, 'stroke-linejoin': 'round', 'paint-order': 'stroke' }
// what a board writes: its painted words, and its notes without a box
const NOTES = ['caption', 'gauge', 'lane'].flatMap((kind) => [`^="${kind}-`, `*=":${kind}-`]).map((id) => `[data-governed="decoration"][data-node-id${id}"] > text`)
const WORDS = ['[data-board-chrome] text, [data-board-layer] text, [data-board-layer-top] text', ...NOTES].join(', ')
const middleOf = (el) => { const box = el.getBoundingClientRect(); return [box.left + box.width / 2, box.top + box.height / 2] }

/** One word's color, with the ring behind it; look: what inkOnGround says, null for its own. */
function wear(text, own, look) {
  if (!look && !text.hasAttribute(MARK)) return
  if (!look && own === NOTE_INK) text.style.removeProperty('fill')
  else text.style.setProperty('fill', look && !look.behind ? look.ink : own)
  for (const [key, value] of Object.entries({ ...RING, stroke: look?.behind })) { if (look?.behind) text.setAttribute(key, value); else text.removeAttribute(key) }
  if (look) text.setAttribute(MARK, own); else text.removeAttribute(MARK)
}
/** The words among these that have a standard color, and it. (Words with a ring of the engine's own can be read already.) */
const standardWords = (texts) => [...texts].map((text) => ({ text, own: text.getAttribute(MARK) ?? (text.closest('[data-governed]') ? text.getAttribute('fill') : text.style.getPropertyValue('fill')) }))
  .filter(({ text, own }) => (isStandardInk(own) || own === NOTE_INK) && (text.hasAttribute(MARK) || !text.hasAttribute('paint-order')))

/** Gives the board's words on the canvas under `root` their color on this ground (groundOf), on the words themselves, so a copy of the drawing has it too. */
export function inkBoardWords(root, ground) {
  if (!ground && !root.querySelector(`[${MARK}]`)) return
  const words = standardWords(root.querySelectorAll(WORDS))
  const columns = words.length ? [...root.querySelectorAll('[data-node-id^="column-"], [data-node-id*=":column-"]')].filter((column) => isPainted(column.querySelector('[data-node-background-path]')?.getAttribute('fill'))).map((column) => column.getBoundingClientRect()) : []
  // (every place is read before anything is set)
  const looks = words.map(({ text, own }) => {
    const [x, y] = middleOf(text)
    return columns.some((box) => x > box.left && x < box.right && y > box.top && y < box.bottom) ? null : inkOnGround(plainInk(own), ground)
  })
  words.forEach(({ text, own }, i) => wear(text, own, looks[i]))
}

const KEPT = ['style', MARK, 'stroke', ...Object.keys(RING)]
/**
 * Runs fn, an export that copies the live canvas at once, with the board's words in colors for the background the copy shows,
 * and puts the canvas back as it was. The engine draws a board's name anew in the copy (slateboxjs boardChrome paintPlain): there
 * too. shown: clear (the copy has no background, or a stage that sets the words itself), png (it is filled with the slate's color), behind (who asks lays all of the slate's background behind it: a video). A copy shows no gradient over white, and no photo (slateboxjs core/Export.ts paintBackground).
 */
export function inkedForExport(fn, engine, { clear = false, png = false, behind = false } = {}) {
  const root = engine?.canvas?.node, style = engine?.options?.containerStyle
  if (!root?.querySelectorAll || !groundOf(style)) return fn()
  const photo = style.backgroundImage && style.backgroundImage !== 'none', white = followsTheme({ backgroundColor: style.backgroundColor })
  const ground = !clear && (behind || photo || !white) ? groundOf(style) : png ? groundOf(style, 'color') : null
  const before = [...root.querySelectorAll(WORDS)].map((text) => [text, KEPT.map((key) => [key, text.getAttribute(key)])])
  const names = [...(engine.boardChromes ?? [])].map((entry) => [entry, entry.paintPlain])
  try {
    for (const [entry, paint] of names) {
      entry.paintPlain = (under, ...more) => {
        paint.call(entry, under, ...more)
        for (const { text, own } of standardWords(under.querySelectorAll('text'))) wear(text, own, inkOnGround(plainInk(own), ground))
      }
    }
    inkBoardWords(root, ground)
    return fn()
  } finally {
    for (const [entry, paint] of names) entry.paintPlain = paint
    for (const [text, was] of before) for (const [key, value] of was) { if (value === null) text.removeAttribute(key); else text.setAttribute(key, value) }
  }
}

// The picture of a slate with its drawings in it: slateViewModel (server/mcp/slate-view.mjs) plus each
// note's own drawing (svgContent), for everything that leaves the server as a picture: the agents'
// exports, files sent to other apps, show_slate, a course's stops.
//
// A drawing is never passed on as stored. It goes through sanitizeArtwork (slateboxjs/operations), the
// same cleaning the app stores and shows it with, every time; what that refuses is left out and said.
// The work is done in short turns, inside one limit of size and one of time for the whole slate, so a
// slate full of heavy drawings never holds the server: past a limit the rest are left out and said.
import { ARTWORK_ALIGNS, ARTWORK_FITS, ARTWORK_LIMITS, parseArtwork, sanitizeArtwork } from 'slateboxjs/operations'
import { flattenShape, parseShapePath } from 'slateboxjs/shapes'
import { MOST_PARTS, drawsTooMuchOf, roughParts } from '../../imports/api/common/drawing-parts.mjs'
import { finish } from '../../imports/api/common/steps.mjs'
import { MOST_WORK } from '../../imports/api/common/svg-parts.mjs'
import { applyArtworkTokens } from '../../imports/ui/components/infographics/infographic-export.mjs'
import { safeColor, viewModelSteps } from '../mcp/slate-view.mjs'
import { addDesign } from './design-file.mjs'
import { leaveOut } from './left-out.mjs'
import { plainText } from './note-words.mjs'
import { labelLacks, layoutOf, lineSvg, noteSvg, wordSteps } from './slate-export-svg.mjs'
import { turns } from './turns.mjs'

/** What one picture may carry: letters of a note and of all its notes together, letters of all its drawings together, ms of cleaning them, letters of the outlines whose place for words is worked out, letters of its long outlines (pen strokes), and what its drawings may come to together, in parts and in the work of counting them (as much as four at the most one may have). draw: its notes are drawn here too, in turns, so slateSvg only puts them together. */
export const PICTURE_LIMITS = Object.freeze({ text: 10000, words: 150_000, drawings: 4_000_000, ms: 3000, measure: 2_000_000, outlines: 4_000_000, parts: 4 * MOST_PARTS, work: 4 * MOST_WORK, draw: true })
/** The same for a view that rides in a tool's answer and is asked for again and again. */
export const VIEW_LIMITS = Object.freeze({ text: 2000, words: 900_000, drawings: 300_000, ms: 1000, measure: 400_000, outlines: 150_000, parts: 4 * MOST_PARTS, work: 4 * MOST_WORK })

const some = (count, one, many) => (count === 1 ? `1 ${one}` : `${count} ${many}`)
const finite = (n) => typeof n === 'number' && Number.isFinite(n)
const f = (n) => String(Math.round(n * 1000) / 1000)

// The last drawings cleaned, by their stored markup: a view that refreshes does not clean them again.
const KEEP_LETTERS = 6_000_000
const kept = new Map()
let keptLetters = 0
function cleaned(markup) {
  const had = kept.get(markup)
  if (had) return had
  const made = sanitizeArtwork(markup)
  let result = made?.ok && staysInside(made.svg) ? { svg: plainText(made.svg), viewBox: made.viewBox } : { svg: made?.drawn ? false : null }
  // (as a slate counts it when it is stored: common/plain-stored.mjs)
  if (result.svg) {
    const work = { left: MOST_WORK }
    result = finish(drawsTooMuchOf(result.svg, work)) ? { svg: false } : { ...result, parts: roughParts(result.svg), work: MOST_WORK - Math.max(0, work.left) }
  }
  kept.set(markup, result)
  keptLetters += markup.length
  for (const old of kept.keys()) {
    if (keptLetters <= KEEP_LETTERS || old === markup) break
    kept.delete(old)
    keptLetters -= old.length
  }
  return result
}

/** The box a legacy drawing's shapes fill (the canvas stretches that box over the note), or null when it cannot be told. */
function contentBox(svg) {
  const root = parseArtwork(svg)
  let box = null
  const add = (x1, y1, x2, y2) => {
    if (![x1, y1, x2, y2].every(Number.isFinite)) throw new RangeError('no box')
    box = box ? [Math.min(box[0], x1), Math.min(box[1], y1), Math.max(box[2], x2), Math.max(box[3], y2)] : [x1, y1, x2, y2]
  }
  const visit = (element) => {
    const a = Object.fromEntries(element.attrs)
    const n = (name) => Number(a[name] ?? 0)
    if (a.transform) throw new RangeError('no box')
    switch (element.name) {
      case 'path': for (const poly of flattenShape(parseShapePath(a.d || ''))) for (const [x, y] of poly) add(x, y, x, y); break
      case 'rect': add(n('x'), n('y'), n('x') + n('width'), n('y') + n('height')); break
      case 'circle': add(n('cx') - n('r'), n('cy') - n('r'), n('cx') + n('r'), n('cy') + n('r')); break
      case 'ellipse': add(n('cx') - n('rx'), n('cy') - n('ry'), n('cx') + n('rx'), n('cy') + n('ry')); break
      case 'line': add(Math.min(n('x1'), n('x2')), Math.min(n('y1'), n('y2')), Math.max(n('x1'), n('x2')), Math.max(n('y1'), n('y2'))); break
      case 'polygon':
      case 'polyline': {
        const p = String(a.points || '').trim().split(/[\s,]+/).map(Number)
        for (let i = 0; i + 1 < p.length; i += 2) add(p[i], p[i + 1], p[i], p[i + 1])
        break
      }
      case 'text': case 'use': case 'image': throw new RangeError('no box')
      default:
    }
    if (!['defs', 'clipPath', 'mask', 'pattern', 'title', 'desc'].includes(element.name)) for (const child of element.children) if (!('text' in child)) visit(child)
  }
  try {
    if (root) visit(root)
  } catch {
    return null
  }
  return box && box[2] > box[0] && box[3] > box[1] ? [box[0], box[1], box[2] - box[0], box[3] - box[1]] : null
}

// As the canvas reads a drawing's record (slateboxjs core/ArtworkDraw.ts isStoredArtwork).
const COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%+-]{1,60}\)|[a-z]{3,30})$/i
/** Whether the canvas can read a drawing's record; it draws nothing for one it cannot, and neither does a picture. */
function readable(art) {
  if (!ARTWORK_FITS.includes(art.fit) || !ARTWORK_ALIGNS.includes(art.align)) return false
  if (!Array.isArray(art.viewBox) || art.viewBox.length !== 4 || !art.viewBox.every(finite) || !(art.viewBox[2] > 0 && art.viewBox[3] > 0)) return false
  if (!art.tokens || typeof art.tokens !== 'object' || Array.isArray(art.tokens)) return false
  const tokens = Object.entries(art.tokens)
  return tokens.length <= ARTWORK_LIMITS.maxTokens && tokens.every(([name, color]) => ARTWORK_LIMITS.tokenName.test(name) && typeof color === 'string' && COLOR.test(color.trim()))
}

// A drawing's references stay inside it: every url() and link is to one of its own parts, however it is written.
const REACHES = /(?:\b|-)(?:url|src|image|image-set|cross-fade|element)\(/i
const NAMES = { quot: '"', apos: "'", amp: '&', lt: '<', gt: '>', colon: ':', sol: '/', lpar: '(', rpar: ')', num: '#', Tab: '\t', NewLine: '\n' }
const letter = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '')
const readAs = (value) => value
  .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));?/gi, (all, hex, dec, name) => (hex ? letter(parseInt(hex, 16)) : dec ? letter(Number(dec)) : NAMES[name] ?? all))
  .replace(/\/\*[\s\S]*?(?:\*\/|$)/g, '')
  .replace(/\\(?:([0-9a-f]{1,6})\s?|([\s\S]))/gi, (_, hex, plain) => (hex ? letter(parseInt(hex, 16)) : plain))
const OWN_PART = /url\(\s*["']?#[^)"']*["']?\s*\)/gi
/** The second look at what sanitizeArtwork (the engine's) passed, so a hole in the one is not a hole in the other. */
export function staysInside(svg) {
  for (const [tag, name] of svg.matchAll(/<([A-Za-z][\w:.-]*)[^>]*>/g)) {
    if (/^(?:style|script|foreignObject|iframe|animate\w*|set)$/i.test(name.replace(/^.*:/, ''))) return false
    for (const [, key, double, single] of tag.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
      if (/^xmlns(?::|$)/i.test(key)) continue
      const value = readAs(double ?? single)
      if (/^(?:xml:base|src)$/i.test(key)) return false
      if (/(?:^|:)href$/i.test(key) && !/^\s*#/.test(value)) return false
      if (REACHES.test(value.replace(OWN_PART, ''))) return false
    }
  }
  return true
}

const ROOT_SIZING = /\s(?:width|height|x|y|viewBox|preserveAspectRatio|xmlns(?::xlink)?)="[^"]*"/g

/**
 * A note's drawing as one <svg> that fits itself to whatever box it is given, as the canvas fits it
 * (slateboxjs core/ArtworkDraw.ts): its colors painted in, its ids its own (part: a prefix), its fit
 * and alignment kept. → the markup, null when the note's drawing is refused, or false when it comes to more
 * than is drawn at once.
 */
function drawingOf(o, part, all) {
  const art = o.artwork && typeof o.artwork === 'object' ? o.artwork : null
  let markup = String(o.svgContent || o.svgString).trim()
  // An older icon may be stored as its bare shapes.
  const bare = !art && !/^(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(markup)
  if (bare) markup = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${markup}</svg>`
  if (art && !readable(art)) return null
  const { svg, viewBox, parts, work } = cleaned(markup)
  if (!svg) return svg
  if (parts > all.parts || work > all.work) return false
  all.parts -= parts
  all.work -= work
  // The cleaned markup writes every < > and " inside a value as an entity, so a tag is exactly what stands between < and >.
  const own = (art ? applyArtworkTokens(svg, art.tokens) : svg).replace(/<[^>]*>/g, (tag) => tag
    .replace(/\sdata-sb-token-[a-z]+="[^"]*"/g, '')
    .replace(/(\sid=")/g, `$1${part}`)
    .replace(/(\s(?:xlink:)?href="#)/g, `$1${part}`)
    .replace(/url\(\s*(?:['"]|&quot;)?#([^)'"\s&]+)(?:['"]|&quot;)?\s*\)/g, `url(#${part}$1)`))
  const root = (box, aspect, rest = '') =>
    `<svg xmlns="http://www.w3.org/2000/svg"${/xlink:href=/.test(own) ? ' xmlns:xlink="http://www.w3.org/1999/xlink"' : ''} viewBox="${box.map(f).join(' ')}" preserveAspectRatio="${aspect}"${rest}>`
  if (art) return own.replace(/^<svg\b([^>]*)>/, (_, attrs) => root(art.viewBox, art.fit === 'none' ? 'none' : `${art.align} ${art.fit}`, attrs.replace(ROOT_SIZING, '')))
  // An older icon: its shapes' own bounds are stretched over the note, whatever stands in them.
  return `${root(contentBox(svg) || viewBox, 'none')}${bare ? own.replace(/^<svg\b[^>]*>|<\/svg>$/g, '') : own}</svg>`
}

const inside = (n, low, high) => Math.min(high, Math.max(low, n))
/**
 * What stands behind the notes besides the canvas's color, as the canvas reads it (slateboxjs core/containerBackground.ts,
 * Paint.ts paintBackdrop): { gradient?, glows? } to draw, and lacks: what a picture leaves out, in plain words.
 */
function backdropOf(style) {
  if (!style || typeof style !== 'object') return { lacks: [] }
  const out = { lacks: [] }
  const placed = (Array.isArray(style.backgroundGradientStops) ? style.backgroundGradientStops : [])
    .filter((stop) => safeColor(stop?.color) && finite(stop.offset))
    .map((stop) => ({ offset: inside(stop.offset, 0, 1), color: safeColor(stop.color), ...(finite(stop.opacity) && stop.opacity < 1 && { opacity: inside(stop.opacity, 0, 1) }) }))
  const colors = (Array.isArray(style.backgroundGradientColors) ? style.backgroundGradientColors : []).flatMap((color) => {
    const [, plain, at] = /^(.*?)(?:\s+(\d{1,3}(?:\.\d+)?)%)?$/.exec(String(color ?? '').trim()) || []
    return safeColor(plain) ? [{ color: safeColor(plain), at: at === undefined ? null : inside(Number(at) / 100, 0, 1) }] : []
  })
  const stops = placed.length > 1 ? placed : colors.map(({ color, at }, i) => ({ offset: at ?? i / Math.max(1, colors.length - 1), color }))
  if (style.backgroundColorAsGradient && stops.length > 1) {
    const angle = style.backgroundGradientAngle
    out.gradient = style.backgroundGradientType === 'radial' ? { type: 'radial', stops } : { type: 'linear', angle: angle === null || angle === undefined || !Number.isFinite(Number(angle)) ? 180 : Math.round(((Number(angle) % 360) + 360) % 360), stops }
  } else if (typeof style.backgroundImage === 'string' && style.backgroundImage && style.backgroundImage !== 'none') out.lacks.push('picture')
  const glows = (Array.isArray(style.backgroundGlows) ? style.backgroundGlows : []).slice(0, 4)
    .filter((glow) => glow && [glow.x, glow.y, glow.radius, glow.opacity].every(finite) && glow.radius > 0 && safeColor(glow.color))
    .map((glow) => ({ x: glow.x, y: glow.y, radius: glow.radius, color: safeColor(glow.color), opacity: inside(glow.opacity, 0, 1) }))
  if (glows.length) out.glows = glows
  if (finite(style.backgroundGrain?.opacity) && style.backgroundGrain.opacity > 0) out.lacks.push('paper grain')
  return out
}

/**
 * The slate as a picture draws it, its drawings with it.
 * slate: drawnSlate(slate). limits: PICTURE_LIMITS, or VIEW_LIMITS for a view.
 * pause: the turns it takes (an export's end when its time is up: slate-export.mjs exportTurns).
 * → slateViewModel's picture, where a note with a drawing carries it (drawing: one cleaned <svg>), a
 *   note its words make taller is as tall as the canvas draws it, and warnings (only when there are
 *   any) says in plain words what the picture leaves out.
 */
export async function slatePicture(slate, limits = PICTURE_LIMITS, { now = () => performance.now(), pause = turns({ now }) } = {}) {
  const viewOf = async (json, options) => {
    const steps = viewModelSteps(json, options)
    for (;;) {
      const { done, value } = steps.next()
      if (done) return value
      await pause()
    }
  }
  const picture = await viewOf(slate, { maxText: limits.text, measure: limits.measure, outlines: limits.outlines })
  const { lacks: behind, ...backdrop } = backdropOf(slate?.options?.containerStyle)
  if (limits.draw && (backdrop.gradient || backdrop.glows)) picture.backdrop = backdrop
  const optionsById = new Map()
  for (const node of Array.isArray(slate?.nodes) ? slate.nodes : []) {
    const o = node?.options
    if (o?.id !== undefined && o.id !== null && !optionsById.has(String(o.id).slice(0, 128))) optionsById.set(String(o.id).slice(0, 128), o)
  }
  if (limits.draw) addDesign(picture, optionsById)
  let room = limits.drawings
  const all = { parts: limits.parts, work: limits.work }
  let spent = 0
  let refused = 0
  let over = 0
  let cut = 0
  let words = limits.words
  let wordless = 0
  let strokes = 0
  const taller = new Map()
  for (const [i, node] of picture.nodes.entries()) {
    const o = optionsById.get(node.id)
    if (o.svgContent || o.svgString) {
      // A drawing's note has no words, fill or border of its own.
      Object.assign(node, { text: '', fill: 'none', stroke: 'none', strokeWidth: 0 })
      delete node.gradient
      delete node.effects
      delete node.outlineLeft
      await pause()
      const size = String(o.svgContent || o.svgString).length
      const start = now()
      if (size > room || spent > limits.ms) over += 1
      else {
        const drawing = drawingOf(o, `d${i}-`, all)
        if (drawing === null) refused += 1
        else if (drawing === false || drawing.length > room) over += 1
        else {
          node.drawing = drawing
          room -= drawing.length
        }
      }
      spent += now() - start
      if (!node.drawing) leaveOut(node, 'drawing')
      continue
    }
    if (node.outlineLeft) {
      strokes += 1
      leaveOut(node, 'outline')
    }
    if (!node.text) continue
    await pause()
    if (node.text.length > words) {
      node.text = ''
      wordless += 1
      leaveOut(node, 'words')
      continue
    }
    words -= node.text.length
    if (String(o.text).length > limits.text) {
      cut += 1
      leaveOut(node, 'words')
    }
    // A view measures its words itself; once its time is up the notes left keep the height they are saved with.
    if (!limits.draw && spent > limits.ms) continue
    let start = now()
    for (const _ of wordSteps(node)) {
      if (!limits.draw) spent += now() - start
      await pause()
      start = now()
    }
    const height = layoutOf(node)?.height
    if (!limits.draw) spent += now() - start
    if (height > node.h) {
      node.h = height
      taller.set(node.id, height)
    }
  }
  // Lines meet a note where it ends on the canvas: laid out again when the words made one taller.
  if (taller.size && picture.lines.length) {
    await pause(true)
    const grown = { ...slate, nodes: slate.nodes.map((node) => (taller.has(String(node?.options?.id)) ? { ...node, options: { ...node.options, height: taller.get(String(node.options.id)) } } : node)) }
    const again = await viewOf(grown, { maxText: 1, measure: 0, outlines: 0 })
    const paths = new Map(again.lines.map((line) => [line.id, line.path]))
    for (const line of picture.lines) line.path = paths.get(line.id) ?? line.path
  }
  // A view's words are drawn by the host's own fonts, which hold every letter the host does.
  const lacking = new Set()
  let lacks = 0
  let labels = 0
  if (limits.draw) {
    for (const node of picture.nodes) {
      await pause()
      const missing = noteSvg(node, picture).lacks
      for (const letter of missing) lacking.add(letter)
      if (missing.size) lacks += 1
    }
    for (const line of picture.lines) {
      await pause()
      if (line.path?.d) lineSvg(line, picture)
      const missing = line.label ? labelLacks(line.label) : []
      for (const letter of missing) lacking.add(letter)
      if (missing.length) labels += 1
    }
  }
  const effects = [picture.nodes, picture.lines].map((all) => all.filter((item) => item.effects).length)
  const warnings = [
    refused && `${some(refused, 'drawing is', 'drawings are')} left out: only a drawing that passes Slatebox's safety check is sent.`,
    over && `${some(over, 'drawing is', 'drawings are')} left out: together the drawings are more than this picture can carry. Download from the slate in Slatebox to keep them all.`,
    cut && `${some(cut, 'note has', 'notes have')} more words than a picture holds: the first ${limits.text.toLocaleString('en-US')} letters are drawn.`,
    wordless && `The words of ${some(wordless, 'note', 'notes')} are left out: the slate holds more words than one picture can carry.`,
    lacking.size && `${[lacks && some(lacks, 'note', 'notes'), labels && some(labels, 'line label', 'line labels')].filter(Boolean).join(' and ')} ${lacks + labels === 1 ? 'has' : 'have'} letters or emoji that the fonts for exports do not hold (${[...lacking].slice(0, 6).join(' ')}${lacking.size > 6 ? ' and more' : ''}). They can look different or show as empty boxes. Download from the slate in Slatebox to keep them.`,
    strokes && `${some(strokes, 'pen stroke or shape is', 'pen strokes and shapes are')} left out: ${strokes === 1 ? 'its outline is' : 'their outlines are'} more than this picture can carry. Download from the slate in Slatebox to keep ${strokes === 1 ? 'it' : 'them all'}.`,
    effects.some(Boolean) && `Effects such as shadows, glows and blur are left out (${[effects[0] && some(effects[0], 'note', 'notes'), effects[1] && some(effects[1], 'line', 'lines')].filter(Boolean).join(' and ')}).`,
    limits.draw && behind.length && `The slate's background ${behind.join(' and ')} ${behind.length > 1 ? 'are' : 'is'} left out: its color${backdrop.gradient ? 's are' : ' is'} drawn.`,
  ].filter(Boolean)
  if (warnings.length) picture.warnings = warnings
  return picture
}

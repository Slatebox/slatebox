// The slate's PDF and PNG downloads in the browser (Export in the slate menu). The pictures are the
// engine's own (Slate.png with a frame, the way a grid sheet's pages print: workshop/gridPrint.js),
// placed by the page sums in api/common/export-layout.mjs and bound by api/common/export-pdf.mjs.
//   PDF of the slate: one fitted page, or tiled at true size, on Letter, A4 or a poster paper up to 24 x 36 in.
//   PDF of the presentation: a 16:9 page per step, the frame the presenter's camera comes to rest on
//   (presentations/presentationCamera.mjs: the player's own target through the engine's camera sums).
//   PowerPoint of the presentation: the same pages as slides, the presenter's speaker notes on
//   each slide's notes page (api/common/export-pptx.mjs).
//   PNG at 1x, 2x or 4x.
// All free, on every plan, with nothing added to the picture but, under a step that shows found pictures, their credit (creditedPage.mjs).
import { notePos } from 'slateboxjs/operations'
import { withNativeInk } from '../../common/canvasTheme.mjs'
import { fillGround, slatePictures, slatePng } from '../../common/slatePicture.mjs'
import { hiddenNotes } from '../../common/hiddenNotes.mjs'
import { lettersIn } from '../../common/slateLetters.mjs'
import { lightPicture } from '../../common/smallPictures.mjs'
import { wordedPages } from '../../../api/common/export-words.mjs'
import { seenThrough, smallestOf } from '../../../api/common/whole-notes.mjs'
import { picturesToPptx } from '../../../api/common/export-pptx.mjs'
import { notesForSteps } from '../../../api/common/speaker-notes.mjs'
import { LARGE_PAPERS, slatePages, validBox } from '../../../api/common/export-layout.mjs'
import { slidePage } from '../presentations/presentationCamera.mjs'
import { cleanCopy } from '../presentations/stageCopy.mjs'
import { creditedPage, sourcesOf } from './creditedPage.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { liftedStep } from '../../../api/common/presentation-lift.mjs'

// A browser draws a canvas up to about 16k pixels a side, and far fewer in all than 16k × 16k:
// Safari and Firefox refuse a canvas past roughly 64 to 268 million pixels, and a tab runs out of
// memory well before the largest. Past either, the picture comes back empty.
export const MAX_PNG_SIDE = 16384
export const MAX_PNG_PIXELS = 64e6
// What most mail takes as one attachment is 20 to 25 MB, a third of it lost to packing. A PNG larger than this is saved
// with fewer pixels (slatePng maxBytes), and the dialog says so. 4x asks for every pixel, so it is never made smaller.
export const PNG_MAIL_BYTES = 15e6

const mb = (bytes) => `${Math.max(1, Math.round(bytes / 1e6))} MB`
/** What the dialog says of a PNG saved with fewer pixels to stay small enough to send. */
export const smallerPngWords = ({ width, height, bytes, full }) =>
  `At this size the PNG is ${mb(full)}, too large to email. Saved it at ${width.toLocaleString('en-US')} × ${height.toLocaleString('en-US')} pixels (${mb(bytes)}). Choose 4x to save it however large it is.`

const VIEWBOX = /viewBox="(-?[\d.eE+-]+)\s+(-?[\d.eE+-]+)\s+([\d.eE+-]+)\s+([\d.eE+-]+)"/

/** The slate's drawn bounds (what Download SVG frames), or those of some notes only, in canvas units; null when nothing is drawn. */
export function contentBounds(engine, nodes = null) {
  const svg = withNativeInk(() => engine.svg(nodes ? { nodes } : {}))
  const match = typeof svg === 'string' ? VIEWBOX.exec(svg) : null
  if (!match) return null
  const [x, y, width, height] = match.slice(1).map(Number)
  const box = { x, y, width, height }
  return validBox(box) ? box : null
}

const drawable = (bounds, s) =>
  bounds.width * s <= MAX_PNG_SIDE && bounds.height * s <= MAX_PNG_SIDE && bounds.width * s * bounds.height * s <= MAX_PNG_PIXELS

/** The largest of the asked scale and the smaller ones that a browser can draw for these bounds. */
export function drawableScale(bounds, scale) {
  if (!validBox(bounds)) return scale
  for (const s of [scale, 4, 2, 1].filter((v) => v <= scale)) if (drawable(bounds, s)) return s
  const side = Math.min(MAX_PNG_SIDE / bounds.width, MAX_PNG_SIDE / bounds.height)
  const area = Math.sqrt(MAX_PNG_PIXELS / (bounds.width * bounds.height))
  return Math.max(0.25, Math.floor(Math.min(side, area) * 100) / 100)
}

/** A PNG data URL the engine drew, or null when it came back empty ("data:," or nothing). */
export const drawnDataUrl = (dataUrl) => (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png') && dataUrl.length >= 32 ? dataUrl : null)

async function framedPng(engine, frame, scale, nodes, pictures, { onDrawing, ...options } = {}) {
  // In the slate's own faces, without the live overlays (slatePicture.mjs).
  const blob = await slatePng(engine, { frame, scale, asBinary: true, ...(nodes && { nodes }), ...options }, null, { pictures, onDrawing })
  if (!blob || !blob.size) throw new Error('The picture could not be drawn.')
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * A page whose camera rolls: the slate turned by `page.roll` degrees about the frame's centre under
 * a level frame, as the presenter turns it. The engine draws the level box that holds the turned
 * frame (page.bounds); a canvas turns it and keeps the frame.
 */
async function rolledPng(engine, page, scale, nodes, photos, options = {}) {
  const { frame, bounds, roll } = page
  const drawn = await framedPng(engine, bounds, scale, nodes, photos, options)
  const width = Math.max(1, Math.round(frame.width * scale))
  const height = Math.max(1, Math.round(frame.height * scale))
  const picture = await createImageBitmap(new Blob([drawn], { type: 'image/png' }))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ink = canvas.getContext('2d')
  // (turned, its corners only just reach the frame's: what shows through there is the slate's own background; a see-through
  // picture stays one, for it is laid over another: the words of a step in 3D, liftStills.mjs)
  if (!options.alpha) fillGround(ink, engine.options?.containerStyle?.backgroundColor, width, height)
  ink.translate(width / 2, height / 2)
  ink.rotate((roll * Math.PI) / 180)
  ink.drawImage(picture, (-bounds.width * scale) / 2, (-bounds.height * scale) / 2, bounds.width * scale, bounds.height * scale)
  picture.close?.()
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob || !blob.size) throw new Error('The picture could not be drawn.')
  return new Uint8Array(await blob.arrayBuffer())
}

// A page's picture is at most this many pixels a side (a tile at 200 dpi is well under it).
// (A rolled slide draws the level box that holds its turned frame: that box is what must fit.)
export const pageScale = (page) => {
  const drawn = page.bounds || page.frame
  return Math.min(page.pixelScale, MAX_PNG_SIDE / drawn.width, MAX_PNG_SIDE / drawn.height, Math.sqrt(MAX_PNG_PIXELS / (drawn.width * drawn.height)))
}
// A poster's page is a JPEG: pdf-lib copies one in as it is, where it would unpack and pack again tens of
// millions of a PNG's pixels in JavaScript, on the page the person is looking at.

/**
 * The slate as a PDF: { layout: 'fit' | 'tiled', paper: 'letter', 'a4' or one of LARGE_PAPERS } → bytes, page count, and
 * trueSize (false when tiles had to be drawn smaller to fit 48 pages), and missing (photos that could not be read).
 * onPage(n, total) before each page. nodes: the ids of the notes to draw, when it is only some of them: with the lines
 * between two of them and no other. wait: slatePictures's, for who waits for it. says: the pages without their words, or ''.
 */
export async function slatePdfBytes(engine, { layout = 'fit', paper = 'letter', title = '', nodes = null, onPage = null, wait = null } = {}) {
  const late = await lettersIn(engine, nodes && new Set(nodes), { wait })
  const bounds = contentBounds(engine, nodes)
  if (!bounds) throw new Error('This slate has nothing to export yet.')
  const { pages, trueSize } = slatePages(bounds, { layout, paper })
  const jpeg = Object.hasOwn(LARGE_PAPERS, paper)
  const pictures = []
  const photos = slatePictures({ pages: true, wait })
  // (the same words, by the same limits, as the PDF the server makes of this slate: server/common/slate-words.mjs)
  const { fileWords, MOST_WORDS, wholeOf, WORDS_MS } = await import('../design/pageWords.mjs'), words = fileWords(engine, { most: MOST_WORDS, tiles: pages.length, ms: WORDS_MS })
  let drawing = ''
  const keep = { onDrawing: (svg) => { drawing = svg } }
  const own = { ownLines: Boolean(nodes) }
  for (const [i, page] of pages.entries()) {
    onPage?.(i + 1, pages.length)
    const png = await framedPng(engine, page.frame, pageScale(page), nodes, photos, { ...keep, ...own, jpeg })
    pictures.push({ size: page.size, place: page.place, png, ...(pages.length === 1 && await words.on(drawing, page)) })
  }
  if (pages.length > 1) {
    // (cut into tiles it is one picture until its words are found, drawn once more, small, for its drawing)
    const whole = wholeOf(pages)
    if (!words.none) await framedPng(engine, whole, Math.min(1, 200 / Math.max(whole.width, whole.height)), nodes, photos, { ...keep, ...own }).catch((error) => { if (error?.canceled) throw error; drawing = '' })
    for (const [i, found] of (await words.onSheets(drawing, pages)).entries()) Object.assign(pictures[i], found)
  }
  return { bytes: await words.fileOf(pictures, { title, date: new Date() }), pages: pages.length, trueSize, missing: photos.missing, late, says: words.says() }
}

/**
 * The presentation's steps as the player frames them (presentations.forPlayer + playableDeck): each step's
 * box, fill and the style's notes hidden on it, its kicker and caption, its speaker notes (your own
 * deck's: a published deck someone else made comes without them), and whether its pictures show the
 * captions (a deck that wears a style), and the words a person reads over the stage at this step (`over`: none of a
 * presentation published before they were shown). Empty when the slate has no presentation.
 */
export async function presentationSteps({ shareId, slateJSON, call }) {
  const { picturedCaptions, playableDeck } = await import('../presentations/presentationBake.mjs')
  // Your own latest deck, else the slate's published one: the deck the agents' export takes too.
  const plays = (p) => Array.isArray(p?.viewpoints) && p.viewpoints.length > 0
  const own = await call('presentations.forPlayer', { slateShareId: shareId, asPublished: false })
  let row = (own?.presentations || []).find(plays) || null, says = true
  if (!row) {
    const published = await call('presentations.forPlayer', { slateShareId: shareId, asPublished: true })
    row = plays(published?.presentation) ? published.presentation : null
    says = row?.stepWords === true
  }
  if (!row) return []
  let deck = null
  try {
    deck = playableDeck({ deck: row.deck ?? null, viewpoints: row.viewpoints, slateJSON })
  } catch {
    deck = null
  }
  // The words go with their steps only when the player plays a step for each of the deck's.
  const points = Array.isArray(row.viewpoints) && row.viewpoints.length === deck?.steps?.length ? row.viewpoints : []
  const said = notesForSteps(points, row.speakerNotes)
  const shown = picturedCaptions(row, slateJSON), over = says && row.showNarrative !== false
  return (deck?.steps || []).map((step, i) => ({
    box: step.box || null,
    fill: step.camera?.fill,
    // The step's whole camera (fill, cover, roll) and its zoom: the slide is where it comes to rest.
    camera: step.camera || {},
    deep: Boolean(step.deep),
    hide: Array.isArray(step.hide) ? step.hide.map(String) : [],
    lit: step.lit, own: step.own,
    kicker: String(points[i]?.kicker || ''),
    caption: String(points[i]?.narrative || ''),
    speakerNotes: said[i] || '',
    captionAsText: !shown(i),
    over: over && !shown(i) ? String(points[i]?.narrative || '') : '',
    // what the talk says of the found pictures on this step
    sources: sourcesOf(step),
    // shown in 3D (docs/3d.md): its page is drawn from the whole deck, as the talk plays it (liftStills.mjs)
    ...(liftedStep(step) && solidsHere() && { lifted: { index: i, deck, slateJSON } }),
  }))
}

/** The strip a step's words stand on above its picture, or a page they go on on (export-words.mjs), as a PNG. */
async function wordsPng({ lines, size, leading, top, width, height, paper, ink: color, rule }) {
  const canvas = document.createElement('canvas'), ink = canvas.getContext('2d')
  Object.assign(canvas, { width: width * 1.5, height: height * 1.5 })
  ink.scale(1.5, 1.5)
  for (const [fillStyle, y] of [[paper, 0], ...(rule ? [[rule, height - 2]] : [])]) { ink.fillStyle = fillStyle; ink.fillRect(0, y, width, height - y) }
  Object.assign(ink, { fillStyle: color, font: `500 ${size}px Roboto, "Helvetica Neue", Arial, sans-serif`, textAlign: 'center', textBaseline: 'middle' })
  lines.forEach((line, i) => ink.fillText(line, width / 2, top + (i + 0.5) * size * leading, width))
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob?.size) throw new Error('The words of a step could not be drawn.')
  return new Uint8Array(await blob.arrayBuffer())
}

/** Where a note stands and how large its words are, for wholePages. */
const placeOf = ({ id, options: o = {} }) => ({
  id, x: Number(o.x ?? o.xPos), y: Number(o.y ?? o.yPos), width: Number(o.width), height: Number(o.height),
  turn: Number(o.rotate?.rotationAngle ?? o.rotate) || 0, reads: Boolean(o.image || String(o.text ?? '').trim()), letters: String(o.text ?? '').trim() ? smallestOf(Number(o.fontSize) || 16, o.textLines) : 0,
  chars: String(o.text ?? '').length, down: o.textYAlign, pictured: Boolean(o.image), clear: seenThrough({ picture: o.image, gradient: o.fillGradient, fill: o.backgroundColor, opacity: o.opacity }),
})

/** The slate's lines, by the notes they join. */
const linesOf = (engine) => (engine?.nodes?.allNodes ?? []).flatMap((node) => (node.relationships?.associations ?? []).map(({ parentId, childId }) => ({ from: parentId, to: childId })))

/** The notes a page draws with their words, for wordsOver. */
const shownNotes = (all, ...gone) => all.filter(({ id }) => !gone.some((ids) => ids.has(id))).map(({ options = {} }) => ({ ...notePos(options), text: options.text, w: options.width, h: options.height, fontSize: options.fontSize }))

// Each step's page: its frame, drawn by the engine, with the step's words beside it. light: one still large may be a JPEG
// (smallPictures.mjs), for a file that takes both kinds. words: the file's (pageWords.mjs fileWords), for a PDF: there a step's own words stand on a strip above its picture, and what does not fit there on pages of its own behind it.
async function deckPictures(engine, steps, onPage, { light = true, wait = null, words = null, most = Infinity } = {}) {
  if (!steps.length) throw new Error('This slate has no presentation yet. Press Present to make one.')
  const late = await lettersIn(engine, null, { wait })
  const bounds = contentBounds(engine)
  const all = engine?.nodes?.allNodes ?? []
  const unseen = new Set(hiddenNotes(engine))
  // Where the presenter's camera comes to rest on each step: the player's own frame, no pan, no zoom, stepped back where it would cut a group.
  const pages = wordedPages(steps, all.map(placeOf), {
    frameOf: (step, over) => slidePage({ box: step.box, camera: step.camera || { fill: step.fill }, deep: step.deep }, bounds, { over }), lines: linesOf(engine), most,
    // (in 3D a note's words lean with it, or stand behind another: there they are always said)
    worded: Boolean(words), textsOf: (step, out) => (step.lifted ? [] : shownNotes(all, new Set(step.hide), unseen, out)), ground: engine.options?.containerStyle?.backgroundColor,
  })
  const pictures = [], total = pages.reduce((sum, { after }) => sum + 1 + after.length, 0)
  const photos = slatePictures({ pages: true, wait })
  const lifts = steps.find((step) => step.lifted)?.lifted
  const stills = lifts ? await import('../presentations/liftStills.mjs').then((m) => m.openLiftStills({ engine, ...lifts, slateJSON: cleanCopy(lifts.slateJSON, engine) })).catch(() => null) : null
  try {
    for (const { step, page, out, said, after } of pages) {
      onPage?.(pictures.length + 1, total)
      const hidden = new Set(step.hide)
      const nodes = hidden.size ? all.filter((node) => !hidden.has(node.id)) : null
      const scale = pageScale(page)
      const draw = (these, options) => (page.roll ? rolledPng(engine, page, scale, these, photos, options) : framedPng(engine, page.frame, scale, these, photos, options))
      // a step in 3D that cannot be drawn here has the flat page it always had
      const lifted = step.lifted && stills ? await stills.page(step.lifted.index, {
        width: Math.round(page.frame.width * scale), height: Math.round(page.frame.height * scale),
        ground: () => draw(null, { backgroundOnly: true, lines: false }), words: (these) => draw(these, { alpha: true, noBackground: true, lines: false }),
      }).catch(() => null) : null
      let drawing = ''
      const drawn = lifted || await draw(nodes, { ...(out.size && { without: out }), ...(words && { onDrawing: (svg) => { drawing = svg } }) })
      const { png, foot, place, says } = await creditedPage(drawn, step.sources, { place: page.place, page: page.size[1] })
      // (the credit makes the step's picture smaller, and its letters go with it; its own rows can be selected and searched as they can)
      const read = words ? await words.on(drawing, place ? { ...page, place } : page) : {}
      pictures.push({
        size: page.size, place: page.place, png: light ? await lightPicture(png) : png,
        kicker: step.kicker || '', caption: step.caption || '', notes: step.speakerNotes || '', captionAsText: Boolean(step.captionAsText),
        ...read, ...(words && says && { words: [...(read.words || []), ...says] }),
        ...(said && { panel: { png: await wordsPng(said), place: said.place, says: said.says } }),
        ...(step.sources && { sources: step.sources, foot }),
      })
      for (const one of after) pictures.push({ size: page.size, png: await wordsPng(one), ...words.own(one.says) })
    }
  } finally {
    stills?.close()
  }
  if (!pictures.length) throw new Error('This slate has nothing to export yet.')
  return { pictures, missing: photos.missing, late }
}

/** The presentation as a PDF: one 16:9 page per step (and one of the whole slate, when a note would be whole on none: wholePages). */
export async function deckPdfBytes(engine, steps, { title = '', onPage = null, wait = null } = {}) {
  // (a step in 3D has its picture alone, and the file says so: its words stand where the camera sees them, not where the slate has them)
  const { fileWords } = await import('../design/pageWords.mjs'), words = fileWords(engine)
  const { pictures, missing, late } = await deckPictures(engine, steps, onPage, { wait, words })
  return { bytes: await words.fileOf(pictures, { title, date: new Date() }), pages: pictures.length, missing, late, says: words.says() }
}

/** The presentation as a PowerPoint file: one 16:9 slide per step, its speaker notes on its notes page. */
export async function deckPptxBytes(engine, steps, { title = '', onPage = null, wait = null } = {}) {
  const { pictures, missing, late } = await deckPictures(engine, steps, onPage, { wait })
  return { bytes: picturesToPptx(pictures, { title, date: new Date() }), pages: pictures.length, missing, late }
}

const dataUrlOf = (bytes) => {
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:image/png;base64,${btoa(text)}`
}

/**
 * The presentation's slides as pictures for a tool that makes a deck of them (a place entry in Export or
 * the Present menu): one 16:9 picture per step (the same pages as the PDF and PowerPoint), each with a
 * title from its kicker or caption. At most `max` slides. onMissing(count) when photos could not be read, onLate(names) when fonts did not come.
 */
export async function deckSlideImages(engine, steps, { max = 30, onPage = null, onMissing = null, onLate = null } = {}) {
  const { pictures, missing, late } = await deckPictures(engine, steps.slice(0, max), onPage, { light: false, most: max })
  if (missing) onMissing?.(missing)
  if (late.length) onLate?.(late)
  return pictures.map((picture, i) => ({
    title: String(picture.kicker || picture.caption || `Slide ${i + 1}`).replace(/\s+/g, ' ').trim().slice(0, 200),
    image: dataUrlOf(picture.png),
  }))
}

/** Save bytes as a file the browser downloads. */
export function saveFile(bytes, fileName, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}

// The files the agents' export makes (exports.slate, exports.presentation): a slate as PNG (1x, 2x
// or 4x), SVG or PDF (one fitted page, or tiled at true size, on Letter or A4), and a presentation as
// a PDF of 16:9 pages, one per step. The pages are the browser's (api/common/export-layout.mjs), the
// PDF is bound the same way (api/common/export-pdf.mjs), the pictures are drawn from the slate as
// saved (slate-export-svg.mjs) in the time-boxed renderer (render-svg.mjs). Free on every plan; no
// footer and no mark of ours on any of them.
import { waitingWords } from '../../imports/api/common/waiting-words.mjs'
import { renderSvgToPng, SvgRenderError, wordy } from './render-svg.mjs'
import { wordedPages } from '../../imports/api/common/export-words.mjs'
import { seenThrough, smallestOf } from '../../imports/api/common/whole-notes.mjs'
import { picturesAlone, picturesToPdf, speaks } from '../../imports/api/common/export-pdf.mjs'
import { PPTX_MIME } from '../../imports/api/common/export-pptx.mjs'
import { pptxInWorker, PptxWorkerError, PPTX_TIMEOUT_MS } from './pptx-worker.mjs'
import { boxesMeet, exportFileName, PNG_SCALES, slatePages, SMALLER_TILES_NOTE } from '../../imports/api/common/export-layout.mjs'
import { slidePage } from '../../imports/ui/components/presentations/presentationCamera.mjs'
import { MOST_WORK, passesOver, textWork } from './set-text.mjs'
import { labelLacks, lettersNote, lineGeometry, notesWithWords, noteSvg, pictureBounds, slateSvgSteps, withLines, wordlessIn } from './slate-export-svg.mjs'
import { leftOutOf } from './left-out.mjs'
import { fontsMissing } from './note-fonts.mjs'
import { lighterWhenSlow } from './lighter-picture.mjs'
import { turns } from './turns.mjs'
import { partOfSheet, sheetsOf, sheetSvg } from './look-sheets.mjs'
import { hasWords, wordsOfPages } from './slate-words.mjs'
import { MOST_TILES_WITH_WORDS, pictureLine } from '../../imports/api/common/design/page-words.mjs'

// One picture is at most this many pixels (a 4x PNG of a large slate is refused, not cut).
export const MAX_PICTURE_PIXELS = 36e6
// The longest SVG the renderer is given.
const MAX_DRAWN_BYTES = 8 * 1024 * 1024
// One file is at most this large: it is kept for 15 minutes for its download address.
export const MAX_FILE_BYTES = 12 * 1024 * 1024
// A PDF's pages together are at most this many pixels: past it every page is drawn a little less
// sharp (a 48-page tiled PDF at 200 dpi would be some 140 million pixels to draw and keep).
export const PDF_PIXEL_BUDGET = 60e6
// A PDF page's picture is a JPEG of this quality: the server binds it as it comes (export-pdf.mjs).
export const PAGE_JPEG_QUALITY = 85
// One export, from its turn to its file, takes at most this long; one page at most PAGE_TIMEOUT_MS.
export const EXPORT_BUDGET_MS = 60 * 1000
const PAGE_TIMEOUT_MS = 20 * 1000
// A file waits at most this long for its words, all its pages together, and never more than half of what is left.
const WORDS_MS = 10 * 1000
// A PDF that took longer than this to make says so.
const TOLD_MS = 20 * 1000
const longWarnings = (ms) => (ms > TOLD_MS ? [`This PDF took ${Math.round(ms / 1000)} seconds to make: the slate is large, or the server was busy.`] : [])
export const FORMATS = Object.freeze(['pdf', 'png', 'svg'])
export const MIME = Object.freeze({ pdf: 'application/pdf', png: 'image/png', svg: 'image/svg+xml', pptx: PPTX_MIME })
// A presentation leaves as a PDF or a PowerPoint file (its speaker notes on each slide's notes page).
export const DECK_FORMATS = Object.freeze(['pdf', 'pptx'])
// Every file an export makes.
export const FILE_FORMATS = Object.freeze([...FORMATS, 'pptx'])

export class ExportError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message)
    this.name = 'ExportError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

const tooSlow = () => new ExportError(503, 'too_slow', 'That export took too long to draw. Try One page or a smaller scale, or try again shortly.')

// The renderer ran out of time on it, at a smaller size too (lighter-picture.mjs): trying again would only repeat it.
const tooHeavy = () => new ExportError(503, 'too_slow', 'This slate is too heavy to draw as a picture: it holds more words or detail than the server draws in time. Export it as SVG, or split it into smaller slates.')

/** Turns (turns.mjs) for the work of one export: they end, with too_slow, when its time is up. */
export function exportTurns({ deadline = Infinity, now = Date.now, pause = turns() } = {}) {
  return async (always) => {
    await pause(always)
    if (!(deadline - now() > 0)) throw tooSlow()
  }
}

/**
 * The slate as an SVG document, its notes in turns with the server's other requests. It is given up when the export's
 * time is up, or once it is longer than what takes it does (maxBytes). pause: one for all the pages of a file.
 */
export async function slateSvgInTime(picture, options, { deadline = Infinity, now = Date.now, maxBytes = MAX_FILE_BYTES, pause = turns() } = {}) {
  const steps = slateSvgSteps(picture, options)
  const turn = exportTurns({ deadline, now, pause })
  for (;;) {
    const { done, value } = steps.next()
    if (done) return value
    if (value > maxBytes) throw renderProblem(new SvgRenderError('too-large', 'That slate is too large to draw.'))
    await turn()
  }
}

/** What helps when the letters the server's fonts draw are too many for one picture (render-svg.mjs mostWork). */
export const FEWER_LETTERS = 'This has too much Chinese, Japanese, Korean, Arabic or similar text, or too many emoji, to draw in one go.'
const SLATE_HELPS = 'Try a smaller scale, a PDF or an SVG, or download it from the slate in Slatebox.'
const DECK_HELPS = 'Show fewer notes in each step, or download the presentation in Slatebox.'

/** A renderer refusal as an ExportError: too large is the caller's to change (helps: how, when it is its letters), busy and slow are retried. */
export function renderProblem(error, helps = SLATE_HELPS) {
  if (error instanceof ExportError) return error
  if (error instanceof SvgRenderError) {
    if (error.words) return new ExportError(413, 'too_large', `${FEWER_LETTERS} ${helps}`)
    if (error.code === 'too-large') return new ExportError(413, 'too_large', 'That export is too large to draw. Try a smaller scale, or One page instead of tiles.')
    if (error.code === 'timeout') return tooHeavy()
    if (['busy', 'failed'].includes(error.code)) return new ExportError(503, 'busy', 'The export could not be drawn right now. Try again shortly.')
    if (error.code === 'unavailable') return new ExportError(503, 'unavailable', 'This server cannot draw exports.')
  }
  if (error instanceof PptxWorkerError) {
    if (error.code === 'too-large') return new ExportError(413, 'too_large', 'That presentation is larger than 12 MB as a PowerPoint file.', error.details)
    if (error.code === 'timeout') return tooSlow()
  }
  return new ExportError(500, 'export_failed', 'The export could not be made.')
}

/**
 * What an export says of notes drawn without their words ([] when all were drawn), and one line in the log: the first of
 * them and why, never the words.
 */
export function wordlessWarnings(picture) {
  const wordless = wordlessIn(picture)
  if (!wordless.size) return []
  const [id, why] = wordless.entries().next().value
  console.warn(`[exports] words that could not be drawn: ${wordless.size} notes or lines, the first ${JSON.stringify(id)}: ${why.slice(0, 200)}`)
  const names = [...wordless.keys()].slice(0, 5).join(', ') + (wordless.size > 5 ? ', …' : '')
  return [`Some words could not be drawn and were left out, in ${wordless.size === 1 ? '1 note or line' : `${wordless.size} notes or lines`} (${names}).`]
}

const count = (n, one, many) => (n === 1 ? `1 ${one}` : `${n} ${many}`)

// link: { href, closed }: the slate's address, and whether only people with access can open it
const notShown = (missing, { href = '', closed = false } = {}) => {
  if (!missing.length) return []
  const words = missing.length > 2 ? `${missing.slice(0, -1).join(', ')}, and ${missing.at(-1)}` : missing.join(', and ')
  return [`This file does not show everything on the slate: ${words}. Give people the slate's link with it${closed ? ' (only people with access can open it)' : ''}${href ? `: ${href}` : '.'}`]
}

/** The same line for a draw.io or Excalidraw file, whose notes keep all their words. */
export const waitingWarnings = (waiting, link = {}) => notShown(waitingWords(waiting), link)

/**
 * What an export says of what its file does not show (left-out.mjs), in one line ([] when nothing is missing). drawings: false for a
 * file that says of them itself; slow: the drawings the file took too long to draw with (lighter-picture.mjs).
 */
export function leftOutWarnings(picture, link = {}, { drawings: named = true, slow = 0 } = {}) {
  const out = (picture?.nodes || []).map(leftOutOf).filter(Boolean)
  const cut = out.filter((what) => what === 'words').length
  const drawings = named ? out.length - cut + slow : 0
  return notShown([
    ...(drawings ? [count(drawings, 'drawing or icon is missing', 'drawings or icons are missing')] : []),
    ...(cut ? [count(cut, 'note has more words than fit', 'notes have more words than fit')] : []),
    ...waitingWords(picture.waiting),
  ], link)
}

const some = (list, count = 5) => `${list.slice(0, count).join(', ')}${list.length > count ? ` and ${list.length - count} more` : ''}`

/** The fonts whose words an export draws in Roboto, named. */
export const inRoboto = (names) => `Words in ${some(names)}${names.length > 5 ? ` font${names.length > 6 ? 's' : ''}` : ''} are drawn in Roboto. Download from the slate in Slatebox to keep fonts.`

/** What a file of this slate leaves out, whatever its size, in plain words. */
export async function warningsOf(picture, { svg = false } = {}) {
  const out = [...(picture?.warnings || [])]
  if (picture?.truncated) out.push(`Only the first ${picture.nodes.length} notes are drawn.`)
  const pictures = (picture?.nodes || []).filter((node) => node.picture && !node.drawing).length
  if (pictures) out.push(`${pictures === 1 ? '1 note holds' : `${pictures} notes hold`} a picture: the export draws its note without the picture. Download from the slate in Slatebox to keep pictures.`)
  const swapped = fontsMissing([...notesWithWords(picture?.nodes || []).keys()].map((node) => node.fontFamily))
  if (swapped.length) out.push(inRoboto(swapped))
  const letters = await lettersNote(picture, { svg })
  if (letters) out.push(letters)
  return out
}


/**
 * Draws one part of the slate, inside the export's time budget: the page waits for a turn and
 * draws in what is left of it (PAGE_TIMEOUT_MS at most), never longer. jpeg: a quality (a PDF page).
 * over: what the canvas's gradient is spread over, when that is more than the frame (a tile).
 * pages: the picture's lighterWhenSlow, which draws it again when it takes too long: at `smallScale`, then without
 * its heaviest drawings.
 */
async function drawPicture(pages, frame, scale, { hide = null, roll = 0, over = null, render = renderSvgToPng, deadline = Infinity, now = Date.now, jpeg = null, smallScale = scale, pause = turns() } = {}) {
  const sizeAt = (s) => [frame.width, frame.height].map((side) => Math.max(1, Math.round(side * s)))
  let [width, height] = sizeAt(scale)
  if (width * height > MAX_PICTURE_PIXELS)
    throw new ExportError(413, 'too_large', `At this size the picture would be ${width} × ${height} pixels, more than the export draws. Try a smaller scale.`, { width, height, maxPixels: MAX_PICTURE_PIXELS })
  const out = await pages.draw(async (picture, { again, small }) => {
    if (small) [width, height] = sizeAt(smallScale)
    if (!(deadline - now() > 0)) throw tooSlow()
    const svg = await slateSvgInTime(picture, { frame, width, height, hide, roll, over }, { deadline, now, maxBytes: MAX_DRAWN_BYTES, pause })
    const left = deadline - now()
    if (!(left > 0)) throw tooSlow()
    return render(svg, {
      density: 72,
      timeoutMs: Math.min(again ?? PAGE_TIMEOUT_MS, left),
      waitMs: left,
      maxInputBytes: MAX_DRAWN_BYTES,
      limitInputPixels: MAX_PICTURE_PIXELS * 1.2,
      mostWork: MOST_WORK,
      ...(jpeg && { jpeg, background: picture?.background || '#ffffff' }),
    })
  }, roll ? null : frame)
  if (!(deadline - now() > 0)) throw tooSlow()
  return { png: new Uint8Array(out.png), width: out.width ?? width, height: out.height ?? height }
}

/** The asked scale, or the largest smaller one (4, 2, 1, then less) whose picture the export draws. */
export function drawableScale(bounds, scale) {
  const fits = (s) => Math.round(bounds.width * s) * Math.round(bounds.height * s) <= MAX_PICTURE_PIXELS
  for (const s of [scale, 4, 2, 1].filter((v) => v <= scale)) if (fits(s)) return s
  return Math.floor(Math.sqrt(MAX_PICTURE_PIXELS / (bounds.width * bounds.height)) * 100) / 100
}

/** The file name's size word for the scale actually drawn: '' at 1x (or a size between), '2x', '4x'. */
export const scaleSuffix = (s) => (Number.isInteger(s) && s > 1 ? `${s}x` : '')

/** Pages whose pictures are each no larger than one may be, and together stay inside PDF_PIXEL_BUDGET: drawn a little less sharp if not. */
export function withinPixelBudget(asked, budget = PDF_PIXEL_BUDGET) {
  const most = MAX_PICTURE_PIXELS * 0.999 // (a side is rounded to whole pixels)
  const over = ({ frame, pixelScale }) => frame.width * frame.height * pixelScale ** 2 > most
  const pages = asked.some(over) ? asked.map((page) => (over(page) ? { ...page, pixelScale: Math.sqrt(most / (page.frame.width * page.frame.height)) } : page)) : asked
  const total = pages.reduce((sum, page) => sum + page.frame.width * page.pixelScale * page.frame.height * page.pixelScale, 0)
  if (total <= budget) return pages
  const k = Math.sqrt(budget / total)
  return pages.map((page) => ({ ...page, pixelScale: page.pixelScale * k }))
}

// The most of its minute a file's pages may spend on such letters, in µs.
const MOST_PAGES_WORK = 40e6
const ONE_PASS = { width: 1, height: 1 }
/**
 * The picture with what no font of ours holds (its lacking letters) told only of the notes and line labels these pages show:
 * a note hidden in every step of a presentation says nothing of what is in it. hides: notes left out, by page.
 */
export function shownLetters(picture, pages, hides = []) {
  if (!picture.lacking) return picture
  // (a page that leans shows a little past its frame)
  const seen = (box, ...ids) => pages.some(({ frame, roll }, i) => !ids.some((id) => hides[i]?.has(id)) && boxesMeet(box, frame, roll ? Math.hypot(frame.width, frame.height) / 2 : 0))
  const notes = picture.nodes.filter((node) => seen({ x: node.x, y: node.y, width: node.w, height: node.h }, node.id)).map((node) => [...noteSvg(node, picture).lacks])
  const at = new Map(lineGeometry(picture).filter(({ labelAt }) => labelAt).map(({ id, labelAt, labelWidth }) => [id, { x: labelAt.x - labelWidth / 2, y: labelAt.y, width: labelWidth, height: 0 }]))
  const labels = (picture.lines || []).filter((line) => line.label && at.has(line.id) && seen(at.get(line.id), line.from, line.to)).map((line) => labelLacks(line.label))
  return { ...picture, lacking: { notes: notes.filter((all) => all.length), labels: labels.filter((all) => all.length) } }
}

/** Pages whose words alone would outlast the export's minute are refused before the first is drawn. hides: notes left out, by page. */
function refuseLong(picture, pages, hides = []) {
  // (a slate whose letters our own fonts all hold, slatePicture says, has none of them)
  if (!picture.lacking) return
  const notes = (picture.nodes || []).filter((node) => !node.drawing).map((node) => ({ id: node.id, box: { x: node.x, y: node.y, width: node.w, height: node.h }, work: textWork(node.text || '', ONE_PASS, null, { latin: 0 }) / passesOver(ONE_PASS) })).filter(({ work }) => work > 0)
  if (!notes.length) return
  let sum = 0
  for (const [i, { frame, pixelScale }] of pages.entries()) {
    const letters = notes.reduce((all, { id, box, work }) => all + (!hides[i]?.has(id) && boxesMeet(box, frame) ? work : 0), 0)
    sum += letters * passesOver({ width: frame.width * pixelScale, height: frame.height * pixelScale })
    if (sum > MOST_PAGES_WORK) throw wordy()
  }
}

function sized(bytes) {
  if (bytes.length > MAX_FILE_BYTES)
    throw new ExportError(413, 'too_large', 'That export is larger than 12 MB. Try a smaller scale, or One page instead of tiles.', { bytes: bytes.length, maxBytes: MAX_FILE_BYTES })
  return bytes
}

/** What pages that took too long to draw go without. */
const slowWarnings = (drawn) => [...(drawn.small ? ['Pages are drawn less sharp than usual: this slate takes long to draw.'] : []), ...drawn.warnings()]

/** PDF pages drawn one by one; past MAX_FILE_BYTES it stops at once rather than drawing the rest. */
async function drawPages(drawn, pages, opts) {
  const pictures = []
  let bytes = 0
  for (const page of pages) {
    const { png } = await drawPicture(drawn, page.frame, page.pixelScale, { ...opts, smallScale: page.pixelScale / 2, jpeg: PAGE_JPEG_QUALITY })
    bytes += png.length
    if (bytes > MAX_FILE_BYTES)
      throw new ExportError(413, 'too_large', 'That export is larger than 12 MB. Try One page instead of tiles.', { bytes, maxBytes: MAX_FILE_BYTES, pages: pages.length, drawn: pictures.length + 1 })
    pictures.push({ size: page.size, place: page.place, png })
  }
  return pictures
}

const numbersOf = (pages, which) => pages.flatMap((page, i) => (which(page) ? [i + 1] : []))
/**
 * The file with its words, or as it is without them when they cannot be written or make it too large → { bytes, without: the
 * numbers of the pages that have their picture alone, partly: of those that hold some of their words }.
 */
async function wordedPdf(worded, pictures, about) {
  if (worded.some(speaks)) {
    try { return { bytes: sized(await picturesToPdf(worded, { ...about, pause: turns() })), without: numbersOf(worded, ({ words }) => !words), partly: numbersOf(worded, ({ words, partly }) => words && partly) } } catch { /* without them, then */ }
  }
  const every = worded.every(({ words, partly }) => words && !words.length && !partly) // (nothing on them to read)
  return { bytes: sized(await picturesToPdf(picturesAlone(pictures), about)), without: every ? [] : numbersOf(pictures, () => true), partly: [] }
}

/** The pages without their words, or some of them, said (pictureLine); nothing on a slate that has none. */
function pictureWarnings({ without = [], partly = [] }, pages, picture) {
  const line = pictureLine({ without, partly }, pages)
  return line && hasWords(picture) ? [line] : []
}

/** The pages with their words (readWords), or as they are when these cannot be read: a file is never refused for them. */
async function withWords(picture, pictures, ...rest) {
  try { return await readWords(picture, pictures, ...rest) } catch { return pictures }
}

/**
 * The pages' words over their pictures (slate-words.mjs), while there is time: a file is never late for them. A
 * slate the renderer was slow to draw goes without.
 */
async function readWords(picture, pictures, pages, drawn, { render, deadline, now, over, linkOf }) {
  if (drawn.small || drawn.left) return pictures
  const until = now() + Math.min(WORDS_MS, (deadline - now()) / 2), pause = turns()
  const drawnTogether = async (sheet) => {
    const left = until - now()
    if (!(left > 500)) throw tooSlow()
    const out = await render(sheetSvg(sheet), { density: 72, timeoutMs: left, waitMs: left, maxInputBytes: MAX_DRAWN_BYTES, limitInputPixels: MAX_PICTURE_PIXELS, mostWork: MOST_WORK, raw: true, background: picture?.background || '#ffffff' })
    if (out.width !== sheet.width || out.height !== sheet.height) throw new Error('The sheet came back in another size.')
    return { data: out.png, width: out.width, height: out.height }
  }
  const mostBytes = MAX_DRAWN_BYTES - 64 * 1024 // (room for what a sheet adds around its drawings)
  // One heavy drawing never costs the others their words: a sheet that cannot be drawn is tried again in halves.
  const takeSheet = async (sheet, take) => {
    try {
      const whole = await drawnTogether(sheet)
      for (const one of sheet.at) await take(one.index, partOfSheet(whole, one))
    } catch {
      if (sheet.at.length < 2 || !(until - now() > 500)) return
      const middle = Math.ceil(sheet.at.length / 2)
      for (const half of [sheet.at.slice(0, middle), sheet.at.slice(middle)]) for (const part of sheetsOf(half, { mostBytes })) await takeSheet(part, take)
    }
  }
  const measured = async (svg, { width, height }) => {
    const left = until - now()
    if (!(left > 500)) throw tooSlow()
    const out = await render(svg, { density: 72, timeoutMs: left, waitMs: left, maxInputBytes: MAX_DRAWN_BYTES, limitInputPixels: MAX_PICTURE_PIXELS, mostWork: MOST_WORK, raw: true, background: '#ffffff' })
    if (out.width !== width || out.height !== height) throw new Error('The words came back in another size.')
    return { data: out.png, width, height }
  }
  const words = await wordsOfPages(picture, pages, { linkOf, pause, render: measured, draw: async (looks, take) => {
    let waiting = [] // (no more than one sheet and one drawing: a photo in the slate is in every one of them)
    for (const [index, { picture: shown, frame, near, roll, width, height }] of looks.entries()) {
      if (!(until - now() > 500)) break
      try {
        waiting.push({ index, width, height, svg: await slateSvgInTime(shown, { frame, near, width, height, over, roll }, { deadline: until, now, maxBytes: MAX_DRAWN_BYTES, pause }) })
      } catch { continue }
      const [full, next] = sheetsOf(waiting, { mostBytes })
      if (next) { waiting = next.at; await takeSheet(full, take) }
    }
    for (const sheet of sheetsOf(waiting, { mostBytes })) await takeSheet(sheet, take)
  } })
  return pictures.map((page, i) => ({ ...page, ...words[i] }))
}

/**
 * A slate's file. picture: slatePicture(drawnSlate(slate)), its drawings in it (slate-picture.mjs). deadline: when the export's time is up
 * (ms since the epoch; EXPORT_BUDGET_MS from its turn). link: the slate's address, for the line about what the file leaves out.
 * linkOf(noteId): the address a note opens, for a PDF. sheets: a design's own pages (designSheets), its PDF's unless it is tiled.
 * → { bytes, mimeType, fileName, pages, width, height, scale?, warnings }
 */
export async function exportSlateFile(picture, { format = 'pdf', scale = 2, layout = 'fit', paper = 'letter', name = '', shareId = '', link = {}, linkOf = () => null, sheets = null, date = null, render = renderSvgToPng, now = Date.now, deadline = now() + EXPORT_BUDGET_MS } = {}) {
  if (!FORMATS.includes(format)) throw new ExportError(400, 'invalid_request', 'format is pdf, png or svg.')
  const notes = pictureBounds(picture)
  if (!notes) throw new ExportError(422, 'empty', 'This slate has no notes to export yet.')
  const bounds = withLines(notes, picture)
  const warnings = await warningsOf(picture, { svg: format === 'svg' })
  const draw = { render, deadline, now, pause: turns() }, began = now()
  try {
    if (format === 'svg') {
      const bytes = sized(new TextEncoder().encode(await slateSvgInTime(picture, { frame: bounds }, { deadline, now })))
      warnings.push(...wordlessWarnings(picture), ...leftOutWarnings(picture, link))
      return { bytes, mimeType: MIME.svg, fileName: exportFileName(name, shareId, 'svg'), pages: 1, width: Math.round(bounds.width), height: Math.round(bounds.height), warnings }
    }
    if (format === 'png') {
      const asked = PNG_SCALES.includes(scale) ? scale : 2
      // Like the browser's Download PNG: a size too large to draw comes down to the largest that fits, and says so.
      const s = drawableScale(bounds, asked)
      if (s < asked) warnings.push(`This slate is too large for ${asked}x: it is drawn at ${Number.isInteger(s) ? `${s}x` : 'the largest size that fits'}.`)
      const drawn = lighterWhenSlow(picture, { smaller: s > 1 })
      const out = await drawPicture(drawn, bounds, s, { ...draw, smallScale: 1 })
      warnings.push(...wordlessWarnings(picture))
      const made = drawn.small ? 1 : s
      if (made < s) warnings.push(`This slate takes too long to draw at ${Number.isInteger(s) ? `${s}x` : 'that size'}: it is drawn at 1x.`)
      // The file is named for the size drawn, never the size asked.
      return { bytes: sized(out.png), mimeType: MIME.png, fileName: exportFileName(name, shareId, 'png', scaleSuffix(made)), pages: 1, width: out.width, height: out.height, scale: made, warnings: [...warnings, ...drawn.warnings(), ...leftOutWarnings(picture, link, { slow: drawn.left })] }
    }
    const design = Boolean(sheets && layout !== 'tiled')
    const { pages, trueSize } = design ? { pages: sheets, trueSize: true } : slatePages(bounds, { layout, paper })
    if (!trueSize) warnings.push(SMALLER_TILES_NOTE)
    const drawn = lighterWhenSlow(picture, { smaller: true })
    const budgeted = withinPixelBudget(pages)
    refuseLong(picture, budgeted)
    const pictures = await drawPages(drawn, budgeted, { ...draw, over: bounds })
    warnings.push(...wordlessWarnings(picture))
    const worded = !design && pages.length > MOST_TILES_WITH_WORDS ? pictures : await withWords(picture, pictures, pages, drawn, { render, deadline, now, over: bounds, linkOf })
    const { bytes, ...wordless } = await wordedPdf(worded, pictures, { title: name || 'Slate', date })
    return { bytes, mimeType: MIME.pdf, fileName: exportFileName(name, shareId, 'pdf'), pages: pages.length, width: pages[0].size[0], height: pages[0].size[1], warnings: [...warnings, ...slowWarnings(drawn), ...pictureWarnings(wordless, pages.length, picture), ...longWarnings(now() - began), ...leftOutWarnings(picture, link, { slow: drawn.left })] }
  } catch (error) {
    throw renderProblem(error)
  }
}

// The strip a step's words stand on above its picture, or a page they go on on (export-words.mjs), as a picture of one note: drawn as any note's words are.
const wordsPicture = ({ lines, size, leading, top, width, height, paper, ink, rule }) => ({
  name: 'Words', background: paper, lines: [], frame: { x: 0, y: 0, width, height },
  nodes: [...(rule ? [{ id: 'rule', x: 0, y: height - 2, w: width, h: 2, shape: 'rectangle', fill: rule, strokeWidth: 0, text: '' }] : []), { id: 'words', x: 0, y: top, w: width, h: lines.length * size * leading, shape: 'rectangle', fill: paper, strokeWidth: 0, text: lines.join('\n'), fontSize: size, lineHeight: leading, color: ink, fontFamily: 'Roboto', weight: 500, alignX: 'middle', alignY: 'middle' }],
})

/**
 * A presentation's PDF or PowerPoint file: one 16:9 page (a slide) per step, each the frame the
 * presenter's camera comes to rest on (whole-notes.mjs: further back where that would cut a group; and one page more where a note
 * would be whole on none). steps: [{ box, fill, camera?, deep?, hide, kicker?, caption?,
 * speakerNotes?, captionAsText? }] (deckSummary's, with the step's camera). pptx: each slide's notes page holds the
 * step's speakerNotes, and captionAsText puts its kicker and caption on the slide as real text (a
 * deck that wears no style: its pictures do not show them); a step may say so for itself. pdf: a step's `over`, the words a
 * person reads over the stage, stands on a strip above its picture, and what does not fit there on pages of its own behind it. buildPptx: the PowerPoint builder (a worker
 * thread, pptx-worker.mjs; a test may pass its own).
 * → { bytes, mimeType, fileName, pages, width, height, warnings }
 */
export async function exportDeckFile(picture, steps, { format = 'pdf', captionAsText = false, name = '', shareId = '', link = {}, linkOf = () => null, date = null, render = renderSvgToPng, buildPptx = pptxInWorker, now = Date.now, deadline = now() + EXPORT_BUDGET_MS } = {}) {
  if (!DECK_FORMATS.includes(format)) throw new ExportError(400, 'invalid_request', 'format is pdf or pptx.')
  const bounds = pictureBounds(picture)
  if (!bounds) throw new ExportError(422, 'empty', 'This slate has no notes to export yet.')
  try {
    const pages = []
    const hides = []
    const words = []
    const says = notesWithWords(picture.nodes)
    const places = picture.nodes.map((node) => ({ id: node.id, x: node.x, y: node.y, width: node.w, height: node.h, turn: node.rotate, reads: says.has(node) || Boolean(node.picture), letters: says.has(node) ? smallestOf(node.fontSize, node.textLines) : 0, chars: says.get(node) ?? 0, down: node.alignY, pictured: Boolean(node.picture), clear: seenThrough(node) }))
    // The frame the presenter's camera comes to rest on (presentationCamera.mjs), not a crop of our own, stepped back where it would cut a group.
    const frameOf = (step, over) => slidePage({ box: step.box, camera: step.camera || { fill: step.fill }, deep: step.deep }, bounds, { over })
    const textsOf = (step, out) => picture.nodes.filter(({ id }) => !step.hide?.includes(id) && !out.has(String(id)))
    for (const { step, page, out, said, after } of wordedPages(steps, places, { frameOf, worded: format === 'pdf', textsOf, ground: picture.background, lines: picture.lines })) {
      pages.push(page)
      hides.push(new Set([...(step.hide || []), ...out]))
      words.push({ kicker: step.kicker || '', caption: step.caption || '', notes: step.speakerNotes || '', captionAsText: step.captionAsText ?? captionAsText, over: said, after })
    }
    if (!pages.length) throw new ExportError(422, 'empty', 'This presentation has no steps to export.')
    const budgeted = withinPixelBudget(pages)
    refuseLong(picture, budgeted, hides)
    const pictures = []
    const drawn = lighterWhenSlow(picture, { smaller: true })
    const pause = turns()
    let bytes = 0
    const tooLarge = (i) => new ExportError(413, 'too_large', `That presentation is larger than 12 MB as a ${format === 'pptx' ? 'PowerPoint file' : 'PDF'}.`, { bytes, maxBytes: MAX_FILE_BYTES, pages: pages.length, drawn: i + 1 })
    for (const [i, page] of budgeted.entries()) {
      const { png } = await drawPicture(drawn, page.frame, page.pixelScale, { smallScale: page.pixelScale / 2, render, deadline, now, pause, hide: hides[i], roll: page.roll, jpeg: PAGE_JPEG_QUALITY })
      bytes += png.length
      if (bytes > MAX_FILE_BYTES) throw tooLarge(i)
      const { over, after, ...said } = words[i]
      const inPicture = async (one) => { const shown = wordsPicture(one); return (await drawPicture(lighterWhenSlow(shown, { smaller: true }), shown.frame, 1.5, { smallScale: 1, render, deadline, now, pause, jpeg: PAGE_JPEG_QUALITY })).png }
      if (over) said.panel = { place: over.place, says: over.says, png: await inPicture(over) }
      if (after.length) said.after = []
      for (const one of after) {
        said.after.push({ size: page.size, png: await inPicture(one), words: one.says })
        bytes += said.after.at(-1).png.length
        if (bytes > MAX_FILE_BYTES) throw tooLarge(i)
      }
      pictures.push({ size: page.size, place: page.place, png, ...said })
    }
    const title = name || 'Presentation', inOrder = (some) => some.flatMap(({ after = [], ...page }) => [page, ...after]), count = inOrder(pictures).length
    // A PowerPoint file is built in a worker thread (pptx-worker.mjs), inside what is left of the budget.
    const { bytes: file, ...wordless } = format === 'pptx'
      ? { bytes: sized(await buildPptx(pictures, { title, date, timeoutMs: Math.min(PPTX_TIMEOUT_MS, deadline - now()) })) }
      : await wordedPdf(inOrder(await withWords(picture, pictures, budgeted.map((page, i) => ({ ...page, hide: hides[i] })), drawn, { render, deadline, now, linkOf })), inOrder(pictures), { title, date })
    const [width, height] = pictures[0].size
    return { bytes: file, mimeType: MIME[format], fileName: exportFileName(name, shareId, format, 'presentation'), pages: count, width, height, warnings: [...await warningsOf(shownLetters(picture, budgeted, hides)), ...wordlessWarnings(picture), ...pictureWarnings(wordless, count, picture), ...slowWarnings(drawn), ...leftOutWarnings(picture, link, { slow: drawn.left })] }
  } catch (error) {
    throw renderProblem(error, DECK_HELPS)
  }
}

// A slate past any of these takes long: notes, letters of their words, and letters of their JSON (photos and drawings kept in
// the slate count there). And a file of more pages than this.
const SMALL = Object.freeze({ notes: 400, words: 60_000, stored: 300_000, pages: 12 })

/** Whether a slate's file of so many pages is soon made: only such an export may run beside another. No slate known: no. */
export function isSmallExport(slate, pages = 1) {
  if (!Array.isArray(slate?.nodes) || slate.nodes.length > SMALL.notes || pages > SMALL.pages) return false
  let words = 0, stored = 0
  return slate.nodes.every((node) => {
    words += String(node?.options?.text ?? '').length
    // (looked at first: a very long text is not written out only to be counted)
    if (words > SMALL.words) return false
    stored += (JSON.stringify(node) ?? '').length
    return stored <= SMALL.stored
  })
}

/**
 * Who is exporting right now, in this server: one export at a time per person (a second is told to
 * wait, 429), and at most maxRunning exports at once for everyone, so exports never take every turn
 * of the shared renderer (show_slate, share cards) at once. Of those that may take long one runs at a time: the other place
 * is for small ones, so nobody waits a minute for a small file. A waiting export waits inside its budget.
 */
export function createExportLane({ maxRunning = 2, maxWaiting = 4, now = Date.now } = {}) {
  const people = new Set()
  let running = 0, long = 0
  const waiting = []
  const fits = (small) => running < maxRunning && (small || long === 0)
  const begin = (small) => {
    running += 1
    if (!small) long += 1
  }
  const release = (small) => {
    running -= 1
    if (!small) long -= 1
    // the first in line that may: a small one passes a long one that has to wait for another long one
    const at = waiting.findIndex((entry) => fits(entry.small))
    if (at < 0) return
    const [next] = waiting.splice(at, 1)
    begin(next.small)
    next.go()
  }
  const turn = (deadline, small) => {
    if (fits(small)) {
      begin(small)
      return Promise.resolve()
    }
    const left = deadline - now()
    if (waiting.length >= maxWaiting || !(left > 0)) return Promise.reject(new ExportError(503, 'busy', 'Too many exports are being made right now. Try again shortly.'))
    return new Promise((resolve, reject) => {
      const entry = {
        small,
        go: () => {
          clearTimeout(entry.timer)
          resolve()
        },
      }
      entry.timer = setTimeout(() => {
        const at = waiting.indexOf(entry)
        if (at >= 0) waiting.splice(at, 1)
        reject(tooSlow())
      }, left)
      waiting.push(entry)
    })
  }
  return {
    get running() {
      return running
    },
    /** fn(deadline) for key (the person), inside one budget from now. small: isSmallExport of what is drawn. */
    async run(key, fn, { budgetMs = EXPORT_BUDGET_MS, small = false } = {}) {
      if (people.has(key)) throw new ExportError(429, 'export_running', 'You have an export being made. Wait for it to finish, then try again.')
      people.add(key)
      try {
        const deadline = now() + budgetMs
        await turn(deadline, small)
        try {
          return await fn(deadline)
        } finally {
          release(small)
        }
      } finally {
        people.delete(key)
      }
    },
  }
}

/** This server's lane (the actions' default). */
export const exportLane = createExportLane()

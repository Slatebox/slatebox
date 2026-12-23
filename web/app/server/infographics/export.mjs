// Infographic exports and Send to Canva (owner AppD, A5 and P2-1; docs/infographics-contract.md §7).
//
// subsetFonts: the faces an infographic draws (UsedFont[], from usedFontsOf or the engine's
//   fontsUsed) as woff2 subsets (EmbeddedFont[]) for the portable SVG and the PNG drawn from it.
//   Only the self-hosted OFL faces of THEME_FONTS (public/fonts, read from fonts.css) are embedded:
//   the license allows it, and nothing is fetched. The subset is made by fonttools (pyftsubset)
//   when the server has it; without it, the whole face file (a few tens of KB) is embedded, which
//   draws the same. Subsets are cached by face file and characters.
// buildInfographicPptx: the editable PowerPoint file (pptx-native.mjs): every note a real shape,
//   artwork and icons as SVG pictures with a PNG fallback drawn here, the hero picture as itself.
// exportInfographicFile: what infographics.export makes: pptx (editable), or svg, svg-design and
//   png drawn on the server (the agents' path: words drawn as outlines, the way design tools
//   import an SVG best). The browser's Export menu draws svg and png with the engine instead.
// sendToCanva: Stage A. design = the PPTX kept under a 15-minute download address
//   (export-files.mjs) and imported by the person's Canva connection (Canva's Connect API: a design
//   import job); graphic = the design-tools SVG uploaded to their Canva uploads (an asset upload
//   job), one picture. The Canva call itself is enterprise code (enterprise/server/canva-handoff.mjs), set
//   here by setCanvaHandoff when it runs; without it, or without a Canva connection, the answer is
//   needsConnect with the file to download instead.
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { existsSync, readFileSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { CANVA_TARGETS, EXPORT_FORMATS, PNG_SCALES, THEME_FONTS } from '../../imports/api/common/infographics/contract.mjs'
import { canvaHandoffSet, sendFileToCanva, setCanvaHandoff } from '../canva/send.mjs'
import { slateToEditablePptx, INFOGRAPHIC_PPTX_MIME } from '../../imports/api/common/infographics/pptx-native.mjs'
import { LOCAL_REF, loadsNothing, sheetLoadsNothing } from '../../imports/api/common/svg-values.mjs'
import { lineGeometry } from '../common/slate-export-svg.mjs'
import { leftOutWarnings, waitingWarnings, wordlessWarnings } from '../common/slate-export.mjs'
import { withoutWaitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { slateViewModel } from '../mcp/slate-view.mjs'
import { a11yOf, artworkSvgOf, CANVA_LABELS, exportNameOf, frameOf as recordFrameOf, notesInFrame, unapprovedFacts } from '../../imports/ui/components/infographics/infographic-export.mjs'
import { exportBounds, readRecord, recordView } from '../../imports/api/common/infographics/model.mjs'

/** What a slate was built from (its provenance view), or null: an export of any slate needs none. */
const recordOf = (slate) => recordView(slate)
/** Where an export crops: the section groups' bounds (and what a person added in them); a v1 record's frame until migrated. */
const frameOf = (slate) => (readRecord(slate) || !recordFrameOf(slate) ? exportBounds(slate) : recordFrameOf(slate))

export const EXPORT_LIMITS = Object.freeze({
  /** Most faces one export embeds. */
  faces: 12,
  /** Most distinct characters one face is subset to. */
  characters: 4000,
  /** Subsets kept in memory. */
  cache: 64,
  /** One pyftsubset run at most this long. */
  subsetMs: 15000,
  /** Most bytes one file may be (export-files keeps 12 MB a file in practice). */
  fileBytes: 12 * 1024 * 1024,
  /** Most bytes of pictures one PPTX holds while it is made. (A file packs a loosely stored picture smaller, so more than fileBytes.) */
  heldBytes: 36 * 1024 * 1024,
  /** A picture note's art is drawn this many pixels per canvas unit for its PNG fallback. */
  fallbackScale: 2,
  /** Most picture notes drawn into one PPTX. */
  pictures: 80,
  /** Most bytes of SVG a browser may hand over for "as a graphic". */
  graphicSvgBytes: 3 * 1024 * 1024,
  /** Most milliseconds the pictures of one PPTX may take to draw, all together. */
  picturesMs: 20000,
  /** One picture's limits when drawn (bytes of SVG, pixels). */
  pictureBytes: 2 * 1024 * 1024,
  picturePixels: 48e6,
})

export class InfographicExportError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'InfographicExportError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

// ─── Faces ───────────────────────────────────────────────────────────

/** The folder holding public/fonts: settings first, then the Meteor bundle's web folder, then the source tree. */
export function fontsDirCandidates({ setting = null, cwd = process.cwd(), serverDir = globalThis.__meteor_bootstrap__?.serverDir } = {}) {
  const out = []
  if (setting) out.push(resolve(setting))
  if (serverDir) out.push(resolve(serverDir, '..', 'web.browser', 'app', 'fonts'))
  out.push(resolve(cwd, '..', 'web.browser', 'app', 'fonts'))
  for (let dir = cwd; ; dir = dirname(dir)) {
    out.push(join(dir, 'public', 'fonts'), join(dir, 'web', 'app', 'public', 'fonts'))
    if (dirname(dir) === dir) break
  }
  return out
}
export function findFontsDir(options) {
  return fontsDirCandidates(options).find((dir) => existsSync(join(dir, 'fonts.css'))) || null
}

const parseRanges = (text) => String(text || '').split(',').map((part) => part.trim().replace(/^U\+/i, '')).filter(Boolean).map((part) => {
  const [a, b] = part.split('-')
  const lo = parseInt(a, 16)
  return [lo, b ? parseInt(b, 16) : lo]
}).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b))

/** The @font-face rules of fonts.css: [{ family, style, min, max, file, ranges }]. */
export function parseFontFaces(css) {
  const faces = []
  for (const block of String(css || '').match(/@font-face\s*\{[^}]*\}/g) || []) {
    const prop = (name) => block.match(new RegExp(`${name}\\s*:\\s*([^;]+);`))?.[1]?.trim() || ''
    const family = prop('font-family').replace(/^['"]|['"]$/g, '')
    const file = prop('src').match(/url\(['"]?([^'")]+)['"]?\)/)?.[1] || ''
    if (!family || !file || !/\.woff2$/.test(file) || file.includes('..') || file.startsWith('/')) continue
    const [min, max = min] = prop('font-weight').split(/\s+/).map(Number)
    faces.push({ family, style: prop('font-style') === 'italic' ? 'italic' : 'normal', min: min || 400, max: max || min || 400, file, ranges: parseRanges(prop('unicode-range')) })
  }
  return faces
}

const covers = (face, code) => !face.ranges.length || face.ranges.some(([a, b]) => code >= a && code <= b)

/**
 * The face file for a used font: same family and style, the weight inside its range (or the
 * nearest), the file whose ranges hold most of the characters. → { face, missing } | null
 */
export function pickFace(faces, used) {
  const same = faces.filter((face) => face.family === used.family && face.style === used.style)
  const pool = same.length ? same : faces.filter((face) => face.family === used.family)
  if (!pool.length) return null
  const distance = (face) => (used.weight >= face.min && used.weight <= face.max ? 0 : Math.min(Math.abs(used.weight - face.min), Math.abs(used.weight - face.max)))
  const best = Math.min(...pool.map(distance))
  const near = pool.filter((face) => distance(face) === best)
  const codes = [...String(used.characters || '')].map((ch) => ch.codePointAt(0))
  const score = (face) => codes.filter((code) => covers(face, code)).length
  const face = near.reduce((a, b) => (score(b) > score(a) ? b : a))
  const missing = codes.filter((code) => !covers(face, code)).map((code) => String.fromCodePoint(code)).join('')
  return { face, missing }
}

// ─── Subsetting ──────────────────────────────────────────────────────

/** A subsetter that runs fonttools' pyftsubset: (fileBytes, characters) → woff2 bytes, or null when it is not on this server. */
export function pyftsubsetter({ command = 'pyftsubset', timeoutMs = EXPORT_LIMITS.subsetMs } = {}) {
  let available = null
  const run = (args) => new Promise((done) => {
    let child
    try {
      child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'], env: { PATH: process.env.PATH || '/usr/bin:/bin:/usr/local/bin' } })
    } catch {
      done(false)
      return
    }
    const timer = setTimeout(() => child.kill('SIGKILL'), timeoutMs)
    child.on('error', () => { clearTimeout(timer); done(false) })
    child.on('close', (code) => { clearTimeout(timer); done(code === 0) })
  })
  return async (bytes, characters) => {
    if (available === false) return null
    return subsetSlots.run(() => subsetOnce(bytes, characters))
  }
  async function subsetOnce(bytes, characters) {
    if (available === false) return null
    const dir = await mkdtemp(join(tmpdir(), 'sb-subset-'))
    try {
      const input = join(dir, 'in.woff2')
      const output = join(dir, 'out.woff2')
      const text = join(dir, 'text.txt')
      await writeFile(input, bytes)
      await writeFile(text, characters, 'utf8')
      const ok = await run([input, `--text-file=${text}`, `--output-file=${output}`, '--flavor=woff2', '--layout-features=*', '--no-hinting', '--desubroutinize', '--name-IDs=*', '--name-legacy', '--notdef-outline'])
      if (!ok) {
        if (available === null) available = false
        return null
      }
      available = true
      return new Uint8Array(await readFile(output))
    } finally {
      await rm(dir, { recursive: true, force: true }).catch(() => {})
    }
  }
}

/** At most `size` jobs at once on this server; the rest wait their turn (subset processes are not started on demand). */
export function slots(size) {
  let running = 0
  const waiting = []
  const next = () => {
    if (running >= size || !waiting.length) return
    running += 1
    const { job, done, fail } = waiting.shift()
    Promise.resolve().then(job).then(done, fail).finally(() => {
      running -= 1
      next()
    })
  }
  return {
    run: (job) => new Promise((done, fail) => {
      waiting.push({ job, done, fail })
      next()
    }),
  }
}
/** pyftsubset processes this server runs at once, for every export together. */
export const SUBSET_PROCESSES = 2
const subsetSlots = slots(SUBSET_PROCESSES)

let defaultSubsetter = pyftsubsetter()
const subsetCache = new Map()
/** The operator's fonttools (settings.infographics.fontSubsetter: the pyftsubset command, which needs brotli for woff2). */
export function setFontSubsetter(command) {
  defaultSubsetter = pyftsubsetter(command ? { command: String(command) } : {})
  subsetCache.clear()
}

/**
 * Font subsets for the portable SVG (and the PNG drawn from it).
 * @param {Array<{family, weight, style, characters}>} usedFonts the engine's UsedFont list
 * @param {{ fontsDir?: string, subset?: (bytes, chars) => Promise<Uint8Array|null>, readFace?: (path) => Promise<Uint8Array> }} [options]
 * → { fonts: EmbeddedFont[], warnings: string[], subset: boolean }
 *   EmbeddedFont: { family, weight, style, woff2Base64 }. subset: whether every face was subset
 *   (false when the server has no fonttools and the whole face file went in).
 */
export async function subsetFonts(usedFonts, { fontsDir = findFontsDir(), subset = (bytes, chars) => defaultSubsetter(bytes, chars), readFace = (path) => readFile(path) } = {}) {
  const warnings = []
  const fonts = []
  let allSubset = true
  const list = Array.isArray(usedFonts) ? usedFonts.slice(0, EXPORT_LIMITS.faces) : []
  if (Array.isArray(usedFonts) && usedFonts.length > EXPORT_LIMITS.faces) warnings.push(`Only the first ${EXPORT_LIMITS.faces} fonts are embedded.`)
  const faces = fontsDir ? parseFontFaces(readFileSync(join(fontsDir, 'fonts.css'), 'utf8')) : []
  if (!fontsDir && list.length) warnings.push('This server has no font files to embed, so the SVG names its fonts without carrying them.')
  const notEmbedded = new Set()
  for (const used of list) {
    const family = String(used?.family || '')
    // Only the self-hosted OFL faces the themes may use are embedded (the license allows it).
    if (!Object.hasOwn(THEME_FONTS, family) || THEME_FONTS[family].license !== 'OFL-1.1') {
      notEmbedded.add(family)
      continue
    }
    const characters = [...new Set(String(used.characters || ''))].slice(0, EXPORT_LIMITS.characters).join('')
    const picked = pickFace(faces, { family, weight: Number(used.weight) || 400, style: used.style === 'italic' ? 'italic' : 'normal', characters })
    if (!picked) {
      notEmbedded.add(family)
      continue
    }
    if (picked.missing) warnings.push(`${family} has no letters for "${picked.missing.slice(0, 20)}" in its embedded face; those draw in a fallback font.`)
    const path = join(fontsDir, picked.face.file)
    const key = `${picked.face.file}\n${characters}`
    let woff2 = subsetCache.get(key)
    if (!woff2) {
      const whole = new Uint8Array(await readFace(path))
      // a face that could not be subset is not tried again with these characters (the cache keeps the whole face)
      const made = characters ? await subset(whole, characters).catch(() => null) : null
      if (!made) allSubset = false
      woff2 = made && made.length ? made : whole
      subsetCache.set(key, woff2)
      if (subsetCache.size > EXPORT_LIMITS.cache) subsetCache.delete(subsetCache.keys().next().value)
    }
    fonts.push({ family, weight: Number(used.weight) || 400, style: used.style === 'italic' ? 'italic' : 'normal', woff2Base64: Buffer.from(woff2).toString('base64') })
  }
  if (notEmbedded.size) warnings.push(`Not embedded (not one of the open-license theme fonts): ${[...notEmbedded].filter(Boolean).join(', ') || 'unnamed fonts'}. The SVG names them, so they draw where they are installed.`)
  return { fonts, warnings, subset: allSubset }
}

// ─── The editable PPTX ───────────────────────────────────────────────

const isPng = (b) => b && b.length > 7 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
const isJpeg = (b) => b && b.length > 2 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
const dataUrlBytes = (url) => {
  const m = String(url || '').match(/^data:image\/(png|jpe?g);base64,([A-Za-z0-9+/=]+)$/)
  return m ? new Uint8Array(Buffer.from(m[2], 'base64')) : null
}

/**
 * The art of each picture note in the frame, by note id: artwork as its SVG with a PNG drawn here,
 * a picture (the hero) as its PNG or JPEG bytes.
 * render(svg, { density }) → { png }; fetchImage(url) → bytes or null (the app's safe reader).
 */
export async function picturesOf(slate, frame, { render, fetchImage = async () => null, scale = EXPORT_LIMITS.fallbackScale, budgetMs = EXPORT_LIMITS.picturesMs, clock = Date.now } = {}) {
  const out = {}
  const warnings = []
  let count = 0
  let unsafe = 0
  const until = clock() + budgetMs
  // Each picture once, however many notes show it; past what a file may be, the export stops at once.
  const held = new Map()
  let bytesHeld = 0
  const hold = (bytes) => {
    const name = createHash('sha256').update(bytes).digest('base64')
    if (!held.has(name)) {
      bytesHeld += bytes.length
      if (bytesHeld > EXPORT_LIMITS.heldBytes) throw new InfographicExportError(413, 'too_large', 'That export is larger than 12 MB.')
      held.set(name, bytes)
    }
    return held.get(name)
  }
  for (const o of notesInFrame(slate, frame)) {
    if (!o.svgContent && !o.image) continue
    if (count >= EXPORT_LIMITS.pictures) {
      warnings.push(`Only the first ${EXPORT_LIMITS.pictures} pictures are drawn.`)
      break
    }
    if (clock() > until) {
      warnings.push('Some pictures took too long to draw and were left out.')
      break
    }
    count += 1
    const id = String(o.id)
    if (o.svgContent) {
      // Only artwork, and only as the engine's sanitizer writes it again: a note's raw svgContent (a legacy shape, or
      // markup saved some other way) never reaches the file, PowerPoint, Canva or the renderer.
      const clean = o.artwork && typeof o.artwork === 'object' ? sanitizeArtwork(String(o.svgContent)) : null
      if (!clean?.ok) {
        unsafe += 1
        continue
      }
      const svg = artworkSvgOf({ ...o, svgContent: clean.svg })
      if (!svg) continue
      let png = null
      try {
        const drawn = render ? await render(svg, { density: 72 * scale, maxInputBytes: EXPORT_LIMITS.pictureBytes, limitInputPixels: EXPORT_LIMITS.picturePixels }) : null
        png = drawn?.png ? new Uint8Array(drawn.png) : null
      } catch {
        /* said by the builder: a picture it could not draw is left out */
      }
      if (png && isPng(png)) out[id] = { svg, png: hold(png) }
      continue
    }
    const bytes = dataUrlBytes(o.image) || (await Promise.resolve(fetchImage(String(o.image))).catch(() => null))
    const b = bytes ? new Uint8Array(bytes) : null
    if (b && isPng(b)) out[id] = { png: hold(b) }
    else if (b && isJpeg(b)) out[id] = { jpeg: hold(b) }
  }
  if (unsafe) warnings.push(`${unsafe} ${unsafe === 1 ? 'drawing was' : 'drawings were'} left out: only checked artwork is exported.`)
  return { pictures: out, warnings }
}

/**
 * A slate's lines for the editable PPTX: each line between two notes as the canvas draws it (curved,
 * elbow or straight, routed by slateboxjs/lines; its arrowheads, label, color, width, dash and
 * opacity), and the notes painted under the lines (frames). → { lines, under }
 */
export function pptxLinesOf(slateJSON) {
  const picture = slateViewModel(slateJSON)
  return { lines: lineGeometry(picture), under: picture.nodes.filter((node) => node.under).map((node) => node.id) }
}

/**
 * The editable PPTX of an infographic slate. theme: the record's theme (themes.mjs themeById), for
 * the document's title only; every note already carries its own fonts and colors.
 * deps: { render, fetchImage, date, frame? } (frame: the box to make the slide from, else the infographic's).
 * Every line between two notes is drawn too, on the path the canvas draws it (pptxLinesOf).
 * → { bytes, warnings, width, height, shapes, lines, pictures }
 */
export async function buildInfographicPptx(slateJSON, record = recordOf(slateJSON), _theme = null, deps = {}) {
  const frame = deps.frame ?? frameOf(slateJSON)
  if (!frame) throw new InfographicExportError(422, 'no_frame', 'This slate has nothing to export.')
  const { pictures, warnings: pictureWarnings } = await picturesOf(slateJSON, frame, deps)
  const title = record?.content?.title || slateJSON?.options?.name || 'Infographic'
  const { lines, under } = pptxLinesOf(slateJSON)
  const made = slateToEditablePptx(slateJSON, { frame, title, date: deps.date ?? null, pictures, lines, under })
  return { ...made, warnings: [...pictureWarnings, ...made.warnings] }
}

// ─── Files ───────────────────────────────────────────────────────────

const truthWarnings = (record) => {
  const open = unapprovedFacts(record)
  return open.length ? [`${open.length === 1 ? '1 number has' : `${open.length} numbers have`} no source and no OK yet: ${open.map((f) => f.display).join(', ')}.`] : []
}

/**
 * What infographics.export makes. format: pptx (editable), svg, svg-design or png (scale 1, 2, 4),
 * the pictures drawn on the server. deps: { slateSvg, picture(slate), render, fetchImage, date }.
 * → { bytes, mimeType, fileName, pages, width, height, scale?, warnings }
 */
export async function exportInfographicFile(slate, { format = 'pptx', scale = 2 } = {}, deps = {}) {
  if (!EXPORT_FORMATS.includes(format)) throw new InfographicExportError(400, 'invalid_request', `format is ${EXPORT_FORMATS.join(', ')}.`)
  const record = recordOf(slate)
  const frame = frameOf(slate)
  if (!frame) throw new InfographicExportError(422, 'no_frame', 'This slate has nothing to export.')
  const name = record?.content?.title || slate?.options?.name
  const warnings = truthWarnings(record)
  const sized = (bytes) => {
    if (bytes.length > EXPORT_LIMITS.fileBytes) throw new InfographicExportError(413, 'too_large', 'That export is larger than 12 MB.')
    return bytes
  }
  if (format === 'pptx') {
    const shown = withoutWaitingNotes(slate, slate)
    const made = await buildInfographicPptx(shown, record, null, { frame, ...deps })
    return { bytes: sized(made.bytes), mimeType: INFOGRAPHIC_PPTX_MIME, fileName: exportNameOf(name, 'pptx'), pages: 1, width: Math.round(frame.width), height: Math.round(frame.height), warnings: [...warnings, ...made.warnings, ...waitingWarnings(shown.waiting, deps.link)] }
  }
  if (typeof deps.slateSvg !== 'function' || typeof deps.picture !== 'function') throw new InfographicExportError(503, 'unavailable', 'This server cannot draw infographic pictures.')
  // The server's drawing: each note's box, shape, colors and words (as outlines). Gradients, shadows and artwork are the browser's.
  const serverNote = 'Drawn by the server: words as outlines, flat colors, no artwork. Export from the slate in Slatebox for live text, embedded fonts, gradients and artwork.'
  const picture = deps.picture(slate)
  const svg = await deps.slateSvg(picture, { frame })
  warnings.push(...wordlessWarnings(picture), ...leftOutWarnings(picture, deps.link, { drawings: false })) // (serverNote says it of the drawings)
  if (format === 'svg' || format === 'svg-design') {
    return { bytes: sized(new TextEncoder().encode(svg)), mimeType: 'image/svg+xml', fileName: exportNameOf(name, format), pages: 1, width: Math.round(frame.width), height: Math.round(frame.height), warnings: [...warnings, serverNote] }
  }
  const s = PNG_SCALES.includes(scale) ? scale : 2
  if (typeof deps.render !== 'function') throw new InfographicExportError(503, 'unavailable', 'This server cannot draw infographic pictures.')
  const out = await deps.render(svg, { density: 72 * s, maxInputBytes: 8 * 1024 * 1024, limitInputPixels: 48e6 })
  return { bytes: sized(new Uint8Array(out.png)), mimeType: 'image/png', fileName: exportNameOf(name, 'png', s), pages: 1, width: out.width ?? Math.round(frame.width * s), height: out.height ?? Math.round(frame.height * s), scale: s, warnings: [...warnings, serverNote] }
}

// ─── A graphic SVG a browser hands over (Send to Canva as a graphic) ──

// What a design-tools SVG (export mode svg-design) may hold: drawing, gradients, clips, words and one <style> of font
// rules. Anything else (a script under any prefix, animation that sets a link, foreignObject, an entity) is refused.
const GRAPHIC_ELEMENTS = new Set(['svg', 'g', 'defs', 'title', 'desc', 'metadata', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'pattern', 'symbol', 'use', 'image', 'style',
  'filter', 'feGaussianBlur', 'feOffset', 'feFlood', 'feComposite', 'feMerge', 'feMergeNode', 'feBlend', 'feColorMatrix', 'feTurbulence', 'feDropShadow'])
const GRAPHIC_PREFIXED = new Set(['xmlns:xlink', 'xlink:href', 'xml:space', 'xml:lang'])
const SAFE_HREF = /^(#[A-Za-z0-9_.:-]+|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+)$/

// The font files a sheet may carry, written into it.
const GRAPHIC_FONT = /^data:font\/woff2;base64,[A-Za-z0-9+/=]+$/
const GRAPHIC_TAG = /<\/?\s*([^\s/>!?"'=<]+)/y
const GRAPHIC_ATTRIBUTE = /\s*([^\s=/<>"']+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/y // (a value never holds "<")
const GRAPHIC_TAG_END = /\s*(\/?)>/y
const NAMED_ENTITY_ONLY = /&(?!(?:amp|lt|gt|quot|apos);)/
const DECLARATION = /^xml\s+version\s*=\s*["']1\.\d["'](\s+encoding\s*=\s*["']utf-?8["'])?(\s+standalone\s*=\s*["'](yes|no)["'])?\s*$/i

/**
 * Refuses an SVG that could run or reach out, by allowlist: elements, attribute names, links, and what a value or a sheet
 * may call (svg-values.mjs). Read once from start to end, each tag to its own ">" (one inside a quoted value is the value's).
 * A comment, a CDATA section or a declaration is taken whole, so each may hold only what every reader takes whole too.
 * → the svg, or throws.
 */
export function checkGraphicSvg(svg) {
  const text = String(svg || '')
  if (Buffer.byteLength(text) > EXPORT_LIMITS.graphicSvgBytes) throw new InfographicExportError(413, 'too_large', 'That SVG is larger than 3 MB, more than Canva takes as a graphic.')
  const head = text.trimStart().slice(0, 5)
  if (!head.startsWith('<svg') && head !== '<?xml') throw new InfographicExportError(400, 'invalid_request', 'svg is an SVG document.')
  const unsafe = (what) => new InfographicExportError(400, 'unsafe_svg', `That SVG holds ${what}, which Slatebox does not send.`)
  const read = (pattern, at) => {
    pattern.lastIndex = at
    return pattern.exec(text)
  }
  const after = (mark, at) => {
    const end = text.indexOf(mark, at)
    if (end === -1) throw unsafe('a part that never ends')
    return end + mark.length
  }
  const checkSheet = (css) => {
    // (a character written as an entity could spell anything)
    if (NAMED_ENTITY_ONLY.test(css)) throw unsafe('an encoded style sheet')
    if (/javascript/i.test(css) || !sheetLoadsNothing(css, (address) => LOCAL_REF.test(address) || GRAPHIC_FONT.test(address))) throw unsafe('an outside url()')
  }
  // one XML declaration at the start, no DOCTYPE or entity
  if (/<!(?!--|\[CDATA\[)/.test(text)) throw unsafe('an entity or a DOCTYPE')
  if (/<\?(?!xml\s)/.test(text) || (text.match(/<\?/g) || []).length > 1) throw unsafe('a processing instruction')
  let sheet = null // the words of the <style> being read
  let at = 0
  for (let lt = text.indexOf('<'); lt !== -1; lt = text.indexOf('<', at)) {
    if (sheet !== null) sheet += text.slice(at, lt)
    if (text.startsWith('<!--', lt)) {
      at = after('-->', lt + 4)
      const inside = text.slice(lt + 4, at - 3)
      if (/^-?>|--!>/.test(inside) || (sheet !== null && inside.includes('<'))) throw unsafe('a broken comment')
    } else if (text.startsWith('<![CDATA[', lt)) {
      at = after(']]>', lt)
      const inside = text.slice(lt + 9, at - 3)
      if (sheet === null || inside.includes('<')) throw unsafe('a CDATA section')
      sheet += inside
    } else if (text[lt + 1] === '?') {
      at = after('?>', lt)
      if (text.slice(0, lt).trim() || !DECLARATION.test(text.slice(lt + 2, at - 2))) throw unsafe('a processing instruction')
    } else {
      const tag = read(GRAPHIC_TAG, lt)
      if (!tag) throw unsafe('a broken tag')
      const name = tag[1]
      if (/script$/i.test(name)) throw unsafe('a script')
      at = lt + tag[0].length
      const closing = text[lt + 1] === '/'
      let picture = false
      for (let attr = closing ? null : read(GRAPHIC_ATTRIBUTE, at); attr; attr = read(GRAPHIC_ATTRIBUTE, at)) {
        at += attr[0].length
        const key = attr[1]
        const value = attr[2] ?? attr[3] ?? ''
        if (/^on/i.test(key)) throw unsafe('an event attribute')
        if (key.includes(':') && !GRAPHIC_PREFIXED.has(key) && !key.startsWith('xmlns:')) throw unsafe(`the attribute ${key.slice(0, 40)}`)
        if (NAMED_ENTITY_ONLY.test(value)) throw unsafe('an encoded attribute value')
        if (/^(?:xlink:)?href$/.test(key)) {
          if (!SAFE_HREF.test(value.trim())) throw unsafe('an outside link')
          picture = true
        } else if (/^xmlns(?::|$)/.test(key)) {
          if (!['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xlink'].includes(value)) throw unsafe('an unknown namespace')
        } else if (/javascript\s*:/i.test(value)) throw unsafe('javascript:')
        else if (key === 'style') checkSheet(value.replace(/&quot;/g, '"').replace(/&apos;/g, "'"))
        else if (!/^(?:aria-|data-|(?:id|class)$)/.test(key) && !loadsNothing(value.replace(/&quot;/g, '"').replace(/&apos;/g, "'"))) throw unsafe('an outside url()')
      }
      if (!GRAPHIC_ELEMENTS.has(name)) throw unsafe(`the element <${name.slice(0, 40)}>`)
      const end = read(GRAPHIC_TAG_END, at)
      // whatever is left of the tag was not read as an attribute: an event with no quotes, say
      if (!end) throw unsafe(/^[^<>]*?\son\w+\s*=/i.test(text.slice(at, at + 200)) ? 'an event attribute' : 'a broken tag')
      if (closing && end[1]) throw unsafe('a broken tag')
      at += end[0].length
      if (name === 'image' && !closing && !picture) throw unsafe('an image without its picture')
      if (sheet !== null) {
        // a sheet holds words only
        if (!closing || name !== 'style') throw unsafe('a broken style sheet')
        checkSheet(sheet)
        sheet = null
      } else if (name === 'style' && !closing) {
        // (a sheet has an end tag of its own)
        if (end[1]) throw unsafe('a broken style sheet')
        sheet = ''
      }
    }
  }
  if (sheet !== null) throw unsafe('a broken style sheet')
  return text
}

// ─── Send to Canva ───────────────────────────────────────────────────

// The Canva call is set once for every Canva path (server/canva/send.mjs); re-exported for the tests and the enterprise wiring.
export { setCanvaHandoff, canvaHandoffSet }

/**
 * Send to Canva (Stage A).
 * @param context { principal, slate, deps: { exportFiles, appOrigin, slateSvg, picture, render, fetchImage, handoff? } }
 * @param input { target: 'design' | 'graphic', svg?: string } svg: graphic only, the engine's
 *   design-tools SVG from the browser (checked); without it the server draws one.
 * → { target, label, url?, editUrl?, name?, needsConnect?, download: { url, fileName, expiresAt }, warnings }
 */
export async function sendToCanva(context, input = {}) {
  const { principal, slate, deps = {} } = context || {}
  const target = input.target ?? 'design'
  if (!CANVA_TARGETS.includes(target)) throw new InfographicExportError(400, 'invalid_request', 'target is design or graphic.')
  if (!deps.exportFiles || typeof deps.appOrigin !== 'function') throw new InfographicExportError(503, 'unavailable', 'This server cannot hand out export files.')
  const record = recordOf(slate)
  const title = String(record?.content?.title || slate?.options?.name || 'Infographic').slice(0, 200)
  let made
  if (target === 'design') {
    made = await exportInfographicFile(slate, { format: 'pptx' }, deps)
  } else if (input.svg) {
    const svg = checkGraphicSvg(input.svg)
    const frame = frameOf(slate)
    made = { bytes: new TextEncoder().encode(svg), mimeType: 'image/svg+xml', fileName: exportNameOf(title, 'svg-design'), pages: 1, width: Math.round(frame?.width || 0), height: Math.round(frame?.height || 0), warnings: truthWarnings(record) }
  } else {
    made = await exportInfographicFile(slate, { format: 'svg-design' }, deps)
  }
  const sent = await sendFileToCanva({ principal, slate, made, target, title, what: 'infographic', deps })
  return { ...sent, label: CANVA_LABELS[target], warnings: made.warnings }
}

/** The accessible title and description an export carries (re-exported for the action and the menu). */
export { a11yOf }

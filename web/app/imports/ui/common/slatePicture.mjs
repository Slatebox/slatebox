// Pictures of the live slate (Export's PNG, SVG, PDF and PowerPoint pages, Save to Google Drive, the
// hosted links, a grid sheet's print, a copied picture, the share preview): drawn in the slate's own
// faces, with nothing that is only drawn for the view.
//
// Owner report 2026-12-02: a slate saved to Google Drive came out in a Times-like serif, with a
// collaborator's cursor and name tag in it. Two reasons:
//  - The engine draws a PNG by loading its SVG into an <img>. A picture in an <img> sees none of the
//    page's @font-face rules, so every note in Manrope, Lora, Caveat… fell back to the browser's
//    serif. Here the faces the picture uses are written into the SVG itself (data addresses, from the
//    page's own stylesheets: /fonts/fonts.css, nothing from a font host), and the PNG is drawn from
//    that SVG. A downloaded SVG carries them too, so it reads the same anywhere.
//  - Collaborators' cursors and name tags, the snap grid and the outline around a group selection are
//    drawn on the canvas itself and the engine's export does not leave them out (it does leave out
//    handles, toolbars, badges, the agents' pointers and suggestions: every [data-export-never]).
//    They are marked [data-export-never] for the moment the engine copies the canvas.
//
// The engine copies the canvas synchronously when an export starts, so everything that touches the live
// drawing happens inside one synchronous call (withNativeInk's rule); the fonts and the drawing come after.

import { plainXml } from '../../api/common/plain-xml.mjs'
import { withNativeInk } from './canvasTheme.mjs'
import { inkedForExport } from './boardWordsOn.mjs'
import { createPictures, missingPicturesWords, pictureSizes } from './exportPictures.mjs'
import { drawnInFull, leavingHiddenOut } from './hiddenNotes.mjs'
import { withoutOriginals } from '../../api/common/design/cutout-address.mjs'
import { waitsForPhoto } from '../../api/common/design/empty-place.mjs'
import { oldPageEdge } from '../../api/common/design/page-edge.mjs'
import { grainSide, hasGrain, packedPng, repeatedGrain, scaleWithin } from './smallPictures.mjs'

export { missingPicturesWords }

export const NEVER = 'data-export-never'
/** Marked by this module for one export only, so the mark is taken off again after. */
const BORROWED = 'data-export-never-live'

// ─── What is only drawn for the view ───────────────────────────────────────────────────────────────

const engineOf = (slate) => slate?.v2 ?? slate

/** Each engine on the page (the engine keeps a list of them on window.__slateboxInstances). */
function engines(extra) {
  const list = []
  const seen = new Set()
  const add = (s) => {
    const engine = engineOf(s)
    if (engine && !seen.has(engine)) {
      seen.add(engine)
      list.push(engine)
    }
  }
  if (extra) add(extra)
  const registered = globalThis.window?.__slateboxInstances ?? globalThis.__slateboxInstances
  if (Array.isArray(registered)) registered.forEach(add)
  return list
}

const elementOf = (thing) => {
  const el = thing?.node ?? thing
  return el && typeof el.setAttribute === 'function' && typeof el.hasAttribute === 'function' ? el : null
}

/**
 * The canvas elements drawn only for the view that the engine's export would keep: collaborators'
 * cursors and name tags (Collab.cursorElements), the snap grid (Grid.gridGroup) and the dashed outline
 * and turn knob around a group selection (groupResizeRotate). Plus anything a host marks
 * [data-live-overlay] or [data-collab-cursor].
 */
export function liveOverlays(slate, root = globalThis.document) {
  const found = new Set()
  const add = (thing) => {
    const el = elementOf(thing)
    if (el) found.add(el)
  }
  for (const engine of engines(slate)) {
    try {
      const cursors = engine.collab?.cursorElements
      if (cursors && typeof cursors.values === 'function') for (const g of cursors.values()) add(g)
    } catch { /* no cursors */ }
    add(engine.grid?.gridGroup)
    add(engine.groupResizeRotate)
    add(engine.multiSelection?.groupResizeRotate)
  }
  try {
    root?.querySelectorAll?.('[data-live-overlay],[data-collab-cursor]').forEach(add)
  } catch { /* not a document */ }
  return [...found]
}

/** The words of a design's places that still wait for a photo ("Put your photo here"): for whoever edits it, never in a picture of it. */
function placeWords(slate) {
  const engine = engineOf(slate), waiting = new Set((engine?.nodes?.allNodes ?? []).filter((node) => waitsForPhoto(node?.options)).map((node) => String(node.options.id)))
  if (!waiting.size) return []
  return [...(engine.canvas?.node?.querySelectorAll?.('[data-node-id]') ?? [])].filter((note) => waiting.has(note.getAttribute('data-node-id')))
    .flatMap((note) => [...note.children].filter((part) => part.tagName.toLowerCase() === 'text'))
}

/** The gray line round a page of the first designs, off while a file is made of it (page-edge.mjs). → what puts it back */
function withoutPageEdges(slate) {
  const engine = engineOf(slate), pages = new Set((engine?.nodes?.allNodes ?? []).filter((node) => oldPageEdge(node?.options)).map((node) => String(node.options.id)))
  const edges = !pages.size ? [] : [...(engine.canvas?.node?.querySelectorAll?.('[data-node-id]') ?? [])].filter((note) => pages.has(note.getAttribute('data-node-id')))
    .flatMap((note) => [...(note.querySelectorAll?.('[data-node-background-path][stroke="#d5d9de"]') ?? [])])
  for (const path of edges) path.setAttribute('stroke', 'none')
  return () => { for (const path of edges) path.setAttribute('stroke', '#d5d9de') }
}

/**
 * The canvas elements of every line that does not run between two of `nodes` (notes or their ids): a
 * picture of the selected notes only. The engine keeps every line whatever notes it is given, so the
 * ends of a line to a note that was left out crossed the picture. None without `nodes`.
 */
export function linesOutside(slate, nodes) {
  const engine = engineOf(slate)
  if (!Array.isArray(nodes) || !engine) return []
  const kept = new Set(nodes.map((n) => (typeof n === 'string' ? n : n?.id)))
  const found = new Set()
  for (const node of engine.nodes?.allNodes ?? []) {
    for (const connection of node?.connector?.getConnections?.() ?? []) {
      if (kept.has((connection.source ?? node)?.id) && kept.has(connection.target?.id)) continue
      const line = connection.connectable
      for (const part of [line?.connector, line?.hitArea, line?.label, line?.labelBg]) {
        const el = elementOf(part)
        if (el) found.add(el)
      }
    }
  }
  return [...found]
}

/**
 * The notes a picture is made of, when it is of those notes alone. A page (a slide, a printed sheet) names its frame and
 * keeps every line, unless it says it is of those notes alone too (ownLines: a page of the selected notes' PDF).
 */
export const notesOnly = (opts) => (opts?.frame && !opts.ownLines ? null : opts?.nodes ?? null)

/**
 * Run `fn` (an export that copies the live canvas) with the live overlays marked [data-export-never],
 * so the engine leaves them out, and the slate's own colours (withNativeInk). With `nodes` (a picture of
 * some notes only), the lines to any other note are left out the same way. The marks come off again
 * before the browser draws. So are the words of an empty place for a photo. Notes a board still hides are left out (hiddenNotes.mjs), but not when the person
 * picked the notes themselves (`picked`: their ids, or true). `lines: false` leaves
 * the slate's lines out too; `without`: the ids of notes this picture leaves out, with their lines. `shown`:
 * which background the picture shows, for the words a board writes on it (boardGround.mjs inkedForExport); notes a person picked have none. Returns what `fn` returns.
 */
export function forExport(fn, { slate, picked = false, root = globalThis.document, lines = true, nodes = null, without = null, shown = { clear: Array.isArray(picked) } } = {}) {
  const marked = []
  const drawnLines = lines ? linesOutside(slate, nodes) : engineOf(slate)?.canvas?.node?.querySelectorAll?.('[data-source-node-id]') ?? []
  for (const el of [...liveOverlays(slate, root), ...drawnLines, ...placeWords(slate)]) {
    if (el.hasAttribute(NEVER)) continue
    el.setAttribute(NEVER, '')
    el.setAttribute(BORROWED, '')
    marked.push(el)
  }
  const copy = () => inkedForExport(() => {
    return withNativeInk(fn, root)
  }, engineOf(slate), shown)
  const putBack = withoutPageEdges(slate)
  try {
    return drawnInFull(() => (!picked ? leavingHiddenOut(copy, slate, [], without) : Array.isArray(picked) ? leavingHiddenOut(copy, slate, picked) : copy()), root)
  } finally {
    putBack()
    for (const el of marked) {
      el.removeAttribute(NEVER)
      el.removeAttribute(BORROWED)
    }
  }
}

// ─── The faces ─────────────────────────────────────────────────────────────────────────────────────

const familyName = (value) => String(value || '').replace(/["']/g, '').trim().toLowerCase()
const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decode = (text) => text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (whole, name) => {
  if (name[0] === '#') {
    const code = name[1] === 'x' || name[1] === 'X' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
    return Number.isFinite(code) ? String.fromCodePoint(code) : whole
  }
  return ENTITY[name.toLowerCase()] ?? whole
})

/** The font families an SVG names (font-family attributes and styles), lower case, without quotes. */
export function familiesIn(svg) {
  const families = new Set()
  const take = (list) => decode(list).split(',').map(familyName).filter(Boolean).forEach((f) => families.add(f))
  for (const m of svg.matchAll(/\bfont-family\s*=\s*"([^"]*)"/g)) take(m[1])
  for (const m of svg.matchAll(/\bfont-family\s*=\s*'([^']*)'/g)) take(m[1])
  // A style attribute is read once its entities are decoded (a serializer writes &quot; inside it).
  const fromCss = (css) => { for (const m of decode(css).matchAll(/font-family\s*:\s*([^;}]+)/g)) take(m[1]) }
  for (const m of svg.matchAll(/\bstyle\s*=\s*"([^"]*)"/g)) fromCss(m[1])
  for (const m of svg.matchAll(/\bstyle\s*=\s*'([^']*)'/g)) fromCss(m[1])
  for (const m of svg.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) fromCss(m[1])
  return families
}

/** Every character the SVG's text draws (its <text> and <foreignObject> words, roughly: tags taken out). */
export function charactersIn(svg) {
  const chars = new Set()
  const body = svg.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]*>/g, ' ')
  for (const ch of decode(body)) chars.add(ch.codePointAt(0))
  return chars
}

/** A unicode-range ("U+0000-00FF, U+0131, U+4??") as [from, to] pairs; none given → everything. */
export function parseUnicodeRange(value) {
  const text = String(value || '').trim()
  if (!text) return [[0, 0x10ffff]]
  const ranges = []
  for (const part of text.split(',')) {
    const m = /^\s*u\+([0-9a-f?]{1,6})(?:-([0-9a-f]{1,6}))?\s*$/i.exec(part)
    if (!m) continue
    if (m[1].includes('?')) {
      ranges.push([parseInt(m[1].replace(/\?/g, '0'), 16), parseInt(m[1].replace(/\?/g, 'f'), 16)])
    } else {
      const from = parseInt(m[1], 16)
      ranges.push([from, m[2] ? parseInt(m[2], 16) : from])
    }
  }
  return ranges.length ? ranges : [[0, 0x10ffff]]
}

const covers = (ranges, chars) => {
  for (const code of chars) for (const [from, to] of ranges) if (code >= from && code <= to) return true
  return false
}

/** The first url(...) in an @font-face src, as written. */
export function firstUrl(src) {
  const m = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)(?:\s*format\(\s*["']?([^"')]*)["']?\s*\))?/i.exec(String(src || ''))
  if (!m) return null
  return { url: m[1] ?? m[2] ?? m[3], format: m[4] || null }
}

/** Every @font-face rule the page's own stylesheets declare (a sheet from another site cannot be read and is skipped). */
export function pageFontFaces(doc = globalThis.document) {
  const faces = []
  const base = doc?.baseURI
  const walk = (rules, href) => {
    for (const rule of Array.from(rules || [])) {
      if (rule?.type === 5 || rule?.constructor?.name === 'CSSFontFaceRule') {
        const style = rule.style
        const get = (name) => style?.getPropertyValue?.(name) || ''
        const src = firstUrl(get('src'))
        if (!src?.url) continue
        let url
        try { url = new URL(src.url, href || base).href } catch { continue }
        faces.push({
          family: familyName(get('font-family')),
          weight: get('font-weight') || '400',
          style: get('font-style') || 'normal',
          stretch: get('font-stretch') || '',
          unicodeRange: get('unicode-range') || '',
          url,
          format: src.format,
        })
      } else if (rule?.styleSheet) {
        // @import
        let inner = null
        try { inner = rule.styleSheet.cssRules } catch { inner = null }
        walk(inner, rule.styleSheet.href || href)
      } else if (rule?.cssRules) {
        // @media, @supports, @layer
        walk(rule.cssRules, href)
      }
    }
  }
  for (const sheet of Array.from(doc?.styleSheets || [])) {
    let rules = null
    try { rules = sheet.cssRules } catch { rules = null }
    walk(rules, sheet.href || base)
  }
  return faces
}

/** The page's faces the SVG needs: its families, in the ranges its words fall in. */
export function facesFor(svg, faces) {
  const families = familiesIn(svg)
  if (!families.size) return []
  const chars = charactersIn(svg)
  const seen = new Set()
  return faces.filter((face) => {
    if (!families.has(face.family) || seen.has(face.url)) return false
    if (!covers(parseUnicodeRange(face.unicodeRange), chars)) return false
    seen.add(face.url)
    return true
  })
}

// One copy of each face file per page view: the second picture does not fetch it again.
const fontData = new Map()
export const FONT_LIMITS = Object.freeze({ faces: 24, bytes: 6 * 1024 * 1024, timeoutMs: 5000 })

async function blobToDataUrl(blob) {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null)
      reader.onerror = () => resolve(null)
      reader.readAsDataURL(blob)
    })
  }
  const bytes = Buffer.from(await blob.arrayBuffer())
  return `data:${blob.type || 'application/octet-stream'};base64,${bytes.toString('base64')}`
}

const FONT_TYPES = { woff2: 'font/woff2', woff: 'font/woff', truetype: 'font/ttf', opentype: 'font/otf' }

async function readFace(face, fetcher) {
  if (fontData.has(face.url)) return fontData.get(face.url)
  const job = (async () => {
    let url
    try { url = new URL(face.url) } catch { return null }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
    const timer = setTimeout(() => controller?.abort(), FONT_LIMITS.timeoutMs)
    try {
      const response = await fetcher(url.href, { credentials: 'same-origin', signal: controller?.signal })
      if (!response?.ok) return null
      let blob = await response.blob()
      if (!blob?.size || blob.size > FONT_LIMITS.bytes) return null
      // A data address says what it holds: a face served as octet-stream is named by its format.
      const type = FONT_TYPES[String(face.format || '').toLowerCase()] || (/\.woff2(\?|$)/i.test(url.pathname) ? 'font/woff2' : /\.woff(\?|$)/i.test(url.pathname) ? 'font/woff' : /\.ttf(\?|$)/i.test(url.pathname) ? 'font/ttf' : blob.type)
      if (type && type !== blob.type && typeof Blob !== 'undefined') blob = new Blob([blob], { type })
      return await blobToDataUrl(blob)
    } catch {
      return null
    } finally {
      clearTimeout(timer)
    }
  })()
  fontData.set(face.url, job)
  const data = await job
  if (!data) fontData.delete(face.url)
  return data
}

// Nothing in a rule can end its string, its rule or the <style> around it (a print frame puts the SVG in a page).
const cssString = (s) => `"${String(s).replace(/["'\\\n\r<>{}]/g, '')}"`
const cssToken = (s) => String(s).replace(/[;{}<>"'\\]/g, '').trim()

/** One @font-face rule for a face and its data address. */
export function faceRule(face, data) {
  const parts = [
    `font-family:${cssString(face.family)}`,
    `src:url(${cssString(data)})${face.format ? ` format(${cssString(cssToken(face.format))})` : ''}`,
    `font-weight:${cssToken(face.weight) || '400'}`,
    `font-style:${cssToken(face.style) || 'normal'}`,
  ]
  if (face.stretch) parts.push(`font-stretch:${cssToken(face.stretch)}`)
  if (face.unicodeRange) parts.push(`unicode-range:${cssToken(face.unicodeRange)}`)
  return `@font-face{${parts.join(';')}}`
}

/** The SVG with a <style> of these rules as its first child (after the opening <svg …> tag). */
export function withStyle(svg, css) {
  if (!css) return svg
  const open = /<svg\b[^>]*>/i.exec(svg)
  if (!open) return svg
  // CDATA keeps the data addresses as they are; "]]>" cannot occur in base64 or in the rules.
  const block = `<defs data-export-fonts=""><style type="text/css"><![CDATA[${css}]]></style></defs>`
  const at = open.index + open[0].length
  return svg.slice(0, at) + block + svg.slice(at)
}

/**
 * The SVG with the page's faces it uses written into it as data addresses, so it draws in them wherever
 * it is opened (an <img>, another app). Faces that cannot be read are left out: those words fall back.
 */
export async function embedFonts(svg, { doc = globalThis.document, fetcher = globalThis.fetch?.bind(globalThis), faces } = {}) {
  if (typeof svg !== 'string' || !svg || !fetcher) return svg
  if (svg.includes('data-export-fonts=')) return svg
  const wanted = facesFor(svg, faces ?? pageFontFaces(doc)).slice(0, FONT_LIMITS.faces)
  if (!wanted.length) return svg
  const rules = []
  let total = 0
  const read = await Promise.all(wanted.map((face) => readFace(face, fetcher)))
  wanted.forEach((face, i) => {
    const data = read[i]
    if (!data || total + data.length > FONT_LIMITS.bytes * 1.4) return
    total += data.length
    rules.push(faceRule(face, data))
  })
  return withStyle(svg, rules.join('\n'))
}

// ─── The picture ───────────────────────────────────────────────────────────────────────────────────

const VIEWBOX = /viewBox="(-?[\d.eE+-]+)[\s,]+(-?[\d.eE+-]+)[\s,]+([\d.eE+-]+)[\s,]+([\d.eE+-]+)"/

/**
 * Fill a drawing with a slate's background color, as the canvas shows it. A pen leaves out a color it can't read, as the
 * canvas does, but a new pen is black and an empty canvas is white: so white comes first.
 */
export function fillGround(ink, color, width, height) {
  ink.fillStyle = '#ffffff'
  if (color) ink.fillStyle = color
  ink.fillRect(0, 0, width, height)
}

/**
 * Draw an SVG (with its faces in it) as a PNG, the way the engine's Slate.png does: sized by the SVG's
 * viewBox times `scale`, on the slate's background colour unless `alpha`. Resolves with a data URL,
 * its base64 (`base64`), or a Blob (`asBinary`; `jpeg`: a JPEG one, for a large printed page); an empty one
 * when it cannot be drawn.
 */
export async function drawPng(svg, { scale = 2, background = '#ffffff', alpha = false, base64 = false, asBinary = false, jpeg = false, fallback } = {}) {
  const empty = asBinary ? new Blob() : ''
  if (typeof svg !== 'string' || !svg) return empty
  const box = VIEWBOX.exec(svg)
  const baseW = box ? Number(box[3]) : fallback?.width
  const baseH = box ? Number(box[4]) : fallback?.height
  if (!(baseW > 0 && baseH > 0)) return empty
  const width = baseW * scale
  const height = baseH * scale
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ink = canvas.getContext('2d')
  if (!ink) return empty
  if (!alpha) fillGround(ink, background, width, height)
  const url = URL.createObjectURL(new Blob([await repeatedGrain(svg, scale)], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    await new Promise((resolve, reject) => {
      img.onload = resolve
      img.onerror = reject
      img.src = url
    })
    // A face written into the SVG is read before the picture says it has loaded; decode() waits for
    // the drawing itself where the browser offers it.
    await img.decode?.().catch(() => {})
    ink.drawImage(img, 0, 0, width, height)
  } catch {
    return empty
  } finally {
    URL.revokeObjectURL(url)
  }
  // (never one that is see-through: the background was filled in above)
  const repeats = !alpha && !jpeg && hasGrain(svg) ? grainSide(scale) : 0
  const packed = repeats ? await packedPng(canvas, repeats).catch(() => null) : null
  if (packed && !asBinary) {
    const address = await blobToDataUrl(packed)
    if (address) return base64 ? address.split(',')[1] : address
  }
  if (asBinary) return packed || (await new Promise((resolve) => (jpeg ? canvas.toBlob(resolve, 'image/jpeg', 0.95) : canvas.toBlob(resolve, 'image/png')))) || empty
  const dataUrl = canvas.toDataURL('image/png')
  return base64 ? dataUrl.split(',')[1] : dataUrl
}

/** () → what load() finds, kept once found. One that failed (a dropped connection) is tried again the next time. */
export function onceFound(load) {
  let found = null
  return () => {
    found ??= Promise.resolve().then(load).catch(() => null).then((value) => {
      if (!value) found = null
      return value ?? null
    })
    return found
  }
}
/** The engine's inlinePictures: it is in ExportModule, not among the engine's own names. */
export const loadInlinePictures = onceFound(() => import('slateboxjs').then((m) => m.ExportModule?.inlinePictures))

/**
 * The photos of one export (exportPictures.mjs): hand the same one to every page of it, with pages: true, so each photo is
 * fetched once; .missing is how many could not be read (missingPicturesWords says it). wait: { signal, onWait }, for a
 * person who sees how far it is and can cancel it.
 */
export const slatePictures = ({ pages = false, wait = null } = {}) => createPictures({ inline: loadInlinePictures, pages, wait })

/** An SVG the slate's engine drew, with its photos written into it, large enough for `scale` pixels per slate unit. */
export const withPictures = (svg, slate, { frame, scale = 2, pictures = slatePictures() } = {}) =>
  pictures.write(svg, { sizes: pictureSizes(engineOf(slate), frame), scale })

/** What the export dialog says when the engine's export modes cannot be fetched: never a plain drawing in their place. */
export const EXPORT_MODES_MISSING = 'This export could not load what it needs to finish the file (check the connection), so nothing was saved. Try again, or reload the page.'
const inMode = (opts) => Boolean(opts?.a11y) || (typeof opts?.mode === 'string' && opts.mode !== 'canvas')
const engineModes = () => import('slateboxjs').then((m) => m.loadExportModes)
/**
 * A file in a mode (portable, design tools, an a11y title) is finished by the engine's export modes, a file of their own
 * (slateboxjs exportModes): they are waited for before it is drawn, so a file is never the plain drawing without notice.
 * Where they cannot be fetched this throws EXPORT_MODES_MISSING (error.reason), which the dialog says; asked again, it
 * fetches them again. load: the engine's loadExportModes (a test's stand-in).
 */
export async function exportModesReady(opts, { load = engineModes } = {}) {
  if (!inMode(opts)) return
  try {
    const wait = await load()
    if (typeof wait === 'function') await wait()
  } catch {
    throw Object.assign(new Error(EXPORT_MODES_MISSING), { reason: EXPORT_MODES_MISSING })
  }
}

/**
 * The slate as SVG text, its faces in it (Download SVG, its hosted link). Same options as the engine's
 * Slate.svg; the canvas is copied at once (forExport), the faces are added after. For design tools
 * (mode 'designTools') the faces are named and never written in: designSvg.mjs, loaded when asked for.
 * picked: opts.nodes are the notes a person picked, not a page's or a step's own list. wait: slatePictures's, for design tools: only there are photos read.
 */
export async function slateSvg(slate, { wait = null, ...opts } = {}, { doc, fetcher, picked, behind = false } = {}) {
  await exportModesReady(opts)
  if (opts?.mode === 'designTools') return (await (await import('./designSvg.mjs')).designSvg(slate, { ...opts, wait })).svg
  const engine = engineOf(slate)
  const drawn = forExport(() => engine.svg(opts), { slate: engine, picked, nodes: notesOnly(opts), shown: { clear: opts?.noBackground, behind } })
  const svg = plainXml((typeof drawn === 'string' ? drawn : drawn?.svg) || '')
  if (!svg) return ''
  return embedFonts(withoutOriginals(svg), { doc, fetcher })
}

/**
 * The slate as a PNG, in its own faces and without the live overlays: Slate.png's options
 * (scale, base64, asBinary, jpeg, alpha, frame, nodes, noBackground, backgroundOnly; and ownLines, see notesOnly), `lines: false` for a
 * picture without the slate's lines, `without`: the ids of notes it leaves out, and result (a data URL,
 * its base64, or a Blob; empty when it cannot be drawn), and the same callback, which also hears { missing }: how many
 * photos could not be read. pictures: slatePictures(), when this is one page of several; wait: slatePictures's, when it is
 * the only one. picked: as in slateSvg. Returns a promise, which fails only when it was canceled.
 * maxBytes: a file larger than this is drawn again with fewer pixels until it is not, and the callback hears smaller:
 * { width, height, bytes, full }, its size and how many bytes it would have been. onDrawing(svg): hears the drawing the
 * picture is made of, its faces and photos in it (a PDF's words are read from it: components/design/pageWords.mjs).
 */
export async function slatePng(slate, options = {}, callback, { pictures, picked, onDrawing } = {}) {
  // (taken apart here: with { wait, ...opts } among the parameters, Meteor's compiler lost the callback after it)
  const { lines = true, wait = null, without = null, ...opts } = options
  pictures ??= slatePictures({ wait })
  const engine = engineOf(slate), shown = { clear: opts.noBackground, png: !opts.alpha }
  // Where no picture can be drawn here (no page: a test's stand-in engine, a worker), the engine's own.
  if (typeof document === 'undefined' || typeof engine?.svg !== 'function') return forExport(() => engine.png(opts, callback), { slate: engine, picked, lines, nodes: notesOnly(opts), without, shown })
  await exportModesReady(opts)
  const empty = opts.asBinary ? new Blob() : ''
  let result = empty
  const fewer = {}
  try {
    // A PNG is sized by its viewBox and scale, never by a printed size (Slate.png's rule).
    const drawn = forExport(() => engine.svg({ ...opts, size: undefined }), { slate: engine, picked, lines, nodes: notesOnly(opts), without, shown })
    // (a browser draws nothing at all from an SVG with one character XML forbids)
    let svg = plainXml((typeof drawn === 'string' ? drawn : drawn?.svg) || '')
    if (svg) {
      svg = await embedFonts(svg)
      svg = await withPictures(svg, engine, { frame: opts.frame, scale: opts.scale || 2, pictures })
      onDrawing?.(svg)
      let fallback
      try { fallback = engine.canvas?.viewbox?.() } catch { fallback = undefined }
      const draw = (scale) => drawPng(svg, {
        scale,
        background: engine.options?.containerStyle?.backgroundColor || '#ffffff',
        alpha: Boolean(opts.alpha),
        base64: Boolean(opts.base64),
        asBinary: Boolean(opts.asBinary),
        jpeg: Boolean(opts.jpeg),
        fallback,
      })
      const bytesOf = (made) => (opts.asBinary ? made.size : Math.floor((made.length * 3) / 4))
      let scale = opts.scale || 2
      result = await draw(scale)
      const full = bytesOf(result)
      const [width, height] = VIEWBOX.exec(svg)?.slice(3).map(Number) ?? [0, 0]
      for (let tries = 0; tries < 5 && bytesOf(result) > (opts.maxBytes ?? Infinity); tries += 1) {
        scale = scaleWithin(scale, bytesOf(result), opts.maxBytes)
        result = await draw(scale)
        fewer.smaller = { width: Math.floor(width * scale), height: Math.floor(height * scale), bytes: bytesOf(result), full }
      }
    }
  } catch (error) {
    if (error?.canceled) throw error
    result = empty
  }
  callback?.(result, { missing: pictures.missing, ...fewer })
  return result
}

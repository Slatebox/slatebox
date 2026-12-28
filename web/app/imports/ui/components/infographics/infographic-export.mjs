// What every infographic export reads from the slate, in one pure module the browser (Export,
// the picker) and the server (infographics.export, Send to Canva) share
// (docs/infographics-contract.md §7):
//   frameOf: the artboard: the section groups' bounds as the slate is now (an infographic is an ordinary slate: a
//     section moved or a note added on the page is in it), else an older record's frame box or frame note.
//   usedFontsOf: every face the infographic draws and the characters it draws in each, after text
//     transforms: what the server subsets (server/infographics/export.mjs subsetFonts). The engine's
//     own fontsUsed does the same once it ships; until then nothing here imports a new engine name.
//   a11yOf: the picture's title and description: the key message and every number with its source.
//   artworkSvgOf: an artwork note's markup as a standalone SVG at the note's size, its color tokens
//     painted in (the PPTX writer's svgBlip and its PNG fallback).
//   exportNameOf / CANVA_LABELS: file names and the words the menu uses.
// Pure: no Meteor, no engine import.
import { notePos } from 'slateboxjs/operations'
import { FRAME_PRESETS, LEGACY_RECORD_VERSION, SLATE_KEY, RECORD_VERSION } from '../../../api/common/infographics/contract.mjs'

/** What the menu and the Canva hand-off call each target. "as a graphic" is never called editable. */
export const CANVA_LABELS = Object.freeze({
  design: 'Send to Canva',
  graphic: 'Send to Canva as a graphic',
})
export const EXPORT_LABELS = Object.freeze({
  svg: 'SVG',
  'svg-design': 'SVG for design tools',
  png: 'PNG',
  pptx: 'PowerPoint (editable)',
})

const finite = (n) => typeof n === 'number' && Number.isFinite(n)
const validBox = (b) => b && finite(b.x) && finite(b.y) && finite(b.width) && finite(b.height) && b.width > 0 && b.height > 0

/**
 * What an export reads of a slate's infographic: its v2 provenance as { v, content, look, provenance } (the content's
 * title, key message and facts), or an older v1 record as it is (copies made before native slates, until migrated);
 * null for any other slate.
 */
export function recordOf(slate) {
  const record = slate?.options?.[SLATE_KEY]
  if (record?.v === RECORD_VERSION && record.provenance && typeof record.provenance === 'object') {
    return { v: RECORD_VERSION, content: record.provenance.content || null, look: record.provenance.look || {}, provenance: record.provenance }
  }
  return record && record.v === LEGACY_RECORD_VERSION ? record : null
}

const noteOptions = (slate) => (Array.isArray(slate?.nodes) ? slate.nodes : []).map((n) => n?.options).filter(Boolean)
const boxOf = (o) => ({ ...notePos(o, 0), width: Number(o.width) || 0, height: Number(o.height) || 0 })

const meets = (a, b) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
const union = (boxes) => {
  const list = boxes.filter(validBox)
  if (!list.length) return null
  const x = Math.min(...list.map((b) => b.x))
  const y = Math.min(...list.map((b) => b.y))
  return { x, y, width: Math.max(...list.map((b) => b.x + b.width)) - x, height: Math.max(...list.map((b) => b.y + b.height)) - y }
}
const onPage = (o) => Boolean(o.groupId || o.sbPart?.section || o.sbRole === 'backdrop' || o.sbPart?.slot === 'backdrop')

/**
 * The artboard, in canvas units. A native infographic slate: the bounds of its section groups and backdrop as they
 * are now, grown to take in any note that reaches onto them (a note the person added on the page). An older slate:
 * its record's frame box; else its frame note's box; else the frame note by role. Else null (the whole slate).
 */
export function frameOf(slate) {
  const all = noteOptions(slate)
  const page = all.filter(onPage)
  // a slate before native slates keeps its locked frame note: its record's artboard below
  const bounds = union(page.map(boxOf))
  if (bounds && !all.some((o) => o.locked && o.sbRole === 'frame')) {
    return all.filter((o) => !onPage(o) && validBox(boxOf(o))).reduce((box, o) => (meets(boxOf(o), box) ? union([box, boxOf(o)]) : box), bounds)
  }
  const record = recordOf(slate)
  const box = record?.frame?.box
  if (validBox(box)) return { ...box }
  // The compiler's record (compile.mjs) keeps the box as { x, y, w, h }.
  const wh = box && { x: box.x, y: box.y, width: box.w, height: box.h }
  if (validBox(wh)) return wh
  const notes = noteOptions(slate)
  const byId = record?.frame?.noteId ? notes.find((o) => String(o.id) === String(record.frame.noteId)) : null
  const frameNote = byId || notes.find((o) => o.sbRole === 'frame')
  if (frameNote) {
    const box = boxOf(frameNote)
    if (validBox(box)) return box
  }
  return null
}

/** How many infographics the slate holds: an export's picture has them all (frameOf). */
export const pagesOf = (slate) => noteOptions(slate).filter((o) => o.sbPart?.slot === 'backdrop').length
/** What a file is named after: the infographic, or the slate when it holds several. */
export const exportTitleOf = (slate, record = recordOf(slate)) => (pagesOf(slate) > 1 ? null : record?.content?.title) || slate?.options?.name

/** The frame preset's size for a preset id (portrait when unknown). */
export const presetSize = (preset) => FRAME_PRESETS[preset] || FRAME_PRESETS.portrait


/** The notes drawn inside the frame (all notes when there is no frame). */
export function notesInFrame(slate, frame = frameOf(slate)) {
  return noteOptions(slate).filter((o) => !frame || meets(boxOf(o), frame))
}

const plainFamily = (family) => String(family || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '')
const weightOf = (o) => (o.fontWeight === 'bold' ? 700 : o.fontWeight === undefined || o.fontWeight === null || o.fontWeight === 'normal' ? 400 : Math.min(900, Math.max(100, Math.round((Number(o.fontWeight) || 400) / 100) * 100)))

/** The words as drawn, after the note's text transform (what a font subset needs). */
export function drawnText(text, transform) {
  const words = String(text ?? '')
  if (transform === 'uppercase') return words.toUpperCase()
  if (transform === 'lowercase') return words.toLowerCase()
  if (transform === 'capitalize') return words.replace(/(^|[\s\-–—/(“"'])(\p{L})/gu, (m, lead, ch) => lead + ch.toUpperCase())
  return words
}

/**
 * Every face the frame draws: [{ family, weight, style, characters }] (the engine's UsedFont),
 * sorted, characters sorted and unique. A face with no characters is left out.
 */
export function usedFontsOf(slate, frame = frameOf(slate)) {
  const faces = new Map()
  for (const o of notesInFrame(slate, frame)) {
    if (o.svgContent || o.image) continue
    const text = drawnText(o.text, o.textTransform).replace(/\s+/g, '')
    if (!text) continue
    const family = plainFamily(o.fontFamily)
    if (!family) continue
    const weight = weightOf(o)
    const style = o.fontStyle === 'italic' ? 'italic' : 'normal'
    const key = `${family}\n${weight}\n${style}`
    const face = faces.get(key) || { family, weight, style, characters: new Set() }
    for (const ch of text) face.characters.add(ch)
    faces.set(key, face)
  }
  return [...faces.values()]
    .map((face) => ({ family: face.family, weight: face.weight, style: face.style, characters: [...face.characters].sort().join('') }))
    .sort((a, b) => a.family.localeCompare(b.family) || a.weight - b.weight || a.style.localeCompare(b.style))
}

const sourceWords = (source) => {
  if (!source || source.kind === 'none') return 'no source (approved by the author)'
  if (source.kind === 'computed') return `computed: ${source.method || 'from other facts'}`
  return [source.title, source.ref].filter(Boolean).join(', ') || source.kind
}

/**
 * The picture's accessible title and description (the engine's ExportA11y): the title, the key
 * message, then every fact on the sheet with its source, as plain sentences.
 */
export function a11yOf(record, { lang } = {}) {
  const content = record?.content
  if (!content) return null
  const lines = []
  if (content.subtitle) lines.push(String(content.subtitle))
  if (content.keyMessage) lines.push(String(content.keyMessage))
  for (const fact of Array.isArray(content.facts) ? content.facts : []) {
    if (!fact?.display || !fact?.text) continue
    lines.push(`${fact.text}: ${fact.display} (source: ${sourceWords(fact.source)}).`)
  }
  return { title: String(content.title || 'Infographic'), desc: lines.join(' '), lang: lang || content.lang || 'en-US' }
}

/** Facts not yet good to print: unsourced and not approved (the picker flags them; exports say so). */
export function unapprovedFacts(record) {
  return (record?.content?.facts || []).filter((fact) => fact?.status === 'unsourced' && fact.approved !== true)
}

const escAttr = (value) => String(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// The colors the canvas paints a token with (slateboxjs core/ArtworkDraw.ts): hex, rgb(), hsl() or a color word.
const TOKEN_COLOR = /^(#[0-9a-f]{3,8}|(rgb|rgba|hsl|hsla)\([\d\s.,%+-]{1,60}\)|[a-z]{3,30})$/i

/** Paints an artwork's token slots: data-sb-token-fill|stroke|stop="name" gets fill, stroke or stop-color from tokens. A missing token keeps the markup's own color. */
export function applyArtworkTokens(svg, tokens = {}) {
  const map = Object.fromEntries(Object.entries(tokens || {}).filter(([, v]) => typeof v === 'string' && TOKEN_COLOR.test(v.trim())).map(([name, v]) => [name, v.trim()]))
  if (!Object.keys(map).length) return String(svg || '')
  return String(svg || '').replace(/<([A-Za-z][\w:-]*)(\s[^<>]*?)?(\/?)>/g, (tag, name, attrs = '', close) => {
    if (!attrs || !/data-sb-token-/.test(attrs)) return tag
    let out = attrs
    for (const [slot, attr] of [['fill', 'fill'], ['stroke', 'stroke'], ['stop', 'stop-color']]) {
      const m = out.match(new RegExp(`\\sdata-sb-token-${slot}="([^"]*)"`))
      const color = m && map[m[1]]
      if (!color) continue
      const own = new RegExp(`\\s${attr}="[^"]*"`)
      out = own.test(out) ? out.replace(own, ` ${attr}="${escAttr(color)}"`) : `${out} ${attr}="${escAttr(color)}"`
    }
    return `<${name}${out}${close}>`
  })
}

const ALIGNS = new Set(['xMinYMin', 'xMidYMin', 'xMaxYMin', 'xMinYMid', 'xMidYMid', 'xMaxYMid', 'xMinYMax', 'xMidYMax', 'xMaxYMax'])

/**
 * An artwork note as a standalone SVG document the note's size: its stored (already sanitized)
 * markup, tokens painted, fitted by its fit and align. null for a note with no artwork.
 */
export function artworkSvgOf(o) {
  const markup = typeof o?.svgContent === 'string' ? o.svgContent.trim() : ''
  if (!markup.startsWith('<svg')) return null
  const art = o.artwork && typeof o.artwork === 'object' ? o.artwork : {}
  const width = Math.max(1, Math.round(Number(o.width) || 100))
  const height = Math.max(1, Math.round(Number(o.height) || 100))
  const fit = art.fit === 'none' ? 'none' : art.fit === 'slice' ? 'slice' : 'meet'
  const align = ALIGNS.has(art.align) ? art.align : 'xMidYMid'
  const aspect = fit === 'none' ? 'none' : `${align} ${fit}`
  const box = Array.isArray(art.viewBox) && art.viewBox.length === 4 && art.viewBox.every(finite) ? art.viewBox.join(' ') : null
  let svg = applyArtworkTokens(markup, art.tokens)
  // The root takes the note's size and the fit; its own width, height and preserveAspectRatio give way.
  svg = svg.replace(/^<svg\b([^>]*)>/, (m, attrs) => {
    let a = attrs.replace(/\s(width|height|preserveAspectRatio|x|y)="[^"]*"/g, '')
    if (box) a = a.replace(/\sviewBox="[^"]*"/, '') + ` viewBox="${box}"`
    if (!/\sxmlns="/.test(a)) a = ` xmlns="http://www.w3.org/2000/svg"${a}`
    return `<svg${a} width="${width}" height="${height}" preserveAspectRatio="${aspect}">`
  })
  return svg
}

/** A file name for an infographic export: the slate's name, else "infographic", and the format's extension. */
export function exportNameOf(name, format, scale = null) {
  const base = String(name || 'infographic').normalize('NFKD').replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'infographic'
  const ext = format === 'svg-design' ? 'svg' : format
  const suffix = format === 'svg-design' ? '-design' : format === 'png' && Number.isInteger(scale) && scale > 1 ? `-${scale}x` : ''
  return `${base}${suffix}.${ext}`
}

// PowerPoint (.pptx, and a design exported as PowerPoint: Canva, Google Slides, Keynote): every slide
// a frame, side by side in the deck's order, holding what it drew where it drew it (EMU as px at 96 per
// inch): text boxes and shapes as notes with their words and colors (a theme color read from the deck's
// theme), connectors joined at both ends as lines with their arrows and dashes, groups unpacked where
// they sit, tables as one note of their rows, and pictures (the slide's background picture too) as
// photo notes (pictures.mjs: PNG, JPEG, GIF or WebP; an SVG's PNG copy where the file has one). A
// placeholder with no place of its own takes its layout's (or master's). A chart, video or other object
// is left out and named. A slide that holds only one picture covering it says so in warnings: the tool
// that wrote it flattened that page. Pure: bytes in, the model graph.mjs draws.
import { parseXml, elements, first, descendants, textOf, localName } from '../xml.mjs'
import { readZip, ZipError } from '../zip.mjs'
import { checkCounts, cleanText, color, refuse } from '../common.mjs'
import { checkTime, IMPORT_BUDGET } from '../budget.mjs'
import { pictureTaker } from '../pictures.mjs'

const EMU = 9525 // per px at 96 px an inch
const GAP = 160 // between two slides' frames

export const sniffPptx = (names) => names.includes('ppt/presentation.xml')

const PRESETS = {
  rect: 'rectangle', snip1Rect: 'rectangle', flowChartProcess: 'rectangle', flowChartAlternateProcess: 'roundedrectangle',
  roundRect: 'roundedrectangle', round1Rect: 'roundedrectangle', round2SameRect: 'roundedrectangle', flowChartTerminator: 'roundedrectangle',
  ellipse: 'ellipse', flowChartConnector: 'circle', donut: 'circle', diamond: 'diamond', flowChartDecision: 'diamond',
  hexagon: 'hexagon', flowChartPreparation: 'hexagon', parallelogram: 'parallelogram', flowChartInputOutput: 'parallelogram',
  trapezoid: 'trapezium', flowChartManualOperation: 'trapezium', triangle: 'triangle', rtTriangle: 'triangle',
  star4: 'star', star5: 'star', star6: 'star', star7: 'star', star8: 'star', star10: 'star', star12: 'star', star16: 'star', star24: 'star', star32: 'star',
  rightArrow: 'rarrow', notchedRightArrow: 'rarrow', homePlate: 'rarrow', chevron: 'rarrow',
}
// Preset shapes that are lines, not boxes: never a note (a line on a slate joins two notes).
const LINE_PRESETS = new Set(['line', 'straightConnector1', 'bentConnector2', 'bentConnector3', 'bentConnector4', 'bentConnector5', 'curvedConnector2', 'curvedConnector3', 'curvedConnector4', 'curvedConnector5'])
const ARROWS = new Set(['triangle', 'arrow', 'stealth', 'diamond', 'oval'])

const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback)

/** A part's relationships: id → { target (resolved part name), external }. */
function relsOf(parts, read, part) {
  const at = part.lastIndexOf('/')
  const rels = `${part.slice(0, at)}/_rels/${part.slice(at + 1)}.rels`
  const out = new Map()
  if (!parts.has(rels)) return out
  for (const rel of descendants(parseXml(read(rels)), 'Relationship')) {
    const external = rel.attrs.TargetMode === 'External'
    const resolved = []
    const target = String(rel.attrs.Target || '')
    for (const step of (target.startsWith('/') ? target.slice(1) : `${part.slice(0, at)}/${target}`).split('/')) {
      if (step === '..') resolved.pop()
      else if (step && step !== '.') resolved.push(step)
    }
    out.set(rel.attrs.Id, { target: resolved.join('/'), type: String(rel.attrs.Type || ''), external })
  }
  return out
}

/** The theme's colors by name (dk1, lt1, accent1 ...), with the names a slide uses for them (tx1, bg1 ...). */
function themeColors(parts, read, masterPart) {
  const scheme = {}
  const rels = masterPart ? relsOf(parts, read, masterPart) : new Map()
  const themePart = [...rels.values()].find((r) => /\/theme$/.test(r.type) && parts.has(r.target))?.target || [...parts.keys()].find((n) => /^ppt\/theme\/theme\d+\.xml$/.test(n))
  if (!themePart || !parts.has(themePart)) return scheme
  const clr = descendants(parseXml(read(themePart)), 'clrScheme')[0]
  for (const slot of elements(clr)) {
    const value = first(slot, 'srgbClr')?.attrs.val || first(slot, 'sysClr')?.attrs.lastClr
    if (value) scheme[localName(slot.name)] = color(`#${value}`)
  }
  Object.assign(scheme, { tx1: scheme.dk1, bg1: scheme.lt1, tx2: scheme.dk2, bg2: scheme.lt2 })
  return scheme
}

// A color element's own value (srgbClr, schemeClr, sysClr, prstClr), lightened or darkened as it says.
function colorOf(holder, scheme) {
  if (!holder) return undefined
  if (first(holder, 'noFill')) return null
  const fill = first(holder, 'solidFill') || holder
  for (const el of elements(fill)) {
    const kind = localName(el.name)
    let hex
    if (kind === 'srgbClr') hex = color(`#${el.attrs.val}`)
    else if (kind === 'schemeClr') hex = scheme[el.attrs.val]
    else if (kind === 'sysClr') hex = color(`#${el.attrs.lastClr || ''}`)
    else if (kind === 'prstClr') hex = color(el.attrs.val)
    else continue
    if (!hex) return undefined
    return adjust(hex, el)
  }
  return undefined
}

function adjust(hex, el) {
  const mod = (name) => { const v = first(el, name)?.attrs.val; return v === undefined ? null : num(v) / 100000 }
  const lumMod = mod('lumMod')
  const lumOff = mod('lumOff')
  const tint = mod('tint')
  const shade = mod('shade')
  if (lumMod === null && lumOff === null && tint === null && shade === null) return hex
  let [r, g, b] = [1, 3, 5].map((k) => Number.parseInt(hex.slice(k, k + 2), 16))
  const each = (fn) => { [r, g, b] = [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(fn(v))))) }
  if (lumMod !== null || lumOff !== null) each((v) => v * (lumMod ?? 1) + 255 * (lumOff ?? 0))
  if (tint !== null) each((v) => 255 - (255 - v) * tint)
  if (shade !== null) each((v) => v * shade)
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

// A shape's words: its paragraphs a line each, runs joined, a line break as one.
function wordsOf(txBody) {
  if (!txBody) return ''
  const lines = []
  for (const p of elements(txBody, 'p')) {
    let line = ''
    for (const piece of elements(p)) {
      const kind = localName(piece.name)
      if (kind === 'r' || kind === 'fld') line += textOf(first(piece, 't') || { children: [] })
      else if (kind === 'br') line += '\n'
    }
    lines.push(line)
  }
  return cleanText(lines.join('\n'))
}

// The first run's color in a text body (its words' color), else the shape style's font color.
function textColor(txBody, style, scheme) {
  for (const r of descendants(txBody, 'rPr')) {
    const c = colorOf(r, scheme)
    if (c) return c
  }
  return colorOf(first(style, 'fontRef'), scheme) || undefined
}

// Placeholders by type and index, from a layout or master: their place (a slide's placeholder may name none). Each
// index, each type and the first title is the first placeholder in the part that has it.
const NO_PLACEHOLDERS = Object.freeze({ byIdx: new Map(), byType: new Map(), title: null })
function placeholdersOf(xml) {
  const out = { byIdx: new Map(), byType: new Map(), title: null }
  for (const sp of descendants(parseXml(xml), 'sp')) {
    const ph = descendants(first(sp, 'nvSpPr'), 'ph')[0]
    const xfrm = first(first(sp, 'spPr'), 'xfrm')
    if (!ph || !xfrm) continue
    const p = { type: ph.attrs.type || 'body', idx: ph.attrs.idx, xfrm }
    if (p.idx !== undefined && !out.byIdx.has(p.idx)) out.byIdx.set(p.idx, p)
    if (!out.byType.has(p.type)) out.byType.set(p.type, p)
    if (!out.title && TITLES.has(p.type)) out.title = p
  }
  return out
}
const TITLES = new Set(['title', 'ctrTitle'])
function placeholderXfrm(ph, lists) {
  const type = ph.attrs.type || 'body'
  for (const list of lists) {
    const found = (ph.attrs.idx !== undefined && list.byIdx.get(ph.attrs.idx))
      || (TITLES.has(type) ? list.title : list.byType.get(type))
    if (found) return found.xfrm
  }
  return null
}

/** A box from an xfrm, through the groups it sits in (each maps its children's space onto its own). */
function boxOf(xfrm, transforms) {
  const off = first(xfrm, 'off')
  const ext = first(xfrm, 'ext')
  if (!off || !ext) return null
  let x = num(off.attrs.x)
  let y = num(off.attrs.y)
  let w = num(ext.attrs.cx)
  let h = num(ext.attrs.cy)
  for (let k = transforms.length - 1; k >= 0; k -= 1) {
    const t = transforms[k]
    x = t.x + (x - t.chX) * t.sx
    y = t.y + (y - t.chY) * t.sy
    w *= t.sx
    h *= t.sy
  }
  return { x: x / EMU, y: y / EMU, width: w / EMU, height: h / EMU }
}

function groupTransform(grpSp) {
  const xfrm = first(first(grpSp, 'grpSpPr'), 'xfrm')
  if (!xfrm) return { x: 0, y: 0, chX: 0, chY: 0, sx: 1, sy: 1 }
  const off = first(xfrm, 'off')?.attrs || {}
  const ext = first(xfrm, 'ext')?.attrs || {}
  const chOff = first(xfrm, 'chOff')?.attrs || off
  const chExt = first(xfrm, 'chExt')?.attrs || ext
  const ratio = (a, b) => (num(b) > 0 ? num(a) / num(b) : 1)
  return { x: num(off.x), y: num(off.y), chX: num(chOff.x), chY: num(chOff.y), sx: ratio(ext.cx, chExt.cx), sy: ratio(ext.cy, chExt.cy) }
}

function readSlide({ xml, index, media, scheme, layouts, size, pictures, warnings }) {
  const slide = parseXml(xml)
  const cSld = first(slide, 'cSld')
  const tree = first(cSld, 'spTree')
  const notes = []
  const connectors = []
  const left = { charts: 0, media: 0, other: 0, lines: 0 }
  let title = ''
  const pageKey = (id) => `s${index}:${id}`
  const picture = (blip) => {
    const rel = blip ? media(blip.attrs['r:embed']) : null
    if (blip?.attrs['r:link'] && !rel) return pictures.leaveOut('linkLocal')
    return rel ? pictures.take({ part: rel }) : pictures.leaveOut('missing')
  }
  // The slide's own background picture: a photo note the size of the slide, behind everything.
  const bgBlip = descendants(first(cSld, 'bg'), 'blip')[0]
  if (bgBlip) {
    const taken = picture(bgBlip)
    if (!taken.missing) notes.push({ key: pageKey('bg'), picture: taken, text: '', x: 0, y: 0, width: size.width, height: size.height, background: true })
  }
  const walk = (parent, transforms) => {
    for (const el of elements(parent)) {
      checkTime()
      const kind = localName(el.name)
      if (kind === 'grpSp') {
        walk(el, [...transforms, groupTransform(el)])
        continue
      }
      if (kind === 'AlternateContent') {
        // A newer object with an older stand-in: the stand-in (Fallback) is what this reader knows.
        const fallback = first(el, 'Fallback')
        if (fallback) walk(fallback, transforms)
        continue
      }
      const nv = elements(el).find((child) => /^nv/.test(localName(child.name)))
      const cNvPr = first(nv, 'cNvPr')
      const id = cNvPr?.attrs.id ?? `${kind}${notes.length}`
      if (cNvPr?.attrs.hidden === '1') continue
      if (kind === 'cxnSp') {
        const locks = first(nv, 'cNvCxnSpPr')
        const ln = first(first(el, 'spPr'), 'ln')
        connectors.push({
          from: first(locks, 'stCxn')?.attrs.id,
          to: first(locks, 'endCxn')?.attrs.id,
          startArrow: ARROWS.has(first(ln, 'headEnd')?.attrs.type),
          endArrow: ARROWS.has(first(ln, 'tailEnd')?.attrs.type),
          dashed: /dash/i.test(first(ln, 'prstDash')?.attrs.val || ''),
          dotted: /^(dot|sysDot)$/.test(first(ln, 'prstDash')?.attrs.val || ''),
        })
        continue
      }
      if (kind === 'graphicFrame') {
        const box = boxOf(first(el, 'xfrm'), transforms)
        const data = descendants(el, 'graphicData')[0]
        const table = descendants(data, 'tbl')[0]
        if (table && box) {
          const rows = elements(table, 'tr').map((tr) => elements(tr, 'tc').map((tc) => wordsOf(first(tc, 'txBody')).replace(/\n/g, ' ')).join(' | '))
          const text = cleanText(rows.join('\n'))
          if (text) notes.push({ key: pageKey(id), text, shape: 'rectangle', ...box, fill: '#ffffff', stroke: '#c7ccd1' })
        } else if (/chart/.test(data?.attrs.uri || '')) left.charts += 1
        else left.other += 1
        continue
      }
      if (kind === 'pic') {
        const box = boxOf(first(first(el, 'spPr'), 'xfrm'), transforms)
        if (descendants(nv, 'videoFile').length || descendants(nv, 'audioFile').length) {
          left.media += 1
          continue
        }
        if (!box || box.width <= 0 || box.height <= 0) continue
        const taken = picture(descendants(first(el, 'blipFill'), 'blip')[0])
        if (!taken.missing) notes.push({ key: pageKey(id), picture: taken, text: '', ...box })
        continue
      }
      if (kind !== 'sp') continue
      const spPr = first(el, 'spPr')
      const ph = descendants(nv, 'ph')[0]
      const xfrm = first(spPr, 'xfrm') || (ph ? placeholderXfrm(ph, layouts) : null)
      const box = boxOf(xfrm, transforms)
      const prst = first(spPr, 'prstGeom')?.attrs.prst
      if (LINE_PRESETS.has(prst)) {
        left.lines += 1
        continue
      }
      if (!box || box.width <= 0 || box.height <= 0) continue
      const words = wordsOf(first(el, 'txBody'))
      if (ph && TITLES.has(ph.attrs.type) && words && !title) title = words.split('\n')[0]
      // A shape filled with a picture is that picture.
      const blip = descendants(first(spPr, 'blipFill'), 'blip')[0]
      if (blip && !words) {
        const taken = picture(blip)
        if (!taken.missing) notes.push({ key: pageKey(id), picture: taken, text: '', ...box })
        continue
      }
      const style = first(el, 'style')
      const own = colorOf(spPr, scheme)
      const styled = num(first(style, 'fillRef')?.attrs.idx) > 0 ? colorOf(first(style, 'fillRef'), scheme) : undefined
      const fill = own === null ? undefined : own || styled
      const ln = first(spPr, 'ln')
      const lineOwn = ln ? colorOf(ln, scheme) : undefined
      const stroke = lineOwn === null ? undefined : lineOwn || (num(first(style, 'lnRef')?.attrs.idx) > 0 ? colorOf(first(style, 'lnRef'), scheme) : undefined)
      const words1 = words
      if (!words1 && !fill && !stroke) continue
      const textOnly = !fill && !stroke
      const shape = PRESETS[prst] || 'rectangle'
      notes.push({
        key: pageKey(id),
        text: words1,
        shape: shape === 'ellipse' && Math.abs(box.width - box.height) < 1 ? 'circle' : shape,
        ...box,
        ...(textOnly ? { textOnly: true } : { fill: fill || '#ffffff', ...(stroke ? { stroke } : { noBorder: true }) }),
        color: textColor(first(el, 'txBody'), style, scheme),
      })
    }
  }
  walk(tree, [])
  const ids = new Set(notes.map((n) => n.key))
  const lines = []
  for (const c of connectors) {
    const from = c.from !== undefined ? pageKey(c.from) : null
    const to = c.to !== undefined ? pageKey(c.to) : null
    if (!from || !to || !ids.has(from) || !ids.has(to)) {
      left.lines += 1
      continue
    }
    lines.push({ from, to, startArrow: c.startArrow, endArrow: c.endArrow, dashed: c.dashed, dotted: c.dotted })
  }
  if (left.charts) warnings.charts += left.charts
  if (left.media) warnings.media += left.media
  if (left.other) warnings.other += left.other
  if (left.lines) warnings.lines += left.lines
  return { notes, lines, title }
}

// The deck's slides in order (presentation.xml's list and its rels), each with its layout's and master's placeholders.
function slideList(parts, read) {
  const rels = relsOf(parts, read, 'ppt/presentation.xml')
  const presentation = parseXml(read('ppt/presentation.xml'))
  const sldSz = first(presentation, 'sldSz')
  const size = { width: num(sldSz?.attrs.cx, 9144000) / EMU, height: num(sldSz?.attrs.cy, 6858000) / EMU }
  const listed = []
  for (const sldId of elements(first(presentation, 'sldIdLst'), 'sldId')) {
    if (sldId.attrs.show === '0') continue
    const rel = rels.get(sldId.attrs['r:id'])
    if (rel && !rel.external && parts.has(rel.target)) listed.push(rel.target)
  }
  if (!listed.length) {
    listed.push(...[...parts.keys()].filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(/(?<!\d)(\d+)\.xml$/.exec(a)[1]) - Number(/(?<!\d)(\d+)\.xml$/.exec(b)[1])))
  }
  return { size, slides: listed }
}

/** A slide's media by relationship id (parts under ppt/media/ only), and its layout and master parts. */
function slideParts(parts, read, slidePart) {
  const rels = relsOf(parts, read, slidePart)
  const media = (relId) => {
    const rel = relId ? rels.get(relId) : null
    return rel && !rel.external && rel.target.startsWith('ppt/media/') && parts.has(rel.target) ? parts.get(rel.target) : null
  }
  const layout = [...rels.values()].find((r) => /\/slideLayout$/.test(r.type) && parts.has(r.target))?.target || null
  const master = layout ? [...relsOf(parts, read, layout).values()].find((r) => /\/slideMaster$/.test(r.type) && parts.has(r.target))?.target || null : null
  return { media, layout, master }
}

export function parsePptx(buffer) {
  let parts
  try {
    parts = readZip(buffer)
  } catch (error) {
    refuse(error instanceof ZipError ? `This is not a PowerPoint file: ${error.message}` : 'This is not a PowerPoint file.')
  }
  const read = (name) => {
    try {
      return parts.get(name)().toString('utf8')
    } catch (error) {
      if (error?.name === 'DiagramImportError') throw error
      return refuse(`A part of the PowerPoint file could not be read (${name}).`)
    }
  }
  if (!parts.has('ppt/presentation.xml')) refuse('This is not a PowerPoint presentation (.pptx).', 'diagram_unsupported')
  const { size, slides } = slideList(parts, read)
  if (!slides.length) refuse('The PowerPoint file holds no slides.', 'diagram_empty')
  if (slides.length > IMPORT_BUDGET.pages) refuse(`The PowerPoint file has ${slides.length} slides; Slatebox imports up to ${IMPORT_BUDGET.pages}. Split it into smaller files.`, 'diagram_too_large')
  const pictures = pictureTaker()
  const counts = { charts: 0, media: 0, other: 0, lines: 0 }
  const placeholderCache = new Map()
  const placeholders = (part) => {
    if (!part) return NO_PLACEHOLDERS
    if (!placeholderCache.has(part)) placeholderCache.set(part, placeholdersOf(read(part)))
    return placeholderCache.get(part)
  }
  let scheme = null
  const notes = []
  const lines = []
  const pages = []
  slides.forEach((slidePart, index) => {
    checkTime()
    const { media, layout, master } = slideParts(parts, read, slidePart)
    if (!scheme) scheme = themeColors(parts, read, master)
    const page = readSlide({ xml: read(slidePart), index, media, scheme, layouts: [placeholders(layout), placeholders(master)], size, pictures, warnings: counts })
    const offsetX = index * (size.width + GAP)
    const frameKey = `slide:${index}`
    const name = page.title ? `${index + 1}. ${page.title}`.slice(0, 200) : `Page ${index + 1}`
    notes.push({ key: frameKey, text: name, shape: 'rectangle', x: offsetX, y: 0, width: size.width, height: size.height, frame: true })
    // Kept inside the slide: a shape hanging off its edge is moved back in (a frame holds what sits in it).
    for (const note of page.notes) {
      const width = Math.min(note.width, size.width)
      const height = Math.min(note.height, size.height)
      notes.push({ ...note, x: offsetX + Math.max(0, Math.min(note.x, size.width - width)), y: Math.max(0, Math.min(note.y, size.height - height)), width, height })
    }
    lines.push(...page.lines)
    const own = page.notes.filter((n) => !n.background)
    const onlyPicture = own.length === 1 && own[0].picture && !own[0].picture.missing && own[0].width * own[0].height >= 0.8 * size.width * size.height
    pages.push({ page: index + 1, title: page.title || null, notes: own.filter((n) => !n.picture).length, pictures: page.notes.filter((n) => n.picture).length, lines: page.lines.length, pictureOnly: Boolean(onlyPicture || (!own.length && page.notes.length)) })
    checkCounts(notes.length, lines.length)
  })
  const warnings = []
  const flat = pages.filter((p) => p.pictureOnly).map((p) => p.page)
  if (flat.length) warnings.push(`${flat.length === 1 ? `Page ${flat[0]} came` : `Pages ${flat.join(', ')} came`} in as a picture: the file holds ${flat.length === 1 ? 'that page' : 'those pages'} as one picture, with no text or shapes to edit.`)
  const empty = pages.filter((p) => !p.notes && !p.pictures).map((p) => p.page)
  if (empty.length) warnings.push(`${empty.length === 1 ? `Page ${empty[0]} is` : `Pages ${empty.join(', ')} are`} empty here: nothing on ${empty.length === 1 ? 'it' : 'them'} could be brought in.`)
  if (counts.charts) warnings.push(`${plural(counts.charts, 'chart')} left out: Slatebox does not read PowerPoint charts. Bring ${counts.charts === 1 ? 'it' : 'them'} in as a picture.`)
  if (counts.media) warnings.push(`${plural(counts.media, 'video or sound', 'videos or sounds')} left out.`)
  if (counts.other) warnings.push(`${plural(counts.other, 'embedded object')} left out: Slatebox reads text, shapes, lines, tables and pictures.`)
  if (counts.lines) warnings.push(`${plural(counts.lines, 'line')} not joining two shapes ${counts.lines === 1 ? 'is' : 'are'} left out: a line on a slate joins two notes.`)
  warnings.push(...pictures.warnings())
  return { type: 'graph', title: pages[0]?.title || null, notes, lines, warnings, positioned: true, pages }
}

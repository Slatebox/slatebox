// A published presentation's share picture (corpus audit 2026-12-08: no presentation had one, so a link to a deck in a
// chat, a post or Hacker News showed no card): GET /library/<slug>/og.png, 1200 by 630, the og:image of its page
// (item-meta.mjs). The route is the courses' (course-og.mjs mountCourseRoutes): a course's picture first, then an
// infographic's, then a presentation's.
//
// The picture is the deck itself wherever there is one: Slatebox's own decks carry a still of their first step as it
// plays, with the title band laid over it (presentation-stills.mjs: captured by scripts/presentation-og-capture.mjs and
// kept in private/library-og/, served only while the deck's source is the one it was captured from). Any other deck (a
// person's, a copy of one of ours, or one changed since its still) shows its first step drawn here with its words
// (deck-link-picture.mjs), over a strip with its name. One that cannot be drawn in time gets a cover: its slate's own
// background, the shapes its first step shows drawn as they sit, and the title band. Words are drawn as paths in the app's own faces
// (course-og.mjs textPath), so the PNG renderer needs no font. Kept once per published version.
import { notePos } from 'slateboxjs/operations'
import { stickyOutlineOf } from '../../imports/api/common/sticky-shape.mjs'
import { createHash } from 'node:crypto'
import { contentForReader } from './content-for-reader.mjs'
import { deckLinkPicture } from './deck-link-picture.mjs'
import { OG_SIZE, firstLetters, loadFaces, measure, pictureDrawer, pictureKeeper, textPath, wrapTitle } from '../learn/course-og.mjs'
import { plainXmlText } from '../../imports/api/common/plain-xml.mjs'

export const PRESENTATION_OG = Object.freeze({ width: OG_SIZE.width, height: OG_SIZE.height, left: 64, band: 214 })

const HEX = /^#[0-9a-f]{6}$/i
const hex = (value, fallback) => (typeof value === 'string' && HEX.test(value.trim()) ? value.trim() : fallback)
/** What Slatebox's own decks say under their title (the word mark beside it already names the author). */
export const BUILTIN_LINE = 'Free presentation · play it, or copy it and make it yours'
// An outline longer than this is drawn as its box (a detailed drawing has a few thousand letters).
const LONGEST_OUTLINE = 200_000
const PLAIN_SHAPES = new Set(['rectangle', 'roundedrectangle', 'ellipse', 'circle', ''])

/** How bright a color is (0 black, 1 white): to keep the drawn cover's words readable. */
function lightness(color) {
  const c = hex(color, '#000000')
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Points along an SVG arc (its endpoint parameterization turned to center form, SVG 1.1 F.6.5), for its box. */
function arcPoints(x1, y1, rx, ry, rotation, large, sweep, x2, y2, count = 16) {
  rx = Math.abs(rx); ry = Math.abs(ry)
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return []
  const phi = (rotation * Math.PI) / 180
  const cos = Math.cos(phi); const sin = Math.sin(phi)
  const dx = (x1 - x2) / 2; const dy = (y1 - y2) / 2
  const x1p = cos * dx + sin * dy; const y1p = -sin * dx + cos * dy
  const scale = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry)
  if (scale > 1) { rx *= Math.sqrt(scale); ry *= Math.sqrt(scale) }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den))
  const cxp = (k * rx * y1p) / ry; const cyp = (-k * ry * x1p) / rx
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2; const cy = sin * cxp + cos * cyp + (y1 + y2) / 2
  const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)
  const t1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry)
  let dt = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry)
  if (!sweep && dt > 0) dt -= 2 * Math.PI
  if (sweep && dt < 0) dt += 2 * Math.PI
  const out = []
  for (let i = 1; i < count; i++) {
    const t = t1 + (dt * i) / count
    out.push([cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos])
  }
  return out
}

/**
 * The box a path's points sit in ({ x, y, width, height }), read from its commands (absolute and relative; an arc by points
 * along it). Null for a path that cannot be read.
 */
export function pathBox(d) {
  const tokens = String(d || '').match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g)
  if (!tokens?.length) return null
  // the box so far (a published path may have hundreds of thousands of points: each is looked at once)
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  let readable = true
  const seen = (px, py) => {
    if (!Number.isFinite(px) || !Number.isFinite(py)) readable = false
    if (px < x0) x0 = px
    if (px > x1) x1 = px
    if (py < y0) y0 = py
    if (py > y1) y1 = py
  }
  let x = 0
  let y = 0
  let startX = 0
  let startY = 0
  let cmd = null
  let i = 0
  const num = () => Number(tokens[i++])
  const isNum = () => i < tokens.length && !/^[a-zA-Z]$/.test(tokens[i])
  const at = (nx, ny) => { x = nx; y = ny; seen(x, y) }
  while (readable && i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) cmd = tokens[i++]
    if (!cmd) return null
    const rel = cmd === cmd.toLowerCase()
    const base = (v, o) => (rel ? o + v : v)
    switch (cmd.toUpperCase()) {
      case 'Z': x = startX; y = startY; cmd = null; continue
      case 'M': case 'L': case 'T': {
        if (!isNum()) return null
        const nx = base(num(), x); const ny = base(num(), y)
        at(nx, ny)
        if (cmd.toUpperCase() === 'M') { startX = x; startY = y; cmd = rel ? 'l' : 'L' }
        break
      }
      case 'H': at(base(num(), x), y); break
      case 'V': at(x, base(num(), y)); break
      case 'C': { const ox = x; const oy = y; seen(base(num(), ox), base(num(), oy)); seen(base(num(), ox), base(num(), oy)); at(base(num(), ox), base(num(), oy)); break }
      case 'S': case 'Q': { const ox = x; const oy = y; seen(base(num(), ox), base(num(), oy)); at(base(num(), ox), base(num(), oy)); break }
      case 'A': {
        const ox = x; const oy = y
        const rx = num(); const ry = num(); const rot = num(); const large = num(); const sweep = num()
        const nx = base(num(), ox); const ny = base(num(), oy)
        for (const [px, py] of arcPoints(ox, oy, rx, ry, rot, large, sweep, nx, ny)) seen(px, py)
        at(nx, ny)
        break
      }
      default: return null
    }
  }
  if (!readable || x0 === Infinity) return null
  return { x: x0, y: y0, width: Math.max(1e-6, x1 - x0), height: Math.max(1e-6, y1 - y0) }
}

/** The notes a step shows (its framed notes and the ones it lights), as stored on the slate; of a step that names none, the slate's first. */
function stepNodes(content, step) {
  const ids = new Set([...(step?.nodeIds || []), ...(Array.isArray(step?.lit) ? step.lit : [])].map(String))
  const nodes = content?.slate?.nodes || []
  return ids.size ? nodes.filter((node) => ids.has(String(node?.options?.id))) : nodes.slice(0, 12)
}

/** Whether a color is seen at a glance on a background. */
const standsOut = (fill, opacity, background) => Math.abs(lightness(fill) - lightness(background)) * opacity >= 0.2

/** What a step draws on the cover: its custom outlines and filled cards, in their own places. */
function drawnShapes(nodes, background) {
  const shapes = []
  for (const node of nodes) {
    const o = node?.options || {}
    const box = { ...notePos(o), width: Number(o.width), height: Number(o.height) }
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite) || box.width <= 0 || box.height <= 0) continue
    const fill = hex(o.backgroundColor, null)
    const opacity = Number.isFinite(Number(o.opacity)) ? Math.max(0, Math.min(1, Number(o.opacity))) : 1
    if (!fill || opacity < 0.05 || fill.toLowerCase() === background.toLowerCase()) continue
    const path = stickyOutlineOf(o, box.width, box.height) ?? (typeof o.vectorPath === 'string' && o.vectorPath.length <= LONGEST_OUTLINE && !PLAIN_SHAPES.has(o.vectorPath.toLowerCase()) ? o.vectorPath : null)
    shapes.push({ d: path && pathBox(path) ? path : null, round: /rounded/i.test(String(o.shapeHint || o.shape || '')), ellipse: /ellipse|circle/i.test(String(o.shapeHint || o.shape || '')), box, fill, opacity })
    if (shapes.length >= 24) break
  }
  return shapes
}

/**
 * What the picture says and shows: → { title, kicker, line, background, accent, shapes: [{ d, box, fill, opacity }] }
 * from a published presentation and its content. shapes: the drawn shapes of the first step that has any (custom outlines
 * and filled cards) in their own places, for the drawn cover.
 */
export function presentationCard(item, content) {
  const steps = content?.deck?.deck?.steps?.length || content?.deck?.viewpoints?.length || item?.preview?.steps || 0
  const options = content?.slate?.options || {}
  const background = hex(options.containerStyle?.backgroundColor, '#14161c')
  // (one that opens on words alone, as those told in 3D do, or on a drawing hardly darker or lighter than its background
  // shows the first step whose drawing stands out; where none does, the first with something drawn)
  const all = content?.deck?.deck?.steps?.length ? content.deck.deck.steps : content?.deck?.viewpoints || []
  let shapes = []
  for (const step of all.length ? all : [null]) {
    const drawn = drawnShapes(stepNodes(content, step), background)
    if (!shapes.length) shapes = drawn
    if (drawn.some(({ fill, opacity }) => standsOut(fill, opacity, background))) { shapes = drawn; break }
  }
  const accent = shapes.map((s) => s.fill).find((fill) => Math.abs(lightness(fill) - lightness(background)) > 0.3) || '#ffd166'
  const author = item?.origin === 'builtin' ? 'Slatebox' : firstLetters(item?.authorName, 60) || 'a Slatebox user'
  return {
    title: firstLetters(item?.title || options.name || 'Presentation', 200),
    kicker: steps ? `PRESENTATION · ${steps} ${steps === 1 ? 'STEP' : 'STEPS'}` : 'PRESENTATION',
    line: item?.origin === 'builtin' ? BUILTIN_LINE : `by ${author} · play it free, or copy it and make it yours`,
    background, accent, shapes,
  }
}

const esc = (value) => plainXmlText(value).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/**
 * The title band (the lower part of the picture): kicker, title and line on a dark fade. Transparent above it. slim: no
 * title (a still whose first step is the deck's own title card says it already).
 */
export function titleBandSvg(card, { faces = {}, accent = card.accent, slim = false } = {}) {
  const { width: W, height: H, left: LEFT } = PRESENTATION_OG
  const title = slim ? { size: 0, lines: [] } : wrapTitle(faces.display, card.title, { sizes: [56, 48, 42], width: W - 2 * LEFT, most: 2 })
  const lineHeight = Math.round(title.size * 1.08)
  const lineY = H - 40
  const lastTitleY = lineY - 44
  const firstTitleY = lastTitleY - (title.lines.length - 1) * lineHeight
  const kickerY = slim ? lineY - 44 : firstTitleY - title.size - 6
  const top = Math.max(0, kickerY - 70)
  const kick = readableAccent(accent)
  return `<defs><linearGradient id="po-band" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05060a" stop-opacity="0"/><stop offset="0.38" stop-color="#05060a" stop-opacity="0.78"/><stop offset="1" stop-color="#05060a" stop-opacity="0.94"/></linearGradient></defs>`
    + `<rect x="0" y="${top}" width="${W}" height="${H - top}" fill="url(#po-band)"/>`
    + `<rect x="${LEFT}" y="${kickerY - 16}" width="36" height="6" rx="3" fill="${kick}"/>`
    + textPath(faces.mono, { text: card.kicker, x: LEFT + 50, y: kickerY - 6, size: 20, fill: kick, tracking: 2.2, family: 'monospace', weight: 700 })
    + title.lines.map((line, i) => textPath(faces.display, { text: line, x: LEFT, y: Math.round(firstTitleY + i * lineHeight), size: title.size, fill: '#ffffff', family: 'Georgia, serif', weight: 800 })).join('')
    + textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: lineY, size: 24, fill: '#ffffff', family: 'sans-serif', weight: 800 })
    + textPath(faces.text, { text: card.line, x: LEFT + measure(faces.strong, 'Slatebox ', 24) + 6, y: lineY, size: 20, fill: '#c9ccd6', family: 'sans-serif', weight: 600 })
}

/** An accent bright enough to read on the dark band. */
function readableAccent(color) {
  return lightness(color) >= 0.45 ? hex(color, '#ffd166') : '#ffd166'
}

/** The band alone as an SVG document (laid over a still when it is captured: scripts/presentation-og-capture.mjs). */
export function stillBandDocument(card, { faces = {}, slim = false } = {}) {
  const { width: W, height: H } = PRESENTATION_OG
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${titleBandSvg(card, { faces, slim })}</svg>`
}

/** One drawn shape in the art box (its outline scaled into its own place). */
function shapeSvg(shape, map) {
  const x = map.x(shape.box.x)
  const y = map.y(shape.box.y)
  const w = shape.box.width * map.k
  const h = shape.box.height * map.k
  const op = shape.opacity < 1 ? ` fill-opacity="${shape.opacity}"` : ''
  if (shape.d) {
    const b = pathBox(shape.d)
    return `<svg x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" viewBox="${b.x} ${b.y} ${b.width} ${b.height}" preserveAspectRatio="none"><path d="${esc(shape.d)}" fill="${shape.fill}"${op}/></svg>`
  }
  if (shape.ellipse) return `<ellipse cx="${(x + w / 2).toFixed(1)}" cy="${(y + h / 2).toFixed(1)}" rx="${(w / 2).toFixed(1)}" ry="${(h / 2).toFixed(1)}" fill="${shape.fill}"${op}/>`
  const r = shape.round ? Math.min(w, h) * 0.12 : 0
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="${r.toFixed(1)}" fill="${shape.fill}"${op}/>`
}

/** The drawn cover as an SVG document (1200 by 630): the deck's background, the shapes of its first step that has any, the title band. */
export function presentationOgSvg(card, { faces = {} } = {}) {
  const { width: W, height: H } = PRESENTATION_OG
  let art = ''
  if (card.shapes.length) {
    const x0 = Math.min(...card.shapes.map((s) => s.box.x))
    const y0 = Math.min(...card.shapes.map((s) => s.box.y))
    const x1 = Math.max(...card.shapes.map((s) => s.box.x + s.box.width))
    const y1 = Math.max(...card.shapes.map((s) => s.box.y + s.box.height))
    // the art fills the picture above the band, centered, as large as it fits
    const room = { x: 48, y: 32, w: W - 96, h: H - PRESENTATION_OG.band - 40 }
    const k = Math.min(room.w / Math.max(1, x1 - x0), room.h / Math.max(1, y1 - y0))
    const offX = room.x + (room.w - (x1 - x0) * k) / 2
    const offY = room.y + (room.h - (y1 - y0) * k) / 2
    const map = { k, x: (v) => offX + (v - x0) * k, y: (v) => offY + (v - y0) * k }
    art = card.shapes.map((shape) => shapeSvg(shape, map)).join('')
  }
  const glow = lightness(card.background) < 0.5 ? '#ffffff' : '#000000'
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<defs><radialGradient id="po-glow" cx="0.5" cy="0.36" r="0.7"><stop offset="0" stop-color="${glow}" stop-opacity="0.10"/><stop offset="1" stop-color="${glow}" stop-opacity="0"/></radialGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="${card.background}"/><rect width="${W}" height="${H}" fill="url(#po-glow)"/>`
    + art
    + titleBandSvg(card, { faces })
    + '</svg>'
}

/**
 * items, versions: the library's collections (raw). render(svg) → PNG bytes. still(item) → the PNG bytes of a fresh
 * captured still of Slatebox's own deck, band included (presentation-stills.mjs), or null. faces: course-og.mjs
 * loadFaces() (loaded on the first picture when not given). keep: pictures kept.
 * → { picture(slug) → { png, etag } | null }
 */
export function createPresentationOg({ items, versions, render, still = async () => null, faces = null, keep = 120, now = Date.now }) {
  let loaded = faces
  const kept = pictureKeeper({ keep, now })
  const draw = pictureDrawer({ render, keep })
  return {
    async picture(slug) {
      const item = await items.findOne({ slug, kind: 'presentation', status: 'published' }, { projection: { _id: 1, slug: 1, publishedVersion: 1, pinnedVersion: 1, title: 1, authorName: 1, origin: 1, preview: 1 } })
      const n = item?.pinnedVersion || item?.publishedVersion
      if (!n) return null
      const key = `${item._id}:${n}:${item.title}:${item.authorName || ''}`
      return kept(key, async () => {
        const captured = item.origin === 'builtin' ? await still(item) : null
        let out
        if (captured) {
          out = { png: captured, etag: `"po-${createHash('sha256').update(captured).digest('hex').slice(0, 24)}"` }
        } else {
          const version = await versions.findOne({ itemId: item._id, n }, { projection: { 'content.deck.slateJSON': 0, 'content.deck.svg': 0 } })
          const content = contentForReader(version?.content)
          if (!content?.slate) return null
          loaded ||= loadFaces()
          const step = await deckLinkPicture(content, item, loaded), card = presentationCard(item, content)
          const cover = (shapes) => presentationOgSvg({ ...card, shapes }, { faces: loaded })
          // (what stands in has no drawing of a person's in it: boxes where their outlines are)
          const plain = (step || card.shapes.some((shape) => shape.d)) && (() => cover(card.shapes.map((shape) => ({ ...shape, d: null }))))
          const { svg, png } = await draw(key, () => step || cover(card.shapes), plain)
          out = { png, etag: `"po-${createHash('sha256').update(svg).digest('hex').slice(0, 24)}"` }
        }
        return out
      })
    },
  }
}

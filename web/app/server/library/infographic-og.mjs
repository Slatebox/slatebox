// A published infographic's share picture (owner 2026-12-06: /infographics, public and searchable): GET
// /library/<slug>/og.png, 1200 by 630, the og:image of its page (item-meta.mjs infographicHead) and the picture a link
// to it shows in a chat, a post or a search result. The route is the courses' (course-og.mjs mountCourseRoutes): a
// course's picture first, then an infographic's.
//
// The actual pinned page stands beside the title: a built-in layered poster's from its parts, any other (a person's, a copy
// of ours) drawn as an export draws it. One that cannot be drawn in time has its theme and hero scene there. Text is drawn as paths so the PNG renderer needs no fonts. Cache once per published version.
import { createHash } from 'node:crypto'
import { contentForReader } from './content-for-reader.mjs'
import { pageAtRight } from './link-card.mjs'
import { pictureForLink } from './slate-og.mjs'
import { sanitizeArtwork } from 'slateboxjs/operations'
import { recordView } from '../../imports/api/common/infographics/model.mjs'
import { autoHero, readableOn } from '../../imports/api/common/infographics/compile.mjs'
import { themeById } from '../../imports/api/common/infographics/themes.mjs'
import { vectorDrawing } from '../../imports/api/common/infographics/components/chrome.mjs'
import { EXPLAINERS } from '../../imports/api/common/infographics/kit/explainers.mjs'
import { SCENES, findScenes, paintTokens } from '../../imports/api/common/infographics/kit/index.mjs'
import { sceneTokens } from '../../imports/api/common/learn/course-script.mjs'
import { publicSources } from '../../imports/api/common/infographics/public-sources.mjs'
import { OG_SIZE, firstLetters, loadFaces, measure, pictureDrawer, pictureKeeper, textPath, wrapTitle } from '../learn/course-og.mjs'

export const INFOGRAPHIC_OG = Object.freeze({ width: OG_SIZE.width, height: OG_SIZE.height, left: 72 })

const HEX = /^#[0-9a-f]{6}$/i
const hex = (value, fallback) => (typeof value === 'string' && HEX.test(value.trim()) ? value.trim() : fallback)
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`

/** The cover's palette from the record's theme (bg, bg2, ink, muted, accent, accent2: the courses' palette keys). */
export function ogPalette(record) {
  const theme = themeById(record?.styleId) || themeById('editorial')
  const c = theme.colors
  const stops = theme.background?.gradient?.stops || []
  const bg = hex(stops[0]?.color, hex(theme.background?.color, c.paper))
  return {
    bg,
    bg2: hex(stops[stops.length - 1]?.color, bg),
    ink: hex(c.ink, '#111111'),
    muted: hex(c.inkMuted, c.ink),
    accent: hex(c.anchor === c.ink ? c.accents?.[0] : c.anchor, c.accents?.[0] || '#3355cc'),
    accent2: hex(c.accents?.[1], c.accents?.[0] || '#3355cc'),
  }
}

/** The scene the cover paints: the hero section's (or the one its concept picks), else the one the content's words pick, else the road ahead. */
export function ogScene(content) {
  const hero = (content?.sections || []).find((section) => section?.kind === 'hero')
  const id = hero?.data?.sceneId || (hero?.data?.concept && findScenes(hero.data.concept, 1)[0]) || autoHero(content)?.data?.sceneId
  return Object.hasOwn(EXPLAINERS, id) || Object.hasOwn(SCENES, id) ? id : 'road-ahead'
}

/** What the cover says: → { title, kicker, scene, palette, line } from a published item and its slate. */
export function ogCard(item, slate) {
  // the slate's provenance (v2), or a v1 record on a version still pinned from before native slates
  const record = recordView(slate)
  if (!record) return null
  const content = record.content || {}
  const custom = content.sections?.find(s => s?.kind === 'hero')?.data?.svg
  const sources = publicSources(slate?.options?.infographic).length
  const author = item.origin === 'builtin' ? 'Slatebox' : firstLetters(item.authorName, 60) || 'a Slatebox user'
  return {
    title: firstLetters(item.title || content.title || 'Infographic', 200),
    kicker: firstLetters(content.kicker || 'Infographic', 80).toUpperCase(),
    scene: ogScene(content),
    ...(custom && { custom }),
    ...(item.origin === 'builtin' && content.sections?.some(s => s.kind === 'hero' && s.data?.pieces) && slate?.nodes?.some(n => n.options?.sbPart?.slot === 'key')
      ? { plate: slate.nodes.map(n => n.options) } : {}),
    palette: ogPalette(record),
    line: [sources ? plural(sources, 'source') + ' cited' : null, `by ${author}`].filter(Boolean).join(' · '),
  }
}

function sceneIn(id, palette, box, art) {
  if (art) {
    return '<rect x="675" y="124" width="500" height="382" rx="24" fill="' + (art.bg || '#fff9eb') + '"/>' +
      art.svg.replace(/^<svg\b([^>]*)>/, (_, attrs) => '<svg' + attrs.replace(/\s(?:x|y|width|height|preserveAspectRatio)="[^"]*"/g, '') +
        ' x="689" y="136" width="472" height="358" preserveAspectRatio="xMidYMid meet">')
  }
  const painted = paintTokens(SCENES[id].svg, sceneTokens(palette)).replace(/<title>[\s\S]*?<\/title>/, '')
  return painted.replace(/^<svg\b([^>]*)>/, (_m, attrs) => `<svg${attrs.replace(/\s(?:x|y|width|height|preserveAspectRatio)="[^"]*"/g, '')} x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="xMidYMid slice">`)
}

// Use the published page itself, including its inscriptions. A new
// deployment must not paint today's illustration on an older pinned item.
function plateIn(nodes, faces) {
  if (!nodes) return ''
  const art = nodes.filter(o => o?.sbPart?.slot === 'art').map(o => {
    const clean = sanitizeArtwork(o.svgContent || '')
    if (!clean.ok || ![o.xPos, o.yPos].every(Number.isFinite)) return ''
    return `<g transform="translate(${o.xPos} ${o.yPos})">${clean.svg.slice(clean.svg.indexOf('>') + 1, -6)}</g>`
  }).join('')
  if (!art) return ''
  const bg = hex(nodes.find(o => o?.sbPart?.slot === 'backdrop')?.backgroundColor, '#fff9eb')
  const labels = nodes.filter(o => o?.text && o.sbPart?.slot === 'key').map(o => {
    const fonts = o.fontWeight >= 600 ? faces.strong : faces.text
    const w = o.width - 14
    const size = Math.min(o.fontSize, w / measure(fonts, o.text, 1))
    const space = w - measure(fonts, o.text, size)
    const x = o.xPos + 7 + (o.textXAlign === 'middle' ? space / 2 : o.textXAlign === 'right' ? space : 0)
    return textPath(fonts, { text: o.text, x, y: o.yPos + 7 + o.fontSize * 0.89, size, fill: hex(o.foregroundColor, '#12263a') })
  }).join('')
  return `<g transform="translate(696 44) scale(.445)"><rect width="1080" height="1214" fill="${bg}"/>${art}${labels}</g>`
}

const PAGE_BOX = Object.freeze({ x: 696, y: 44, width: 480, height: 540 })
/** The slate's own page for the cover's right side, an SVG fragment; null when it cannot be drawn in time. */
export async function infographicPage(slate, options) {
  if (!slate?.nodes?.length) return null
  try {
    const read = await pictureForLink(slate, options), seen = read.picture.nodes.filter((n) => n.w > 0 && n.h > 0)
    if (!seen.length) return null
    const x = Math.min(...seen.map((n) => n.x)), y = Math.min(...seen.map((n) => n.y))
    const whole = { x, y, width: Math.max(...seen.map((n) => n.x + n.w)) - x, height: Math.max(...seen.map((n) => n.y + n.h)) - y }
    const { part } = pageAtRight('', whole, PAGE_BOX), frame = { ...whole, height: part ?? whole.height }
    return pageAtRight(await read.svg(frame, { width: PAGE_BOX.width, height: Math.round((PAGE_BOX.width * frame.height) / frame.width) }), whole, PAGE_BOX).svg
  } catch {
    return null
  }
}

/** The cover as an SVG document (1200 by 630). Pure given faces (course-og.mjs loadFaces). page: infographicPage's. */
export function infographicOgSvg(card, { faces = {}, page = null } = {}) {
  const { width: W, height: H, left: LEFT } = INFOGRAPHIC_OG
  const p = card.palette
  const under = [p.bg, p.bg2]
  const ink = readableOn(under, [p.ink, '#ffffff', '#111111'])
  const muted = readableOn(under, [p.muted, ink])
  const accent = readableOn(under, [p.accent, p.accent2, ink], 3)
  const title = wrapTitle(faces.display, card.title, { sizes: [72, 62, 54], width: 600, most: 3 })
  const lineHeight = Math.round(title.size * 1.06)
  const titleTop = 190 + title.size * 0.2
  // Validate again on this output path, including for imported or older records.
  const art = (card.custom && vectorDrawing({ svg: card.custom })) || vectorDrawing({ sceneId: card.scene })
  const plate = plateIn(card.plate, faces) || page
  const titleSvg = title.lines.map((line, i) => textPath(faces.display, { text: line, x: LEFT, y: Math.round(titleTop + i * lineHeight), size: title.size, fill: ink, family: 'Georgia, serif', weight: 800 })).join('')
  const lineY = Math.round(titleTop + (title.lines.length - 1) * lineHeight + 64)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<defs><linearGradient id="ig-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.bg}"/><stop offset="1" stop-color="${p.bg2}"/></linearGradient>`
    + `<linearGradient id="ig-fade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.46" stop-color="${p.bg}" stop-opacity="1"/><stop offset="0.6" stop-color="${p.bg}" stop-opacity="0"/></linearGradient></defs>`
    + `<rect width="${W}" height="${H}" fill="url(#ig-bg)"/>`
    + (plate || sceneIn(card.scene, p, { x: 500, y: 0, w: 700, h: H }, art))
    + (plate || art ? '' : `<rect width="${W}" height="${H}" fill="url(#ig-fade)"/>`)
    + `<rect x="${LEFT}" y="92" width="44" height="6" rx="3" fill="${accent}"/>`
    + textPath(faces.mono, { text: card.kicker, x: LEFT + 60, y: 102, size: 22, fill: accent, tracking: 2.5, family: 'monospace', weight: 700 })
    + titleSvg
    + textPath(faces.text, { text: card.line, x: LEFT, y: lineY, size: 28, fill: muted, family: 'sans-serif', weight: 600 })
    + textPath(faces.strong, { text: 'Slatebox', x: LEFT, y: 566, size: 30, fill: ink, family: 'sans-serif', weight: 800 })
    + textPath(faces.text, { text: 'Free infographic · copy and edit it', x: LEFT + measure(faces.strong, 'Slatebox ', 30) + 6, y: 566, size: 24, fill: muted, family: 'sans-serif', weight: 600 })
    + '</svg>'
}

/**
 * items, versions: the library's collections (raw). render(svg) → PNG bytes. on() → whether the library holds
 * infographics here. faces: course-og.mjs loadFaces() (loaded on the first picture when not given). keep: pictures kept.
 * → { picture(slug) → { png, etag } | null }
 */
export function createInfographicOg({ items, versions, render, on = () => true, faces = null, keep = 120, now = Date.now }) {
  let loaded = faces
  const kept = pictureKeeper({ keep, now })
  const draw = pictureDrawer({ render, keep })
  return {
    async picture(slug) {
      if (!on()) return null
      // an infographic slate (the infographic format), drawn from the version it is pinned at (what the posters show)
      const item = await items.findOne({ slug, format: 'infographic', status: 'published' }, { projection: { _id: 1, publishedVersion: 1, pinnedVersion: 1, title: 1, authorName: 1, origin: 1 } })
      const n = item?.pinnedVersion || item?.publishedVersion
      if (!n) return null
      const key = `${item._id}:${n}:${item.title}:${item.authorName || ''}`
      return kept(key, async () => {
        const version = await versions.findOne({ itemId: item._id, n }, { projection: { 'content.kind': 1, 'content.slate': 1, 'content.workshop': 1 } })
        const slate = contentForReader(version?.content)?.slate, card = ogCard(item, slate)
        if (!card) return null
        const { custom, ...ours } = card // (custom: the person's own drawing, else our scene)
        const page = card.plate ? null : await infographicPage(slate)
        const svgOf = (one, shown) => infographicOgSvg(one, { faces: (loaded ||= loadFaces()), page: shown })
        const { svg, png } = await draw(key, () => svgOf(card, page), (custom || page) && (() => svgOf(ours, null)))
        const out = { png, etag: `"ig-${createHash('sha256').update(svg).digest('hex').slice(0, 24)}"` }
        return out
      })
    },
  }
}

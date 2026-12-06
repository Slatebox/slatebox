// A published infographic's share picture (owner 2026-12-06: /infographics, public and searchable): GET
// /library/<slug>/og.png, 1200 by 630, the og:image of its page (item-meta.mjs infographicHead) and the picture a link
// to it shows in a chat, a post or a search result. The route is the courses' (course-og.mjs mountCourseRoutes): a
// course's picture first, then an infographic's.
//
// It is the infographic itself, whole, on its own background: the published version's frame drawn by the server's
// slate drawing (the export's svg path: every note's box, shape, colors and words as outlines; artwork is the
// browser's), set in the middle of a 1200 by 630 page. Drawn SVG to PNG once per published version and kept.
import { createHash } from 'node:crypto'
import { readRecord } from '../../imports/api/common/infographics/model.mjs'
import { frameOf } from '../../imports/ui/components/infographics/infographic-export.mjs'

export const INFOGRAPHIC_OG = Object.freeze({ width: 1200, height: 630, margin: 28 })

const HEX = /^#[0-9a-f]{3,8}$/i
const n = (value) => Math.round(value * 10) / 10

/** The page's background: the slate's own, else a warm paper. */
export function ogBackground(slate) {
  const color = slate?.options?.containerStyle?.backgroundColor
  return typeof color === 'string' && HEX.test(color.trim()) ? color.trim() : '#f6f3ec'
}

/**
 * The share picture's SVG: `inner` (one <svg …>…</svg> of the frame, slateSvg's) placed whole, centered, as large as
 * fits, on the background. `frame` { width, height } its size. → svg text
 */
export function ogPage(inner, frame, background) {
  const { width: W, height: H, margin } = INFOGRAPHIC_OG
  const w = Math.max(1, Number(frame?.width) || 1)
  const h = Math.max(1, Number(frame?.height) || 1)
  const scale = Math.min((W - 2 * margin) / w, (H - 2 * margin) / h)
  const dw = w * scale
  const dh = h * scale
  const x = (W - dw) / 2
  const y = (H - dh) / 2
  const placed = String(inner).trim().replace(/^<svg([^>]*)>/, (_m, attrs) =>
    `<svg${attrs.replace(/\s(?:width|height|x|y)="[^"]*"/g, '')} x="${n(x)}" y="${n(y)}" width="${n(dw)}" height="${n(dh)}">`)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">` +
    `<rect width="${W}" height="${H}" fill="${background}"/>` +
    `<rect x="${n(x + 6)}" y="${n(y + 8)}" width="${n(dw)}" height="${n(dh)}" rx="6" fill="#000" opacity="0.12"/>` +
    placed + '</svg>'
}

/**
 * items, versions: the library's collections (raw). draw(slate, frame) → the frame's <svg> (slateSvg over the slate's
 * view). render(svg) → PNG bytes. on() → whether the library holds infographics here. keep: pictures kept.
 * → { picture(slug) → { png, etag } | null }
 */
export function createInfographicOg({ items, versions, draw, render, on = () => true, keep = 120 }) {
  const kept = new Map()
  const drawing = new Map()
  return {
    async picture(slug) {
      if (!on()) return null
      const item = await items.findOne({ slug, kind: 'infographic', status: 'published' }, { projection: { _id: 1, publishedVersion: 1 } })
      if (!item?.publishedVersion) return null
      const key = `${item._id}:${item.publishedVersion}`
      if (kept.has(key)) return kept.get(key)
      if (drawing.has(key)) return drawing.get(key)
      const job = (async () => {
        const version = await versions.findOne({ itemId: item._id, n: item.publishedVersion }, { projection: { 'content.slate': 1 } })
        const slate = version?.content?.slate
        if (!slate || !readRecord(slate)) return null
        const frame = frameOf(slate)
        if (!frame) return null
        const svg = ogPage(draw(slate, frame), frame, ogBackground(slate))
        const out = { png: await render(svg), etag: `"ig-${createHash('sha256').update(svg).digest('hex').slice(0, 24)}"` }
        kept.set(key, out)
        if (kept.size > keep) kept.delete(kept.keys().next().value)
        return out
      })().finally(() => drawing.delete(key))
      drawing.set(key, job)
      return job
    },
  }
}

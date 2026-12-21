// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A repository's map as an SVG document, drawn from its layout: for the page (the server sends it in the first HTML, so
// it is there before any script), the share picture and the embed. Every name came from someone else's repository: each
// is escaped here and nowhere trusted. Pure.
import { ROLE_LOOKS, roleIcon } from '../architecture/roles.mjs'
import { ROLE_WORDS } from './part-role.mjs'
import { WAY, colorsOf, shapePath } from './shapes.mjs'

// characters that reorder or hide the words around them have no place in a name
export const plain = (text) => String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
export const esc = (text) => plain(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const n = (x) => String(Math.round(x * 10) / 10)
export const MAP_MARGIN = 28
const marginOf = (layout) => (layout.shape === 'tall' ? 12 : MAP_MARGIN)

const mix = (a, b, t) => {
  const at = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) * (1 - t) + at(b, i) * t).toString(16).padStart(2, '0')).join('')}`
}
const LINES = { uses: '#64748b', connects: '#2563eb', keeps: '#16a34a', client: '#0d9488', calls: '#7c3aed', way: WAY.line }
/** The map's colors, light and dark: the product's role colors, the dark ones mixed from the same border color. */
export const THEMES = Object.freeze({
  light: {
    page: '#ffffff', frame: '#f8fafc', frameLine: '#cbd5e1', title: '#334155', strip: '#475569', halo: '#ffffff', wayInk: '#ffffff',
    role: (role) => { const c = colorsOf(role); return { fill: c.backgroundColor, line: c.borderColor, ink: c.foregroundColor, icon: role === 'library' ? '#64748b' : c.borderColor, soft: '#475569' } },
    line: (kind) => LINES[kind] || LINES.uses,
  },
  dark: {
    page: '#0b1220', frame: '#111b2e', frameLine: '#2b3a55', title: '#cbd5e1', strip: '#a8b5c8', halo: '#0b1220', wayInk: '#0b1220',
    role: (role) => { const c = colorsOf(role); return { fill: mix(c.borderColor, '#0b1220', role === 'library' ? 0.86 : 0.76), line: mix(c.borderColor, '#ffffff', 0.28), ink: '#f1f5f9', icon: mix(c.borderColor, '#ffffff', 0.5), soft: '#b6c2d4' } },
    line: (kind) => (kind === 'way' ? '#f0a73a' : mix(LINES[kind] || LINES.uses, '#ffffff', 0.35)),
  },
})
// The page follows the reader's own light or dark: the same SVG, its colors named by variables (themeCss).
const key = (role) => (ROLE_LOOKS[role] ? role : 'library')
const AUTO = {
  ...Object.fromEntries(['page', 'frame', 'frameLine', 'title', 'strip', 'halo', 'wayInk'].map((k) => [k, `var(--rm-${k})`])),
  role: (role) => Object.fromEntries(['fill', 'line', 'ink', 'icon', 'soft'].map((k) => [k, `var(--rm-${key(role)}-${k})`])),
  line: (kind) => `var(--rm-l-${LINES[kind] ? kind : 'uses'})`,
}
/** A theme's variables, as declarations for one CSS rule. */
export function themeCss(theme) {
  const t = THEMES[theme]
  const out = ['page', 'frame', 'frameLine', 'title', 'strip', 'halo', 'wayInk'].map((k) => `--rm-${k}:${t[k]}`)
  for (const role of Object.keys(ROLE_LOOKS)) for (const [k, v] of Object.entries(t.role(role))) out.push(`--rm-${role}-${k}:${v}`)
  for (const kind of Object.keys(LINES)) out.push(`--rm-l-${kind}:${t.line(kind)}`)
  return out.join(';')
}
// where a line of words sits, from the top of its block
const baseline = (w, i) => w.y + i * w.lead + w.font
const safe = (id) => String(id).replace(/[^\w-]/g, (c) => `_${c.charCodeAt(0).toString(36)}`)

/** An orthogonal line with its corners rounded. */
export function roundedPath(points, r = 14) {
  const p = points.filter((q, i) => !i || Math.hypot(q[0] - points[i - 1][0], q[1] - points[i - 1][1]) > 0.5)
  let d = `M${n(p[0][0])} ${n(p[0][1])}`
  for (let i = 1; i < p.length - 1; i++) {
    const [a, b, c] = [p[i - 1], p[i], p[i + 1]]
    const la = Math.hypot(b[0] - a[0], b[1] - a[1])
    const lc = Math.hypot(c[0] - b[0], c[1] - b[1])
    const k = Math.min(r, la / 2, lc / 2)
    d += `L${n(b[0] - ((b[0] - a[0]) / la) * k)} ${n(b[1] - ((b[1] - a[1]) / la) * k)}Q${n(b[0])} ${n(b[1])} ${n(b[0] + ((c[0] - b[0]) / lc) * k)} ${n(b[1] + ((c[1] - b[1]) / lc) * k)}`
  }
  const z = p[p.length - 1]
  return `${d}L${n(z[0])} ${n(z[1])}`
}

const plainText = ({ text, x, y, size, weight, fill, anchor, cls, halo }) =>
  `<text x="${n(x)}" y="${n(y)}"${anchor === 'middle' ? ' text-anchor="middle"' : ''} font-size="${size}" font-weight="${weight || 400}"${cls ? ` class="${cls}"` : ''}${halo ? ` stroke="${halo}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"` : ''} fill="${fill}">${esc(text)}</text>`

/**
 * The map as SVG. theme: 'light' or 'dark' (colors written on each element), or 'auto' (themeCss's variables). text: how a line of words is drawn (the
 * share picture has no fonts: its words are paths). draw: marks each part with its turn, for the drawing-in (server/repo-map/page.mjs).
 * pickable: boxes and lines carry their ids and can be focused and pressed. x, y, width, height: where it sits in another SVG.
 */
export function mapSvg(map, layout, { theme = 'light', text = plainText, draw = false, pickable = false, title = null, inner = false } = {}) {
  const t = theme === 'auto' ? AUTO : THEMES[theme] || THEMES.light
  const boxOf = new Map(map.boxes.map((b) => [b.id, b]))
  const m = marginOf(layout)
  const id = `m${theme[0]}${layout.shape[0]}`
  const font = 'font-family="Inter, Roboto, Helvetica, Arial, sans-serif"'
  const out = []
  const order = new Map([...layout.boxes].sort((a, b) => a.y - b.y || a.x - b.x).map((b, i) => [b.id, i]))
  const turn = (i) => (draw ? ` style="--i:${i}"` : '')
  const big = layout.shape === 'card' ? 1.7 : 1
  const kinds = [...new Set(layout.lines.map((l) => (l.way ? 'way' : l.kind)))]
  const arrow = (k) => (k === 'way' ? 17 * big : 12 * (big > 1 ? 1.6 : 1))
  out.push(`<defs>${kinds.map((k) => `<marker id="${id}-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="${n(arrow(k))}" markerHeight="${n(arrow(k))}" orient="auto-start-reverse"><path d="M0 1L9 5L0 9Z" fill="${t.line(k)}"/></marker>`).join('')}</defs>`)
  for (const f of [...layout.frames].sort((a, b) => b.width * b.height - a.width * a.height)) {
    out.push(`<g class="rm-frame"${turn(0)}><rect x="${n(f.x)}" y="${n(f.y)}" width="${n(f.width)}" height="${n(f.height)}" rx="16" fill="${t.frame}" stroke="${t.frameLine}" stroke-width="1.5"/></g>`)
  }
  // the main way is drawn last, so nothing lies over it
  const drawn = layout.lines.map((l, i) => [l, i]).sort((a, b) => Boolean(a[0].way) - Boolean(b[0].way) || a[1] - b[1])
  for (const [l, i] of drawn) {
    const d = roundedPath(l.points)
    const k = l.way ? 'way' : l.kind
    const width = l.way ? 4 * big : (l.kind === 'uses' ? Math.min(2.6, 1.3 + Math.log10(1 + l.weight) * 0.45) : 1.8) * big
    const attrs = `d="${d}" fill="none"`
    out.push(`<g class="rm-line rm-${l.way ? 'way' : l.kind}"${pickable ? ` data-line="${i}" data-from="${esc(l.from)}" data-to="${esc(l.to)}"` : ''}${turn(Math.max(order.get(l.from) ?? 0, order.get(l.to) ?? 0))}>${pickable ? `<path class="rm-hit" ${attrs} stroke="transparent" stroke-width="18"/>` : ''}${l.way ? `<path class="rm-glow" ${attrs} stroke="${t.line('way')}" stroke-width="${n(12 * big)}" stroke-opacity=".16" stroke-linecap="round"/>` : ''}<path class="rm-ink" ${attrs} stroke="${t.line(k)}" stroke-width="${n(width)}" stroke-opacity="${l.way ? 1 : l.kind === 'uses' && big === 1 ? 0.5 : 0.7}"${l.kind === 'calls' && !l.way ? ' stroke-dasharray="7 5"' : ''}${draw && (l.way || l.kind !== 'calls') ? ' pathLength="1"' : ''} marker-end="url(#${id}-${k})"${l.both && !l.way ? ` marker-start="url(#${id}-${k})"` : ''}/></g>`)
  }
  // words over a line keep a rim of the paper around them, so both can be read
  const over = (o) => text({ ...o, halo: t.frame })
  for (const f of layout.frames) out.push(`<g class="rm-frame"${turn(0)}>${over({ text: f.name, x: f.x + 20, y: f.y + 24, size: 18, weight: 600, fill: t.title })}</g>`)
  for (const s of layout.strips) {
    const b = boxOf.get(s.id)
    const press = pickable ? ` data-box="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(b.name)}"` : ''
    if (s.inFrame) out.push(`<g class="rm-strip"${press}${turn(0)}><rect x="${n(s.x - 6)}" y="${n(s.y)}" width="${n(s.width + 6)}" height="${n(s.height)}" rx="8" fill="${t.frame}" fill-opacity="0"/>${over({ text: s.lines[0], x: s.x, y: s.y + 17.5, size: s.font, fill: t.strip })}</g>`)
    else {
      const icon = roleIcon('folder')
      out.push(`<g class="rm-strip"${press}${turn(layout.boxes.length)}><rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.width)}" height="${n(s.height)}" rx="10" fill="${t.page}" stroke="${t.frameLine}" stroke-dasharray="5 5"/><svg x="${n(s.x + 12)}" y="${n(s.y + 7)}" width="18" height="18" viewBox="${iconView(icon)}" preserveAspectRatio="xMidYMid meet"><path d="${icon.d}" fill="${t.strip}" fill-rule="${icon.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}"/></svg>${text({ text: s.lines[0], x: s.x + 40, y: s.y + 21, size: s.font, fill: t.strip })}</g>`)
    }
  }
  for (const p of [...layout.boxes].sort((a, b) => order.get(a.id) - order.get(b.id))) {
    const b = boxOf.get(p.id)
    const c = t.role(b.role)
    const look = ROLE_LOOKS[b.role] || ROLE_LOOKS.library
    const say = (w, weight, fill) => w.lines.map((l, i) => text({ text: l, x: w.x, y: baseline(w, i), size: w.font, weight, fill })).join('')
    const icon = roleIcon(b.role)
    const pic = `<svg x="${n(p.icon.x)}" y="${n(p.icon.y)}" width="${n(p.icon.width)}" height="${n(p.icon.height)}" viewBox="${iconView(icon)}" preserveAspectRatio="xMidYMid meet"><path d="${icon.d}" fill="${c.icon}" fill-rule="${icon.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}"/></svg>`
    const r = 13 * big
    const badge = p.step ? `<g class="rm-step"><circle cx="${n(p.x + 4)}" cy="${n(p.y + 4)}" r="${n(r)}" fill="${t.line('way')}" stroke="${t.page}" stroke-width="${n(2.5 * big)}"/>${text({ text: String(p.step), x: p.x + 4, y: p.y + 4 + r * 0.4, size: n(r * 1.16), weight: 700, fill: t.wayInk, anchor: 'middle' })}</g>` : ''
    out.push(`<g class="rm-box" id="${id}-${safe(p.id)}"${pickable ? ` data-box="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(`${p.step ? `Step ${p.step} of the main path. ` : ''}${b.label || ROLE_WORDS[b.role] || look.label}: ${b.name}`)}"` : ''}${turn(order.get(p.id))}><path class="rm-shape" d="${shapePath(b.role, p)}" fill="${c.fill}" stroke="${p.step ? t.line('way') : c.line}" stroke-width="${n((p.step ? 2.6 : b.role === 'library' ? 1.4 : 1.8) * big)}" stroke-linejoin="round"${look.dashed ? ' stroke-dasharray="7 5"' : ''}/>${pic}${say(p.title, 600, c.ink)}${say(p.under, 400, c.soft)}${badge}</g>`)
  }
  const view = `${n(layout.x - m)} ${n(layout.y - m)} ${n(layout.width + 2 * m)} ${n(layout.height + 2 * m)}`
  if (inner) return { view, body: `<g ${font}>${out.join('')}</g>` }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" ${font} role="${pickable ? 'group' : 'img'}" aria-label="${esc(title || `Architecture map of ${map.repo}`)}">${out.join('')}</svg>`
}

// an icon's outline has 100 units on its longer side (role-icons.mjs)
const iconView = (icon) => (icon.aspect >= 1 ? `0 0 100 ${n(100 / icon.aspect)}` : `0 0 ${n(100 * icon.aspect)} 100`)

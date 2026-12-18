// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A repository's map as an SVG document, drawn from its layout: for the page (the server sends it in the first HTML, so
// it is there before any script), the share picture and the embed. Every name came from someone else's repository: each
// is escaped here and nowhere trusted. Pure.
import { ROLE_LOOKS, roleIcon } from '../architecture/roles.mjs'
import { shapePath } from './shapes.mjs'

// characters that reorder or hide the words around them have no place in a name
export const plain = (text) => String(text ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '')
export const esc = (text) => plain(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const n = (x) => String(Math.round(x * 10) / 10)
export const MAP_MARGIN = 28

const mix = (a, b, t) => {
  const at = (hex, i) => parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16)
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) * (1 - t) + at(b, i) * t).toString(16).padStart(2, '0')).join('')}`
}
const LINES = { uses: '#64748b', connects: '#2563eb', keeps: '#16a34a', calls: '#7c3aed' }
/** The map's colors, light and dark: the product's role colors, the dark ones mixed from the same border color. */
export const THEMES = Object.freeze({
  light: {
    page: '#ffffff', frame: '#f8fafc', frameLine: '#cbd5e1', title: '#334155', strip: '#475569', halo: '#ffffff',
    role: (role) => { const c = (ROLE_LOOKS[role] || ROLE_LOOKS.library).colors; return { fill: c.backgroundColor, line: c.borderColor, ink: c.foregroundColor, icon: c.borderColor } },
    line: (kind) => LINES[kind] || LINES.uses,
  },
  dark: {
    page: '#0b1220', frame: '#111b2e', frameLine: '#2b3a55', title: '#cbd5e1', strip: '#a8b5c8', halo: '#0b1220',
    role: (role) => { const c = (ROLE_LOOKS[role] || ROLE_LOOKS.library).colors; return { fill: mix(c.borderColor, '#0b1220', 0.76), line: mix(c.borderColor, '#ffffff', 0.28), ink: '#f1f5f9', icon: mix(c.borderColor, '#ffffff', 0.5) } },
    line: (kind) => mix(LINES[kind] || LINES.uses, '#ffffff', 0.35),
  },
})
// The page follows the reader's own light or dark: the same SVG, its colors named by variables (themeCss).
const key = (role) => (ROLE_LOOKS[role] ? role : 'library')
const AUTO = {
  ...Object.fromEntries(['page', 'frame', 'frameLine', 'title', 'strip', 'halo'].map((k) => [k, `var(--rm-${k})`])),
  role: (role) => Object.fromEntries(['fill', 'line', 'ink', 'icon'].map((k) => [k, `var(--rm-${key(role)}-${k})`])),
  line: (kind) => `var(--rm-l-${LINES[kind] ? kind : 'uses'})`,
}
/** A theme's variables, as declarations for one CSS rule. */
export function themeCss(theme) {
  const t = THEMES[theme]
  const out = ['page', 'frame', 'frameLine', 'title', 'strip', 'halo'].map((k) => `--rm-${k}:${t[k]}`)
  for (const role of Object.keys(ROLE_LOOKS)) for (const [k, v] of Object.entries(t.role(role))) out.push(`--rm-${role}-${k}:${v}`)
  for (const kind of Object.keys(LINES)) out.push(`--rm-l-${kind}:${t.line(kind)}`)
  return out.join(';')
}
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

const plainText = ({ text, x, y, size, weight, fill, anchor, cls }) =>
  `<text x="${n(x)}" y="${n(y)}"${anchor === 'middle' ? ' text-anchor="middle"' : ''} font-size="${size}" font-weight="${weight || 400}"${cls ? ` class="${cls}"` : ''} fill="${fill}">${esc(text)}</text>`

/**
 * The map as SVG. theme: 'light' or 'dark' (colors written on each element), or 'auto' (themeCss's variables). text: how a line of words is drawn (the
 * share picture has no fonts: its words are paths). draw: marks each part with its turn, for the drawing-in (server/repo-map/page.mjs).
 * pickable: boxes and lines carry their ids and can be focused and pressed. x, y, width, height: where it sits in another SVG.
 */
export function mapSvg(map, layout, { theme = 'light', text = plainText, draw = false, pickable = false, title = null, inner = false } = {}) {
  const t = theme === 'auto' ? AUTO : THEMES[theme] || THEMES.light
  const boxOf = new Map(map.boxes.map((b) => [b.id, b]))
  const at = new Map(layout.boxes.map((b) => [b.id, b]))
  const m = MAP_MARGIN
  const id = `m${theme[0]}${layout.shape[0]}`
  const font = 'font-family="Inter, Roboto, Helvetica, Arial, sans-serif"'
  const out = []
  const order = new Map([...layout.boxes].sort((a, b) => a.y - b.y || a.x - b.x).map((b, i) => [b.id, i]))
  const turn = (i) => (draw ? ` style="--i:${i}"` : '')
  const kinds = [...new Set(layout.lines.map((l) => l.kind))]
  out.push(`<defs>${kinds.map((k) => `<marker id="${id}-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="13" markerHeight="13" orient="auto-start-reverse"><path d="M0 1L9 5L0 9Z" fill="${t.line(k)}"/></marker>`).join('')}</defs>`)
  for (const f of [...layout.frames].sort((a, b) => b.width * b.height - a.width * a.height)) {
    out.push(`<g class="rm-frame"${turn(0)}><rect x="${n(f.x)}" y="${n(f.y)}" width="${n(f.width)}" height="${n(f.height)}" rx="18" fill="${t.frame}" stroke="${t.frameLine}" stroke-width="1.5"/>${text({ text: f.name, x: f.x + 22, y: f.y + 31, size: 18, weight: 600, fill: t.title })}</g>`)
  }
  layout.lines.forEach((l, i) => {
    const d = roundedPath(l.points)
    const width = l.kind === 'uses' ? Math.min(3.4, 1.5 + Math.log10(1 + l.weight) * 0.7) : 2
    const attrs = `d="${d}" fill="none"`
    out.push(`<g class="rm-line rm-${l.kind}"${pickable ? ` data-line="${i}" data-from="${esc(l.from)}" data-to="${esc(l.to)}"` : ''}${turn(Math.max(order.get(l.from) ?? 0, order.get(l.to) ?? 0))}>${pickable ? `<path class="rm-hit" ${attrs} stroke="transparent" stroke-width="18"/>` : ''}<path class="rm-ink" ${attrs} stroke="${t.line(l.kind)}" stroke-width="${n(width)}" stroke-opacity="${l.kind === 'uses' ? 0.62 : 0.85}"${l.kind === 'calls' ? ' stroke-dasharray="7 5"' : ''}${draw && l.kind !== 'calls' ? ' pathLength="1"' : ''} marker-end="url(#${id}-${l.kind})"${l.both ? ` marker-start="url(#${id}-${l.kind})"` : ''}/></g>`)
  })
  for (const s of layout.strips) {
    const b = boxOf.get(s.id)
    const words = s.lines.map((l, i) => text({ text: l, x: s.x + 14 + 34, y: s.y + 14 + 14 + i * 17 * 1.35, size: 17, fill: t.strip })).join('')
    const icon = roleIcon('folder')
    const side = 22
    const g = icon ? `<svg x="${n(s.x + 14)}" y="${n(s.y + 12)}" width="${side}" height="${side}" viewBox="${iconView(icon)}" preserveAspectRatio="xMidYMid meet"><path d="${icon.d}" fill="${t.strip}" fill-rule="${icon.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}"/></svg>` : ''
    out.push(`<g class="rm-strip"${pickable ? ` data-box="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(b.name)}"` : ''}${turn(layout.boxes.length)}><rect x="${n(s.x)}" y="${n(s.y)}" width="${n(s.width)}" height="${n(s.height)}" rx="12" fill="${t.page}" stroke="${t.frameLine}" stroke-dasharray="5 5"/>${g}${words}</g>`)
  }
  for (const p of [...layout.boxes].sort((a, b) => order.get(a.id) - order.get(b.id))) {
    const b = boxOf.get(p.id)
    const c = t.role(b.role)
    const look = ROLE_LOOKS[b.role] || ROLE_LOOKS.library
    const lead = p.font * 1.22
    const first = p.words.y - ((p.lines.length - 1) * lead) / 2 + p.font * 0.35
    const words = p.lines.map((l, i) => text({ text: l, x: p.words.x, y: first + i * lead, size: p.font, weight: 600, fill: c.ink, anchor: 'middle' })).join('')
    const icon = roleIcon(b.role)
    const pic = icon && p.icon ? `<svg x="${n(p.icon.x)}" y="${n(p.icon.y)}" width="${n(p.icon.width)}" height="${n(p.icon.height)}" viewBox="${iconView(icon)}" preserveAspectRatio="xMidYMid meet"><path d="${icon.d}" fill="${c.icon}" fill-rule="${icon.fillRule === 'evenodd' ? 'evenodd' : 'nonzero'}"/></svg>` : ''
    out.push(`<g class="rm-box" id="${id}-${safe(p.id)}"${pickable ? ` data-box="${esc(p.id)}" tabindex="0" role="button" aria-label="${esc(`${look.label}: ${b.name}`)}"` : ''}${turn(order.get(p.id))}><path d="${shapePath(b.role, p)}" fill="${c.fill}" stroke="${c.line}" stroke-width="2" stroke-linejoin="round"${look.dashed ? ' stroke-dasharray="7 5"' : ''}/>${pic}${words}</g>`)
  }
  const view = `${n(layout.x - m)} ${n(layout.y - m)} ${n(layout.width + 2 * m)} ${n(layout.height + 2 * m)}`
  if (inner) return { view, body: `<g ${font}>${out.join('')}</g>` }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}" ${font} role="${pickable ? 'group' : 'img'}" aria-label="${esc(title || `Architecture map of ${map.repo}`)}">${out.join('')}</svg>`
}

// an icon's outline has 100 units on its longer side (role-icons.mjs)
const iconView = (icon) => (icon.aspect >= 1 ? `0 0 100 ${n(100 / icon.aspect)}` : `0 0 ${n(100 * icon.aspect)} 100`)

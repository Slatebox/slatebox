// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The CSF 2.0 wheel, built once from Slatebox notes and reused (the presentations plan, 2026-12-05: "The CSF 2.0 wheel
// (P3, B1, C1)"): GOVERN as the hub and IDENTIFY, PROTECT, DETECT, RESPOND and RECOVER as five wedges around it, each a
// custom outline note with its name, its code and an icon. Our own drawing and our own colors, never NIST's figure:
// CSWP 29 describes the wheel in words ("Figure 2 shows the CSF Functions as a wheel because all of the Functions
// relate to one another ... GOVERN is in the center of the wheel"), and this draws that description.
//
// csfWheelOps({ prefix, cx, cy, radius, hub, ... }) → { ops, ids, box }: applier operations (kit.mjs note/icon), the ids
// it made (hub, wedge, label and icon per function) and the box the wheel fills. A deck, a course slate or an agent
// building a security slate places it anywhere and frames its parts by id.
import { icon, note } from './kit.mjs'

/**
 * The six Functions, in the wheel's order. `outcome` is each Function's one-line outcome as CSWP 29 Sec. 2 words it
 * (quoted, at most 15 words), `glyph` the icon drawn on it.
 */
export const CSF_FUNCTIONS = Object.freeze([
  { code: 'GV', name: 'GOVERN', color: '#1d1d1f', ink: '#ffffff', glyph: 'gavel', outcome: 'The organization’s cybersecurity risk management strategy, expectations, and policy are established, communicated, and monitored.' },
  { code: 'ID', name: 'IDENTIFY', color: '#2b59c3', ink: '#ffffff', glyph: 'search', outcome: 'The organization’s current cybersecurity risks are understood.' },
  { code: 'PR', name: 'PROTECT', color: '#6c4ab6', ink: '#ffffff', glyph: 'shield', outcome: 'Safeguards to manage the organization’s cybersecurity risks are used.' },
  { code: 'DE', name: 'DETECT', color: '#e07a1f', ink: '#1d1d1f', glyph: 'broadcast', outcome: 'Possible cybersecurity attacks and compromises are found and analyzed.' },
  { code: 'RS', name: 'RESPOND', color: '#d62839', ink: '#ffffff', glyph: 'siren', outcome: 'Actions regarding a detected cybersecurity incident are taken.' },
  { code: 'RC', name: 'RECOVER', color: '#1b998b', ink: '#ffffff', glyph: 'rewind', outcome: 'Assets and operations affected by a cybersecurity incident are restored.' },
])

const rad = (deg) => ((deg - 90) * Math.PI) / 180
const at = (cx, cy, r, deg) => ({ x: cx + r * Math.cos(rad(deg)), y: cy + r * Math.sin(rad(deg)) })
const f = (v) => Math.round(v * 10) / 10

/**
 * An annular sector (a wedge of a ring) from angle a0 to a1 (degrees, 0 at the top, clockwise), between radii r0 and
 * r1 around 0,0: its outline in its own box (from 0,0) and that box on the canvas. → { d, box }.
 */
export function wedgePath(a0, a1, r0, r1, cx = 0, cy = 0) {
  const samples = []
  for (let k = 0; k <= 48; k += 1) {
    const a = a0 + ((a1 - a0) * k) / 48
    samples.push(at(cx, cy, r1, a), at(cx, cy, r0, a))
  }
  const x0 = Math.min(...samples.map((p) => p.x))
  const y0 = Math.min(...samples.map((p) => p.y))
  const x1 = Math.max(...samples.map((p) => p.x))
  const y1 = Math.max(...samples.map((p) => p.y))
  const large = a1 - a0 > 180 ? 1 : 0
  const p = (q) => `${f(q.x - x0)} ${f(q.y - y0)}`
  const d = `M${p(at(cx, cy, r1, a0))}A${f(r1)} ${f(r1)} 0 ${large} 1 ${p(at(cx, cy, r1, a1))}L${p(at(cx, cy, r0, a1))}A${f(r0)} ${f(r0)} 0 ${large} 0 ${p(at(cx, cy, r0, a0))}Z`
  return { d, box: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } }
}

/**
 * The wheel's notes. prefix: the ids' start (two wheels on one slate need two). cx, cy: its middle. radius: the
 * ring's outer radius; hub: GOVERN's radius; gap: degrees between wedges. labels/icons: draw names and icons.
 * colors: code → fill (a profile wheel may grey out what is not met). → { ops, ids, box }.
 */
export function csfWheelOps({ prefix = 'csf', cx = 0, cy = 0, radius = 560, hub = 210, inner = 236, gap = 2, labels = true, icons = true, codes = true, colors = {}, font = 'Inter', ring = null } = {}) {
  const ops = []
  const ids = { hub: `${prefix}-gv`, wedges: {}, labels: {}, icons: {}, codes: {}, all: [] }
  const add = (op) => {
    ops.push(op)
    ids.all.push(op.ids[0])
  }
  const [gv, ...five] = CSF_FUNCTIONS
  if (ring) add(note(`${prefix}-ring`, '', { x: cx - radius - ring.pad, y: cy - radius - ring.pad, width: 2 * (radius + ring.pad), height: 2 * (radius + ring.pad) }, { backgroundColor: ring.color, opacity: ring.opacity ?? 1 }, 'ellipse'))
  const span = 360 / five.length
  five.forEach((fn, k) => {
    const a0 = k * span + gap / 2
    const a1 = (k + 1) * span - gap / 2
    const { d, box } = wedgePath(a0, a1, inner, radius, cx, cy)
    const id = `${prefix}-${fn.code.toLowerCase()}`
    ids.wedges[fn.code] = id
    add(note(id, '', box, { backgroundColor: colors[fn.code] || fn.color, borderColor: colors[fn.code] || fn.color }, { name: `CSF ${fn.name}`, d, fillRule: 'nonzero' }))
    const mid = (a0 + a1) / 2
    const c = at(cx, cy, (inner + radius) / 2, mid)
    const scale = radius / 560
    if (icons) {
      const size = 74 * scale
      const id2 = `${id}-icon`
      ids.icons[fn.code] = id2
      add(icon(id2, fn.glyph, { x: c.x - size / 2, y: c.y - size / 2 - 58 * scale }, { size, color: fn.ink }))
    }
    if (labels) {
      const w = 230 * scale
      const id3 = `${id}-label`
      ids.labels[fn.code] = id3
      add(note(id3, fn.name, { x: c.x - w / 2, y: c.y + 4 * scale, width: w, height: 48 * scale }, { backgroundColor: colors[fn.code] || fn.color, foregroundColor: fn.ink, fontFamily: font, fontWeight: 800, fontSize: Math.round(30 * scale), letterSpacing: 0.06, opacity: 0 }))
    }
    if (codes) {
      const id4 = `${id}-code`
      ids.codes[fn.code] = id4
      add(note(id4, fn.code, { x: c.x - 40 * scale, y: c.y + 52 * scale, width: 80 * scale, height: 30 * scale }, { backgroundColor: colors[fn.code] || fn.color, foregroundColor: fn.ink, fontFamily: 'IBM Plex Mono', fontSize: Math.round(20 * scale), opacity: 0 }))
    }
  })
  add(note(ids.hub, '', { x: cx - hub, y: cy - hub, width: 2 * hub, height: 2 * hub }, { backgroundColor: colors.GV || gv.color, borderColor: '#ffffff', borderWidth: Math.max(2, Math.round(6 * radius / 560)) }, 'ellipse'))
  const scale = radius / 560
  if (icons) {
    const size = 92 * scale
    ids.icons.GV = `${ids.hub}-icon`
    add(icon(ids.icons.GV, gv.glyph, { x: cx - size / 2, y: cy - size / 2 - 52 * scale }, { size, color: gv.ink }))
  }
  if (labels) {
    ids.labels.GV = `${ids.hub}-label`
    add(note(ids.labels.GV, gv.name, { x: cx - 150 * scale, y: cy + 20 * scale, width: 300 * scale, height: 52 * scale }, { backgroundColor: colors.GV || gv.color, foregroundColor: gv.ink, fontFamily: font, fontWeight: 800, fontSize: Math.round(36 * scale), letterSpacing: 0.08, opacity: 0 }))
  }
  if (codes) {
    ids.codes.GV = `${ids.hub}-code`
    add(note(ids.codes.GV, gv.code, { x: cx - 40 * scale, y: cy + 74 * scale, width: 80 * scale, height: 30 * scale }, { backgroundColor: colors.GV || gv.color, foregroundColor: gv.ink, fontFamily: 'IBM Plex Mono', fontSize: Math.round(20 * scale), opacity: 0 }))
  }
  const pad = ring ? ring.pad : 0
  return { ops, ids, box: { x: cx - radius - pad, y: cy - radius - pad, width: 2 * (radius + pad), height: 2 * (radius + pad) } }
}

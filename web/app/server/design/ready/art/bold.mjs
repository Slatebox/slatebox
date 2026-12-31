// Shared by the bold templates: one drawing per picture, in the page's own units, colored by the page's roles; our drawn
// things as marks inside a larger drawing; tiles of quarter circles; line screens like an old newspaper's.
import { art, contrast, mix } from '../lib/theme.mjs'
import * as kit from '../../../../imports/api/common/design/lines.mjs'
import { THINGS } from '../../things/index.mjs'
import { standsOut } from '../../color.mjs'
import { lettersFor, painted } from '../../things/paint.mjs'
export const { along, brushes, circle, group, oval, path, polar, r1, rect, seeded, smooth, taper } = kit
export { contrast, mix }

/** More color roles for one template, worked out from the page's: more(color) → { name: hex }. */
export const withColors = (c, more) => ({ ...c, color: { ...c.color, ...more(c.color) } })
/** The role that reads best on a role: words on a tile of any color of theirs. */
export const wordsOn = (c, on, roles = ['paper', 'ink']) => [...roles].sort((a, b) => contrast(c.color[b], c.color[on]) - contrast(c.color[a], c.color[on]))[0]
/** A drawing in the page's units: marks from 0, 0 to w, h. What goes past is cut by the note's own edge. */
export const draw = (id, says, [x, y, w, h], marks, c, part = 'Picture') => art(id, part, [x, y, w, h], [0, 0, w, h], marks, says, c)

const ROLE = { main: 'main', second: 'accent', loud: 'sun', words: 'ink', page: 'paper' }
// (a darker or lighter side that stays in the page's family: no neon out of a lilac)
const toned = (hex, tone) => (tone === 'dark' ? mix(hex, '#17101c', 0.34) : mix(hex, '#ffffff', 0.42))
export const known = (name) => Boolean(THINGS[name])
/** One of our drawn things as marks in a box, whole. on: the role behind it. roles: which of the page's colors it is made of. */
export function thingMarks(name, [x, y, w, h], c, { on = 'paper', roles = ROLE, pad = 0.12, turned = false, stand = 'middle', turn = 0 } = {}) {
  const one = THINGS[name], own = Object.fromEntries(Object.entries(roles).map(([slot, role]) => [slot, c.color[role]])), edge = Math.min(w, h) * pad, k = Math.min((w - 2 * edge) / one.w, (h - 2 * edge) / one.h)
  const hexOf = (n) => { if (n[0] === '#') return n; const [slot, tone] = n.split('-'); return tone ? toned(own[slot], tone) : own[slot] }
  // (what is behind it, as one of its own names; a role that is none of them goes in as a color)
  const back = Object.keys(roles).find((slot) => roles[slot] === on) ?? c.color[on]
  // no part in the color behind it: a body in a lighter tone of its own ground gives up the color it has in life, candles and cherries take another
  let of = lettersFor(own, back, { hue: one.hue, toneOf: toned }); if (one.hue !== null && of.A.split('-')[0] === back) of = lettersFor(own, back, { toneOf: toned })
  if (of.L === back) of = { ...of, L: of.F !== back && of.F !== of.A ? of.F : of.C }
  const behind = back[0] === '#' ? back : own[back]; of = { ...of, lost: (n) => !standsOut(hexOf(n), behind) }
  const marks = painted(one, of, { turned }).replace(/\b(fill|stroke)="([^"]+)"/g, (all, key, n) => (n === 'none' ? all : roles[n] ? `${key}="${own[n]}" data-sb-token-${key}="${roles[n]}"` : `${key}="${hexOf(n)}"`))
  const top = stand === 'floor' ? h - edge - one.h * k : (h - one.h * k) / 2
  return `<g transform="translate(${r1(x + w / 2)} ${r1(y + top + (one.h * k) / 2)})${turn ? ` rotate(${turn})` : ''} scale(${k.toFixed(4)}) translate(${r1(-one.w / 2)} ${r1(-one.h / 2)})">${marks}</g>`
}
export const thingSays = (name) => THINGS[name]?.says ?? 'A drawing'
export const thingShape = (name) => ({ w: THINGS[name].w, h: THINGS[name].h })

// ---- tiles ----------------------------------------------------------------------------------------------------------
/** One tile of plain geometry, x, y its corner. kind: quarter | half | leaf | ring | dot | steps | rays. a: ground, b: shape, d: second shape. */
export function tile(p, kind, x, y, w, h, [a, b, d], turn = 0) {
  const q = (cx, cy, k, paint) => { // a quarter disc in corner 0..3 (clockwise from the top left)
    const X = cx % 2 ? x + w : x, Y = cy ? y + h : y, sx = cx % 2 ? -1 : 1, sy = cy ? -1 : 1, rw = w * k, rh = h * k
    return path(`M${r1(X)} ${r1(Y)}H${r1(X + sx * rw)}A${r1(rw)} ${r1(rh)} 0 0 ${sx * sy > 0 ? 1 : 0} ${r1(X)} ${r1(Y + sy * rh)}Z`, paint)
  }
  const corner = (n) => [[0, 0], [1, 0], [1, 1], [0, 1]][((n % 4) + 4) % 4], out = rect(x - 0.5, y - 0.5, w + 1.5, h + 1.5, p.fill(a)), [cx, cy] = corner(turn), [ox, oy] = corner(turn + 2)
  if (kind === 'quarter') return out + q(cx, cy, 1, p.fill(b))
  if (kind === 'rings') return out + q(cx, cy, 1, p.fill(b)) + q(cx, cy, 0.72, p.fill(a)) + q(cx, cy, 0.44, p.fill(d))
  if (kind === 'pair') return out + q(cx, cy, 0.5, p.fill(b)) + q(ox, oy, 0.5, p.fill(d)) + q(...corner(turn + 1), 0.5, p.fill(d)) + q(...corner(turn + 3), 0.5, p.fill(b))
  if (kind === 'leaf') { const [s, e] = turn % 2 ? [[x + w, y], [x, y + h]] : [[x, y], [x + w, y + h]]; return out + path(`M${r1(s[0])} ${r1(s[1])}A${r1(w)} ${r1(h)} 0 0 1 ${r1(e[0])} ${r1(e[1])}A${r1(w)} ${r1(h)} 0 0 1 ${r1(s[0])} ${r1(s[1])}Z`, p.fill(b)) }
  if (kind === 'half') return out + (turn % 2 ? path(`M${r1(x + (turn > 1 ? w : 0))} ${r1(y)}A${r1(w / 2)} ${r1(h / 2)} 0 0 ${turn > 1 ? 0 : 1} ${r1(x + (turn > 1 ? w : 0))} ${r1(y + h)}Z`, p.fill(b)) : path(`M${r1(x)} ${r1(y + (turn > 1 ? 0 : h))}A${r1(w / 2)} ${r1(h / 2)} 0 0 ${turn > 1 ? 0 : 1} ${r1(x + w)} ${r1(y + (turn > 1 ? 0 : h))}Z`, p.fill(b)))
  if (kind === 'halves') return out + path(`M${r1(x)} ${r1(y + h / 2)}A${r1(w / 2)} ${r1(h / 2)} 0 0 1 ${r1(x + w)} ${r1(y + h / 2)}Z`, p.fill(b)) + path(`M${r1(x)} ${r1(y + h)}A${r1(w / 2)} ${r1(h / 2)} 0 0 1 ${r1(x + w)} ${r1(y + h)}Z`, p.fill(d))
  if (kind === 'dot') return out + oval(x + w / 2, y + h / 2, w * 0.36, h * 0.36, p.fill(b)) + (d ? oval(x + w / 2, y + h / 2, w * 0.15, h * 0.15, p.fill(d)) : '')
  if (kind === 'bars') return out + [0, 1, 2, 3].map((i) => (turn % 2 ? rect(x, y + (h / 4) * i + h / 8, w, h / 8, p.fill(b)) : rect(x + (w / 4) * i + w / 8, y, w / 8, h, p.fill(b)))).join('')
  if (kind === 'tri') return out + path(turn % 2 ? `M${r1(x)} ${r1(y)}H${r1(x + w)}L${r1(x)} ${r1(y + h)}Z` : `M${r1(x)} ${r1(y + h)}H${r1(x + w)}V${r1(y)}Z`, p.fill(b))
  if (kind === 'flower') return out + [0, 1, 2, 3].map((n) => { const [fx, fy] = corner(n), X = x + (fx + 0) * w, Y = y + fy * h, mx = x + w / 2, my = y + h / 2; return path(`M${r1(mx)} ${r1(my)}A${r1(w / 2)} ${r1(h / 2)} 0 0 1 ${r1(X)} ${r1(Y)}A${r1(w / 2)} ${r1(h / 2)} 0 0 1 ${r1(mx)} ${r1(my)}Z`, p.fill(b)) }).join('') + oval(x + w / 2, y + h / 2, w * 0.1, h * 0.1, p.fill(d))
  return out
}

// ---- the old newspaper's gray ---------------------------------------------------------------------------------------
/** Gray made of level lines that swell and thin: dark(x, y) from 0 to 1 over a w x h box. One path a line. */
export function screen(p, w, h, dark, { pitch = 5, step = 9, role = 'ink' } = {}) {
  let out = ''
  for (let y = pitch / 2; y < h; y += pitch) {
    const up = [], down = [], n = Math.ceil(w / step)
    for (let i = 0; i <= n; i++) { const x = (i / n) * w, k = Math.max(0.03, Math.min(0.98, dark(x, y))) * pitch * 0.5; const X = Math.round(x); up.push(`${X} ${r1(y - k)}`); down.unshift(`${X} ${r1(y + k)}`) }
    out += `M${up.join('L')}L${down.join('L')}Z`
  }
  return path(out, p.fill(role))
}

// ---- plants ---------------------------------------------------------------------------------------------------------
/** A leaf from 0, 0 along x: two halves of two tones and its rib. */
export const leaf = (p, long, wide, a, b, rib = null) => path(`M0 0C${r1(long * 0.25)} ${r1(-wide * 0.72)} ${r1(long * 0.7)} ${r1(-wide * 0.62)} ${r1(long)} 0Z`, p.fill(a)) + path(`M0 0C${r1(long * 0.25)} ${r1(wide * 0.72)} ${r1(long * 0.7)} ${r1(wide * 0.62)} ${r1(long)} 0Z`, p.fill(b)) + (rib ? path(`M0 0L${r1(long * 0.9)} 0`, p.line(rib, Math.max(0.6, wide * 0.05), 0.55)) : '')
export const place = (x, y, turn, marks, k = 1) => `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(turn)})${k === 1 ? '' : ` scale(${k.toFixed(3)})`}">${marks}</g>`
/** The point and the way a smooth line runs at t (0..1). */
export function onLine(points, t) { const all = along(points, 60), i = Math.max(1, Math.min(59, Math.round(t * 60))), [a, b] = [all[i - 1], all[i + 1]]; return { x: all[i][0], y: all[i][1], turn: (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI } }

/** A stack that takes the whole of its box in a Frame: its gaps and pictures take what the type leaves. tall: the box's height in hundredths of the page. */
export const full = (stack, tall) => ({ h: stack.h, put: (x, y, w, h, c, out) => stack.put(x, y, w, (tall / 100) * c.page.height, c, out) })

// Stripes of the seventies: they come in from one side, go up round a drawn thing as an arch and leave on the other side.
import { circle, cut, path, polar, r1, rect, scenic } from './pens.mjs'
import { inked, tones } from './shelf.mjs'
import { mix } from '../lib/theme.mjs'
import { THINGS } from '../../things/index.mjs'

/** thing: what stands under the arch. x: its middle in shares of the width. */
export function arch(p, W, H, { thing = 'cup', x = 0.5 } = {}) {
  const n = 4, t = H * 0.066, cx = W * x, foot = H * 0.985, q0 = t * 0.9, R0 = H * 0.36, turn = foot - t / 2 - (q0 + (n - 1) * t), top = H * 0.02 + R0 + (n - 1) * t + t / 2, one = THINGS[thing], k = Math.min((R0 * 1.5) / one.w, (foot - top + R0 * 0.62) / one.h), names = ['s1', 'a2', 'accent', 'main']
  const bands = names.map((c, i) => { const R = R0 + i * t, q = q0 + (n - 1 - i) * t, y = turn + q; return path(`M${r1(-t)} ${r1(y)}H${r1(cx - R - q)}A${r1(q)} ${r1(q)} 0 0 0 ${r1(cx - R)} ${r1(turn)}V${r1(top)}A${r1(R)} ${r1(R)} 0 0 1 ${r1(cx)} ${r1(top - R)}A${r1(R)} ${r1(R)} 0 0 1 ${r1(cx + R)} ${r1(top)}V${r1(turn)}A${r1(q)} ${r1(q)} 0 0 0 ${r1(cx + R + q)} ${r1(y)}H${r1(W + t)}`, p.line(c, t + 0.6)) }).join('')
  const inner = R0 - t / 2, wide0 = q0 + (n - 1) * t, sun = path(`M${r1(cx - R0 - wide0)} ${r1(foot)}V${r1(turn + wide0)}A${r1(wide0)} ${r1(wide0)} 0 0 0 ${r1(cx - R0)} ${r1(turn)}V${r1(top)}A${r1(R0)} ${r1(R0)} 0 0 1 ${r1(cx)} ${r1(top - R0)}A${r1(R0)} ${r1(R0)} 0 0 1 ${r1(cx + R0)} ${r1(top)}V${r1(turn)}A${r1(wide0)} ${r1(wide0)} 0 0 0 ${r1(cx + R0 + wide0)} ${r1(turn + wide0)}V${r1(foot)}Z`, p.fill('t3'))
  const rays = Array.from({ length: 15 }, (_, i) => { const a = 180 + i * (180 / 14), [ax, ay] = polar(cx, top, a, inner * 0.62), [bx, by] = polar(cx, top, a, inner * 0.93); return cut(ax, ay, bx, by, t * 0.1) }).join('')
  return sun + bands + path(rays, p.fill('paper')) + `<g transform="translate(${r1(cx - (one.w * k) / 2)} ${r1(foot - one.h * k)}) scale(${k.toFixed(4)})">${inked(p, thing, false, null, 't3')}</g>`
}
export const retroArch = (thing, o) => scenic(arch, `Colored stripes that arch over: ${THINGS[thing].says}`, { ...o, thing, more: tones })
/** A round badge with waves for an edge, for what is special. */
export const badge = (p, W, H) => { const n = 22, R = Math.min(W, H) / 2; let d = ''; for (let i = 0; i <= n * 8; i++) { const [a, b] = polar(W / 2, H / 2, (i * 360) / (n * 8), R * (0.955 + 0.045 * Math.cos((i / 8) * Math.PI * 2))); d += `${i ? 'L' : 'M'}${r1(a)} ${r1(b)}` } return path(`${d}Z`, p.fill('accent')) + circle(W / 2, H / 2, R * 0.86, p.line('paper', R * 0.018)) }

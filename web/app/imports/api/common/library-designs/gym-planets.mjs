// A school's space night, with the planets borrowed from the gym cupboard: the sun is a basketball, and Saturn wears a hula hoop.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, polar, r1, seeded, words } from './kit.mjs'

const C = Object.freeze({ space: '#0c0b24', dark: '#07061a', orbit: '#4b4a86', star: '#ffffff', orange: '#f7862b', burnt: '#c95a12', ink: '#1c1016', lime: '#d5ee3f', moss: '#9fbb1f', white: '#f6f3ea', shade: '#c9c4d6', red: '#e8344e', blue: '#2f7ff0', teal: '#19b3a6', pink: '#ff6fa8', yellow: '#ffcf3d' })
const { fill, line } = brushes(C)
const FONT = 'Space Grotesk'

/** A ball of radius `r` at (x, y): what is drawn on it, then the same shadow for all of them, on the side away from the sun. */
function ball(id, x, y, r, color, marks, away) {
  const [sx, sy] = polar(0, 0, away + 180, r * 0.42)
  return group(`<clipPath id="${id}"><circle cx="0" cy="0" r="${r}"/></clipPath>` + circle(0, 0, r, fill(color)) + group(marks + path(`M${-r * 3} 0A${r * 3} ${r * 3} 0 1 0 ${r * 3} 0A${r * 3} ${r * 3} 0 1 0 ${-r * 3} 0ZM${r1(sx - r * 1.12)} ${r1(sy)}A${r1(r * 1.12)} ${r1(r * 1.12)} 0 1 1 ${r1(sx + r * 1.12)} ${r1(sy)}A${r1(r * 1.12)} ${r1(r * 1.12)} 0 1 1 ${r1(sx - r * 1.12)} ${r1(sy)}Z`, fill('dark', 0.42), ' fill-rule="evenodd"'), '', ` clip-path="url(#${id})"`), `translate(${r1(x)} ${r1(y)})`)
}
const seams = {
  basketball: (r) => path(`M${-r} 0H${r}M0 ${-r}V${r}M${r1(-r * 0.78)} ${r1(-r * 0.8)}Q${r1(-r * 0.18)} 0 ${r1(-r * 0.78)} ${r1(r * 0.8)}M${r1(r * 0.78)} ${r1(-r * 0.8)}Q${r1(r * 0.18)} 0 ${r1(r * 0.78)} ${r1(r * 0.8)}`, line('ink', r * 0.035)),
  tennis: (r) => path(`M${r1(-r * 0.9)} ${r1(-r * 0.62)}Q${r1(r * 0.1)} ${r1(-r * 0.1)} ${r1(-r * 0.5)} ${r1(r * 0.98)}M${r1(r * 0.5)} ${r1(-r * 0.98)}Q${r1(-r * 0.02)} ${r1(r * 0.2)} ${r1(r)} ${r1(r * 0.55)}`, line('white', r * 0.12)),
  baseball: (r) => { let d = ''; for (const s of [-1, 1]) { d += `M${r1(s * r * 0.62)} ${r1(-r * 0.86)}Q${r1(s * r * 0.12)} 0 ${r1(s * r * 0.62)} ${r1(r * 0.86)}`; for (let i = -3; i <= 3; i++) { const y = i * r * 0.22; const x = s * r * (0.37 + 0.026 * i * i); d += `M${r1(x - s * r * 0.11)} ${r1(y - r * 0.08)}L${r1(x)} ${r1(y)}L${r1(x + s * r * 0.11)} ${r1(y - r * 0.08)}` } } return path(d, line('red', r * 0.05)) },
  soccer: (r) => { const pent = (cx, cy, k, turn) => path(Array.from({ length: 5 }, (_, i) => { const [x, y] = polar(cx, cy, turn + i * 72, k); return `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}` }).join('') + 'Z', fill('ink')); let out = pent(0, 0, r * 0.36, 0); for (let i = 0; i < 5; i++) { const [a, b] = polar(0, 0, i * 72, r * 0.36); const [c, d] = polar(0, 0, i * 72, r * 0.68); const [x, y] = polar(0, 0, i * 72, r * 0.98); const [e, f] = polar(0, 0, i * 72 + 36, r * 0.84); out += path(`M${r1(a)} ${r1(b)}L${r1(c)} ${r1(d)}L${r1(e)} ${r1(f)}M${r1(c)} ${r1(d)}L${r1(polar(0, 0, i * 72 - 36, r * 0.84)[0])} ${r1(polar(0, 0, i * 72 - 36, r * 0.84)[1])}M${r1(e)} ${r1(f)}L${r1(polar(0, 0, i * 72 + 36, r)[0])} ${r1(polar(0, 0, i * 72 + 36, r)[1])}`, line('ink', r * 0.04)) + pent(x, y, r * 0.26, i * 72 + 180) } return out },
  beach: (r) => { const colors = ['red', 'white', 'yellow', 'white', 'blue', 'white']; return colors.map((color, i) => { const [ax, ay] = polar(-r * 0.16, -r * 0.3, i * 60, r * 2.2); const [bx, by] = polar(-r * 0.16, -r * 0.3, i * 60 + 60, r * 2.2); const [mx, my] = polar(-r * 0.16, -r * 0.3, i * 60 + 18, r * 0.8); const [nx, ny] = polar(-r * 0.16, -r * 0.3, i * 60 + 78, r * 0.8); return path(`M${r1(-r * 0.16)} ${r1(-r * 0.3)}Q${r1(mx)} ${r1(my)} ${r1(ax)} ${r1(ay)}L${r1(bx)} ${r1(by)}Q${r1(nx)} ${r1(ny)} ${r1(-r * 0.16)} ${r1(-r * 0.3)}Z`, fill(color)) }).join('') + circle(-r * 0.16, -r * 0.3, r * 0.13, fill('white')) },
  volley: (r) => path(`M0 0Q${r1(r * 0.3)} ${r1(-r * 0.6)} ${r1(-r * 0.1)} ${-r}M0 0Q${r1(r * 0.4)} ${r1(r * 0.5)} ${r1(r)} ${r1(r * 0.3)}M0 0Q${r1(-r * 0.6)} ${r1(r * 0.1)} ${r1(-r * 0.7)} ${r1(r * 0.8)}M${r1(r * 0.17)} ${r1(-r * 0.4)}Q${r1(r * 0.7)} ${r1(-r * 0.3)} ${r1(r)} ${r1(-r * 0.2)}M${r1(r * 0.36)} ${r1(r * 0.3)}Q${r1(-r * 0.1)} ${r1(r * 0.6)} ${r1(-r * 0.1)} ${r}M${r1(-r * 0.4)} ${r1(r * 0.12)}Q${r1(-r * 0.6)} ${r1(-r * 0.4)} ${r1(-r)} ${r1(-r * 0.3)}`, line('shade', r * 0.06)),
}

/** The solar system in the middle of the page, between the headline and the details, the sun half off the left edge. `orbits` are how far out each one is; none of their lines runs under the words. */
function sky(W, u, sun, orbits) {
  const rand = seeded(21)
  let stars = ''
  for (let i = 0; i < 90; i++) { const [x, y, r, a] = [rand() * W, sun[1] + (rand() - 0.5) * 410 * u, (0.7 + rand() * 1.5) * u, 0.35 + rand() * 0.6]; stars += circle(x, y, r, fill('star', r1(a))) }
  const [cx, cy, big] = sun
  const at = (k, degrees) => polar(cx, cy, degrees, orbits[k])
  const rings = orbits.map((r, i) => {
    const most = (Math.asin(Math.min(1, (190 * u) / r)) * 180) / Math.PI
    const [a, b] = polar(cx, cy, -most * [0.96, 0.8, 1.1, 0.7, 1.34, 0.5][i], r)
    const [c, d] = polar(cx, cy, most * [0.86, 1, 0.7, 1.02, 0.66, 0.96][i], r)
    return path(`M${r1(a)} ${r1(b)}A${r1(r)} ${r1(r)} 0 0 1 ${r1(c)} ${r1(d)}`, line('orbit', 2.4 * u))
  }).join('')
  const place = (id, k, degrees, r, color, marks, turn = 0) => { const [x, y] = at(k, degrees); return [x, y, group(ball(id, 0, 0, r, color, group(marks, `rotate(${turn})`), degrees), `translate(${r1(x)} ${r1(y)})`)] }
  const [, , golf] = place('golf', 0, -24, 14 * u, 'white', Array.from({ length: 12 }, (_, i) => circle(((i % 4) - 1.5) * 6 * u, (Math.floor(i / 4) - 1) * 7 * u, 1.7 * u, fill('shade'))).join(''))
  const [, , tennis] = place('tennis', 1, 22, 32 * u, 'lime', seams.tennis(32 * u), 20)
  const [bx, by, base] = place('base', 2, -21, 36 * u, 'white', seams.baseball(36 * u), -24)
  const [sx, sy, beach] = place('beach', 3, 9.5, 78 * u, 'white', seams.beach(78 * u), 14)
  const [, , soccer] = place('soccer', 4, -17, 54 * u, 'white', seams.soccer(54 * u), 12)
  const [, , volley] = place('volley', 5, 12.5, 44 * u, 'yellow', path(`M${-48 * u} ${-14 * u}Q0 ${8 * u} ${48 * u} ${-14 * u}V${14 * u}Q0 ${36 * u} ${-48 * u} ${14 * u}Z`, fill('blue')) + seams.volley(44 * u), 8)
  // the hoop round the beach ball: its far half, the ball, its near half
  const hoop = (d, extra = '') => group(path(d, line('pink', 13 * u)) + path(d, line('white', 13 * u), ` stroke-dasharray="${r1(16 * u)} ${r1(34 * u)}"`) + extra, `translate(${r1(sx)} ${r1(sy)}) rotate(-20)`)
  const far = hoop(`M${r1(-132 * u)} 0A${r1(132 * u)} ${r1(36 * u)} 0 0 1 ${r1(132 * u)} 0`)
  const near = hoop(`M${r1(-132 * u)} 0A${r1(132 * u)} ${r1(36 * u)} 0 0 0 ${r1(132 * u)} 0`)
  // the baseball is the Earth, and a ping-pong ball goes round it
  const moon = path(`M${r1(bx - 56 * u)} ${r1(by)}A${r1(56 * u)} ${r1(56 * u)} 0 1 0 ${r1(bx + 56 * u)} ${r1(by)}A${r1(56 * u)} ${r1(56 * u)} 0 1 0 ${r1(bx - 56 * u)} ${r1(by)}Z`, line('orbit', 1.6 * u)) + circle(bx + 40 * u, by - 40 * u, 8 * u, fill('orange'))
  const glow = circle(cx, cy, big * 1.34, fill('orange', 0.07)) + circle(cx, cy, big * 1.2, fill('orange', 0.1)) + circle(cx, cy, big * 1.08, fill('orange', 0.16))
  return stars + rings + glow + group('<clipPath id="sun"><circle cx="0" cy="0" r="' + big + '"/></clipPath>' + circle(0, 0, big, fill('orange')) + group(group(seams.basketball(big), 'rotate(24)'), '', ' clip-path="url(#sun)"') + path(`M${r1(-big * 0.8)} ${r1(big * 0.6)}A${big} ${big} 0 0 0 ${r1(big * 0.8)} ${r1(big * 0.6)}A${r1(big * 1.3)} ${r1(big * 1.3)} 0 0 1 ${r1(-big * 0.8)} ${r1(big * 0.6)}Z`, fill('burnt', 0.5)), `translate(${r1(cx)} ${r1(cy)})`)
    + golf + tennis + moon + base + far + beach + near + soccer + volley
}

const PARTS = Object.freeze([
  part('school', 'the school', { needed: true }), part('day', 'the day', { needed: true }), part('time', 'when it starts and ends', { needed: true }),
  part('place', 'where in the school it is'), part('about', 'what will happen'), part('reply', 'who to ask, and by when'),
])
const SAYS = 'The solar system made of balls: a basketball sun, a tennis ball, a baseball with a moon, a beach ball in a hula hoop, a soccer ball and a volleyball'

/** The same layout at Letter, A4 and 18 x 24 in: sizes are for a page 816 wide. */
function sheet(shape) {
  const { width: W, height: H } = shape
  const u = W / 816
  const n = (v) => r1(v * u)
  const small = { font: FONT, size: n(20), color: C.star }
  return [
    page(shape, C.space),
    drawing('planets', { x: 0, y: 0, w: W, h: H, marks: sky(W, u, [n(-20), r1(n(600) + (H - n(1056)) * 0.45), n(184)], [274, 344, 436, 566, 700, 792].map(n)), palette: C, says: SAYS }),
    words('what', { x: n(38), y: n(12), w: W - n(76), h: n(352), size: n(153), font: FONT, weight: 700, spacing: -0.05, color: C.star, tall: 0.94, role: 'title', valign: 'bottom', text: 'Space\nnight' }),
    words('day', { x: n(38), y: H - n(248), w: n(360), h: n(66), valign: 'bottom', text: 'Thursday, January 22', ...small, size: n(26), weight: 700, color: C.yellow }),
    words('time', { x: n(38), y: H - n(182), w: n(360), h: n(44), text: 'six to eight', ...small }),
    words('place', { x: n(38), y: H - n(138), w: n(360), h: n(66), text: 'The gym, then the roof', ...small }),
    words('school', { x: n(424), y: H - n(248), w: n(354), h: n(66), valign: 'bottom', text: 'Maple Hill School', ...small, size: n(26), weight: 700, color: C.yellow }),
    words('about', { x: n(424), y: H - n(182), w: n(354), h: n(100), text: 'Kick Saturn, look through a real telescope, and eat the moon.', ...small }),
    words('reply', { x: n(38), y: H - n(72), w: W - n(76), h: n(34), valign: 'bottom', text: 'Ask Mr. Okafor by January 15: 555 0109', ...small, size: n(16.5) }),
  ]
}

export default Object.freeze({
  slug: 'design-gym-planets', title: 'School space night', kind: 'poster', parts: PARTS,
  summary: 'A school event flyer: the solar system made of balls from the gym, with a basketball for a sun.',
  description: describe('The headline, school, day, time, place, note and who to ask are each a text note of their own, and the planets are one drawing.', 'poster'),
  synonyms: ['school', 'school event', 'science night', 'space', 'family night', 'fair'],
  pages: [SHAPES.letter, SHAPES.a4, SHAPES.poster].map((shape) => ({ shape, notes: sheet(shape) })),
})

// A neon sign on a dark brick wall: bent tubes, their light on the wall. Every sign is a few lines. Our own drawings.
import { circle, cut, group, path, polar, r1, rect, scenic, seeded } from './pens.mjs'
import { nights } from './night.mjs'
import { mix } from '../lib/theme.mjs'

const star = (x, y, r, k = 0.45, n = 5) => Array.from({ length: n * 2 }, (_, i) => polar(x, y, -90 + (180 / n) * i, i % 2 ? r * k : r)).map(([a, b], i) => `${i ? 'L' : 'M'}${r1(a)} ${r1(b)}`).join('') + 'Z'
const spark = (x, y, r) => `M${x} ${y - r}V${y + r}M${x - r} ${y}H${x + r}`
const ring = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0`
/** Each: tubes in the first color, in the second, in the third; in a box 200 x 200. */
const SIGNS = {
  moon: [['M126 22A80 80 0 1 0 178 126A64 64 0 1 1 126 22Z'], [star(152, 62, 21), spark(186, 30, 8), spark(96, 84, 7)], []],
  heart: [['M100 178C40 134 14 104 14 68C14 38 36 20 60 20C80 20 94 32 100 48C106 32 120 20 140 20C164 20 186 38 186 68C186 104 160 134 100 178Z'], ['M100 146C62 118 44 96 44 72C44 58 52 50 64 50'], []],
  glass: [['M24 34H176L100 112Z', 'M100 112V178M66 180H134'], ['M48 58H152'], ['M122 30L146 6', ring(136, 30, 15)]],
  note: [['M70 146V40L160 22V128'], ['M70 70L160 52'], [ring(48, 148, 21), ring(138, 130, 21)]],
  cup: [['M30 84H142V124C142 152 124 168 100 168H72C48 168 30 152 30 124Z', 'M142 96H156C184 96 184 140 156 140H140'], ['M60 64C48 50 72 42 60 26M88 64C76 50 100 42 88 26M116 64C104 50 128 42 116 26'], ['M18 184H154']],
  candle: [['M72 84H128V178H72Z'], ['M100 72V84', 'M100 10C108 30 124 38 120 56C116 74 84 74 80 56C76 40 92 34 100 10Z'], ['M46 180H154', 'M52 40L38 32M52 62H36M148 40L162 32M148 62H164']],
  snowflake: [[...[0, 60, 120].map((a) => { const [x, y] = polar(100, 100, a - 90, 84), [u, v] = polar(100, 100, a + 90, 84); return `M${r1(x)} ${r1(y)}L${r1(u)} ${r1(v)}` })], Array.from({ length: 6 }, (_, i) => { const a = i * 60 - 90, [x, y] = polar(100, 100, a, 48), [l, m] = polar(x, y, a - 48, 28), [n, o] = polar(x, y, a + 48, 28); return `M${r1(l)} ${r1(m)}L${r1(x)} ${r1(y)}L${r1(n)} ${r1(o)}` }), []],
  sun: [[ring(100, 100, 42)], Array.from({ length: 12 }, (_, i) => { const [x, y] = polar(100, 100, i * 30, 60), [u, v] = polar(100, 100, i * 30, i % 2 ? 76 : 92); return `M${r1(x)} ${r1(y)}L${r1(u)} ${r1(v)}` }), []],
  star: [[star(100, 106, 88)], [star(100, 106, 54)], [spark(180, 34, 11), spark(22, 40, 8)]],
  bolt: [['M116 8L42 112H92L76 192L160 78H108Z'], [], [spark(168, 158, 10), spark(34, 48, 8)]],
  cake: [['M28 178V122C28 112 34 106 44 106H156C166 106 172 112 172 122V178Z', 'M54 106V74H146V106'], ['M28 134C46 152 58 152 76 134S106 152 124 134S154 152 172 134'], ['M78 74V48M100 74V48M122 74V48', 'M78 24C86 34 84 40 78 40S70 34 78 24ZM100 24C108 34 106 40 100 40S92 34 100 24ZM122 24C130 34 128 40 122 40S114 34 122 24Z']],
  book: [['M100 58C80 40 48 36 18 42V154C48 148 80 152 100 170C120 152 152 148 182 154V42C152 36 120 40 100 58Z', 'M100 58V170'], ['M40 72C54 70 66 72 78 78M40 98C54 96 66 98 78 104M160 72C146 70 134 72 122 78M160 98C146 96 134 98 122 104'], []],
  pizza: [['M22 54C72 24 128 24 178 54L100 186Z'], ['M34 74C76 50 124 50 166 74'], [ring(82, 90, 11), ring(120, 96, 11), ring(98, 134, 9)]],
  mic: [['M70 46C70 6 130 6 130 46V94C130 134 70 134 70 94Z'], ['M46 88V98C46 170 154 170 154 98V88', 'M100 152V184M68 186H132'], ['M72 50H128M72 72H128']],
  gift: [['M30 90H170V182H30Z', 'M20 62H180V90H20Z'], ['M100 62V182', 'M100 62C70 58 48 44 58 26C70 10 96 30 100 62C104 30 130 10 142 26C152 44 130 58 100 62Z'], []],
  tree: [['M100 24L138 78H118L152 126H128L168 176H32L72 126H48L82 78H62Z'], ['M100 176V194'], [ring(92, 100, 6), ring(116, 142, 6), ring(76, 150, 6), spark(100, 14, 9)]],
  paw: [['M100 98C126 98 152 128 146 154C140 178 116 164 100 164C84 164 60 178 54 154C48 128 74 98 100 98Z'], [ring(44, 88, 15), ring(78, 54, 17), ring(122, 54, 17), ring(156, 88, 15)], []],
  ball: [[ring(100, 100, 82)], ['M100 18V182M18 100H182M42 42C76 72 76 128 42 158M158 42C124 72 124 128 158 158'], []],
}
const SAME = { cocktail: 'glass', bottle: 'glass', champagne: 'glass', record: 'note', guitar: 'note', piano: 'note', trumpet: 'note', headphones: 'note', drum: 'note', microphone: 'mic', stars: 'star', candles: 'candle', cupcake: 'cake', books: 'book', mug: 'cup', teapot: 'cup', flowers: 'heart', rings: 'heart', cat: 'paw', dog: 'paw', basketball: 'ball', pine: 'tree', fireworks: 'star', bulb: 'bolt' }
export const signFor = (name) => (SIGNS[name] ? name : SAME[name] ?? null)
export const neonColors = (c) => { const n = nights(c); return { wall: mix(n.ground, n.top, 0.35), brick: mix(n.ground, n.ink, 0.075), ground: n.ground, top: n.top, black: n.black, ink: n.ink, one: mix(c.accent, '#ffffff', 0.16), two: n.warm, three: mix(mix(c.main, '#ffffff', 0.25), '#38c6e8', 0.35), core: '#fffaf2' } }
/** The sign in the upper part of the picture. at: its middle and its size in shares of the height and the smaller side. */
export function neon(p, W, H, { sign = 'moon', y = 0.33, size = 0.5, id = 'z', u = 1 } = {}) {
  const [a, b, c] = SIGNS[sign], S = Math.min(W, H * 0.95) * size, k = S / 200, x0 = W / 2 - S / 2, y0 = H * y - S / 2, bw = W / 11, bh = bw * 0.36
  const tubes = [['one', a], ['two', b], ['three', c]].filter(([, l]) => l.length), soft = (tone, d) => [[34, 0.05], [22, 0.09], [13, 0.2]].map(([wide, o]) => path(d, p.line(tone, wide, o))).join(''), lit = (tone, d) => path(d, p.line(tone, 5.6)) + path(d, p.line('core', 2.1, 0.92))
  const wall = `<defs><pattern id="${id}w" width="${r1(bw)}" height="${r1(bh * 2)}" patternUnits="userSpaceOnUse">${path(`M0 0H${r1(bw)}M0 ${r1(bh)}H${r1(bw)}M${r1(bw * 0.25)} 0V${r1(bh)}M${r1(bw * 0.75)} ${r1(bh)}V${r1(bh * 2)}`, p.line('brick', 1.6 * u))}</pattern><radialGradient id="${id}v" cx="0.5" cy="${y}" r="0.75">${p.stop('one', 0, 0.34)}${p.stop('one', 0.35, 0.13)}${p.stop('one', 0.8, 0)}</radialGradient><radialGradient id="${id}d" cx="0.5" cy="${y}" r="0.95">${p.stop('black', 0.3, 0)}${p.stop('black', 1, 0.85)}</radialGradient></defs>`
  return wall + rect(0, 0, W, H, p.fill('wall')) + `<rect width="${W}" height="${H}" fill="url(#${id}w)"/><rect width="${W}" height="${H}" fill="url(#${id}v)"/><rect width="${W}" height="${H}" fill="url(#${id}d)"/>`
    + group(tubes.map(([, l]) => path(l.join(''), p.line('black', 5, 0.5) + ' transform="translate(5 7)"')).join('') + tubes.map(([tone, l]) => soft(tone, l.join(''))).join('') + tubes.map(([tone, l]) => lit(tone, l.join(''))).join(''), `translate(${r1(x0)} ${r1(y0)}) scale(${k.toFixed(4)})`)
}
export const neonSign = (sign, o) => scenic(neon, `A neon sign: a ${sign === 'mic' ? 'microphone' : sign}`, { ...o, sign, more: neonColors })
export const SIGN_NAMES = Object.keys(SIGNS)

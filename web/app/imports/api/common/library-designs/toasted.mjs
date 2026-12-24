// A birthday cake with so many candles that somebody has brought marshmallows. The words stand in the dark above the blaze.
import { SHAPES, brushes, circle, describe, drawing, group, oval, page, part, path, r1, rect, seeded, words } from './kit.mjs'

const C = Object.freeze({ night: '#1b1238', dusk: '#33205c', glow: '#7a2f5e', ember: '#ff5a2c', flame: '#ff9d1f', light: '#ffe08a', cream: '#fff2df', icing: '#ffc9d6', drip: '#f490ac', sponge: '#c9793f', crumb: '#9a5327', jam: '#d62f55', stick: '#a8703f', toast: '#e3a765', mint: '#7be0c8', sky: '#86a8ff' })
const { fill, line, stop } = brushes(C)

/** A candle on (x, y), `h` tall: twisted stripes, a wick and a flame that leans by `lean`. */
function candle(x, y, h, w, color, flame, lean) {
  const id = `c${r1(x)}-${r1(y)}`.replace(/[.-]/g, '_')
  let stripes = ''
  for (let k = -1; k < h / (w * 1.5); k++) stripes += `M${r1(x - w / 2 - 1)} ${r1(y - k * w * 1.5)}L${r1(x + w / 2 + 1)} ${r1(y - k * w * 1.5 - w * 1.1)}`
  const top = y - h
  const f = flame
  return `<clipPath id="${id}"><path d="M${r1(x - w / 2)} ${r1(top)}H${r1(x + w / 2)}V${r1(y)}H${r1(x - w / 2)}Z"/></clipPath>` + rect(x - w / 2, top, w, h, fill(color)) + group(path(stripes, line('cream', w * 0.42)), '', ` clip-path="url(#${id})"`)
    + path(`M${r1(x)} ${r1(top)}V${r1(top - w * 0.6)}`, line('night', w * 0.2))
    + path(`M${r1(x)} ${r1(top - w * 0.2)}C${r1(x - f * 0.42)} ${r1(top - w * 0.2)} ${r1(x - f * 0.4)} ${r1(top - f * 0.62)} ${r1(x + lean)} ${r1(top - f * 1.5)}C${r1(x + f * 0.16)} ${r1(top - f * 0.98)} ${r1(x + f * 0.44)} ${r1(top - f * 0.72)} ${r1(x + f * 0.36)} ${r1(top - f * 0.34)}C${r1(x + f * 0.3)} ${r1(top - w * 0.2)} ${r1(x + f * 0.12)} ${r1(top - w * 0.2)} ${r1(x)} ${r1(top - w * 0.2)}Z`, line('ember', w * 0.42)) + path(`M${r1(x)} ${r1(top - w * 0.2)}C${r1(x - f * 0.42)} ${r1(top - w * 0.2)} ${r1(x - f * 0.4)} ${r1(top - f * 0.62)} ${r1(x + lean)} ${r1(top - f * 1.5)}C${r1(x + f * 0.16)} ${r1(top - f * 0.98)} ${r1(x + f * 0.44)} ${r1(top - f * 0.72)} ${r1(x + f * 0.36)} ${r1(top - f * 0.34)}C${r1(x + f * 0.3)} ${r1(top - w * 0.2)} ${r1(x + f * 0.12)} ${r1(top - w * 0.2)} ${r1(x)} ${r1(top - w * 0.2)}Z`, fill('flame'))
    + path(`M${r1(x)} ${r1(top - w * 0.3)}C${r1(x - f * 0.22)} ${r1(top - w * 0.3)} ${r1(x - f * 0.2)} ${r1(top - f * 0.45)} ${r1(x + lean * 0.4)} ${r1(top - f * 0.86)}C${r1(x + f * 0.1)} ${r1(top - f * 0.55)} ${r1(x + f * 0.24)} ${r1(top - w * 0.3)} ${r1(x)} ${r1(top - w * 0.3)}Z`, fill('light'))
}
/** The cake, its top's middle at (0, 0), 400 wide, with every candle on it. `deep` how far down it goes. */
function cake(deep) {
  const rand = seeded(40)
  const [R, r] = [200, 46]
  // the side of a round cake: every layer bends the way its front edge does
  const bend = (y) => `C${-R * 0.98} ${y + r * 0.76} ${-R * 0.52} ${y + r * 1.02} 0 ${y + r * 1.02}C${R * 0.52} ${y + r * 1.02} ${R * 0.98} ${y + r * 0.76} ${R} ${y}`
  const layer = (y, h, color) => path(`M${-R} ${y}${bend(y)}V${y + h}${bend(y + h).replace(/C(\S+) (\S+) (\S+) (\S+) 0 (\S+)C(\S+) (\S+) (\S+) (\S+) (\S+) (\S+)/, 'C$8 $9 $6 $7 0 $5C$3 $4 $1 $2 $11 $11').replace(/ [\d.-]+ [\d.-]+$/, ` ${-R} ${y + h}`)}Z`, fill(color))
  let out = path(`M${-R} 0V${deep + r}H${R}V0Z`, fill('sponge')) + [48, 128, 208].filter((y) => y < deep).map((y) => layer(y, 13, 'cream') + layer(y + 12, 8, 'jam')).join('')
  for (let i = 0; i < 60; i++) { const [x, y] = [-R + 8 + rand() * (2 * R - 16), 20 + rand() * (deep - 20)]; const at = y - r * Math.sqrt(1 - (x / R) ** 2); if ([48, 128, 208].every((b) => at < b - 8 || at > b + 27)) out += oval(x, y, 2 + rand() * 4, 1.4 + rand() * 1.8, fill('crumb')) }
  // icing that has started to run: a band round the edge, and drips from it
  const front = (x) => r * Math.sqrt(Math.max(0, 1 - (x / R) ** 2))
  const icing = [[-176, 15, 34], [-140, 19, 58], [-104, 14, 36], [-70, 20, 70], [-32, 15, 40], [6, 18, 56], [42, 14, 34], [76, 20, 72], [116, 15, 44], [148, 18, 62], [180, 13, 32]].map(([x, w, n]) => path(`M${x} ${r1(front(x) + 8)}V${r1(front(x) + n - w / 2)}`, line('icing', w))).join('')
  out += path(`M${-R} 0V16${bend(16)}V0Z`, fill('icing')) + icing + oval(0, 0, R, r, fill('icing')) + oval(0, 3, R - 14, r - 8, fill('drip', 0.5))
  // candles from the back of the cake to the front, in rows that follow its round top
  const colors = ['mint', 'sky', 'ember', 'drip', 'jam']
  const rows = [[-31, 9], [-14, 11], [4, 11], [22, 9]]
  let n = 0
  for (const [y, many] of rows) {
    const half = Math.sqrt(1 - (y / r) ** 2) * (R - 22)
    for (let i = 0; i < many; i++) {
      const x = -half + (2 * half * (i + 0.5)) / many + (rand() - 0.5) * 8
      out += candle(x, y + (rand() - 0.5) * 5, 74 + rand() * 26, 9, colors[(n * 3 + (n >> 2)) % 5], 29 + rand() * 9, -x * 0.03 + (rand() - 0.5) * 10)
      n++
    }
  }
  return out
}
/** Two marshmallows on a stick that comes in from the right, the first one done. */
const marshmallow = () => path('M-62 12L420 -118', line('stick', 8)) + path('M-60 9L420 -121', line('toast', 2.4))
  + group(rect(-46, -28, 58, 56, fill('cream'), 15) + path('M-46 6C-30 12 0 12 12 4V13C12 22 6 28 -3 28H-31C-40 28 -46 22 -46 13Z', fill('toast')) + path('M-40 20C-24 25 -6 25 6 18V16C6 24 2 28 -4 28H-31C-36 28 -39 25 -40 20Z', fill('crumb')) + path('M-36 -20H-14', line('light', 5)), 'rotate(-15)')
  + group(rect(16, -27, 56, 54, fill('cream'), 15) + path('M16 12C30 17 60 17 72 10V12C72 21 66 27 57 27H31C22 27 16 21 16 12Z', fill('toast')) + path('M26 -19H46', line('light', 5)), 'rotate(-15)')
/** The light of the blaze on the dark. */
const warmth = (x, y, rx, ry) => `<radialGradient id="warm">${stop('ember', 0, 0.62)}${stop('glow', 0.55, 0.55)}${stop('night', 1, 0)}</radialGradient><ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="url(#warm)"/>`

const PARTS = Object.freeze([
  part('name', 'whose birthday it is', { needed: true, notes: ['name'] }), part('age', 'how old they are turning', { put: (n) => ({ age: n.called ?? `is ${n}.` }) }),
  part('day', 'the day', { needed: true }), part('time', 'what time it starts'), part('place', 'where it is', { needed: true }), part('reply', 'who to reply to, and by when'),
  // (what guests are asked for is theirs to say: without it the line is empty, never marshmallows)
  part('about', 'what guests should know', { asked: false, notes: ['what'], put: (said) => ({ what: said }) }),
])
const SAYS = 'A birthday cake ablaze with forty candles, and two marshmallows toasting over them on a stick'
const HEAD = 'Anton'
const TEXT = 'PT Sans'

function invitation() {
  const shape = SHAPES.invitation
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 17, color: C.cream }
  return [
    page(shape, C.night),
    drawing('cake', { x: 0, y: 300, w: W, h: H - 300, marks: warmth(240, 545, 310, 190) + group(cake(110), 'translate(240 576) scale(1.06)') + group(marshmallow(), 'translate(316 398) scale(0.78)'), palette: C, says: SAYS }),
    words('name', { x: 26, y: -4, w: 428, h: 138, size: 84, font: HEAD, color: C.light, tall: 1, caps: true, valign: 'bottom', role: 'title', one: true, text: 'Ines', y: 0 }),
    words('age', { x: 26, y: 114, w: 428, h: 138, size: 84, font: HEAD, color: C.flame, tall: 1, caps: true, role: 'title', one: true, text: 'is forty.' }),
    words('what', { x: 26, y: 236, w: 428, h: 36, text: 'Please bring marshmallows.', ...small, size: 19, weight: 700, color: C.light }),
    words('day', { x: 26, y: 272, w: 236, h: 34, valign: 'bottom', text: 'Saturday, March 7', ...small, weight: 700 }),
    words('time', { x: 26, y: 306, w: 228, h: 34, text: 'from eight', ...small }),
    words('place', { x: 262, y: 284, w: 192, h: 56, text: 'The back yard\n31 Alder Street', ...small, tall: 1.25 }),
    words('reply', { x: 26, y: 341, w: 228, h: 45, text: 'Tell Omar by March 1\n555 0163', ...small, size: 13.4, tall: 1.2 }),
  ]
}
function story() {
  const shape = SHAPES.story
  const { width: W, height: H } = shape
  const small = { font: TEXT, size: 42, color: C.cream }
  return [
    page(shape, C.night),
    drawing('cake', { x: 0, y: 1050, w: W, h: H - 1050, marks: warmth(540, 1560, 700, 420) + group(cake(190), 'translate(540 1596) scale(2.36)') + group(marshmallow(), 'translate(730 1208) scale(1.7)'), palette: C, says: SAYS }),
    words('name', { x: 60, y: 262, w: 960, h: 298, size: 190, font: HEAD, color: C.light, tall: 1, caps: true, valign: 'bottom', role: 'title', one: true, text: 'Ines' }),
    words('age', { x: 60, y: 506, w: 960, h: 298, size: 190, font: HEAD, color: C.flame, tall: 1, caps: true, role: 'title', one: true, text: 'is forty.' }),
    words('what', { x: 60, y: 794, w: 960, h: 72, text: 'Please bring marshmallows.', ...small, size: 46, weight: 700, color: C.light }),
    words('day', { x: 60, y: 872, w: 536, h: 66, valign: 'bottom', text: 'Saturday, March 7', ...small, weight: 700, size: 40 }),
    words('time', { x: 60, y: 938, w: 530, h: 66, text: 'from eight', ...small }),
    words('place', { x: 600, y: 888, w: 420, h: 120, text: 'The back yard\n31 Alder Street', ...small, tall: 1.25, size: 40 }),
    words('reply', { x: 60, y: 1026, w: 530, h: 104, text: 'Tell Omar by March 1\n555 0163', ...small, size: 35, tall: 1.2 }),
  ]
}

export default Object.freeze({
  slug: 'design-toasted', title: 'Birthday, forty candles', kind: 'invitation', parts: PARTS,
  summary: 'A birthday invitation with forty candles on one cake, and marshmallows toasting over them.',
  description: describe('The name, age, day, time, place and reply line are each a text note of their own, and the cake is one drawing.', 'invitation'),
  synonyms: ['birthday', 'birthday party', 'fortieth', 'cake', 'party'],
  pages: [{ shape: SHAPES.invitation, notes: invitation() }, { shape: SHAPES.story, notes: story() }],
})

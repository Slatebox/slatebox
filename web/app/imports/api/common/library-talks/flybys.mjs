// Earth flybys: the briefs of December 21 and 27, 2026, told in 3D. Distance is the whole point, so the slate is one fan with
// Earth at its corner and the week's passes as far from it as JPL predicts, to scale; the week lies flat, rises as a
// field that runs away into the dark, and comes back to the one pass that is nearest. The numbers are each
// brief's own (NASA JPL, read on its date). brief-telling.mjs plays this in place of the site's package only while the
// package is the one these numbers were read from.
import { talk } from './kit.mjs'
import { circ, poly, r1, rect } from './shapes.mjs'

const INK = '#EEF3FF', DOT = '#FFB648', NEAR = '#FF5D73', EARTH = '#3E8BFF', MIST = '#8FA6D6', LINE = '#3C558F'
/** The predicted distances of the fourteen passes of December 21 to 27, in AU, nearest first. */
export const PASSES = Object.freeze([0.003631, 0.006408, 0.006817, 0.020937, 0.02145, 0.034155, 0.034948, 0.034964, 0.039276, 0.039731, 0.042696, 0.047411, 0.047943, 0.049469])
/** The eight of December 27 to January 2. */
export const PASSES_27 = Object.freeze([0.002771, 0.003629, 0.019273, 0.034937, 0.038364, 0.041441, 0.042028, 0.049152])
const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen']
const WEEKS = {
  '2026-12-21': { passes: PASSES, near: '2026 YP', au: '0.003631 AU', percent: 7, named: 'December 21 to 27', when: 'Dec 21 to 27, 2026', day: 'Dec 27, 2026 (TDB)', read: 'Dec 21, 2026', aside: 860 },
  '2026-12-27': { passes: PASSES_27, near: '2026 YP2', au: '0.002771 AU', percent: 6, named: 'December 27 to January 2', when: 'Dec 27, 2026 to Jan 2, 2027', day: 'Dec 29, 2026 (TDB)', read: 'Dec 27, 2026', aside: 1200 },
}
// which way each lies is not known here: the angles only keep them apart
const ANGLE = [20, -22, 4, -13, 21, 5, -24, 24, -9, 14, -18, 1, 27, -28]
const [CX, CY, FAR, HALF] = [800, 1560, 1500, 34]
const spot = (au, deg) => { const r = (au / 0.05) * FAR, t = (deg * Math.PI) / 180; return [CX + r * Math.sin(t), CY - r * Math.cos(t)] }
const ringOf = (a, b, half = HALF) => {
  const [p, q, s, u] = [spot(b, -half), spot(b, half), spot(a, half), spot(a, -half)].map((at) => at.map(r1).join(' ')), [ra, rb] = [a, b].map((v) => r1((v / 0.05) * FAR))
  return a ? `M${p}A${rb} ${rb} 0 0 1 ${q}L${s}A${ra} ${ra} 0 0 0 ${u}Z` : `M${p}A${rb} ${rb} 0 0 1 ${q}L${CX} ${CY}Z`
}

export function flybys(week = '2026-12-21') {
  const { passes, near: nearest, au: nearestAu, percent, named, when, day, read, aside } = WEEKS[week], total = COUNT[passes.length]
  // how many lie inside 0.01 and 0.03 AU, and the pins past those
  const first = passes.filter((au) => au < 0.01).length, inside = passes.filter((au) => au < 0.03).length, nth = (from, to) => Array.from({ length: to - from }, (_, i) => from + i + 1)
  const w = talk({ name: 'flybys', title: `The closest Earth flyby of ${named}: ${nearest}`, summary: `${total} passes within 0.05 AU of Earth in one week, to scale: the nearest comes to ${percent}% of the way.`, ground: '#050A1A', ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: DOT })
  // the field: five rings, each 0.01 AU deep, Earth in the corner
  for (let i = 4; i >= 0; i -= 1) w.path(`ring-${i + 1}`, ringOf(i / 100, (i + 1) / 100), { fill: ['#1B3270', '#172B62', '#132453', '#0F1D45', '#0B1636'][i], t: 6, border: 3, line: LINE, as: `${(i + 1) / 100} AU` })
  w.path('close-7', ringOf(0, passes[0]), { fill: NEAR, t: 5, b: 7, as: `the first ${percent}%`, form: 'glow' })
  for (let i = 1; i <= 5; i += 1) { const [x, y] = spot(i / 100, HALF); w.text(`ring-t-${i}`, x + 18, y - 40, 230, 80, i === 5 ? '0.05 AU' : `0.0${i}`, { size: i === 5 ? 66 : 56, weight: 700, color: MIST, ax: 'left', b: 2 }) }
  w.path('earth-air', circ(CX, CY, 70), { fill: EARTH, opacity: 0.28, t: 4, b: 7, as: 'air', form: 'glow' })
  w.path('earth', circ(CX, CY, 50), { fill: EARTH, t: 100, b: 12, as: 'Earth', form: 'ball glossy' })
  // how high a pin stands is how close its object comes: from the outer ring, where there is none, up to Earth
  const tall = (au) => r1(30 + (1 - au / 0.05) * 420)
  passes.forEach((au, i) => {
    const [x, y] = spot(au, ANGLE[i])
    w.path(`stem-${i + 1}`, circ(x, y, i ? 5 : 6), { fill: i ? '#B98A45' : NEAR, t: tall(au), b: 7, as: 'pin' })
    w.path(`pass-${i + 1}`, circ(x, y, 16), { fill: i ? DOT : NEAR, t: 32, b: tall(au) + 2, as: 'pass', form: 'ball glow' })
  })
  { const [x, y] = spot(passes[0], ANGLE[0]); w.text('near-au', x + 30, y - 66, 330, 58, nearestAu, { size: 48, weight: 700, color: '#FFFFFF', ax: 'left', b: tall(passes[0]) }); w.text('near-t', x + 30, y - 10, 330, 42, nearest, { size: 34, weight: 700, color: '#FFC2CA', ax: 'left', b: tall(passes[0]) }) }
  w.text('earth-t', CX - 290, CY - 36, 210, 72, 'Earth', { size: 56, weight: 700, color: '#A9C8FF', ax: 'right', b: 2 })
  // the same distances on a ruler, for the last step: read exactly, so it stays flat
  const at = (au) => 50 + (au / 0.05) * 1500, y0 = 3300
  w.strip('rule-line', poly(rect(50, y0, 1500, 8)) + Array.from({ length: 26 }, (_, i) => poly(rect(at(i / 500) - 2, y0 + 8, 4, i % 5 ? 14 : 30))).join(''), { fill: MIST, t: 6, as: 'ruler' })
  for (let i = 0; i <= 5; i += 1) w.text(`rule-t-${i}`, at(i / 100) - 150, y0 + 50, 300, 78, i ? `0.0${i}${i === 5 ? ' AU' : ''}` : 'Earth', { size: 66, weight: 700, color: MIST })
  let last = -1, row = 0
  passes.forEach((au, i) => { const x = at(au); row = x - last < 36 ? row + 1 : 0; if (!row) last = x; w.path(`rule-${i + 1}`, circ(x, y0 - 30 - row * 40, 17), { fill: i ? DOT : NEAR, t: 20, as: 'pass' }) })
  w.path('rule-pin', poly([[at(passes[0]) - 3, y0 - 52], [at(passes[0]) - 3, y0 - 150], [at(passes[0]) + 3, y0 - 150], [at(passes[0]) + 3, y0 - 52]]), { fill: NEAR, t: 8, as: 'pointer' })
  w.text('rule-near', at(passes[0]) - 20, y0 - 232, 900, 76, `${nearest} · ${nearestAu}`, { size: 66, weight: 700, color: '#FFFFFF', ax: 'left' })
  w.text('rule-says', 0, y0 + 160, 1560, 100, `Source: NASA JPL, ${read}`, { size: 66, color: MIST, ax: 'left', ay: 'top' })

  const field = ['ring-*', 'earth*', 'stem-*', 'pass-*'], rule = ['rule-*'], near = ['near-*'], seven = ['close-7']
  const off = [...rule], mine = ['earth', 'earth-air', 'pass-1', 'stem-1']
  // what lies past ring k, with its pins (n: the last pin inside it): away while a step is about what is inside, so nothing is behind its words
  const past = (k, n) => [...[1, 2, 3, 4, 5].filter((i) => i > k).flatMap((i) => [`ring-${i}`, `ring-t-${i}`]), ...passes.flatMap((_, i) => (i >= n ? [`stem-${i + 1}`, `pass-${i + 1}`] : []))]
  const space = (turn, tilt, lens, look = 'night') => ({ turn, tilt, lens, look })
  w.step('title', { see: field, side: 'l', along: 'start', layout: 'title', cover: 1.25, hide: [...off, 'ring-t-*', 'earth-t'], say: { kicker: when, words: `${total}\npasses in\none week`, size: 0.15 }, ms: 3400 })
  w.step('field', { see: field, side: 'r', along: 'start', hide: [...off, 'ring-t-*', 'earth-t'], say: { words: 'All within\n0.05 AU\nof Earth', note: '1 AU is about as far as the Sun.', noteSize: 0.045, size: 0.12 }, ms: 3900 })
  w.step('rise', { see: field, side: 't', cover: 1.5, hide: off, lift: space(-14, 45, 0.9), hold: ['ring-*', 'earth', 'pass-*'], say: { words: 'The taller the pin,\nthe closer it came', size: 0.095 }, ms: 3500 })
  w.step('five', { see: field, side: 'r', along: 'end', out: 0.3, cover: 1.3, hide: [...off, 'ring-t-*', ...past(3, inside)], lift: space(-20, 40, 1), lit: ['earth', 'ring-1', 'ring-2', 'ring-3', ...nth(0, inside).map((i) => `stem-${i}`), ...nth(0, inside).map((i) => `pass-${i}`)], hold: nth(0, inside).map((i) => `pass-${i}`), dim: 0.25, say: { words: `${COUNT[inside]} inside\n0.03 AU`, size: 0.13 }, ms: 3700 })
  w.step('nine', { see: field, side: 't', along: 'end', out: 0.2, cover: 1.6, hide: off, lift: space(22, 45, 0.9), lit: ['ring-4', 'ring-5', 'ring-t-4', 'ring-t-5', ...nth(inside, passes.length).flatMap((i) => [`stem-${i}`, `pass-${i}`])], hold: ['ring-5', ...nth(inside, passes.length).map((i) => `pass-${i}`)], dim: 0.25, say: { words: `${COUNT[passes.length - inside]} farther out`, size: 0.13 }, ms: 3300 })
  w.step('nearest', { aside: [0, aside], see: field, side: 'r', along: 'end', out: 0.45, cover: 1.6, hide: [...off, 'earth-t', 'ring-t-1', ...past(1, first)], only: near, lift: space(-22, 38, 1), lit: [...mine, ...near, 'ring-1'], hold: ['earth', 'pass-1', 'near-au'], dim: 0.15, say: { kicker: day, words: `The closest:\n${nearest}`, size: 0.12 }, ms: 4300 })
  w.step('seven', { see: field, side: 'b', along: 'start', hide: [...off], only: seven, lift: space(0, 16, 0.5, 'dusk'), lit: ['close-7', 'earth', 'pass-1', 'ring-5', 'ring-t-5'], hold: ['ring-*', 'earth'], dim: 0.62, say: { words: `About ${percent}% of the\nway to 0.05 AU`, size: 0.13 }, ms: 3800 })
  w.step('ruler', { see: rule, alone: rule, side: 'b', broad: 0.94, layout: 'finale', say: { words: 'Near is not\nthe same as risky', size: 0.15 }, ms: 5200 })
  return w
}

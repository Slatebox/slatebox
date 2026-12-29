// A third region gets a front door: the brief of December 18, 2026, told in 3D. One database lies under everything; three
// regions stand on it. Two have a door for applications, the third only watched; now its door opens too. The facts are the
// brief's own (AWS, read December 18, 2026). brief-telling.mjs plays this in place of the site's package only while the package
// is the one they were read from.
import { ROLE_ICONS } from '../architecture/role-icons.mjs'
import { talk } from './kit.mjs'
import { cap, circ, hole, ngon, poly, rect } from './shapes.mjs'

const INK = '#EAF2FF', BLUE = '#5AA7FF', TEAL = '#38E0C0', GOLD = '#FFB547', NIGHT = '#0A1024', SLAB = '#1A2A55', SIDE = '#2A3F78', MIST = '#9DB2DE'
const glyph = (key) => ({ name: key, d: ROLE_ICONS[key].d, fillRule: ROLE_ICONS[key].fillRule === 'evenodd' ? 'evenodd' : 'nonzero' })
const REGIONS = [['a', 330, 440], ['b', 800, 330], ['c', 1270, 440]]

export function dsql() {
  const w = talk({ name: 'dsql', title: 'A third region gets a front door', summary: 'Aurora DSQL can now run three active regions: the one that only watched accepts reads and writes too.', ground: NIGHT, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: GOLD })
  // the database: one disc in two layers, under all three
  w.path('base', circ(800, 570, 800, 560), { fill: '#152450', t: 26, as: 'one database' })
  w.path('base-rim', circ(800, 570, 740, 508), { fill: SLAB, t: 26, b: 26, as: 'one database', form: 'slab' })
  w.path('base-ring', circ(800, 890, 104) + hole(800, 890, 86), { fill: TEAL, t: 8, b: 52, as: 'the database', form: 'glow' })
  w.shape('base-icon', glyph('database'), 748, 838, 104, 104, { fill: TEAL, t: 44, b: 52 })
  w.text('base-t', 920, 856, 340, 68, 'One database', { size: 50, weight: 700, color: TEAL, ax: 'left', b: 53 })
  REGIONS.forEach(([id, x, y], i) => {
    // a building with a front: its door is on the side the viewer sees
    w.path(`${id}-house`, poly(ngon(x, y, 132, 6, 0)), { fill: SIDE, t: 190, b: 52, as: `region ${i + 1}` })
    w.path(`${id}-roof`, poly(ngon(x, y, 108, 6, 0)), { fill: '#4664B5', t: 12, b: 242, as: 'roof' })
    w.text(`${id}-t`, x - 100, y - 50, 200, 100, `Region\n${i + 1}`, { size: 52, weight: 700, color: INK, b: 255 })
    // the way in: a gate against its front, a lit path, and the application that uses it
    const open = (name, color) => {
      w.path(`${name}-gate`, poly([[x - 72, y + 118], [x + 72, y + 118], [x + 72, y + 158], [x + 40, y + 158], [x + 40, y + 134], [x - 40, y + 134], [x - 40, y + 158], [x - 72, y + 158]]), { fill: color, t: 130, b: 52, as: 'front door' })
      w.path(`${name}-path`, poly(rect(x - 34, y + 162, 68, 70)), { fill: color, t: 6, b: 52, as: 'way in', form: 'glow' })
      w.path(`${name}-app`, cap(x - 96, y + 238, 192, 70), { fill: INK, t: 26, b: 52, text: 'Your app', size: 34, weight: 700, color: NIGHT, as: 'an application' })
      w.link(`${name}-app`, `${id}-house`, { color, width: 9 })
    }
    open(id === 'c' ? 'c-new' : id, id === 'c' ? TEAL : GOLD)
  })
  // a copy of the whole database, standing on each region when that is said
  REGIONS.forEach(([id, x, y]) => { for (let i = 0; i < 3; i += 1) w.path(`copy-${id}-${i}`, circ(x, y, 84), { fill: i % 2 ? '#1E8F86' : TEAL, t: 40, b: 256 + i * 46, as: 'a full copy', form: 'cylinder' }) })
  // what the witness did: keep the log
  w.path('c-shut', poly(rect(1270 - 72, 440 + 118, 144, 34)), { fill: '#6B7799', t: 130, b: 52, as: 'no door' })
  for (let i = 0; i < 4; i += 1) w.path(`c-log-${i}`, poly(rect(1300 + i * 6, 640 - i * 4, 130, 150)), { fill: i % 2 ? '#C9D4EE' : INK, t: 12, b: 52 + i * 15, as: 'log' })

  const now = ['c-new-*'], was = ['c-shut', 'c-log-*'], all = ['base*', 'a-*', 'b-*', 'c-*'], copies = ['copy-*']
  const seat = (turn, tilt, lens, look) => ({ turn, tilt, lens, look })
  w.step('title', { see: all, side: 'l', along: 'start', layout: 'title', cover: 1, only: was, hide: [...now, 'a-app', 'b-app', 'base-t', 'a-t', 'b-t', 'c-t'], say: { kicker: 'AWS · December 18, 2026', words: 'The region\nwith no door', size: 0.12 }, ms: 3400 })
  w.step('before', { see: all, side: 'l', along: 'end', cover: 1.45, broad: 1, only: was, hide: now, lift: seat(-18, 44, 0.7, 'night'), lit: ['a-*', 'b-*', 'base*', 'c-house', 'c-roof', 'c-t'], hold: ['a-house', 'b-house', 'c-house', 'a-app', 'c-log-0'], dim: 0.4, say: { words: 'Three regions,\ntwo ways in', size: 0.1 }, ms: 3700 })
  w.step('witness', { see: all, side: 'r', along: 'start', cover: 1.6, tall: 'b', under: ['base-ring'], only: was, hide: [...now, 'base-t'], lift: seat(20, 38, 1, 'night'), lit: ['c-house', 'c-roof', 'c-t', 'c-shut', 'c-log-*'], hold: ['c-house', 'c-shut', 'c-log-*'], dim: 0.15, say: { words: 'The third kept\nthe logs', note: 'Encrypted transaction logs, no client endpoint', size: 0.1 }, ms: 3400 })
  w.step('open', { see: all, side: 'r', along: 'end', cover: 1.6, tall: 'b', under: ['base-ring'], only: now, hide: [...was, 'base-t'], lift: seat(4, 40, 1, 'dusk'), lit: ['c-*'], hold: ['c-house', 'c-new-gate', 'c-new-app'], dim: 0.15, say: { words: 'Now it takes reads\nand writes', size: 0.1 }, ms: 3700 })
  w.step('three', { see: all, side: 't', along: 'end', cover: 1.3, only: now, hide: was, lift: { move: 'follow', ...seat(-20, 42, 0.7, 'day') }, hold: ['a-house', 'b-house', 'c-house', 'a-app', 'c-new-app', 'base-icon'], say: { words: '3 front doors,\none database', size: 0.1 }, ms: 4200 })
  w.step('high', { see: all, side: 'r', along: 'middle', cover: 1.15, broad: 1, only: [...now, ...copies], hide: [...was, 'base-t', 'base-icon', 'base-ring', '*-app'], lift: seat(2, 16, 0.5, 'day'), lit: ['base-*', 'a-house', 'a-roof', 'b-house', 'b-roof', 'c-house', 'c-roof', ...copies], hold: ['a-house', 'b-house', 'c-house', ...copies], dim: 0.4, say: { words: 'Each holds\na full copy', size: 0.09 }, ms: 3200 })
  w.step('end', { see: all, side: 'b', along: 'end', layout: 'finale', only: now, hide: [...was, 'a-app', 'b-app', 'c-new-app', 'base-t', 'a-t', 'b-t', 'c-t'], say: { kicker: '2 endpoints, now 3', words: 'Which one will\nyour users reach first?', note: 'Test its latency before you roll out.\nAWS, December 18, 2026.', noteSize: 0.04, size: 0.076 }, ms: 5000 })
  return w
}

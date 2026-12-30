// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "400 people come on Saturday": the plan of a repair fair is a long email, until an agent draws it as a hall and the person who
// knows the hall says what no email says: one door sticks. Then the queue would stand on the wheelchair route, and is turned. The
// fair, Ines, the hall and every number in it are made up.
import { talk } from './kit.mjs'
import { cap, circ, poly, rect } from './shapes.mjs'

const G = '#47203C', INK = '#FFF6EA', GOLD = '#FFC45A', CORAL = '#FF6F52', MINT = '#6FDDB0', SKY = '#8FC8F4', FLOOR = '#F6E8D6', WALL = '#A67A97', STREET = '#6B4460', DARK = '#26101F', PLUM = '#5B2B4D', LILAC = '#CDB4FF'
/** The mark's five blocks (public/brand/slatebox.svg), in a box of 50 by 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]
const TABLES = ['Bikes', 'Lamps', 'Clothes', 'Toys', 'Radios'], tableAt = (i) => [90 + i * 380, 130]
const POWER = [[300, 640], [1000, 640], [1700, 640]]
const bar = ([ax, ay], [bx, by], w = 40) => { const l = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / l) * (w / 2), ny = ((bx - ax) / l) * (w / 2); return poly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]) }
/** A pointer with a name, as people and agents have one on a slate. */
const pointer = (w, id, x, y, name, color, b, s = 3) => {
  const wide = name.length * 32 + 76
  w.path(`${id}-arrow`, poly([[0, 0], [0, 46], [12, 36], [21, 56], [31, 52], [22, 32], [38, 31]].map(([a, c]) => [x + a * s, y + c * s])), { fill: color, t: 16, b, as: 'pointer' })
  w.path(`${id}-tag`, cap(x + 92, y + 142, wide, 92), { fill: color, t: 16, b, as: 'name', text: name, size: 54, weight: 700, color: DARK })
}
const people = (w, id, spots, fill, b = 10) => w.strip(id, spots.map(([x, y]) => circ(x, y, 30)).join(''), { fill, t: 96, b, as: 'people waiting' })
const run = (n, at) => Array.from({ length: n }, (_, i) => at(i))

export function saturday() {
  const w = talk({ name: 'saturday', title: '400 people come on Saturday', summary: 'An event plan as a long email becomes a hall on a slate: a door that sticks, a queue on the wheelchair route, five tables on one power box.', ground: G, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: GOLD })
  // the crowd before one door
  w.path('crowd-street', poly(rect(-3000, 0, 1500, 1000)), { fill: STREET, t: 12, as: 'the street' })
  w.path('crowd-wall-l', poly(rect(-3000, -60, 600, 70)), { fill: WALL, t: 420, as: 'the wall' }); w.path('crowd-wall-r', poly(rect(-2160, -60, 660, 70)), { fill: WALL, t: 420, as: 'the wall' })
  w.path('crowd-door', poly(rect(-2400, -60, 240, 60)), { fill: GOLD, t: 340, as: 'the door' })
  const spots = run(96, (i) => { const r = Math.floor(i / 12), c = i % 12; return [-2890 + c * 112 + ((r * 37 + c * 13) % 41) - 20, 110 + r * 108 + ((c * 29) % 37) - 18] })
  for (const [k, color] of [CORAL, SKY, GOLD, MINT].entries()) w.strip(`crowd-${k}`, spots.filter((_, i) => (i * 7 + Math.floor(i / 12)) % 4 === k).map(([x, y]) => circ(x, y, 34)).join(''), { fill: color, t: 110, b: 12, as: 'people' })
  // the plan, as it came
  w.path('mail', poly(rect(-2900, 1700, 1080, 1420)), { fill: '#FFFDF7', t: 24, as: 'a long email' })
  w.text('mail-s', -2820, 1750, 920, 110, 'Re: Re: Saturday, final (2)', { size: 62, weight: 700, color: DARK, ax: 'left', b: 25 })
  w.strip('mail-rows', run(22, (i) => cap(-2820, 1900 + i * 52, i % 6 === 5 ? 380 : 700 + ((i * 83) % 9) * 24, 26)).join(''), { fill: '#C9BAC4', t: 10, b: 24, as: 'lines and lines' })
  // the hall
  w.path('hall-slate', poly(rect(-160, -330, 2320, 2140)), { fill: PLUM, t: 10, as: 'the slate' })
  MARK.forEach(([x, y, a, b], i) => w.path(`hall-mark-${i}`, poly(rect(-60 + x * 2.2, -212 + y * 2.2, a * 2.2, b * 2.2)), { fill: '#F2A541', t: 8, b: 10, as: 'Slatebox' }))
  w.text('hall-name', 30, -265, 1500, 110, 'Repair fair, Saturday', { size: 88, weight: 700, color: INK, ax: 'left', b: 12 })
  w.path('hall-floor', poly(rect(0, 0, 2000, 1200)), { fill: FLOOR, t: 12, b: 10, as: 'the hall' })
  w.strip('hall-walls', [[-40, -40, 2080, 44], [-40, 0, 44, 1240], [1996, 0, 44, 1240], [0, 1196, 240, 44], [620, 1196, 660, 44], [1780, 1196, 220, 44]].map((one) => poly(rect(...one))).join(''), { fill: WALL, t: 110, b: 10, as: 'the walls' })
  TABLES.forEach((name, i) => { const [x, y] = tableAt(i); w.path(`hall-table-${i}`, poly(rect(x, y, 300, 190)), { fill: '#E9A98F', t: 80, b: 22, as: `${name} table`, text: name, size: 66, weight: 700, color: DARK }) })
  POWER.forEach(([x, y], i) => w.path(`hall-power-${i}`, poly(rect(x - 85, y - 60, 170, 120)), { fill: GOLD, t: 60, b: 22, as: 'a power box', text: 'Power', size: 50, weight: 700, color: DARK }))
  w.path('hall-desk', cap(880, 880, 400, 150), { fill: LILAC, t: 80, b: 22, as: 'the welcome desk', text: 'Welcome', size: 66, weight: 700, color: DARK })
  w.path('ramp', poly(rect(1430, 1250, 370, 292)), { fill: SKY, t: 14, b: 10, as: 'the ramp' })
  w.path('ramp-t', poly(rect(1430, 1540, 370, 200)), { fill: SKY, t: 14, b: 10, as: 'the ramp', text: 'Wheelchair\nroute', size: 62, weight: 700, color: DARK })
  // its front alone, for the steps about the queue
  w.path('front-street', poly(rect(480, 1200, 1520, 560)), { fill: PLUM, t: 10, as: 'the street' })
  w.path('front-floor', poly(rect(480, 900, 1520, 300)), { fill: FLOOR, t: 12, b: 10, as: 'the hall' })
  w.strip('front-walls', [[620, 1196, 660, 44], [1780, 1196, 220, 44], [1996, 900, 44, 340]].map((one) => poly(rect(...one))).join(''), { fill: WALL, t: 110, b: 10, as: 'the walls' })
  w.path('west-street', poly(rect(-160, 1200, 1320, 600)), { fill: PLUM, t: 10, as: 'the street' })
  w.path('west-floor', poly(rect(0, 860, 1160, 340)), { fill: FLOOR, t: 12, b: 10, as: 'the hall' })
  w.strip('west-walls', [[0, 1196, 240, 44], [620, 1196, 540, 44], [-40, 860, 44, 380]].map((one) => poly(rect(...one))).join(''), { fill: WALL, t: 110, b: 10, as: 'the walls' })
  // the queue: as the email has it, on the ramp, and turned along the wall
  people(w, 'plan-q', run(13, (i) => (i < 6 ? [430, 1290 + i * 78] : [430 + 78 * (i - 5), 1680])), GOLD)
  people(w, 'bad-q', run(18, (i) => i < 9 ? [1510 + (i % 3) * 105, 1296 + Math.floor(i / 3) * 76] : [1400 - (i - 9) * 78, 1372]), CORAL, 24)
  people(w, 'good-q', run(18, (i) => (i < 12 ? [1345 - i * 78, 1300] : [487 + (i - 11) * 78, 1400])), MINT)
  // what only Ines knows
  w.path('stick', poly(rect(200, 950, 460, 216)), { fill: CORAL, t: 40, b: 60, as: 'a note', text: 'This door\nsticks', size: 67, weight: 700, color: DARK })
  // five tables on one box, and shared out
  const from = (i) => { const [x, y] = tableAt(i); return [x + 150, y + 185] }
  TABLES.forEach((_, i) => w.path(`one-box-${i}`, bar(from(i), [POWER[1][0] + (i - 2) * 26, POWER[1][1] - 55]), { fill: CORAL, t: 24, b: 22, as: 'a cable' }))
  TABLES.forEach((_, i) => { const k = [0, 0, 1, 2, 2][i]; w.path(`three-boxes-${i}`, bar(from(i), [POWER[k][0] + (i === 1 || i === 4 ? 30 : i === 2 ? 0 : -30), POWER[k][1] - 55]), { fill: MINT, t: 24, b: 22, as: 'a cable' }) })
  pointer(w, 'agent', 1300, 800, "Ines's agent", LILAC, 180); pointer(w, 'ines', 640, 1010, 'Ines', GOLD, 180); pointer(w, 'turns', 820, 1440, 'Ines', GOLD, 180); pointer(w, 'counts', 1070, 670, "Ines's agent", LILAC, 180)
  // what to say to your own agent
  w.path('try', poly(rect(3400, 100, 1560, 700)), { fill: PLUM, border: 6, line: GOLD, t: 18, as: 'what to ask' })
  w.text('try-t', 3470, 160, 1420, 580, '“Draw this email\nas our hall. Show me\nwhat could go wrong\non the day.”', { size: 114, weight: 700, color: GOLD, ax: 'left', b: 19 })

  // the scenes lie in rows, in the order the story is told in, for somebody who opens the slate before the presentation
  w.move(['crowd-*'], 4380, 240)
  w.move(['mail', 'mail-*'], 7780, -1700)
  w.move(['hall-*', 'ramp', 'ramp-*', 'front-*', 'west-*', 'plan-*', 'bad-*', 'good-*', 'stick', 'one-*', 'three-*', 'agent-*', 'ines-*', 'turns-*', 'counts-*'], 2110, 2340)
  w.move(['try', 'try-*'], -2150, 4660)
  const P = { crowd: ['crowd-*'], mail: ['mail*'], hall: ['hall-*'], front: ['front-*'], west: ['west-*'], ramp: ['ramp', 'ramp-t'], plan: ['plan-q'], bad: ['bad-q'], good: ['good-q'], stick: ['stick'], one: ['one-box-*'], shared: ['three-boxes-*'], agent: ['agent-*'], ines: ['ines-*'], turns: ['turns-*'], counts: ['counts-*'], tries: ['try*'] }
  const only = (...keep) => ({ hide: Object.entries(P).filter(([k]) => !keep.includes(k)).flatMap(([, g]) => g) })
  const seat = (turn, tilt, near = 1, more = {}) => { const scene = { set: true, exact: 'deck', look: 'dusk', turn, tilt, near, light: { from: 130, high: 48, strength: 1.35, warmth: 0.3 }, ...more }; return { ...scene, auto: scene } } // the author's own scene, also what "Back to automatic" gives back
  w.step('title', { see: P.crowd, ...only('crowd'), side: 'l', along: 'middle', layout: 'title', lift: seat(-22, 52, 1), say: { kicker: 'This Saturday', words: '400 people.\nOne door.\nIt sticks.', size: 0.12 }, ms: 5000 })
  w.step('mail', { see: P.mail, ...only('mail'), side: 'l', along: 'middle', lift: seat(20, 40, 1), say: { words: 'Nobody saw it\nin the plan', note: 'The plan is a long email.', size: 0.1 }, ms: 5500 })
  w.step('hall', { aside: [-12, -714], see: ['hall-slate'], ...only('hall', 'ramp', 'plan', 'agent'), side: 'l', along: 'middle', lift: seat(-18, 42, 1.1), say: { kicker: 'In Slatebox', words: 'Ines’s agent\ndraws it\nas the hall', size: 0.1 }, ms: 7000 })
  w.step('knows', { aside: [-905, -381], see: ['west-*', 'plan-q'], ...only('west', 'plan', 'stick', 'ines'), side: 'l', along: 'middle', lift: seat(18, 46, 1.1), say: { words: 'Ines knows\nthat door', size: 0.12 }, ms: 5500 })
  w.step('ramp', { aside: [-1353, 309], see: ['front-*', 'ramp', 'bad-q'], ...only('front', 'ramp', 'bad'), side: 'l', along: 'middle', lift: seat(-26, 46, 1.08), say: { words: 'The queue\nblocks\nwheelchairs', size: 0.11 }, ms: 6500 })
  w.step('turn', { aside: [2892, -1511], see: ['front-*', 'ramp', 'good-q'], ...only('front', 'ramp', 'good', 'turns'), side: 'l', along: 'middle', lift: seat(18, 48, 1.08), say: { words: 'She turns\nit along\nthe wall', size: 0.12 }, ms: 6000 })
  w.step('power', { aside: [3457, 314], see: ['hall-table-*', 'hall-power-*'], ...only('hall', 'ramp', 'one', 'counts', 'good'), side: 'l', along: 'middle', lift: seat(-14, 46, 1.35), say: { kicker: 'Her agent counts', words: 'Five tables\non one\npower box', size: 0.11 }, ms: 6500 })
  w.step('open', { aside: [4727, 881], see: ['hall-slate'], ...only('hall', 'ramp', 'good', 'shared', 'stick'), side: 'l', along: 'middle', lift: seat(12, 36, 1.1), say: { kicker: 'Saturday, 10:00', words: 'Doors open', size: 0.13 }, ms: 6000 })
  w.step('try', { see: P.tries, ...only('tries'), side: 'l', along: 'middle', layout: 'finale', lift: seat(10, 26, 0.98), say: { kicker: 'Try it on your event', words: 'slatebox.com\n/films/saturday', note: 'The fair and Ines are made up.', size: 0.085 }, ms: 7000 })
  return w
}

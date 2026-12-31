// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Where does our data go?": a customer asks a small company, by Friday. The company, Noor and the customer are made up; what the
// slate says is not: this is what Slatebox's own reader draws from such a docker-compose file (`security.draw`, six parts and seven
// connections), and the eleven questions its checks then ask (api/common/security): what data each connection carries and each store
// holds, and how web and api speak. It says nothing of Slatebox's own data.
import { talk } from './kit.mjs'
import { cap, circ, holePoly, poly, rect } from './shapes.mjs'

const G = '#0D2B45', INK = '#F3F8FC', SKY = '#6EC8F2', DEEP = '#133A5B', SUN = '#FFC93C', CORAL = '#FF6F59', MINT = '#6FE0B0', DARK = '#08192A', WHITE = '#F7FBFE', LINE = '#4E86AD'
/** The six parts its code runs, as the reader names them, with where they stand and what they are. */
const PARTS = [['web', 0, 330, 'app'], ['api', 620, 330, 'app'], ['worker', 620, 860, 'app'], ['db', 1240, 60, 'store'], ['files', 1240, 460, 'store'], ['queue', 1240, 860, 'store']]
const LINES = [['web', 'api'], ['api', 'db'], ['api', 'files'], ['api', 'queue'], ['worker', 'db'], ['worker', 'files'], ['worker', 'queue']]
const W = 340, H = 200, mid = Object.fromEntries(PARTS.map(([id, x, y]) => [id, [x + W / 2, y + H / 2]]))
/** The mark's five blocks (public/brand/slatebox.svg), in a box of 50 by 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]
/** A pointer with a name, as people and agents have one on a slate. */
const pointer = (w, id, x, y, name, color, b, s = 2.6) => {
  const wide = name.length * 28 + 76
  w.path(`${id}-arrow`, poly([[0, 0], [0, 46], [12, 36], [21, 56], [31, 52], [22, 32], [38, 31]].map(([a, c]) => [x + a * s, y + c * s])), { fill: color, t: 14, b, as: 'pointer' })
  w.path(`${id}-tag`, cap(x + 80, y + 122, wide, 80), { fill: color, t: 14, b, as: 'name', text: name, size: 46, weight: 700, color: DARK })
}
/** A connection as a flat bar between the edges of two parts. */
const bar = ([ax, ay], [bx, by], w = 40) => { const l = Math.hypot(bx - ax, by - ay), nx = (-(by - ay) / l) * (w / 2), ny = ((bx - ax) / l) * (w / 2); return poly([[ax + nx, ay + ny], [bx + nx, by + ny], [bx - nx, by - ny], [ax - nx, ay - ny]]) }
/** From x at the edge of a part, up or down to a height of its own, and out to the companies outside. */
const elbow = (x, from, y) => poly(y < from ? [[x - 20, from], [x - 20, y - 20], [2060, y - 20], [2060, y + 20], [x + 20, y + 20], [x + 20, from]] : [[x - 20, from], [x - 20, y + 20], [2060, y + 20], [2060, y - 20], [x + 20, y - 20], [x + 20, from]])
const right = (id) => [mid[id][0] + W / 2, mid[id][1]], left = (id) => [mid[id][0] - W / 2, mid[id][1]]
const between = ([a, b], t = 0.5) => { const [p, q] = [right(a), left(b)]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t] }

export function dataflow() {
  const w = talk({ name: 'dataflow', title: 'Where does our data go? By Friday', summary: 'A customer asks where their data goes. The agent draws it from the code, and the team fills in what code can’t show.', ground: G, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: SUN })
  // the customer's letter
  w.path('mail', poly(rect(-2900, 0, 1300, 860)), { fill: WHITE, t: 30, as: 'a letter' })
  w.text('mail-t', -2810, 60, 1180, 500, 'Where does\nour data go?', { size: 158, weight: 700, color: DARK, ax: 'left', b: 31 })
  w.path('mail-due', cap(-2810, 640, 620, 150), { fill: CORAL, t: 40, b: 30, as: 'when', text: 'By Friday', size: 92, weight: 700, color: DARK })
  // the old picture: a drawer full of drawings nobody trusts
  for (let i = 0; i < 9; i += 1) w.path(`old-${i}`, poly(rect(-2850 + i * 45, 1500 + i * 24, 900, 620)), { fill: ['#B8C7D3', '#A9BAC8', '#C6D2DB'][i % 3], t: 12, b: i * 62, as: 'an old drawing' })
  w.path('old-top', poly(rect(-2850 + 9 * 45, 1500 + 9 * 24, 900, 620)), { fill: '#D5DEE5', t: 12, b: 9 * 62, as: 'the newest one', text: 'architecture\n_final_v3.png', size: 104, weight: 700, color: '#51626F' })
  // what the code runs
  w.path('floor', poly(rect(-110, -400, 1800, 1570)), { fill: DEEP, t: 10, as: 'what the code runs' })
  MARK.forEach(([x, y, a, b], i) => w.path(`floor-mark-${i}`, poly(rect(-10 + x * 2, -300 + y * 2, a * 2, b * 2)), { fill: '#F2A541', t: 6, b: 10, as: 'Slatebox' }))
  w.text('floor-t', 70, -355, 1400, 110, 'Where our data goes', { size: 80, weight: 700, color: INK, ax: 'left', b: 12 })
  pointer(w, 'agent', 60, 880, "Noor's agent", '#C9B8FF', 200); pointer(w, 'noor', 1960, 400, 'Noor', CORAL, 60)
  LINES.forEach((line, i) => w.path(`line-${i}`, bar(right(line[0]), left(line[1])), { fill: LINE, t: 22, b: 10, as: line.join(' to ') }))
  for (const [id, x, y, kind] of PARTS) w.path(`part-${id}`, kind === 'store' ? cap(x, y, W, H) : poly(rect(x, y, W, H)), { fill: kind === 'store' ? SKY : WHITE, t: kind === 'store' ? 120 : 160, b: 10, as: id, text: id, size: 84, weight: 700, color: DARK })
  // eleven questions: one on each connection, one more on the first, one on each store
  const asks = [...LINES.map((line, i) => between(line, [0.3, 0.62, 0.62, 0.3, 0.3, 0.62, 0.62][i])), between(LINES[0], 0.78), ...['db', 'files', 'queue'].map((id) => [mid[id][0] + W / 2 - 24, mid[id][1] - H / 2 + 18])]
  asks.forEach(([x, y], i) => w.path(`ask-${i}`, circ(x, y, 52), { fill: SUN, t: 60, b: i > 7 ? 132 : 60, as: `question ${i + 1}`, form: 'cylinder', text: '?', size: 65, weight: 700, color: DARK }))
  // the same, answered
  asks.forEach(([x, y], i) => w.path(`told-${i}`, circ(x, y, 46), { fill: MINT, t: 40, b: i > 7 ? 132 : 40, as: `answer ${i + 1}`, form: 'cylinder' }))
  // outside: the two companies the team knows of
  w.path('wall-a', poly(rect(1760, -400, 84, 1570)), { fill: '#7FA3BD', t: 90, as: 'where ours ends' })
  for (const [id, y, says] of [['cards', -180, 'Card\npayments'], ['mailer', 850, 'Email\nsender']]) w.path(`out-${id}`, poly(rect(2060, y, 480, 320)), { fill: '#C9B8FF', t: 150, as: says.replace('\n', ' '), text: says, size: 92, weight: 700, color: DARK })
  w.path('way-cards', elbow(mid.api[0], 330, -20), { fill: MINT, t: 26, b: 100, as: 'to card payments' })
  w.path('way-mail', elbow(mid.worker[0], 1060, 1118), { fill: MINT, t: 26, b: 100, as: 'to the email sender' })
  // one question, and who can answer it
  w.path('one', poly(rect(2760, 40, 1500, 420)), { fill: SUN, t: 30, as: 'a question' })
  w.text('one-t', 2850, 105, 1340, 290, 'db: say what data\nit holds.', { size: 122, weight: 700, color: DARK, ax: 'left', b: 31 })
  w.path('one-a', poly(rect(3020, 540, 1240, 330)), { fill: MINT, t: 30, as: 'the answer', text: 'Names, emails,\nbookings', size: 103, weight: 700, color: DARK })
  pointer(w, 'one-noor', 4020, 790, 'Noor', CORAL, 60, 3)
  // what to say to your own agent
  w.path('try', poly(rect(2760, 1300, 1560, 740)), { fill: DEEP, border: 6, line: SUN, t: 18, as: 'what to ask' })
  w.text('try-t', 2830, 1365, 1420, 610, '“Draw where our data\ngoes, from our code.\nMark what you\ncan’t see.”', { size: 118, weight: 700, color: SUN, ax: 'left', b: 19 })

  // the scenes lie in rows, in the order the story is told in, for somebody who opens the slate before the presentation
  w.move(['mail', 'mail-*'], 4250, 0)
  w.move(['old-*'], 7670, -1490)
  w.move(['floor', 'floor-*', 'agent-*', 'noor-*', 'line-*', 'part-*', 'ask-*', 'told-*', 'wall-*', 'out-*', 'way-*'], 1870, 1840)
  w.move(['one', 'one-*'], 4920, 2140)
  w.move(['try', 'try-*'], -1490, 3160)
  const P = { mail: ['mail*'], old: ['old-*'], base: ['floor*', 'line-*', 'part-*'], ask: ['ask-*'], told: ['told-*'], out: ['wall-*', 'out-*', 'way-*'], agent: ['agent-*'], noor: ['noor-*'], one: ['one*'], tries: ['try*'] }
  const only = (...keep) => ({ hide: Object.entries(P).filter(([k]) => !keep.includes(k)).flatMap(([, g]) => g) })
  const seat = (turn, tilt, near = 1, more = {}) => { const scene = { set: true, exact: 'deck', look: 'dusk', turn, tilt, near, light: { from: 130, high: 48, strength: 1.35, warmth: 0.1 }, ...more }; return { ...scene, auto: scene } } // the author's own scene, also what "Back to automatic" gives back
  w.step('title', { see: P.mail, ...only('mail'), side: 'l', along: 'middle', layout: 'title', lift: seat(-18, 38, 1), say: { kicker: 'Tuesday, 9:12', words: 'Our biggest\ncustomer wants\nan answer', size: 0.095 }, ms: 5000 })
  w.step('old', { see: P.old, ...only('old'), side: 'l', along: 'middle', lift: seat(24, 62, 1, { glide: { ms: 1300 } }), say: { words: 'We have a drawing.\nNobody trusts it.', size: 0.09 }, ms: 6000 })
  w.step('code', { aside: [-97, -485], see: ['floor'], ...only('base', 'agent'), side: 'l', along: 'middle', lift: seat(-18, 46, 1.08), say: { kicker: 'In Slatebox', words: 'Her agent draws\nit again, from\nthe code', note: 'Six parts, seven connections.', size: 0.088 }, ms: 7000 })
  w.step('asks', { aside: [-231, 537], see: ['floor'], ...only('base', 'ask', 'agent'), side: 'l', along: 'middle', lift: seat(20, 50, 1.08), say: { words: 'And marks what\ncode can’t\nshow', note: '11 questions.', size: 0.095 }, ms: 7000 })
  w.step('one', { see: P.one, ...only('one'), side: 'l', along: 'middle', lift: seat(-16, 36, 1, { glide: { ms: 1300 } }), say: { words: 'Only people\nknow this', size: 0.115 }, ms: 6000 })
  w.step('team', { aside: [1905, 1328], see: ['floor', 'out-*'], ...only('base', 'told', 'out', 'noor'), side: 'l', along: 'middle', lift: seat(-22, 48, 1.1), say: { words: 'Noor’s team\nanswers all 11', note: 'And adds the two companies outside.', size: 0.092 }, ms: 7000 })
  w.step('send', { aside: [4294, 1351], see: ['floor', 'out-*'], ...only('base', 'told', 'out'), side: 'l', along: 'middle', lift: seat(14, 34, 1.1), say: { kicker: 'Thursday, 16:40', words: 'The customer\ngets the slate', size: 0.095 }, ms: 6000 })
  w.step('try', { see: P.tries, ...only('tries'), side: 'l', along: 'middle', layout: 'finale', lift: seat(10, 26, 0.98), say: { kicker: 'Try it on yours', words: 'slatebox.com\n/films/data-flow', note: 'The company is made up.', size: 0.082 }, ms: 7500 })
  return w
}

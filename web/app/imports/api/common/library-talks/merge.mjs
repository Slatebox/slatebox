// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// "Can I merge this?": one real change of 32 files in Slatebox's own repository (cd5fd3239b, December 28, 2026: exports draw
// Chinese, Arabic, emoji and more), as its author's agent draws it on a slate. The files and the lines each changed are git's own.
// The check is real: web/app/scripts/letters/check.mjs with the fonts of the published image (2.93.0), and with those it had before
// the change, which left empty boxes in 20 of its 24 scripts: in 16 every letter, in 4 some. Dana and her question are made up.
import { talk } from './kit.mjs'
import { LETTERS, placedLetter } from './letters-drawn.mjs'
import { cap, circ, holePoly, poly, rect, rot } from './shapes.mjs'

const G = '#1D4A38', INK = '#FBF6EA', GOLD = '#FBC97F', DEEP = '#143529', CORAL = '#FF6B4A', MINT = '#8BE0B0', SKY = '#9CC7E8', SAND = '#D9CBB0', VIOLET = '#C4AEFF', DARK = '#0E2019', PAPER = '#F6F1E4'
/** Its 32 files in the order a review lists them: [the kind, the lines it changed]. */
export const FILES = Object.freeze([
  ['docs', 15], ['build', 2], ['tests', 4], ['tests', 43], ['tests', 18], ['tests', 376], ['tests', 14], ['docs', 8], ['build', 18], ['docs', 1], ['tests', 8], ['build', 19], ['fonts', 92], ['fonts', 97], ['fonts', 114], ['fonts', 30],
  ['server', 46], ['server', 99], ['server', 25], ['server', 142], ['server', 26], ['server', 77], ['server', 182], ['server', 9], ['server', 65], ['server', 55], ['server', 15], ['server', 14], ['server', 9], ['server', 54], ['server', 127], ['server', 10],
])
/** The one that names the fonts an image carries: web/app/scripts/letters/collect.sh, by its place in the list. */
export const CORE = 15
/** The scripts of the check in which letters came out as empty boxes with the fonts before it. */
export const EMPTY = Object.freeze(['Chinese, Simplified', 'Chinese, Traditional', 'Japanese', 'Korean', 'Arabic', 'Thai', 'Bengali', 'Tamil', 'Telugu', 'Gujarati', 'Gurmukhi', 'Kannada', 'Malayalam', 'Sinhala', 'Khmer', 'Lao', 'Myanmar', 'Armenian', 'Georgian', 'Ethiopic'])
const HUE = { server: GOLD, tests: '#A9CDB8', fonts: SKY, build: '#B9A7E8', docs: SAND }, SAYS = { server: 'Server', tests: 'Tests', fonts: 'Fonts', build: 'Build', docs: 'Docs' }
/** The mark's five blocks (public/brand/slatebox.svg), in a box of 50 by 46 round 0, 0. */
const MARK = [[1.6, 15.37, 14.89, 7.45], [-16.49, -18.03, 14.89, 7.45], [1.6, -2.61, 14.89, 14.9], [-25, -7.39, 23.4, 21.27], [1.6, -22.82, 23.4, 17.02]]

/** A pointer with a name, as people and agents have one on a slate. */
const pointer = (w, id, x, y, name, color, b, s = 3.1) => {
  const wide = name.length * 34 + 70
  w.path(`${id}-arrow`, poly([[0, 0], [0, 46], [12, 36], [21, 56], [31, 52], [22, 32], [38, 31]].map(([a, c]) => [x + a * s, y + c * s])), { fill: color, t: 16, b, as: 'pointer' })
  w.path(`${id}-tag`, cap(x + 96, y + 150, wide, 92), { fill: color, t: 16, b, as: 'name', text: name, size: 54, weight: 700, color: DARK })
}

export function merge() {
  const w = talk({ name: 'merge', title: 'Can I merge this? 32 files on one slate', summary: 'A real change of 32 files, drawn on a slate by an agent, and the one question only a person asked.', ground: G, ink: INK, font: 'Space Grotesk', form: 'slab', kickerColor: GOLD })
  // the pile: 32 sheets, one on the other
  FILES.forEach(([kind], i) => { const turn = ((i * 47) % 23) - 11, dx = ((i * 31) % 17) - 8; w.path(`pile-${i}`, poly(rot(rect(-2500 + dx, 60 - dx, 620, 440), -2190, 280, turn)), { fill: i === CORE ? CORAL : HUE[kind], t: 13, b: i * 16, as: 'a file' }) })
  // the list, as a review shows it
  w.path('list-page', poly(rect(-2560, 1500, 1500, 1480)), { fill: DEEP, t: 8, as: 'the list' })
  const row = (i) => cap(-2510, 1550 + i * 44, 560 + ((i * 97) % 11) * 46, 26) + cap(-1330, 1550 + i * 44, Math.max(28, Math.min(220, FILES[i][1] * 1.3)), 26)
  w.strip('list-rows', FILES.map((_, i) => (i === CORE ? '' : row(i))).join(''), { fill: '#6E8F80', t: 10, b: 8, as: 'file names' })
  w.strip('list-one', row(CORE), { fill: '#6E8F80', t: 10, b: 8, as: 'a file name' })
  // the same list once more, beside the check: the flight back to it is short
  const [AX, AY] = [9660, 0], there = (i) => cap(-2510 + AX, 1550 + AY + i * 44, 560 + ((i * 97) % 11) * 46, 26) + cap(-1330 + AX, 1550 + AY + i * 44, Math.max(28, Math.min(220, FILES[i][1] * 1.3)), 26)
  w.path('found-page', poly(rect(-2560 + AX, 1500 + AY, 1500, 1480)), { fill: DEEP, t: 8, as: 'the list' })
  w.strip('found-rows', FILES.map((_, i) => (i === CORE ? '' : there(i))).join(''), { fill: '#6E8F80', t: 10, b: 8, as: 'file names' })
  w.strip('found-one', there(CORE), { fill: CORAL, t: 60, b: 8, as: 'the one that mattered' })
  // the slate: its name at the top, and every file a block, as high as the lines it changed
  w.path('slate-page', poly(rect(-90, -250, 2090, 1160)), { fill: PAPER, t: 14, as: 'a slate' })
  MARK.forEach(([x, y, a, b], i) => w.path(`slate-mark-${i}`, poly(rect(10 + x * 2.2, -158 + y * 2.2, a * 2.2, b * 2.2)), { fill: '#D9822B', t: 8, b: 14, as: 'Slatebox' }))
  w.text('slate-name', 90, -205, 1200, 100, 'Can I merge this?', { size: 78, weight: 700, color: DARK, ax: 'left', b: 15 })
  const at = { server: [0, 0, 4, 4], tests: [800, 0, 3, 2], fonts: [1420, 0, 2, 2], build: [800, 470, 3, 1], docs: [1420, 470, 3, 1] }, seen = {}
  for (const [kind, [x, y, cols, rows]] of Object.entries(at)) {
    const wide = { server: 740, tests: 560, fonts: 500, build: 560, docs: 500 }[kind], pitch = (wide - 40 + 14) / cols
    w.path(`zone-${kind}`, poly(rect(x, y, wide, rows * 142 + 26)), { fill: '#E4DAC2', t: 6, b: 14, as: SAYS[kind] })
    w.text(`zone-${kind}-t`, x, y + rows * 142 + 36, wide, 90, SAYS[kind], { size: 60, weight: 700, color: DARK, ax: 'left', b: 15 })
    FILES.forEach(([k, lines], i) => { if (k !== kind) return; const c = seen[kind] = (seen[kind] ?? -1) + 1, core = i === CORE
      w.path(`file-${i}`, poly(rect(x + 20 + (c % cols) * pitch, y + 20 + Math.floor(c / cols) * 142, pitch - 14, 128)), { fill: core ? CORAL : HUE[kind], t: 12 + lines, b: 20, as: 'a file', ...((core || lines > 370) && { text: String(lines), size: 62, weight: 700, color: DARK }) }) })
  }
  pointer(w, 'agent', 1130, 690, "Dana's agent", VIOLET, 60); pointer(w, 'dana', 1850, 265, 'Dana', CORAL, 90)
  // her question
  w.path('ask', poly(rect(2500, 60, 1040, 620)), { fill: '#FFE08A', t: 26, as: 'a note' })
  w.text('ask-t', 2550, 130, 940, 480, 'Is Arabic\nreally drawn?', { size: 138, weight: 700, color: '#2A2108', ax: 'left', b: 27 })
  w.path('ask-pin', circ(3020, 60, 44), { fill: CORAL, t: 90, b: 10, as: 'pin', form: 'cylinder glossy' })
  pointer(w, 'asks', 3340, 560, 'Dana', CORAL, 60)
  // the check: one letter of each of 24 scripts, before and now
  const cell = 232, S = 150, put = (i, x, y) => [x + (i % 6) * cell, y + Math.floor(i / 6) * cell], box = (x, y) => poly(rect(x, y, S, S)) + holePoly(rect(x + 22, y + 22, S - 44, S - 44))
  for (const [id, x, y] of [['was', 3000, 1500], ['now', 5200, 1500]]) {
    w.path(`${id}-page`, poly(rect(x - 60, y - 60, 6 * cell + 38, 4 * cell + 38)), { fill: PAPER, t: 14, as: 'the check' })
    LETTERS.forEach(([name, d], i) => { const [a, b] = put(i, x, y), empty = id === 'was' && EMPTY.includes(name); w.path(`${id}-${i}`, empty ? box(a, b) : placedLetter(d, a, b, S), { fill: empty ? CORAL : '#2BA574', t: empty ? 26 : 64, b: 14, as: empty ? `${name}: an empty box` : name }) })
  }
  // what to say to your own agent
  w.path('try', poly(rect(7200, 100, 1560, 820)), { fill: DEEP, border: 6, line: GOLD, t: 18, as: 'what to ask' })
  w.text('try-t', 7270, 165, 1430, 690, '“Draw this change on\na slate in 3D: one block\nper file, sorted by folder,\neach as tall as the\nlines it changed.”', { size: 104, weight: 700, color: GOLD, ax: 'left', b: 19 })

  // the scenes lie in rows, in the order the story is told in, for somebody who opens the slate before the presentation
  w.move(['pile-*'], 3970, 460)
  w.move(['list-*'], 7100, -1500)
  w.move(['slate-*', 'zone-*', 'file-*', 'agent-*', 'dana-*'], 1830, 2310)
  w.move(['ask', 'ask-*', 'asks-*'], 2930, 2250)
  w.move(['was-*'], 5270, 730)
  w.move(['now-*'], -3620, 2650)
  w.move(['found-*'], -2120, 2330)
  w.move(['try', 'try-*'], 730, 4190)
  const P = { pile: ['pile-*'], list: ['list-*'], found: ['found-*'], fonts: ['zone-fonts', ...FILES.flatMap(([k], i) => (k === 'fonts' ? [`file-${i}`] : []))], map: ['slate-*', 'zone-fonts-t', ...['server', 'tests', 'build', 'docs'].map((k) => `zone-${k}*`), ...FILES.flatMap(([k], i) => (k === 'fonts' ? [] : [`file-${i}`]))], agent: ['agent-*'], dana: ['dana-*'], ask: ['ask*', 'asks-*'], was: ['was-*'], now: ['now-*'], tries: ['try*'] }
  const only = (...keep) => ({ hide: Object.entries(P).filter(([k]) => !keep.includes(k)).flatMap(([, g]) => g) })
  const seat = (turn, tilt, near = 1, more = {}) => { const scene = { set: true, exact: 'deck', look: 'dusk', turn, tilt, near, light: { from: 130, high: 46, strength: 1.3, warmth: 0.2 }, ...more }; return { ...scene, auto: scene } } // the author's own scene, also what "Back to automatic" gives back
  w.step('title', { aside: [-137, -11], see: P.pile, ...only('pile'), side: 'l', along: 'middle', layout: 'title', lift: seat(-24, 64, 1.02), say: { kicker: 'A real change, December 28', words: 'My agent changed\n32 files.\nCan I merge this?', size: 0.105 }, ms: 4500 })
  w.step('list', { see: P.list, ...only('list'), side: 'l', along: 'middle', lift: seat(18, 34, 1.08), say: { words: 'A list says\nwhat changed.\nNot what matters.', size: 0.095 }, ms: 4800 })
  w.step('map', { aside: [-90, -223], see: ['slate-page'], ...only('map', 'fonts', 'agent', 'dana'), side: 'l', along: 'middle', lift: seat(-16, 44, 1.1), say: { kicker: 'In Slatebox', words: 'Dana’s agent\ndraws it on\na slate', note: 'Higher means more lines.', size: 0.095 }, ms: 6000 })
  w.step('thirty', { aside: [-2587, 688], see: ['zone-fonts', 'dana-*'], ...only('fonts', 'dana'), side: 'l', along: 'middle', hold: ['zone-fonts', 'dana-*'], lift: seat(-24, 48, 1.05), say: { words: 'These 30 lines\npick the\nlanguages', size: 0.1 }, ms: 5000 })
  w.step('ask', { aside: [-123, -10], see: P.ask, ...only('ask'), side: 'l', along: 'middle', hold: ['ask', 'ask-t', 'asks-*'], lift: seat(20, 40, 0.96), say: { words: 'So Dana asks\none question', note: 'Dana and her question are made up.', size: 0.1 }, ms: 4800 })
  w.step('was', { see: ['was-page'], ...only('was'), side: 'l', along: 'middle', lift: seat(-20, 44, 1.02), say: { kicker: 'Her agent draws 24 scripts', words: 'Old fonts:\nempty boxes\nin 20', size: 0.105 }, ms: 7000 })
  w.step('now', { aside: [-175, -5], see: ['now-page'], ...only('now'), side: 'l', along: 'middle', lift: seat(20, 50, 1.08), say: { kicker: 'The fonts we ship now', words: 'All 24\nare drawn', note: '173 letters tested with release 2.93.0’s fonts.', size: 0.13 }, ms: 7000 })
  w.step('sixteen', { see: P.found, ...only('found'), side: 'l', along: 'middle', lift: seat(-14, 30, 1.08, { glide: { ms: 1300 } }), say: { words: 'In the list, it was\nfile 16 of 32', size: 0.095 }, ms: 4600 })
  w.step('try', { see: P.tries, ...only('tries'), side: 'l', along: 'middle', layout: 'finale', lift: seat(10, 24, 0.98), say: { kicker: 'Try it on yours', words: 'slatebox.com\n/films/32-files', size: 0.085 }, ms: 7000 })
  return w
}

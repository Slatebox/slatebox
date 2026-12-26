// The bank of transition sounds: how each set in api/common/sound-bank.mjs sounds. Every set is a table of numbers, played by
// one small player on the parts of kit.mjs: no recording, no file, nothing fetched. The first set is ownEffects as it is.
// Fetched only when sound is on.
//
//   bankEffects({ set, soft, dark, short }) → effects for createPlayer().use({ effects }), or null for "none"
//   tryOut({ ctx, out, effects })           → { seconds, stop }    a rise and a way across, for the picker's play button
//
// A set answers the same moments as the first one, at the same times, from the same numbers of the move:
//   way    lift, move, settle: what is heard while the camera travels. Its loudness and brightness are the camera's real
//          speed, its side is the camera's side.
//   land   lift, move, settle: what is struck when the drawing stands, when the camera is there, when it lies flat again.
//   open   the breath before a landing that is known ahead. bell: light that reaches the end of a link.
//
// Parts of a way      { air: dB, low: Hz, up: octaves at the fastest, q, bend, wide: 0..1, of: 'crackle' }
//                     { hum: dB, from, to: MIDI, type, cut, follows, sweep, bend, side }       a note the move carries
//                     { ticks: dB, count, hz: [slowest, fastest], seconds, q or to: factor }   more of them where it is fast
// Parts of a landing  { knock: dB, hz, seconds, q, type, attack, late }
//                     { note: dB, midi (a list: the next one each time) or hz, to: factor, seconds, attack, type, late, side, modes }
//                     modes: what else rings with a note, as [times its pitch, dB, times its length]
import { cleanSoundSet } from '../../../../api/common/sound-bank.mjs'
import { arrivals, ownEffects, SMALL, speedOf, TICK, TICKS, TRAVEL } from './effects.mjs'
import { air, makeKit, puff, tone, voice } from './kit.mjs'
import { dice, gainOf, hertz, HUSH } from './voices.mjs'

// what rings with a small wooden bar, a glass, a soft string
const BLOCK = [[2.57, -6, 0.6], [4.9, -13, 0.35]], BOWL = [[2.71, -13, 0.55], [5.15, -23, 0.25]], STRING = [[2, -10, 0.7], [3, -19, 0.45]]

/** trim: dB, set by measuring (scripts/sound-bank.mjs), so that no set wins by being louder: for the way, the landing of each move, then the breath and the bell. */
export const RECIPES = {
  air: {
    room: { fall: 4.6, level: 0.1, dull: 0.7 }, dull: 800, trim: { lift: [-2.5, 1], move: [-3.3, 2.5], settle: [-2.2, 1], open: -2.2, bell: 12 },
    way: {
      lift: [{ air: -20, low: 420, up: 2, q: 0.4, bend: 1, wide: 0.6 }, { air: -26, low: 2400, up: 1, q: 0.6, bend: 1.6, wide: -0.7 }],
      move: [{ air: -21, low: 520, up: 1.7, q: 0.45, bend: 1, wide: 0.4 }],
      settle: [{ air: -22, low: 360, up: 1.5, q: 0.4, bend: 1, wide: 0.5 }],
    },
    land: {
      lift: [{ knock: -8, hz: 420, seconds: 0.42, q: 0.5, attack: 0.014 }, { knock: -13, hz: 1700, seconds: 0.28, q: 0.4, attack: 0.02 }],
      move: [{ knock: -8, hz: 900, seconds: 0.24, q: 0.5, attack: 0.011 }],
      settle: [{ knock: -10, hz: 320, seconds: 0.4, q: 0.6, attack: 0.016 }, { knock: -18, hz: 1100, seconds: 0.2, q: 0.4, attack: 0.02 }],
    },
    open: { low: 1200, up: 1.6, q: 0.4 }, bell: [{ knock: -18, hz: 2600, seconds: 0.2, q: 3, attack: 0.012 }],
  },
  paper: {
    room: { fall: 11, level: 0.05, dull: 0.7 }, dull: 2000, trim: { lift: [4.8, 4.8], move: [2.8, 1.5], settle: [4.1, 6.1], open: 3.4, bell: 3.9 },
    way: {
      lift: [{ air: -14, low: 1700, up: 1, q: 0.5, bend: 0.9, wide: 0.5, of: 'crackle' }, { air: -26, low: 900, up: 1.2, q: 0.7, bend: 1.5, wide: 0.4 }],
      move: [{ air: -15, low: 2100, up: 0.8, q: 0.5, bend: 0.9, wide: 0.3, of: 'crackle' }, { air: -28, low: 1200, up: 1, q: 0.8, bend: 1.8, wide: 0.2 }],
      settle: [{ air: -16, low: 1400, up: 0.9, q: 0.5, bend: 0.9, wide: 0.4, of: 'crackle' }],
    },
    land: {
      lift: [{ knock: -6, hz: 520, seconds: 0.12, q: 0.6 }, { knock: -9, hz: 3300, seconds: 0.07, q: 0.5 }, { knock: -14, hz: 2500, seconds: 0.06, q: 0.6, late: 0.06 }],
      move: [{ knock: -6, hz: 1500, seconds: 0.07, q: 0.7 }, { knock: -11, hz: 4200, seconds: 0.05, q: 0.6 }],
      settle: [{ knock: -8, hz: 780, seconds: 0.18, q: 0.5 }, { knock: -13, hz: 2900, seconds: 0.16, q: 0.4, late: 0.008 }],
    },
    open: { low: 1900, up: 0.8, q: 0.5, of: 'crackle' }, bell: [{ knock: -12, hz: 3600, seconds: 0.025, q: 1.4 }],
  },
  wood: {
    room: { fall: 8, level: 0.08, dull: 0.6 }, dull: 600, trim: { lift: [3.8, 3.3], move: [5.3, 2.3], settle: [5, 5.3], open: 2.5, bell: 4.9 },
    way: {
      lift: [{ ticks: -22, count: 12, hz: [420, 820], seconds: 0.05, to: 0.94 }, { air: -30, low: 260, up: 1, q: 0.8, wide: 0.3 }],
      move: [{ ticks: -23, count: 9, hz: [560, 980], seconds: 0.04, to: 0.94 }],
      settle: [{ ticks: -24, count: 9, hz: [360, 620], seconds: 0.055, to: 0.94 }],
    },
    land: {
      // small bars of hard wood: short, and more of what rings above the note than of a note that lasts
      lift: [{ note: -18, midi: 60, seconds: 0.15, attack: 0.0015, modes: BLOCK }, { note: -21, midi: 67, seconds: 0.12, attack: 0.0015, late: 0.004, modes: BLOCK }, { knock: -10, hz: 900, seconds: 0.03, q: 1.1 }],
      move: [{ note: -19, midi: [79, 84, 76, 81, 79, 74], seconds: 0.1, attack: 0.0012, side: 0.25, modes: BLOCK }, { knock: -14, hz: 1700, seconds: 0.02, q: 1.2 }],
      settle: [{ note: -20, midi: 67, seconds: 0.13, attack: 0.0015, modes: BLOCK }, { note: -24, midi: 60, seconds: 0.15, attack: 0.0015, late: 0.09, modes: BLOCK }, { knock: -14, hz: 700, seconds: 0.03, q: 1.1 }],
    },
    open: { low: 500, up: 1, q: 0.9 }, bell: [{ note: -27, midi: 'bell', seconds: 0.14, attack: 0.0015, modes: BLOCK }],
  },
  glass: {
    room: { fall: 3.8, level: 0.09, dull: 0.8 }, dull: 700, trim: { lift: [-4.6, -4.3], move: [-5.6, 2.5], settle: [-5.3, 1.4], open: 2.4, bell: 2.6 },
    way: {
      lift: [{ hum: -30, from: 79, to: 84, type: 'sine', cut: 4, side: -0.4 }, { hum: -33, from: 86, to: 91, type: 'sine', cut: 4, side: 0.4 }, { air: -32, low: 3000, up: 0.7, q: 2.5, wide: 0.5 }],
      move: [{ hum: -31, from: 79, to: 79, type: 'sine', cut: 4, side: -0.2 }, { hum: -35, from: 86, to: 86, type: 'sine', cut: 4, side: 0.3 }],
      settle: [{ hum: -31, from: 84, to: 79, type: 'sine', cut: 4 }, { air: -36, low: 2200, up: 0.6, q: 2.5, wide: 0.4 }],
    },
    land: {
      lift: [{ note: -22, midi: 72, seconds: 1.3, attack: 0.004, side: -0.25, modes: BOWL }, { note: -25, midi: 79, seconds: 1.1, attack: 0.004, side: 0.25, modes: BOWL }],
      move: [{ note: -24, midi: [79, 84, 76, 81, 79, 74], seconds: 0.75, attack: 0.004, side: 0.25, modes: BOWL }],
      settle: [{ note: -24, midi: 67, seconds: 0.9, attack: 0.006, modes: BOWL }],
    },
    open: { low: 2600, up: 0.8, q: 2 }, bell: [{ note: -30, midi: 'bell', seconds: 0.9, attack: 0.003, modes: BOWL }],
  },
  tape: {
    room: { fall: 9, level: 0.06, dull: 0.4 }, dull: 450, trim: { lift: [4.6, 2.8], move: [2.7, 1.3], settle: [3, 7.4], open: 2.8, bell: 10.6 },
    way: {
      // the tape runs up to its speed and slows down again with the camera; two of each note, a little apart, as an old one has them
      lift: [{ hum: -26, from: 41, to: 48, type: 'sawtooth', cut: 5, follows: true, side: -0.3 }, { hum: -28, from: 48.12, to: 55.12, type: 'sawtooth', cut: 4, follows: true, side: 0.3 }, { air: -33, low: 3200, up: 0.4, q: 0.4, bend: 0.5, wide: 0.6 }],
      move: [{ hum: -27, from: 50, to: 55, type: 'sawtooth', cut: 4, follows: true, side: -0.2 }, { hum: -29, from: 50.14, to: 55.14, type: 'sawtooth', cut: 4, follows: true, side: 0.2 }, { air: -35, low: 3200, up: 0.4, q: 0.4, bend: 0.5, wide: 0.5 }],
      settle: [{ hum: -27, from: 55, to: 41, type: 'sawtooth', cut: 4 }, { air: -35, low: 2600, up: 0.4, q: 0.4, bend: 0.5, wide: 0.5 }],
    },
    land: {
      // a button that goes down, and the chord it lets go
      lift: [{ knock: -1, hz: 420, seconds: 0.08, q: 0.9 }, { knock: -5, hz: 2100, seconds: 0.03, q: 0.9 }, { knock: -6, hz: 760, seconds: 0.05, q: 1.1, late: 0.06 }, { note: -27, midi: 48, to: 0.985, seconds: 0.6, attack: 0.012, type: 'sawtooth' }, { note: -29, midi: 55.1, to: 0.985, seconds: 0.6, attack: 0.012, type: 'triangle', side: 0.3 }],
      move: [{ knock: -4, hz: 1700, seconds: 0.03, q: 0.9 }, { knock: -5, hz: 560, seconds: 0.05, q: 1 }, { note: -29, midi: [60, 67, 64, 57], to: 0.98, seconds: 0.3, attack: 0.008, type: 'triangle', side: 0.2 }],
      settle: [{ knock: -4, hz: 380, seconds: 0.08, q: 0.9 }, { knock: -9, hz: 1500, seconds: 0.03, q: 1, late: 0.035 }, { note: -29, midi: 55, to: 0.5, seconds: 0.4, attack: 0.004, type: 'sawtooth' }],
    },
    open: { low: 2400, up: 0.6, q: 0.4 }, bell: [{ knock: -20, hz: 2300, seconds: 0.018, q: 1.6 }, { note: -31, midi: 'bell', to: 0.985, seconds: 0.3, attack: 0.006, type: 'triangle' }],
  },
  water: {
    room: { fall: 4.8, level: 0.1, dull: 0.5 }, dull: 500, trim: { lift: [4.9, 1.9], move: [4, 3.2], settle: [4.2, 0.3], open: 6.2, bell: 7.1 },
    way: {
      lift: [{ air: -22, low: 240, up: 1.5, q: 3, wide: 0.5 }, { ticks: -27, count: 9, hz: [420, 1150], seconds: 0.07, to: 1.7 }],
      move: [{ air: -24, low: 320, up: 1.2, q: 3.4, wide: 0.3 }, { ticks: -28, count: 6, hz: [520, 1300], seconds: 0.06, to: 1.7 }],
      settle: [{ air: -24, low: 200, up: 1.1, q: 3, wide: 0.4 }, { ticks: -29, count: 6, hz: [340, 760], seconds: 0.08, to: 1.5 }],
    },
    land: {
      lift: [{ note: -16, hz: 190, to: 2.1, seconds: 0.2, attack: 0.004 }, { note: -23, hz: 430, to: 2.2, seconds: 0.1, attack: 0.003, late: 0.085, side: 0.3 }, { knock: -14, hz: 900, seconds: 0.16, q: 0.6, type: 'lowpass', attack: 0.005 }],
      move: [{ note: -19, midi: [74, 79, 72, 76, 81], to: 2, seconds: 0.09, attack: 0.002, side: 0.3 }, { note: -26, midi: [81, 86, 79, 84, 88], to: 1.8, seconds: 0.06, attack: 0.002, late: 0.075, side: -0.2 }],
      settle: [{ note: -19, hz: 330, to: 0.45, seconds: 0.2, attack: 0.004 }, { knock: -18, hz: 700, seconds: 0.2, q: 0.5, type: 'lowpass', attack: 0.006 }],
    },
    open: { low: 500, up: 1.2, q: 3 }, bell: [{ note: -28, midi: 'bell', to: 1.5, seconds: 0.09, attack: 0.002 }],
  },
  piano: {
    room: { fall: 4.2, level: 0.1, dull: 0.5 }, dull: 350, trim: { lift: [-6.6, -4.5], move: [-2.6, -0.5], settle: [-7.9, -4.5], open: -0.9, bell: 0.8 },
    way: {
      // the strings that sound along, and the felt on them
      lift: [{ hum: -26, from: 60, to: 60, type: 'sine', cut: 5, side: -0.3 }, { hum: -28, from: 67, to: 67, type: 'sine', cut: 5, side: 0.3 }, { air: -28, low: 420, up: 0.8, q: 0.6, wide: 0.4 }],
      move: [{ hum: -28, from: 67, to: 67, type: 'sine', cut: 5, side: 0.2 }, { air: -29, low: 480, up: 0.7, q: 0.6, wide: 0.3 }],
      settle: [{ hum: -28, from: 60, to: 60, type: 'sine', cut: 5 }, { air: -30, low: 360, up: 0.6, q: 0.6, wide: 0.3 }],
    },
    land: {
      lift: [{ note: -21, midi: 48, seconds: 1.5, attack: 0.006, side: -0.25, modes: STRING }, { note: -23, midi: 55, seconds: 1.4, attack: 0.006, modes: STRING }, { note: -24, midi: 64, seconds: 1.2, attack: 0.006, side: 0.25, modes: STRING }, { knock: -20, hz: 420, seconds: 0.05, q: 0.7 }],
      move: [{ note: -21, midi: [67, 72, 64, 69, 67, 62], seconds: 0.9, attack: 0.005, side: 0.2, modes: STRING }, { knock: -22, hz: 520, seconds: 0.04, q: 0.7 }],
      settle: [{ note: -22, midi: 60, seconds: 1.1, attack: 0.007, modes: STRING }, { note: -24, midi: 55, seconds: 1.3, attack: 0.007, late: 0.07, modes: STRING }, { knock: -24, hz: 320, seconds: 0.06, q: 0.6 }],
    },
    open: { low: 700, up: 0.8, q: 0.6 }, bell: [{ note: -28, midi: 'bell', seconds: 0.8, attack: 0.005, modes: STRING }],
  },
  synth: {
    room: { fall: 6, level: 0.06, dull: 0.35 }, dull: 200, trim: { lift: [0.6, 4.5], move: [0.7, 6.4], settle: [-1, 5.1], open: 3.6, bell: 13.3 },
    way: {
      lift: [{ hum: -25, from: 36, to: 43, type: 'sawtooth', cut: 1.6, sweep: 2.4, side: -0.35 }, { hum: -25, from: 36.1, to: 43.1, type: 'sawtooth', cut: 1.6, sweep: 2.4, side: 0.35 }],
      move: [{ hum: -25, from: 43, to: 43, type: 'sawtooth', cut: 1.5, sweep: 1.9, side: -0.25 }, { hum: -25, from: 43.12, to: 43.12, type: 'sawtooth', cut: 1.5, sweep: 1.9, side: 0.25 }],
      settle: [{ hum: -26, from: 43, to: 36, type: 'sawtooth', cut: 1.6, sweep: 1.7, side: -0.3 }, { hum: -26, from: 43.1, to: 36.1, type: 'sawtooth', cut: 1.6, sweep: 1.7, side: 0.3 }],
    },
    land: {
      lift: [{ note: -17, midi: 36, seconds: 0.7, attack: 0.009, type: 'triangle' }, { note: -22, midi: 48, seconds: 0.5, attack: 0.007, type: 'sawtooth' }, { note: -26, midi: 55, seconds: 0.4, attack: 0.005, type: 'sawtooth' }],
      move: [{ note: -21, midi: [48, 55, 52, 57, 50, 45], seconds: 0.4, attack: 0.008, type: 'triangle', side: 0.15 }, { note: -26, midi: [60, 67, 64, 69, 62, 57], seconds: 0.26, attack: 0.006, type: 'sawtooth', side: 0.15 }],
      settle: [{ note: -20, midi: 43, to: 0.75, seconds: 0.5, attack: 0.01, type: 'triangle' }, { note: -25, midi: 48, to: 0.75, seconds: 0.45, attack: 0.01, type: 'sawtooth' }],
    },
    open: { low: 380, up: 1.3, q: 0.9 }, bell: [{ note: -32, midi: 'bell', seconds: 0.35, attack: 0.008, type: 'triangle' }],
  },
}

/** When something that comes `count` times comes, as shares of the way: often where the camera is fast, seldom where it is slow, and never as late as the landing. */
export function along(shape, count, random = () => 0.5) {
  const steps = 96, sums = [0], times = []
  for (let k = 0; k < steps; k += 1) sums.push(sums[k] + shape((k + 0.5) / steps))
  for (let k = 0, n = 0; n < count; n += 1) {
    const want = sums[steps] * (0.03 + (0.8 * (n + 0.5 + (random() - 0.5) * 0.7)) / count)
    while (k < steps - 1 && sums[k + 1] < want) k += 1
    times.push((k + (want - sums[k]) / (sums[k + 1] - sums[k] || 1)) / steps)
  }
  return times
}

/** Two seconds of paper being handled: many tiny breaks, most of them hardly heard. The two sides are not alike. */
function crackle({ ctx }, seed) {
  const { sampleRate: rate } = ctx, random = dice(seed), buffer = ctx.createBuffer(2, rate * 2, rate)
  for (const side of [0, 1]) {
    const d = buffer.getChannelData(side)
    for (let n = 0; n < 420; n += 1) {
      const from = Math.floor(random() * d.length), loud = random() ** 3 * 0.8, fall = rate * (0.0004 + 0.002 * random()), long = Math.round(fall * 5)
      for (let k = 0; k < long; k += 1) d[(from + k) % d.length] += (random() * 2 - 1) * loud * Math.exp(-k / fall)
    }
  }
  return buffer
}

/** Effects from one table. */
function drawn(name, recipe, { seed, bells, short }) {
  const { way, land, open, bell, room, trim } = recipe
  let kit = null, rustle = null, count = 0, across = 0
  const next = (list) => (Array.isArray(list) ? list[across % list.length] : list)
  /** What is struck at `when`, `level` dB over what is written. */
  const strike = (parts, out, when, { level, pan = 0, midi: told = null, start = 0, long: lasts = 1 }) => {
    for (const { knock, note, late = 0, seconds, attack, type, side = 0, modes = [], ...one } of parts) {
      const at = when + late, more = { ...(attack && { attack }), ...(type && { type }) }
      if (knock !== undefined) puff(kit, out, at, { ...more, hz: one.hz, q: one.q, seconds: seconds * lasts, level: knock + level, pan, start: start + late * 7 })
      else {
        const hz = one.hz ?? hertz(one.midi === 'bell' ? told : next(one.midi)), where = Math.max(-1, Math.min(1, pan + side))
        for (const [times, less, long] of [[1, 0, 1], ...modes]) tone(kit, out, at, { ...more, hz: hz * times, to: hz * times * (one.to ?? 1), seconds: seconds * long * lasts, level: note + less + level, pan: where })
      }
    }
  }
  return {
    name,
    load(ctx) { kit = makeKit(ctx, seed, { short, room }); rustle = JSON.stringify(recipe).includes('crackle') ? crackle(kit, seed + 1) : null },
    get echo() { return kit?.echo ?? null },
    breath({ out, at, seconds, quiet = 0 }) {
      if (seconds < 0.2) return
      const over = 1 - Math.min(0.3, HUSH / seconds), shape = (u) => (u > over ? 0 : u > over - 0.03 ? (over - u) / 0.03 : (u / (over - 0.03)) ** 2.4)
      for (const ear of [-1, 1]) air(kit, out, at, seconds, { level: -32 + trim.open + quiet, low: open.low, octaves: open.up, q: open.q, shape, bend: 1, pan: [ear * 0.7, ear * 0.2], start: 0.3 + ear * 0.2, ...(open.of && { from: rustle }) })
    },
    // on the note of the landing it leads to: `across` goes on only there
    tick({ out, at, quiet = 0, pan = 0 }) { strike(land.move ?? [], out, at, { level: trim.move[1] + TICK + quiet, pan, start: at % 1.4, long: TICKS }) },
    play({ out, hit, at, move }) {
      const { kind, seconds, size = 0.6, side = 0, hops = 0, land: lands, hits = true, quiet = 0, airy = 0, bent = 0, travel = TRAVEL[kind], arrive = arrivals(kind, hops) } = move
      // each a little different, and the same ones each time a talk is played
      const random = dice(seed + 31 * (count += 1)), vary = () => (random() - 0.5) * 1.6 + quiet, start = random() * 1.5
      const heard = way[kind] && (kind !== 'move' || size > SMALL)
      if (heard) {
        const [from, to] = travel, shape = speedOf(bent), set = bent || kind !== 'lift' ? from : from * 0.5, begin = at + set * seconds, long = (to - set) * seconds
        const usual = kind === 'move' ? 0.5 : 0.6, level = trim[kind][0] + 8 * (size - usual) + 20 * Math.log10(1.4 / seconds) + airy + vary(), pan = [-side * 0.3, side * 0.3]
        for (const { air: blown, hum, ticks, bend, ...one } of way[kind]) {
          if (blown !== undefined) for (const ear of [-1, 1]) air(kit, out, begin, long, { level: level + blown, low: one.low, octaves: one.up * (0.7 + 0.5 * size), q: one.q, shape, bend, pan: pan.map((p) => p * 1.2 + ear * one.wide), start: start + ear * 0.31 + 0.4, ...(one.of && { from: rustle }) })
          else if (hum !== undefined) voice(kit, out, begin, long, { from: hertz(one.from), to: hertz(one.to), level: level + hum, shape, bend, pan: pan.map((p) => Math.max(-1, Math.min(1, p * 1.2 + (one.side ?? 0)))), type: one.type, cut: one.cut, follows: one.follows, sweep: one.sweep })
          else for (const u of along(shape, Math.max(3, Math.round(one.count * (0.55 + 0.75 * size))), random)) {
            const when = begin + u * long, speed = shape(u), [slow, fast] = one.hz
            if (when > at + lands - 0.04) break
            const hz = slow * (fast / slow) ** speed * 2 ** ((random() - 0.5) * 0.35)
            tone(kit, out, when, { hz, to: hz * one.to, seconds: one.seconds, level: level + ticks - 14 * (1 - speed) - 5 * random(), attack: 0.002, pan: pan[0] + (pan[1] - pan[0]) * u + (random() - 0.5) * 0.6 })
          }
        }
      }
      if (hits && heard) {
        strike(land[kind], hit, at + lands, { level: trim[kind][1] + { lift: 6 * (size - 0.6), move: 4 * (size - 0.5), settle: 0 }[kind] + (vary() - quiet) * 0.5 + quiet, pan: kind === 'move' ? side * 0.2 : 0, start })
        if (kind === 'move') across += 1
      }
      arrive.forEach((share, k, all) => strike(bell, hit, at + share * seconds, { level: trim.bell + quiet, pan: all.length < 2 ? 0 : (k / (all.length - 1) - 0.5) * 0.7, midi: bells[k % bells.length], start: start + k * 0.2 }))
    },
  }
}

/** Loudness in dB for each step of softer, and how long things last for each step of shorter. */
const SOFT = { '-1': 3, 0: 0, 1: -4, 2: -8 }, SHORT = { '-1': 1.45, 0: 1, 1: 0.62, 2: 0.4 }
/** Softer and darker (or brighter, a little less of all of it and more of its top) are done to all of a set at once, on its way out: the set itself doesn't know. `dull`: where its top is, in Hz. */
function changed(effects, { soft, dark }, dull) {
  if (!soft && !dark) return effects
  let ctx = null
  const through = (out) => {
    const gain = ctx.createGain(), loud = gainOf(SOFT[soft] - (dark < 0 ? 2 : 0))
    gain.gain.value = loud
    if (!dark) { gain.connect(out); return gain }
    const filter = ctx.createBiquadFilter()
    if (dark > 0) { filter.type = 'lowpass'; filter.Q.value = 0.4; filter.frequency.value = dull / 2 ** (dark - 1) } else { filter.type = 'highshelf'; filter.frequency.value = dull * 2.5; filter.gain.value = 6 }
    gain.connect(filter).connect(out)
    return gain
  }
  return {
    name: effects.name,
    load(to) { ctx = to; return effects.load(to) },
    get echo() { return effects.echo },
    breath(how) { effects.breath({ ...how, out: through(how.out) }) },
    tick(how) { effects.tick({ ...how, out: through(how.out) }) },
    play(how) { effects.play({ ...how, out: through(how.out), hit: through(how.hit) }) },
  }
}

/** The effects of a choice (sound-bank.mjs), or null for "none". `bells`: the notes light arrives on, from the score that plays. */
export function bankEffects(choice, { seed = 4127, bells = [79, 81, 84, 88] } = {}) {
  const is = cleanSoundSet(choice), recipe = RECIPES[is.set], how = { seed, bells, short: SHORT[is.short] }
  if (is.set === 'none') return null
  return recipe ? changed(drawn(is.set, recipe, how), is, recipe.dull) : changed(ownEffects(how), is, 500)
}

/** A rise and a way to the right, for the picker's play button: loaded effects, played once. stop() ends it at once, without a click. */
export function tryOut({ ctx, out = ctx.destination, effects, at = ctx.currentTime + 0.05 }) {
  const all = ctx.createGain(), room = effects.echo ? ctx.createConvolver() : null, seconds = 4.6
  all.gain.setValueAtTime(1, at); all.connect(out)
  const hand = (space) => { const gain = ctx.createGain(); gain.connect(all); if (room) { const send = ctx.createGain(); send.gain.value = space; gain.connect(send).connect(room) } return gain }
  if (room) { room.normalize = false; room.buffer = effects.echo; room.connect(all) }
  // the moves of a presentation at their usual lengths, and where each is seen to land (grid.mjs)
  effects.play({ out: hand(0.8), hit: hand(0.6), at, move: { kind: 'lift', seconds: 1.45, size: 0.6, land: 0.876 } })
  effects.play({ out: hand(0.8), hit: hand(0.6), at: at + 2, move: { kind: 'move', seconds: 1.4, size: 0.6, side: 0.6, land: 0.883 } })
  let over = false
  return { seconds, stop() { if (over) return; over = true; const now = ctx.currentTime; all.gain.cancelScheduledValues(now); all.gain.setValueAtTime(1, now); all.gain.linearRampToValueAtTime(0, now + 0.05); setTimeout(() => all.disconnect(), 120) } }
}

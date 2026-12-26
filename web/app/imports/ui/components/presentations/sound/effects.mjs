// The sounds of the camera's moves, from the numbers of the move itself: air that follows its speed, a soft hit where the
// drawing stands, a small one where the camera arrives somewhere else, paper where it lies down again, a bell for each light
// that arrives. Nothing is recorded and nothing is
// fetched. It is the first of the bank (bank.mjs); any other set of effects offers the same three calls:
//
//   load(ctx)                       once, before the first move
//   echo                            the room they stand in, as a buffer, or nothing. One for the whole talk, and the
//                                   player's: a room for each move cost 6 ms in the frame of the press.
//   play({ out, hit, at, move })    the sounds of one move that sets out at `at` (seconds of the sound engine)
//     out, hit   where to: what is heard on the way, and what is heard at its landing. The player takes each away by
//                itself when the move is cut short.
//     move       { kind: 'lift' | 'move' | 'settle', seconds, size 0..1, side -1..1, hops, land (seconds from `at`),
//                  hits, quiet (dB), airy (dB, for the way there alone), bent (0..1: the speed it sets out with),
//                  travel (the part of it in which the camera is on its way, when it is not the usual one),
//                  arrive (when each light arrives, as shares of it, when that is not the usual) }
//   breath({ out, at, seconds })    air that opens before a landing, and is gone at it
//   tick({ out, at, quiet, pan })   one moment of a number that counts up: the landing across, cut short and TICK under it
import { air, makeKit, puff, tone, voice } from './kit.mjs'
import { dice, hertz, HUSH } from './voices.mjs'

/** The part of a move in which the camera travels and light runs along the links: the engine's windows.ts. */
export const TRAVEL = Object.freeze({ lift: [0.14, 0.76], move: [0, 0.76], settle: [0, 0.86] })
/** How loud a landing across is, in dB: under the one into 3D, and over the music (scripts/sound-live.test.mjs holds it there). */
const ACROSS = -16
/** How far a tick is under the landing it leads to, in dB, and how long it is against it. */
export const TICK = -12, TICKS = 0.35
/** A way across no bigger than this makes no sound. */
export const SMALL = 0.08
const LINKS = Object.freeze({ lift: [0.5, 1], move: [0.44, 1] })
/** The speed of the camera's curve, 0 to 1: with none at its ends, or setting out with some of the move it cut short. */
export const speedOf = (bent = 0) => (u) => (u >= 1 ? 0 : Math.max(0, ((1 - u) ** 2 * (30 * u * u + 1.875 * bent * (1 + 2 * u - 15 * u * u))) / 1.875))
/** When light reaches the end of each link, as shares of the move. */
export const arrivals = (kind, hops) => { const [from, to] = LINKS[kind] ?? [0, 0]; return Array.from({ length: LINKS[kind] ? hops : 0 }, (_, k) => from + ((k + 0.8) * (to - from)) / hops) }

export function ownEffects({ seed = 4127, bells = [79, 81, 84, 88], short = 1 } = {}) {
  let kit = null
  let count = 0
  return {
    name: 'ours',
    load(ctx) { kit = makeKit(ctx, seed, { short }) },
    get echo() { return kit?.echo ?? null },
    breath({ out, at, seconds, quiet = 0 }) {
      if (seconds < 0.2) return
      const over = 1 - Math.min(0.3, HUSH / seconds), shape = (u) => (u > over ? 0 : u > over - 0.03 ? (over - u) / 0.03 : (u / (over - 0.03)) ** 2.4)
      for (const ear of [-1, 1]) air(kit, out, at, seconds, { level: -32 + quiet, low: 1500, octaves: 1.7, q: 0.5, shape, bend: 1, pan: [ear * 0.7, ear * 0.2], start: 0.3 + ear * 0.2 })
    },
    tick({ out, at, quiet = 0, pan = 0 }) {
      const level = ACROSS + TICK + quiet
      puff(kit, out, at, { hz: 980, seconds: 0.05 * TICKS, level: 6 + level, q: 0.7, start: at % 1.4 })
      tone(kit, out, at, { hz: hertz(67), seconds: 0.24 * TICKS, level, type: 'triangle', attack: 0.002, pan })
    },
    play({ out, hit, at, move }) {
      const { kind, seconds, size = 0.6, side = 0, hops = 0, land, hits = true, quiet = 0, airy = 0, bent = 0, travel = TRAVEL[kind], arrive = arrivals(kind, hops) } = move
      // each a little different, and the same ones each time a talk is played
      const random = dice(seed + 31 * (count += 1)), vary = () => (random() - 0.5) * 1.6 + quiet, start = random() * 1.5
      const [from, to] = travel, shape = speedOf(bent), louder = 20 * Math.log10(1.4 / seconds) + airy
      // the camera's way, and for a rise the short while before it too, while the light comes down
      const set = bent || kind !== 'lift' ? from : from * 0.5, begin = at + set * seconds, long = (to - set) * seconds
      const way = out, lands = hit, pan = [-side * 0.3, side * 0.3]
      if (kind === 'lift') {
        const level = -18.5 + 8 * (size - 0.6) + louder + vary()
        for (const ear of [-1, 1]) {
          air(kit, way, begin, long, { level, low: 150, octaves: 1.5 + 1.2 * size, q: 0.7, shape, pan: pan.map((p) => p + ear * 0.55), start: start + ear * 0.31 + 0.4 })
          air(kit, way, begin, long, { level: level - 9, low: 1500, octaves: 1.5, q: 0.5, shape, bend: 2, pan: pan.map((p) => p * 1.5 - ear * 0.6), start: start + ear * 0.2 + 0.9 })
        }
        voice(kit, way, begin, long, { from: hertz(55), to: hertz(60), level: level - 13, shape, pan: -0.2 })
        voice(kit, way, begin, long, { from: hertz(62), to: hertz(67), level: level - 15, shape, pan: 0.2 })
      } else if (kind === 'move' && size > SMALL) {
        const level = -19.5 + 8 * (size - 0.5) + louder + vary()
        for (const ear of [-1, 1]) air(kit, way, begin, long, { level, low: 190, octaves: 0.9 + 1.3 * size, q: 0.75, shape, pan: pan.map((p) => p * 1.2 + ear * 0.35), start: start + ear * 0.31 + 0.4 })
        air(kit, way, begin, long, { level: level - 10, low: 1700, octaves: 1.1, q: 0.6, shape, bend: 2, pan: pan.map((p) => p * 2), start: start + 0.9 })
      } else if (kind === 'settle') {
        const level = -20.5 + 8 * (size - 0.6) + louder + vary()
        for (const ear of [-1, 1]) air(kit, way, begin, long, { level, low: 130, octaves: 0.8 + 1.1 * size, q: 0.7, shape, pan: pan.map((p) => p + ear * 0.45), start: start + ear * 0.31 + 0.4 })
        voice(kit, way, begin, long, { from: hertz(60), to: hertz(55), level: level - 13, shape })
      }
      if (hits && kind === 'lift') {
        // the low part is for the room's speakers; the knock is what a laptop and a phone can play of it
        const when = at + land, level = 6 * (size - 0.6) + vary() * 0.6
        tone(kit, lands, when, { hz: hertz(48), to: hertz(36), seconds: 0.42, level: -16.5 + level, attack: 0.003 })
        tone(kit, lands, when, { hz: hertz(64), to: hertz(60), seconds: 0.16, level: -17 + level, type: 'triangle', attack: 0.002 })
        puff(kit, lands, when, { hz: 860, seconds: 0.06, level: -5 + level, q: 0.6, start })
      }
      if (hits && kind === 'move' && size > SMALL) {
        // small, of wood, with a note that is at home over every chord of the score: it says "here", also between two beats
        const when = at + land, level = ACROSS + 4 * (size - 0.5) + vary() * 0.4
        puff(kit, lands, when, { hz: 980, seconds: 0.05, level: 6 + level, q: 0.7, start })
        tone(kit, lands, when, { hz: hertz(67), seconds: 0.24, level, type: 'triangle', attack: 0.002, pan: side * 0.2 })
        tone(kit, lands, when, { hz: hertz(55), seconds: 0.16, level: level - 2, attack: 0.002 })
      }
      if (hits && kind === 'settle') {
        const when = at + land
        puff(kit, lands, when, { hz: 900, seconds: 0.11, level: -5 + vary(), type: 'lowpass', q: 0.4, start })
        puff(kit, lands, when + 0.012, { hz: 2600, seconds: 0.05, level: -22 + vary(), q: 0.5, start: start + 0.5 })
        tone(kit, lands, when, { hz: 164, to: hertz(48), seconds: 0.12, level: -18 + quiet })
      }
      arrive.forEach((share, k, all) => {
        const when = at + share * seconds, across = all.length < 2 ? 0 : (k / (all.length - 1) - 0.5) * 0.7, hz = hertz(bells[k % bells.length])
        air(kit, way, when - (0.4 * seconds) / hops, (0.42 * seconds) / hops, { level: -29 + quiet, low: 2600, octaves: 0.8, q: 2.2, shape: speedOf(0), bend: 0.8, pan: [across - 0.3, across], start: start + k * 0.2 })
        tone(kit, lands, when, { hz, seconds: 0.7, level: -25 + quiet, pan: across, attack: 0.003 })
        tone(kit, lands, when, { hz: hz * 2.003, seconds: 0.4, level: -36 + quiet, pan: across, attack: 0.002 })
        tone(kit, lands, when, { hz: hz * 3.93, seconds: 0.12, level: -38 + quiet, pan: across, attack: 0.001 })
      })
    },
  }
}

// A finished piece of music made ready for the bank: measured, cut and packed as the server does it (server/sound/track.mjs), and
// then what a kept set asks on top of that. Every piece is equally loud where it is fullest, its calm part and its close lie the
// same distance under that, and what it does at a seam, at its last chord and on each beat is measured and written down.
// Pure: numbers in, numbers out. The music itself stays outside the repository.
//
//   bankPiece(wav, { bpm, sections }) → { ok: true, track, data, facts } | { ok: false, why }
//   checkPack({ track, data })        → what is wrong with a packed piece, in words; [] when nothing is
import { packSound, unpackSound } from '../../web/app/imports/api/common/sound-pack.mjs'
import { AROUND, cutTrack } from '../../web/app/server/sound/cut.mjs'
import { loudnessOf, measured } from '../../web/app/server/sound/measure.mjs'
import { readWav } from '../../web/app/server/sound/wav.mjs'
import { strokeAt } from './sound-measures.mjs'

/** How far each part lies under the fullest one, in dB as people hear it (LUFS). */
export const UNDER = Object.freeze({ calm: 6, lift: 2, full: 0, end: 5 })
/** So far may a part be from its place, in dB; so much is ever added to one. */
export const EVEN = 0.3
const ADDED = 12
/** What is heard when two bars that aren't neighbors meet: no more than this over the loudest change inside the part, in dB. */
export const SEAM = 1.5
/** A change this small is an ordinary bar line anywhere, in dB. */
const PLAIN = 4.5
/** A beat of the bar is struck when, in the middle of all bars, so much sound comes in on it, in dB. Between beats it is 0, give or take 2. */
const STRUCK = 3.5
/** Seconds of the last chord that the player fades (song.mjs). By then it has to have died away by so many dB, or its end is a cut. And how long a chord that was cut is made to die away here. */
const FADED = 0.6, DIED = 12, DYING = 2.2
/** A last chord may start this much softer than the bars before it; past that it is lifted by at most LIFTED, in dB. */
const SOFT = 5, LIFTED = 6
/** Bars a part goes round in, longest first. */
const ROUNDS = { calm: [8, 4], lift: [8, 4], full: [16, 12, 8, 4] }

const run = (work) => { let step = work.next(); while (!step.done) step = work.next(); return step.value }
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n
const slice = ({ left, right, rate }, from, seconds) => { const a = Math.max(0, Math.round(from * rate)), b = Math.min(left.length, a + Math.round(seconds * rate)); return { left: left.subarray(a, b), right: right.subarray(a, b), rate } }
const loudOf = (sound) => run(loudnessOf(sound)).loud
const level = ({ left, right }) => { let sum = 0; for (let i = 0; i < left.length; i += 1) sum += left[i] ** 2 + right[i] ** 2; return 10 * Math.log10(sum / (2 * left.length || 1) + 1e-12) }

/** How loud each part is when it is played, over the fullest one. */
export function partLevels(sound, { bpm, parts }) {
  const bar = 240 / bpm
  return parts.map(({ kind, at, bars, gain }) => ({ kind, loud: loudOf(slice(sound, at, bars * bar)) + gain }))
}

/** How loud it is just before each bar line of a sound and just after it, in dB: [[before, after], …] for `bars` bars, their ends with them. */
const linesOf = (sound, at, bars, bar) => Array.from({ length: bars + 1 }, (_, b) => [-0.35, 0].map((from) => level(slice(sound, at + b * bar + from, 0.35))))
/** What it does where bar `to` comes round to bar `from` again: the change in loudness there, against the largest change across a bar line inside. */
const turnOf = (lines, from, to) => { let inside = 0; for (let b = from + 1; b < to; b += 1) inside = Math.max(inside, Math.abs(lines[b][1] - lines[b][0])); return { seam: Math.abs(lines[from][1] - lines[to][0]), inside } }
export function seamOf(sound, { at, bars }, bar) { const { seam, inside } = turnOf(linesOf(sound, at, bars, bar), 0, bars); return { seam: round(seam), inside: round(inside) } }

/** The beats of a bar, 0 to 3, on which something is struck: there a landing is heard without help. */
export function strokesOf(sound, { at, bars }, beat) {
  const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1]
  return [0, 1, 2, 3].filter((b) => middle(Array.from({ length: bars }, (_, k) => strokeAt(sound, at + (k * 4 + b) * beat, { within: 0.03, above: 120 }).rise)) >= STRUCK)
}
/** Every how many beats a landing can count on a stroke: 1, 2 or 4, or 0 where there is none to count on. */
export const everyOf = (strokes) => [1, 2, 4].find((every) => [0, 1, 2, 3].filter((b) => b % every === 0).every((b) => strokes.includes(b))) ?? 0

/** The close: how far its last chord has died away when the player begins to fade it, and how loud the very last of it is. */
export function closeOf(sound, { at, bars, tail = 0 }, bar) {
  const over = at + bars * bar + tail, last = level(slice(sound, over - 0.05, 0.05)), chord = Math.max(...Array.from({ length: 8 }, (_, k) => level(slice(sound, at + (bars - 1) * bar + k * 0.125, 0.125))))
  return { rings: round(bar + tail), died: round(chord - level(slice(sound, over - FADED - 0.2, 0.2))), last: round(chord - last) }
}

/** The parts of a piece at their places: the same distances for every piece, whatever it came back as. */
export function evened(sound, track) {
  const bar = 240 / track.bpm, loud = Object.fromEntries(track.parts.map((part) => [part.kind, loudOf(slice(sound, part.at, part.bars * bar))])), top = loud.full ?? loud.lift
  return { ...track, loud: round(top, 2), parts: track.parts.map((part) => ({ ...part, gain: round(Math.max(-ADDED, Math.min(ADDED, top - UNDER[part.kind] - loud[part.kind])), 2) })) }
}

/**
 * Of each part, the bars that go round best: as many as there can be without a jump where the last runs into the first, and of
 * those the ones whose notes go on. The server's own choice (cut.mjs roundOf) looks at whole bars; what is kept for good is looked
 * at across the line itself, where a chord after a rest is a jump that comes back every time.
 */
export function rounds(sound, { bpm, first, bars, sections, chroma }) {
  const bar = 240 / bpm, lines = linesOf(sound, first, bars, bar), like = (a, b) => (a && b ? a.reduce((sum, v, k) => sum + v * b[k], 0) : 0.5)
  return sections.map((one) => {
    const longs = ROUNDS[one.kind]?.filter((long) => long <= one.bars)
    if (!longs?.length) return one
    let best = null
    for (const long of longs) for (let from = one.from; from + long <= one.from + one.bars; from += 1) {
      const { seam, inside } = turnOf(lines, from, from + long), over = Math.max(0, seam - inside), notes = like(chroma[from + long], chroma[from]) + like(chroma[from - 1], chroma[from + long - 1])
      // a jump counts most, then how long it is, then its notes
      const cost = (over > 0.5 ? 4 + over : 0) + 0.2 * Math.max(0, seam - 3) - Math.log2(long) - notes + ((from - one.from) % 4 ? 0.1 : 0)
      if (!best || cost < best.cost - 1e-9) best = { cost, from, bars: long }
    }
    return { ...one, from: best.from, bars: best.bars }
  })
}

/** A last chord that the maker's file cuts off dies away here instead, over its last bar. */
function closing(sound, { at, bars, tail = 0 }, bar) {
  if (closeOf(sound, { at, bars, tail }, bar).died >= DIED) return false
  const over = Math.round((at + bars * bar + tail) * sound.rate), long = Math.round(DYING * sound.rate)
  for (const side of [sound.left, sound.right]) for (let i = 0; i < side.length - over + long; i += 1) side[over - long + i] *= Math.cos((Math.min(1, i / long) * Math.PI) / 2) ** 2
  return true
}

/** A last chord much softer than the bars before it would leave a talk's last landing bare: it is lifted from its bar line on. → dB */
export function lastChord(sound, { at, bars }, bar) {
  const { rate } = sound, line = (b) => at + b * bar, level = (b) => loudOf(slice(sound, line(b), Math.min(1, bar / 2))), before = Math.max(...Array.from({ length: bars - 1 }, (_, b) => level(b))), under = before - level(bars - 1)
  if (!(under > SOFT)) return 0
  const by = Math.min(LIFTED, under - 1), ramp = Math.round(0.03 * rate), from = Math.round(line(bars - 1) * rate) - ramp
  for (const side of [sound.left, sound.right]) for (let i = from; i < side.length; i += 1) side[i] *= 10 ** ((by * Math.min(1, (i - from) / ramp)) / 20)
  return round(by)
}

export function bankPiece(wav, order) {
  const whole = readWav(wav)
  if (!whole || whole.rate !== 48000) return { ok: false, why: 'sound' }
  const said = measured(whole, order)
  if (!said.ok) return said
  const { parts, bpm, ...cut } = cutTrack(whole, { ...said.track, sections: rounds(whole, said.track) }), bar = 240 / bpm, beat = bar / 4
  const faded = closing(cut, parts.at(-1), bar), lifted = lastChord(cut, parts.at(-1), bar)
  let most = 0
  for (const side of [cut.left, cut.right]) for (const v of side) most = Math.max(most, Math.abs(v))
  if (most > 0.94) for (const side of [cut.left, cut.right]) for (let i = 0; i < side.length; i += 1) side[i] *= 0.94 / most
  const { data, frames } = run(packSound(cut)), sound = unpackSound(data, frames), track = evened(sound, { bpm, parts, frames, seconds: round(frames / sound.rate, 3) })
  const facts = {
    bpm, seconds: track.seconds, bytes: data.length, spoken: said.track.spoken, steady: said.track.strength, came: said.track.loud, faded, lifted,
    parts: track.parts.map((part) => ({ kind: part.kind, bars: part.bars, seconds: round(part.bars * bar), gain: part.gain, ...(part.kind === 'end' ? closeOf(sound, part, bar) : { ...seamOf(sound, part, bar), strokes: strokesOf(sound, part, beat) }) })),
  }
  const main = facts.parts.find(({ kind }) => kind === 'full') ?? facts.parts.find(({ kind }) => kind === 'lift')
  return { ok: true, track, data, facts: { ...facts, every: everyOf(main.strokes) } }
}

/** A pack as it is kept is looked at again before it is played to anybody: every part there, equally loud, going round cleanly, ending in its own time. */
export function checkPack({ track, data }) {
  const wrong = [], sound = unpackSound(data, track.frames), bar = 240 / track.bpm, kinds = track.parts.map(({ kind }) => kind)
  for (const kind of ['calm', 'end']) if (!kinds.includes(kind)) wrong.push(`it has no ${kind} part`)
  if (!kinds.includes('full') && !kinds.includes('lift')) wrong.push('it has no full part')
  for (const { kind, loud } of partLevels(sound, track)) if (Math.abs(loud - (track.loud - UNDER[kind])) > EVEN) wrong.push(`its ${kind} part is ${round(loud - track.loud + UNDER[kind])} dB from its place`)
  for (const part of track.parts) {
    if (part.at < AROUND - 0.01 || part.at + part.bars * bar + (part.tail ?? 0) > track.frames / sound.rate + 0.01) wrong.push(`its ${part.kind} part is cut off`)
    if (part.kind === 'end') { if (closeOf(sound, part, bar).died < DIED) wrong.push(`its last chord has died away by only ${closeOf(sound, part, bar).died} dB when it is faded`) } else { const { seam, inside } = seamOf(sound, part, bar); if (seam > Math.max(PLAIN, inside + SEAM)) wrong.push(`its ${part.kind} part changes by ${seam} dB where it goes round, and by ${inside} dB at most inside`) }
  }
  return wrong
}

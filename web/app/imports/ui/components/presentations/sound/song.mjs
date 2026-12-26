// A piece of music that was made for a slate, or any finished one, as the player's music (music.mjs has what it asks of
// one). It plays for as long as a talk lasts: a part goes round, and what comes next joins at a bar line, on the bar that
// goes on best from the one before. Flat is its calm part; standing, a fuller one, and from the second step the fullest.
// Standing still thins it out to calm again; the end is its own last bars. The beat never jumps: once the music is heard
// moves come to it (grid.mjs), and it never comes to them.
//
//   songMusic({ name, piece, bpm, parts, sound, level })
//     piece   its id in the bank, when it is from there (api/common/bank-pieces.mjs)
//     parts   as server/sound/cut.mjs made them: [{ kind: 'calm' | 'lift' | 'full' | 'end', at, bars, gain, notes, tail? }]
//     sound   () → a promise of { left, right, rate }      level   dB for all of it
import { next } from './grid.mjs'
import { Level } from './kit.mjs'

/** Two parts overlap by this much, in seconds, all of it before the bar line: the first stroke of a bar is never faded. */
const LAP = 0.08
/** Calm for this long, in seconds, with nobody doing anything; then it fades, over so many. */
const STAYS = 60, FADES = 8
/** The bars of the close that are played, when nobody asks for more. */
const CLOSES = 2

const dot = (a, b) => (a && b ? a.reduce((sum, v, k) => sum + v * b[k], 0) : 0)
/** The bar of `to` that goes on best after what was playing: `was` holds the notes that would have come now, `place` how far into four bars it is. */
export function entry(was, place, to) {
  let best = [-Infinity, 0]
  for (let b = 0; b < to.bars; b += 1) { const like = dot(was, to.notes?.[b]) + (b % 4 === place % 4 ? 0.12 : 0) + (b === 0 ? 0.04 : 0); if (like > best[0] + 1e-9) best = [like, b] }
  return best[1]
}

export function songMusic({ name = 'song', piece: id = null, bpm, parts, sound, level = 0 }) {
  const beat = 60 / bpm, bar = 4 * beat, all = Object.fromEntries(parts.map((one) => [one.kind, one])), pieces = {}
  let ctx = null, out = null, runs = []
  const which = (part, step) => (part === 'walk' ? [step > 1 ? 'full' : 'lift', 'full', 'lift', 'calm'].find((kind) => all[kind]) : part)
  /** One part as a sound of its own: LAP before its first bar, its bars, and what rings on; one that goes round runs into that LAP again. */
  function piece(whole, { kind, at, bars, tail = 0, gain = 0 }) {
    const { rate } = whole, lap = Math.round(LAP * rate), first = Math.round(at * rate), size = Math.round(bars * bar * rate), more = kind === 'end' ? Math.round(tail * rate) : 0, loud = 10 ** ((gain + level) / 20)
    const made = ctx.createBuffer(2, lap + size + more, rate)
    for (const [side, read] of [whole.left, whole.right].entries()) {
      const write = made.getChannelData(side)
      for (let i = 0; i < write.length; i += 1) write[i] = (read[first - lap + i] ?? 0) * loud
      if (kind === 'end') { const gone = Math.min(write.length, Math.round(0.6 * rate)); for (let i = 0; i < gone; i += 1) write[write.length - 1 - i] *= Math.sin((i / gone) * (Math.PI / 2)) ** 2 } else for (let i = 0; i < lap; i += 1) { const u = i / lap; write[size + i] = write[size + i] * Math.cos((u * Math.PI) / 2) + (read[first - lap + i] ?? 0) * loud * Math.sin((u * Math.PI) / 2) }
    }
    return made
  }
  /** `kind` from its bar `from` on, whose line is at `at`. A share of a bar too: a film begins where its first bar line needs it. */
  function begin(kind, at, now, from = 0) {
    const source = ctx.createBufferSource(), gain = ctx.createGain(), one = { kind, at, from, level: new Level(gain.gain, 0), stop(when) { try { source.stop(Math.max(0, when)) } catch { /* it never began */ } }, stays() { try { source.stop(ctx.currentTime + 1e6) } catch { /* it is over */ } } }
    source.buffer = pieces[kind]
    if (kind !== 'end') { source.loop = true; source.loopStart = LAP; source.loopEnd = LAP + all[kind].bars * bar }
    source.connect(gain).connect(out)
    // what comes before the bar line is heard when there is still time for it
    const lap = from % 1 ? 0 : Math.max(0, Math.min(LAP, at - now))
    one.level.go(1, at - lap, lap > 0.02 ? at - 0.005 : at + LAP)
    source.start(at - lap, LAP - lap + from * bar)
    if (kind === 'end') one.over = at + pieces.end.duration - LAP - from * bar
    return one
  }
  // only what comes after its last moment is forgotten: a part that has not begun yet is planned to go before it is heard,
  // and its coming in has to stay
  const leave = (one, now, at) => { one.level.hold(Math.max(now, at - 0.06)).go(0, at - 0.06, at + 0.02); one.stop(at + 0.04) }
  // a part in its first moment is still coming in, and counts
  const heard = (one, t) => Boolean(one) && one.kind !== 'end' && Math.max(one.level.at(t), one.level.at(t + LAP)) > 0.3
  /** What was planned after `now` and has not begun is taken back; what plays goes on playing. */
  function back(now) {
    const later = runs.filter((one) => one.at - LAP > now)
    for (const one of later) one.stop(0)
    runs = runs.filter((one) => !later.includes(one))
    const on = runs.at(-1)
    runs = on ? [on] : []
    if (heard(on, now)) { on.level.hold(now).go(1, now, now + 0.1); on.stays() }
    return on
  }
  /** `kind` joins what plays at the bar line `line`. */
  function join(kind, line, now, from = null) {
    const was = runs.at(-1), bars = Math.round((line - was.at) / bar + was.from), old = all[was.kind], here = ((bars % old.bars) + old.bars) % old.bars
    leave(was, now, line)
    runs.push(begin(kind, line, now, from ?? entry(old.notes?.[here], here, all[kind])))
  }
  const lineOf = (one, t) => next({ first: one.at + (Math.ceil(one.from) - one.from) * bar, beat }, t - 0.03, 4)
  const fades = (one, from) => one.level.go(0, from + STAYS, from + STAYS + FADES)

  return {
    name, piece: id, bpm, begins: false, walks: 4,
    /** How it sounds lying flat and rising: [Hz, width]. Its calm part is calm already. */
    flat: [2600, 0.35], rising: [6000, 0.65],
    get bar() { return bar },
    connect(node) { out = node },
    async load(context) { ctx = context; const whole = await sound(ctx); for (const one of parts) pieces[one.kind] = piece(whole, one) },
    play(part, at, { now, fresh = false, step = 1, until = Infinity, from = 0, bars = CLOSES }) {
      // a close longer than what was kept of it: what plays goes on until its bars begin
      if (part === 'end' && bars > all.end.bars) at += (bars - all.end.bars) * bar
      const on = back(now), kind = which(part, step), sounds = heard(on, now)
      const close = kind === 'end' ? Math.max(0, all.end.bars - Math.max(1, bars)) : null
      if (!sounds) { if (on) { on.level.hold(now).go(0, now, Math.max(now + 0.05, at)); on.stop(Math.max(now + 0.05, at) + 0.02); runs = [] } runs.push(begin(kind, at, now, close ?? from)) } else {
        const line = lineOf(on, at), off = Math.abs(((at - on.at) / beat) * 2 - Math.round(((at - on.at) / beat) * 2)) * (beat / 2)
        // told to begin a bar where no beat is: only then the beat is a new one
        if (fresh && off > 0.04) { leave(on, now, at); runs.push(begin(kind, at, now, from)) } else if (on.kind !== kind) join(kind, line, now, close)
      }
      const last = runs.at(-1)
      if (part === 'walk' && until < Infinity && kind !== 'calm') { join('calm', lineOf(last, Math.max(until, last.at + bar)), now); const calm = runs.at(-1); fades(calm, calm.at) } else if (kind === 'calm') fades(last, Math.max(at, last.at))
    },
    grid(t) { const on = runs.filter((one) => one.at - LAP <= t).at(-1); return heard(on, t) ? { first: on.at + (Math.ceil(on.from) - on.from) * bar, beat } : null },
    back,
    stop(at, seconds = 0.3) { for (const one of runs) { one.level.hold(at).go(0, at, at + seconds); one.stop(at + seconds + 0.02) } runs = [] },
    /** For the checks: what is planned, in order. */
    plan: () => runs.map(({ kind, at, from, over }) => ({ kind, at, from, ...(over ? { over } : {}) })),
  }
}

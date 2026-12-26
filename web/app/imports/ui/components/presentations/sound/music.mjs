// What the player asks of music, and the two kinds that are ready: our own score, and a finished track cut at bars that
// were measured. (A third, sound that streams in while it is made, is in stream.mjs.) Times are seconds of the sound
// engine. A kind of music is:
//
//   name, bpm
//   begins              whether it can begin a bar at any moment. If not, a move can only come to a beat that is there.
//   load(ctx)           → a promise: everything worked out or decoded
//   connect(node)
//   play(part, at, how) the part has begun by `at`:
//                         'calm'  the drawing lies flat: no beat
//                         'walk'  the drawing stands: with a beat
//                         'end'   the last chord
//                       how: { now      the moment this was decided: what was planned after it is void
//                              fresh    begin a bar at `at`; otherwise go on, and what is new joins at a bar line
//                              rise     seconds of rising before `at`; 0: none
//                              bloom    whether a chord opens at `at`, and how much softer than usual (dB): null, or 0, -2 …
//                              step     how many steps deep into 3D: each brings one more voice
//                              until    when standing still begins to thin it out; Infinity: never }
//   grid(t)             → { first, beat } while a beat is heard, otherwise null
//   back(now)           what was planned and has not begun is taken back
//   stop(at, seconds)   fades out and is over
import { Level } from './kit.mjs'
import { next } from './grid.mjs'
import { drawPart, PARTS } from './score.mjs'

/** Standing still: the bass stays this many bars longer than the beat; the held chord this long, in seconds, and then it fades. */
const BASS_STAYS = 4, BED_STAYS = 60, BED_FADES = 8

const plug = (ctx, buffer, out, { loop = null } = {}) => {
  const source = ctx.createBufferSource(), gain = ctx.createGain()
  source.buffer = buffer
  if (loop) { source.loop = true; [source.loopStart, source.loopEnd] = loop }
  source.connect(gain).connect(out)
  return { source, gain, stop(at) { try { source.stop(Math.max(0, at)) } catch { /* it never began */ } } }
}

/** Our own score. `pause`: how the page gets its turn while the parts are drawn; without it they are drawn at one go. */
export function scoreMusic(score, { pause = null } = {}) {
  const beat = 60 / score.bpm, bar = 4 * beat
  let ctx = null, out = null, now_ = null, pending = null
  const parts = {}
  const LAYERS = ['bed', 'bass', 'beat', 'top']
  /** The four layers from bar one at `at`, all but the bed silent. */
  function begin(at, from = 0) {
    const all = ctx.createGain(), start = at - from * bar, layers = {}
    all.connect(out)
    for (const name of LAYERS) {
      const one = plug(ctx, parts[name], all, { loop: [0, parts[name].duration] })
      one.level = new Level(one.gain.gain, 0)
      one.source.start(at, (from * bar) % parts[name].duration)
      layers[name] = one
    }
    return { start, layers, all, stop(when) { for (const one of Object.values(layers)) one.stop(when) } }
  }
  /** A thing that happens once, ending or beginning at a time. */
  const once = (name, at, { from = 0, soft = 0 } = {}) => {
    const one = plug(ctx, parts[name], out)
    one.level = new Level(one.gain.gain, from ? 0 : 10 ** (soft / 20))
    if (from) one.level.go(10 ** (soft / 20), at, at + 0.08)
    one.source.start(at, from)
    return { ...one, at }
  }
  function back(now) {
    if (!pending || pending.at <= now) return
    const { fresh, old, shots } = pending
    for (const one of shots) if (one.at > now) one.stop(0); else { one.level.hold(now).go(0, now, now + 0.06); one.stop(now + 0.08) }
    if (fresh) {
      fresh.stop(0)
      now_ = old
      if (old) { for (const one of Object.values(old.layers)) one.source.stop(now + 1e6); old.layers.bed.level.hold(now).go(1, now, now + 0.3) }
    }
    pending = null
  }
  return {
    name: score.name, bpm: score.bpm, begins: true,
    get bar() { return bar },
    connect(node) { out = node },
    async load(context) {
      ctx = context
      for (const part of PARTS) {
        const work = drawPart(score, part, ctx.sampleRate)
        let step = work.next()
        while (!step.done) { if (pause) await pause(); step = work.next() }
        const { left, right } = step.value
        parts[part] = ctx.createBuffer(2, left.length, ctx.sampleRate)
        parts[part].copyToChannel(left, 0); parts[part].copyToChannel(right, 1)
      }
    },
    play(part, at, { now, fresh = false, rise = 0, bloom = null, step = 1, until = Infinity, from = 0 }) {
      back(now)
      const shots = [], old = now_, new_ = fresh || !old
      if (part === 'end') {
        shots.push(once('end', at))
        if (old) { for (const one of Object.values(old.layers)) one.level.hold(now).go(0, at - 0.35, at + 0.25); old.stop(at + 0.3) }
        now_ = null; pending = null
        return
      }
      if (rise > 0.1) { const long = Math.min(rise, bar); shots.push(once('rise', at - long, { from: bar - long + 1e-4 })) }
      if (bloom !== null) shots.push(once('bloom', at, { soft: bloom }))
      if (new_) {
        now_ = begin(at, from)
        if (old) { old.layers.bed.level.keep(now, at - 0.3).go(0, at - 0.3, at + 0.3); for (const name of ['bass', 'beat', 'top']) old.layers[name].level.hold(now).go(0, at - 0.05, at - 0.005); old.stop(at + 0.35) }
      }
      const { layers, start } = now_, grid = { first: start, beat }, line = (t) => next(grid, t - 0.03, 4)
      const to = (name, value, begins, ends) => layers[name].level.go(value, begins, ends)
      if (new_) to('bed', 1, at - 0.01, old || part === 'walk' ? at + 0.05 : at + 0.1); else { for (const one of Object.values(layers)) one.level.hold(now); to('bed', 1, now, now + 0.8) }
      if (part === 'walk') {
        // the drums were there a moment before the beat, or its first stroke would be cut
        for (const name of ['bass', 'beat']) to(name, 1, at - 0.03, at - 0.004)
        const joins = line(at)
        if (step > 1) to('top', 1, joins - 0.03, joins - 0.004)
        if (until < Infinity) {
          const leaves = line(until), later = leaves + BASS_STAYS * bar
          to('beat', 0, leaves - 0.07, leaves - 0.004); to('top', 0, leaves + bar - 0.07, leaves + bar - 0.004); to('bass', 0, later - 0.07, later - 0.004)
        }
      } else for (const name of ['bass', 'beat', 'top']) to(name, 0, Math.max(now, at - 0.3), at)
      if (until < Infinity || part === 'calm') to('bed', 0, at + BED_STAYS, at + BED_STAYS + BED_FADES)
      pending = { at, fresh: new_ ? now_ : null, old: new_ ? old : null, shots }
    },
    grid: (t) => (now_ && t >= now_.start && now_.layers.beat.level.at(t) > 0.3 ? { first: now_.start, beat } : null),
    back,
    stop(at, seconds = 0.3) {
      if (pending) { for (const one of pending.shots) { one.level.hold(at).go(0, at, at + seconds); one.stop(at + seconds + 0.02) } if (pending.old) pending.old.stop(at + seconds) }
      if (now_) { for (const one of Object.values(now_.layers)) one.level.hold(at).go(0, at, at + seconds); now_.stop(at + seconds + 0.02) }
      now_ = null; pending = null
    },
  }
}

/** Two pieces of a track overlap by this much, in seconds, all of it before the bar line: the first stroke of a bar is never faded. */
const LAP = 0.08
/**
 * A finished track (somebody made it, or something did), cut at bars that were measured, never at bars that were
 * ordered. `sound(ctx)`: a promise of it, decoded. `level`: dB. `sections`: { calm, rise, walk, end }, each { from, bars } with `from` the second its first bar begins.
 */
export function trackMusic({ name, bpm, sections, sound, level = 0 }) {
  const beat = 60 / bpm, bar = 4 * beat, loud = 10 ** (level / 20)
  let ctx = null, out = null, now_ = null, planned = []
  const cut = {}
  /** One section as a sound of its own: LAP of what comes before it, then its bars; its last moment runs into that LAP again, so that it can go round. */
  function piece(whole, { from, bars }) {
    const { sampleRate: rate } = whole, lap = Math.round(LAP * rate), first = Math.round(from * rate), size = Math.round(bars * bar * rate), made = ctx.createBuffer(2, lap + size, rate)
    for (let side = 0; side < 2; side += 1) {
      const read = whole.getChannelData(Math.min(side, whole.numberOfChannels - 1)), write = made.getChannelData(side)
      for (let i = 0; i < lap + size; i += 1) write[i] = (read[first - lap + i] ?? 0) * loud
      for (let i = 0; i < lap; i += 1) { const u = i / lap; write[size + i] = write[size + i] * Math.cos((u * Math.PI) / 2) + (read[first - lap + i] ?? 0) * loud * Math.sin((u * Math.PI) / 2) }
    }
    return made
  }
  function begin(section, at, { round = false, skip = 0 } = {}) {
    const one = plug(ctx, cut[section], out, round ? { loop: [LAP, cut[section].duration] } : {})
    one.level = new Level(one.gain.gain, 0)
    const lap = Math.min(LAP, at)
    one.level.go(1, at - lap, at - (lap ? 0.005 : -0.02))
    one.source.start(at - lap, LAP - lap + skip)
    return Object.assign(one, { section, at })
  }
  // what has not begun yet keeps its coming in: only what comes after its last moment is forgotten
  const leave = (one, now, at) => { one.level.hold(Math.max(now, at - 0.06)).go(0, at - 0.06, at + 0.02); one.stop(at + 0.03) }
  function back(now) {
    const begun = planned.filter((one) => one.at <= now + LAP)
    for (const one of planned) if (one.at > now) one.stop(0)
    planned = begun
    const last = begun.at(-1) ?? now_
    if (last && last.at <= now) { last.level.hold(now).go(1, now, now + 0.1); try { last.source.stop(now + 1e6) } catch { /* over */ } }
    now_ = last ?? null
  }
  return {
    name, bpm, begins: true,
    get bar() { return bar },
    connect(node) { out = node },
    async load(context) { ctx = context; const whole = await sound(ctx); for (const [section, where] of Object.entries(sections)) cut[section] = piece(whole, where) },
    play(part, at, { now, fresh = false, rise = 0, until = Infinity, from = 0 }) {
      // what goes on goes on: a track has no voices that could join
      if (part === 'walk' && !fresh && now_?.section === 'walk') { back(now); if (until < Infinity) thin(now, until); return }
      back(now)
      const old = now_
      planned = []
      const add = (one) => { if (planned.length) leave(planned.at(-1), now, one.at); else if (old) leave(old, now, one.at); planned.push(one); return one }
      if (rise > 0.2 && part === 'walk') { const long = Math.min(rise, bar); add(begin('rise', at - long, { skip: bar - long })) }
      now_ = add(begin(part, at, { round: part !== 'end', skip: part === 'calm' ? from * bar : 0 }))
      if (part === 'walk' && until < Infinity) thin(now, until)
    },
    grid: (t) => { const on = [now_, ...planned].filter((one) => one && one.at <= t).at(-1); return on?.section === 'walk' && on.level.at(t) > 0.3 ? { first: on.at, beat } : null },
    back,
    stop(at, seconds = 0.3) { for (const one of new Set([...planned, now_])) if (one) { one.level.hold(at).go(0, at, at + seconds); one.stop(at + seconds + 0.02) } planned = []; now_ = null },
  }
  /** Standing still: from the bar line at `until` its calm part, and after a minute nothing. */
  function thin(now, until) {
    const walk = planned.find(({ section }) => section === 'walk') ?? now_, line = next({ first: walk.at, beat }, until - 0.03, 4), calm = begin('calm', line, { round: true })
    walk.level.go(0, line - 0.06, line + 0.02)
    calm.level.go(0, line + BED_STAYS, line + BED_STAYS + BED_FADES)
    if (!planned.includes(walk)) planned.push(walk)
    planned.push(calm)
  }
}

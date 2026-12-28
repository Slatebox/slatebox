// Music and effects for a presentation, joined to the camera's moves. The live presenter tells it of each move as it sets
// out (livePresenter.mjs, liftStage.mjs: `sound`), and asks how long one should take; this decides when the landing is,
// lets the music meet it there, and takes back what no longer comes when a move is cut short. A film's sound is made the
// same way, on a clock that stands still (`filmClock`). Fetched only for a talk with sound; without it nothing here runs.
//
//   createPlayer({ ctx, out, clock }) → { use({ music, effects, places }), timeFor, onMove, coming, begin, finish, volume, mute, last, close,
//                                         and for a talk that goes to each thing: runFor, onCall, onAir, words }
import { arrivals, SMALL, speedOf, TRAVEL } from './effects.mjs'
import { LANDS, landsAt, meet, nearest, reaches, stretch, wayOf } from './grid.mjs'
import { Level } from './kit.mjs'
import { placeOf } from './places.mjs'

/** One picture of a 60 Hz screen, and one block of sound (128 samples at 48 kHz), in seconds. */
const FRAME = 1 / 60, BLOCK = 128 / 48000
/** How much sooner than asked a landing may be heard against the page's clock (sound-live saw 3.8 ms), in seconds. */
const SOONER = 0.004
/**
 * Seconds a sound is heard after the camera is there: the first picture that shows it can come a whole frame later, and the sound
 * starts in a block of its own, so the landing waits for both, and for what the browser may take off. Late is forgiven, early is not.
 * Never "on the first picture that shows it": a slow picture would drag the beat.
 */
export const AFTER = FRAME + BLOCK + SOONER
/** Two bars with a beat, then standing still thins the music out. */
const WALKS = 2
/** Two presses closer than this, in seconds, are somebody looking for a place: air, but no hit and no new bar. */
const HURRY = 0.6
/** The same hit again within this many seconds is softer each time, down to the least, in dB. */
const AGAIN = 30, SOFTER = -2, SOFTEST = -6
/** The music takes a short breath before each landing: half as loud for its last .08 s. Without it a landing between two strokes is lost in what is already playing. */
const BREATH = 10 ** (-6 / 20)
/** How the drawing sounds lying flat, and standing: how far up the music reaches (Hz), and how wide it is. */
const FLAT = [1100, 0.3], RISING = [4200, 0.6], STANDS = [19000, 1]
/** An ordinary step, across the flat slate, against a way across in 3D: softer, in dB; and how big the shortest one sounds. The part of it the camera is on its way in. */
const FLATLY = -3, LEAST_WAY = 0.35, ACROSS = { flight: [0, 0.95], slide: [0.04, 0.9] }
/** A thing the camera only passes lands so much softer than one it stops at, in dB; a number counts for so long, in seconds, with a tick no oftener than this. */
const PASSED = -6, COUNTS = 0.7, TICK_EACH = 0.125
/** A thing whose moment is gone by more than this, in seconds, is not heard any more. */
const LATE = 0.12
/** While words are there to be read the music is so much quieter, in dB, and takes this long to go down and come back. */
const READ = -3, READS = 0.5
/** How long one music takes to give way to another in the middle of a talk, in seconds. */
const TAKES = 0.4
/** How far ahead or behind a rise that comes by itself may be put, in seconds, to land where the music has a beat. */
const GIVES = 0.17

/** The page's time (performance.now) as the sound engine's, so that `of(t)` is heard at `t`. */
export function pageClock(ctx, win = globalThis) {
  const pair = () => {
    const said = ctx.getOutputTimestamp?.()
    const page = win.performance.now()
    // a browser that gives nothing, or a time that cannot be: what it says of its delay instead
    if (said?.contextTime > 0 && Math.abs(said.contextTime + (page - said.performanceTime) / 1000 - ctx.currentTime) < 0.5) return [said.contextTime, said.performanceTime]
    return [ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0), page]
  }
  return {
    of(ms) { const [t, page] = pair(); return t + (ms - page) / 1000 },
    page(t) { const [at, page] = pair(); return page + (t - at) * 1000 },
    /** The first moment something can still be changed. */
    soon: () => ctx.currentTime + 0.006,
    ms: () => win.performance.now(),
  }
}
/** A film's: its own time, in ms, and it is told of each move at the moment it sets out. */
export function filmClock() { let at = 0; return { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => at / 1000, ms: () => at, set(ms) { at = ms } } }

const middle = ({ x, y, width, height }) => [x + width / 2, y + height / 2]
/** How much of a move it is, 0 to 1, and to which side it goes, -1 to 1: from one place of the camera to the next. */
export function sizeOf(from, to) {
  if (!from?.frame || !to?.frame) return { size: 0.6, side: 0 }
  const [a, b] = [middle(from.frame), middle(to.frame)], wide = (from.frame.width + to.frame.width) / 2, dx = (b[0] - a[0]) / wide, dy = (b[1] - a[1]) / wide
  const zoom = Math.log2(to.frame.width / from.frame.width), turn = (to.turn || 0) - (from.turn || 0), lean = (to.tilt || 0) - (from.tilt || 0)
  return { size: Math.min(1, Math.hypot((2 * Math.hypot(dx, dy)) / 3, zoom / 2, turn / 60, lean / 60)), side: Math.max(-1, Math.min(1, dx * 1.6)) }
}

export function createPlayer({ ctx, out = ctx.destination, clock = pageClock(ctx), stays = false }) {
  const master = ctx.createGain(), fx = ctx.createGain(), into = ctx.createGain()
  const loud = new Level(master.gain, 1)
  master.connect(out); fx.connect(master)
  // the music's own way out: how bright and how wide it is follows the drawing
  const dull = ctx.createBiquadFilter(), split = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(2), [mid, side, minus, wide, other] = [0.5, 0.5, -1, 1, -1].map((value) => { const gain = ctx.createGain(); gain.gain.value = value; return gain })
  dull.type = 'lowpass'; dull.Q.value = 0.3
  into.channelCount = 2; into.channelCountMode = 'explicit'
  const breath = ctx.createGain(), hush = new Level(breath.gain, 1), bed = ctx.createGain(), under = new Level(bed.gain, 1)
  bed.connect(breath).connect(dull).connect(split)
  split.connect(mid, 0); split.connect(mid, 1); split.connect(side, 0); split.connect(minus, 1); minus.connect(side); side.connect(wide); wide.connect(other)
  mid.connect(join, 0, 0); mid.connect(join, 0, 1); wide.connect(join, 0, 0); other.connect(join, 0, 1); join.connect(master)
  const reach = new Level(dull.frequency, FLAT[0]), width = new Level(wide.gain, FLAT[1])
  const open = ([hz, much], now, from, to) => { reach.hold(now).go(hz, from, to); width.hold(now).go(much, from, to) }

  // places keep out of the music's own way: they follow only how loud it was made
  const around = ctx.createGain(), aloud = new Level(around.gain, 1), reading = ctx.createGain(), read = new Level(reading.gain, 1)
  around.connect(master); into.connect(reading).connect(bed)

  let room = null, echo = null
  let music = null, effects = null, up = false, step = 0, muted = false
  let move = null // the one under way: { kind, at, seconds, hit, way, lands, by }
  let expected = null // a rise known before it sets out: { at: when it lands, way }
  let began = false
  let lastStart = -Infinity, hits = []
  let asked = null // what timeFor answered last
  let places = null, calls = [], seen = {}
  const last = { seen: 0, heard: 0, by: '', kind: '' }
  const bar = () => music?.bar ?? 2.5, walks = () => (music?.walks ?? WALKS) * bar(), flat = () => music?.flat ?? FLAT, rising = () => music?.rising ?? RISING

  function cut(now) {
    if (!move) return
    if (move.ends > now) move.way.level.hold(now).go(0, now, now + 0.06)
    if (move.hit > now) { hush.hold(now).go(1, now, now + 0.04); move.lands.level.hold(now).go(0, now, now + 0.002); music?.back(now); if (move.kind === 'lift') hits.pop() }
  }
  /** One volume for all the sounds of one thing, so that they can be taken away; `space` of it goes through the room, which rings out by itself. */
  const hand = (space) => {
    const gain = ctx.createGain()
    gain.connect(fx)
    if (room) { const send = ctx.createGain(); send.gain.value = space; gain.connect(send); send.connect(room) }
    return { gain, level: new Level(gain.gain, 1) }
  }

  /** What is called and has not landed yet is taken back: all of it, or what was called before `since`. */
  const uncall = (now, since = Infinity) => { calls = calls.filter((one) => { if (one.lands <= now) return false; if (one.told >= since) return true; one.level.hold(now).go(0, now, now + 0.02); return false }) }
  const surround = (now) => places?.go(placeOf(seen, music?.piece), now)

  const player = {
    last,
    /**
     * Which music and which effects; either may be null. In the middle of a talk too: what stands goes on in the new sound. Music
     * that is the same goes on where it is, playing or faded away; `again`: it begins anew. `at`: other music takes over at that moment
     * and not at once (turnAt); `part`: how it goes on there, null: it waits, silent, for the next move.
     */
    use(next) {
      const now = clock.soon(), had = music, at = next.at ?? now + 0.12, part = next.part === undefined ? (up ? 'walk' : 'calm') : next.part
      const lost = Boolean(move && move.hit > now)
      if (move) cut(now)
      if (next.music !== music) had?.stop(next.at ? Math.max(now, at - TAKES / 2) : now, next.at ? TAKES : 0.25)
      if (next.places !== places) places?.stop(now)
      uncall(now)
      ;({ music = null, effects = null, places = null } = next)
      if (effects?.echo && effects.echo !== echo) { room?.disconnect(); echo = effects.echo; room = ctx.createConvolver(); room.normalize = false; room.buffer = echo; room.connect(fx) } else if (!effects?.echo) { room?.disconnect(); room = null; echo = null }
      music?.connect(into); places?.connect(around)
      surround(now)
      if (music?.flat && !up) open(flat(), now, now, now + 0.1)
      if (music && began && (music !== had || lost || next.again)) { if (part) music.play(part, at, { now, fresh: true, step, until: stays ? Infinity : at + walks() }) }
    },
    /**
     * Where other music could take over now without anybody minding: { at, part }, or null while a move is under way or the next bar line is
     * still far off: then it is asked again. Where no beat is heard any moment will do.
     */
    turnAt() {
      const now = clock.soon()
      if (expected || (move && move.ends + 0.1 > now)) return null
      const heard = music?.grid(now)
      if (!heard) return { at: now + TAKES, part: 'calm' }
      const long = 4 * heard.beat, line = heard.first + Math.ceil((now + 0.12 - heard.first) / long) * long
      return line - now > 0.6 ? null : { at: line, part: 'walk' }
    },
    /** How long a move that sets out now should take, in ms. It never waits. `chosen`: somebody chose its length or feel, and it takes that. */
    timeFor(kind, usual, { alone = false, chosen = false, feel, from, to } = {}) {
      const at = clock.ms(), beat = music?.grid(clock.of(at) + 0.05)
      if (expected && kind === 'lift' && !chosen) {
        // the bar is on its way already: a little longer or shorter, and it lands there
        const ms = (clock.page(expected.at - AFTER) - at) / LANDS.lift
        const [least, most] = stretch(kind, usual)
        if (ms >= least && ms <= most) return ms
      }
      const met = meet({ kind, at, usual, alone, chosen, feel, way: feel === 'swoop' ? wayOf(from, to) : 1 }, beat ? { first: clock.page(beat.first) - AFTER * 1000, beat: beat.beat * 1000 } : null)
      asked = { kind, ...met, beat }
      return met.ms
    },
    /** `cue`: what is special about this way (item-sound.mjs CUES): { quiet: dB, bell }, or null for one that makes no sound; the music goes on as ever. */
    onMove({ kind: said, ms, at, from, to, size: told, side: way = 0, hops = 0, up: still, by: given, airy = 0, travel: told2 = ACROSS[said], heard, feel, thins = false, full = false, cue }) {
      // an ordinary step is a way across too, only softer; in a film they are silent, as its sound was made
      const now = clock.soon(), flatly = said in ACROSS, kind = flatly ? 'move' : said, share = LANDS[said] && landsAt(said, feel, feel === 'swoop' ? wayOf(from, to) : 1)
      const was = move, busy = was && was.ends > now
      const known = kind === 'lift' && expected && Math.abs(clock.of(at) + share * (ms / 1000) + AFTER - expected.at) < 0.04
      if (expected && !known) { expected.way.level.hold(now).go(0, now, now + 0.06); music?.back(now) }
      if (!known) expected = null
      cut(now)
      uncall(now, clock.of(at) - 0.005)
      move = null
      if (kind === 'cut') { if (still === false && up) { up = false; step = 0; open(flat(), now, now, now + 0.4); music?.play('calm', now + 0.5, { now }) } return }
      if (kind === 'still') {
        // no movement (somebody asked for less of it): no air, no hit, no beat. The music opens or closes with the picture
        if (still !== up) open(still ? STANDS : flat(), now, now, now + 0.8)
        up = Boolean(still); step = up ? step + 1 : 0
        music?.play('calm', now + 0.5, { now })
        return
      }
      const start = clock.of(at), seconds = ms / 1000, begins = Math.max(start, now), lands = heard === undefined ? start + share * seconds + AFTER : clock.of(heard)
      const by = given ?? (asked?.kind === said && Math.abs(asked.ms - ms) < 1 ? asked.by : flatly && music?.grid(now) ? 'none' : 'music'), hurry = start - lastStart < HURRY
      asked = null; lastStart = start
      if (flatly && (stays || !(told > 0.02))) return
      // the part in which the camera travels, and when light arrives, at the feel the move has
      const travel = told2 ?? (feel === 'soft' ? TRAVEL[kind].map((u) => reaches(feel, u)) : feel === 'swoop' ? [TRAVEL[kind][0], 0.8] : undefined), arrive = cue?.bell && !hurry && !hops ? [share] : arrivals(kind, hurry ? 0 : hops).map((u) => reaches(feel, u))
      const measured = told === undefined ? sizeOf(from, to) : { size: flatly ? LEAST_WAY + (1 - LEAST_WAY) * told : told, side: way }
      const hand1 = hand(0.8), hand2 = hand(0.6)
      const rises = kind === 'lift'
      hits = hits.filter((t) => lands - t < AGAIN)
      const softer = rises ? Math.max(SOFTEST, SOFTER * hits.length) : 0
      const quiet = softer + (hurry ? -6 : 0) + (flatly ? FLATLY : 0) + (cue?.quiet ?? 0), sounds = cue === null ? null : effects
      if (rises && !hurry) hits.push(lands)
      if (!hurry && lands - now > 0.1 && (kind !== 'move' || measured.size > SMALL)) {
        hush.hold(now).go(BREATH, lands - 0.16, lands - 0.08).go(1, lands - 0.006, lands)
        // and so does the air of the move, which is still on its way
        hand1.level.go(BREATH, Math.max(begins, lands - 0.16), lands - 0.06).go(1, lands + 0.08, lands + 0.2)
      }
      let bent = 0
      if (busy) { const [a, b] = was.travel; bent = 0.9 * speedOf(0)(((now - was.start) / was.seconds - a) / (b - a)) || 0 }
      sounds?.play({ out: hand1.gain, hit: hand2.gain, at: begins, move: { kind, seconds, ...measured, hops: hurry ? 0 : hops, land: lands - begins, hits: !hurry, quiet, airy, bent, travel, arrive } })
      if (rises && !hurry && !known) sounds?.breath({ out: hand1.gain, at: begins, seconds: lands - begins, quiet })
      move = { kind, start, seconds, ends: start + seconds, hit: lands, way: hand1, lands: hand2, by, travel: travel ?? TRAVEL[kind] }
      const wasUp = up
      // the drawing stays flat. With 3D to come the music waits for it, calm; without any it has its beat here
      if (flatly && !full) { Object.assign(last, { kind: said, by, seen: at + share * ms, heard: clock.page(lands), at: lands, bells: [] }); return }
      up = !flatly && kind !== 'settle'; step = up || full ? step + 1 : 0
      if (full && step === 1) open(STANDS, now, lands - 0.1, lands)
      if (!flatly && (up !== wasUp || rises)) {
        if (up && !known) open(rising(), now, now, lands - 0.1)
        if (up) { reach.go(STANDS[0], lands - 0.1, lands); width.go(STANDS[1], lands - 0.1, lands) } else open(flat(), now, lands - 0.45 * seconds, lands + 0.1)
      }
      // the answer: the music has said what it had to, and thins out from the next bar
      const leaves = stays && !thins ? Infinity : lands + (thins ? bar() : walks())
      if (music && !known) {
        if (kind === 'settle') music.play('calm', lands, { now })
        else if (!hurry && (by === 'music' || by === 'move')) music.play('walk', lands, { now, fresh: by === 'music', rise: rises ? lands - begins : 0, bloom: rises ? softer : null, step, until: leaves })
        else if (by === 'none') { const beat = music.grid(now); if (beat) music.play('walk', beat.first + Math.ceil((lands - beat.first) / beat.beat) * beat.beat, { now, step, until: leaves }) }
      }
      expected = null
      Object.assign(last, { kind: said, by, seen: at + share * ms, heard: clock.page(lands), at: lands, bells: arrive.map((u) => start + u * seconds) })
    },
    /**
     * How a run past many things goes with the beat: `usual` ms for each, no less than `least`. → { each, first } in ms, `first` from now,
     * so that every thing is called on a beat, half a beat or a quarter; the same as asked when no beat is heard.
     */
    runFor(count, usual, { least = Math.max(420, usual * 0.8), most = Math.max(750, usual * 1.2), first = usual } = {}) {
      const at = clock.ms(), heard = music?.grid(clock.of(at) + 0.05), plain = { each: usual, first }
      if (!heard || !(count > 0)) return plain
      const beat = heard.beat * 1000, near = (part) => { const each = Math.round(usual / (beat * part)) * beat * part; return each >= least && each <= most ? [each, part] : null }
      const [each, part] = near(1) ?? near(0.5) ?? near(0.25) ?? []
      if (!each) return plain
      const line = nearest({ first: clock.page(heard.first) - AFTER * 1000, beat }, at + first, Math.min(part, 0.5)), gap = beat * Math.min(part, 0.5)
      return { each, first: (line - at < 0.6 * first ? line + gap : line) - at }
    },
    /**
     * One thing is called: its name and number are there at `at`. A stop's landing is the camera's own; one that is passed has a softer
     * one of its own. `counts`: its number counts up before that, for `seconds`.
     */
    onCall({ kind, at, seconds = COUNTS, counts = false, side = 0 }) {
      if (!effects) return
      const now = clock.soon(), lands = Math.max(now, clock.of(at) + AFTER), quiet = kind === 'pass' ? PASSED : 0
      if (now - clock.of(at) > LATE) return
      const { gain, level } = hand(0.4)
      if (kind === 'pass') effects.play({ out: ctx.createGain(), hit: gain, at: now, move: { kind: 'move', seconds: Math.max(0.3, lands - now), size: 0.5, side, land: lands - now, quiet } })
      if (counts) for (let t = lands - TICK_EACH; t > Math.max(now, lands - Math.min(COUNTS, seconds)); t -= TICK_EACH) effects.tick?.({ out: gain, at: t, quiet, pan: side * 0.2 })
      calls.push({ told: now, lands, level })
    },
    /** What is around the drawing now, and what moves in it (places.mjs). Nothing more of it: {}. */
    onAir(what) { seen = what ?? {}; surround(clock.soon()) },
    /** Words to be read, or heard, from `ms` until `until`: the music goes down a little under them. The transition sounds stay. */
    words(ms, until) { const from = Math.max(clock.soon(), clock.of(ms)), to = clock.of(until); if (to - from > 2 * READS) read.go(10 ** (READ / 20), from, from + READS).go(1, to - READS, to) },
    /** A rise nobody has to press for lands at `ms`: a whole bar of rising before it. `exact`: `ms` is when it is heard (a film's beats and frames are both known). */
    coming(ms, { exact = false } = {}) {
      const now = clock.soon(), told = clock.of(ms) + (exact ? 0 : AFTER), heard = exact ? null : music?.grid(now)
      // music that is heard already keeps its beat: the rise comes to it
      const half = heard && nearest(heard, told, 0.5), lands = heard ? (Math.abs(half - told) <= GIVES ? half : nearest(heard, told, 0.25)) : told, long = Math.min(bar(), lands - now)
      if (long < 0.3) return
      const way = hand(0.6)
      expected = { at: lands, way }
      effects?.breath({ out: way.gain, at: lands - long, seconds: long })
      open(rising(), now, lands - long, lands - 0.1)
      music?.play('walk', lands, { now, fresh: true, rise: long, bloom: 0, step: 1, until: stays ? Infinity : lands + walks() })
    },
    /** The talk begins, lying flat. `from`: bars into the music. */
    begin(ms = clock.ms(), { from = 0 } = {}) { began = true; const now = clock.soon(); music?.play('calm', Math.max(now, clock.of(ms)), { now, fresh: true, from }) },
    /** The last chord lands at `ms`; `until`: when all of it is over, if something is over then. */
    finish(ms, { until = null, exact = false, bars } = {}) { const now = clock.soon(); music?.play('end', clock.of(ms) + (exact ? 0 : AFTER), { now, bars }); places?.stop(clock.of(ms)); began = false; if (until !== null) loud.go(0, clock.of(until) - 1.2, clock.of(until) - 0.02) },
    /** How loud the music is, in dB against how it was made. The transition sounds stay as they are. */
    volume(db) { const now = clock.soon(); for (const one of [under, aloud]) one.hold(now).go(10 ** (db / 20), now, now + (began ? 0.3 : 0)) },
    mute(on = !muted) { muted = on; const now = clock.soon(); loud.hold(now).go(on ? 0 : 1, now, now + 0.08); return muted },
    get muted() { return muted },
    get up() { return up },
    grid: () => music?.grid(clock.soon()) ?? null,
    /** Over: silent, and with nothing left that could sound. */
    close() { const now = clock.soon(); cut(now); uncall(now); move = null; music?.stop(now, 0.1); places?.stop(now); loud.hold(now).go(0, now, now + 0.1); setTimeout(() => { try { master.disconnect() } catch { /* gone */ } }, 200) },
  }
  return player
}

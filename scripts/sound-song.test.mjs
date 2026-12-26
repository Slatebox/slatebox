// A finished piece of music, from its bytes to a talk of any length: measured (measure.mjs), refused when it can't be used, cut
// at its bars (cut.mjs), packed (sound-pack.mjs), played live (sound/song.mjs) and laid under a film (sound/grid.mjs onBeats).
// The pieces are made with numbers here (lib/made-piece.mjs): nothing generated is in this repository.
import test from 'node:test'
import assert from 'node:assert/strict'
import { madePiece } from './lib/made-piece.mjs'
import { levelAt, pretendEngine } from './lib/pretend-sound.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'
import { cutTrack, mended, roundOf } from '../web/app/server/sound/cut.mjs'
import { measured } from '../web/app/server/sound/measure.mjs'
import { packedSize, unpackSound } from '../web/app/imports/api/common/sound-pack.mjs'
import { createPlayer } from '../web/app/imports/ui/components/presentations/sound/player.mjs'
import { onBeats } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { songMusic } from '../web/app/imports/ui/components/presentations/sound/song.mjs'
import { trackMusic } from '../web/app/imports/ui/components/presentations/sound/music.mjs'

const near = (a, b, by) => Math.abs(a - b) <= by, rms = (side, from, to) => { let sum = 0; for (let i = from; i < to; i += 1) sum += side[i] ** 2; return Math.sqrt(sum / (to - from)) }
const PIECE = madePiece(), MADE = madeTrack(PIECE.wav, PIECE.order)

test('a piece is measured from its sound: tempo, first beat, bars, parts, how loud, and where it closes', () => {
  assert.equal(MADE.ok, true, MADE.why)
  const track = MADE.measured
  assert.ok(near(track.bpm, 80, 0.05), `${track.bpm} beats a minute`)
  assert.ok(near(track.first, 0.04, 0.015), `first beat at ${track.first}`)
  assert.equal(track.bars, 34)
  assert.deepEqual(track.sections, [{ kind: 'calm', from: 0, bars: 8 }, { kind: 'lift', from: 8, bars: 8 }, { kind: 'full', from: 16, bars: 12 }, { kind: 'end', from: 28, bars: 6 }])
  assert.equal(track.close, 33)
  assert.ok(track.loud < -10 && track.loud > -40)
})
test('it is measured, not believed: a piece that is not at the ordered speed says its own', () => {
  const other = madePiece({ bpm: 81.5 }), said = measured(other, { ...other.order, bpm: 80 })
  assert.equal(said.ok, true, said.why); assert.ok(near(said.track.bpm, 81.5, 0.06), String(said.track.bpm))
})
test('refused: a voice, no steady beat, nothing to cut, too short, silent, not a sound file', () => {
  const why = (how) => { const one = madePiece(how), said = madeTrack(one.wav, one.order); return said.ok ? 'kept' : said.why }
  assert.equal(why({ voice: true }), 'voice')
  assert.equal(why({ free: true }), 'beat')
  assert.equal(why({ silent: true }), 'silent')
  assert.equal(why({ sections: [{ kind: 'calm', bars: 4 }, { kind: 'full', bars: 4 }, { kind: 'end', bars: 2 }] }), 'length')
  assert.equal(why({ sections: [{ kind: 'full', bars: 20 }, { kind: 'end', bars: 6 }] }), 'parts')
  assert.equal(madeTrack(Buffer.from('<html>no</html>'), PIECE.order).why, 'sound')
  assert.equal(madeTrack(PIECE.wav.subarray(0, 40), PIECE.order).why, 'sound')
})
test('kept are only the parts a talk goes round in, packed small, and every sample stays in its place', () => {
  const { track, data } = MADE, cut = cutTrack(PIECE, MADE.measured)
  assert.deepEqual(track.parts.map(({ kind, bars }) => [kind, bars]), [['calm', 8], ['lift', 8], ['full', 12], ['end', 4]])
  assert.equal(data.length, packedSize(track.frames))
  const back = unpackSound(data, track.frames)
  // the first beat of each part, found again in what was unpacked
  for (const part of track.parts) {
    const at = Math.round(part.at * back.rate), before = rms(back.left, at - 320, at - 32), after = rms(back.left, at + 64, at + 1600)
    assert.ok(after > before * 1.5, `${part.kind} begins where it says: ${before} ${after}`)
  }
  let off = 0, all = 0
  for (let i = 4000; i < track.frames - 4000; i += 7) { const t = (i * 48000) / 32000, a = Math.floor(t), v = cut.left[a] * (1 - (t - a)) + cut.left[a + 1] * (t - a); off += (back.left[i] - v) ** 2; all += v ** 2 }
  assert.ok(10 * Math.log10(all / off) > 24, `${(10 * Math.log10(all / off)).toFixed(1)} dB over what packing adds`)
  assert.throws(() => unpackSound(data.subarray(0, 100), track.frames))
})
test('a calm part that is fuller in its second half goes round in even bars: nothing falls away each time it begins again', () => {
  const one = madePiece({ grows: true }), said = madeTrack(one.wav, one.order)
  assert.equal(said.ok, true, said.why)
  const calm = said.track.parts.find(({ kind }) => kind === 'calm'), back = unpackSound(said.data, said.track.frames), bar = 240 / said.track.bpm
  const level = (n) => { const from = Math.round((calm.at + n * bar) * back.rate); return 20 * Math.log10(rms(back.left, from, from + Math.round(bar * back.rate))) }
  assert.ok(Math.abs(level(calm.bars - 1) - level(0)) < 3, `last bar ${level(calm.bars - 1).toFixed(1)} dB, first ${level(0).toFixed(1)} dB`)
  assert.equal(calm.bars % 4, 0)
  // an even part keeps all its bars; one that is never even goes round where the step is smallest
  const alike = Array.from({ length: 10 }, () => [1, 0])
  assert.deepEqual(roundOf({ from: 0, bars: 9 }, 8, alike, [9, 9, 9, 9, 9, 9, 9, 9, 9, 9]).bars, 8)
  assert.deepEqual(roundOf({ from: 0, bars: 4 }, 8, alike, [-30, -20, -20, -10]), { from: 0, bars: 4 })
})
test('a bar that holds its breath once does not become a hole each time the part goes round', () => {
  const one = madePiece({ hole: [23, 2] }), said = measured(one, one.order)
  assert.equal(said.ok, true, said.why)
  const full = said.track.sections.find(({ kind }) => kind === 'full'), bars = mended({ from: full.from, bars: 8 }, said.track)
  assert.equal(bars.length, 8); assert.ok(!bars.includes(23), bars.join())
  const whole = measured(PIECE, PIECE.order).track
  assert.deepEqual(mended({ from: 16, bars: 12 }, whole), Array.from({ length: 12 }, (_, k) => 16 + k), 'a part without one stays as it is')
})

/** The song on a pretend engine, with the player that plays it live. */
async function stage() {
  const ctx = pretendEngine(), music = songMusic({ name: 'made', bpm: MADE.track.bpm, parts: MADE.track.parts, sound: async () => unpackSound(MADE.data, MADE.track.frames) })
  const clock = { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 }, player = createPlayer({ ctx, clock })
  const effects = { async load() {}, breath() {}, play() {} }
  await music.load(ctx); player.use({ music, effects })
  const press = (ms, kind, more = {}) => { ctx.currentTime = ms / 1000; const long = player.timeFor(kind, { lift: 1450, move: 1400, settle: 1250 }[kind], more); player.onMove({ kind, ms: long, at: ms, size: 0.6, side: 0, ...more }); return { long, ...player.last } }
  return { ctx, music, player, press, sounding: (t) => ctx.started.filter((one) => one.at <= t && one.until > t) }
}
const BAR = 240 / MADE.track.bpm
test('live, talks from ten seconds to two hours: always music, parts join at bar lines, the beat never jumps', async () => {
  for (const [count, wait] of [[1, 6000], [3, 9000], [12, 21000], [60, 121000]]) {
    const { ctx, music, player, press } = await stage()
    player.begin(0)
    let ms = 2000
    for (let k = 0; k < count; k += 1) {
      const to = press(ms, ['lift', 'move', 'move', 'settle'][k % 4], { step: 1 + (k % 4) })
      assert.ok(to.long >= 1000 && to.long <= 1750, `the camera's time moves a little only: ${to.long}`)
      const plan = music.plan()
      // what is planned one after another keeps one count of bars, unless nothing was heard before
      for (let n = 1; n < plan.length; n += 1) { const gap = (plan[n].at - plan[n - 1].at) / BAR + (plan[n - 1].from % 1); assert.ok(near(gap, Math.round(gap), 1e-3), `${count} moves: ${JSON.stringify(plan)}`) }
      ms += wait * (0.4 + ((k * 7) % 10) / 10)
    }
    ctx.currentTime = ms / 1000
    player.finish(ms + 300)
    const plan = music.plan(), close = plan.at(-1)
    assert.equal(close.kind, 'end'); assert.ok(close.over > ms / 1000 && close.over < ms / 1000 + 5 * BAR + 4, 'the end is soon, and it is an end')
  }
})
/** How much of the music is heard at a time, 0 to 1 and a little more while two parts run into each other. */
const heardAt = (ctx, t) => ctx.started.filter((one) => one.buffer && one.at <= t && one.until > t).reduce((sum, one) => sum + levelAt(one.to.gain, t), 0)
const silences = (ctx, from, to) => { const out = []; for (let t = from; t < to; t += 0.02) if (heardAt(ctx, t) < 0.45) out.push(+t.toFixed(2)); return out }
test('live, the music is heard all the way: through each rise and each way across, and while it thins out again', async () => {
  for (const waits of [[5, 16, 16, 9], [5, 22, 22, 9], [4, 3, 2, 40], [1, 11.9, 12.1, 30]]) {
    const { ctx, player, press } = await stage()
    player.begin(0)
    let at = 0
    for (const [k, wait] of waits.entries()) { at += wait; press(at * 1000, ['lift', 'move', 'move', 'settle'][k], { step: k + 1 }) }
    assert.deepEqual(silences(ctx, 0.1, at + 60), [], `presses after ${waits.join(', ')} s`)
  }
})
test('a press in the very moment one part gives way to the next leaves no hole either', async () => {
  for (let off = -0.1; off <= 0.06; off += 0.01) {
    const { ctx, music, player, press } = await stage()
    player.begin(0); press(5000, 'lift')
    const line = music.plan().at(-1).at
    press((line + off) * 1000, 'move', { step: 2 })
    assert.deepEqual(silences(ctx, 0.1, line + 40), [], `${off.toFixed(2)} s from the bar line`)
  }
})
test('a finished track cut by hand keeps the bar of rising before a landing', async () => {
  const ctx = pretendEngine(), whole = ctx.createBuffer(2, 8000 * 80, 8000), part = (from) => ({ from, bars: 4 }), music = trackMusic({ name: 'cut', bpm: 96, sections: { calm: part(1), rise: { from: 11, bars: 1 }, walk: part(21), end: part(31) }, sound: async () => whole })
  await music.load(ctx); music.connect(ctx.destination)
  music.play('calm', 0.1, { now: 0 }); music.play('walk', 9, { now: 5, fresh: true, rise: 2.5, until: 19 })
  assert.deepEqual(silences(ctx, 0.2, 40), [])
})
test('no seam: a part that goes round is a whole number of bars, and its last moment runs into its first', async () => {
  const { ctx, player } = await stage()
  player.begin(0)
  const calm = ctx.started.find((one) => one.loop), { buffer, loopStart, loopEnd } = calm, side = buffer.getChannelData(0), rate = buffer.sampleRate
  assert.ok(near(loopEnd - loopStart, 8 * BAR, 1e-6))
  // the step from the last sample of a round to the first one is no larger than steps inside it
  const a = Math.round(loopEnd * rate), b = Math.round(loopStart * rate)
  let most = 0
  for (let i = a - 2000; i < a - 1; i += 1) most = Math.max(most, Math.abs(side[i + 1] - side[i]))
  assert.ok(Math.abs(side[b] - side[a - 1]) <= most * 1.5 + 1e-3, `${Math.abs(side[b] - side[a - 1])} against ${most}`)
})
test('flat is calm, 3D is fuller, standing still thins out to calm, and nothing jumps up', async () => {
  const { ctx, music, player, press } = await stage()
  player.begin(0); assert.deepEqual(music.plan().map(({ kind }) => kind), ['calm'])
  press(9000, 'lift'); assert.deepEqual(music.plan().map(({ kind }) => kind).slice(0, 2), ['calm', 'lift'])
  assert.equal(music.plan().at(-1).kind, 'calm', 'it comes back to calm when nobody goes on')
  press(16000, 'move', { step: 2 }); assert.ok(music.plan().some(({ kind }) => kind === 'full'))
  press(24000, 'settle'); assert.equal(music.plan().at(-1).kind, 'calm')
  void ctx
  const { parts } = MADE.track, level = (kind) => { const one = parts.find((part) => part.kind === kind), back = unpackSound(MADE.data, MADE.track.frames), from = Math.round(one.at * back.rate); return 20 * Math.log10(rms(back.left, from, from + Math.round(one.bars * BAR * back.rate))) + one.gain }
  assert.ok(level('full') - level('lift') < 5, 'from one step to the next'); assert.ok(level('lift') - level('calm') < 9, `a gentle lift: ${(level('lift') - level('calm')).toFixed(1)} dB`)
})

const film = (seconds, stops) => { const each = seconds / stops, fps = 30; return { fps, frames: Math.round(seconds * fps), seconds, cover: 10, beats: Array.from({ length: stops }, (_, i) => ({ stop: i, at: i * each + (i ? 1 : 0), travel: i ? 1 : 0, seconds: each - 1 + (i ? 0 : 1) })), casts: Array.from({ length: stops - 1 }, (_, k) => ({ rise: k === stops - 2 ? 0 : 1, at: (k + 1) * each, ms: 1000 })).filter((one, k, all) => one.rise !== (all[k - 1]?.rise ?? 0)), captions: [] } }
test('under a film of any length: every landing on a beat, the last one on a bar line, the last chord with the picture', () => {
  for (const bpm of [60, 80, 96, 118]) for (const seconds of [18, 28, 45.7, 63, 90]) for (const stops of [3, 5, 8]) {
    const beat = 60 / bpm, bar = 4 * beat, was = film(seconds, stops), { film: longer, moves, first, closes, added } = onBeats(was, { beat, strokes: 1, bar })
    const landed = moves.filter((move) => move.beat >= first)
    for (const move of landed) { const n = (move.beat - first) / beat; assert.ok(near(n, Math.round(n), 1e-6), `${bpm}/${seconds}/${stops}: ${n}`); assert.ok(move.beat - move.hit >= -0.04 && move.beat - move.hit < 0.04) }
    const last = (landed.at(-1).beat - first) / bar
    assert.ok(near(last, Math.round(last), 1e-6), 'the last landing begins a bar')
    assert.ok(closes >= 1)
    const chord = landed.at(-1).beat + (closes - 1) * bar
    assert.ok(longer.seconds >= chord + 1.55 && longer.seconds <= chord + bar + 0.05, `the last chord is heard, and the picture ends with it: ${longer.seconds} ${chord}`)
    assert.equal(moves[0].kind, 'lift'); assert.equal(landed.length, stops - 1)
    assert.ok(added >= -0.01 && added < beat * stops + 2 * bar + 2, `${added.toFixed(2)} s more`)
  }
})

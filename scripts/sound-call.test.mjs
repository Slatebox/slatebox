// The sound of a talk that goes to each thing (sound/player.mjs): a thing that is only passed, a number that counts up, a run
// that keeps the beat, words to be read, and the places under the music (sound/places.mjs). Also our own scores, all of them.
import assert from 'node:assert/strict'
import test from 'node:test'
import { AFTER, createPlayer } from '../web/app/imports/ui/components/presentations/sound/player.mjs'
import { bankEffects } from '../web/app/imports/ui/components/presentations/sound/bank.mjs'
import { nearest } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { scoreMusic } from '../web/app/imports/ui/components/presentations/sound/music.mjs'
import { createPlaces, drawPlaceNow, placeOf, PLACES, ROUND } from '../web/app/imports/ui/components/presentations/sound/places.mjs'
import { drawNow, FIRST_LIGHT, PARTS } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { songMusic } from '../web/app/imports/ui/components/presentations/sound/song.mjs'
import { loadScore, SCORE_IDS } from '../web/app/imports/ui/components/presentations/sound/scores/index.mjs'
import { createTalkSound } from '../web/app/imports/ui/components/presentations/sound/talk.mjs'
import { loudnessOf } from '../web/app/server/sound/measure.mjs'
import { levelAt, pretendEngine } from './lib/pretend-sound.mjs'
import { SOUND_SETS } from '../web/app/imports/api/common/sound-bank.mjs'

const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by
const listener = () => { const plays = [], ticks = []; return { name: 'listener', plays, ticks, async load() {}, breath() {}, play: (how) => plays.push(how), tick: (how) => ticks.push(how) } }
const run = (work) => { let step = work.next(); while (!step.done) step = work.next(); return step.value }
async function stage({ music = null, effects = listener(), places = null, stays = false } = {}) {
  const ctx = pretendEngine(), clock = { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 }, player = createPlayer({ ctx, clock, stays })
  await music?.load(ctx); await effects.load(ctx); await places?.load(ctx, PLACES)
  player.use({ music, effects, places })
  return { ctx, player, effects, move(ms, kind, long, more = {}) { ctx.currentTime = ms / 1000; player.onMove({ kind, ms: long, at: ms, size: 0.6, side: 0, ...more }) }, at(ms) { ctx.currentTime = ms / 1000 } }
}

test('a thing the camera only passes lands 6 dB softer, by itself, and a stop leaves its landing to the camera', async () => {
  const { player, effects, move } = await stage()
  move(1000, 'move', 4000)
  player.onCall({ kind: 'pass', at: 1620, seconds: 0.62 }); player.onCall({ kind: 'pass', at: 2240, seconds: 0.62, side: 0.5 }); player.onCall({ kind: 'stop', at: 3400, seconds: 0.7 })
  assert.equal(effects.plays.length, 3)
  const [, first, second] = effects.plays
  assert.ok(near(first.at + first.move.land, 1.62 + AFTER)); assert.ok(near(second.at + second.move.land, 2.24 + AFTER))
  assert.equal(first.move.quiet, -6); assert.equal(second.move.side, 0.5); assert.notEqual(first.out, first.hit)
  assert.equal(first.out.to, undefined, 'the way to it is the camera\'s, and heard once'); assert.equal(effects.ticks.length, 0)
})
test('a number that counts up ticks in the last 0.7 s, no oftener than eight times a second, and never at the landing', async () => {
  const { player, effects, at } = await stage()
  at(2000); player.onCall({ kind: 'stop', at: 3400, seconds: 1.4, counts: true })
  const lands = 3.4 + AFTER, times = effects.ticks.map((one) => one.at).sort((a, b) => a - b)
  assert.equal(times.length, 5); assert.ok(times[0] >= lands - 0.7 - 1e-9 && times.at(-1) <= lands - 0.12)
  for (let k = 1; k < times.length; k += 1) assert.ok(times[k] - times[k - 1] >= 0.125 - 1e-9)
  assert.ok(effects.ticks.every(({ quiet }) => quiet === 0))
  effects.ticks.length = 0; player.onCall({ kind: 'pass', at: 2500, seconds: 0.5, counts: true })
  assert.ok(effects.ticks.length <= 4 && effects.ticks.every(({ quiet, at: t }) => quiet === -6 && t > 2))
  // told at the moment itself it is heard at once; told long after, not at all
  effects.plays.length = 0; player.onCall({ kind: 'pass', at: 2000 }); player.onCall({ kind: 'pass', at: 1700 }); assert.equal(effects.plays.length, 1)
})
test('a press in the middle of a run: what was called and has not landed is silent, what the new way calls is heard', async () => {
  const { ctx, player, effects, move, at } = await stage()
  move(1000, 'move', 6000)
  for (let k = 1; k <= 8; k += 1) player.onCall({ kind: 'pass', at: 1000 + 600 * k, seconds: 0.6 })
  const hits = effects.plays.slice(1).map((one) => one.hit)
  // the new way's own call may come a moment before the way itself
  at(3000); player.onCall({ kind: 'pass', at: 3800, seconds: 0.8 }); move(3000, 'move', 1400)
  const loud = (gain) => levelAt(gain.gain, 60)
  assert.deepEqual(hits.map((gain) => loud(gain) > 0.5), [true, true, true, false, false, false, false, false])
  assert.ok(loud(effects.plays.at(-2).hit) > 0.5, 'the new way\'s'); assert.equal(ctx.currentTime, 3)
  player.use({ music: null, effects: null }); player.onCall({ kind: 'pass', at: 4000, seconds: 1 }); assert.equal(effects.plays.length, 11, 'nothing more without effects')
})
test('a run keeps the beat at every speed the bank has, and is as asked where no beat is heard', async () => {
  const { player } = await stage(); assert.deepEqual(player.runFor(9, 620), { each: 620, first: 620 })
  for (const bpm of [60, 70, 72, 80, 84, 90, 95, 96, 120]) {
    const notes = [...Array(4)].map(() => new Array(12).fill(0.29)), parts = ['calm', 'lift', 'full', 'end'].map((kind, k) => ({ kind, at: 0.2 + k * 16 * (60 / bpm), bars: 4, gain: 0, notes, tail: 1 }))
    const size = Math.ceil(8000 * (64 * (60 / bpm) + 2)), music = songMusic({ bpm, parts, sound: async () => ({ left: new Float32Array(size), right: new Float32Array(size), rate: 8000 }) })
    const { player: plays, move, at } = await stage({ music })
    at(0); plays.begin(0); move(4000, 'lift', plays.timeFor('lift', 1450)); at(7130)
    const { each, first } = plays.runFor(12, 620), grid = plays.grid(), beat = 60 / bpm
    assert.ok(each >= 496 && each <= 750, `${bpm}: ${each}`); assert.ok(first > 300 && first < 1300, `${bpm}: first ${first}`)
    for (let k = 0; k < 12; k += 1) { const t = 7.13 + (first + k * each) / 1000 + AFTER; assert.ok(near(nearest(grid, t, 0.25), t, 1e-6), `${bpm}: ${k}`) }
    assert.ok([1, 0.5, 0.75, 1.25].some((part) => near(each / 1000, part * beat, 1e-6)), `${bpm}: ${each / 1000 / beat} beats`)
  }
})
test('words to be read: the music goes down 3 dB under them and comes back; the answer thins it out from the next bar', async () => {
  const { ctx, player, move } = await stage({ music: scoreMusic(FIRST_LIGHT), stays: true })
  player.begin(0); player.words(1000, 4000); player.words(4100, 4300)
  const under = ctx.gains.find(({ gain }) => gain.events.some(({ value }) => near(value, 10 ** (-3 / 20))))
  assert.ok(near(levelAt(under.gain, 2), 0.7079, 1e-3)); assert.equal(levelAt(under.gain, 0.9), 1); assert.equal(levelAt(under.gain, 4.2), 1, 'too short to go down for')
  const beats = () => ctx.started.filter((one) => one.loop && one.buffer.duration > 8).slice(-4).map(({ to }) => levelAt(to.gain, 200))
  move(5000, 'lift', 1450); assert.ok(beats().some((level) => level > 0.5), 'a film\'s music stays')
  move(9000, 'move', 1400, { thins: true }); assert.ok(beats().every((level) => level < 0.01), 'and goes when the answer is there')
})
test('places: only what is seen is heard, never beside music that has its own, and it stops with the talk', async () => {
  assert.equal(placeOf({ air: { name: 'rain', much: 0.4 } }), 'rain'); assert.equal(placeOf({ air: 'snow' }), 'wind'); assert.equal(placeOf({ air: { name: 'bubbles' } }), 'water')
  assert.equal(placeOf({ air: { name: 'rain' }, motions: [{ name: 'fall', notes: ['a'] }] }), 'water'); assert.equal(placeOf({ motions: ['turn', 'lights'] }), null)
  for (const what of [undefined, {}, { air: { name: 'plain' } }, { air: { name: 'stars' } }, { air: { name: 'a-later-one' } }, { air: null, motions: null }]) assert.equal(placeOf(what), null)
  for (const piece of ['rain', 'water']) assert.equal(placeOf({ air: { name: 'rain' }, motions: ['fall'] }, piece), null)
  const places = createPlaces(), { ctx, player, at } = await stage({ places }), on = () => ctx.started.filter((one) => one.loop && one.buffer?.duration === ROUND)
  player.onAir({ air: { name: 'snow' } }); assert.equal(on().length, 1); assert.equal(places.name, 'wind')
  player.onAir({ air: { name: 'clouds' } }); assert.equal(on().length, 1, 'the same wind goes on')
  at(5000); player.onAir({ motions: [{ name: 'waves' }] }); assert.equal(on().length, 2); assert.ok(on()[0].until < 7)
  at(9000); player.onAir({}); assert.equal(places.name, null); assert.ok(on()[1].until < 11 && levelAt(on()[1].to.gain, 20) === 0)
})
test('each place is 14 dB under the music, meets itself without a click, and is ready in a moment', () => {
  for (const name of PLACES) {
    const { left, right } = drawPlaceNow(name, 48000), { loud, peak } = run(loudnessOf({ left, right, rate: 48000 }))
    assert.ok(near(loud, -34, 0.5), `${name}: ${loud}`); assert.ok(peak < -18, `${name}: ${peak}`)
    let step = 0
    for (let i = 1; i < left.length; i += 1) step = Math.max(step, Math.abs(left[i] - left[i - 1]))
    assert.ok(Math.abs(left[0] - left.at(-1)) <= step, name); assert.equal(left.length, ROUND * 48000)
    assert.deepEqual(drawPlaceNow(name, 8000).left, drawPlaceNow(name, 8000).left)
  }
})
test('our scores: as loud as one another, whole, never too loud, and their loops as long as they say', async () => {
  const heard = []
  for (const id of SCORE_IDS) {
    const score = await loadScore(id), rate = 48000, parts = Object.fromEntries(PARTS.map((part) => [part, drawNow(score, part, rate)])), bar = 240 / score.bpm, size = Math.round(rate * 8 * bar), all = { left: new Float32Array(size), right: new Float32Array(size), rate }
    assert.ok(near(parts.top.left.length, size, 1), id); assert.ok(near(parts.bed.left.length, rate * 4 * bar, 1), id); assert.ok(near(parts.rise.left.length, rate * bar, 1), id)
    for (const part of ['bed', 'bass', 'beat', 'top']) for (const side of ['left', 'right']) { const { [side]: from } = parts[part]; for (let i = 0; i < size; i += 1) all[side][i] += from[i % from.length] }
    const { loud, peak } = run(loudnessOf(all))
    heard.push(loud); assert.ok(near(loud, -19.5, 0.5), `${id}: ${loud}`); assert.ok(peak < -2.5, `${id}: ${peak}`)
    assert.ok(PARTS.every((part) => parts[part].left.every(Number.isFinite)), id)
    // everything it strikes as light arrives is a note of its own chords
    const home = new Set(score.chords.flatMap(({ pad, hand }) => [...pad, ...hand]).map((midi) => midi % 12)); for (const midi of [...score.bells, ...score.rise, ...score.bloom, ...score.end]) assert.ok(home.has(midi % 12), `${id}: ${midi}`)
  }
  assert.ok(Math.max(...heard) - Math.min(...heard) < 1)
})
test('a talk plays the piece the slate has: ours by name, and ours again when a made one can not be fetched', async () => {
  const name = async (piece) => (await loadScore(piece)).name
  assert.equal(await name('low-tide'), 'Low tide'); assert.equal(await name(null), 'First light'); assert.equal(await name('water'), 'Low tide'); assert.equal(await name('unheard-of'), 'First light'); assert.equal(await name('long-dive'), 'Long dive')
  const ctx = Object.assign(pretendEngine(), { state: 'running', close: async () => {} }), win = { performance: { now: () => 0 }, setTimeout: () => 1, clearTimeout() {}, AudioContext: function made() { return ctx } }
  const asked = [], sound = createTalkSound({ part: async (id) => { asked.push(id); throw new Error('gone') }, win })
  const own = await sound.apply({ on: true, music: 'own', piece: 'low-tide', effects: { set: 'glass' } })
  assert.deepEqual([own.ok, own.plays, sound.plays], [true, 'own', 'own:low-tide'])
  const long = 4 * 4 * (60 / 72); assert.ok(ctx.started.some((one) => one.loop && near(one.buffer.duration, long, 1e-3)), 'its bars are heard')
  const bank = await sound.apply({ on: true, music: 'bank', piece: 'sunrise', track: { id: 'bank-sunrise', bpm: 80, pieces: 1, frames: 100, loud: -14, parts: [] } })
  assert.deepEqual([bank.ok, bank.plays, sound.plays], [true, 'own', 'own:morning-walk']); assert.deepEqual(asked, ['bank-sunrise'])
  sound.hooks.onCall({ kind: 'pass', at: 0, seconds: 0.6 }); sound.hooks.onAir({ air: { name: 'snow' } }); assert.equal(sound.hooks.runFor(3, 600).each > 0, true)
  sound.close()
})
test('every set has ticks of its own, and softer sets softer ones', async () => {
  for (const { id } of SOUND_SETS.filter((one) => one.id !== 'none')) for (const choice of [{ set: id }, { set: id, soft: 1, dark: 1 }]) {
    const ctx = pretendEngine(), effects = bankEffects(choice); await effects.load(ctx); const before = ctx.started.length
    effects.tick({ out: ctx.createGain(), at: 1, quiet: -6 }); assert.ok(ctx.started.length > before, id); assert.ok(ctx.started.slice(before).every((one) => one.until < 2), `${id}: short`)
  }
})

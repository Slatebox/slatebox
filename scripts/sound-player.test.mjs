// The player of music and effects in a presentation (sound/player.mjs) with each kind of music it can play: our score, a
// finished track, and a pretend stream. No browser: a pretend sound engine says what would sound, and when.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { AFTER, createPlayer, sizeOf } from '../web/app/imports/ui/components/presentations/sound/player.mjs'
import { LANDS, landsAt, stretch } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { scoreMusic, trackMusic } from '../web/app/imports/ui/components/presentations/sound/music.mjs'
import { streamMusic } from '../web/app/imports/ui/components/presentations/sound/stream.mjs'
import { FIRST_LIGHT } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { createTalkSound } from '../web/app/imports/ui/components/presentations/sound/talk.mjs'
import { ownEffects } from '../web/app/imports/ui/components/presentations/sound/effects.mjs'
import { levelAt, pretendEngine, pretendStream } from './lib/pretend-sound.mjs'

const SOUND = fileURLToPath(new URL('../web/app/imports/ui/components/presentations/sound', import.meta.url))
const USUAL = { lift: 1450, move: 1400, settle: 1250 }, near = (a, b, by = 1e-6) => Math.abs(a - b) <= by
/** Effects that only say what they were asked for. */
const listener = () => { const plays = [], breaths = []; return { name: 'listener', plays, breaths, async load() {}, breath: (how) => breaths.push(how), play: (how) => plays.push(how) } }
async function stage(music, effects = listener()) {
  const ctx = pretendEngine(), clock = { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 }, player = createPlayer({ ctx, clock })
  await music?.load(ctx); await effects.load(ctx)
  player.use({ music, effects })
  /** A press at `ms`, as the presenter makes it. */
  const press = (ms, kind, { usual = USUAL[kind], ...more } = {}) => { ctx.currentTime = ms / 1000; const long = player.timeFor(kind, usual, more); player.onMove({ kind, ms: long, at: ms, size: 0.6, side: 0, ...more }); return { long, lands: (ms + LANDS[kind] * long) / 1000 + AFTER, ...player.last } }
  const loops = () => ctx.started.filter((one) => one.loop && one.buffer?.duration >= 8)
  return { ctx, player, effects, press, loops }
}

test('our score: nothing is heard, so the music begins its first bar where the drawing stands; while a beat is heard the camera comes to it', async () => {
  const { ctx, player, press, loops, effects } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  const up = press(4321, 'lift')
  assert.equal(up.long, 1450); assert.equal(up.by, 'music')
  const bars = loops().slice(-4)
  assert.equal(bars.length, 4)
  assert.ok(bars.every((one) => near(one.at, up.lands) && one.offset === 0), 'all four layers from bar one, at the landing')
  assert.ok(near(effects.plays[0].at + effects.plays[0].move.land, up.lands), 'and the hit with them')
  const before = ctx.started.length, across = press(7000, 'move')
  assert.equal(across.by, 'move')
  assert.ok(across.long >= stretch('move', USUAL.move)[0] && across.long <= stretch('move', USUAL.move)[1])
  const beats = (across.lands - up.lands) / (0.625 / 2)
  assert.ok(near(beats, Math.round(beats), 1e-6), `on a half beat: ${beats}`)
  assert.equal(ctx.started.length, before, 'the same bars go on')
})

test('a scene somebody timed: it takes exactly that long, its hit is where its own easing lands, and the music keeps its beat', async () => {
  for (const [feel, ms] of [['smooth', 2600], ['soft', 1800], ['swoop', 3300], ['soft', 420]]) {
    const { player, press, effects, loops } = await stage(scoreMusic(FIRST_LIGHT)), how = { chosen: true, feel }
    player.begin(0)
    const timed = (at, kind) => press(at, kind, { ...how, usual: ms })
    const up = timed(4000, 'lift')
    assert.equal(up.long, ms); assert.equal(up.by, 'music')
    const landed = 4 + (landsAt('lift', feel) * ms) / 1000 + AFTER, hit = () => effects.plays.at(-1).at + effects.plays.at(-1).move.land
    assert.ok(near(hit(), landed), `${feel}: ${hit()} for ${landed}`); assert.ok(loops().slice(-4).every((one) => near(one.at, landed)), 'and the music begins its bar there')
    const count = loops().length, across = timed(4000 + ms + 611, 'move')
    assert.equal(across.long, ms); assert.ok(near(hit(), (4000 + ms + 611 + landsAt('move', feel) * ms) / 1000 + AFTER), feel)
    assert.ok(['move', 'none'].includes(across.by)); assert.equal(loops().length, count, 'no new bar in the middle of one')
  }
})

test('five minutes at one stop: the beat leaves, then the bass, then all of it, and the next press begins at bar one', async () => {
  const music = scoreMusic(FIRST_LIGHT), { ctx, player, press, loops } = await stage(music)
  player.begin(0)
  const up = press(3000, 'lift')
  ctx.currentTime = up.lands + 4.9; assert.ok(music.grid(ctx.currentTime), 'two bars with a beat')
  ctx.currentTime = up.lands + 5.1; assert.equal(music.grid(ctx.currentTime), null)
  // the last thing planned for each layer: silence, and when
  const over = loops().slice(-4).map(({ to }) => to.gain.events.at(-1))
  assert.deepEqual(over.map(({ value }) => value), [0, 0, 0, 0])
  const [bed, bass, beat, top] = over.map(({ at }) => at - up.lands)
  assert.ok(near(beat, 5, 0.01) && near(bass, 15, 0.01) && near(bed, 68, 0.01) && top < 7.6, `beat ${beat}, bass ${bass}, bed ${bed}, top ${top}`)
  const late = press(300000, 'move')
  assert.equal(late.by, 'music'); assert.equal(late.long, 1400)
  assert.ok(loops().slice(-4).every((one) => near(one.at, late.lands)))
})

test('a press in the middle: the hit that no longer comes is taken back, with its bar, and the next move plans its own', async () => {
  const { ctx, player, press, loops } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  for (let k = 0; k < 30; k += 1) {
    const from = 2000 + k * 100000, first = press(from, 'lift'), void_ = loops().slice(-4)
    const at = from + 620 + k * 7
    ctx.currentTime = at / 1000; player.onMove({ kind: 'cut' })
    assert.ok(void_.every((one) => one.until <= one.at), 'what was planned never begins')
    assert.ok(at / 1000 < first.lands)
    const down = press(at + 2, 'settle')
    assert.ok(near(down.lands, (at + 2 + LANDS.settle * down.long) / 1000 + AFTER))
  }
})

test('two presses within .6 s are somebody looking for a place: no hit and no new bar; the same hit again is softer', async () => {
  const { player, press, effects, loops } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  press(2000, 'settle'); const count = loops().length; press(2400, 'lift')
  assert.equal(effects.plays[1].move.hits, false); assert.equal(loops().length, count)
  const quiet = [10000, 14000, 18000, 22000, 26000].map((ms) => { press(ms, 'lift'); const { quiet: is } = effects.plays.at(-1).move; press(ms + 2000, 'settle'); return is })
  assert.deepEqual(quiet, [0, -2, -4, -6, -6])
  press(90000, 'lift'); assert.equal(effects.plays.at(-1).move.quiet, 0)
})

test('a rise nobody presses for has a whole bar before it, and lands on the moment that was told', async () => {
  const { ctx, player, effects, press, loops } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  ctx.currentTime = 5; player.coming(7500)
  // the wait after a landing in numbers, not by its own name: never before the first picture that shows it, never late
  assert.ok(AFTER > 0.0203 && AFTER <= 0.0234, `${AFTER}`)
  assert.ok(near(effects.breaths[0].seconds, 2.5, 0.0244) && near(effects.breaths[0].at + effects.breaths[0].seconds, 7.5 + AFTER))
  const count = loops().length, up = press(6650, 'lift')
  assert.ok(near(up.lands, 7.5 + AFTER, 1e-6), `${up.lands}`)
  assert.equal(loops().length, count, 'its bar was planned already')
  assert.equal(effects.breaths.length, 1)
  assert.ok(loops().slice(-4).every((one) => near(one.at, 7.5 + AFTER) && one.until === Infinity))
})

const track = (rate = 8000) => trackMusic({ name: 'pretend', bpm: 96, sections: { calm: { from: 0.5, bars: 2 }, rise: { from: 5.5, bars: 1 }, walk: { from: 8, bars: 4 }, end: { from: 18, bars: 1 } }, sound: async (ctx) => { const sound = ctx.createBuffer(2, rate * 22, rate); for (let k = 0; k < 2; k += 1) sound.getChannelData(k).forEach((_, i, all) => { all[i] = Math.sin(i / 9) }); return sound } })
test('a finished track goes through the same player: its measured bar lands with the drawing, its rise ends there', async () => {
  const { ctx, player, press } = await stage(track())
  player.begin(0)
  const up = press(4000, 'lift'), [calm, rise, walk, again] = ctx.started
  assert.equal(up.by, 'music')
  assert.ok(calm.loop && !rise.loop && walk.loop)
  const LAP = 0.08
  assert.ok(near(walk.at + LAP - walk.offset, up.lands), 'its first bar begins at the landing, with a moment before it to come in')
  assert.ok(near(rise.at + (rise.buffer.duration - rise.offset), up.lands, 2e-3), 'the bar of rising is over there')
  assert.ok(again.loop && again.at > up.lands + 4.8, 'standing still, its calm part from a bar line')
  assert.equal(press(6200, 'move').by, 'move')
})
test('a loop of a track runs into itself: no step where it goes round', async () => {
  const { ctx } = await stage(track()), music = track()
  await music.load(ctx); music.connect(ctx.destination); music.play('walk', 1, { now: 0, fresh: true })
  const { buffer, loopStart } = ctx.started.at(-1), wave = buffer.getChannelData(0), from = Math.round(loopStart * buffer.sampleRate)
  assert.ok(Math.abs(wave.at(-1) - wave[from - 1]) < 0.02, `${wave.at(-1)} runs into ${wave[from]}`)
})

test('a stream that says where its beats are: every move comes to them; it is asked early, as it is heard late', async () => {
  const stream = pretendStream({ bpm: 100, first: 0.25 }), { ctx, player, press } = await stage(streamMusic(stream))
  stream.play(30)
  player.begin(0)
  assert.deepEqual([stream.asked[0].energy, stream.asked[0].bright], [0.2, 0.3])
  const begun = ctx.started[0].at
  press(4000, 'lift')
  const across = press(7123, 'move'), beats = (across.lands - begun - 0.25) / 0.3
  assert.equal(across.by, 'move')
  assert.ok(near(beats, Math.round(beats), 1e-6), `on a half beat of the stream: ${beats}`)
  assert.ok(stream.asked.at(-1).energy > 0.6 && near(stream.asked.at(-1).at, across.lands - stream.late))
  assert.ok(ctx.started.every((one, k) => !k || near(one.at, ctx.started[k - 1].at + 0.5)), 'its pieces follow each other without a gap')
  player.close(); assert.ok(stream.closed)
})
test('a stream that says nothing of its beats: moves keep their length, and only the effects mark the landing', async () => {
  const stream = pretendStream({ beats: false }), { player, press, effects } = await stage(streamMusic(stream))
  stream.play(30); player.begin(0)
  for (const [ms, kind] of [[4000, 'lift'], [7123, 'move'], [9950, 'settle']]) { const one = press(ms, kind); assert.equal(one.long, USUAL[kind]); assert.ok(near(effects.plays.at(-1).at + effects.plays.at(-1).move.land, one.lands)) }
})

test('somebody who asked for less motion: no air, no hit and no beat, and the music opens with the picture', async () => {
  const music = scoreMusic(FIRST_LIGHT), { ctx, player, effects } = await stage(music)
  player.begin(0)
  ctx.currentTime = 4; player.onMove({ kind: 'still', up: true })
  assert.equal(player.up, true)
  assert.equal(effects.plays.length + effects.breaths.length, 0)
  for (const t of [4.5, 5.5, 7]) assert.equal(music.grid(t), null)
  const reach = () => ctx.filters.at(-1).frequency.events.at(-1).value
  assert.equal(reach(), 19000)
  ctx.currentTime = 9; player.onMove({ kind: 'still', up: false })
  assert.equal(player.up, false); assert.equal(reach(), 1100)
})
test('the music breathes in before a landing, and out at it; a landing that no longer comes leaves it as it was', async () => {
  const { ctx, press, player } = await stage(scoreMusic(FIRST_LIGHT)), breath = () => ctx.gains.find(({ to }) => to === ctx.filters[0]).gain.events
  player.begin(0)
  const up = press(3000, 'lift')
  const [least, back] = [breath().find(({ value }) => value < 0.6), breath().at(-1)]
  assert.ok(near(least.at, up.lands - 0.08) && back.value === 1 && near(back.at, up.lands), JSON.stringify(breath()))
  press(9000, 'lift'); ctx.currentTime = 9.8; player.onMove({ kind: 'cut' })
  assert.ok(breath().at(-1).value === 1 && near(breath().at(-1).at, 9.84))
  const before = breath().length
  press(20000, 'move', { size: 0.02 })
  assert.equal(breath().length, before, 'not for a way so small that it has no sound')
})
test('in a film the way there is softer, never the landing', async () => {
  const { press, effects } = await stage(null)
  press(1000, 'move', { airy: -5 })
  const { quiet, airy } = effects.plays[0].move
  assert.deepEqual([quiet, airy], [0, -5])
})

test('the music can be turned down without the transition sounds, and goes on playing', async () => {
  const { ctx, player, press, effects } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0); press(3000, 'lift')
  const count = ctx.started.length, breath = ctx.gains.find(({ to }) => to === ctx.filters[0]), bed = ctx.gains.find(({ to }) => to === breath)
  ctx.currentTime = 6; player.volume(-8)
  assert.ok(near(levelAt(bed.gain, 7), 10 ** (-8 / 20), 1e-9)); assert.equal(levelAt(bed.gain, 5.9), 1, 'not before')
  assert.equal(ctx.started.length, count, 'nothing begins again')
  for (let one = effects.plays[0].out, k = 0; one && k < 20; one = one.to, k += 1) assert.notEqual(one, bed, 'a transition sound does not go through it')
})
test('live, music is 6 dB under how it is in a film, and 4 dB a step from there; only turned down, it goes on where it is', async () => {
  const ctx = Object.assign(pretendEngine(), { state: 'running', close: async () => {} }), started = performance.now()
  const win = { performance, setTimeout: (...a) => { const t = setTimeout(...a); t.unref(); return t }, clearTimeout, AudioContext: function made() { return ctx } }
  const sound = createTalkSound({ part: async () => '', win }), bed = () => { const breath = ctx.gains.find(({ to }) => to === ctx.filters[0]); return 20 * Math.log10(levelAt(ctx.gains.find(({ to }) => to === breath).gain, 1e6)) }
  assert.equal((await sound.apply({ on: true, music: 'own' })).ok, true); assert.ok(near(bed(), -6, 0.01), `${bed()} dB`)
  const count = ctx.started.length
  for (const [level, is] of [[-1, -10], [2, 2], [0, -6]]) { await sound.apply({ on: true, music: 'own', level }); assert.ok(near(bed(), is, 0.01), `${level}: ${bed()} dB`) }
  assert.equal(ctx.started.length, count, 'nothing begins again'); assert.ok(performance.now() - started < 50000)
  sound.close()
})
/** A talk with its own clock, which is the sound engine's too. */
function told() {
  const ctx = Object.assign(pretendEngine(), { state: 'running', close: async () => {} }), wait = [], win = { performance: { now: () => ctx.currentTime * 1000 }, setTimeout: (run, ms) => wait.push({ run, at: ctx.currentTime + ms / 1000 }), clearTimeout: (id) => { if (wait[id - 1]) wait[id - 1].run = null }, AudioContext: function made() { return ctx } }
  const sound = createTalkSound({ part: async () => '', win }), breath = () => ctx.gains.find(({ to }) => to === ctx.filters[0])
  return {
    ctx, sound,
    /** The clock goes on, and what waited for it is done on the way. */
    to(at) { for (const one of [...wait].sort((a, b) => a.at - b.at)) if (one.run && one.at <= at) { ctx.currentTime = Math.max(ctx.currentTime, one.at); const { run } = one; one.run = null; run() } ctx.currentTime = at },
    bed: () => 20 * Math.log10(levelAt(ctx.gains.find(({ to }) => to === breath()).gain, 1e6)),
    /** How loud the loudest that was started for the music still is, at a moment. */
    heard: (at) => Math.max(0, ...ctx.started.filter((one) => one.loop && one.buffer?.duration >= 8 && one.until > at).map(({ to }) => levelAt(to.gain, at))),
  }
}
test('Quieter and Louder are only that: a minute after the last step the music stays silent, and is that loud when it comes back', async () => {
  const { ctx, sound, to, bed, heard } = told(), own = (more = {}) => sound.apply({ on: true, music: 'own', ...more })
  to(1); await own(); to(3)
  sound.hooks.onMove({ kind: 'lift', ms: 1450, at: 3000, size: 0.6 })
  for (const [at, level, is] of [[40, -1, -10], [63, -2, -14], [90, 1, -2], [400, -1, -10]]) {
    to(at)
    const count = ctx.started.length, was = heard(at + 1)
    await own({ level })
    assert.equal(ctx.started.length, count, `${at} s: nothing begins`); assert.ok(near(heard(at + 1), was, 1e-9)); assert.ok(near(bed(), is, 0.01), `${at} s: ${bed()} dB`)
    if (at >= 90) assert.ok(was < 1e-3, `it had faded away by ${at} s: ${was}`)
  }
  // "turn the sound down" makes the transition sounds softer as well
  const count = ctx.started.length
  await own({ level: -2, effects: { set: 'glass', soft: 1, dark: 0, short: 0 } }); assert.equal(ctx.started.length, count, 'softer transition sounds do not bring it back')
  await own({ level: -2, effects: { set: 'glass', soft: 1, dark: 0, short: 0 } }); assert.ok(ctx.started.length > count, 'the same choice pressed again does'); assert.ok(near(bed(), -14, 0.01))
  sound.close()
})
test('the same after the last step, when the music has come to its close', async () => {
  const { ctx, sound, to, bed } = told(), own = (level) => sound.apply({ on: true, music: 'own', level })
  to(1); await own(0); to(3); sound.hooks.onMove({ kind: 'lift', ms: 1450, at: 3000, size: 0.6 }); sound.step(4, 5)
  to(30)
  const count = ctx.started.length
  for (const at of [31, 75, 130]) { to(at); await own(at === 75 ? 1 : -1); assert.equal(ctx.started.length, count, `${at} s`) }
  assert.ok(near(bed(), -10, 0.01))
  // somebody goes back a step: it plays again, that quiet
  to(140); sound.hooks.onMove({ kind: 'move', ms: 1400, at: 140000, size: 0.6 }); assert.ok(ctx.started.length > count); assert.ok(near(bed(), -10, 0.01))
  sound.close()
})
test('sound that was off begins again, however loud it was made meanwhile', async () => {
  const { ctx, sound, to } = told()
  to(1); await sound.apply({ on: true, music: 'own', level: 0 }); to(20); sound.mute(true); to(25)
  const count = ctx.started.length
  sound.mute(false); await sound.apply({ on: true, music: 'own', level: -1 }); assert.ok(ctx.started.length > count)
  sound.close()
})
test('no music and no effects: a talk is what it was', async () => {
  const { ctx, player, press } = await stage(null, ownEffects())
  player.use({ music: null, effects: null })
  for (const kind of ['lift', 'move', 'settle']) assert.equal(press(1000 + Math.random() * 1e5, kind).long, USUAL[kind])
  assert.equal(ctx.started.length, 0)
})
test('an ordinary step, across the flat slate: the camera\'s way and its landing are heard, softer than in 3D, and the music stays calm', async () => {
  const { player, press, effects, loops } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  const one = press(3000, 'flight', { usual: 700, size: 0.5 })
  assert.equal(effects.plays.length, 1, 'it is heard')
  const { at, move } = effects.plays[0]
  assert.equal(move.kind, 'move', 'every set of the bank knows this one'); assert.ok(move.hits && move.quiet < 0, 'softer than a move in 3D'); assert.ok(near(at + move.land, one.lands), 'its landing is heard where the camera lands')
  assert.equal(player.up, false); assert.equal(player.grid(), null, 'no beat over a flat slate that has 3D to come'); assert.equal(loops().length, 4, 'and the same bars go on')
  press(9000, 'flight', { usual: 700, size: 0.09 }); assert.ok(effects.plays[1].move.size >= 0.35, 'a short way is heard too')
  press(15000, 'flight', { usual: 700, size: 0 }); assert.equal(effects.plays.length, 2, 'a step that shows the same is silent')
  press(21000, 'slide', { usual: 750, size: 0.5 }); assert.equal(effects.plays[2].move.kind, 'move', 'and so is a step over the slate\'s drawing')
  // a second press in the middle: what no longer comes is taken back
  press(30000, 'flight', { usual: 900, size: 0.5 }); press(30300, 'flight', { usual: 900, size: 0.5 })
  assert.equal(effects.plays[4].move.hits, false, 'somebody who looks for a place hears no landing')
  assert.ok(levelAt(effects.plays[3].hit.gain, 30.9) < 0.01, 'the first landing no longer comes')
})
test('a presentation with no 3D in it: the music has its beat there, each step lands on it, and standing still thins it out', async () => {
  const { player, press } = await stage(scoreMusic(FIRST_LIGHT))
  player.begin(0)
  const one = press(3000, 'flight', { usual: 700, size: 0.5, full: true })
  assert.equal(one.by, 'music', 'its first bar begins where the first step lands'); assert.equal(player.up, false)
  const grid = (player.grid(), press(5000, 'flight', { usual: 700, size: 0.5, full: true }))
  assert.ok(['move', 'none'].includes(grid.by), grid.by)
  const beats = (grid.lands - one.lands) / (0.625 / 4); if (grid.by === 'move') assert.ok(near(beats, Math.round(beats), 1e-6), `on the beat: ${beats}`)
  press(60000, 'flight', { usual: 700, size: 0.5, full: true }); assert.equal(player.last.by, 'music', 'after a minute at one stop the next step begins its bars again')
})
test('a film is as it was: its steps across the flat slate are silent', async () => {
  const ctx = pretendEngine(), effects = listener(), player = createPlayer({ ctx, clock: { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 }, stays: true })
  player.use({ music: null, effects }); player.onMove({ kind: 'flight', ms: 900, at: 1000, size: 0.6 }); assert.equal(effects.plays.length, 0)
})
test('every note of the score is in C major', () => {
  const { chords, top, rise, bloom, end, bells } = FIRST_LIGHT, all = [...chords.flatMap(({ bass, fifth, hand, pad }) => [bass, fifth, ...hand, ...pad]), ...top.flat().map(([, midi]) => midi), ...rise, ...bloom, ...end, ...bells]
  assert.deepEqual(all.filter((midi) => ![0, 2, 4, 5, 7, 9, 11].includes(midi % 12)), [])
})
test('how much of a move it is, and to which side', () => {
  const at = (x, width = 1000, turn = 0, tilt = 0) => ({ frame: { x, y: 0, width, height: 560 }, turn, tilt })
  assert.equal(sizeOf(at(0), at(0)).size, 0)
  assert.ok(sizeOf(at(0), at(900)).side > 0.9 && sizeOf(at(900), at(0)).side < -0.9)
  assert.ok(sizeOf(at(0), at(0, 700, 20, 45)).size > 0.6)
})
test('no sound file, no address and no key in the sound code', () => {
  for (const file of readdirSync(SOUND, { recursive: true }).filter((one) => one !== 'scores')) { assert.match(file, /\.mjs$/); assert.doesNotMatch(readFileSync(join(SOUND, file), 'utf8'), /https?:|fetch\(|new Audio|API_KEY/) }
})

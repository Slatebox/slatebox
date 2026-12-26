// The beat a move lands on (web/app/imports/ui/components/presentations/sound/grid.mjs), live and in a film, and the
// player's own rules on a clock that stands still. No browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { strokeAt } from './lib/sound-measures.mjs'
import { landings, LANDS, landsAt, meet, onBeats, stretch, TEMPO, together, wayOf } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { FIRST_LIGHT, drawNow, PARTS } from '../web/app/imports/ui/components/presentations/sound/score.mjs'
import { dice } from '../web/app/imports/ui/components/presentations/sound/voices.mjs'
import { LIFT_MOVE_MS, LIFT_MS, LIFT_SETTLE_MS } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'

const USUAL = { lift: LIFT_MS, move: LIFT_MOVE_MS, settle: LIFT_SETTLE_MS, flight: 700 }

test('where a move is seen to land is where the engine has 95% of it', () => {
  // the engine's curve and the part of a move each thing moves in (slateboxjs src/solid/view/stage/windows.ts)
  const curve = (u) => u ** 3 * (10 - 15 * u + 6 * u * u), windows = { lift: [0.12, 0.7], move: [0, 0.76], settle: [0.2, 0.9] }
  for (const [kind, [from, to]] of Object.entries(windows)) assert.ok(Math.abs(curve((LANDS[kind] - from) / (to - from)) - 0.95) < 2e-4, kind)
})

test('1,000 presses: no beat heard, the usual length; a beat heard, on a half beat or marked as out of reach, always within the limits', () => {
  const random = dice(5), tally = { music: 0, move: 0, none: 0, quarter: 0 }
  for (let k = 0; k < 1000; k += 1) {
    const kind = ['lift', 'move', 'settle', 'flight'][k % 4], usual = kind === 'flight' ? 480 + random() * 489 : USUAL[kind], at = random() * 1e6
    const bpm = TEMPO[0] + random() * (TEMPO[1] - TEMPO[0]), grid = k % 3 ? { first: random() * 1e5, beat: 60000 / bpm } : null, alone = kind === 'lift' && k % 5 === 0
    const met = meet({ kind, at, usual, alone }, grid), [least, most] = stretch(kind, usual, alone)
    tally[met.by] += 1
    if (met.by !== 'move') assert.equal(met.ms, usual)
    else {
      assert.ok(met.ms >= least - 1e-6 && met.ms <= most + 1e-6, `${kind} ${met.ms}`)
      // at 15% a half beat of slow music can be out of reach, and then a quarter is there
      const quarters = (at + LANDS[kind] * met.ms - grid.first) / (grid.beat / 4)
      assert.ok(Math.abs(quarters - Math.round(quarters)) * (grid.beat / 4) < 1, `${kind} lands ${quarters}`)
      if (Math.round(quarters) % 2) tally.quarter += 1
    }
    assert.ok(Math.abs(met.hit - (at + LANDS[kind] * met.ms)) < 1e-6)
    if (!grid) assert.equal(met.by, 'music')
    // a plain press can always be met: only a rise that may not end later than today can't
    if (grid && !alone && kind !== 'flight') assert.equal(met.by, 'move', `${kind} at ${bpm.toFixed(1)}`)
  }
  assert.ok(tally.music > 300 && tally.move > 500 && tally.quarter < tally.move * 0.35, JSON.stringify(tally))
})
test('the music may bend a length nobody chose by 15 percent, and makes none shorter than 0.8 seconds', () => {
  for (const kind of ['lift', 'move', 'settle']) { const [least, most] = stretch(kind, USUAL[kind]); assert.ok(Math.abs(least - USUAL[kind] * 0.85) < 1e-9 && Math.abs(most - USUAL[kind] * 1.15) < 1e-9 && least >= 800, kind) }
  assert.deepEqual(stretch('move', 900), [800, 900 * 1.15]); assert.deepEqual(stretch('flight', 600), [600, 690], 'what is shorter already is never made shorter still')
  assert.equal(stretch('flight', 969)[1], 969); assert.equal(stretch('lift', USUAL.lift, true)[1], USUAL.lift)
})
test('a length or a feel somebody chose is kept to the millisecond, whatever is heard; its landing is where its own easing has it', () => {
  const random = dice(11), tally = { move: 0, none: 0 }
  for (let k = 0; k < 600; k += 1) {
    const kind = ['lift', 'move'][k % 2], feel = ['smooth', 'soft', 'swoop'][k % 3], usual = 300 + Math.round(random() * 5700), at = random() * 1e6, grid = k % 4 ? { first: random() * 1e5, beat: 60000 / (TEMPO[0] + random() * (TEMPO[1] - TEMPO[0])) } : null
    const met = meet({ kind, at, usual, chosen: true, feel }, grid)
    assert.equal(met.ms, usual); assert.ok(Math.abs(met.hit - at - landsAt(kind, feel) * usual) < 1e-6)
    if (!grid) assert.equal(met.by, 'music'); else { tally[met.by] += 1; const half = (met.hit - grid.first) / (grid.beat / 2); assert.equal(met.by, Math.abs(half - Math.round(half)) * (grid.beat / 2) <= 30 ? 'move' : 'none') }
  }
  assert.ok(tally.none > tally.move && tally.move > 20, JSON.stringify(tally))
})
test('where each feel lands is where the engine has no more than 5% of the way left', () => {
  // slateboxjs src/solid/view/stage/windows.ts: the curve, the camera's part of a move, soft's own clock; solid-stage.ts: a swoop shows
  // the picture larger on the way, by up to 0.35 and over the first 80% of the move
  const curve = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u ** 3 * (10 - 15 * u + 6 * u * u)), travel = { lift: [0.14, 0.76], move: [0, 0.76] }, high = { lift: [0.12, 0.7], move: [0, 0.76] }
  const last = (left) => { for (let u = 1; u > 0; u -= 1e-5) if (left(u) > 0.05) return u; return 0 }, part = ([from, to], u) => curve((u - from) / (to - from))
  for (const kind of ['lift', 'move']) {
    assert.equal(landsAt(kind, undefined), LANDS[kind]); assert.equal(landsAt(kind, 'smooth'), LANDS[kind])
    assert.ok(Math.abs(landsAt(kind, 'soft') - last((u) => 1 - part(high[kind], 1 - (1 - u) ** 1.8))) < 1e-3, `soft ${kind}`)
    for (const way of [0.2, 0.6, 1, 2, 4]) {
      const seen = last((u) => { const v = Math.min(1, u / 0.8); return ((1 - part(travel[kind], u)) * way + Math.log2(1 + 0.35 * Math.min(1, way) * 16 * v * v * (1 - v) ** 2)) / way })
      assert.ok(Math.abs(landsAt(kind, 'swoop', way) - Math.max(LANDS[kind], seen)) < 1e-3, `swoop ${kind} over ${way}: ${landsAt(kind, 'swoop', way)}, seen ${seen}`)
    }
  }
  assert.equal(landsAt('settle', 'swoop'), LANDS.settle, 'coming down has no swoop')
  const from = { frame: { x: 0, y: 0, width: 1600, height: 900 }, turn: 0, tilt: 0 }
  assert.equal(wayOf(from, { ...from, frame: { x: 400, y: 225, width: 800, height: 450 } }), 1); assert.equal(wayOf({ ...from, turn: 350 }, { ...from, turn: 110 }), 1, 'the short way round'); assert.equal(wayOf(null, from), 1)
})

const film = () => {
  const stop = (shot, at, seconds, travel) => ({ shot, at, seconds, travel, keys: [], notes: [], bump: 0 })
  const beats = [stop('open', 0, 1, 0), stop('rise', 2.9, 2.4, 1.9), stop('road', 7.8, 2, 2.5), stop('orbit', 11.93, 3, 2.13), stop('pull', 17.6, 1.8, 2.67)]
  return { fps: 30, frames: 582, seconds: 19.4, cover: 100, beats, casts: [{ at: 0, ms: 0, rise: 0 }, { at: 1, ms: 1900, rise: 1 }, { at: 9.8, ms: 2130, rise: 1 }], captions: [{ text: 'a', at: 0, until: 2.6 }, { text: 'b', at: 7, until: 9.9 }, { text: 'c', at: 17, until: 19.4 }] }
}
test('a film: each arrival after the first rise is on a stroke of the music; no stop is ever shorter', () => {
  for (const bpm of [90, 96, 100, 120]) {
    const beat = 60 / bpm, was = film(), strokes = 2, { film: is, first, added, moves } = onBeats(was, { beat, strokes, ring: 1.5 })
    assert.ok(first - landings(together(was))[0].hit >= -1e-9 && first - landings(together(was))[0].hit < 1 / 30, 'the first rise stays, but for the rest of a frame: the music begins there')
    moves.forEach(({ shot, hit, beat: heard }, k) => {
      const off = (heard - first) / (beat * strokes), seen = Math.ceil(hit * 30 - 1e-4) / 30
      assert.ok(Math.abs(off - Math.round(off)) < 1e-6, `${bpm}: ${shot} is heard at ${heard}`)
      assert.ok(heard - seen > -1e-6 && heard - seen < 0.0301, `${bpm}: ${shot} is heard ${(1000 * (heard - seen)).toFixed(1)} ms after the first frame that shows it`)
    })
    is.beats.forEach((one, k) => {
      assert.ok(one.seconds >= was.beats[k].seconds - 1 / 60 - 1e-9, `${one.shot} is not shorter`)
      if (k < is.beats.length - 1) assert.ok(one.seconds - was.beats[k].seconds <= beat * strokes + 1 / 30)
      assert.equal(one.travel, was.beats[k].travel)
      if (k) assert.ok(Math.abs(one.at - one.travel - (is.beats[k - 1].at + is.beats[k - 1].seconds)) < 1e-6, 'a way begins where the stop ends')
    })
    // light and height set out with the camera still, and words come and go where they did
    assert.ok(Math.abs(is.casts[2].at - (is.beats[3].at - is.beats[3].travel)) < 1e-6)
    assert.ok(is.captions.every((one, k) => one.until - one.at >= was.captions[k].until - was.captions[k].at - 1e-6))
    assert.ok(added < beat * strokes * 3 + 1.5 + 0.04, `${added} s longer`)
    assert.equal(is.frames, Math.round(is.seconds * 30))
  }
})

test('a film: the notes stand, and lie, at the moment the camera is there', () => {
  const is = together(film()), camera = ({ at, travel }) => at - travel + 0.81074 * travel, rise = landings(is).find(({ kind }) => kind === 'lift')
  assert.ok(Math.abs(rise.hit - camera(is.beats[1])) < 1e-6, `the notes stand at ${rise.hit}, the camera is there at ${camera(is.beats[1])}`)
  const back = film()
  back.casts.push({ at: 14.93, ms: 2670, rise: 0 })
  assert.ok(Math.abs(landings(together(back)).at(-1).hit - camera(back.beats[4])) < 1e-6)
  assert.deepEqual(together(back).casts[2], back.casts[2], 'a change in the middle of 3D keeps its length')
})

/** The three layers that play while something moves, as loud as they are played. */
const walking = (rate) => { const mix = { left: new Float32Array(rate * 10), right: new Float32Array(rate * 10), rate }; for (const part of ['bed', 'bass', 'beat']) { const one = drawNow(FIRST_LIGHT, part, rate); for (const side of ['left', 'right']) for (let i = 0; i < mix[side].length; i += 1) mix[side][i] += one[side][i % one[side].length] } return mix }
test('a film lands where our score is struck: at every such beat of its four bars the sound grows by 6 dB or more', () => {
  const beat = 60 / FIRST_LIGHT.bpm, sound = walking(24000), grown = []
  for (let k = 1; k < 16 / FIRST_LIGHT.strokes; k += 1) grown.push(strokeAt(sound, k * FIRST_LIGHT.strokes * beat, { within: 0.04 }).rise)
  assert.ok(grown.every((dB) => dB >= 6), grown.join(', '))
  // and between them it often does not: why a film may not land there
  assert.ok(strokeAt(sound, 4.5 * beat, { within: 0.04 }).rise < 6)
})
test('a rise is over a moment before it lands, so that the landing is heard', () => {
  const rate = 24000, { left } = drawNow(FIRST_LIGHT, 'rise', rate), most = (from, to) => left.slice(from * rate, to * rate).reduce((a, v) => Math.max(a, Math.abs(v)), 0)
  assert.ok(most(2.455, 2.5) < 0.02 * most(2.2, 2.4), `${most(2.455, 2.5)} after ${most(2.2, 2.4)}`)
})

test('the score: the same seed draws the same sound, sample for sample; nothing clips; every loop goes round without a step', () => {
  const rate = 24000
  for (const part of PARTS) {
    const one = drawNow(FIRST_LIGHT, part, rate), two = drawNow(FIRST_LIGHT, part, rate)
    assert.deepEqual(one.left, two.left, part)
    let most = 0, step = 0
    for (let i = 1; i < one.left.length; i += 1) { most = Math.max(most, Math.abs(one.left[i]), Math.abs(one.right[i])); step = Math.max(step, Math.abs(one.left[i] - one.left[i - 1])) }
    assert.ok(most > 0.05 && most < 0.9, `${part}: ${most}`)
    const last = one.left.length - 1
    if (['bed', 'bass', 'beat', 'top'].includes(part)) assert.ok(Math.abs(one.left[0] - one.left[last]) <= step, `${part}: its end meets its beginning`)
    else assert.ok(Math.abs(one.left[last]) < 1e-3, `${part}: it ends in silence`)
  }
  assert.notDeepEqual(drawNow(FIRST_LIGHT, 'beat', rate).left, drawNow({ ...FIRST_LIGHT, seed: 5 }, 'beat', rate).left)
})

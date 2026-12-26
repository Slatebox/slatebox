// The sound of a film that goes to each thing (lib/film-beats.mjs, film-sound.mjs): each landing on a stroke and never before its
// picture, no hold ever shorter, the loudness films are shown at, and the same sound every time. With our own scores: they need no file.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pieceOf } from '../web/app/imports/api/common/bank-pieces.mjs'
import { LANDS } from '../web/app/imports/ui/components/presentations/sound/grid.mjs'
import { onStrokes } from './lib/film-beats.mjs'
import { missing } from './lib/sound-bank-render.mjs'
import { loudness, strokeAt } from './lib/sound-measures.mjs'
import { browserSkip } from './lib/test-skips.mjs'
import { openFilmSound } from './film-sound.mjs'

const skip = browserSkip(missing)
const RIVERS = { lead: 2.5, fps: 30, legs: [{ kind: 'lift', travel: 1.6, hold: 1.4 }, ...[0, 1, 2].map((k) => ({ kind: 'move', travel: 1.3 + k * 0.07, hold: 2.1, counts: true, side: 0.4 })), { kind: 'move', travel: 1.4, hold: 2.6, answer: true }, { kind: 'settle', travel: 1.4, hold: 2.5 }] }
const share = (leg) => leg.share ?? LANDS[leg.kind]
/** What must hold of every fitted film. */
function holds(told, music) {
  const plan = onStrokes(told, music), beat = 60 / music.bpm, strokes = music.strokes ?? [0, 1, 2, 3], says = JSON.stringify({ told, music })
  plan.legs.forEach((leg, k) => {
    const was = told.legs[k], beats = (leg.lands - plan.first) / beat, seen = leg.at + share(was) * was.travel
    assert.equal(leg.travel, was.travel); assert.ok(leg.hold >= was.hold - 1e-6, `hold ${k} got shorter ${says}`)
    assert.ok(Math.abs(beats - Math.round(beats)) < 1e-6 && strokes.includes(Math.round(beats) % 4), `landing ${k} is on no stroke ${says}`)
    assert.ok(leg.lands - seen > -1e-6 && leg.lands - seen < 1 / told.fps + 1e-6, `picture and sound of ${k} are ${leg.lands - seen} s apart ${says}`)
    if (k) assert.ok(Math.abs(plan.legs[k - 1].at + plan.legs[k - 1].travel + plan.legs[k - 1].hold - leg.at) < 1e-6)
    for (const at of leg.calls) assert.ok(at >= leg.at && at < leg.lands)
  })
  const last = plan.legs.at(-1), bars = (last.lands - plan.first) / plan.bar
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-6, 'the last landing begins a bar'); assert.ok(plan.seconds >= last.lands + 1.6 - 1e-6 && Math.abs(plan.seconds * told.fps - Math.round(plan.seconds * told.fps)) < 1e-6)
  return plan
}

test('each landing falls on a stroke, at most one frame after its picture, and no hold gets shorter', () => {
  for (const music of [{ bpm: 96 }, { bpm: 60 }, { bpm: 95, strokes: [0, 1, 3] }, { bpm: 72, strokes: [0, 2] }]) { const { added } = holds(RIVERS, music); assert.ok(added >= -1 / 30 && added < 9, `${JSON.stringify(music)} adds ${added} s`) }
})
test('whatever the film is like', () => {
  let seed = 7; const any = (a, b) => { seed = (seed * 48271) % 2147483647; return a + (b - a) * (seed / 2147483647) }
  for (let n = 0; n < 300; n += 1) holds({ lead: any(0.8, 4), fps: [24, 30, 60][n % 3], legs: Array.from({ length: 2 + Math.floor(any(0, 11)) }, (_, k, { length } = {}) => ({ kind: k ? (n % 5 && k === 3 ? 'settle' : 'move') : 'lift', travel: any(0.8, 2.4), hold: any(0.4, 4), ...(n % 4 ? {} : { share: any(0.5, 1) }) })) }, { bpm: any(58, 100), strokes: [[0, 1, 2, 3], [0, 2], [0, 1, 3], [0]][n % 4] })
})
test('things passed on one ride are called at one pace, each on a beat or half of one, before the stop', () => {
  const plan = holds({ lead: 2, fps: 30, legs: [{ kind: 'lift', travel: 1.6, hold: 1 }, { kind: 'move', travel: 6, hold: 2, share: 0.93, passes: Array.from({ length: 8 }, (_, k) => (k + 1) / 9.6) }, { kind: 'settle', travel: 1.4, hold: 2 }] }, { bpm: 96 }), { calls } = plan.legs[1]
  assert.equal(calls.length, 8)
  for (const [k, at] of calls.entries()) { const halves = ((at - plan.first) / plan.beat) * 2; assert.ok(Math.abs(halves - Math.round(halves)) < 1e-6); if (k > 1) assert.ok(Math.abs(at - calls[k - 1] - (calls[1] - calls[0])) < 1e-6, 'one pace') }
})

test('the sound: as loud as films are shown, each landing heard within a frame, silent at the end, the same twice', { skip, timeout: 120000 }, async (t) => {
  const film = await openFilmSound(), folder = mkdtempSync(join(tmpdir(), 'film-sound-test-')); t.after(async () => { await film.close(); rmSync(folder, { recursive: true, force: true }) })
  const picked = film.pick({ title: 'The longest rivers' }); assert.deepEqual([pieceOf(picked.piece).by, picked.by], ['ours', null], 'without the bank it is ours')
  const chosen = film.choose({ title: 'The longest rivers' }, RIVERS); assert.deepEqual([chosen.piece, chosen.plan.seconds], [picked.piece, film.fit(RIVERS, picked.piece).seconds])
  assert.equal(film.fit(RIVERS, 'water').piece, 'low-tide', 'a piece that is not there is ours that stands in for it')
  const how = { set: 'glass', plan: film.fit(RIVERS, picked.piece), airs: [{ at: 2.5, motions: [{ name: 'fall' }] }], words: [{ at: 0.3, until: 2.3 }] }, said = await film.sound(how), file = join(folder, 'film.wav')
  writeFileSync(file, said.wav)
  const { I, peak } = loudness(file); assert.ok(Math.abs(I + 16) <= 0.6, `${I} LUFS`); assert.ok(peak <= -1.5, `${peak} dB`)
  assert.equal(said.credit, null); assert.equal(said.left.length, Math.ceil(how.plan.seconds * 48000))
  const hits = await film.sound({ ...how, only: 'hits', raw: true })
  // a glass or a bell goes on with a note of its own a little later: what is looked at is the frame of the landing, and against it a moment of rest
  const struck = (at) => strokeAt(hits, at, { within: 1 / 30, above: 200 }).rise
  for (const { lands, at, travel, hold } of how.plan.legs) { assert.ok(struck(lands) > 5, `a landing at ${lands}: ${struck(lands)} dB`); const rest = struck(at + travel + hold - 0.3); assert.ok(rest < 3, `something lands at ${at + travel + hold - 0.3}, while it stays: ${rest} dB`) }
  const end = said.left.subarray(-2400); assert.ok(Math.max(...end.map(Math.abs)) < 0.02, 'it ends in silence, not in a cut')
  const again = await film.sound(how); assert.ok(again.left.every((v, i) => Math.abs(v - said.left[i]) < 3e-5), 'the same again, to less than a step of a sound file')
})

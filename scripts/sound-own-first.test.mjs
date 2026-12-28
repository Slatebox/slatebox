// A score of ours that plays until a made piece is there (sound/talk.mjs), and what is special about one step's sound: its cue
// (item-sound.mjs CUES), also when somebody presses Next early or goes back (sound/player.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { CUES } from '../web/app/imports/api/common/item-sound.mjs'
import { AFTER, createPlayer } from '../web/app/imports/ui/components/presentations/sound/player.mjs'
import { createTalkSound } from '../web/app/imports/ui/components/presentations/sound/talk.mjs'
import { madeTrack } from '../web/app/server/sound/track.mjs'
import { madePiece } from './lib/made-piece.mjs'
import { levelAt, pretendEngine } from './lib/pretend-sound.mjs'

const near = (a, b, by = 1e-6) => Math.abs(a - b) <= by
const PIECE = madePiece({ bpm: 72, sections: [{ kind: 'calm', bars: 8 }, { kind: 'lift', bars: 8 }, { kind: 'full', bars: 8 }, { kind: 'end', bars: 6 }] }), { track, data } = madeTrack(PIECE.wav, PIECE.order)
const MADE = { on: true, music: 'bank', piece: 'water', own: 'long-dive', effects: { set: 'water', dark: 1 }, cues: { quiet: 'soft', still: 'none' }, track: { id: 'bank-water', ...track, pieces: 1 } }
/** A page whose clock stands still until it is moved on, and a server that answers when it is told to. */
function page() {
  const ctx = Object.assign(pretendEngine(), { state: 'running', close: async () => {} }), timers = [], asked = []
  let t = 0, answer = null
  const win = { performance: { now: () => t }, setTimeout: (run, ms) => { const one = { at: t + ms, run }; timers.push(one); return one }, clearTimeout: (one) => { if (one) one.run = null }, AudioContext: function made() { return ctx } }
  const sound = createTalkSound({ part: (id) => { asked.push(id); return new Promise((yes, no) => { answer = { yes: () => yes(Buffer.from(data).toString('base64')), no: () => no(new Error('gone')) } }) }, win })
  const rest = () => new Promise((done) => { setImmediate(done) })
  const until = async (ms) => { while (t < ms) { t += 20; ctx.currentTime = t / 1000; for (const one of timers.filter(({ at, run }) => run && at <= t)) { const { run } = one; one.run = null; run() } await rest() } }
  const settled = async () => { for (let k = 0; k < 40; k += 1) await rest() }
  return { ctx, sound, asked, until, settled, get answer() { return answer }, get now() { return t } }
}

test('ours is heard at once, the made piece takes over at a bar line, and never while the camera is on its way', async () => {
  const one = page(), { sound } = one, said = await sound.apply(MADE)
  assert.deepEqual([said.ok, said.plays, said.say, sound.plays], [true, 'own', '', 'own:long-dive']); assert.deepEqual(one.asked, ['bank-water'], 'and the other is on its way already')
  sound.hooks.onMove({ kind: 'lift', ms: 1500, at: one.now, size: 0.6, side: 0 }); await one.until(4000); assert.equal(sound.plays, 'own:long-dive')
  sound.hooks.onMove({ kind: 'move', ms: 3000, at: one.now, size: 0.6, side: 0 }); one.answer.yes(); await one.settled(); await one.until(6800); assert.equal(sound.plays, 'own:long-dive', 'the camera travels')
  const had = one.ctx.started.length; await one.until(11200); assert.equal(sound.plays, 'bank:bank-water')
  assert.ok(one.ctx.started.slice(had).some(({ buffer }) => buffer), 'it sounds')
  const again = await sound.apply(MADE); assert.equal(again.plays, 'bank'); assert.equal(one.asked.length, 1, 'fetched once'); sound.close()
})
test('too late, gone, or left meanwhile: ours goes on and nothing is said', async () => {
  const late = page(); await late.sound.apply(MADE); await late.until(21000); late.answer.yes(); await late.settled(); await late.until(30000); assert.equal(late.sound.plays, 'own:long-dive'); late.sound.close()
  const gone = page(); await gone.sound.apply(MADE); gone.answer.no(); await gone.settled(); await gone.until(8000); assert.equal(gone.sound.plays, 'own:long-dive')
  // the next press asks for it once more
  await gone.sound.apply(MADE); assert.equal(gone.asked.length, 2); gone.sound.close()
  const left = page(); await left.sound.apply(MADE); left.sound.close(); left.answer.yes(); await left.settled(); const had = left.ctx.started.length; await left.until(6000); assert.equal(left.ctx.started.length, had)
})
test('muted while it is on the way: it stays silent when it is there; at the end our last chord rings out first', async () => {
  const one = page(), { sound, ctx } = one; await sound.apply(MADE); const out = ctx.gains.find(({ to }) => to === ctx.gains[0]) ?? ctx.gains[1]
  sound.mute(true); one.answer.yes(); await one.settled(); await one.until(5000); assert.equal(sound.plays, 'bank:bank-water'); assert.ok(levelAt(out.gain, 5) < 1e-6, 'silent'); sound.close()
  const two = page(); await two.sound.apply(MADE); two.sound.hooks.onMove({ kind: 'lift', ms: 1500, at: 0, size: 0.6, side: 0 }); two.sound.step(8, 9); await two.until(8000); two.answer.yes(); await two.settled(); await two.until(12000)
  assert.equal(two.sound.plays, 'own:long-dive'); two.sound.hooks.onMove({ kind: 'move', ms: 1200, at: two.now, size: 0.6, side: 0 }); await two.until(18000); assert.equal(two.sound.plays, 'bank:bank-water'); two.sound.close()
})
test('without a score of ours beside it a made piece is waited for, as ever', async () => {
  const one = page(), { own, ...plain } = MADE, turn = one.sound.apply(plain); await one.settled(); assert.equal(one.sound.plays, null); one.answer.yes(); const said = await turn
  assert.deepEqual([own, said.plays, one.sound.plays], ['long-dive', 'bank', 'bank:bank-water']); one.sound.close()
})

const stage = async () => {
  const ctx = pretendEngine(), plays = [], effects = { async load() {}, breath() { plays.breaths = (plays.breaths ?? 0) + 1 }, play: (how) => plays.push(how), tick() {} }, player = createPlayer({ ctx, clock: { of: (ms) => ms / 1000, page: (t) => t * 1000, soon: () => ctx.currentTime, ms: () => ctx.currentTime * 1000 } })
  player.use({ music: null, effects, places: null })
  return { plays, move(ms, kind, long, cue) { ctx.currentTime = ms / 1000; player.onMove({ kind, ms: long, at: ms, size: 0.6, side: 0, ...(cue && { cue: CUES[cue] }) }) } }
}
test('a cue changes that one landing and no other: softer, stronger, a bell, or nothing', async () => {
  const { plays, move } = await stage()
  move(0, 'lift', 1500); move(10000, 'move', 1500); move(20000, 'move', 1500, 'soft'); move(30000, 'move', 1500, 'strong'); move(40000, 'move', 1500, 'none'); move(50000, 'move', 1500, 'bell'); move(60000, 'move', 1500)
  const [, plain, soft, strong, bell, after] = plays.map(({ move: one }) => one)
  assert.equal(plays.length, 6, 'the one without a sound is not played'); assert.deepEqual([soft.quiet - plain.quiet, strong.quiet - plain.quiet, bell.quiet - plain.quiet, after.quiet - plain.quiet], [-6, 3, 0, 0])
  assert.equal(bell.arrive.length, plain.arrive.length + 1); assert.ok(near(bell.arrive.at(-1) * 1.5 + AFTER, bell.land, 1e-6), 'the bell comes as it lands'); assert.equal(after.arrive.length, plain.arrive.length)
})
test('Next pressed early, or back: the landing that did not come is not heard, and the cue is that of the step it goes to', async () => {
  const { plays, move } = await stage()
  move(0, 'lift', 1500); move(10000, 'move', 2000, 'strong'); move(10900, 'move', 1500, 'soft'); move(11800, 'move', 1500)
  const [, first, second, back] = plays
  for (const [one, cutAt] of [[first, 10.9], [second, 11.8]]) { const lands = one.at + one.move.land; assert.ok(lands > cutAt); assert.ok(levelAt(one.hit.gain, lands) < 0.01, 'taken back') }
  assert.ok(levelAt(back.hit.gain, back.at + back.move.land) > 0.99); assert.equal(second.move.quiet - back.move.quiet, -6); assert.equal(first.move.quiet - back.move.quiet, 3)
  // a cue that is silent, cut short: the next is heard as ever
  move(20000, 'move', 2000, 'none'); move(20900, 'move', 1500); assert.equal(plays.length, 5); assert.ok(levelAt(plays[4].hit.gain, plays[4].at + plays[4].move.land) > 0.99)
})

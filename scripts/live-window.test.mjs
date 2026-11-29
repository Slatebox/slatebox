// Slatebox Live's window (enterprise/live/window.mjs): finished sentences collected until there is
// enough to fold, closed at 8 to 15 seconds, or at a pause over 1.5 s once 8 s have passed.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createWindow, windowTiming, WINDOW_LIMITS } from '../enterprise/live/window.mjs'
import { liveConfig, LIVE_DEFAULTS } from '../enterprise/live/config.mjs'

const seg = (text, { final = true, speakerLabel = 'Speaker 1', t0 = 0, t1 = 1000 } = {}) => ({ sessionId: 's1', source: 'device', speakerLabel, text, final, t0, t1 })

test('the default timing is 8 to 15 seconds with a 1.5 second pause, from the settings', () => {
  assert.deepEqual(windowTiming(), { minMs: 8000, maxMs: 15000, pauseMs: 1500 })
  assert.deepEqual({ ...liveConfig({}).window }, { ...LIVE_DEFAULTS.window })
  const tuned = liveConfig({ live: { window: { minSeconds: 10, maxSeconds: 20, pauseMs: 2000 } } })
  assert.deepEqual(windowTiming(tuned.window), { minMs: 10000, maxMs: 20000, pauseMs: 2000 })
  // a window that would close before it may: both defaults, said once
  const wrong = liveConfig({ live: { window: { minSeconds: 12, maxSeconds: 6 } } })
  assert.deepEqual({ ...wrong.window }, { ...LIVE_DEFAULTS.window })
  assert.ok(wrong.problems.some((p) => /maxSeconds/.test(p)))
  assert.equal(liveConfig({ live: { window: { pauseMs: 50 } } }).window.pauseMs, 1500)
})

test('a window closes at 15 seconds while people keep talking', () => {
  const w = createWindow()
  for (let at = 0; at < 15000; at += 1000) {
    w.add(seg(`point ${at}`), at)
    assert.equal(w.due(at), false, `still open at ${at}`)
  }
  w.add(seg('one more'), 15000)
  assert.equal(w.due(15000), true)
  const closed = w.close(15000)
  assert.equal(closed.seq, 1)
  assert.equal(closed.lines.length, 16)
  assert.equal(w.open(), false)
})

test('a pause over 1.5 seconds closes a window once 8 seconds have passed, and not before', () => {
  const w = createWindow()
  w.add(seg('we should pick a venue'), 0)
  // a long pause before 8 s does not close it
  assert.equal(w.due(5000), false)
  w.add(seg('the lake house is cheaper'), 7000)
  assert.equal(w.due(8000), false, 'only a second of quiet')
  assert.equal(w.due(8500), false, 'exactly 1.5 s is not over it')
  assert.equal(w.due(8501), true)
  const closed = w.close(8501)
  assert.deepEqual(closed.lines.map((l) => l.text), ['we should pick a venue', 'the lake house is cheaper'])
  assert.equal(closed.openedAt, 0)
  assert.equal(closed.lastAt, 7000)
})

test('interim segments are ignored: they never open a window or join one', () => {
  const w = createWindow()
  assert.equal(w.add(seg('we should', { final: false }), 0), false)
  assert.equal(w.open(), false)
  assert.equal(w.due(20000), false)
  w.add(seg('we should pick a venue'), 1000)
  w.add(seg('pick a ven', { final: false }), 2000)
  const closed = w.close(16000)
  assert.deepEqual(closed.lines.map((l) => l.text), ['we should pick a venue'])
  assert.equal(closed.openedAt, 1000, 'the window opened with its first final segment')
  assert.equal(w.close(17000), null, 'an empty window closes to nothing')
})

test('a closed window keeps who spoke and when; a speaker who opts out is taken out of the open window', () => {
  const w = createWindow()
  w.add(seg('hello there all', { speakerLabel: 'Ana', t0: 1000, t1: 2000 }), 0)
  w.add(seg('venue options', { speakerLabel: 'Ben', t0: 2500, t1: 4000 }), 100)
  w.drop('Ana')
  const closed = w.close(9000)
  assert.deepEqual(closed.speakers, ['Ben'])
  assert.equal(closed.startMs, 2500)
  assert.equal(closed.endMs, 4000)
  w.add(seg('next', { speakerLabel: 'Ana' }), 10000)
  assert.equal(w.close(26000).seq, 2)
})

test('a run-on window closes early at its line limit', () => {
  const w = createWindow()
  for (let i = 0; i < WINDOW_LIMITS.lines; i += 1) w.add(seg(`line ${i}`), i)
  assert.equal(w.due(WINDOW_LIMITS.lines), true)
})

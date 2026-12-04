// Delight on a knowledge check (owner 2026-12-03: "small success ripples when dropping and then fireworks or confetti
// when completing - make it super fun and engaging"). What an event plays is data (api/common/delight.mjs); the kit
// (ui/delight) plays it, loaded only when something celebrates; sounds are off until turned on; reduced motion gets a
// calm, still success. A drop never says right or wrong before Submit.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { BURSTS, DELIGHT_EVENTS, NODE_EFFECTS, SOUNDS, attemptPassed, delightFor, gradedDelight, playerDelightEvent, readCelebrate } from '../web/app/imports/api/common/delight.mjs'

const src = (path) => readFileSync(new URL('../web/app/imports/' + path, import.meta.url), 'utf8')

test('a drop ripples the chip and pulses its column, the same for every answer: nothing says right or wrong yet', () => {
  assert.deepEqual(delightFor('knowledge-check', 'drop'), { node: 'ripple', lane: 'pulse', sound: 'tick', burst: null })
  for (const plan of [delightFor('knowledge-check', 'drop')]) assert.ok(!['glow', 'shake'].includes(plan.node))
})

test('graded: right chips glow, the others shake gently; a pass bursts, a certificate bursts bigger', () => {
  assert.equal(delightFor('knowledge-check', 'right').node, 'glow')
  assert.equal(delightFor('knowledge-check', 'wrong').node, 'shake')
  assert.equal(delightFor('knowledge-check', 'pass').burst, 'medium')
  assert.equal(delightFor('knowledge-check', 'credential').burst, 'big')
  assert.ok(BURSTS.indexOf(delightFor('knowledge-check', 'credential').burst) > BURSTS.indexOf(delightFor('knowledge-check', 'pass').burst))
  const attempt = { state: 'submitted', score: 3, max: 4, perQuestion: [{ qid: 'q1', marks: { 'q1-a': true, 'q1-b': false } }, { qid: 'q2', marks: { 'q2-a': true } }] }
  assert.deepEqual(gradedDelight(attempt, { qid: 'q1', passMark: 75 }), { marks: [{ cardId: 'q1-a', event: 'right' }, { cardId: 'q1-b', event: 'wrong' }], finale: 'pass' })
  assert.equal(gradedDelight(attempt, { qid: 'q2', passMark: 80 }).finale, null, '75% is under a pass mark of 80')
  assert.equal(gradedDelight({ ...attempt, credential: { verifyUrl: 'https://x/verify/1' } }, { qid: 'q1' }).finale, 'credential')
  assert.deepEqual(gradedDelight({ state: 'open' }), { marks: [], finale: null })
})

test('a pass: at or over the step\'s pass mark, or every point when it has none', () => {
  assert.equal(attemptPassed({ score: 3, max: 4, passMark: 75 }), true)
  assert.equal(attemptPassed({ score: 2, max: 4, passMark: 75 }), false)
  assert.equal(attemptPassed({ score: 4, max: 4 }), true)
  assert.equal(attemptPassed({ score: 3, max: 4 }), false)
  assert.equal(attemptPassed({ score: 0, max: 0 }), false)
})

test('behavior as data: a component\'s own celebrate map changes or turns off an event; unknown effects are dropped', () => {
  assert.equal(delightFor('knowledge-check', 'drop', { drop: null }), null)
  assert.deepEqual(delightFor('knowledge-check', 'pass', { pass: { burst: 'big', sound: 'chime' } }), { node: null, lane: null, sound: 'chime', burst: 'big' })
  assert.deepEqual(readCelebrate({ drop: { node: 'explode', sound: 'tick' }, 'Bad Event': { node: 'glow' } }), { drop: { node: null, lane: null, sound: 'tick', burst: null } })
  assert.equal(delightFor('nothing-registered', 'drop'), null)
  for (const events of Object.values(DELIGHT_EVENTS)) for (const plan of Object.values(events)) {
    for (const key of ['node', 'lane']) if (plan[key]) assert.ok(NODE_EFFECTS.includes(plan[key]))
    if (plan.sound) assert.ok(SOUNDS.includes(plan.sound))
    if (plan.burst) assert.ok(BURSTS.includes(plan.burst))
  }
})

test('the kit: effects through the engine\'s slate.effect (none on the legacy shape), confetti loaded only when it plays, still with reduced motion, sounds off by default', () => {
  const kit = src('ui/delight/index.js')
  assert.match(kit, /engine\?\.effect\?\.\(nodeId, kind, options\)/)
  assert.match(kit, /await import\('\.\/confetti'\)/)
  assert.doesNotMatch(kit, /^import .*confetti/m)
  assert.match(kit, /if \(prefersReducedMotion\(\)\) return stillSuccess\(reason\)/)
  const sounds = src('ui/delight/sounds.js')
  assert.match(sounds, /getItem\(KEY\) === 'on'/, 'off unless turned on')
  const confetti = src('ui/delight/confetti.js')
  assert.match(confetti, /pointerEvents: 'none'/)
  assert.match(confetti, /canvas\.remove\(\)/)
  // The check loads the kit when something celebrates; its strip offers the one sounds setting.
  const hook = src('ui/components/learn/useComponentTaking.js')
  assert.match(hook, /const kit = \(\) => import\('\.\.\/\.\.\/delight'\)/)
  assert.doesNotMatch(hook, /^import .*\/delight'/m)
  assert.match(hook, /delight\('drop', \{ nodeId: names\.card\(landed\.cardId\), laneNodeId: names\.column\(landed\.laneId\) \}\)/)
  assert.match(hook, /cheer\(graded, true\)/)
  const strip = src('ui/components/learn/CheckBar.jsx')
  assert.match(strip, /<SoundsToggle \/>/)
  assert.match(strip, /aria-pressed=\{on\}/)
  for (const text of [kit, sounds, confetti, hook, strip, src('api/common/delight.mjs')]) assert.doesNotMatch(text, /\bAI\b|colour|favourite/)
})

test('the guided course player plays the same kit: a right check chimes, an era check passed bursts, polls and reflections stay quiet', () => {
  assert.equal(playerDelightEvent({ kind: 'check' }, { correct: true }), 'right')
  assert.equal(playerDelightEvent({ kind: 'predict' }, { correct: false }), 'wrong')
  assert.equal(playerDelightEvent({ kind: 'eraCheck' }, { correct: true, score: 4, max: 4 }), 'pass')
  assert.equal(playerDelightEvent({ kind: 'eraCheck' }, { correct: false, score: 1, max: 4 }), null)
  for (const kind of ['poll', 'confidence', 'reflect', 'chapter']) assert.equal(playerDelightEvent({ kind }, { value: 1 }), null)
  assert.equal(playerDelightEvent({ kind: 'check' }, null), null, 'nothing before the server answers')
  const view = src('ui/components/learn/player/CoursePlayerView.jsx')
  assert.match(view, /playDelight\(delightFor\('knowledge-check', event\)/)
  assert.match(view, /playerDelightEvent\(step, stepAnswer\)/)
})

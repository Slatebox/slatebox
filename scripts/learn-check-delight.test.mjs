// Delight on a knowledge check (owner 2026-12-03: "small success ripples when dropping and then fireworks or confetti
// when completing - make it super fun and engaging"). What an event plays is data (api/common/delight.mjs); the kit
// (ui/delight) plays it, loaded only when something celebrates; sounds are off until turned on; reduced motion gets a
// calm, still success. A drop never says right or wrong before Submit.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { catalogList, catalogPreset } from 'slateboxjs/catalog'
import { answerArrived } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'
import { askNoteIds } from '../web/app/imports/api/common/rooms/layout.mjs'
import {
  COMPONENT_DELIGHT, CONTRIBUTION_EDITS, LANE_DROP_KINDS, QUIET_BOARD_KINDS, isPlacement, workshopDelightKind,
  BEAT_MS, BURSTS, DELIGHT_EVENTS, INTERACTION_DELIGHT_KINDS, NODE_EFFECTS, PATH_EFFECTS, SOUNDS, STILL_COLOR, attemptPassed, classOrderOf, delightContext, rankNeed, RANK_MIN_CLASS,
  delightFor, delightKindOf, dropDelight, gradedDelight, gradedInteractionDelight, readCelebrate, revealDelight, stillPlan,
} from '../web/app/imports/api/common/delight.mjs'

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
  assert.match(hook, /delight\('drop', \{ nodeId: names\.current\.card\(landed\.cardId\), laneNodeId: names\.current\.column\(landed\.laneId\) \}\)/)
  assert.match(hook, /cheer\(graded, true\)/)
  const strip = src('ui/components/learn/CheckBar.jsx')
  assert.match(strip, /<SoundsToggle \/>/)
  assert.match(strip, /aria-pressed=\{on\}/)
  for (const text of [kit, sounds, confetti, hook, strip, src('api/common/delight.mjs')]) assert.doesNotMatch(text, /\bAI\b|colour|favourite/)
})

test('a course slate celebrates with the same kit: its components are answered through useComponentTaking, which plays the knowledge check\'s delight on the presenter\'s engine', () => {
  const player = src('ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /useComponentTaking\(\{/)
  assert.match(player, /engine: \(\) => presenter\.current\?\.slate/)
  const hook = src('ui/components/learn/useComponentTaking.js')
  // each board plays its kind's delight; a column board's kind is the knowledge check (round 2 boards have their own)
  assert.match(hook, /delightFor\(kind, event, boardRef\.current\?\.celebrate\)/)
  assert.match(hook, /kind = delightKindOf\(boardRef\.current\)/)
  assert.equal(delightKindOf({ lanes: [{ id: 'tray' }, { id: 'a' }], quiz: { questions: [{ qid: 'q1', lanes: ['a'], cards: ['c'] }] } }), 'knowledge-check')
  assert.equal(delightKindOf(null), 'knowledge-check')
  assert.match(hook, /gradedDelight\(graded/)
  // a step's pass or certificate is the knowledge check's celebration on every kind of board
  assert.match(hook, /delight\(ending, \{ reason: ending \}, 'knowledge-check'\)/)
})

// ---- round 2 interactions (owner 2026-12-04: "keep all the things like confetti", varied and fun): each kind
// celebrates what it teaches, every placement ripples the same, right or wrong only after the component graded

const AXIS = (mode) => ({ kind: 'axis', axis: { mode, scale: 'linear', min: 2010, max: 2016, unit: 'year', tick: 1 }, lanes: [{ id: 'line' }, { id: 'tray' }], cards: [] })
const RANK = { lanes: [{ id: 'rank-tray' }, { id: 'ranked' }], rank: { lane: 'ranked', top: 3 }, quiz: { tray: 'rank-tray', questions: [{ qid: 'rank', lanes: ['ranked'], cards: ['a', 'b', 'c'] }] },
  cards: [{ id: 'a', laneId: 'ranked', order: 'a1' }, { id: 'b', laneId: 'ranked', order: 'a0' }, { id: 'c', laneId: 'rank-tray' }] }
// root ─ phishing ─ email, text; root ─ vishing ─ call (the learner's own answer puts the cards)
const TREE = { kind: 'nest', nest: { layout: 'tree' }, lanes: [{ id: 'main' }, { id: 'unsorted' }], quiz: { tray: 'unsorted', questions: [{ qid: 'tree', lanes: ['main'], cards: ['email', 'text', 'call'] }] },
  cards: [{ id: 'root', laneId: 'main' }, { id: 'phishing', laneId: 'main', parentId: 'root' }, { id: 'vishing', laneId: 'main', parentId: 'root' }, { id: 'email', laneId: 'unsorted' }, { id: 'text', laneId: 'unsorted' }, { id: 'call', laneId: 'unsorted' }] }
const PIPE = { lanes: [
  { id: 'use', station: { column: 3, row: 0, next: [] } }, { id: 'text', station: { column: 0, row: 0, next: ['pretrain'] } },
  { id: 'pretrain', station: { column: 1, row: 0, next: ['task'] } }, { id: 'task', station: { column: 2, row: 0, next: ['use'] } }, { id: 'pieces', station: { column: 0, row: 1, next: [] } }],
quiz: { tray: 'pieces', questions: [{ qid: 'flow', lanes: ['text', 'pretrain', 'task', 'use'], cards: ['p1', 'p2', 'p3', 'p4', 'decoy'] }] }, cards: [] }
const placed = (pairs) => ({ t: 'placements', placements: pairs.map(([cardId, laneId]) => ({ cardId, laneId })) })

test('each round 2 kind is known by its board, and every event plays only known effects', () => {
  assert.deepEqual(INTERACTION_DELIGHT_KINDS, ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
  assert.equal(delightKindOf(AXIS('place')), 'timeline')
  assert.equal(delightKindOf(AXIS('estimate')), 'estimate')
  assert.equal(delightKindOf(AXIS('spectrum')), 'spectrum')
  assert.equal(delightKindOf(RANK), 'rank')
  assert.equal(delightKindOf(TREE), 'tree')
  assert.equal(delightKindOf(PIPE), 'pipeline')
  for (const kind of INTERACTION_DELIGHT_KINDS) assert.ok(DELIGHT_EVENTS[kind], kind)
  for (const events of Object.values(DELIGHT_EVENTS)) for (const plan of Object.values(events)) if (plan.path) assert.ok(PATH_EFFECTS.includes(plan.path))
  assert.deepEqual(PATH_EFFECTS, ['flow', 'travel', 'sweep'])
  // behavior as data: a board's celebrate map may change a path effect, and an unknown one is dropped
  assert.deepEqual(delightFor('tree', 'branch', { branch: { path: 'travel' } }), { node: null, lane: null, path: 'travel', sound: null, burst: null })
  assert.deepEqual(readCelebrate({ branch: { path: 'explode', sound: 'chime' } }), { branch: { node: null, lane: null, sound: 'chime', burst: null } })
})

test('a placement on any round 2 board ripples the same for every answer: never a glow, a shake or a burst before the grade', () => {
  for (const kind of INTERACTION_DELIGHT_KINDS) {
    const beats = dropDelight(kind, { cardId: 'x' })
    assert.equal(beats.length, 1, kind)
    assert.deepEqual(beats[0].cards, ['x'])
    const plan = delightFor(kind, beats[0].event)
    assert.equal(plan.node, 'ripple', kind)
    assert.equal(plan.burst, null, kind)
    assert.equal(plan.path ?? null, null, kind)
    assert.ok(!['glow', 'shake'].includes(plan.node) && !['glow', 'shake'].includes(plan.lane))
  }
  // a ranking ticks when its order changed, and stays quiet when nothing moved
  assert.equal(dropDelight('rank', { cardId: 'a', orderChanged: true })[0].event, 'swap')
  assert.deepEqual(dropDelight('rank', { cardId: 'a', orderChanged: false }), [])
  assert.equal(delightFor('rank', 'swap').sound, 'tick')
})

test('nothing graded, nothing said: an open answer, no marks or no result plays no graded moment, whatever truth the host holds', () => {
  const truth = { t: 'values', at: { a: 2012 }, close: { a: 'full' } }
  for (const kind of INTERACTION_DELIGHT_KINDS) {
    for (const result of [null, undefined, {}, { truth }, { state: 'open' }, { marks: null, truth }]) assert.deepEqual(gradedInteractionDelight(kind, result, { at: { a: 2012 } }), { beats: [], say: null }, kind)
  }
  // the hook only asks for a graded moment once the answer is submitted
  const hook = src('ui/components/learn/useComponentTaking.js')
  assert.match(hook, /else if \(graded\?\.state === 'submitted'\) \{/)
  assert.match(hook, /gradedInteractionDelight\(kind, question/)
  assert.match(hook, /moment\(dropDelight\(kind, \{ cardId: landed\.cardId/)
})

test('timeline: chips within tolerance glow in turn, left to right; all within half is a medium burst and a chime, all exact a big burst and a fanfare', () => {
  const at = { gans: 2014, alexnet: 2012, alphago: 2016, deepmind: 2011 }
  const graded = (close) => ({ marks: Object.fromEntries(Object.entries(close).map(([id, c]) => [id, c === 'full'])), truth: { t: 'values', at: { gans: 2014, alexnet: 2012, alphago: 2016, deepmind: 2010 }, close } })
  const some = gradedInteractionDelight('timeline', graded({ gans: 'full', alexnet: 'half', alphago: 'off', deepmind: 'full' }), { at })
  assert.deepEqual(some.beats.map((b) => [b.event, b.cards[0], b.delay]), [['close', 'deepmind', 0], ['close', 'alexnet', BEAT_MS.chip], ['close', 'gans', 2 * BEAT_MS.chip]])
  assert.ok(!some.beats.some((b) => ['half', 'exact'].includes(b.event)), 'one chip off: no burst')
  const half = gradedInteractionDelight('timeline', graded({ gans: 'full', alexnet: 'half', alphago: 'full', deepmind: 'half' }), { at })
  assert.equal(half.beats.at(-1).event, 'half')
  assert.deepEqual(delightFor('timeline', 'half'), { node: null, lane: null, sound: 'chime', burst: 'medium' })
  const exact = gradedInteractionDelight('timeline', graded({ gans: 'full', alexnet: 'full', alphago: 'full', deepmind: 'full' }), { at })
  assert.equal(exact.beats.at(-1).event, 'exact')
  assert.equal(exact.beats.filter((b) => b.event === 'half').length, 0)
  assert.deepEqual(delightFor('timeline', 'exact'), { node: null, lane: null, sound: 'fanfare', burst: 'big' })
  assert.ok(exact.beats.at(-1).delay > exact.beats.at(-2).delay, 'the burst comes after the glows')
})

test('estimate: within 10% a small burst; closer than most of the class a glow on the marker; way off never shakes', () => {
  const result = (truth, close = 'off') => ({ marks: { guess: close === 'full' }, truth: { t: 'values', at: { guess: truth }, close: { guess: close } } })
  assert.deepEqual(gradedInteractionDelight('estimate', result(15.3, 'half'), { at: { guess: 14 } }).beats.map((b) => b.event), ['near'])
  assert.deepEqual(delightFor('estimate', 'near'), { node: null, lane: null, sound: 'pop', burst: 'small' })
  const far = gradedInteractionDelight('estimate', result(175e9), { at: { guess: 2e9 } })
  assert.deepEqual(far.beats, [], 'no burst, and no shake: estimating is not failing')
  assert.ok(!Object.values(DELIGHT_EVENTS.estimate).some((plan) => plan.node === 'shake'))
  const closer = gradedInteractionDelight('estimate', result(175e9), { at: { guess: 40e9 }, closerThanMost: true })
  assert.deepEqual(closer.beats.map((b) => [b.event, b.cards]), [['closer', ['guess']]])
  assert.equal(delightFor('estimate', 'closer').node, 'glow')
  // a range that held the answer at full marks (narrow enough) earns the burst too
  assert.deepEqual(gradedInteractionDelight('estimate', result(15.3, 'full'), { ranges: { guess: [10, 20] } }).beats.map((b) => b.event), ['near'])
  assert.deepEqual(gradedInteractionDelight('estimate', result(15.3, 'half'), { ranges: { guess: [0, 60] } }).beats, [])
})

test('spectrum: a ripple on the drop; a paired spectrum\'s shift arrow draws with a pulse, from the learner\'s own earlier answer only', () => {
  assert.deepEqual(revealDelight('spectrum', { earlier: { me: 30 } }).beats.map((b) => [b.event, b.cards]), [['shift', ['me']]])
  assert.equal(delightFor('spectrum', 'shift').node, 'pulse')
  assert.deepEqual(revealDelight('spectrum', {}).beats, [])
  assert.deepEqual(revealDelight('spectrum', { earlier: {} }).beats, [])
})

test('rank: once the class order is in, cards where you match the class glow; the same top pick is a small burst and a sentence', () => {
  const order = delightContext(RANK).order
  assert.deepEqual(order, ['b', 'a'], 'the ranked column in its order keys')
  assert.deepEqual(classOrderOf({ as: 'rank', points: { a: 4, b: 9, c: 1 }, n: 4 }), ['b', 'a', 'c'])
  assert.deepEqual(classOrderOf({ counts: {} }), [])
  const agree = revealDelight('rank', { order: ['b', 'a', 'c'], classOrder: ['b', 'c', 'a'] })
  assert.deepEqual(agree.beats.map((b) => [b.event, b.cards]), [['agree', ['b']], ['top', []]])
  assert.equal(agree.say, 'You and the class agree on the top pick.')
  assert.deepEqual(delightFor('rank', 'top'), { node: null, lane: null, sound: 'pop', burst: 'small' })
  const differ = revealDelight('rank', { order: ['a', 'b'], classOrder: ['b', 'a'] })
  assert.deepEqual(differ, { beats: [], say: null })
  assert.deepEqual(revealDelight('rank', { order: ['a'], classOrder: [] }), { beats: [], say: null }, 'no class order yet: nothing')
  // the hook plays it once per component, only after this learner answered
  const hook = src('ui/components/learn/useComponentTaking.js')
  assert.match(hook, /if \(answered && classOrder\.length && revealedRef\.current !== sourceKeyRef\.current\)/)
})

test('rank: no class order below three answers, and no reveal until the ranking is finished (review fixes)', () => {
  assert.equal(RANK_MIN_CLASS, 3)
  // a class of two would show the other person's own ranking card by card
  assert.deepEqual(classOrderOf({ as: 'rank', points: { a: 4, b: 9 }, n: 2 }), [])
  assert.deepEqual(classOrderOf({ as: 'rank', points: { a: 4, b: 9 } }), [], 'a tally that does not say how many answered shows nothing')
  assert.deepEqual(classOrderOf({ as: 'rank', points: { a: 4, b: 9 }, n: 3 }), ['b', 'a'])
  // top 3: one or two cards ranked is not a finished ranking, so nothing plays (and the hook does not lock the reveal)
  assert.equal(rankNeed(RANK), 3)
  assert.equal(rankNeed({ ...RANK, rank: { lane: 'ranked' } }), 3, 'no top: every card the question ranks')
  assert.equal(rankNeed(TREE), 0)
  assert.deepEqual(revealDelight('rank', { order: ['b'], classOrder: ['b', 'a', 'c'], need: 3 }), { beats: [], say: null })
  assert.equal(revealDelight('rank', { order: ['b', 'a', 'c'], classOrder: ['b', 'a', 'c'], need: 3 }).beats.at(-1).event, 'top')
  const hook = src('ui/components/learn/useComponentTaking.js')
  assert.match(hook, /need: rankNeed\(boardRef\.current\)/)
  assert.match(hook, /if \(beats\.length \|\| say\) \{\s+revealedRef\.current = sourceKeyRef\.current/)
  // a moment's timers stop when the learner moves to another component
  assert.match(hook, /React\.useEffect\(\(\) => stopBeats, \[sourceKey, stopBeats\]\)/)
})

test('tree: graded, each right branch sweeps from the root to its tip; a whole tree right is a medium burst', () => {
  const context = delightContext(TREE, { t: 'parents', parent: { email: 'phishing', text: 'phishing', call: 'vishing' } })
  assert.equal(context.parent.phishing, 'root', 'the fixed cards keep their place')
  const some = gradedInteractionDelight('tree', { marks: { email: true, text: false, call: true } }, context)
  assert.deepEqual(some.beats.map((b) => [b.event, b.path]), [['branch', ['root', 'phishing', 'email']], ['branch', ['root', 'vishing', 'call']]])
  assert.deepEqual(some.beats.map((b) => b.delay), [0, BEAT_MS.branch])
  const whole = gradedInteractionDelight('tree', { marks: { email: true, text: true, call: true } }, context)
  assert.equal(whole.beats.length, 4)
  assert.equal(whole.beats.at(-1).event, 'whole')
  assert.deepEqual(delightFor('tree', 'branch'), { node: null, lane: null, path: 'sweep', sound: null, burst: null })
  assert.equal(delightFor('tree', 'whole').burst, 'medium')
})

test('pipeline: a loop packet comes back to its first station (as the engine pipelineRun)', () => {
  const LOOP = { ...PIPE, lanes: PIPE.lanes.map((lane) => (lane.id === 'use' ? { ...lane, station: { ...lane.station, next: ['text'] } } : lane)) }
  const context = delightContext(LOOP, placed([['p1', 'text'], ['p2', 'pretrain'], ['p3', 'task'], ['p4', 'use']]))
  // no slot is unfed in a loop, so the run starts at the board's first slot ('use'), as the engine's does
  assert.deepEqual(context.run, ['p4', 'p1', 'p2', 'p3', 'p4'])
  const ran = gradedInteractionDelight('pipeline', { marks: { p1: true, p2: true, p3: true, p4: true } }, context)
  assert.deepEqual(ran.beats[0].path, ['p4', 'p1', 'p2', 'p3', 'p4'])
})

test('pipeline: complete and right, a packet travels station to station in flow order, then a medium burst; wrong slots shake only after grading', () => {
  const right = delightContext(PIPE, placed([['p1', 'text'], ['p2', 'pretrain'], ['p3', 'task'], ['p4', 'use']]))
  assert.deepEqual(right.run, ['p1', 'p2', 'p3', 'p4'], 'flow order from the arrows, not the lane order')
  const ran = gradedInteractionDelight('pipeline', { marks: { p1: true, p2: true, p3: true, p4: true } }, right)
  assert.deepEqual(ran.beats.map((b) => [b.event, b.path, b.delay]), [['run', ['p1', 'p2', 'p3', 'p4'], 0], ['complete', null, BEAT_MS.travel]])
  assert.deepEqual(delightFor('pipeline', 'run'), { node: null, lane: null, path: 'travel', sound: null, burst: null })
  assert.equal(delightFor('pipeline', 'complete').burst, 'medium')
  const swapped = delightContext(PIPE, placed([['p2', 'text'], ['p1', 'pretrain'], ['p3', 'task'], ['p4', 'use']]))
  const wrong = gradedInteractionDelight('pipeline', { marks: { p2: false, p1: false, p3: true, p4: true } }, swapped)
  assert.deepEqual(wrong.beats.map((b) => [b.event, b.cards]), [['wrong', ['p2']], ['wrong', ['p1']]])
  assert.equal(delightFor('pipeline', 'wrong').node, 'shake')
  const partial = delightContext(PIPE, placed([['p1', 'text'], ['p2', 'pretrain']]))
  assert.deepEqual(gradedInteractionDelight('pipeline', { marks: { p1: true, p2: true } }, partial).beats, [], 'not complete: no run, nothing wrong')
})

test('reduced motion: a still outline instead of motion; a ripple stays neutral (never right\'s green), a shake becomes nothing, a path glows its end note', () => {
  assert.deepEqual(stillPlan(delightFor('timeline', 'drop')), { node: 'still', lane: null, sound: 'tick', burst: null })
  assert.deepEqual(stillPlan(delightFor('knowledge-check', 'drop')), { node: 'still', lane: 'still', sound: 'tick', burst: null })
  assert.deepEqual(stillPlan(delightFor('knowledge-check', 'wrong')), { node: null, lane: null, sound: 'soft', burst: null })
  assert.equal(stillPlan({ node: 'shake' }), null)
  assert.deepEqual(stillPlan(delightFor('tree', 'branch')), { node: null, lane: null, sound: null, burst: null, pathEnd: 'glow' })
  assert.deepEqual(stillPlan(delightFor('pipeline', 'run')), { node: null, lane: null, sound: null, burst: null, pathEnd: 'glow' })
  assert.equal(stillPlan(delightFor('spectrum', 'shift')).node, 'still')
  assert.equal(stillPlan(delightFor('timeline', 'close')).node, 'glow')
  assert.equal(stillPlan(delightFor('timeline', 'exact')).burst, 'big', 'the kit turns the burst into its calm still note')
  assert.equal(STILL_COLOR, '#2d6cdf')
  for (const kind of [...INTERACTION_DELIGHT_KINDS, 'knowledge-check']) for (const event of Object.keys(DELIGHT_EVENTS[kind])) {
    const still = stillPlan(delightFor(kind, event))
    if (!still) continue
    for (const key of ['node', 'lane']) assert.ok([null, 'glow', 'still'].includes(still[key]), `${kind} ${event}: no motion with reduced motion`)
  }
  const kit = src('ui/delight/index.js')
  assert.match(kit, /const use = prefersReducedMotion\(\) \? stillPlan\(plan\) : plan/)
  assert.match(kit, /const still = \(engine, nodeId\) => glow\(engine, nodeId, \{ color: STILL_COLOR \}\)/)
  assert.match(kit, /engine\?\.effect\?\.\(list\[0\], kind, \{ path: list\.slice\(1\) \}\)/)
  assert.match(kit, /export function playBeats\(kind, beats/)
})

// ---- feedback is fun outside Learn (owner 2026-12-03: "ditto for any smart component that captures feedback"):
// votes, ideas, polls, ratings, workshop cards, phone answers and a first board each celebrate, from the same rulebook

test('every catalog component that takes a contribution names its delight, or says plainly it celebrates nothing', () => {
  const entries = catalogList()
  assert.ok(entries.length >= 20, 'the catalog is there')
  const takes = entries.filter((entry) => (entry.edits || []).some((edit) => CONTRIBUTION_EDITS.includes(edit)))
  assert.ok(takes.length >= 20)
  for (const entry of takes) {
    assert.ok(Object.prototype.hasOwnProperty.call(COMPONENT_DELIGHT, entry.id), `${entry.id} takes a contribution: it needs a COMPONENT_DELIGHT entry`)
    const kind = COMPONENT_DELIGHT[entry.id]
    assert.ok(kind === false || (DELIGHT_EVENTS[kind] && Object.keys(DELIGHT_EVENTS[kind]).length), `${entry.id}: ${kind} is a DELIGHT_EVENTS kind or false`)
  }
  // nothing listed that the catalog does not have
  for (const id of Object.keys(COMPONENT_DELIGHT)) assert.ok(entries.some((entry) => entry.id === id), `${id} is in the catalog`)
  // the quiet ones are the boards the workshop hook keeps quiet, and no celebrating board is quiet
  for (const entry of entries.filter((each) => COMPONENT_DELIGHT[each.id] === false)) assert.ok(QUIET_BOARD_KINDS.includes(entry.build?.kind), `${entry.id} (${entry.build?.kind}) is quiet on the canvas too`)
  for (const entry of entries.filter((each) => COMPONENT_DELIGHT[each.id] === 'workshop-card')) {
    assert.equal(workshopDelightKind(entry.build?.kind === 'lanes' ? undefined : entry.build?.kind), 'workshop-card', entry.id)
  }
  assert.equal(workshopDelightKind('budget'), null)
  assert.equal(workshopDelightKind(undefined), 'workshop-card', 'a plain lanes board (a retro) celebrates')
})

test('a vote, an idea, a poll, a rating, a workshop card and a phone answer ripple or pulse with a tick; a reveal or a tally is a medium burst', () => {
  for (const kind of ['vote', 'idea', 'poll', 'rating', 'workshop-card', 'phone-answer', 'first-board']) assert.ok(DELIGHT_EVENTS[kind], kind)
  assert.deepEqual(delightFor('vote', 'cast'), { node: 'ripple', lane: null, sound: 'tick', burst: null })
  assert.deepEqual(delightFor('workshop-card', 'drop'), { node: 'ripple', lane: 'pulse', sound: 'tick', burst: null })
  for (const kind of ['poll', 'rating']) {
    assert.deepEqual(delightFor(kind, 'drop'), { node: 'ripple', lane: 'pulse', sound: 'tick', burst: null })
    assert.equal(delightFor(kind, 'tally').burst, 'medium')
  }
  // an idea is not on the slate before the reveal: a small burst from the bar and a tick
  assert.deepEqual(delightFor('idea', 'add'), { node: null, lane: null, sound: 'tick', burst: 'small' })
  assert.equal(delightFor('vote', 'reveal').burst, 'medium')
  assert.equal(delightFor('idea', 'reveal').burst, 'medium')
  assert.deepEqual(delightFor('phone-answer', 'arrive'), { node: 'pulse', lane: null, sound: 'pop', burst: null })
  // none of them says right or wrong: no glow, no shake
  for (const kind of ['vote', 'idea', 'poll', 'rating', 'workshop-card', 'phone-answer']) for (const plan of Object.values(DELIGHT_EVENTS[kind])) assert.ok(!['glow', 'shake'].includes(plan.node), kind)
  assert.deepEqual(LANE_DROP_KINDS, ['knowledge-check', 'poll', 'rating'])
})

test('a first board landing sweeps across it with a small burst; reduced motion glows its end note, still', () => {
  assert.deepEqual(delightFor('first-board', 'landed'), { node: null, lane: null, path: 'sweep', sound: 'chime', burst: 'small' })
  assert.deepEqual(stillPlan(delightFor('first-board', 'landed')), { node: null, lane: null, sound: 'chime', burst: 'small', pathEnd: 'glow' })
  for (const kind of ['vote', 'idea', 'poll', 'rating', 'workshop-card', 'phone-answer', 'first-board']) for (const event of Object.keys(DELIGHT_EVENTS[kind])) {
    const still = stillPlan(delightFor(kind, event))
    if (still) for (const key of ['node', 'lane']) assert.ok([null, 'glow', 'still'].includes(still[key]), `${kind} ${event}: no motion with reduced motion`)
  }
})

// posture 2026-12-13, fun P2-1: the first-board cheer was data only (no code played it); a guest's first board landed
// with nothing
test('the first board plays its cheer: some page under imports/ui imports cheer and calls it with first-board landed', async () => {
  const { readdirSync, statSync } = await import('node:fs')
  const { join } = await import('node:path')
  const root = new URL('../web/app/imports/ui/', import.meta.url).pathname
  const files = []
  const walk = (dir) => { for (const name of readdirSync(dir)) { const path = join(dir, name); if (statSync(path).isDirectory()) walk(path); else if (/\.(?:jsx?|mjs)$/.test(name)) files.push(path) } }
  walk(root)
  const callers = files.filter((path) => {
    const text = readFileSync(path, 'utf8')
    return /import \{[^}]*\bcheer\b[^}]*\} from '[^']*delight\/cheer'/.test(text) && /cheer\('first-board', 'landed'/.test(text)
  })
  assert.ok(callers.length >= 1, 'a caller of cheer(\'first-board\', \'landed\')')
  // the canvas plays it once the board is drawn, once per slate in this tab, with the board's parts as the sweep's path
  const canvas = src('ui/pages/Canvas.jsx')
  // only the slate's owner (a teammate opening an unchanged first board later hears nothing)
  assert.match(canvas, /const firstBoardMine = Boolean\(nativeBoard\?\.userId && nativeBoard\.userId === Meteor\.userId\(\)\)/)
  assert.match(canvas, /const firstBoardDrawn = Boolean\(boardLoaded && !asEmbed && firstBoardMine && \(workshopSlate \? workshop\.ready : !creativeKind\)\)/)
  assert.match(canvas, /if \(!firstBoardDrawn \|\| !firstBoardDue\(nativeBoard\)\) return undefined/)
  assert.match(canvas, /if \(!engine \|\| !claimFirstBoard\(sessionStore\(\), id\)\) return/)
  assert.match(canvas, /cheer\('first-board', 'landed', \{ engine, pathIds, laneNodeId: pathIds\[0\] \?\? null, reason: 'landed' \}\)/)
  // reduced motion: the kit's still form, with the board's own words
  const kit = src('ui/delight/index.js')
  assert.match(kit, /const use = prefersReducedMotion\(\) \? stillPlan\(plan\) : plan/)
  assert.match(kit, /landed: '✓ Your board is ready'/)
})

test('a first board: due only on a first-run slate nobody has changed, cheered once per slate in a tab, swept across its lanes', async () => {
  const { FIRST_BOARD_KEY, HOW_NOTE, claimFirstBoard, firstBoardDue, firstBoardPath } = await import('../web/app/imports/api/common/first-board-cheer.mjs')
  const { HOW_NOTE_ID } = await import('../web/app/server/first-slate-board.mjs')
  assert.equal(HOW_NOTE, HOW_NOTE_ID, 'the how-it-works note is never in the sweep')
  const firstRun = { key: 'retro', v: 1 }
  const note = (id) => ({ options: { id } })
  // a workshop board: until its creative revision moves
  assert.equal(firstBoardDue({ options: { firstRun }, creative: { revision: 0 } }), true)
  assert.equal(firstBoardDue({ options: { firstRun }, creative: { revision: 3 } }), false)
  assert.equal(firstBoardDue({ options: {}, creative: { revision: 0 } }), false, 'not a first-run slate')
  // a drawing: two notes or more besides the how-it-works note, never saved again
  assert.equal(firstBoardDue({ options: { firstRun }, nodes: [note(HOW_NOTE), note('a'), note('b')] }), true)
  assert.equal(firstBoardDue({ options: { firstRun }, revision: 2, nodes: [note('a'), note('b')] }), false)
  assert.equal(firstBoardDue({ options: { firstRun }, nodes: [note(HOW_NOTE), note('words')] }), false, 'their words as one note are not a board')
  assert.equal(firstBoardDue(null), false)
  // the sweep: a board's lanes in order, else the drawing's notes, never the how note, at most eight
  const lanes = { lanes: [{ id: 'start' }, { id: 'stop' }, { id: 'keep' }] }
  assert.deepEqual(firstBoardPath({}, { model: lanes, laneName: (id) => 'lane-' + id }), ['lane-start', 'lane-stop', 'lane-keep'])
  assert.deepEqual(firstBoardPath({ nodes: [note(HOW_NOTE), note('a'), note('b')] }), ['a', 'b'])
  assert.equal(firstBoardPath({ nodes: Array.from({ length: 12 }, (_, i) => note('n' + i)) }).length, 8)
  // once per slate in this tab; blocked storage plays nothing rather than on every reload
  const rows = new Map()
  const storage = { getItem: (key) => rows.get(key) ?? null, setItem: (key, value) => rows.set(key, value) }
  assert.equal(claimFirstBoard(storage, 'abc'), true)
  assert.equal(claimFirstBoard(storage, 'abc'), false, 'a reload')
  assert.equal(claimFirstBoard(storage, 'xyz'), true, 'another slate')
  assert.equal(rows.get(FIRST_BOARD_KEY + 'abc'), '1')
  assert.equal(claimFirstBoard({ getItem: () => { throw new Error('blocked') } }, 'abc'), false)
  assert.equal(claimFirstBoard(null, 'abc'), false)
})

test('a quick poll and a confidence scale are known by their board: a tally rule and no answer key', () => {
  assert.equal(delightKindOf(catalogPreset('quick-poll')), 'poll')
  assert.equal(delightKindOf(catalogPreset('confidence-scale')), 'rating')
  assert.equal(delightKindOf(catalogPreset('predict')), 'knowledge-check', 'a prediction has an answer: the knowledge check\'s')
  assert.equal(delightKindOf(catalogPreset('graded-sort')), 'knowledge-check')
  assert.equal(delightKindOf(catalogPreset('rank')), 'rank')
  const hook = src('ui/components/learn/useComponentTaking.js')
  assert.match(hook, /LANE_DROP_KINDS\.includes\(kind\)\) setTimeout\(\(\) => delight\('drop'/)
  assert.match(hook, /delight\('tally', \{ reason: 'tally' \}, kind\)/)
})

test('a card placed on a board is a contribution; a rename, a rule edit or a card turned into a note is not', () => {
  assert.equal(isPlacement({ cardId: 'c1', laneId: 'doing' }), true)
  assert.equal(isPlacement({ cardId: 'c1', parentId: 'root' }), true)
  assert.equal(isPlacement({ cardId: 'c1', at: 2014 }), true)
  assert.equal(isPlacement({ cardId: 'c1', laneId: 'doing', rename: 'New' }), false)
  assert.equal(isPlacement({ cardId: 'c1', edits: [{ kind: 'add_rule' }] }), false)
  assert.equal(isPlacement({ cardId: 'c1', laneId: 'x', cardToNote: { noteId: 'n' } }), false)
  assert.equal(isPlacement({ edits: [] }), false)
  assert.equal(isPlacement(null), false)
})

test('a phone answer pulses the question\'s note on the host\'s slate: more answers to the same open question, never the first look', () => {
  // the ask as rooms.asks lists it: its notes as Ask the room drew them (the question card and the results area)
  const asks = [{ askId: 'q1', noteIds: askNoteIds('q1') }]
  const card = askNoteIds('q1').card
  const open = { activity: { id: 'q1', status: 'open' } }
  const first = answerArrived(null, open, { counts: { responders: 2 } }, asks)
  assert.deepEqual(first, { seen: { activityId: 'q1', responders: 2 }, noteId: null }, 'opening the panel pulses nothing')
  assert.deepEqual(answerArrived(first.seen, open, { counts: { responders: 3 } }, asks), { seen: { activityId: 'q1', responders: 3 }, noteId: card }, 'the question card pulses')
  assert.equal(answerArrived(first.seen, open, { counts: { responders: 2 } }, asks).noteId, null, 'the same count')
  assert.equal(answerArrived(first.seen, { activity: { id: 'q1', status: 'revealed' } }, { counts: { responders: 3 } }, asks).noteId, null, 'closed')
  assert.equal(answerArrived(first.seen, { activity: { id: 'q2', status: 'open' } }, { counts: { responders: 5 } }, asks).noteId, null, 'a new question')
  assert.equal(answerArrived(first.seen, open, { counts: { responders: 3 } }, []).noteId, null, 'an ask not drawn')
})

test('the bars, the workshop hook and the room chrome celebrate through cheer.js, which loads the kit only when it plays', () => {
  const cheer = src('ui/delight/cheer.js')
  assert.doesNotMatch(cheer, /^\s*import\s/m, 'no static import: nothing new loads with the page')
  assert.match(cheer, /import\('\.\/index'\)/)
  assert.match(src('ui/delight/index.js'), /export function playKind\(kind, event, options = \{\}\)/)
  const voting = src('ui/components/voting/VotingBar.jsx')
  assert.match(voting, /import \{ cheer \} from '\.\.\/\.\.\/delight\/cheer'/)
  assert.match(voting, /const joy = voteDelight\(method, input\)\n\s*if \(joy\) cheer\('vote', joy\.event, joy\.at\)/)
  const ideas = src('ui/components/ideas/IdeasBar.jsx')
  assert.match(ideas, /method === 'ideas\.add' && !input\.remove\) cheer\('idea', 'add'/)
  assert.match(ideas, /method === 'ideas\.reveal'\) cheer\('idea', 'reveal'/)
  const workshop = src('ui/components/workshop/useWorkshopOnCanvas.js')
  assert.match(workshop, /if \(isPlacement\(change\)\) answer\.then\(saved => \{ if \(saved === true\) celebrateCard\(change\) \}\)/)
  assert.match(workshop, /cheer\(kind, 'drop', \{ engine: drawn, nodeId: names\.card\(change\.cardId\)/)
  const room = src('ui/components/rooms/RoomChrome.jsx')
  assert.match(room, /if \(noteId\) cheerEverywhere\('phone-answer', 'arrive', String\(noteId\)\)/)
  for (const text of [voting, ideas, workshop, room]) assert.doesNotMatch(text, /^import .*delight\/index|^import .*\/delight'/m, 'the kit is never imported statically')
  for (const text of [cheer, voting, ideas, src('api/common/delight.mjs')]) assert.doesNotMatch(text, /\bAI\b|colour|favourite/)
})

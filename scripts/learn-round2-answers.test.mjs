// Round 2 (courses: interactions that teach), app unit A1: server answers, grading and class tallies for the new smart
// components: timeline, estimate, spectrum, rank, tree and pipeline.
//   - learn.respond takes the engine's QuizResponse (values, ranges, order, parents, placements), read against the
//     board; an old { placements } answer and an old stored row read as placements (no migration) and grade as before;
//   - each kind grades on the server against keys the browser never holds, with partial credit, and the truth a reveal
//     draws reaches only that learner, only once graded (never in forClient, never in anyone else's state);
//   - learn.tally sends aggregates only: a distribution (bins and a median) or a ranking's Borda points, never who,
//     nothing below 3 answers, and never an always-on tally on a graded board before the learner's answer;
//   - an estimate's "closer than most of the class" is a yes or no said by the server;
//   - a check group (an era check made of one board per question, sharing checkStepId) passes on a percentage over its
//     summed points (gradeGroup), so 75% and 80% keep their meaning, and the gate need: 'passed' reads it;
//   - a spectrum asked again (pairsWith) gets the learner's OWN earlier answer, never anyone else's;
//   - add_component builds each new kind (chat's catalog entry, MCP/exec plan with a spec).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { buildAxisComponent, buildLearnComponent } from 'slateboxjs/workshops/rules'
import { catalogAddRequest, catalogEntry } from 'slateboxjs/catalog'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { checkSlateId, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import {
  closerThanMost, componentAggregate, componentsOf, gradeComponent, gradeGroup, legacyAnswer, maySeeTally, MIN_CLASS, pairedAnswer, readComponentAnswer,
  releaseFor, responseOfRow, SCRIPT_KIND, tallyOf,
} from '../web/app/server/learn/component-answers.mjs'
import { componentAddition, readComponentRequest, SPEC_KINDS } from '../web/app/imports/api/common/component-add.mjs'
import { applyAddComponent, nextStep } from '../web/app/server/actions/component-add-op.mjs'
import { getComponent } from '../web/app/server/actions/components-list.mjs'
import { libraryCollection, matches } from './library-test-stores.mjs'
import { lookBack } from './learn-look-back.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const AI_ITEM = 'builtin-course-ai-2010-2026'
const grade = { read: readPlacements, quiz: gradeQuiz }
const person = (userId) => ({ kind: 'person', userId })
const SET = { by: 'Slatebox', at: '2026-12-04T00:00:00.000Z', via: 'preset' }
const rule = (id, kind, fields) => ({ id, kind, on: true, severity: 'warn', set: { ...SET }, ...fields })
const withRules = (board, ...rules) => validateWorkshop({ ...board, behaviour: { ...board.behaviour, rules: [...board.behaviour.rules, ...rules] } })

// ---- the boards: each built by the engine's own builders, as the compiler and add_component build them ------------

const BOARDS = {
  timeline: () => ({
    model: withRules(buildAxisComponent({ kind: 'timeline', title: 'Era 1 on a line', range: [2010, 2016], unit: 'year', chips: ['AlexNet', 'GANs', 'AlphaGo'] }),
      rule('r-answer', 'answer', { questions: [{ qid: 'q', type: 'place', keyRef: 'k' }] }), rule('r-reveal', 'reveal', { after: 'answer', truth: true })),
    keys: { k: { at: { alexnet: 2012, gans: 2014, alphago: 2016 }, tolerance: { full: 0, half: 1 } } },
  }),
  estimate: () => ({
    model: withRules(buildAxisComponent({ kind: 'estimate', title: 'How big was GPT-3?', scale: 'log', min: 1e8, max: 1e13, unit: 'number' }),
      rule('r-answer', 'answer', { questions: [{ qid: 'q', type: 'estimate', keyRef: 'k' }] }), rule('r-reveal', 'reveal', { after: 'answer', truth: true })),
    keys: { k: { value: 175e9 } },
  }),
  range: () => ({
    model: withRules(buildAxisComponent({ kind: 'estimate', title: 'AlexNet’s top-5 error', scale: 'linear', min: 0, max: 60, unit: 'percent', range: true }),
      rule('r-answer', 'answer', { questions: [{ qid: 'q', type: 'estimate', keyRef: 'k' }] })),
    keys: { k: { value: 15.3, tolerance: { kind: 'abs', full: 6, half: 10 } } },
  }),
  spectrum: () => ({ model: buildAxisComponent({ kind: 'spectrum', title: 'How well do you know modern AI?', labels: ['Not at all', 'Very well'] }), keys: null }),
  rank: () => ({ model: buildLearnComponent('rank', { title: 'What changed most', items: ['Seeing', 'Language', 'Science', 'Work'] }).board, keys: null }),
  // a graded ranking's items go on the board in an order that says nothing (the engine's builder keeps them in the order
  // given, so a course gives them scrambled), and its key is the true order, kept apart
  rankGraded: () => {
    const { board } = buildLearnComponent('rank', { title: 'In order', items: ['GPT-3', 'Transformer', 'ChatGPT', 'GPT-2'], graded: true })
    return { model: board, keys: { rank: { order: ['item-transformer', 'item-gpt-2', 'item-gpt-3', 'item-chatgpt'] } } }
  },
  tree: () => {
    const { board, key } = buildLearnComponent('tree', {
      title: 'Sort into a tree', root: 'Social engineering', parents: [{ label: 'Phishing' }, { label: 'Vishing' }],
      cards: [{ label: 'Email', under: 'Phishing' }, { label: 'Text message', under: 'Phishing' }, { label: 'Phone call', under: 'Vishing' }], graded: true,
    })
    return { model: board, keys: key }
  },
  pipeline: () => {
    const { board, key } = buildLearnComponent('pipeline', {
      title: 'Assemble the recipe', stations: [{ label: 'Data', caption: 'lots of text' }, { label: 'Pre-train', caption: 'learn from text' }, { label: 'Fine-tune', caption: 'train on a task' }],
      pieces: ['Lots of text', 'Pre-train', 'Train on a task'], decoys: ['A security question'], graded: true,
    })
    return { model: board, keys: key }
  },
}

/** A compiled course's slate holding the boards (as course-compile.mjs lays them), split for the browser and the server. */
function compiledWith(specs, slateKey = 'r2') {
  const boards = []
  const keys = {}
  for (const { id, kind, built, extra = {} } of specs) {
    boards.push({ id, stepId: id, kind, scope: id, need: built.keys ? 'passed' : 'answered', model: built.model, interactionId: id, ...extra })
    if (built.keys) keys[id] = built.keys
  }
  return { v: 1, courseId: 'r2', slates: [{ key: slateKey, nodes: [], lines: [], boards }], tour: { steps: [] }, stats: {}, keys: { [slateKey]: keys }, releases: {} }
}
const one = (kind, built, extra) => componentsOf(...(() => { const c = compiledWith([{ id: 'b-' + kind, kind, built, extra }]); return [forClient(c), { keys: c.keys, releases: c.releases }] })()).get('b-' + kind)

const answer = (component, input) => readComponentAnswer(component, input, grade)
const graded = (component, input) => gradeComponent(component, answer(component, input), grade)

// ---- answers: the tagged union, read against the board -------------------------------------------------------------

test('each new kind maps to its script kind, and learn.respond reads its own answer shape against the board only', () => {
  for (const kind of ['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline']) assert.equal(SCRIPT_KIND[kind], kind)
  const t = one('timeline', BOARDS.timeline())
  assert.equal(t.kind, 'timeline')
  assert.deepEqual(answer(t, { t: 'values', at: { alexnet: 2012 } }).response, { t: 'values', at: { alexnet: 2012 } })
  assert.throws(() => answer(t, { t: 'values', at: { nope: 2012 } }), (e) => e.code === 'invalid_request' && /own cards/.test(e.message))
  assert.throws(() => answer(t, { t: 'values', at: { alexnet: 1990 } }), (e) => e.code === 'invalid_request')
  assert.throws(() => answer(t, { t: 'order', order: ['alexnet'] }), (e) => e.code === 'invalid_request' && /takes values/.test(e.message))
  assert.throws(() => answer(t, { placements: [{ cardId: 'alexnet', laneId: 'line' }] }), (e) => e.code === 'invalid_request' && /takes values/.test(e.message))
  assert.throws(() => answer(t, { t: 'values', at: {} }), (e) => /marker/.test(e.message))
  const r = one('range', BOARDS.range())
  assert.throws(() => answer(r, { t: 'values', at: { guess: 15 } }), (e) => /takes ranges/.test(e.message))
  assert.throws(() => answer(r, { t: 'ranges', at: { guess: [20, 10] } }), (e) => e.code === 'invalid_request')
  const tree = one('tree', BOARDS.tree())
  assert.throws(() => answer(tree, { t: 'parents', parent: { 'card-email': 'card-email' } }), (e) => e.code === 'invalid_request')
  assert.throws(() => answer(tree, { t: 'parents', parent: { 'card-email': null } }), (e) => /under another/.test(e.message))
  // wave B shapes are refused until their boards land
  assert.throws(() => answer(t, { t: 'edges', edges: [] }), (e) => e.code === 'invalid_request')
})

test('an old { placements } answer, a bare list and an old stored row still read as placements and grade as before', () => {
  const sort = buildLearnComponent('pipeline', { title: 'Flow', stations: [{ label: 'A' }, { label: 'B' }], pieces: ['One', 'Two'], graded: true })
  const c = one('pipeline', { model: sort.board, keys: sort.key })
  const right = [{ cardId: 'piece-one', laneId: 'slot-a', index: 0 }, { cardId: 'piece-two', laneId: 'slot-b', index: 0 }]
  const legacy = answer(c, { placements: right })
  assert.deepEqual(legacy, answer(c, right))
  assert.deepEqual(legacy, answer(c, { t: 'placements', placements: right }))
  assert.deepEqual(legacy.response, { t: 'placements', placements: right })
  assert.equal(gradeComponent(c, legacy, grade).score, 2)
  // a row kept before round 2 (placements only) reads as placements, and counts in a tally as it always did
  assert.deepEqual(responseOfRow({ placements: right }), { t: 'placements', placements: right })
  assert.deepEqual(responseOfRow({ response: { t: 'order', order: ['a'] }, placements: right }), { t: 'order', order: ['a'] })
  assert.equal(responseOfRow({ text: 'words' }), null)
})

// ---- grading per kind ----------------------------------------------------------------------------------------------

test('timeline: a point per chip on its year, half a point a year off; the truth carries how near each came', () => {
  const c = one('timeline', BOARDS.timeline())
  const exact = graded(c, { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2016 } })
  assert.deepEqual([exact.score, exact.max, exact.percent], [3, 3, 100])
  const near = graded(c, { t: 'values', at: { alexnet: 2013, gans: 2014, alphago: 2010 } })
  assert.deepEqual([near.score, near.max, near.percent], [1.5, 3, 50])
  assert.deepEqual(near.truth, { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2016 }, close: { alexnet: 'half', gans: 'full', alphago: 'off' } })
  assert.ok(near.perQuestion.every((q) => !('truth' in q)), 'the truth leaves the per-question results: it is released, not kept with the marks')
  assert.equal(near.perQuestion[0].partial, 0.5)
  assert.equal(legacyAnswer(c, answer(c, { t: 'values', at: { alexnet: 2013 } })).alexnet, 2013)
})

test('estimate: log error on a log line; a range earns half only when it commits (calibration), never for the whole line', () => {
  const c = one('estimate', BOARDS.estimate())
  assert.equal(graded(c, { t: 'values', at: { guess: 175e9 } }).score, 1)
  assert.equal(graded(c, { t: 'values', at: { guess: 300e9 } }).score, 0.5)
  assert.equal(graded(c, { t: 'values', at: { guess: 1.5e9 } }).score, 0)
  assert.equal(legacyAnswer(c, answer(c, { t: 'values', at: { guess: 3e11 } })), 3e11)
  const r = one('range', BOARDS.range())
  assert.equal(graded(r, { t: 'ranges', at: { guess: [12, 18] } }).score, 1, 'narrow and holding the truth')
  assert.equal(graded(r, { t: 'ranges', at: { guess: [8, 22] } }).score, 0.5, 'holding it, committed')
  assert.equal(graded(r, { t: 'ranges', at: { guess: [0, 60] } }).score, 0, 'the whole line teaches nothing about calibration')
  assert.equal(graded(r, { t: 'ranges', at: { guess: [20, 30] } }).score, 0, 'missing the truth')
  assert.deepEqual(legacyAnswer(r, answer(r, { t: 'ranges', at: { guess: [8, 22] } })), [8, 22])
})

test('rank: ungraded is an opinion; graded scores by Kendall-tau distance with partial credit', () => {
  const open = one('rank', BOARDS.rank())
  assert.equal(gradeComponent(open, answer(open, { t: 'order', order: ['item-work', 'item-seeing'] }), grade), null, 'an opinion is never graded')
  assert.deepEqual(legacyAnswer(open, answer(open, { t: 'order', order: ['item-work', 'item-seeing'] })), ['item-work', 'item-seeing'])
  const c = one('rank', BOARDS.rankGraded())
  const truth = c.keys.rank.order
  assert.equal(graded(c, { t: 'order', order: truth }).score, graded(c, { t: 'order', order: truth }).max)
  const swapped = graded(c, { t: 'order', order: [truth[1], truth[0], truth[2], truth[3]] })
  assert.ok(swapped.score > 0 && swapped.score < swapped.max, 'one swap away earns most of the points')
  assert.deepEqual(swapped.truth, { t: 'order', order: truth })
})

test('tree: a point per card under its parent, half under the right grandparent', () => {
  const c = one('tree', BOARDS.tree())
  const right = { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' }
  assert.deepEqual([graded(c, { t: 'parents', parent: right }).score, graded(c, { t: 'parents', parent: right }).max], [3, 3])
  const grand = graded(c, { t: 'parents', parent: { ...right, 'card-text-message': 'node-social-engineering' } })
  assert.equal(grand.score, 2.5, 'a text message straight under social engineering, its right grandparent: half')
  assert.equal(grand.truth.t, 'parents')
})

test('pipeline: a point per slot; the slot captions come with the truth, only once graded', () => {
  const c = one('pipeline', BOARDS.pipeline())
  const p = (cardId, laneId) => ({ cardId, laneId, index: 0 })
  const all = graded(c, { t: 'placements', placements: [p('piece-lots-of-text', 'slot-data'), p('piece-pre-train', 'slot-pre-train'), p('piece-train-on-a-task', 'slot-fine-tune')] })
  assert.deepEqual([all.score, all.max], [3, 3])
  const decoy = graded(c, { t: 'placements', placements: [p('piece-a-security-question', 'slot-data'), p('piece-pre-train', 'slot-pre-train')] })
  assert.equal(decoy.score, 1)
  assert.equal(decoy.truth.t, 'slots')
  assert.equal(decoy.truth.captions['slot-pre-train'], 'learn from text')
  assert.deepEqual(legacyAnswer(c, answer(c, { t: 'placements', placements: [p('piece-pre-train', 'slot-pre-train')] })), { 'slot-pre-train': 'piece-pre-train' })
})

test('spectrum: ungraded, answered with a value; its legacy answer is the number', () => {
  const c = one('spectrum', BOARDS.spectrum())
  const clean = answer(c, { t: 'values', at: { me: 70 } })
  assert.equal(gradeComponent(c, clean, grade), null)
  assert.equal(legacyAnswer(c, clean), 70)
  assert.equal(c.tallyAs, 'distribution')
})

// ---- no key leak ---------------------------------------------------------------------------------------------------

test('no key leaks: forClient carries no keys; the truth is released only after an answer, only to that answer', () => {
  const compiled = compiledWith(Object.entries(BOARDS).map(([name, make]) => ({ id: 'b-' + name, kind: name === 'range' ? 'estimate' : name === 'rankGraded' ? 'rank' : name, built: make() })))
  const client = forClient(compiled)
  assert.ok(!('keys' in client) && !('releases' in client))
  const text = JSON.stringify(client)
  for (const [ref, entries] of Object.entries(compiled.keys.r2)) {
    for (const entry of Object.values(entries)) {
      // a key's numbers (years, the estimate's truth) and its order or parents are never on the client slates
      if (entry.value !== undefined) assert.ok(!text.includes(String(entry.value)), `${ref}: the estimate's truth is not on the board`)
      if (entry.parent) assert.ok(!text.includes(JSON.stringify(entry.parent)), `${ref}: the tree's parents are not on the board`)
      if (entry.captions) for (const words of Object.values(entry.captions)) assert.ok(!text.includes(words), `${ref}: a slot caption is not on the board`)
      if (entry.order) assert.ok(!text.includes(JSON.stringify(entry.order)), `${ref}: the order is not on the board`)
    }
  }
  const c = one('timeline', BOARDS.timeline())
  const marked = graded(c, { t: 'values', at: { alexnet: 2012 } })
  assert.equal(releaseFor(c, { answered: false, truth: marked.truth }), null, 'nothing before an answer')
  assert.deepEqual(releaseFor(c, { answered: true, perQuestion: marked.perQuestion, truth: marked.truth }).truth, marked.truth)
  // a board whose reveal says truth: false keeps it back
  const quiet = BOARDS.timeline()
  quiet.model = validateWorkshop({ ...quiet.model, behaviour: { ...quiet.model.behaviour, rules: quiet.model.behaviour.rules.map((r) => (r.kind === 'reveal' ? { ...r, notes: ['what-happened'], truth: false } : r)) } })
  const q = one('timeline', quiet)
  assert.equal(releaseFor(q, { answered: true, truth: graded(q, { t: 'values', at: { alexnet: 2012 } }).truth }), null)
})

// ---- tallies: aggregates only --------------------------------------------------------------------------------------

const rowsOf = (list) => list.map((response, i) => ({ _id: 'e' + i + ':b', enrollmentId: 'e' + i, learner: 'user:u' + i, userId: 'u' + i, response, msOnStep: 1000 + i }))
const NUMERIC = (value) => typeof value === 'number' || (Array.isArray(value) && value.every((v) => typeof v === 'number'))

test('a distribution tally is bins, a count and a median: no learner, no id, no time; nothing below 3 answers', () => {
  const c = one('spectrum', BOARDS.spectrum())
  const few = tallyOf(c, rowsOf([{ t: 'values', at: { me: 20 } }, { t: 'values', at: { me: 80 } }]))
  assert.equal(few.tally.n, 2)
  assert.ok(few.tally.bins.every((n) => n === 0) && !('median' in few.tally), 'a class of 2 shows no spread: it would be the other person’s answer')
  const out = tallyOf(c, rowsOf([20, 25, 70, 90, 95].map((me) => ({ t: 'values', at: { me } }))))
  assert.deepEqual(Object.keys(out).sort(), ['as', 'tally', 'total'])
  assert.deepEqual(Object.keys(out.tally).sort(), ['as', 'bins', 'median', 'n'])
  assert.equal(out.tally.n, 5)
  assert.equal(out.tally.median, 70)
  assert.equal(out.tally.bins.reduce((a, b) => a + b, 0), 5)
  assert.ok(out.tally.bins.every(Number.isInteger))
  const json = JSON.stringify(out)
  for (const leak of ['user:', 'u1', 'e1', 'msOnStep', 'learner']) assert.ok(!json.includes(leak), `no ${leak} in a tally`)
  // a log line's bins are by powers
  const e = one('estimate', BOARDS.estimate())
  const log = tallyOf(e, rowsOf([1e8, 1e9, 1e10, 1e11, 1e12].map((guess) => ({ t: 'values', at: { guess } }))))
  assert.equal(log.tally.bins.filter((n) => n > 0).length, 5)
  assert.equal(log.tally.median, 1e10)
})

test('a ranking tally is Borda points and means by item: never an order of anyone’s, nothing below 3 answers', () => {
  const c = one('rank', BOARDS.rank())
  assert.equal(c.tallyAs, 'rank')
  const orders = [['item-language', 'item-seeing'], ['item-language', 'item-work', 'item-science'], ['item-seeing', 'item-language']]
  const few = tallyOf(c, rowsOf(orders.slice(0, 2).map((order) => ({ t: 'order', order }))))
  assert.deepEqual(few.tally, { as: 'rank', points: {}, n: 2 })
  const out = tallyOf(c, rowsOf(orders.map((order) => ({ t: 'order', order }))))
  assert.equal(out.tally.n, 3)
  assert.deepEqual(out.tally.points, { 'item-seeing': 4 + 3, 'item-language': 4 + 4 + 3, 'item-science': 2, 'item-work': 3 })
  assert.equal(out.means['item-language'], 3.67)
  assert.ok(Object.values(out.tally.points).every(NUMERIC) && Object.values(out.means).every(NUMERIC))
  assert.ok(!JSON.stringify(out).includes('user:'))
})

test('counts tallies are unchanged, and legacy rows count; a graded board never shows an always-on tally before its answer', () => {
  const poll = componentsOf(...(() => {
    const model = validateWorkshop({ version: 1, title: 'Poll', lanes: [{ id: 'tray', label: 'You' }, { id: 'c1', label: 'A' }, { id: 'c2', label: 'B' }], cards: [{ id: 'vote', label: 'Vote', laneId: 'tray' }],
      quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q1', prompt: 'Pick', lanes: ['c1', 'c2'], cards: ['vote'] }] }, behaviour: { version: 1, rev: 0, rules: [rule('r1', 'tally', { show: 'always' })] } })
    const c = compiledWith([{ id: 'p', kind: 'quick-poll', built: { model, keys: null } }])
    return [forClient(c), { keys: c.keys }]
  })()).get('p')
  assert.deepEqual(tallyOf(poll, [{ placements: [{ cardId: 'vote', laneId: 'c2', index: 0 }] }, { response: { t: 'placements', placements: [{ cardId: 'vote', laneId: 'c1', index: 0 }] } }]), { counts: { c1: 1, c2: 1 }, total: 2 })
  assert.equal(maySeeTally(poll, {}), true, 'an ungraded always-on tally shows to anyone')
  const est = BOARDS.estimate()
  est.model = validateWorkshop({ ...est.model, behaviour: { ...est.model.behaviour, rules: est.model.behaviour.rules.map((r) => (r.kind === 'tally' ? { ...r, show: 'always' } : r)) } })
  const e = one('estimate', est)
  assert.equal(maySeeTally(e, {}), false, 'the class spread would stand in for the key')
  assert.equal(maySeeTally(e, { answered: true }), true)
  assert.equal(maySeeTally(e, { host: true }), true)
})

test('closer than most of the class: a yes or no from the server, only with 3 answers or more', () => {
  const c = one('estimate', BOARDS.estimate())
  const rows = rowsOf([175e9, 1e9, 2e12, 5e8, 3e12].map((guess) => ({ t: 'values', at: { guess } })))
  assert.equal(closerThanMost(c, rows, rows[0]), true)
  assert.equal(closerThanMost(c, rows, rows[3]), false)
  assert.equal(closerThanMost(c, rows.slice(0, 2), rows[0]), null, 'a class of 2 says nothing')
  assert.equal(typeof closerThanMost(c, rows, rows[1]), 'boolean')
})

// ---- check groups and pairs ----------------------------------------------------------------------------------------

test('gradeGroup: a pass mark is a percentage over the group’s summed points (75% and 80% keep their meaning)', () => {
  const members = ['g1', 'g2', 'g3', 'g4'].map((id) => ({ id, checkStepId: 'era-1-check' }))
  const rows = { g1: { score: 1, max: 1 }, g2: { score: 1, max: 1 }, g3: { score: 1, max: 1 }, g4: { score: 0, max: 1 } }
  const at75 = gradeGroup(members, (id) => rows[id], 75)
  assert.deepEqual([at75.complete, at75.score, at75.max, at75.percent, at75.passed], [true, 3, 4, 75, true])
  assert.equal(gradeGroup(members, (id) => rows[id], 80).passed, false, '3 of 4 is under an 80% mark')
  // partial credit sums: a timeline worth 3 at 1.5 and three single checks right is 4.5 of 6 = 75%
  const mixed = gradeGroup(members, (id) => (id === 'g1' ? { score: 1.5, max: 3 } : { score: 1, max: 1 }), 75)
  assert.deepEqual([mixed.score, mixed.max, mixed.percent, mixed.passed], [4.5, 6, 75, true])
  const part = gradeGroup(members, (id) => (id === 'g4' ? null : rows[id]), 75)
  assert.deepEqual([part.complete, part.answered, part.of, part.passed], [false, 3, 4, false], 'never passed before every board is answered')
})

test('pairsWith: the learner’s own earlier answer, never anyone else’s', () => {
  const compiled = compiledWith([
    { id: 'start', kind: 'spectrum', built: BOARDS.spectrum() },
    { id: 'end', kind: 'spectrum', built: BOARDS.spectrum(), extra: { pairsWith: 'start' } },
  ])
  const all = componentsOf(forClient(compiled), { keys: compiled.keys })
  const end = all.get('end')
  assert.equal(end.pairsWith, 'start')
  const mine = [{ componentId: 'start', enrollmentId: 'me', response: { t: 'values', at: { me: 30 } } }]
  assert.deepEqual(pairedAnswer(end, all, mine), { interactionId: 'start', componentId: 'start', at: { me: 30 } })
  assert.equal(pairedAnswer(end, all, []), null)
  assert.equal(pairedAnswer(all.get('start'), all, mine), null)
})

test('report aggregates: an estimate’s median error, a ranking’s Borda order; only from 3 answers, never who', () => {
  const e = one('estimate', BOARDS.estimate())
  const rows = rowsOf([175e9, 350e9, 87.5e9, 1e12].map((guess) => ({ t: 'values', at: { guess } }))).map((r, i) => ({ ...r, score: [1, 0.5, 0.5, 0][i], max: 1 }))
  const agg = componentAggregate(e, rows)
  assert.equal(agg.answered, 4)
  assert.equal(agg.medianError.factor, 2)
  assert.equal(agg.meanPercent, 50)
  assert.ok(!JSON.stringify(agg).includes('user:'))
  assert.deepEqual(Object.keys(componentAggregate(e, rows.slice(0, 2))).sort(), ['answered', 'componentId', 'interactionId', 'kind'])
  const r = one('rank', BOARDS.rank())
  const ranked = componentAggregate(r, rowsOf([['item-work', 'item-seeing'], ['item-work'], ['item-science', 'item-work']].map((order) => ({ t: 'order', order }))))
  assert.equal(ranked.borda.order[0], 'item-work')
  assert.equal(ranked.borda.n, 3)
})

// ---- through learn.respond, learn.tally and learn.course -----------------------------------------------------------

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async (selector) => {
    const before = c.docs.length
    for (let i = c.docs.length - 1; i >= 0; i -= 1) if (matches(c.docs[i], selector)) c.docs.splice(i, 1)
    return { deletedCount: before - c.docs.length }
  }
  return c
}

const PATH_CHECK = AI.steps.find((s) => s.kind === 'check').stepId

/** The AI course's compiled slates with round 2 boards added on a slate of their own (as a course built with them would be). */
async function world() {
  let clock = Date.parse('2026-12-04T12:00:00Z')
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses: [AI] })
  const base = createCompiledFallback({ courses: [AI] })
  const extra = compiledWith([
    { id: 'r2-timeline', kind: 'timeline', built: BOARDS.timeline() },
    { id: 'r2-estimate', kind: 'estimate', built: BOARDS.estimate() },
    { id: 'r2-spectrum-start', kind: 'spectrum', built: BOARDS.spectrum() },
    { id: 'r2-spectrum-end', kind: 'spectrum', built: BOARDS.spectrum(), extra: { pairsWith: 'r2-spectrum-start' } },
    { id: 'r2-rank', kind: 'rank', built: BOARDS.rank() },
    { id: 'r2-tree', kind: 'tree', built: BOARDS.tree() },
    { id: 'r2-pipeline', kind: 'pipeline', built: BOARDS.pipeline() },
    // a check group: an era check of two boards, one timeline and one tree, sharing checkStepId
    { id: 'r2-g1', kind: 'timeline', built: BOARDS.timeline(), extra: { role: 'era-check', checkStepId: 'r2-era-check', pathStepId: PATH_CHECK, need: 'passed' } },
    { id: 'r2-g2', kind: 'tree', built: BOARDS.tree(), extra: { role: 'era-check', checkStepId: 'r2-era-check', pathStepId: PATH_CHECK, need: 'passed' } },
  ], 'r2')
  const compiledFallback = async (item, version) => {
    const made = await base(item, version)
    if (!made) return null
    return {
      content: { ...made.content, slates: [...made.content.slates, ...forClient(extra).slates] },
      secrets: { keys: { ...made.secrets.keys, ...extra.keys }, releases: made.secrets.releases },
    }
  }
  const progress = createLearnProgress({ collection: store(), now })
  const attemptsCol = store()
  const attempts = createLearnAttempts({ collection: attemptsCol, now })
  const enrollments = store(); const responses = store()
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, progress, attempts, grade, now,
    isReviewer: async (id) => id === 'admin', appOrigin: () => 'https://app.test', compiledFallback,
  })
  return { svc, responses, attemptsCol, progress, tick: (ms) => { clock += ms } }
}

test('learn.respond grades each new kind on the server; the truth comes back to that learner only; rows keep the response', async () => {
  const w = await world()
  const ann = person('ann'); const bob = person('bob')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  await w.svc.enroll(bob, { itemId: AI_ITEM })
  const t = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-timeline', answer: { t: 'values', at: { alexnet: 2013, gans: 2014, alphago: 2016 } } })
  assert.deepEqual([t.kind, t.score, t.max, t.percent, t.correct], ['timeline', 2.5, 3, 83, false])
  assert.equal(t.release.truth.t, 'values')
  assert.equal(t.release.truth.at.alexnet, 2012)
  const row = w.responses.docs.find((r) => r.componentId === 'r2-timeline')
  assert.deepEqual(row.response, { t: 'values', at: { alexnet: 2013, gans: 2014, alphago: 2016 } })
  assert.ok(!('truth' in (row.perQuestion[0] || {})))
  // bob sees nothing of ann's: no truth, no answer of hers in his course state
  const bobState = await w.svc.state(bob, { itemId: AI_ITEM })
  assert.ok(!bobState.components['r2-timeline'])
  assert.ok(!JSON.stringify(bobState).includes('"alexnet":2012'))
  const annState = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.deepEqual(annState.components['r2-timeline'].response, { t: 'values', at: { alexnet: 2013, gans: 2014, alphago: 2016 } })
  assert.equal(annState.components['r2-timeline'].release.truth.at.alexnet, 2012)

  const tree = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-tree', answer: { t: 'parents', parent: { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' } } })
  assert.deepEqual([tree.score, tree.max, tree.correct], [3, 3, true])
  const pipe = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-pipeline', answer: { placements: [{ cardId: 'piece-pre-train', laneId: 'slot-pre-train' }] } })
  assert.deepEqual([pipe.score, pipe.correct], [1, false])
  assert.equal(pipe.release.truth.captions['slot-data'], 'lots of text')
  const sp = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-spectrum-start', answer: { t: 'values', at: { me: 30 } } })
  assert.equal(sp.correct, null)
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-rank', answer: { t: 'values', at: { me: 3 } } }), (e) => e.code === 'invalid_request')
})

test('learn.tally: a spread and a class order, aggregates only, after an answer; an estimate says closer than most', async () => {
  const w = await world()
  const people = ['a', 'b', 'c', 'd'].map(person)
  for (const p of people) await w.svc.enroll(p, { itemId: AI_ITEM })
  await assert.rejects(w.svc.tally(people[0], { itemId: AI_ITEM, componentId: 'r2-estimate' }), (e) => e.code === 'answer_first')
  const guesses = [175e9, 1e9, 3e12, 5e8]
  for (const [i, p] of people.entries()) {
    const out = await w.svc.respond(p, { itemId: AI_ITEM, componentId: 'r2-estimate', answer: { t: 'values', at: { guess: guesses[i] } } })
    if (i === 3) assert.deepEqual(out.delight, { closerThanMost: false })
  }
  const tally = await w.svc.tally(people[0], { itemId: AI_ITEM, componentId: 'r2-estimate' })
  assert.equal(tally.as, 'distribution')
  assert.equal(tally.tally.n, 4)
  assert.equal(tally.closerThanMost, true)
  assert.deepEqual(Object.keys(tally).sort(), ['as', 'closerThanMost', 'componentId', 'show', 'tally', 'total'])
  assert.ok(!JSON.stringify(tally).includes('user:'))
  for (const [i, p] of people.entries()) await w.svc.respond(p, { itemId: AI_ITEM, componentId: 'r2-rank', answer: { t: 'order', order: i % 2 ? ['item-work', 'item-seeing'] : ['item-work', 'item-language'] } })
  const rank = await w.svc.tally(people[1], { itemId: AI_ITEM, componentId: 'r2-rank' })
  assert.equal(rank.as, 'rank')
  assert.equal(rank.tally.points['item-work'], 16)
  assert.equal(rank.means['item-work'], 4)
})

test('a check group passes on its summed points; the gate on its boards opens only once every board is answered', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  const first = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g1', answer: { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2015 } } })
  assert.equal(first.correct, null, 'a group board says nothing until its group is graded')
  assert.deepEqual(first.group, { checkStepId: 'r2-era-check', answered: 1, of: 2, complete: false })
  const second = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g2', answer: { t: 'parents', parent: { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' } } })
  // 2.5 of 3 and 3 of 3: 5.5 of 6 = 92%
  assert.deepEqual([second.group.complete, second.group.score, second.group.max, second.group.percent, second.group.passed, second.correct], [true, 5.5, 6, 92, true, true])
  const rows = w.responses.docs.filter((r) => r.componentId === 'r2-g1' || r.componentId === 'r2-g2')
  assert.ok(rows.every((r) => r.correct === true && r.group.passed === true), 'both boards’ rows say the group passed, so the gate on the last one opens')
  if (PATH_CHECK) {
    const attempt = w.attemptsCol.docs.find((a) => a.slateId === checkSlateId(AI_ITEM, PATH_CHECK) && a.state === 'submitted')
    assert.ok(attempt, 'the group is kept as one attempt at the path check, as an era check is')
    assert.deepEqual([attempt.score, attempt.max], [5.5, 6])
    assert.ok(second.progress, 'progress comes back with the group’s grade')
  }
})

test('a check group holds each board’s truth (its key) until the group passes; a failed group never gets it', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  // all wrong on the timeline: no truth, so answering it again cannot copy the key
  const first = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g1', answer: { t: 'values', at: { alexnet: 2016, gans: 2010, alphago: 2010 } } })
  assert.ok(!first.release?.truth, 'no truth before the group is graded')
  assert.ok(!JSON.stringify(first).includes('"alexnet":2012'), 'the key is not in the answer')
  const firstState = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.ok(!JSON.stringify(firstState).includes('"alexnet":2012'), 'nor in the learner’s course state')
  assert.ok(!JSON.stringify(firstState).includes('heldTruth'))
  const tree = { t: 'parents', parent: { 'card-email': 'node-vishing', 'card-text-message': 'node-vishing', 'card-phone-call': 'node-phishing' } }
  const failed = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g2', answer: tree })
  assert.equal(failed.group.passed, false)
  assert.ok(!failed.release?.truth, 'a failed group gets no truth')
  assert.ok(!JSON.stringify(await w.svc.state(ann, { itemId: AI_ITEM })).includes('"alexnet":2012'))
  // looks at the stops again (owner 2026-12-25), tries again, passes: the truth of every board comes back now, to ann only
  if (PATH_CHECK) await lookBack(w.svc, ann, AI_ITEM, PATH_CHECK)
  await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g1', answer: { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2016 } } })
  const passed = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g2', answer: { t: 'parents', parent: { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' } } })
  assert.equal(passed.group.passed, true)
  assert.equal(passed.release.truth.t, 'parents')
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.equal(state.components['r2-g1'].release.truth.at.alexnet, 2012, 'the earlier board’s truth is released once the group passed')
  if (PATH_CHECK) {
    const submitted = () => w.attemptsCol.docs.filter((a) => a.slateId === checkSlateId(AI_ITEM, PATH_CHECK) && a.state === 'submitted').length
    const before = submitted()
    // answering again after the pass is practice: no new attempt, the group still passed
    const again = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g1', answer: { t: 'values', at: { alexnet: 2016, gans: 2010, alphago: 2010 } } })
    assert.equal(submitted(), before, 'no new attempt at the path check after a pass')
    assert.equal(again.group.passed, true)
    assert.equal(again.correct, true)
    assert.ok(w.responses.docs.filter((r) => r.componentId === 'r2-g1' || r.componentId === 'r2-g2').every((r) => r.correct === true))
  }
})

test('a badge is never awarded while a badge check question is unanswered, however often the others are answered', async () => {
  // (r7 TEST walk 2026-12-14: the player let a learner walk past questions 1 and 2 unanswered; it holds them now,
  // learn-badge-check-held.test.mjs. The server's own rule: the group is graded only once every board has an answer.)
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  const submitted = () => w.attemptsCol.docs.filter((a) => PATH_CHECK && a.slateId === checkSlateId(AI_ITEM, PATH_CHECK) && a.state === 'submitted').length
  const tree = { t: 'parents', parent: { 'card-email': 'node-phishing', 'card-text-message': 'node-phishing', 'card-phone-call': 'node-vishing' } }
  // the last question answered right, again and again, with the first never answered
  for (let i = 0; i < 3; i += 1) {
    const out = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g2', answer: tree })
    assert.deepEqual(out.group, { checkStepId: 'r2-era-check', answered: 1, of: 2, complete: false })
    assert.equal(out.correct, null, 'nothing is right or wrong before every question is answered')
    assert.ok(!out.progress?.credential, 'no badge')
  }
  assert.equal(submitted(), 0, 'no attempt at the badge check is recorded')
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.ok(!state.progress?.credential && state.progress?.complete !== true, 'the course is not complete and holds no badge')
  // the first question answered: now the group is graded, as one attempt
  const done = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-g1', answer: { t: 'values', at: { alexnet: 2012, gans: 2014, alphago: 2016 } } })
  assert.equal(done.group.complete, true)
  if (PATH_CHECK) assert.equal(submitted(), 1)
})

test('a spectrum asked again gets the learner’s own earlier answer back, never anyone else’s', async () => {
  const w = await world()
  const ann = person('ann'); const bob = person('bob')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  await w.svc.enroll(bob, { itemId: AI_ITEM })
  await w.svc.respond(bob, { itemId: AI_ITEM, componentId: 'r2-spectrum-start', answer: { t: 'values', at: { me: 90 } } })
  await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-spectrum-start', answer: { t: 'values', at: { me: 20 } } })
  const end = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'r2-spectrum-end', answer: { t: 'values', at: { me: 60 } } })
  assert.deepEqual(end.paired, { interactionId: 'r2-spectrum-start', componentId: 'r2-spectrum-start', at: { me: 20 } })
  const state = await w.svc.state(ann, { itemId: AI_ITEM })
  assert.deepEqual(state.components['r2-spectrum-end'].paired.at, { me: 20 })
  const fresh = person('cat')
  await w.svc.enroll(fresh, { itemId: AI_ITEM })
  const cat = await w.svc.respond(fresh, { itemId: AI_ITEM, componentId: 'r2-spectrum-end', answer: { t: 'values', at: { me: 50 } } })
  assert.equal(cat.paired, undefined, 'no earlier answer of their own: nothing, and never bob’s 90')
})

// ---- add_component: chat, MCP and exec build each new kind ---------------------------------------------------------

const emptySlate = () => ({ _id: 's1', shareId: 'sh1', userId: 'u1', revision: 3, nodes: [], options: { name: 'Untitled slate' } })

test('the chat’s Add (a catalog entry and its phrase) builds each new kind', () => {
  for (const kind of SPEC_KINDS) {
    const entry = catalogEntry(kind)
    assert.ok(entry, kind)
    const asked = catalogAddRequest(entry.addSay[1].replace('{topic}', 'our launches'))
    assert.equal(asked?.id, kind, `"${entry.addSay[1]}" resolves to ${kind}`)
    const made = componentAddition(emptySlate(), readComponentRequest({ component: kind, topic: 'our launches' }), samples)
    assert.ok(!made.refused, kind)
    assert.match(made.workshop.title, /our launches/)
    assert.equal(made.boardId, 'main')
  }
})

const SPECS = {
  timeline: { title: 'Our launches', range: [2020, 2026], unit: 'year', chips: ['Beta', 'GA', 'Mobile'] },
  estimate: { title: 'How many signups in week one?', scale: 'log', min: 10, max: 100000, unit: 'number' },
  spectrum: { title: 'Ready to ship?', labels: ['Not yet', 'Ship it'] },
  rank: { title: 'What to fix first', items: ['Onboarding', 'Search', 'Billing'], top: 2 },
  tree: { title: 'Our product', root: 'Product', parents: [{ label: 'Web' }, { label: 'Mobile' }], cards: [{ label: 'Editor', under: 'Web' }, { label: 'Sync', under: 'Mobile' }] },
  pipeline: { title: 'How we ship', stations: [{ label: 'Build' }, { label: 'Review' }, { label: 'Release' }], pieces: ['Build', 'Review', 'Release'] },
}

test('exec and MCP: add_component with a spec builds each new kind from its fields, through the one gate', async () => {
  for (const kind of SPEC_KINDS) {
    const request = readComponentRequest({ component: kind, spec: { kind, ...SPECS[kind] } })
    const made = componentAddition(emptySlate(), request, samples)
    assert.equal(made.workshop.title, SPECS[kind].title, kind)
    assert.ok(getComponent(kind).component.spec, `components.get says what a ${kind} spec takes`)
    // through the plan op (slates.applyOperations add_component), as exec and MCP send it: a preview builds it
    const out = await applyAddComponent({ userId: 'u1', tokenId: 't1' }, { plan: { message: 'Add a ' + kind, operations: [{ kind: 'add_component', component: kind, spec: SPECS[kind], expectedRevision: 3 }] } },
      { deps: {}, mode: 'preview', now: () => new Date(), resource: emptySlate() })
    assert.equal(out.status, 200, kind)
    assert.equal(out.body.workshop.title, SPECS[kind].title)
    assert.deepEqual(out.body.operations[0].spec, SPECS[kind])
  }
  assert.throws(() => readComponentRequest({ component: 'retro', spec: { title: 'x' } }), /spec builds/)
  assert.throws(() => readComponentRequest({ component: 'timeline', spec: { title: 'x', range: [2020] , unit: 'year' } }), (e) => e.code === 'invalid_component')
  assert.throws(() => readComponentRequest({ component: 'timeline', spec: SPECS.timeline, topic: 'x' }), /title inside spec/)
  // a graded board's answers are set after, apart from the board, in their own shape
  const graded = componentAddition(emptySlate(), readComponentRequest({ component: 'rank', spec: { ...SPECS.rank, graded: true } }), samples)
  assert.ok(!JSON.stringify(graded.workshop).includes('"order":['), 'no key on the board')
  // the items are said in their right order; the board's cards never wait in it (the tray would show the key)
  const ids = graded.workshop.cards.map((card) => card.label)
  assert.notDeepEqual(ids, SPECS.rank.items, 'a graded ranking\'s tray is not in the order its items were given')
  assert.deepEqual([...ids].sort(), [...SPECS.rank.items].sort())
  assert.deepEqual(graded.workshop.quiz.questions[0].cards, graded.workshop.cards.map((card) => card.id))
  const long = componentAddition(emptySlate(), readComponentRequest({ component: 'rank', spec: { title: 'Order', items: ['A1', 'B2', 'C3', 'D4', 'E5', 'F6'], graded: true } }), samples)
  assert.ok(long.workshop.cards.map((card) => card.label).some((label, i) => label !== ['A1', 'B2', 'C3', 'D4', 'E5', 'F6'][i]))
  assert.match(nextStep(graded.workshop, 'main'), /learn\.setKey .*rank: \{ order/)
})

test('MIN_CLASS is three, as the engine’s ranking hides a class order below three', () => {
  assert.equal(MIN_CLASS, 3)
})

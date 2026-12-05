// The course player's TEST walk findings (round 2, 2026-12-04), each proven here: the check strip names a check group's
// question as its card does; Next waits for the server's answer, so a range estimate dragged but not submitted keeps it
// locked; a standalone timeline is practice (Check, never "Submit to grade", nothing about passing); a ranking's class
// view reaches the board, or the learner hears when it will; the finale says how far the learner really is (no "Course
// complete" before the badge's rules) with a way to what is left; and a guest who makes an account mid-course comes back
// to the same stop, their progress with them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { noteId } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { isGraded, withTally } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { checkStripWords, PRACTICE_WORDS, questionSentence, stripPlace } from '../web/app/imports/api/common/learn/check-taking.mjs'
import { askedStart, componentGate, courseSignupPath, finaleFill, finaleJump, gatesOf, practiceBoard } from '../web/app/imports/api/common/learn/course-play.mjs'
import { rankClassOf } from '../web/app/imports/api/common/delight.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { signupReturn } from '../web/app/imports/ui/pages/signup-return.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'

const app = (p) => readFileSync(new URL('../web/app/' + p, import.meta.url), 'utf8')
const AI_ENTRY = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')

/** A learn-mode presenter over a fake slate (as learn-course-slate-play.test.mjs learnStage), with the host's isMet. */
async function gateStage({ deck, boards, isMet = null, onAnswer = null }) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const host = dom.window.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, enablePanZoom() {}, disablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const attached = []
  const attach = (_s, model, opts) => { attached.push({ model, opts }); return { setReadOnly() {}, whenDrawn: async () => {}, pulse() {}, destroy() {}, update() {} } }
  const player = await mountLiveDeck({ host, Slatebox, slateJSON: { options: { name: 'course' }, nodes: [] }, deck, reduced: true, mode: 'learn', learn: { boards, attach, ...(isMet && { isMet }), ...(onAnswer && { onAnswer }) } })
  return { player, attached, next: () => host.querySelector('[data-learn-next]')?.getAttribute('aria-disabled') }
}

const BOARDS = LIBRARY_COURSES.flatMap((entry) => compiledCourse(entry).slates.flatMap((slate) => (slate.boards || []).map((b) => ({ ...b, course: entry.slug, slate }))))

test('a check group\'s question: the strip names it ("Question 2 of 4"), never "Question 1 of 1"; no callout card repeats it on the slate', () => {
  const members = BOARDS.filter((b) => b.group && b.group.of > 1 && b.model?.quiz?.questions?.length === 1)
  assert.ok(members.length >= 4, 'era checks of one-question boards are on the live courses')
  for (const b of members) {
    const said = `Question ${b.group.index + 1} of ${b.group.of}`
    // the owner (2026-12-05): the course bar names the question; the slate draws no callout card or arrow for it
    assert.equal(b.callout, undefined, `${b.id}: no callout`)
    assert.equal(b.slate.nodes.some((n) => n.text === said || /__callout$/.test(n.id)), false, `${b.id}: no card says it again`)
    assert.equal(stripPlace({ index: 0, count: 1, group: b.group }), said, b.id)
    assert.equal(checkStripWords({ index: 0, count: 1, attempt: { state: 'open' }, left: [], group: b.group }), `${said} · Submit to grade`, b.id)
  }
  // a board of several questions counts its own, and a lone question is still question 1 of 1
  assert.equal(stripPlace({ index: 2, count: 4, group: { index: 1, of: 4 } }), 'Question 3 of 4')
  assert.equal(stripPlace({ index: 0, count: 1 }), 'Question 1 of 1')
  assert.equal(stripPlace({ index: 0, count: 1, group: { index: 7, of: 4 } }), 'Question 1 of 1', 'a place outside the group is not said')
  // wired: the player hands the board's group to the hook, the hook to the strip, the strip to its words
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /group: spec\.group \?\? null, practice: practiceBoard\(spec\)/)
  assert.match(app('imports/ui/components/learn/useComponentTaking.js'), /group: course \? from\.group \?\? null : null,/)
  assert.match(app('imports/ui/components/learn/CheckBar.jsx'), /checkStripWords\(\{ index, count, attempt, answered, left, group, practice \}\)/)
})

test('Next waits for the server\'s answer: a range estimate dragged but not submitted keeps Next locked', async () => {
  const range = BOARDS.find((b) => b.kind === 'estimate' && b.model.axis?.range && !b.role)
  assert.ok(range, 'a standalone range estimate is on a live course')
  const deck = { version: 5, steps: [{ id: 'est', box: { x: 0, y: 0, width: 100, height: 100 }, lit: 'all', gate: { component: range.id, need: range.need } }, { id: 'after', box: { x: 200, y: 0, width: 100, height: 100 }, lit: 'all' }] }
  const tour = { steps: deck.steps }
  const dragged = { ...range.model, cards: range.model.cards.map((c) => ({ ...c, laneId: range.model.lanes[0].id, at: 20, range: [15, 25] })) }
  const change = { cardId: 'guess', edits: [{ kind: 'set_value', card: 'guess', at: 20 }] }
  // without the host's word the presenter opens on the drag itself (the bug the walk met)
  const bare = await gateStage({ deck, boards: [{ id: range.id, model: range.model }], onAnswer: async () => true })
  await bare.player.goTo(0, { instant: true })
  await bare.attached[0].opts.onChange(dragged, change)
  assert.equal(bare.player.canNext(), true, 'a presenter left to itself counts a drag as an answer')
  bare.player.destroy()
  // the course player hands in isMet from the server's answers: the drag alone opens nothing
  let gates = gatesOf(tour, {})
  const met = (step) => { const g = gates[step.gate.component] || {}; return step.gate.need === 'passed' ? Boolean(g.passed) : Boolean(g.answered || g.passed) }
  const s = await gateStage({ deck, boards: [{ id: range.id, model: range.model }], isMet: met, onAnswer: async () => true })
  await s.player.goTo(0, { instant: true })
  await s.attached[0].opts.onChange(dragged, change)
  assert.equal(s.player.canNext(), false, 'dragged, not submitted: Next stays locked')
  // Submit: the server graded it, and the gate follows
  gates = { ...gates, [range.id]: componentGate({ correct: false }, range.need) }
  s.player.setGate(range.id, gates[range.id])
  assert.equal(s.player.canNext(), true, 'submitted: Next opens')
  s.player.destroy()
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /onAnswer: \(id, next, change\) => onAnswer\(id, next, change\),[\s\S]{0,400}isMet: \(step\) => isMet\(step\),/)
})

test('the graded line names a check group\'s question as the strip does ("Question 2: right."), practice with no number', () => {
  const graded = { state: 'submitted', perQuestion: [{ qid: 'q1', sentence: 'Question 1: right. Grammar proves nothing.' }] }
  assert.equal(questionSentence(graded, 'q1', { count: 1, group: { index: 1, of: 3 } }), 'Question 2: right. Grammar proves nothing.')
  assert.equal(questionSentence(graded, 'q1', { count: 1, practice: true }), 'Right. Grammar proves nothing.')
  // a board of its own questions, or one question on its own, keeps the grader's numbering
  assert.equal(questionSentence(graded, 'q1', { count: 1 }), 'Question 1: right. Grammar proves nothing.')
  assert.equal(questionSentence({ ...graded, perQuestion: [{ qid: 'q1', sentence: 'Question 1: not quite.' }] }, 'q1', { count: 3, group: { index: 1, of: 3 } }), 'Question 1: not quite.')
  assert.equal(questionSentence({ state: 'open' }, 'q1', { count: 1, group: { index: 1, of: 3 } }), '')
  assert.match(app('imports/ui/components/learn/CheckBar.jsx'), /questionSentence\(attempt, qid, \{ count, group, practice \}\)/)
})

test('Next opens the moment the server answers: the host has the gate before the presenter asks isMet', async () => {
  // the presenter asks isMet as soon as setGate redraws Next; a host that keeps the gate only in React state (written on
  // the next render) leaves Next drawn locked after a right answer (the r2-fix walk: stuck at the first spectrum)
  const board = BOARDS.find((b) => b.kind === 'spectrum' && !b.role)
  const deck = { version: 5, steps: [{ id: 's', box: { x: 0, y: 0, width: 100, height: 100 }, lit: 'all', gate: { component: board.id, need: 'answered' } }, { id: 'after', box: { x: 200, y: 0, width: 100, height: 100 }, lit: 'all' }] }
  const drawnNext = (stage) => stage.player.host?.querySelector?.('[data-learn-next]')?.getAttribute('aria-disabled')
  for (const early of [false, true]) {
    let gates = {}
    const met = (step) => Boolean(gates[step.gate.component]?.answered)
    const s = await gateStage({ deck, boards: [{ id: board.id, model: board.model }], isMet: met, onAnswer: async () => true })
    await s.player.goTo(0, { instant: true })
    const gate = componentGate({ correct: null }, 'answered')
    if (early) gates = { ...gates, [board.id]: gate }
    s.player.setGate(board.id, gate)
    const next = s.next()
    if (!early) gates = { ...gates, [board.id]: gate }
    assert.equal(next, early ? 'false' : 'true', early ? 'kept first: Next is drawn open' : 'kept after: Next is drawn locked (the bug)')
    s.player.destroy()
  }
  const src = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(src, /const putGate = useCallback\(\(id, gate\) => \{\s*gatesRef\.current = \{ \.\.\.gatesRef\.current, \[id\]: gate \}\s*setGates\(\(had\) => \(\{ \.\.\.had, \[id\]: gate \}\)\)\s*presenter\.current\?\.setGate\?\.\(id, gate\)/)
  assert.equal((src.match(/presenter\.current\?\.setGate\?\./g) || []).length, 1, 'every answer reaches the presenter through putGate')
})

test('a standalone timeline is practice: checked, never "Submit to grade", and it says nothing of passing', () => {
  const lone = BOARDS.filter((b) => b.kind === 'timeline' && !b.role)
  assert.ok(lone.length >= 2, 'standalone timelines are on the live courses')
  for (const b of lone) assert.equal(practiceBoard(b), true, `${b.id}: practice`)
  // what counts stays graded: an era check's question of any kind, a check, a standalone estimate; an ungraded board is no practice
  for (const b of BOARDS.filter((x) => x.role === 'era-check' || x.role === 'check')) assert.equal(practiceBoard(b), false, `${b.id}: counts`)
  for (const b of BOARDS.filter((x) => x.kind === 'estimate' && !x.role)) assert.equal(practiceBoard(b), false, `${b.id}: a graded estimate`)
  for (const b of BOARDS.filter((x) => x.kind === 'spectrum' || x.kind === 'reflect' || x.kind === 'quick-poll')) assert.equal(practiceBoard(b), false, `${b.id}: not graded at all`)
  // a ranking, a tree or a flow on its own is practice as its own quiz says
  for (const b of BOARDS.filter((x) => x.model?.quiz?.mode === 'practice' && isGraded(x.model) && !x.role)) assert.equal(practiceBoard(b), true, b.id)
  assert.equal(checkStripWords({ count: 1, attempt: { state: 'open' }, left: [], practice: true }), `Practice · ${PRACTICE_WORDS.ready}`)
  assert.doesNotMatch(checkStripWords({ count: 1, attempt: { state: 'open' }, left: [], practice: true }), /Submit|grade/)
  assert.equal(checkStripWords({ count: 1, attempt: { state: 'submitted', scoreText: '4 of 6', correct: false }, practice: true }), 'Practice · Score 4 of 6')
  assert.equal(checkStripWords({ count: 1, attempt: { state: 'submitted', scoreText: '4 of 6', correct: false } }), 'Question 1 of 1 · Score 4 of 6 · Not passed yet: try again', 'a graded board still says so')
  // its button says Check and its hint says so too
  const bar = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(bar, /\{practice \? PRACTICE_WORDS\.button : 'Submit'\}/)
  assert.match(app('imports/ui/components/learn/useComponentTaking.js'), /practice \? PRACTICE_WORDS\.then : 'Then Submit\.'/)
  assert.equal(PRACTICE_WORDS.button, 'Check')
})

test('a ranking\'s class view: the class order reaches the reveal from learn.tally\'s answer, and too few rankings say when it shows', () => {
  const rank = BOARDS.find((b) => b.kind === 'rank' && !b.role)
  const items = rank.model.quiz.questions[0].cards
  // learn.tally's answer for a ranking, as enrollments.mjs tally returns it: the engine's Workshop.tally one level in
  const answer = (n, points) => ({ componentId: rank.id, show: 'after-answer', as: 'rank', tally: { as: 'rank', points, n }, total: n })
  const full = answer(4, Object.fromEntries(items.map((id, i) => [id, 10 - i])))
  assert.deepEqual(rankClassOf(full).order, items, 'the class order, most points first')
  assert.equal(rankClassOf(full).wait, '')
  assert.deepEqual(withTally(rank.model, full).tally.as, 'rank', 'and the board is handed the class tally')
  const few = rankClassOf(answer(1, {}))
  assert.deepEqual(few.order, [])
  assert.match(few.wait, /class order shows here once 3 people have ranked \(1 so far\)/)
  assert.deepEqual(rankClassOf({ componentId: 'p', counts: { a: 1 }, total: 1 }), { order: [], wait: '' }, 'a poll\'s counts say nothing of a ranking')
  const hook = app('imports/ui/components/learn/useComponentTaking.js')
  assert.match(hook, /const \{ order: classOrder, wait \} = rankClassOf\(counts\)\n\s*if \(answered && wait\) setSaid\(wait\)/)
  assert.doesNotMatch(hook, /classOrderOf\(counts\)/, 'never the class order read off the answer\'s top level, where it is not')
})

test('the finale says how far the learner really is: no "Course complete" before the badge, what is left, and a way there', () => {
  const compiled = compileCourse(AI_ENTRY.script, { path: AI_ENTRY.steps })
  const finale = compiled.tour.steps.find((s) => s.kind === 'finale')
  const nodes = new Map(compiled.slates.flatMap((slate) => slate.nodes.map((n) => [n.options?.id ?? n.id, n])))
  const path = AI_ENTRY.steps
  const required = path.filter((s) => s.required !== false)
  const doneIds = new Set(required.slice(0, Math.round(required.length * 0.61)).map((s) => s.stepId))
  const next = required.find((s) => !doneIds.has(s.stepId))
  const progress = { complete: false, percent: 61, next: next.stepId, steps: path.map((s) => ({ stepId: s.stepId, done: doneIds.has(s.stepId) })) }
  const fill = finaleFill({ stop: finale, progress, path, script: AI_ENTRY.script, title: 'AI from 2010 to 2026', noteId })
  const by = Object.fromEntries(fill.map((f) => [f.id.split('__').pop(), f.text]))
  for (const f of fill) assert.ok(nodes.has(f.id), `${f.id} is a note on the finale card`)
  assert.equal(nodes.get(noteId(finale.id, 'kicker')).text, 'Course complete', 'the slate itself says complete (it is everyone\'s)')
  assert.equal(by.kicker, '61% of the badge')
  assert.equal(by.claim, 'Go to what is left')
  assert.match(by.body, /^Still to do: \d+ (lesson|knowledge check)/)
  assert.ok(!fill.some((f) => /complete|passed the knowledge check/i.test(f.text)), 'nothing on the card says done')
  // the way there: the first stop of what is left, reachable from the claim press
  const to = finaleJump(compiled.tour, progress)
  assert.equal(compiled.tour.steps.find((s) => s.id === to)?.pathStepId ?? to, next.stepId)
  // done: the slate's own words come back
  const done = finaleFill({ stop: finale, progress: { ...progress, complete: true, percent: 100 }, path, script: AI_ENTRY.script, noteId })
  assert.equal(done.find((f) => f.id.endsWith('__kicker')).text, 'Course complete')
  assert.equal(done.find((f) => f.id.endsWith('__claim')).text, 'Claim your badge')
  assert.equal(finaleJump(compiled.tour, { complete: true }), null)
  // a headline the compiler wrote to say it was walked is the course's title until then
  const said = finaleFill({ stop: { id: 'finale', kind: 'finale' }, progress, script: { steps: [{ id: 'finale', kind: 'finale', headline: 'You walked the whole of Phishing', body: 'Pass the checks.' }] }, title: 'Phishing', noteId })
  assert.equal(said.find((f) => f.id.endsWith('__headline')).text, 'Phishing')
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /presenter\.current\?\.fill\?\.\(finaleFill\(\{ stop: step, progress: progressRef\.current/)
  assert.match(player, /const to = finaleJump\(tour, progressRef\.current\)/)
  // the claim box (CourseClaimSaid.jsx) is handed the player's goMap, and its Go there calls it with the stop it names
  assert.match(player, /<CourseClaimSaid said=\{claimSaid\}[^\n]*onGo=\{goMap\}/)
  assert.match(app('imports/ui/components/learn/CourseClaimSaid.jsx'), /said\.to && <Button onClick=\{\(\) => onGo\?\.\(said\.to\)\}/)
})

test('a guest who makes an account mid-course comes back to the same stop of the same course', () => {
  const back = courseSignupPath('ai-2010-2026', 'check-era-1~q2')
  assert.equal(back, '/signup?course=ai-2010-2026&step=check-era-1~q2')
  const query = new URLSearchParams(back.split('?')[1])
  assert.equal(loginDestination(query), '/library/ai-2010-2026/play?step=check-era-1~q2')
  assert.equal(signupReturn(query), '/library/ai-2010-2026/play?step=check-era-1~q2', 'the sign-up page goes back there once the account is made')
  // remembered across the sign-in page too (an address that already has an account signs in and comes back)
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  rememberLoginReturn(storage, '/library/ai-2010-2026/play?step=check-era-1~q2', 1000)
  assert.equal(recalledLoginReturn(storage, 2000), '/library/ai-2010-2026/play?step=check-era-1~q2')
  // the play page opens that stop
  const compiled = compileCourse(AI_ENTRY.script, { path: AI_ENTRY.steps })
  const stop = compiled.tour.steps.find((s) => /~q2$/.test(s.id))
  assert.equal(askedStart(compiled.tour, stop.id), stop.id)
  // nothing else rides along
  assert.equal(courseSignupPath('../evil', 'x'), '/signup')
  assert.equal(courseSignupPath('ai-2010-2026', 'a b'), '/signup?course=ai-2010-2026')
  assert.equal(loginDestination(new URLSearchParams('course=..%2Fevil&step=x')), '/')
  assert.equal(loginDestination(new URLSearchParams('course=ai-2010-2026&step=%3Cscript%3E')), '/library/ai-2010-2026/play')
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  // the claim box's Make a free account goes to courseSignupPath for this course and this stop
  assert.match(player, /signupHref=\{claimSaid\?\.signup \? courseSignupPath\(state\.item\.slug, stop\?\.id\) : ''\}/)
  const claim = app('imports/ui/components/learn/CourseClaimSaid.jsx')
  assert.match(claim, /said\.signup && <Button href=\{signupHref\}/)
  assert.doesNotMatch(player, /href="\/signup"/)
  assert.doesNotMatch(claim, /href="\/signup"/)
})

// TEST walk r3 (2026-12-04), the course slates walked to a badge on TEST: what a learner still met, each fixed here and
// held by a test that failed before the fix.
//   (a) a check group's strip named the wrong question ("Question 2 of 4 · Answer question 1")
//   (1) a moment needed ~18 s on screen to count, and the bar and the finale disagreed about what was left
//   (2) a gated stop showed Next open while the camera flew to it, then locked
//   (3) the AI course asked "Anthropic is founded" on a timeline one stop before it taught it
//   (4) the AI Act ranking asked about risk, its board said "most important first"
//   (5) a practice stop said "then Submit" over a button called Check
//   (6) a check group passed on a retry, its board still said "Not passed yet"
//   (7) "1 moments" on a course page
//   (8) reaching a board by keyboard took 66 Tabs (every note and link of the slate was tabbable)
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import * as componentTaking from '../web/app/imports/api/common/learn/component-taking.mjs'
import * as checkTaking from '../web/app/imports/api/common/learn/check-taking.mjs'
import * as coursePlay from '../web/app/imports/api/common/learn/course-play.mjs'
import * as courseBar from '../web/app/imports/api/common/learn/course-bar.mjs'
import * as courseModel from '../web/app/imports/api/common/learn/course-model.mjs'
import { validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { seededLibraryCourses, WALKED_LIBRARY_VERSIONS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import * as courseCounts from '../web/app/imports/ui/components/learn/coursePage/courseCounts.mjs'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { coursePackContent, compiledCourse, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import * as enrollmentsModule from '../web/app/server/learn/enrollments.mjs'
import { AI_2010_2026_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { libraryCollection } from './library-test-stores.mjs'

// namespace imports: a name missing before the fix is undefined in its own test only, so each test fails for its own item
const { checkStripWords, firstHint, PRACTICE_WORDS, questionHint, submitWord, checkQuestions } = checkTaking
const { leftWords, practiceBoard, regroupComponents, stepsLeft, stopsLeft, stopPathSteps } = coursePlay
const { barArrow, barTabStop, courseBarModel } = courseBar
const { MOMENT_READ_SECONDS, READ_DWELL_SECONDS } = courseModel
const { plural } = courseCounts
const { courseKey, createEnrollments, DWELL_MS } = enrollmentsModule

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const entryOf = (env, slug) => seededLibraryCourses(env).find((e) => e.slug === slug)
const AI_TEST = entryOf('test', 'ai-2010-2026')
const SEC_TEST = entryOf('test', 'security-awareness')
const wait = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms))

// ---- (a) the strip names the question shown --------------------------------------------------------------------------

test('(a) a check group board says its own question is left to answer: "Question 2 of 4 · Answer question 2"', () => {
  const open = { state: 'open', placements: [] }
  // a board of one question (count 1) in a check group of four, at its second question: its own question is left
  assert.equal(checkStripWords({ index: 0, count: 1, attempt: open, left: [1], group: { index: 1, of: 4 } }), 'Question 2 of 4 · Answer question 2')
  assert.equal(checkStripWords({ index: 0, count: 1, attempt: open, left: [1], group: { index: 3, of: 4 } }), 'Question 4 of 4 · Answer question 4')
  assert.equal(checkStripWords({ index: 0, count: 1, attempt: open, left: [], group: { index: 1, of: 4 } }), 'Question 2 of 4 · Submit your answer')
  assert.equal(checkStripWords({ index: 0, count: 1, attempt: open, left: [], group: { index: 3, of: 4 } }), 'Question 4 of 4 · Submit to grade', 'only the last one is graded')
  // a board of several questions numbers its own, as before
  assert.equal(checkStripWords({ index: 0, count: 4, attempt: open, left: [2, 3] }), 'Question 1 of 4 · Answer questions 2–3')
  // the real era check groups: every board's strip names the question its card names, never question 1 after it
  const compiled = compiledCourse(AI_TEST)
  let seen = 0
  for (const slate of compiled.slates) {
    for (const board of slate.boards || []) {
      if (!board.group || !(board.group.of > 1) || !checkQuestions(board.model)?.length) continue
      seen += 1
      const words = checkStripWords({ index: 0, count: checkQuestions(board.model).length, attempt: open, left: [1], group: board.group })
      assert.match(words, new RegExp(`^Question ${board.group.index + 1} of ${board.group.of} · Answer question ${board.group.index + 1}$`), `${board.id}: ${words}`)
    }
  }
  assert.ok(seen >= 6, `group boards checked: ${seen}`)
})

// ---- (1) a moment counts after a short read; the bar and the finale say one thing ----------------------------------

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async () => ({ deletedCount: 0 })
  return c
}
async function world() {
  let clock = Date.parse('2026-12-04T12:00:00Z')
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses: [AI_2010_2026_CLASSIC] })
  const progress = createLearnProgress({ collection: store(), now })
  const attempts = createLearnAttempts({ collection: store(), now })
  const svc = createEnrollments({
    enrollments: store(), responses: store(), items, versions, secrets, progress, attempts, certificates: { async certify() { return { certificate: null, issued: false } } }, buildStore: store(),
    grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async () => false, now, appOrigin: () => 'https://app.test',
  })
  return { svc, progress, tick: (ms) => { clock += ms } }
}
const ITEM = 'builtin-course-ai-2010-2026'

test('(1) a moment is read after a short, reasonable time: reached and read for MOMENT_READ_SECONDS, staying or moving on', async () => {
  assert.ok(MOMENT_READ_SECONDS >= 4 && MOMENT_READ_SECONDS <= 8, `a moment reads in ${MOMENT_READ_SECONDS} s`)
  assert.equal(DWELL_MS, (MOMENT_READ_SECONDS - 1) * 1000)
  assert.equal(READ_DWELL_SECONDS, 20, 'a project course keeps its own rule')
  const w = await world()
  const ann = { kind: 'person', userId: 'ann' }
  const s = await w.svc.enroll(ann, { itemId: ITEM })
  const [first, second, third] = s.script.steps.filter((x) => x.kind === 'exhibit')
  const key = { userId: 'ann', guestId: null, key: 'user:ann' }
  // read for MOMENT_READ_SECONDS, then moved on: the lesson counts
  await w.svc.step(ann, { itemId: ITEM, stepId: first.id })
  w.tick(MOMENT_READ_SECONDS * 1000)
  await w.svc.step(ann, { itemId: ITEM, stepId: second.id })
  let facts = (await w.progress.get(courseKey(ITEM), key)).steps
  assert.ok(facts[first.pathStepId]?.dwellAt, 'read and moved on: counted')
  // stayed to read (the player tells the server once more just after MOMENT_READ_SECONDS): counted without moving on
  w.tick(MOMENT_READ_SECONDS * 1000 + 250)
  await w.svc.step(ann, { itemId: ITEM, stepId: second.id, event: 'stay' })
  facts = (await w.progress.get(courseKey(ITEM), key)).steps
  assert.ok(facts[second.pathStepId]?.dwellAt, 'stayed to read: counted')
  // a glance is not reading
  await w.svc.step(ann, { itemId: ITEM, stepId: third.id })
  w.tick(2_000)
  await w.svc.step(ann, { itemId: ITEM, stepId: first.id })
  facts = (await w.progress.get(courseKey(ITEM), key)).steps
  assert.ok(!facts[third.pathStepId]?.dwellAt, 'two seconds: not read')
})

test('(1) the player tells the server again just after MOMENT_READ_SECONDS on a stop, so a learner who stays is counted then', () => {
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /MOMENT_READ_SECONDS \* 1000 \+ 250/)
  assert.match(player, /save\(courseRef\.current\.index, \{ stay: true \}\)/)
  assert.match(player, /landed\(event\.step\); readSoon\.current\(\)/)
})

test('(1) the finale\'s "Still to do" and the bar\'s unfinished stops come from one answer and agree exactly', () => {
  const compiled = compiledCourse(AI_TEST)
  const tour = compiled.tour
  const script = AI_TEST.script
  const path = coursePackContent(AI_TEST).content.course.path
  // a learner who walked every stop but read only some lessons and passed one check
  const lessons = path.filter((p) => p.kind === 'read')
  const doneIds = new Set([...lessons.slice(0, lessons.length - 10).map((p) => p.stepId), path.find((p) => p.kind === 'check').stepId])
  const progress = { steps: path.map((p) => ({ stepId: p.stepId, done: doneIds.has(p.stepId) })), percent: 57, complete: false }
  const left = stopsLeft({ tour, script, progress, path })
  const steps = stepsLeft(progress, path)
  assert.equal(left.count, steps.length)
  const finale = tour.steps.length - 1
  const bar = courseBarModel({ tour, index: finale, reached: finale, visited: tour.steps.map((s) => s.id), percent: 57, left })
  // every stop of a step still to do is unfinished on the bar; every other passed stop is done
  const stopToStep = stopPathSteps(tour, script)
  const todo = bar.segments.filter((s) => s.state === 'todo')
  const todoSteps = new Set(todo.map((s) => stopToStep.get(s.id)))
  assert.deepEqual([...todoSteps].sort(), steps.map((s) => s.stepId).filter((id) => [...stopToStep.values()].includes(id)).sort(), 'the bar marks exactly the steps still to do')
  assert.equal(bar.left, steps.length, 'the bar counts what the finale counts')
  // what a learner counts by eye: one unfinished mark per step the finale names (a lesson over several stops, an era
  // check of four questions: one mark each), never one per stop (the walk counted 49 marks under "16 still to do")
  assert.equal(todo.length, steps.length, `${todo.length} unfinished marks on the bar, ${steps.length} steps still to do`)
  assert.equal(new Set(todo.map((s) => stopToStep.get(s.id))).size, todo.length, 'one mark per step')
  // a lesson's mark is its moment (its exhibit), not a question asked before it or its video
  const kindOf = new Map(script.steps.map((s) => [s.id, s.kind]))
  for (const s of todo) if (lessons.some((p) => p.stepId === stopToStep.get(s.id))) assert.equal(kindOf.get(s.id), 'exhibit', `${s.id} marks a lesson`)
  for (const s of bar.segments) if (s.state === 'done') assert.ok(!left.stops.has(s.id), `${s.id}: done on the bar, not still to do`)
  // the finale's words count the same steps
  const said = leftWords(progress, path)
  const counted = [...said.matchAll(/(\d+) /g)].reduce((sum, m) => sum + Number(m[1]), 0)
  assert.equal(counted, steps.length, said)
  assert.match(said, /10 lessons/)
  // and the player feeds the bar that answer, and refills the finale when progress comes back
  const player = app('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /stopsLeft\(\{ tour, script, progress, path: state\.course\?\.path \}\)/)
  assert.match(player, /left, onSave: save, onClose/)
  assert.match(player, /if \(stop\?\.kind !== 'finale' \|\| recalling \|\| !mounted\) return\n\s+presenter\.current\?\.fill\?\.\(finaleFill\(\{ stop, progress,/)
  assert.match(app('imports/ui/components/learn/useCourseBar.jsx'), /progress, left \}\)/)
  // a lesson read later lights its stops: nothing is still to do once every step is done
  const all = { steps: path.map((p) => ({ stepId: p.stepId, done: true })), percent: 100, complete: true }
  const lit = courseBarModel({ tour, index: finale, reached: finale, visited: tour.steps.map((s) => s.id), left: stopsLeft({ tour, script, progress: all, path }) })
  assert.equal(lit.segments.filter((s) => s.state === 'todo').length, 0)
})

test('(1) the bar is one Tab stop: the arrow keys move along its reachable segments', () => {
  const segments = [0, 1, 2, 3, 4].map((i) => ({ index: i, reachable: i !== 2 && i < 4 }))
  assert.equal(barTabStop(segments, 2), 1, 'the reachable segment nearest the current stop, the one before it first')
  assert.equal(barArrow(segments, 1, 1), 3)
  assert.equal(barArrow(segments, 3, 1), 0)
  assert.equal(barArrow(segments, 0, -1), 3)
  assert.equal(barTabStop([{ index: 0, reachable: false }], 0), -1)
  const bar = app('imports/ui/components/learn/CourseBar.jsx')
  assert.match(bar, /tabIndex=\{s\.index === bar\.tabStop \? 0 : -1\}/)
  assert.match(bar, /onKeyDown=\{onTrackKey\}/)
})

// ---- the presenter on a jsdom page (as learn-mode.test.mjs): (2) Next on the way to a gated stop, (8) Tab reach ------

const COURSE = forClient(compileCourse(AI_TEST.script, { path: AI_TEST.steps }))
const SLATE = COURSE.slates[0]
const TOUR = { ...COURSE.tour, steps: COURSE.tour.steps.filter((s) => s.slate === SLATE.key) }
// the first gate that holds Next (an ungraded stance asks but never holds: its gate is soft, course-compile.mjs SOFT_KINDS)
const firstGate = TOUR.steps.findIndex((s) => s.gate && !s.gate.soft)
const nextGate = TOUR.steps.findIndex((s, i) => i > firstGate + 1 && s.gate)

async function stage({ nodes = [], isMet = null } = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const doc = win.document
  const host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null }, loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect() { return true }, destroy() {},
  }
  slate.camera = new Camera(slate)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: slate }) } }
  const ns = 'http://www.w3.org/2000/svg'
  const attach = (_slate, model, opts) => {
    const canvas = doc.querySelector('.sbp-canvas')
    let svg = canvas.querySelector('svg')
    if (!svg) { svg = doc.createElementNS(ns, 'svg'); canvas.appendChild(svg) }
    for (const card of model.cards || []) {
      const g = doc.createElementNS(ns, 'g')
      g.setAttribute('data-node-id', `${opts.scope}:card-${card.id}`)
      g.setAttribute('tabindex', '0')
      svg.appendChild(g)
    }
    return { model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() { return true }, destroy() {} }
  }
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: {}, nodes }, deck: TOUR, reduced: false, name: SLATE.title, mode: 'learn',
    learn: { boards: SLATE.boards, attach, onAnswer: async () => true, ...(isMet && { isMet }) },
  })
  const svg = () => host.querySelector('.sbp-canvas svg')
  const add = (id, { child = false, role = 'button' } = {}) => {
    const g = doc.createElementNS(ns, 'g')
    g.setAttribute('data-node-id', id)
    g.setAttribute('tabindex', '0')
    g.setAttribute('role', role)
    svg().appendChild(g)
    if (!child) return g
    const link = doc.createElementNS(ns, 'g')
    link.setAttribute('role', 'link')
    link.setAttribute('tabindex', '0')
    g.appendChild(link)
    return link
  }
  return { host, player, add, svg, next: () => host.querySelector('[data-learn-next]'), win }
}

test('(2) a gated stop starts with Next held from the moment the move to it starts: never open while the camera flies there', async () => {
  // the host's gates as the server has them: nothing answered yet
  const s = await stage({ isMet: () => false })
  await s.player.goTo(firstGate - 1, { instant: true })
  assert.equal(TOUR.steps[firstGate - 1].gate, undefined, 'the stop before the gate has no gate')
  assert.equal(s.next().getAttribute('aria-disabled'), 'false', 'Next is open on an ungated stop')
  const flight = s.player.goTo(firstGate)
  // in flight to the gated stop: held at once, and it says why
  assert.equal(s.next().getAttribute('aria-disabled'), 'true', 'held while flying to a gated stop')
  assert.equal(s.next().textContent, 'Answer to continue')
  await flight
  assert.equal(s.next().getAttribute('aria-disabled'), 'true', 'still held once landed')
  assert.match(app('imports/ui/components/presentations/livePresenter.mjs'), /\/\/ Next says what the stop it flies to says, before it lands \(a gated stop starts held\)\n\s+nextFor\(index\)/)
})

test('(8) in learn mode only the current stop is in the tab order: its board, its own links; the rest leave it and come back', async () => {
  const gateStop = TOUR.steps[firstGate]
  // a source card's link inside the gated stop's box, and one far away on another stop
  const box = gateStop.box
  const nodes = [
    { options: { id: 'here__src1__card', xPos: box.x + 10, yPos: box.y + 10, width: 40, height: 40 } },
    { options: { id: 'far__src1__card', xPos: box.x + box.width + 5000, yPos: box.y, width: 40, height: 40 } },
  ]
  const s = await stage({ nodes })
  await s.player.goTo(firstGate, { instant: true })
  const hereLink = s.add('here__src1__card', { child: true })
  const farLink = s.add('far__src1__card', { child: true })
  const art = s.add('art-note')
  const lane = s.svg().ownerDocument.createElementNS('http://www.w3.org/2000/svg', 'path')
  lane.setAttribute('data-board-link', 'slot-x>slot-y')
  lane.setAttribute('tabindex', '0')
  s.svg().appendChild(lane)
  await wait(0)
  assert.equal(hereLink.getAttribute('tabindex'), '0', 'a link the current stop holds stays in reach')
  assert.equal(farLink.getAttribute('tabindex'), '-1', 'a link on another stop leaves the tab order')
  assert.equal(art.getAttribute('tabindex'), '-1', 'a note of the slate\'s art leaves the tab order')
  assert.equal(lane.getAttribute('tabindex'), '-1', 'another board\'s link leaves the tab order')
  // the engine draws a note again (its tabindex put back): the order is put back too
  farLink.setAttribute('tabindex', '0')
  await wait(0)
  assert.equal(farLink.getAttribute('tabindex'), '-1')
  // the current board's chips are in reach; another stop's board's are not; going back gives them back their tabindex
  const scopeOf = (stop) => `${SLATE.boards.find((b) => b.id === stop.gate.component).scope}:`
  const chips = (stop) => [...s.host.querySelectorAll('g[data-node-id]')].filter((g) => g.getAttribute('data-node-id').startsWith(scopeOf(stop)))
  assert.ok(chips(gateStop).length && chips(gateStop).every((g) => g.getAttribute('tabindex') === '0'))
  await s.player.goTo(nextGate, { instant: true })
  assert.ok(chips(gateStop).every((g) => g.getAttribute('tabindex') === '-1'), 'the board it left is out of reach')
  await s.player.goTo(firstGate, { instant: true })
  assert.ok(chips(gateStop).every((g) => g.getAttribute('tabindex') === '0'), 'back on its stop, its chips are in reach again')
  // the player's chrome is never touched
  assert.equal(s.next().hasAttribute('tabindex'), false)
})

// ---- (3) nothing is asked before it is taught -------------------------------------------------------------------------

/** Every fact a step asks (a graded recall: a timeline's chips, a flow's pieces, a tree, a check, an era check). */
function askBeforeTeach(entry) {
  const steps = entry.script.steps
  const owner = new Map()
  for (const p of entry.steps) for (const f of p.facts || []) owner.set(f.id, p.stepId)
  const checks = new Map(entry.steps.filter((p) => p.kind === 'check').map((p) => [p.stepId, p]))
  const teach = (fid) => steps.findIndex((s) => ['exhibit', 'artifact', 'video'].includes(s.kind) && s.pathStepId === owner.get(fid))
  const asks = (s) => {
    if (s.kind === 'timeline') return s.chips.map((c) => c.factId)
    if (s.kind === 'pipeline') return [...s.pieces.map((p) => p.factId), s.factId]
    if (s.kind === 'tree') return [...(s.cards || []).map((c) => c.factId), ...(s.parents || []).map((c) => c.factId), s.factId]
    if (s.kind === 'check') return [s.factId]
    if (s.kind === 'eraCheck') return (checks.get(s.pathStepId)?.questions || []).map((q) => q.factId)
    if (s.kind === 'rank' && s.answer) return [s.factId]
    return []
  }
  const bad = []
  let asked = 0
  steps.forEach((s, i) => {
    for (const f of asks(s).filter(Boolean)) {
      asked += 1
      const t = teach(f)
      if (!(t >= 0 && t < i)) bad.push(`${s.id} asks ${f} (taught at ${steps[t]?.id ?? 'nowhere'})`)
    }
  })
  return { bad, asked }
}

test('(3) both courses teach every fact before any step asks it (a guess-then-see estimate or prediction is not asking)', () => {
  for (const entry of [AI_TEST, SEC_TEST]) {
    const { bad, asked } = askBeforeTeach(entry)
    assert.deepEqual(bad, [], entry.slug)
    assert.ok(asked >= 10, `${entry.slug}: facts asked ${asked}`)
  }
  const ids = AI_TEST.script.steps.map((s) => s.id)
  assert.ok(ids.indexOf('q-timeline-era-2') > ids.indexOf('x-anthropic'), 'era 2\'s timeline comes after "Anthropic is founded" is taught')
  assert.equal(AI_TEST.script.steps.find((s) => s.id === 'q-timeline-era-2').pathStepId, 'anthropic')
  assert.deepEqual(validateScript(AI_TEST.script, coursePackContent(AI_TEST).content.course).problems, [])
  // production seeds the newest, the versions TEST serves (owner-authorized PROD course flip, 2026-12-06; until then
  // production kept the walked versions)
  for (const entry of seededLibraryCourses('prod')) {
    assert.equal(entry, entryOf('test', entry.slug), entry.slug)
    assert.ok(!Object.values(WALKED_LIBRARY_VERSIONS).includes(entry), entry.slug)
  }
})

// ---- (4) a ranking's board says the question's direction ------------------------------------------------------------

test('(4) a ranking\'s board says what comes first in the question\'s words: the AI Act ranking says "highest risk first"', () => {
  const boards = (entry) => compiledCourse(entry).slates.flatMap((s) => s.boards || [])
  const act = boards(AI_TEST).find((b) => /q-rank-ai-act/.test(b.id))
  assert.ok(act, 'the AI Act ranking')
  assert.match(act.model.title, /highest risk first/)
  assert.doesNotMatch(act.model.title, /most important/)
  // every ranking of opinion in both courses: "most important first" only where the question asks what matters most
  for (const entry of [AI_TEST, SEC_TEST]) {
    for (const step of entry.script.steps.filter((s) => s.kind === 'rank' && s.answer === undefined)) {
      const board = boards(entry).find((b) => b.id.startsWith(step.id))
      assert.ok(board, step.id)
      if (/most important|important/i.test(step.prompt)) continue
      assert.doesNotMatch(board.model.title, /most important first/, `${step.id}: "${board.model.title}" for "${step.prompt}"`)
    }
  }
  // a direction is a short phrase, checked like the rest of the script
  const long = structuredClone(AI_TEST.script)
  long.steps.find((s) => s.id === 'q-rank-ai-act').direction = 'x'.repeat(41)
  assert.ok(validateScript(long, coursePackContent(AI_TEST).content.course).problems.some((p) => p.code === 'direction'))
})

// ---- (5) the words name the button ----------------------------------------------------------------------------------

test('(5) a practice stop\'s instructions say Check, as its button does; a graded one says Submit', () => {
  const compiled = compiledCourse(AI_TEST)
  const predict = compiled.slates.flatMap((s) => s.boards || []).find((b) => /q-predict-alphago/.test(b.id))
  assert.ok(predict && practiceBoard(predict), 'the predict stop is practice')
  assert.equal(PRACTICE_WORDS.button, 'Check')
  const qid = checkQuestions(predict.model)[0].qid
  assert.equal(questionHint(predict.model, qid, { count: 1, last: true, practice: true }), 'Drag the answer chip into the column you choose, then Check.')
  assert.equal(questionHint(predict.model, qid, { count: 1, last: true }), 'Drag the answer chip into the column you choose, then Submit.')
  assert.equal(firstHint(true), 'Drag each answer chip into the column you choose, then Check.')
  assert.equal(submitWord(true), 'Check')
  assert.equal(submitWord(false), 'Submit')
  const bar = app('imports/ui/components/learn/CheckBar.jsx')
  assert.match(bar, /questionHint\(board, qid, \{ count, last, practice \}\)/)
  assert.match(bar, /firstHint\(practice\)/)
  assert.doesNotMatch(bar, /then Submit\./)
  assert.match(app('imports/ui/components/learn/useComponentTaking.js'), /first, then \$\{submitWord\(practice\)\}\./)
})

// ---- (6) a group passed on a retry: every board of it says so -------------------------------------------------------

test('(6) once a check group is graded, every board of it says what the group says (no "Not passed yet" after a pass)', () => {
  const compiled = compiledCourse(AI_TEST)
  const tour = compiled.tour
  const stops = tour.steps.filter((s) => /^c-check-era-2(~q\d+)?$/.test(s.id))
  assert.equal(stops.length, 4)
  const ids = stops.map((s) => s.gate?.component || s.boards?.[0])
  // answered while the group was failing (question 4 right, but the group not passed), then question 2 answered again
  const before = Object.fromEntries(ids.map((id, i) => [id, { score: i === 1 ? 0 : 1, max: 1, correct: false, group: { checkStepId: 'c-check-era-2', passed: false } }]))
  before.other = { correct: false }
  const group = { checkStepId: 'c-check-era-2', complete: true, passed: true, score: 4, max: 4, percent: 100, answered: 4, of: 4 }
  const after = regroupComponents(before, tour, group)
  for (const id of ids) {
    assert.equal(after[id].correct, true, `${id} says the group passed`)
    assert.equal(after[id].group.passed, true)
    const board = compiled.slates.flatMap((slate) => slate.boards || []).find((b) => b.id === id)
    assert.deepEqual(componentTaking.courseAttempt(id, board.model, after[id]).group, after[id].group, 'the group comes with its answer, after a reload too')
    assert.equal(componentTaking.courseAttempt(id, board.model, before[id]).group, undefined, 'and never before it is passed')
    assert.equal(checkStripWords({ index: 0, count: 1, attempt: { state: 'submitted', scoreText: '1 of 1', correct: after[id].correct, group: after[id].group }, group: { index: 3, of: 4 } }), 'Question 4 of 4 · Score 100% · Passed', 'the score of all four, never of this one board')
  }
  assert.equal(after.other.correct, false, 'another component is left as it was')
  assert.equal(regroupComponents(before, tour, { ...group, complete: false }), before, 'a group not yet whole changes nothing')
  assert.match(app('imports/ui/components/learn/CourseSlatePlayer.jsx'), /if \(result\.group\?\.complete\) setComponents\(\(had\) => regroupComponents\(had, tour, result\.group\)\)/)
})

// ---- (7) one moment, two moments ------------------------------------------------------------------------------------

test('(7) counts agree with their nouns: "1 moment", never "1 moments" (and the same pattern elsewhere)', () => {
  assert.equal(plural(1, 'moment'), '1 moment')
  assert.equal(plural(3, 'moment'), '3 moments')
  const stage = app('imports/ui/components/learn/coursePage/CourseOverviewStage.jsx')
  assert.doesNotMatch(stage, /\} moments`/)
  assert.match(stage, /plural\(chapters\.find\(\(c\) => c\.band === era\.id\)\.moments\.length, 'moment'\)/)
  // the same shape anywhere a count can be one: a count then a plural noun, with no one-or-many choice
  const files = ['imports/api/common/learn/course-quality.mjs', 'imports/ui/pages/LibraryItem.jsx', 'imports/ui/pages/Classes.jsx', 'imports/ui/components/learn/coursePage/CourseOverviewStage.jsx']
  const shape = /\$\{[^}]*(?:length|counts\?\.\w+ \?\? 0)\} (?:moments|steps|exhibits|sections|classes|people)\b/
  for (const f of files) assert.doesNotMatch(app(f), shape, f)
  // the LTI class page's member count ("1 people in the class list here")
  const lti = app('imports/ui/lti/lti.jsx')
  assert.doesNotMatch(lti, /\$\{data\.members\} people/)
  assert.match(lti, /\$\{data\.members === 1 \? 'person' : 'people'\}/)
})

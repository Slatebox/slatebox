// Every badge check question holds Next until it is answered (r7 TEST walk 2026-12-14). A check group's questions
// before its last carried their board in `boards`, not a gate (course-compile.mjs groupCell), so on ai-literacy-at-work's
// quick run Next was lit on questions 1 and 2 of the badge check and a learner walked past them unanswered to question 3
// (which held for the group's pass). course-play.mjs heldQuestions gives each of them a gate of its own (`answered`),
// in the full course and the quick run, a course published before included (the tour is played as it was stored). The
// soft first screen (a stance: soft gate) and every other stop (ungraded opinion screens among them) are as they were.
// The server never awards the badge with a question unanswered (learn-round2-answers.test.mjs: the group is graded
// only once every board has this attempt's answer).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { gateOpen, nextMove } from '../web/app/imports/ui/components/presentations/learnMode.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { componentGate, gatesOf, heldQuestions } from '../web/app/imports/api/common/learn/course-play.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { barLimit } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms))
const groupOf = (stop) => String(stop?.id ?? '').replace(/~q\d+$/, '')
/** The stops of each badge check group in a tour: { [group]: [stop, …] } (its last carries the group's gate). */
function groups(tour) {
  const ids = new Set(tour.steps.map((s) => s.gate?.group).filter(Boolean))
  const out = {}
  for (const stop of tour.steps) if (ids.has(groupOf(stop))) (out[groupOf(stop)] ||= []).push(stop)
  return out
}
/** The tour as the player plays it: the quick run's stops (or the course's), every question held, the warm-up first. */
function played(entry, quick) {
  const tour = forClient(compileCourse(entry.script, { path: entry.steps })).tour
  const held = heldQuestions(tour)
  const run = quick ? quickTour(held, entry.script) : null
  return { stored: tour, tour: run || !quick ? openingFirst(run || held, { from: run ? held : null }) : null }
}

test('every badge check question holds Next until answered, in every library course\'s full course and quick run', () => {
  let questions = 0
  for (const entry of LIBRARY_COURSES) {
    for (const quick of [false, true]) {
      const { tour } = played(entry, quick)
      if (!tour) continue
      const own = groups(tour)
      for (const [group, stops] of Object.entries(own)) {
        assert.ok(stops.length >= 1)
        for (const [i, stop] of stops.entries()) {
          const last = i === stops.length - 1
          assert.ok(stop.gate?.component, `${entry.slug}${quick ? ' quick' : ''} ${stop.id}: question ${i + 1} of ${stops.length} has a gate`)
          assert.notEqual(stop.gate.soft, true, `${stop.id}: never soft`)
          const index = tour.steps.indexOf(stop)
          // unanswered: Next holds at the question's rest (a press there is refused), at any pace
          assert.equal(gateOpen(stop, index, { state: new Map() }), false, `${entry.slug} ${stop.id}: held unanswered`)
          assert.deepEqual(nextMove({ index, count: tour.steps.length, open: false }), { kind: 'blocked', why: 'gate' })
          if (!last) {
            assert.deepEqual(stop.gate, { component: stop.boards[0], need: 'answered', question: group })
            // answered (a badge check board is right or wrong only once the group is graded): Next goes on
            assert.equal(gateOpen(stop, index, { state: new Map([[stop.gate.component, componentGate({ correct: null }, 'answered')]]) }), true)
            questions += 1
          } else {
            assert.equal(stop.gate.group, group, 'the group\'s own gate is on its last question, as it was')
          }
        }
      }
    }
  }
  assert.ok(questions > 100, `${questions} questions held before their group's last`)
})

test('nothing else changes: the soft first screen, opinion screens and every other stop keep their gate (or none)', () => {
  for (const entry of LIBRARY_COURSES) {
    const tour = forClient(compileCourse(entry.script, { path: entry.steps })).tour
    const held = heldQuestions(tour)
    const members = new Set(Object.values(groups(tour)).flat().map((s) => s.id))
    for (const [i, stop] of tour.steps.entries()) {
      if (members.has(stop.id) && !stop.gate) continue
      assert.equal(held.steps[i], stop, `${entry.slug} ${stop.id}: the same stop`)
    }
    // the course's (and quick run's) first screen still lets the learner on unanswered
    for (const quick of [false, true]) {
      const { tour: run } = played(entry, quick)
      if (!run) continue
      assert.equal(gateOpen(run.steps[0], 0, { state: new Map() }), true, `${entry.slug}${quick ? ' quick' : ''}: the first screen is soft`)
      // the same first screen as before (heldQuestions only adds gates to badge check questions)
      const before = quick ? openingFirst(quickTour(tour, entry.script), { from: tour }) : openingFirst(tour)
      assert.equal(run.steps[0].id, before.steps[0].id)
    }
    // an ungraded stance (soft) stays soft everywhere
    for (const stop of held.steps) if (stop.gate?.soft) assert.equal(gateOpen(stop, 0, { state: new Map() }), true)
  }
  // a tour with nothing to hold is the same object; a bad tour is passed through
  const plain = { steps: [{ id: 'a' }, { id: 'b', boards: ['x'] }] }
  assert.equal(heldQuestions(plain), plain)
  assert.equal(heldQuestions(null), null)
})

test('the course bar never moves past an unanswered question, and a fresh attempt holds every question again', () => {
  const entry = LIBRARY_COURSES.find((c) => c.slug === 'ai-literacy-at-work')
  const { tour } = played(entry, true)
  const [first] = Object.values(groups(tour))
  const at = tour.steps.indexOf(first[0])
  const gates = gatesOf(tour, {})
  const isMet = (stop) => {
    const g = gates[stop.gate.component] || {}
    return stop.gate.need === 'passed' ? Boolean(g.passed) : Boolean(g.answered || g.passed)
  }
  assert.equal(barLimit(tour, tour.steps.length - 1, isMet) <= at, true, 'the bar stops at the first unanswered question')
  // every question has a gate the player keeps (gatesOf), closed until answered
  for (const stop of first) assert.deepEqual(gates[stop.gate.component], { answered: false, passed: false })
  // the player reads the held tour (CourseSlatePlayer, CoursePreviewPlayer); a fresh attempt closes every question's
  // gate by its own need (nextAttempt: the need comes from the question's gate, now 'answered')
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const held = useMemo\(\(\) => heldQuestions\(state\.slates\.tour\), \[state\.slates\.tour\]\)/)
  assert.match(player, /quickTour\(held, state\.script\)/)
  assert.match(player, /openingFirst\(quickStops \|\| held, \{ from: quickStops \? held : null \}\)/)
  assert.match(player, /const need = tour\.steps\.find\(\(s\) => s\.gate\?\.component === id\)\?\.gate\?\.need \|\| 'passed'\n\s+putGate\(id, componentGate\(null, need\)\)/)
  assert.match(read('web/app/imports/ui/components/learn/builder/CoursePreviewPlayer.jsx'), /const tour = useMemo\(\(\) => heldQuestions\(course\.tour\), \[course\.tour\]\)/)
})

// ---- the presenter: a learner pressing Next at a person's pace -------------------------------------------------------

async function stage(tour, slate) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const win = dom.window
  const host = win.document.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440, configurable: true })
  Object.defineProperty(host, 'clientHeight', { value: 900, configurable: true })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const engine = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: () => null },
    loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect() { return true }, destroy() {},
  }
  engine.camera = new Camera(engine)
  const Slatebox = { slate: function Facade() { this.init = async () => ({ v2: engine }) } }
  const attach = (_slate, model, opts) => ({ model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse() { return true }, destroy() {}, update() {} })
  // the player's own rule (CourseSlatePlayer isMet): the learner's answers as the server has them
  const gates = gatesOf(tour, {})
  const isMet = (stop) => {
    const id = stop?.gate?.component
    if (!id || stop.gate.soft === true) return true
    const g = gates[id] || {}
    return stop.gate.need === 'passed' ? Boolean(g.passed) : Boolean(g.answered || g.passed)
  }
  const player = await mountLiveDeck({
    host, Slatebox, slateJSON: { options: { containerStyle: { backgroundColor: '#10231c' } }, nodes: [] }, deck: tour, name: 'course', mode: 'learn', reduced: true,
    learn: { boards: slate.boards, attach, onAnswer: async () => true, isMet },
  })
  const answer = (id, gate) => { gates[id] = gate; player.setGate(id, gate) }
  return { player, answer, next: host.querySelector('[data-learn-next]') }
}

for (const [slug, quick] of [['ai-literacy-at-work', true], ['ai-literacy-at-work', false], ['security-awareness', true]]) {
  test(`${slug}${quick ? ' quick run' : ''}: each badge check question holds Next until it is answered`, async () => {
    const entry = LIBRARY_COURSES.find((c) => c.slug === slug)
    const compiled = forClient(compileCourse(entry.script, { path: entry.steps }))
    const { tour: full } = played(entry, quick)
    const [stops] = Object.values(groups(full)).filter((g) => g.length > 1)
    assert.ok(stops, 'a badge check of more than one question')
    const slate = compiled.slates.find((s) => s.key === stops[0].slate)
    const tour = { ...full, steps: full.steps.filter((s) => s.slate === slate.key) }
    const s = await stage(tour, slate)
    const at = tour.steps.indexOf(stops[0])
    await s.player.goTo(at, { instant: true })
    for (const [i, stop] of stops.entries()) {
      const index = tour.steps.indexOf(stop)
      assert.equal(s.player.index(), index)
      // unanswered: Next reads held and a press (or two, at any pace) does not move
      assert.equal(s.next.getAttribute('aria-disabled'), 'true', `question ${i + 1} holds`)
      s.next.click()
      await wait(60)
      s.next.click()
      await wait(400)
      assert.equal(s.player.index(), index, `question ${i + 1}: Next did not move`)
      if (i < stops.length - 1) {
        // answered (the board says nothing of right or wrong yet): Next goes on to the next question
        s.answer(stop.gate.component, componentGate({ correct: null }, 'answered'))
        assert.equal(s.next.getAttribute('aria-disabled'), 'false')
        await s.player.next()
      } else {
        // the last question waits for the group's pass, as before
        s.answer(stop.gate.component, componentGate({ correct: null }, stop.gate.need))
        assert.equal(s.next.getAttribute('aria-disabled'), 'true', 'the last question holds until the group passes')
        s.answer(stop.gate.component, componentGate({ correct: true }, 'passed'))
        assert.equal(s.next.getAttribute('aria-disabled'), 'false')
      }
    }
    s.player.destroy()
  })
}

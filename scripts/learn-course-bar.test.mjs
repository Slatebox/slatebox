// The course bar (course-slate unit A6): the top line over a course slate. Its picture over the real compiled AI
// 2010-2026 tour (segments colored by era, the breadcrumb, which segments move and the gate limit), what a move and
// Close save (course-bar.mjs), the bar rendered (React to HTML), and in jsdom the hook driving a stand-in presenter:
// the presenter's onStep lights the bar, a reached segment moves the presenter, an unreached one is not a button,
// and Close saves the place before it leaves.
import assert from 'node:assert/strict'
import { none as noElement } from './dom-assert.mjs'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { ERA_PALETTES } from '../web/app/imports/api/common/learn/course-script.mjs'
import {
  STOP_WORDS, barCrumb, barLimit, canGo, canReturn, courseBarModel, courseSaver, nearestEarlier, savePoint, startState, stopEra, visit,
} from '../web/app/imports/api/common/learn/course-bar.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const read = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const SCRIPT = AI.script
const { tour } = forClient(compileCourse(SCRIPT, { path: AI.steps }))
const ERAS = SCRIPT.eras
const STEP_IDS = SCRIPT.steps.map((s) => s.id)
const at = (id) => tour.steps.findIndex((s) => s.id === id)
const TITLE = 'AI from 2010 to 2026'

const { default: CourseBar } = await import('../web/app/imports/ui/components/learn/CourseBar.jsx')
const { default: useCourseBar } = await import('../web/app/imports/ui/components/learn/useCourseBar.jsx')
const strip = (html) => html.replace(/<style[^>]*>[^<]*<\/style>/g, '')

// ---- the picture -------------------------------------------------------------------------------------------------

test('one segment per tour stop, each in its era\'s accent; the eras change color where the era frames start', () => {
  const bar = courseBarModel({ title: TITLE, eras: ERAS, tour, index: 0 })
  assert.equal(bar.segments.length, tour.steps.length)
  bar.segments.forEach((seg, i) => {
    const era = ERAS.find((e) => e.id === tour.steps[i].era) || ERAS.find((e) => e.id === 'opening')
    assert.equal(seg.color, era.palette.accent, `${seg.id} wears ${era.id}`)
    assert.equal(seg.era, era.id)
  })
  const colors = [...new Set(bar.segments.map((s) => s.color))]
  assert.equal(colors.length, ERAS.length, 'every era shows on the bar')
  for (const era of ['era-1', 'era-2', 'era-3']) {
    const first = bar.segments.findIndex((s) => s.era === era)
    assert.equal(bar.segments[first].id, `ch-${era}~frame`, `${era} starts at its frame`)
    assert.notEqual(bar.segments[first - 1].color, bar.segments[first].color)
  }
  // the compiler's own stops (the overview) wear the opening era; an unknown era falls back too
  assert.equal(stopEra(ERAS, { era: 'eras' }).id, 'opening')
  assert.equal(stopEra([], { era: 'x' }).palette, ERA_PALETTES.opening)
})

test('done, current, upcoming: what the old player\'s track showed', () => {
  const i = at('x-alexnet')
  const bar = courseBarModel({ title: TITLE, eras: ERAS, tour, index: i, reached: i, visited: tour.steps.slice(0, i).map((s) => s.id) })
  assert.equal(bar.segments[i].state, 'current')
  assert.ok(bar.segments.slice(0, i).every((s) => s.state === 'done'))
  assert.ok(bar.segments.slice(i + 1).every((s) => s.state === 'upcoming'))
  // a stop seen before (the learner went back) stays done
  const back = courseBarModel({ title: TITLE, eras: ERAS, tour, index: 2, reached: i, visited: tour.steps.slice(0, i + 1).map((s) => s.id) })
  assert.equal(back.segments[i].state, 'done')
  assert.equal(back.segments[i + 1].state, 'upcoming')
  assert.equal(bar.place, `Stop ${i + 1} of ${tour.steps.length}`)
  assert.match(bar.segments[i].label, new RegExp(`^Stop ${i + 1} of ${tour.steps.length}: Moment, `))
  for (const s of tour.steps) assert.ok(STOP_WORDS[s.kind], `${s.kind} has a word`)
})

test('the breadcrumb: the course, then the era (span and title) and the stop; the opening era and frames add nothing twice', () => {
  const ex = tour.steps[at('x-alexnet')]
  assert.deepEqual(barCrumb({ title: TITLE, eras: ERAS, stop: ex }), { course: TITLE, era: '2010 to 2016 · Deep learning takes off', stop: ex.title })
  assert.deepEqual(barCrumb({ title: TITLE, eras: ERAS, stop: tour.steps[0] }), { course: TITLE, era: '', stop: '' }, 'the overview is the course itself')
  assert.equal(barCrumb({ title: TITLE, eras: ERAS, stop: tour.steps[at('ch-era-2~frame')] }).stop, '', 'a frame is the era, not named again')
  assert.equal(barCrumb({ title: TITLE, eras: ERAS, stop: tour.steps[at('ch-era-2')] }).stop, '', 'the chapter titled as its era is not named twice')
  assert.equal(barCrumb({ title: TITLE, eras: ERAS, stop: tour.steps[at('q-start-rank')] }).era, '', 'the opening era reads as the course')
  const bar = courseBarModel({ title: TITLE, eras: ERAS, tour, index: at('x-transformer') })
  assert.equal(bar.accent, ERAS.find((e) => e.id === 'era-2').palette.accent, 'the bar wears the stop\'s era')
  assert.equal(bar.era, 'era-2')
})

// (2026-12-25: a percent beside a pass mark of 80% read as a grade not good enough, so the steps are counted)
test('"5 of 7 steps": the steps the server counts, never past the end; none until the server says', () => {
  const steps = (progress) => courseBarModel({ tour, eras: ERAS, progress }).steps
  assert.equal(steps({ done: 5, required: 7, percent: 71 }), '5 of 7 steps')
  assert.equal(steps({ done: 9, required: 7 }), '7 of 7 steps')
  assert.equal(steps({ done: 'x', required: 7 }), '0 of 7 steps')
  for (const none of [undefined, null, {}, { required: 0 }, { percent: 36 }]) assert.equal(steps(none), '')
})

// ---- where a segment can take you ----------------------------------------------------------------------------------

test('segments reach only visited stops: the furthest reached, never past an unmet gate; Back is never gated', () => {
  const poll = at('q-start-rank')
  const far = at('x-alexnet')
  assert.ok(tour.steps[poll].gate, 'the opening poll gates')
  const later = (stop) => at(stop.id) <= poll
  // reached far, every gate met: anything up to far
  assert.equal(barLimit(tour, far), far)
  assert.ok(canGo(tour, { index: 1, reached: far }, far))
  assert.ok(!canGo(tour, { index: 1, reached: far }, far + 1), 'never past the furthest reached')
  assert.ok(!canGo(tour, { index: far, reached: far }, far), 'the current stop is not a move')
  // the poll left unanswered: the bar stops at the poll itself
  const met = (stop) => !(stop.id === 'q-start-rank')
  assert.equal(barLimit(tour, far, met), poll)
  assert.ok(canGo(tour, { index: 0, reached: far, isMet: met }, poll), 'the gated stop itself can be visited')
  assert.ok(!canGo(tour, { index: 0, reached: far, isMet: met }, poll + 1))
  // already beyond an unmet gate (an older version, a resume): going back is always allowed
  assert.ok(canGo(tour, { index: far, reached: far, isMet: met }, poll + 2), 'back is never gated')
  assert.ok(!canGo(tour, { index: far, reached: far, isMet: met }, far + 1))
  assert.equal(barLimit(tour, at('x-deepmind'), later), at('x-deepmind'), 'unmet gates after the reached stop do not matter')
  // the model marks the same segments reachable
  const bar = courseBarModel({ tour, eras: ERAS, index: 0, reached: far, isMet: met })
  assert.deepEqual(bar.segments.filter((s) => s.reachable).map((s) => s.index), Array.from({ length: poll }, (_, k) => k + 1))
  assert.ok(!canGo(tour, { index: 0, reached: 5 }, -1) && !canGo(tour, { index: 0, reached: 5 }, 1.5) && !canGo(tour, { index: 0, reached: 999 }, tour.steps.length))
})

test('Back to the question: a stop already reached is always a way back, even past a gate the bar holds', () => {
  const poll = at('q-start-rank')
  const far = at('x-alexnet')
  const met = (stop) => !(stop.id === 'q-start-rank')
  // beyond an unmet gate (a resume, a closed badge-check group): Review flew back, the question is ahead of the limit
  assert.ok(!canGo(tour, { index: poll + 2, reached: far, isMet: met }, far), 'the bar holds the gate')
  assert.ok(canReturn(tour, { index: poll + 2, reached: far }, far), 'the question the learner came from is a way back')
  assert.ok(!canReturn(tour, { index: poll + 2, reached: far }, far + 1), 'never past the furthest reached')
  assert.ok(!canReturn(tour, { index: far, reached: far }, far), 'the current stop is not a move')
  assert.ok(!canReturn(tour, { index: 0, reached: 5 }, -1) && !canReturn(tour, { index: 0, reached: 5 }, 1.5) && !canReturn(tour, { index: 0, reached: 999 }, tour.steps.length))
  // the player's "Back to the question" returns this way, not through the bar's gate
  const player = read('imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const backFromReview = useCallback\(\(\) => \{[^}]*courseRef\.current\.back\(to\)/)
  const hook = read('imports/ui/components/learn/useCourseBar.jsx')
  assert.match(hook, /const back = useCallback\(\(i\) => \{\s*if \(!canReturn\(/)
})

test('moves: a settled stop is visited and pushes the furthest reached; going back keeps it', () => {
  let s = startState(tour, {})
  assert.deepEqual(s, { index: 0, reached: 0, visited: [], cam: null })
  s = visit(s, 0, tour)
  s = visit(s, 1, tour)
  s = visit(s, 2, tour)
  assert.equal(s.reached, 2)
  s = visit(s, 1, tour)
  assert.deepEqual(s, { index: 1, reached: 2, visited: tour.steps.slice(0, 3).map((x) => x.id) })
  assert.equal('cam' in s, false, 'a move drops the camera the learner resumed at: the stop frames itself')
  assert.equal(visit(s, 999, tour), s, 'no such stop: nothing changes')
})

test('the start: the saved stop, what was seen sets the furthest reached; a lost frame stop falls back to its step', () => {
  const s = startState(tour, { at: 'x-alexnet', seen: ['ch-open', 'x-deepmind', 'x-gans', 'gone'] })
  assert.equal(s.index, at('x-alexnet'))
  assert.equal(s.reached, at('x-gans'))
  assert.deepEqual(s.visited, ['ch-open', 'x-deepmind', 'x-gans'])
  assert.equal(nearestEarlier(tour, 'ch-era-2~door'), at('ch-era-2'))
  assert.equal(startState(tour, { at: 'not-a-stop' }).index, 0)
})

// ---- what is saved -------------------------------------------------------------------------------------------------

test('a move saves the stop and the script step it stands for; the tour\'s own stops save as the step before them', () => {
  assert.deepEqual(savePoint(tour, at('x-alexnet'), STEP_IDS), { stopId: 'x-alexnet', stepId: 'x-alexnet' })
  // the stop before era 2's frame is the last board of era 1's check group (c-check-era-1~q4, a stop of the tour's
  // own): both save as the script step they stand for, the era check
  assert.equal(tour.steps[at('ch-era-2~frame') - 1].id, 'c-check-era-1~q4')
  assert.deepEqual(savePoint(tour, at('ch-era-2~frame'), STEP_IDS), { stopId: 'ch-era-2~frame', stepId: 'c-check-era-1' })
  assert.deepEqual(savePoint(tour, at('c-check-era-1~q2'), STEP_IDS), { stopId: 'c-check-era-1~q2', stepId: 'c-check-era-1' })
  assert.deepEqual(savePoint(tour, 0, STEP_IDS), { stopId: '~overview', stepId: null }, 'the overview is before any step')
  assert.deepEqual(savePoint(tour, 999, STEP_IDS), { stopId: null, stepId: null })
})

test('the saver: each settled stop is sent with its stop and the step it stands for; Close leaves it (the server keeps the place)', async () => {
  const calls = []
  const save = courseSaver({ call: async (input) => { calls.push(input); return input }, itemId: 'ai', tour, stepIds: STEP_IDS })
  await save(0)
  await save(at('ch-open'))
  await save(at('ch-open'))
  await save(at('ch-era-1~frame'))
  await save(at('ch-era-1'))
  await save(at('ch-era-1'), { leave: true })
  const before = tour.steps[at('ch-era-1~frame') - 1].id
  assert.deepEqual(calls, [
    { itemId: 'ai', stepId: '~overview', stopId: '~overview', event: 'open' },
    { itemId: 'ai', stepId: 'ch-open', stopId: 'ch-open', event: 'open' },
    { itemId: 'ai', stepId: before, stopId: 'ch-era-1~frame', event: 'open' },
    { itemId: 'ai', stepId: 'ch-era-1', stopId: 'ch-era-1', event: 'open' },
    { itemId: 'ai', stepId: 'ch-era-1', stopId: 'ch-era-1', event: 'leave' },
  ], 'an era frame saves as itself (resume lands on the frame, not one stop early)')
})

test('the saver: an explore pause sends the camera on that stop; Close while exploring keeps it; a bad camera is not sent', async () => {
  const calls = []
  const save = courseSaver({ call: async (input) => { calls.push(input); return input }, itemId: 'ai', tour, stepIds: STEP_IDS })
  const i = at('x-alexnet')
  const viewbox = { x: 120.5, y: -40, width: 640, height: 400 }
  await save(i)
  await save(i, { cam: { viewbox } })
  await save(i, { cam: { viewbox } })
  await save(i, { cam: { viewbox: { ...viewbox, x: 200 } } })
  await save(i, { leave: true, cam: { viewbox: { ...viewbox, x: 200 } } })
  await save(i, { cam: { viewbox: { x: 0, y: 0, width: -1, height: 2 } } })
  const slate = tour.steps[i].slate
  assert.deepEqual(calls, [
    { itemId: 'ai', stepId: 'x-alexnet', stopId: 'x-alexnet', event: 'open' },
    { itemId: 'ai', stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: slate, viewbox }, event: 'open' },
    { itemId: 'ai', stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: slate, viewbox: { ...viewbox, x: 200 } }, event: 'open' },
    { itemId: 'ai', stepId: 'x-alexnet', stopId: 'x-alexnet', cam: { slateKey: slate, viewbox: { ...viewbox, x: 200 } }, event: 'leave' },
    { itemId: 'ai', stepId: 'x-alexnet', stopId: 'x-alexnet', event: 'open' },
  ], 'the same camera twice is sent once; a camera that is not a box is dropped')
})

test('the saver: Close on the overview is still sent (the server stops the clock on the open step); a failed open is sent again', async () => {
  const calls = []
  let fail = false
  const save = courseSaver({ call: async (input) => { calls.push(input); if (fail) throw new Error('offline'); return input }, itemId: 'ai', tour, stepIds: STEP_IDS })
  await save(at('ch-open'))
  await save(0, { leave: true })
  assert.deepEqual(calls.at(-1), { itemId: 'ai', stepId: '~overview', stopId: '~overview', event: 'leave' }, 'the overview is the place; the server closes the open step')
  calls.length = 0
  assert.equal(await save(999, { leave: true }), null, 'no such stop: nothing to send')
  assert.deepEqual(calls, [])
  fail = true
  await assert.rejects(save(at('ch-era-1')))
  fail = false
  await save(at('ch-era-1'))
  assert.deepEqual(calls, [
    { itemId: 'ai', stepId: 'ch-era-1', stopId: 'ch-era-1', event: 'open' },
    { itemId: 'ai', stepId: 'ch-era-1', stopId: 'ch-era-1', event: 'open' },
  ], 'the open that failed is retried on the next settle of that stop')
})

test('the start: a camera is restored only on the exact stop and slate it was saved on', () => {
  const viewbox = { x: 10, y: 20, width: 300, height: 200 }
  const slate = tour.steps[at('x-alexnet')].slate
  assert.deepEqual(startState(tour, { at: 'x-alexnet', cam: { slateKey: slate, viewbox } }).cam, { slateKey: slate, viewbox })
  assert.deepEqual(startState(tour, { at: 'x-alexnet', cam: { viewbox } }).cam, { slateKey: null, viewbox }, 'no slate named: the stop\'s own')
  assert.equal(startState(tour, { at: 'x-alexnet', cam: { slateKey: 'another-slate', viewbox } }).cam, null, 'another slate\'s camera is not used here')
  assert.equal(startState(tour, { at: 'gone~frame', cam: { viewbox } }).cam, null, 'a fallback stop frames itself')
  assert.equal(startState(tour, { at: 'x-alexnet', cam: { viewbox: { x: 'a', y: 0, width: 1, height: 1 } } }).cam, null)
  // the nearest earlier stop: the step it was saved with when the stop itself is gone
  assert.equal(startState(tour, { at: 'renamed-stop', atStep: 'x-gans' }).index, at('x-gans'))
})

test('the server keeps the stop a learner closed on: learn.courseStep leave records the place', () => {
  const source = read('server/learn/enrollments.mjs')
  assert.match(source, /if \(event === 'leave'\) return \{ times, open: null, \.\.\.place \}/)
})

// ---- the bar drawn -------------------------------------------------------------------------------------------------

const render = (props) => strip(renderToStaticMarkup(React.createElement(CourseBar, { onGo() {}, onClose() {}, type: SCRIPT.type, ...props })))

test('drawn: fixed at the top, the mono-caps breadcrumb with the era and stop in the accent, the steps done and Close', () => {
  const i = at('x-alexnet')
  const html = render({ bar: courseBarModel({ title: TITLE, eras: ERAS, tour, index: i, reached: i, progress: { done: 5, required: 14, percent: 36 } }) })
  assert.match(html, /<header[^>]*data-course-bar=""[^>]*data-era="era-1"/)
  assert.match(html, /data-bar-crumb="">AI from 2010 to 2026<span[^>]*data-bar-era=""> · 2010 to 2016 · Deep learning takes off<\/span><span[^>]*data-bar-stop=""> · /)
  assert.match(html, /data-bar-progress="">5 of 14 steps</)
  assert.match(html, /<button[^>]*aria-label="Leave the course \(your place is kept\)"[^>]*data-bar-close=""/)
  const n = tour.steps.length
  // the place in stops only, never a count of the segments (r5 walk: "4 of 15 reached" beside "Stop 4 of 10")
  assert.match(html, new RegExp(`<nav[^>]*aria-label="Course steps: Stop ${i + 1} of ${n}"[^>]*data-bar-track=""`))
  const source = read('imports/ui/components/learn/CourseBar.jsx')
  assert.match(source, /position: 'fixed', top: 0, left: 0, right: 0, zIndex: 'appBar'/, 'app chrome: under dialogs and menus (MUI modal 1300), so a sign-in dialog covers the bar')
  assert.match(source, /letterSpacing: '0\.16em', textTransform: 'uppercase'/)
  assert.match(source, /paletteVars\(bar\.palette\)/, 'the era palette, as the old player')
  assert.doesNotMatch(source, /playerParts|PlayerSteps/, 'nothing from the old player the switch-over deletes')
})

test('drawn: reached segments are buttons, the rest are not (no dead controls); the current one is marked', () => {
  const i = at('x-alexnet')
  const poll = at('q-start-rank')
  const html = render({ bar: courseBarModel({ title: TITLE, eras: ERAS, tour, index: poll, reached: i }) })
  const buttons = html.match(/<button[^>]*data-bar-segment="[^"]+"/g) || []
  assert.equal(buttons.length, i, 'every reached stop but the current one')
  assert.doesNotMatch(html, /<button[^>]*data-bar-segment="x-gans"/)
  assert.match(html, new RegExp(`<span[^>]*aria-current="step"[^>]*aria-label="Stop ${poll + 1} of ${tour.steps.length}: Ranking, [^"]*"[^>]*data-bar-segment="q-start-rank"[^>]*data-state="current"`))
  assert.match(html, /<span class="[^"]*" aria-hidden="true" data-bar-segment="x-gans" data-state="upcoming" data-era="era-1"><\/span>/)
  const none = render({ bar: courseBarModel({ title: TITLE, eras: ERAS, tour }) })
  assert.doesNotMatch(none, /data-bar-progress/, 'no count until the server sends one')
})

// ---- in a page (jsdom): the hook drives a presenter ---------------------------------------------------------------

test('in a page: the presenter\'s steps light the bar, a reached segment moves it, Close saves then leaves', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { act } = React
    const saved = []
    const order = []
    let course = null
    let gateMet = false
    // a stand-in for mountLiveDeck's controller: goTo reports a flight, then the landing, through onStep
    const presenter = {
      moves: [],
      goTo(index, opts = {}) { this.moves.push([index, Boolean(opts.instant)]); course.onStep({ index, flying: true }); course.onStep({ index, flying: false }) },
    }
    function Host() {
      course = useCourseBar({
        tour, eras: ERAS, title: TITLE, start: { at: 'q-start-spectrum', seen: ['~overview', 'ch-open'] }, progress: { done: 1, required: 8 },
        isMet: (stop) => stop.id !== 'q-start-rank' || gateMet,
        onSave: async (index, opts = {}) => { saved.push([tour.steps[index].id, Boolean(opts.leave)]); order.push('save') },
        onClose: () => order.push('close'),
      })
      return React.createElement(CourseBar, { bar: course.bar, type: SCRIPT.type, onGo: course.go, onClose: course.close })
    }
    const root = createRoot(dom.window.document.getElementById('root'))
    await act(async () => { root.render(React.createElement(Host)) })
    const q = (sel) => dom.window.document.querySelector(sel)
    const seg = (id) => q(`[data-bar-segment="${id}"]`)
    assert.equal(seg('q-start-spectrum').getAttribute('data-state'), 'current', 'the saved stop is lit before the presenter mounts')

    // attach: the presenter cuts straight to the saved stop
    await act(async () => { course.attach(presenter) })
    assert.deepEqual(presenter.moves, [[at('q-start-spectrum'), true]])
    assert.deepEqual(saved.at(-1), ['q-start-spectrum', false], 'a settled stop is saved')

    // the presenter moves on its own (Next): the bar follows, and the furthest reached grows
    await act(async () => { presenter.goTo(at('q-start-rank')) })
    assert.equal(seg('q-start-rank').getAttribute('data-state'), 'current')
    assert.equal(seg('q-start-spectrum').getAttribute('data-state'), 'done')
    noElement(q('[data-bar-era]'), 'the opening era reads as the course')
    assert.equal(q('[data-bar-stop]').textContent, ' · ' + tour.steps[at('q-start-rank')].title)

    // the poll is unanswered: nothing after it is a button; back to the opening chapter is
    assert.equal(seg('ch-era-1~frame').tagName, 'SPAN')
    assert.equal(seg('ch-open').tagName, 'BUTTON')
    await act(async () => { seg('ch-open').click() })
    assert.equal(seg('ch-open').getAttribute('data-state'), 'current')
    assert.deepEqual(presenter.moves.at(-1), [at('ch-open'), false], 'the click drove the presenter')
    assert.equal(course.go(at('ch-era-1~frame')), false, 'past the unmet gate: no move')
    assert.equal(course.go(at('x-alexnet')), false, 'never reached: no move')

    // answered, the learner walks on to the era frame; the bar takes the era's colors and crumb
    gateMet = true
    await act(async () => { presenter.goTo(at('ch-era-1~frame')) })
    await act(async () => { presenter.goTo(at('ch-era-1')) })
    assert.equal(q('[data-course-bar]').getAttribute('data-era'), 'era-1')
    assert.match(q('[data-bar-era]').textContent, /Deep learning takes off/)
    await act(async () => { seg('q-start-rank').click() })
    assert.equal(seg('ch-era-1').tagName, 'BUTTON', 'a reached stop stays reachable after going back')

    // Close: the place is saved (leave), then the page leaves
    order.length = 0
    await act(async () => { q('[data-bar-close]').click() })
    assert.deepEqual(order, ['save', 'close'])
    assert.deepEqual(saved.at(-1), ['q-start-rank', true])
    await act(async () => { root.unmount() })
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

test('Close leaves even when saving fails (the last settled stop was already kept)', async () => {
  const source = read('imports/ui/components/learn/useCourseBar.jsx')
  assert.match(source, /try \{ await hooks\.current\.onSave\?\.\(live\.current\.index, \{ leave: true, \.\.\.\(box && \{ cam: \{ viewbox: box \} \}\) \}\) \} catch \{[^}]*\}\s*hooks\.current\.onClose\?\.\(\)/)
})

test('in a page: a course that loads after the first render still resumes at the saved stop', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { act } = React
    let course = null
    const moves = []
    const presenter = { goTo(index, opts = {}) { moves.push([index, Boolean(opts.instant)]); course.onStep({ index, flying: true }); course.onStep({ index, flying: false }) } }
    function Host({ loaded }) {
      course = useCourseBar(loaded
        ? { tour, eras: ERAS, title: TITLE, start: { at: 'x-alexnet', seen: ['ch-open', 'x-alexnet'] } }
        : { tour: undefined, eras: [], title: '' })
      return loaded ? React.createElement(CourseBar, { bar: course.bar, type: SCRIPT.type, onGo: course.go, onClose: course.close }) : null
    }
    const root = createRoot(dom.window.document.getElementById('root'))
    await act(async () => { root.render(React.createElement(Host, { loaded: false })) })
    await act(async () => { root.render(React.createElement(Host, { loaded: true })) })
    assert.equal(dom.window.document.querySelector('[data-bar-segment="x-alexnet"]').getAttribute('data-state'), 'current')
    await act(async () => { course.attach(presenter) })
    assert.deepEqual(moves, [[at('x-alexnet'), true]], 'attach cuts to the saved stop, not the start')
    assert.equal(dom.window.document.querySelector('[data-bar-segment="ch-open"]').tagName, 'BUTTON', 'what was reached stays reachable')
    await act(async () => { root.unmount() })
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

test('in a page: resume cuts to the saved stop and puts the camera back; an explore pause and Close while exploring save the camera', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { act } = React
    let course = null
    const log = []
    const saved = []
    const slate = tour.steps[at('x-alexnet')].slate
    const left = { x: 1200, y: 300, width: 480, height: 300 }
    let looking = null
    const presenter = {
      cur: -1,
      index() { return this.cur },
      async goTo(index, opts = {}) { this.cur = index; looking = null; log.push(['goTo', index, Boolean(opts.instant)]); course.onStep({ index, flying: true }); course.onStep({ index, flying: false }) },
      async look(box) { looking = box; log.push(['look', box]) },
      view() { return looking },
    }
    function Host() {
      course = useCourseBar({
        tour, eras: ERAS, title: TITLE, start: { at: 'x-alexnet', seen: ['ch-open', 'x-alexnet'], cam: { slateKey: slate, viewbox: left } },
        onSave: async (index, opts = {}) => { saved.push({ stop: tour.steps[index].id, ...opts }) },
        onClose: () => log.push(['closed']),
      })
      return React.createElement(CourseBar, { bar: course.bar, type: SCRIPT.type, onGo: course.go, onClose: course.close })
    }
    const root = createRoot(dom.window.document.getElementById('root'))
    await act(async () => { root.render(React.createElement(Host)) })
    await act(async () => { course.attach(presenter) })
    assert.deepEqual(log.slice(0, 2), [['goTo', at('x-alexnet'), true], ['look', left]], 'the stop first (a cut), then the camera the learner left at')
    assert.deepEqual(saved[0], { stop: 'x-alexnet', cam: { viewbox: left } }, 'the resumed stop\'s settle keeps the camera on the server (a reopen elsewhere finds it again)')
    // Close while still looking there: the camera is kept with the place
    await act(async () => { dom.window.document.querySelector('[data-bar-close]').click() })
    assert.deepEqual(saved.at(-1), { stop: 'x-alexnet', leave: true, cam: { viewbox: left } })
    assert.deepEqual(log.at(-1), ['closed'])
    // a move frames the stop again: Close then keeps no camera
    await act(async () => { presenter.goTo(at('x-gans')) })
    await act(async () => { dom.window.document.querySelector('[data-bar-close]').click() })
    assert.deepEqual(saved.at(-1), { stop: 'x-gans', leave: true })
    // an explore pause (learn mode) saves the camera on the stop
    looking = { x: 5, y: 6, width: 70, height: 80 }
    await act(async () => { await course.explore() })
    assert.deepEqual(saved.at(-1), { stop: 'x-gans', cam: { viewbox: looking } })
    looking = null
    assert.equal(await course.explore(), null, 'at rest on the stop: nothing to save')
    await act(async () => { root.unmount() })
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

test('in a page: Back to the question returns the camera past a gate the bar holds (a learner beyond it)', async () => {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const keys = ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent']
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  try {
    const { createRoot } = appRequire('react-dom/client')
    const { act } = React
    let course = null
    const far = at('x-alexnet')
    const taught = at('q-start-rank') + 2
    const presenter = {
      moves: [],
      goTo(index, opts = {}) { this.moves.push([index, Boolean(opts.instant)]); course.onStep({ index, flying: true }); course.onStep({ index, flying: false }) },
    }
    function Host() {
      course = useCourseBar({
        tour, eras: ERAS, title: TITLE, start: { at: 'x-alexnet', seen: tour.steps.slice(0, far + 1).map((s) => s.id) },
        isMet: (stop) => stop.id !== 'q-start-rank',
      })
      return null
    }
    const root = createRoot(dom.window.document.getElementById('root'))
    await act(async () => { root.render(React.createElement(Host)) })
    await act(async () => { course.attach(presenter) })
    // Review: the camera flies back to the stop that taught the question
    await act(async () => { assert.equal(course.go(taught), true) })
    assert.equal(course.index, taught)
    // the bar holds the unmet gate, but the way back to the question is open
    assert.equal(course.go(far), false)
    let moved = null
    await act(async () => { moved = course.back(far) })
    assert.equal(moved, true)
    assert.deepEqual(presenter.moves.at(-1), [far, false], 'the camera went back to the question')
    assert.equal(course.index, far)
    assert.equal(course.back(far + 1), false, 'never past the furthest reached')
    await act(async () => { root.unmount() })
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
})

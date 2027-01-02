// A course's first stop (2026-12-11, from the learner data: 79% of course starts left by step 1, 0 completions). The
// compiled tour opened on three stops with nothing to do (the cover, the map, the opening chapter's paragraph); the
// first board was stop 4, and the wait for the slate was the Slatebox mark on a blank ground. Now:
//   1. every library course, and every quick run, opens on a board anyone can answer (course-opening.mjs openingFirst):
//      never a scored check, never behind the sign-in ask, on the slate the course opens on; the cover, the map and the
//      chapter follow in their own order, and nothing else moves;
//   2. resume works: a saved place (any stop) opens on that very stop; the server is told the script step in the
//      course's own order (orderedPoint), so time on the cover is never time on the warm-up's lesson;
//   3. the course bar says "Stop 1 of 47 · about 50 min" (then "… min left"), and a full course's opening offers the
//      quick run beside it;
//   4. the poster (CoursePoster.jsx) shows the course's title and its length over the Slatebox mark until the first
//      stop is drawn, before the learner is enrolled too (the library item's title and summary);
//   5. the player is wired so (source checks, as library-play-loading.test.mjs does for the mark).
// The funnel's course-stop (how far learners get, stop by stop) is in growth-funnel.test.mjs and
// learn-course-badge-walk.test.mjs; the browser walk with the time-to-first-interaction budget is
// learn-course-finish-line.spec.mjs.
//   node --test scripts/learn-course-opening.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { quickSteps, quickTour } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { QUICK_MINUTES, madeWithOnPhone, openingBoard, openingFirst, placeWords, posterFacts, warmUpStop } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { courseBarModel, courseSaver, orderedPoint, savePoint, startState } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { checkAsk, firstCheckIndex, isBadgeCheckStop } from '../web/app/imports/api/common/learn/course-start.mjs'
import { stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { isAssessment } from '../web/app/imports/api/common/learn/assessment.mjs'
import { none as nothing } from './dom-assert.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const compiled = new Map(LIBRARY_COURSES.map((entry) => [entry.slug, compileCourse(entry.script, { path: entry.steps })]))
const boardsOf = (c) => new Map(c.slates.flatMap((s) => s.boards.map((b) => [b.id, b])))
const ids = (tour) => tour.steps.map((s) => s.id)

// ---- 1. the first stop is a board anyone can answer ----------------------------------------------------------------

test('every library course and every quick run opens on a board: unscored, before the sign-in ask, on the opening slate', () => {
  for (const entry of LIBRARY_COURSES) {
    const c = compiled.get(entry.slug)
    const boards = boardsOf(c)
    const full = c.tour
    const quick = quickTour(full, entry.script)
    for (const [name, tour] of [['full', openingFirst(full)], ['quick', openingFirst(quick, { from: full })]]) {
      const first = tour.steps[0]
      const id = stopComponent(tour, 0)
      assert.ok(id, `${entry.slug} ${name}: stop 1 has a board (${first.id})`)
      const board = boards.get(id)
      assert.ok(board, `${entry.slug} ${name}: ${id} is a board of the course slate`)
      assert.notEqual(first.gate?.need, 'passed', `${entry.slug} ${name}: never a gate that needs a right answer`)
      assert.equal(isBadgeCheckStop(first, entry.steps), false, `${entry.slug} ${name}: never a badge check`)
      assert.equal(isAssessment(board), false, `${entry.slug} ${name}: never a scored check`)
      assert.equal(first.slate, full.steps[0].slate, `${entry.slug} ${name}: on the slate the course opens on`)
      // reachable without signing in: a visitor and a guest who never chose are not asked here
      for (const account of ['none', 'guest']) assert.equal(checkAsk({ account, chose: false, stop: first, path: entry.steps }), 'play', `${entry.slug} ${name} ${account}`)
      // the cover comes straight after, and the first badge check is still well after the board
      assert.equal(tour.steps[1].id, '~overview', `${entry.slug} ${name}: the cover follows`)
      const ask = firstCheckIndex(tour, entry.steps)
      assert.ok(ask === -1 || ask > 1, `${entry.slug} ${name}: the ask comes later (stop ${ask + 1})`)
    }
  }
})

test('openingFirst moves only the warm-up: every other stop keeps its order, the tour keeps its fields, and a quick run borrows', () => {
  for (const entry of LIBRARY_COURSES) {
    const full = compiled.get(entry.slug).tour
    const played = openingFirst(full)
    const at = openingBoard(full)
    assert.ok(at > 0 && at < 5, `${entry.slug}: the warm-up sat at stop ${at + 1}`)
    assert.deepEqual(ids(played).slice(1), ids(full).filter((_, i) => i !== at), `${entry.slug}: nothing else moves`)
    assert.equal(played.version, full.version)
    assert.deepEqual(played.quick, full.quick)
    assert.equal(openingFirst(played), played, `${entry.slug}: already first: the same tour back`)
    const quick = quickTour(full, entry.script)
    const q = openingFirst(quick, { from: full })
    assert.equal(q.quick, true, `${entry.slug}: still the quick run`)
    assert.equal(q.steps.at(-1).quickFinale, true, `${entry.slug}: still ends on its finale`)
    // its own board in its opening when it has one, else the course's warm-up added in front (one stop more)
    const own = openingBoard(quick)
    if (own >= 0) assert.equal(q.steps.length, quick.steps.length)
    else {
      assert.equal(q.steps.length, quick.steps.length + 1)
      assert.equal(q.steps[0], full.steps[at], `${entry.slug}: the course's own warm-up stop, camera and gate as compiled`)
    }
  }
  // the opening ends at the first stop that teaches or scores: a board after it is no warm-up
  const late = { steps: [{ id: '~overview', kind: 'overview', slate: 's' }, { id: 'x-1', kind: 'exhibit', slate: 's' }, { id: 'q-1', kind: 'spectrum', slate: 's', gate: { component: 'b1', need: 'answered' } }] }
  assert.equal(openingBoard(late), -1)
  assert.equal(openingFirst(late), late)
  // a scored gate, another slate or a drill never opens a course
  const stop = (extra) => ({ id: 'q', kind: 'predict', slate: 's', gate: { component: 'b', need: 'answered' }, ...extra })
  assert.equal(warmUpStop(stop({ kind: 'spectrum', gate: { component: 'b', need: 'answered', soft: true } }), 's'), true)
  assert.equal(warmUpStop({ id: 'q', kind: 'spectrum', slate: 's', boards: ['b'] }, 's'), true, 'a board with no gate: Next is lit')
  assert.equal(warmUpStop(stop({}), 's'), false, 'a gate that holds Next until an answer (a predict board) never opens a course')
  assert.equal(warmUpStop(stop({ gate: { component: 'b', need: 'passed' } }), 's'), false)
  assert.equal(warmUpStop(stop({ slate: 'other' }), 's'), false)
  assert.equal(warmUpStop(stop({ via: 'drill' }), 's'), false)
  assert.equal(warmUpStop(stop({ kind: 'eraCheck' }), 's'), false)
  assert.equal(warmUpStop({ id: 'c', kind: 'chapter', slate: 's' }, 's'), false, 'no board, no warm-up')
  assert.equal(openingFirst({ steps: [] }).steps.length, 0)
})

// 2026-12-13: ai-2010-2026's quick run (from the course page's filled button and the site's featured link) opened on a
// locked prediction ("AlphaGo played Lee Sedol five games... How did the match end?", Next reading "Answer to
// continue"): warmUpStop took any gate short of `passed`. Six more quick runs began `ch-open, q-predict-*`.
const PREDICT_OPENERS = ['ai-2010-2026', 'accessibility-for-product-teams', 'ai-literacy-at-work', 'backprop-from-scratch', 'incident-response', 'tokenizer-from-scratch', 'transformer-visually']

test('every run opens with Next lit: stop 1 never holds Next until an answer, so nobody is stopped by a cold question', async () => {
  const { gateOpen } = await import('../web/app/imports/ui/components/presentations/learnMode.mjs')
  const slugs = new Set(LIBRARY_COURSES.map((e) => e.slug))
  for (const slug of PREDICT_OPENERS) assert.ok(slugs.has(slug), `${slug} is a library course`)
  for (const entry of LIBRARY_COURSES) {
    const full = compiled.get(entry.slug).tour
    const quick = quickTour(full, entry.script)
    for (const [name, tour] of [['full', openingFirst(full)], ['quick', openingFirst(quick, { from: full })]]) {
      const first = tour.steps[0]
      assert.ok(!first.gate?.component || first.gate.soft === true, `${entry.slug} ${name}: stop 1 (${first.id}) is a soft board`)
      // a fresh learner, nothing answered yet: Next goes on
      assert.equal(gateOpen(first, 0, { state: new Map() }), true, `${entry.slug} ${name}: Next is lit on ${first.id}`)
    }
  }
  // the seven quick runs that start on a prediction borrow the full course's own warm-up instead
  for (const slug of PREDICT_OPENERS) {
    const entry = LIBRARY_COURSES.find((e) => e.slug === slug)
    const full = compiled.get(slug).tour
    const quick = quickTour(full, entry.script)
    const q = openingFirst(quick, { from: full })
    assert.equal(q.steps[0], full.steps[openingBoard(full)], `${slug}: the course's soft warm-up opens the quick run`)
    // a prediction its quick run keeps plays after the warm-up and after the exhibit that teaches it (owner 2026-12-13:
    // never ask what was not covered); two runs dropped theirs to stay within QUICK_LIMITS.screens
    const kept = quickSteps(entry.script).filter((id) => id.startsWith('q-predict-'))
    for (const id of kept) assert.ok(q.steps.findIndex((s) => s.id === id) > q.steps.findIndex((s) => s.kind === 'exhibit' || s.id.startsWith('x-')), `${slug}: ${id} plays after an exhibit`)
    if (!['ai-literacy-at-work', 'transformer-visually'].includes(slug)) assert.ok(kept.length, `${slug}: the prediction is still in the run, after the warm-up`)
    assert.notEqual(q.steps[0].kind, 'predict')
  }
  const ai = openingFirst(quickTour(compiled.get('ai-2010-2026').tour, LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026').script), { from: compiled.get('ai-2010-2026').tour })
  assert.equal(ai.steps[0].id, 'q-start-spectrum')
})

// ---- 2. resume -----------------------------------------------------------------------------------------------------

test('resume: a saved stop opens on that stop, a fresh start on the warm-up, an old place on its own stop', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'incident-response')
  const full = compiled.get(entry.slug).tour
  const played = openingFirst(full)
  assert.equal(startState(played, {}).index, 0, 'a fresh start: the warm-up')
  assert.equal(played.steps[startState(played, {}).index].id, 'q-start-ready')
  for (const at of ['~overview', '~map', 'ch-open', 'x-incidents', 'c-check-incidents']) {
    const s = startState(played, { at, seen: ids(full).slice(0, ids(full).indexOf(at) + 1) })
    assert.equal(played.steps[s.index].id, at, `${at}: the very stop`)
  }
  // a learner who left on the chapter before this change (the board after it not seen yet) goes on from the chapter;
  // the bar may go back to the board (reached covers it), and nothing past an unmet gate opens
  const old = startState(played, { at: 'ch-open', seen: ['~overview', '~map', 'ch-open'] })
  assert.equal(played.steps[old.index].id, 'ch-open')
  assert.ok(old.reached >= old.index)
})

test('the server hears the script step in the course\'s own order: the cover never times the warm-up', async () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const full = compiled.get(entry.slug).tour
  const played = openingFirst(full)
  const stepIds = entry.script.steps.map((s) => s.id)
  const cover = ids(played).indexOf('~overview')
  // played order alone would name the warm-up for the cover (it is the script step before it there)
  assert.equal(savePoint(played, cover, stepIds).stepId, 'q-start-confidence')
  assert.deepEqual(orderedPoint(played, full, cover, stepIds), { stopId: '~overview', stepId: null })
  assert.deepEqual(orderedPoint(played, full, 0, stepIds), { stopId: 'q-start-confidence', stepId: 'q-start-confidence' })
  for (let i = 0; i < played.steps.length; i += 1) {
    assert.deepEqual(orderedPoint(played, full, i, stepIds), savePoint(full, ids(full).indexOf(played.steps[i].id), stepIds), played.steps[i].id)
  }
  // a quick run's finale copy (quickFinale) is found by its id; a tour played as compiled is unchanged
  const quick = openingFirst(quickTour(full, entry.script), { from: full })
  const last = quick.steps.length - 1
  assert.equal(orderedPoint(quick, full, last, stepIds).stopId, quick.steps[last].id)
  assert.deepEqual(orderedPoint(full, null, 3, stepIds), savePoint(full, 3, stepIds))
  // the saver itself
  const sent = []
  const save = courseSaver({ call: async (input) => { sent.push(input); return null }, itemId: 'i', tour: played, stepIds, order: full })
  await save(cover)
  await save(0)
  assert.deepEqual(sent.map((s) => [s.stopId, s.stepId]), [['~overview', '~overview'], ['q-start-confidence', 'q-start-confidence']])
})

// ---- 3. the bar's words --------------------------------------------------------------------------------------------

test('the course bar says where the learner is and how long is left', () => {
  assert.equal(placeWords({ index: 0, count: 47, minutes: 50 }), 'Stop 1 of 47 · about 50 min')
  assert.equal(placeWords({ index: 11, count: 47, minutes: 50 }), 'Stop 12 of 47 · about 39 min left')
  assert.equal(placeWords({ index: 45, count: 47, minutes: 50 }), 'Stop 46 of 47 · about 3 min left')
  assert.equal(placeWords({ index: 46, count: 47, minutes: 50 }), 'Stop 47 of 47')
  assert.equal(placeWords({ index: 0, count: 14, minutes: QUICK_MINUTES }), 'Stop 1 of 14 · about 10 min')
  assert.equal(placeWords({ index: 3, count: 9 }), 'Stop 4 of 9', 'no minutes: the stop alone')
  assert.equal(placeWords({ index: 0, count: 0 }), '')
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const tour = openingFirst(compiled.get(entry.slug).tour)
  const bar = courseBarModel({ title: 'Security awareness', eras: entry.script.eras, tour, index: 0, minutes: 50 })
  assert.equal(bar.line, `Stop 1 of ${tour.steps.length} · about 50 min`)
  assert.equal(courseBarModel({ tour, index: 2 }).line, `Stop 3 of ${tour.steps.length}`)
  // plain words, US spelling
  assert.doesNotMatch(bar.line, /\bAI\b|minute\(s\)/)
})

test('the poster says the course\'s length, or where a resume picks up', () => {
  assert.equal(posterFacts({ count: 47, minutes: 50 }), '47 stops · about 50 min')
  assert.equal(posterFacts({ count: 47, minutes: 50, index: 11 }), 'Picking up at stop 12 of 47')
  assert.equal(posterFacts({ count: 1 }), '1 stop')
  assert.equal(posterFacts({ count: 0, minutes: 50 }), '')
})

// 2026-12-13: at 390px the "Made with Slatebox · Make your own" chip sat over the first stop's question (ai-2010-2026
// quick run: "...Lee Sedol five games in" under it). On a phone it waits for the end; wider screens keep it all along.
test('the Made with Slatebox chip waits for the end on a phone: never over a stop\'s question mid-course', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026')
  const full = compiled.get(entry.slug).tour
  const quick = openingFirst(quickTour(full, entry.script), { from: full })
  for (const tour of [quick, openingFirst(full)]) {
    const count = tour.steps.length
    for (let i = 0; i < count - 1; i += 1) {
      const stop = tour.steps[i]
      if (stop.quickFinale || stop.kind === 'finale') continue
      assert.equal(madeWithOnPhone({ stop, index: i, count }), false, `${stop.id}: held on a phone`)
    }
    assert.equal(madeWithOnPhone({ stop: tour.steps[count - 1], index: count - 1, count }), true, 'the last stop shows it')
  }
  assert.equal(madeWithOnPhone({ stop: quick.steps.find((s) => s.quickFinale), index: 0, count: 99 }), true, 'the quick run\'s finale')
  assert.equal(madeWithOnPhone({ stop: { kind: 'finale' }, index: 0, count: 99 }), true)
  assert.equal(madeWithOnPhone({}), false)
  // the player hides it until then wherever the row of Back and Next has no room for it (under MUI lg, 1200px), and in a window as
  // low as a phone on its side (seen in a browser: learn-course-keys-question.spec.mjs)
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const chipOnPhone = madeWithOnPhone\(\{ stop, index: course\.index, count: tour\.steps\.length \}\)/)
  assert.match(player, /<Box data-made-with-phone=\{chipOnPhone \? 'shown' : 'held'\} sx=\{\{ display: \{ xs: chipOnPhone \? 'contents' : 'none', lg: 'contents' \}, \.\.\.\(!chipOnPhone && \{ '@media \(max-height: 560px\)': \{ display: 'none' \} \}\) \}\}>\n\s*<MadeWithSlatebox surface="course"/)
  // 2026-12-23: at 1440 it lay over the corner of the stop's card. From 900px it stands at the foot, left, on the row of
  // Back and Next (livePresenter.mjs .sbp-learn-controls: the same foot), which every stop is framed above
  const at = /<MadeWithSlatebox surface="course" show=\{madeWithShown[^}]*\} zIndex=\{\{ xs: 'appBar', sm: 5 \}\}\s*at=\{\{([^\n]*)\}\} \/>/.exec(player)[1]
  assert.match(at, /top: \{ xs: madeWithPhoneTop\(\{[^{}]*\}\), sm: [^{}]*, md: 'auto' \}/)
  assert.match(at, /right: \{ [^{}]*md: 'auto' \}/)
  assert.match(at, /bottom: \{ md: 'calc\(clamp\(12px, 2\.4vh, 24px\) \+ 8px\)' \}/)
  assert.match(read('web/app/imports/ui/components/presentations/livePresenter.mjs'), /\.sbp-learn-controls\{position:absolute;right:clamp\(12px,2vw,28px\);bottom:clamp\(12px,2\.4vh,24px\)/)
})

// ---- 4. the poster, rendered -----------------------------------------------------------------------------------------

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'https://app.slatebox.test/library/security-awareness/play', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), call: async () => null, watch: () => () => {} }
const React = (await import('app:react')).default
const { act } = React
const { createRoot } = await import('app:react-dom/client')
const ui = (path) => import(pathToFileURL(new URL(`../web/app/imports/ui/${path}`, import.meta.url).pathname).href)
const { default: CoursePoster } = await ui('components/learn/CoursePoster.jsx')
const { default: CourseBar } = await ui('components/learn/CourseBar.jsx')

async function mount(element) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(element) })
  return { host, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

test('the poster: the course\'s title and length on its ground, never a control, nothing without a title', async () => {
  const { host, done } = await mount(React.createElement(CoursePoster, { title: 'Security awareness', facts: '47 stops · about 50 min', bg: '#111', ink: '#eee', accent: '#f90', fixed: false }))
  const poster = host.querySelector('[data-course-poster]')
  assert.ok(poster)
  assert.equal(poster.querySelector('[data-course-poster-kicker]').textContent, 'A Slatebox course')
  assert.equal(poster.querySelector('[data-course-poster-title]').textContent, 'Security awareness')
  assert.equal(poster.querySelector('[data-course-poster-facts]').textContent, '47 stops · about 50 min')
  assert.equal(poster.querySelectorAll('button, a, input').length, 0, 'it takes no press: the first thing to do is on the slate')
  await done()
  // before enrollment: the item's summary stands where the length will be
  const early = await mount(React.createElement(CoursePoster, { title: 'Security awareness', summary: 'Spot phishing and keep accounts safe.' }))
  assert.equal(early.host.querySelector('[data-course-poster-summary]').textContent, 'Spot phishing and keep accounts safe.')
  nothing(early.host.querySelector('[data-course-poster-facts]'))
  await early.done()
  const none = await mount(React.createElement(CoursePoster, { title: '' }))
  nothing(none.host.querySelector('[data-course-poster]'))
  await none.done()
})

test('the course bar shows the place line, and the quick run offer when it is given', async () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const tour = openingFirst(compiled.get(entry.slug).tour)
  const bar = courseBarModel({ title: 'Security awareness', eras: entry.script.eras, tour, index: 0, minutes: 50 })
  const offer = { label: 'Quick run, about 10 minutes', href: '/library/security-awareness/play?run=quick' }
  const { host, done } = await mount(React.createElement(CourseBar, { bar, type: entry.script.type, onGo() {}, onClose() {}, offer }))
  const place = host.querySelector('[data-bar-place]')
  assert.ok(place.textContent.startsWith(`Stop 1 of ${tour.steps.length} · about 50 min`))
  const link = host.querySelector('[data-course-quick-offer]')
  assert.equal(link.getAttribute('href'), offer.href)
  assert.equal(link.textContent, offer.label)
  await done()
  const plain = await mount(React.createElement(CourseBar, { bar, type: entry.script.type, onGo() {}, onClose() {} }))
  nothing(plain.host.querySelector('[data-course-quick-offer]'))
  assert.equal(plain.host.querySelector('[data-bar-place]').textContent, bar.line)
  await plain.done()
})

// ---- 5. the player is wired so -------------------------------------------------------------------------------------

test('the player opens on the warm-up, saves in the course\'s order, says the length, offers the quick run, shows the poster', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const tour = useMemo\(\(\) => recallStops \|\| openingFirst\(quickStops \|\| held, \{ from: quickStops \? held : null \}\)/)
  assert.match(player, /courseSaver\(\{[\s\S]{0,400}order: state\.slates\.tour,/)
  assert.match(player, /minutes: recalling \? null : quickRun \? QUICK_MINUTES : state\.course\?\.minutes \?\? null/)
  // (the rule is course-bar-lines.mjs quickOfferShown, read by the server's first stop too: scripts/course-bar-lines.test.mjs)
  assert.match(player, /offer: quickOfferShown\(\{ script, tour, index: course\.index, quickRun, recalling, complete: Boolean\(progress\?\.complete\) \}\)/)
  assert.match(player, /<CourseBar [^>]*offer=\{barLines\.offer\} \/>/)
  // the poster stands with the mark until the first stop is drawn
  assert.match(player, /\{!mounted && !failed && <PlayLoading label="Loading course"[^\n]*\n[^\n]*\n\s*\{!mounted && !failed && \(\n\s*<CoursePoster title=\{state\.item\.title\}/)
  assert.match(player, /posterFacts\(\{ count: tour\.steps\.length/)
  const page = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  assert.match(page, /readLibraryItem\(slug\)/)
  assert.match(page, /<PlayLoading label="Loading course" bg=\{PLAY_BG\} ink=\{PLAY_INK\} \/>\n\s*\{poster && <CoursePoster title=\{poster\.title\} summary=\{poster\.summary \|\| ''\}/)
})

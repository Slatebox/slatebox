// The quick run and a finish line people reach (2026-12-10, from the learner data: 77 starts, 0 completions ever;
// courses ran 44 to 80 stops and 79% of learners stopped by step 1). Every course over 20 steps offers "Quick run, about
// 10 minutes" beside "Full course": a marked subset of its stops (quick: true on the script's steps), played on the same
// slate with the camera's own pans and zooms (no deck cuts), ending on the course's real finale with "You finished the
// quick run". No badge for it; its answers and passed checks are the course's own and carry into the full course.
//   1. every library course marks one of 12 stops or fewer, each check in it taught first, about 10 minutes;
//   2. the compiler picks one for a course that marks none (an agent-built course), and publish keeps it as data;
//   3. the quality gate's quick-run item; the course page's two buttons; the player's ?run=quick; the deck keeps it;
//   4. the publish answer and the CLI name the quick-run link;
//   5. a short built-in course played through the real server: the quick run to its finale (no badge), then the full
//      course on to the finale and the certificate, the quick run's passed checks kept (nobody had ever reached it).
// The browser walk of the same finish line on a local build is learn-course-finish-line.spec.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { courseQuality, estimateMinutes, quickItem, quickMinutes, quickScreensItem } from '../web/app/imports/api/common/learn/course-quality.mjs'
import {
  QUICK_LIMITS, QUICK_WORDS, asksQuick, deriveQuick, fullCoursePath, markedQuick, offersQuick, quickFirst, quickRun, quickRunPath, quickRunUrl, quickStopCount, quickSteps, quickTour, wantsQuick, withQuick,
} from '../web/app/imports/api/common/learn/course-quick.mjs'
import { quickTeachProblems, taughtQuick } from '../web/app/imports/api/common/learn/course-quick-teach.mjs'
import { openingFirst } from '../web/app/imports/api/common/learn/course-opening.mjs'
import { validateScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { courseSaver, savePoint } from '../web/app/imports/api/common/learn/course-bar.mjs'
import { claimAction, componentGate, finaleFill, finaleJump, slateShareOf, stopComponent } from '../web/app/imports/api/common/learn/course-play.mjs'
import { courseActions } from '../web/app/imports/ui/components/learn/coursePage/coursePageModel.mjs'
import { COURSE_PACK_PREFIX, compiledCourse, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { courseTourDeck, createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'
import { sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { coursesPublish } from '../web/app/server/actions/courses-publish.mjs'
import { libraryCollection } from './library-test-stores.mjs'
import { world as certificateWorld } from './learn-test-world.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const facts = (entry) => Object.fromEntries(entry.steps.filter((s) => s.kind === 'check').map((s) => [s.stepId, s.questions.length]))
const compiledOf = new Map()
const compiled = (entry) => {
  if (!compiledOf.has(entry.slug)) compiledOf.set(entry.slug, compileCourse(entry.script, { path: entry.steps }))
  return compiledOf.get(entry.slug)
}

// ---- 1. every library course ----------------------------------------------------------------------------------------

test('every library course over 20 steps marks a quick run of 12 stops or fewer: the opening, core exhibits, checks, the finale', () => {
  for (const entry of LIBRARY_COURSES) {
    const { script } = entry
    assert.ok(wantsQuick(script), `${entry.slug}: ${script.steps.length} steps wants a quick run`)
    const ids = markedQuick(script)
    assert.ok(ids.length > 0, `${entry.slug}: marks its own (quick: true on its steps)`)
    assert.ok(quickStopCount(script) <= QUICK_LIMITS.max, `${entry.slug}: ${quickStopCount(script)} stops`)
    const byId = new Map(script.steps.map((s) => [s.id, s]))
    assert.equal(ids[0], script.steps[0].id, `${entry.slug}: opens on the course's opening`)
    const exhibits = ids.filter((id) => byId.get(id).kind === 'exhibit').length
    assert.ok(exhibits >= 3 && exhibits <= 4, `${entry.slug}: ${exhibits} core exhibits`)
    const checks = ids.filter((id) => ['eraCheck', 'check'].includes(byId.get(id).kind)).length
    assert.ok(checks >= 1, `${entry.slug}: ${checks} checks`)
    assert.ok(!script.steps.some((s) => s.kind === 'finale' && s.quick), `${entry.slug}: the finale ends the run unmarked`)
    assert.equal(validateScript(script).ok, true, `${entry.slug}: the marks follow the course format`)
  }
  // every course but the AI history takes two badge checks: its era checks each ask about every moment of the era
  for (const entry of LIBRARY_COURSES.filter((e) => e.slug !== 'ai-2010-2026')) {
    const kinds = markedQuick(entry.script).map((id) => entry.script.steps.find((s) => s.id === id).kind)
    assert.equal(kinds.filter((k) => k === 'eraCheck').length, 2, `${entry.slug}: two badge checks`)
  }
})

test('the quick run is about 10 minutes (8 to 13 by the gate\'s own seconds), against 25 to 60 for the full course', () => {
  for (const entry of LIBRARY_COURSES) {
    const minutes = quickMinutes(entry.script, { eraCheckQuestions: facts(entry) })
    assert.ok(minutes >= 8 && minutes <= 13, `${entry.slug}: about ${minutes} minutes`)
    assert.ok(estimateMinutes(entry.script, { eraCheckQuestions: facts(entry) }) > minutes * 2, `${entry.slug}: well under the full course`)
  }
})

test('teach before you test inside the run: no check in a library quick run asks what the run did not teach first', () => {
  for (const entry of LIBRARY_COURSES) {
    const problems = quickTeachProblems(compiled(entry), { script: entry.script, path: entry.steps })
    assert.deepEqual(problems.map((p) => `${p.stepId} q${p.question + 1}`), [], `${entry.slug}: every question taught first`)
  }
})

test('the quick run plays the same slate: its stops are the course\'s own (beats and gates kept, no cuts), then the real finale', () => {
  for (const entry of LIBRARY_COURSES) {
    const c = compiled(entry)
    assert.deepEqual(c.tour.quick, markedQuick(entry.script), `${entry.slug}: the compiler writes the marks on the tour`)
    const tour = quickTour(c.tour, entry.script)
    assert.ok(tour, `${entry.slug}: a quick tour`)
    const full = new Map(c.tour.steps.map((s) => [s.id, s]))
    const finale = tour.steps.at(-1)
    assert.equal(finale.kind, 'finale')
    assert.equal(finale.quickFinale, true, 'the run ends on the course\'s finale, marked')
    assert.equal(tour.steps.filter((s) => s.kind === 'finale').length, 1)
    for (const stop of tour.steps.slice(0, -1)) {
      assert.deepEqual(stop, full.get(stop.id), `${entry.slug} ${stop.id}: the course's own stop, beats and gate as they are`)
      assert.notEqual(stop.via, 'cut', `${entry.slug} ${stop.id}: the camera pans, never cuts`)
    }
    assert.equal(tour.steps[0].id, '~overview', 'it opens on the overview of the whole slate')
    // every badge check plays whole: each of its questions, the group's gate on its last
    for (const id of markedQuick(entry.script).filter((x) => entry.script.steps.find((s) => s.id === x).kind === 'eraCheck')) {
      const own = c.tour.steps.filter((s) => s.id.split('~')[0] === id).map((s) => s.id)
      assert.deepEqual(tour.steps.filter((s) => s.id.split('~')[0] === id).map((s) => s.id), own, `${entry.slug} ${id}: all of its questions`)
    }
    assert.ok(tour.steps.length < c.tour.steps.length / 2, `${entry.slug}: ${tour.steps.length} of ${c.tour.steps.length} stops`)
  }
})

test('the quality gate: every library course passes quick-run, measured on its compiled tour', () => {
  for (const entry of LIBRARY_COURSES) {
    const item = quickItem(entry.script, { compiled: compiled(entry), path: entry.steps, eraCheckQuestions: facts(entry) })
    assert.equal(item.id, 'quick-run')
    assert.equal(item.pass, true, `${entry.slug}: ${item.detail}`)
    assert.match(item.detail, /marked for the quick run, about \d+ minutes\./)
  }
})

// Edges A12 (2026-12-13): the 12-stop rule counts a badge check as one stop, so learners still saw 12 to 15 screens. Every
// screen the learner moves through is counted too (the overview, each part of an exhibit, each question, the finale).
test('the quality gate: every library course\'s quick run plays 15 screens or fewer, measured on its compiled tour', () => {
  assert.equal(QUICK_LIMITS.screens, 15)
  for (const entry of LIBRARY_COURSES) {
    const c = compiled(entry)
    const item = quickScreensItem(entry.script, { compiled: c, path: entry.steps, eraCheckQuestions: facts(entry) })
    assert.equal(item.id, 'quick-screens')
    assert.equal(item.severity, 'error', `${entry.slug}: a marked run keeps within it`)
    assert.equal(item.pass, true, `${entry.slug}: ${item.detail}`)
    // counted as the player plays it: its warm-up board first (openingFirst, borrowed from the full course; edges E5)
    assert.equal(item.detail, `${openingFirst(quickTour(c.tour, entry.script), { from: c.tour }).steps.length} screens in the quick run.`)
  }
})

// Edges E5 (2026-12-14): the gate counted the quick run's cut (quickTour) while the player plays the run with the full
// course's warm-up board in front of it when the run has none of its own (CourseSlatePlayer: openingFirst). A run the
// gate passed at 15 screens played 16. User-built courses are measured the same way: the builder's readiness passes
// the compiled course, and publish passes it as quickCompiled.
test('quick-screens counts the run as the player plays it, its borrowed warm-up board included', () => {
  const stop = (id, kind, extra = {}) => ({ id, kind, slate: 's1', ...extra })
  const exhibits = Array.from({ length: 20 }, (_, i) => `x${i + 1}`)
  const script = (quick) => ({
    steps: [{ id: 'ch-open', kind: 'chapter' }, { id: 'w', kind: 'spectrum' }, ...exhibits.map((id) => ({ id, kind: 'exhibit' })), { id: 'f', kind: 'finale' }]
      .map((s) => (quick.includes(s.id) ? { ...s, quick: true } : s)),
  })
  // the full course opens on the cover, its chapter and a soft warm-up board ("where do you stand?"); its quick run
  // marks the chapter and exhibits only, so it borrows that board
  const compiled = {
    tour: {
      steps: [stop('~overview', 'overview'), stop('ch-open', 'chapter'), stop('w', 'spectrum', { boards: ['b-w'], gate: { component: 'b-w', soft: true } }),
        ...exhibits.map((id) => stop(id, 'exhibit')), stop('f', 'finale')],
    },
  }
  const at = (n) => script(['ch-open', ...exhibits.slice(0, n - 1)])
  const played = (marked) => openingFirst(quickTour({ ...compiled.tour, quick: markedQuick(marked) }, marked), { from: compiled.tour })
  // 13 quick steps: the cover, 13, the finale and the borrowed board play 16 screens (the cut alone counts 15)
  const thirteen = at(13)
  assert.equal(quickTour({ ...compiled.tour, quick: markedQuick(thirteen) }, thirteen).steps.length, 15)
  assert.equal(played(thirteen).steps.length, 16)
  assert.equal(played(thirteen).steps[0].id, 'w', 'the player opens the run on the borrowed board')
  const over = quickScreensItem(thirteen, { compiled })
  assert.equal(over.detail, '16 screens in the quick run.')
  assert.equal(over.pass, false)
  assert.equal(over.severity, 'error')
  // 12 quick steps: 15 screens as played, at the limit
  const twelve = quickScreensItem(at(12), { compiled })
  assert.equal(twelve.detail, '15 screens in the quick run.')
  assert.equal(twelve.pass, true)
  // a run that opens on a board of its own borrows nothing: counted as cut
  const own = script(['ch-open', 'w', ...exhibits.slice(0, 11)])
  assert.equal(quickScreensItem(own, { compiled }).detail, '15 screens in the quick run.')
  // courseQuality passes the compiled course through, as the builder's readiness gives it, and as publish gives it for
  // the count alone (quickCompiled)
  for (const input of [{ compiled }, { quickCompiled: compiled }]) {
    const found = courseQuality({ script: thirteen, minutes: 30, ...input }).items.find((i) => i.id === 'quick-screens')
    assert.equal(found.detail, '16 screens in the quick run.', JSON.stringify(Object.keys(input)))
    assert.equal(found.pass, false)
  }
})

test('publish counts a user-built course\'s quick run on the compiled course, compiled once', () => {
  const source = read('web/app/server/learn/public-publish.mjs')
  assert.match(source, /const played = playedCourse\(entry\)\n\s*const quality = courseQuality\(\{[\s\S]*?quickCompiled: played,\n\s*\}\)/)
  assert.match(source, /compiled = played \|\| compiledCourse\(packed\)/)
  assert.match(source, /producerKinds: BUILDER_KINDS, quickCompiled: playedCourse\(entry\),/)
  assert.match(read('web/app/server/learn/public-builder.mjs'), /producerKinds: BUILDER_KINDS, compiled: final\.compiled,/)
})

test('quick-screens fails a run of 12 stops whose two badge checks ask 3 questions each, which quick-run alone let through', () => {
  const step = (id, kind, extra = {}) => ({ id, kind, ...extra })
  const script = (marks) => ({
    steps: [
      step('ch-open', 'chapter'),
      ...Array.from({ length: 8 }, (_, i) => step(`x${i + 1}`, 'exhibit')),
      step('e1', 'eraCheck', { questions: [{}, {}, {}] }),
      step('e2', 'eraCheck', { questions: [{}, {}, {}] }),
      ...Array.from({ length: 12 }, (_, i) => step(`y${i + 1}`, 'exhibit')),
      step('f', 'finale'),
    ].map((s) => (marks.includes(s.id) ? { ...s, quick: true } : s)),
  })
  const twelve = script(['ch-open', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'x7', 'x8', 'e1', 'e2'])
  assert.equal(quickStopCount(twelve), 12)
  assert.equal(quickItem(twelve).pass, true, 'twelve stops: the stop rule alone passes it')
  const long = quickScreensItem(twelve)
  assert.equal(long.pass, false)
  assert.equal(long.severity, 'error')
  assert.equal(long.detail, '17 screens in the quick run (counted from the script).')
  assert.match(long.fixHint, /15 screens or fewer/)
  // the overview, the opening, 6 exhibits, 3 + 3 questions and the finale: 15, at the limit
  assert.equal(quickScreensItem(script(['ch-open', 'x1', 'x2', 'x3', 'x4', 'x5', 'x6', 'e1', 'e2'])).pass, true)
  // a question count from the path (eraCheckQuestions, by path step id) counts as the step's own
  const fromPath = { steps: twelve.steps.map((s) => (s.kind === 'eraCheck' ? { id: s.id, kind: s.kind, quick: s.quick, pathStepId: `p-${s.id}` } : s)) }
  assert.equal(quickScreensItem(fromPath, { eraCheckQuestions: { 'p-e1': 1, 'p-e2': 1 } }).pass, true, '1 question each: 13 screens')
  // a run the compiler picked (a builder's course marks none) is a warning: the builder cannot mark one
  const picked = { steps: twelve.steps.map(({ quick: _q, ...rest }) => rest) }
  assert.equal(quickScreensItem(picked).severity, 'warn')
  // courseQuality carries it
  const found = courseQuality({ script: twelve, minutes: 30 }).items.find((i) => i.id === 'quick-screens')
  assert.equal(found?.pass, false)
  assert.equal(found.severity, 'error')
})

// ---- 2. a course that marks none --------------------------------------------------------------------------------------

const unmarked = (entry) => ({ ...entry.script, steps: entry.script.steps.map(({ quick: _q, ...rest }) => rest) })

test('deriveQuick: a course over 20 steps that marks none gets one (opening, core exhibits, two checks), a short one none', () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const script = unmarked(SEC)
  assert.deepEqual(markedQuick(script), [])
  const ids = deriveQuick(script)
  assert.equal(ids[0], 'ch-open')
  assert.deepEqual(ids.filter((id) => id.startsWith('c-')), ['c-check-phishing', 'c-check-passwords-mfa'], 'the first two sections that end in a badge check')
  assert.ok(ids.length + 1 <= QUICK_LIMITS.max)
  assert.deepEqual(quickSteps(script), ids, 'with no marks the derived run is the run')
  const short = { ...script, steps: script.steps.slice(0, QUICK_LIMITS.over) }
  assert.deepEqual(deriveQuick(short), [], 'a course of 20 steps or fewer needs none')
  assert.equal(quickItem(short).pass, true)
  assert.match(quickItem(short).detail, /short enough to need none/)
  // withQuick stamps the picks as data, and leaves a marked script alone
  const stamped = withQuick(script, ids)
  assert.deepEqual(markedQuick(stamped), ids)
  assert.equal(withQuick(SEC.script, ['x-phishing']), SEC.script, 'a script that marks its own keeps its own')
})

test('the compiler picks the run for a course that marks none, each check after what teaches it, and publish keeps it as data', () => {
  for (const entry of LIBRARY_COURSES) {
    const script = unmarked(entry)
    const out = compileCourse(script, { path: entry.steps })
    assert.ok(Array.isArray(out.tour.quick) && out.tour.quick.length > 0, `${entry.slug}: the compiler picked a run`)
    assert.ok(out.tour.quick.length + 1 <= QUICK_LIMITS.max, `${entry.slug}: 12 stops or fewer`)
    assert.deepEqual(quickTeachProblems(out, { script, path: entry.steps, ids: out.tour.quick }), [], `${entry.slug}: taught first`)
    assert.equal(quickItem(script, { compiled: out, path: entry.steps }).pass, true, `${entry.slug}: the gate's item passes on the compiler's pick`)
    assert.deepEqual(taughtQuick(out, { script, path: entry.steps }).ids, out.tour.quick, 'the gate measures the run the compiler picks')
  }
  // a check the run cannot teach within 12 stops leaves it, with whatever had joined for it (the AI history's era checks)
  const AI = LIBRARY_COURSES.find((e) => e.slug === 'ai-2010-2026')
  const picked = compileCourse(unmarked(AI), { path: AI.steps }).tour.quick
  assert.ok(!picked.some((id) => id.startsWith('c-check-')), 'no untaught badge check in the picked run')
  assert.ok(picked.filter((id) => id.startsWith('x-')).length >= QUICK_LIMITS.exhibitsMin)
  // public publish stamps the compiler's pick on the script it keeps (quick: true as data)
  const publish = read('web/app/server/learn/public-publish.mjs')
  assert.match(publish, /pack = coursePackContent\(\{ \.\.\.packed, script: withQuick\(packed\.script, compiled\.tour\?\.quick \|\| \[\]\) \}\)/)
})

test('quickRun (a library script\'s marks) refuses an id that names no step, and never marks the finale', () => {
  const steps = [{ id: 'a', kind: 'chapter' }, { id: 'b', kind: 'exhibit' }, { id: 'f', kind: 'finale' }]
  assert.deepEqual(quickRun(steps, ['a', 'f']).map((s) => Boolean(s.quick)), [true, false, false])
  assert.throws(() => quickRun(steps, ['a', 'gone']), /no step called gone/)
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const bad = { ...SEC.script, steps: SEC.script.steps.map((s) => (s.kind === 'finale' ? { ...s, quick: true } : s.id === 'ch-open' ? { ...s, quick: 'yes' } : s)) }
  assert.deepEqual(validateScript(bad).problems.filter((p) => p.code === 'quick').map((p) => p.stepId).sort(), ['ch-open', 'f-badge'])
})

// ---- 3. the gate, the page, the player, the deck ----------------------------------------------------------------------

test('quick-run fails a marked run of more than 12 stops, one with no exhibit, and one whose check asks what it never taught', () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const first = (n) => unmarked(SEC).steps.filter((s) => s.kind !== 'finale').slice(0, n).map((s) => s.id)
  // QUICK_LIMITS.max is at most: 12 stops with the finale passes, 13 fails
  const atMost = quickItem({ ...unmarked(SEC), steps: quickRun(unmarked(SEC).steps, first(11)) })
  assert.match(atMost.detail, /^12 stops/)
  assert.equal(atMost.pass, true, atMost.detail)
  const long = { ...unmarked(SEC), steps: quickRun(unmarked(SEC).steps, first(12)) }
  const tooLong = quickItem(long)
  assert.equal(tooLong.pass, false)
  assert.match(tooLong.detail, /^13 stops/)
  assert.match(tooLong.fixHint, /12 stops or fewer/)
  const noExhibit = { ...unmarked(SEC), steps: quickRun(unmarked(SEC).steps, ['ch-open', 'c-check-phishing']) }
  assert.equal(quickItem(noExhibit).pass, false)
  // the check without the exhibit that teaches it: measured on the compiled tour
  const untaught = { ...unmarked(SEC), steps: quickRun(unmarked(SEC).steps, ['ch-open', 'x-passwords-mfa', 'c-check-phishing']) }
  const item = quickItem(untaught, { compiled: compileCourse(untaught, { path: SEC.steps }), path: SEC.steps })
  assert.equal(item.pass, false)
  assert.match(item.detail, /asks what it does not teach first: stop \d+ \(c-check-phishing/)
  // courseQuality carries the item, as an error
  const found = courseQuality({ script: long, minutes: 30 }).items.find((i) => i.id === 'quick-run')
  assert.equal(found.severity, 'error')
  assert.equal(found.pass, false)
})

test('the course page offers "Quick run, about 10 minutes" beside "Full course" until the badge is earned', () => {
  assert.equal(QUICK_WORDS.offer, 'Quick run, about 10 minutes')
  assert.equal(QUICK_WORDS.full, 'Full course')
  const start = courseActions({ quick: true })
  assert.deepEqual(start.primary, { label: 'Full course', stepId: null })
  assert.deepEqual(start.quick, { label: 'Quick run, about 10 minutes' })
  const going = courseActions({ quick: true, progress: { percent: 20 } })
  assert.equal(going.primary.label, 'Continue where you left off', 'a learner with a place continues it')
  assert.deepEqual(going.quick, { label: 'Quick run, about 10 minutes' })
  assert.equal(courseActions({ quick: true, progress: { complete: true } }).quick, undefined, 'the badge earned: the full course only')
  assert.equal(courseActions({}).quick, undefined, 'a course with no quick run: as before')
  assert.equal(quickRunPath('git-for-teams'), '/library/git-for-teams/play?run=quick')
  const hero = read('web/app/imports/ui/components/learn/coursePage/CourseHero.jsx')
  assert.match(hero, /data-course-quick=""/)
  assert.match(hero, /\{actions\.quick\.label\}/)
  const page = read('web/app/imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(page, /quickTo=\{actions\.quick \? quickRunPath\(item\.slug \|\| item\.id\) : null\}/)
})

test('quickFirst (settings.public.learn.quickFirst, off unless true): the quick run leads for a learner who has not started', () => {
  // the switch: off when missing, off for anything but true
  assert.equal(quickFirst(undefined), false)
  assert.equal(quickFirst({}), false)
  assert.equal(quickFirst({ public: {} }), false)
  assert.equal(quickFirst({ public: { learn: { quickFirst: 'true' } } }), false, 'a string is not the switch')
  assert.equal(quickFirst({ public: { learn: { quickFirst: 1 } } }), false)
  assert.equal(quickFirst({ public: { learn: { quickFirst: true } } }), true)
  // off: exactly as before (Full course filled, the quick run beside it)
  assert.deepEqual(courseActions({ quick: true }), courseActions({ quick: true, quickFirst: false }))
  assert.equal(courseActions({ quick: true }).quickFirst, undefined)
  // on, not started: the quick run leads, the full course stays one click away under its own words
  const on = courseActions({ quick: true, quickFirst: true })
  assert.equal(on.quickFirst, true)
  assert.deepEqual(on.quick, { label: QUICK_WORDS.offer })
  assert.deepEqual(on.primary, { label: QUICK_WORDS.full, stepId: null }, 'Full course is still offered, at the start')
  // on, with a place: Continue leads as before; badge earned: the full course only; no quick run: nothing to lead
  const going = courseActions({ quick: true, quickFirst: true, progress: { percent: 20 } })
  assert.equal(going.quickFirst, undefined)
  assert.equal(going.primary.label, 'Continue where you left off')
  const done = courseActions({ quick: true, quickFirst: true, progress: { complete: true } })
  assert.equal(done.quickFirst, undefined)
  assert.equal(done.quick, undefined)
  assert.equal(done.primary.label, 'Review the course')
  assert.equal(courseActions({ quickFirst: true }).quickFirst, undefined, 'a course with no quick run: as before')
  assert.equal(courseActions({ quickFirst: true }).primary.label, 'Start course')
  // the badge still needs the full course: the words say so wherever the run is offered or ends
  assert.match(QUICK_WORDS.caption, /the badge needs the full course/)
  assert.match(QUICK_WORDS.finale, /the badge needs the full course/)
  // the page reads the switch from Meteor.settings and hands it to courseActions
  const page = read('web/app/imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(page, /courseActions\(\{ progress, place, signedIn, guest, phone, quick, quickFirst: quickFirst\(Meteor\.settings\) \}\)/)
  // the hero: the quick run is filled and first when it leads; Full course keeps its selectors (data-course-start, data-library-use)
  const hero = read('web/app/imports/ui/components/learn/coursePage/CourseHero.jsx')
  assert.match(hero, /const lead = Boolean\(actions\.quickFirst && actions\.quick && quickTo\)/)
  assert.match(hero, /\{lead \? \[quickButton, fullButton\] : \[fullButton, quickButton\]\}/)
  assert.match(hero, /key="full"[\s\S]*?variant=\{lead \? 'outlined' : 'contained'\}[\s\S]*?data-library-use=""[\s\S]*?data-course-start=""[\s\S]*?\{actions\.primary\.label\}/)
  assert.match(hero, /key="quick"[\s\S]*?to=\{quickTo\}[\s\S]*?variant=\{lead \? 'contained' : 'outlined'\}[\s\S]*?data-course-quick=""[\s\S]*?\{actions\.quick\.label\}/)
  // it ships dark: the example settings keep it off
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.equal(example.public.learn.quickFirst, false)
  assert.equal(quickFirst(example), false)
})

test('quickFirst, rendered: the course hero puts the quick run first and filled, Full course outlined beside it', async () => {
  // the real CourseHero, rendered to HTML (jsx-render.mjs: no bundler, no Meteor), in a router for its links
  const { React, renderToStaticMarkup } = await import('./jsx-render.mjs')
  const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
  const { default: CourseHero } = await import('../web/app/imports/ui/components/learn/coursePage/CourseHero.jsx')
  const { courseLook } = await import('../web/app/imports/ui/components/learn/coursePage/courseTheme.mjs')
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const look = courseLook({ script: SEC.script })
  const render = (actions) => renderToStaticMarkup(React.createElement(MemoryRouter, null, React.createElement(CourseHero, {
    item: { id: 'i1', slug: SEC.slug, title: 'Security awareness' }, course: { title: 'Security awareness', badge: { name: 'Security aware' } }, look,
    counts: { line: '' }, actions, playerTo: `/library/${SEC.slug}/play`, quickTo: quickRunPath(SEC.slug), onCopy: () => {}, busy: false, failure: null, sceneId: null, place: null,
  })))
  // each link button's address (href, or to= where the router's Link renders it under Node), in page order
  const buttons = (html) => [...html.matchAll(/<a [^>]*?(?:href|to)="([^"]+)"[^>]*>/g)].map((m) => ({ href: m[1], filled: /MuiButton-contained/.test(m[0]), quick: /data-course-quick=""/.test(m[0]), start: /data-course-start=""/.test(m[0]) }))
  const off = buttons(render(courseActions({ quick: true })))
  assert.deepEqual(off.map((b) => [b.href, b.filled]), [[`/library/${SEC.slug}/play`, true], [`/library/${SEC.slug}/play?run=quick`, false]], 'off: Full course filled and first, as before')
  const onHtml = render(courseActions({ quick: true, quickFirst: true }))
  const on = buttons(onHtml)
  assert.deepEqual(on.map((b) => [b.href, b.filled]), [[`/library/${SEC.slug}/play?run=quick`, true], [`/library/${SEC.slug}/play`, false]], 'on: the quick run filled and first, Full course one click away')
  assert.ok(on[0].quick && on[1].start, 'the selectors stay with their buttons')
  assert.match(onHtml, /data-course-quick-first=""/)
  assert.match(onHtml, />Quick run, about 10 minutes</)
  assert.match(onHtml, />Full course</)
  assert.match(onHtml, /the badge needs the full course/, 'the caption says the badge needs the full course')
  assert.doesNotMatch(render(courseActions({ quick: true })), /data-course-quick-first/)
  // a learner with a place: Continue leads, filled, even with the switch on
  const going = buttons(render(courseActions({ quick: true, quickFirst: true, progress: { percent: 20 } })))
  assert.deepEqual(going.map((b) => [b.href, b.filled]), [[`/library/${SEC.slug}/play`, true], [`/library/${SEC.slug}/play?run=quick`, false]])
})

test('the player: ?run=quick plays the quick tour, never saves its finale as the place, and ends with the finish line', () => {
  assert.equal(asksQuick('?run=quick'), true)
  assert.equal(asksQuick('?run=quick&step=x-phishing'), true)
  assert.equal(asksQuick('?step=x'), false)
  assert.equal(QUICK_WORDS.finale, 'You finished the quick run. Your progress carries into the full course; the badge needs the full course.')
  assert.equal(fullCoursePath('git-for-teams', 'x-merges'), '/library/git-for-teams/play?step=x-merges')
  assert.equal(fullCoursePath('git-for-teams', null), '/library/git-for-teams/play')
  assert.equal(fullCoursePath('git-for-teams', 'bad id"'), '/library/git-for-teams/play')
  const page = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  assert.match(page, /const \[quick\] = useState\(\(\) => asksQuick\(location\.search\)\)/)
  assert.match(page, /quick=\{!recall && quick\}/)
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  // (the stored tour with every badge check question held: course-play.mjs heldQuestions)
  assert.match(player, /const held = useMemo\(\(\) => heldQuestions\(state\.slates\.tour\), \[state\.slates\.tour\]\)/)
  assert.match(player, /quickTour\(held, state\.script\)/)
  // a recall first, else the quick tour (opening on its warm-up board, learn-course-opening.test.mjs), else the course
  assert.match(player, /const tour = useMemo\(\(\) => recallStops \|\| openingFirst\(quickStops \|\| held, /)
  // the quick run saves its finale as the place too (2026-12-13): finishLeft then counts the full course's stops and
  // quickResume opens the first stop the badge needs (learn-course-finish.test.mjs), never the finale again
  assert.match(player, /const save = saveAll\n/, 'the quick run saves every stop it settles on, its finale included')
  assert.doesNotMatch(player, /quickFinale \? Promise\.resolve\(null\)/)
  // and it is saved and celebrated when its finish line shows, not only when the camera settles (a mid-flight refit or
  // a second beat left the place at the run's last lesson and no burst: wave11 TEST walks)
  assert.match(player, /if \(!quickDone \|\| !stop\) return\n\s+Promise\.resolve\(save\?\.\(course\.index\)\)\.catch\(\(\) => \{\}\)\n\s+landed\(stop\)\n\s+\}, \[quickDone\]\)/)
  assert.match(player, /data-course-quick-done=""/)
  // QUICK_WORDS.finale, told in two parts (course-finish.mjs quickFinish): the moment large, then what it means
  assert.match(player, /<QuickFinish finish=\{finish\} palette=\{palette\} shareSaid=\{shareSaid\} onShare=\{onShare\} \/>/)
  assert.match(read('web/app/imports/ui/components/learn/QuickFinish.jsx'), /\{finish\.headline\}[\s\S]{0,200}\{' '\}[\s\S]{0,120}\{finish\.line\}/)
  assert.match(player, /fullCoursePath\(slug, finaleJump\(state\.slates\.tour, progress\)\)/, 'Continue the full course opens the first stop the badge needs')
  assert.match(player, /\$\{QUICK_WORDS\.title\} · \$\{state\.item\.title\}/, 'the course bar says it is the quick run')
  // no badge for the quick run: the finish line gives way to the claim's own words (what is left for the badge)
  assert.match(player, /quickRun && stop\?\.quickFinale && mounted && !claimSaid/)
})

test('the finish line never stands over the trophy: the finale is framed under it (TEST walk 2026-12-11, 1440 and 390)', () => {
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  const compile = read('web/app/imports/api/common/learn/course-compile.mjs')
  // the finale's trophy is the first thing on its card, framed right under the course bar
  assert.match(compile, /const trophy = art\('trophy', sceneTokens\(p\)\)\n\s+if \(trophy\) \{ body\.push\(artNote\(id\('badge'\), \(W - 360\) \/ 2, y, 360, 360, trophy\)\)/)
  // the finish line sits there too (under the bar, centered), so the camera keeps the finale clear of it
  assert.match(player, /data-course-quick-done="" sx=\{\{ position: 'absolute', top: barHeight \+ 12, \.\.\.CENTERED_NOTE/)
  assert.match(player, /const QUICK_ROOM = Object\.freeze\(\{ wide: \d+, phone: \d+ \}\)/, 'a room for wide screens and phones until measured')
  const topFor = player.slice(player.indexOf('topFor: (step) => {'), player.indexOf('},', player.indexOf('topFor: (step) => {')) + 2)
  assert.match(topFor, /quickRun && step\?\.quickFinale \? \(quickRoomRef\.current \?\? \(phone \? QUICK_ROOM\.phone : QUICK_ROOM\.wide\)\) : 0/, 'the quick finale is framed under the finish line')
  assert.match(topFor, /return stripRoom \+ quickRoom/, 'the strip\'s room and the finish line\'s add up, never one hiding the other')
  // measured as it shows and wraps: the note's own height and a 12px gap, and a different room refits the stop
  assert.match(player, /<Box ref=\{quickDoneRef\} role="status" data-course-quick-done=""/)
  assert.match(player, /const room = Math\.ceil\(el\.getBoundingClientRect\(\)\.height\) \+ 12/)
  assert.match(player, /if \(Math\.abs\(room - was\) > 4\) presenter\.current\?\.resize\?\.\(\)/)
})

test('the deck keeps the quick run: courseTourDeck carries tour.quick, the deck check keeps it on a course tour only', () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const c = compiled(SEC)
  const deck = courseTourDeck(c, { itemId: COURSE_PACK_PREFIX + SEC.slug, version: 1, shareIds: { [c.slates[0].key]: 'sh1' } })
  assert.deepEqual(deck.quick, markedQuick(SEC.script))
  assert.equal(JSON.stringify(sanitizeBakedDeck(structuredClone(deck))), JSON.stringify(deck), 'the tour survives the deck check byte for byte')
  const { learn: _learn, ...plainDeck } = deck
  assert.equal(sanitizeBakedDeck(structuredClone(plainDeck)).quick, undefined, 'a deck that is no course tour never gains it')
  assert.deepEqual(quickTour({ ...c.tour, quick: deck.quick }, unmarked(SEC)).steps.map((s) => s.id), quickTour(c.tour, SEC.script).steps.map((s) => s.id), 'the tour\'s pick plays where the script marks none')
})

test('a course published before quick runs (no tour.quick, no marks) offers and plays none: never an unmeasured pick', () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const c = compiled(SEC)
  const old = unmarked(SEC)
  assert.ok(deriveQuick(old).length > 0, 'a fresh pick exists, but it was never measured for teach before you test')
  assert.equal(quickTour({ ...c.tour, quick: undefined }, old), null, 'the player plays the full course instead')
  assert.equal(offersQuick(old), false, 'the course page offers no quick run it would not play')
  assert.equal(offersQuick(SEC.script), true)
  const page = read('web/app/imports/ui/components/learn/coursePage/CoursePage.jsx')
  assert.match(page, /const quick = useMemo\(\(\) => offersQuick\(script\), \[script\]\)/)
})

// ---- 4. the publish answer and the CLI name the link -----------------------------------------------------------------

test('publish answers quickUrl, and the MCP and CLI answers name the quick-run link', () => {
  assert.ok(coursesPublish.output.properties.quickUrl, 'courses.publish declares quickUrl')
  assert.match(coursesPublish.output.properties.quickUrl.description, /Give the person both links/)
  assert.equal(quickRunUrl('https://app.slatebox.com/', 'git-for-teams', LIBRARY_COURSES.find((e) => e.slug === 'git-for-teams').script), 'https://app.slatebox.com/library/git-for-teams/play?run=quick')
  assert.equal(quickRunUrl('https://app.slatebox.com', 'x', { steps: [] }), null)
  const publish = read('web/app/server/learn/public-publish.mjs')
  assert.match(publish, /\.\.\.\(quickUrl && \{ quickUrl \}\)/)
  const cli = read('packages/slatebox-mcp/src/course.js')
  assert.match(cli, /Quick run, about 10 minutes: \$\{out\.quickUrl\}/)
  const contract = JSON.parse(read('web/app/server/actions/generated/contract.json'))
  assert.match(JSON.stringify(contract), /"quickUrl"/, 'the generated contract carries it')
})

// ---- 5. the finish line, through the real server ----------------------------------------------------------------------

const store = (rows = []) => {
  const c = libraryCollection(rows)
  c.deleteMany = async () => ({ deletedCount: 0 })
  return c
}

/** The right answer to a stop's board, as the player sends it (learn-course-slate-play.test.mjs's, for round 2 too). */
function rightAnswer(stop, model, keys) {
  if (stop.kind === 'reflect') return { text: 'I will check the sender before I click.' }
  const rule = model.behaviour?.rules?.find((r) => r.kind === 'answer')
  if (model.kind === 'axis' && !rule) return { t: 'values', at: { me: 72 } }
  if (model.rank && !rule) return { t: 'order', order: model.cards.map((c) => c.id) }
  const q = rule?.questions?.[0]
  const key = q && keys?.[q.keyRef]
  if (q?.type === 'place') return { t: 'values', at: { ...key.at } }
  if (q?.type === 'estimate') return model.axis.range ? { t: 'ranges', at: { guess: [key.value - 1, key.value + 1] } } : { t: 'values', at: { guess: key.value } }
  if (q?.type === 'tree') return { t: 'parents', parent: { ...key.parent } }
  if (q?.type === 'slot') return { placements: Object.entries(key.slot).map(([laneId, cardId]) => ({ cardId, laneId, index: 0 })) }
  if (rule) return { placements: rightPlacements(model, keys) }
  return { placements: [{ cardId: model.quiz.questions[0].cards[0], laneId: model.quiz.questions[0].lanes[0], index: 0 }] }
}
function rightPlacements(workshop, keys) {
  const out = []
  const rule = workshop.behaviour.rules.find((r) => r.kind === 'answer')
  for (const q of workshop.quiz.questions) {
    const key = keys[rule.questions.find((x) => x.qid === q.qid).keyRef]
    if (key.lane) out.push({ cardId: q.cards[0], laneId: key.lane, index: 0 })
    else if (key.lanes && Array.isArray(key.lanes)) key.lanes.forEach((laneId) => out.push({ cardId: q.cards[q.lanes.indexOf(laneId)], laneId, index: 0 }))
    else if (key.order) key.order.forEach((cardId, j) => out.push({ cardId, laneId: q.lanes[j], index: 0 }))
    else Object.entries(key.pairs).forEach(([cardId, laneId]) => out.push({ cardId, laneId, index: 0 }))
  }
  return out
}

/** The library seeded through the real publisher; enrollments with real progress, attempts and certificates (unsigned). */
async function finishWorld(entry, { funnel = null } = {}) {
  const t = await certificateWorld({ signing: false })
  const now = t.clock.now
  const slates = store(); const events = store(); const access = store(); const presentations = store()
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore: createSlateSaveCore({ slates, events, now }), slates, access, presentations, keys: createLearnKeys({ collection: store(), now }),
    generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'),
    applyPlan: applyPlanToJSON, validate: validateWorkshop, linkTo: (id) => `https://app.test/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  const items = t.libraryItems; const versions = store(); const secrets = store()
  let n = 0
  const report = await seedCoursePack({ items, versions, events: store(), secrets, newId: () => 'e' + (n += 1), now, courses: [entry], publisher })
  assert.deepEqual(report.failed, [])
  const enrollments = store()
  const svc = createEnrollments({
    enrollments, responses: store(), items, versions, secrets, progress: t.learn.progress, attempts: t.learn.attempts,
    certificates: t.learn.certificates, buildStore: store(), grade: { read: readPlacements, quiz: gradeQuiz }, isReviewer: async () => false,
    now, appOrigin: () => 'https://app.example', presentations, compiledFallback: createCompiledFallback({ courses: [entry] }), funnel,
  })
  const stepSlate = (shareId) => readStepSlate({ findSlate: async (id) => slates.docs.find((d) => d.shareId === id) || null, canRead: async () => true }, { shareId })
  return { t, svc, stepSlate, presentations, enrollments }
}

/**
 * Play `tour` as the slate player does: courseSaver over learn.courseStep (the quick run never saves its finale as the
 * place), an exhibit read for 20 s with a heartbeat, every other stop 6 s, each gate's board answered right unless it
 * was answered already. → { progress, answered }
 */
async function play(w, principal, { itemId, state, tour, boards, keysOf, answered = new Set() }) {
  let progress = state.progress
  const call = async (input) => { const out = await w.svc.step(principal, input); if (out?.progress) progress = out.progress; return out }
  const saveAll = courseSaver({ call, itemId, tour, stepIds: state.script.steps.map((s) => s.id) })
  const save = (i, options) => (tour.steps[i]?.quickFinale ? null : saveAll(i, options))
  for (let i = 0; i < tour.steps.length; i += 1) {
    const stop = tour.steps[i]
    await save(i)
    if (stop.kind === 'exhibit') { w.t.clock.add(10_000); await save(i, { stay: true }); w.t.clock.add(10_000) } else w.t.clock.add(6_000)
    const id = stopComponent(tour, i)
    if (!id || stop.kind === 'finale' || answered.has(id)) continue
    const board = boards.get(id)
    assert.ok(board, `${stop.id}: its board ${id} is on its slate`)
    const out = await w.svc.respond(principal, { itemId, componentId: id, stepId: stop.id, answer: rightAnswer(stop, board.model, keysOf(id)) })
    if (stop.gate?.need === 'passed') assert.ok(componentGate({ correct: out.correct ?? null }, 'passed').passed, `${stop.id}: passed`)
    answered.add(id)
    if (out.progress) progress = out.progress
  }
  return { progress, answered }
}

test('the finish line: Security awareness\'s quick run to its finale (no badge), then the full course to the certificate', async () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const itemId = COURSE_PACK_PREFIX + SEC.slug
  const w = await finishWorld(SEC)
  const hal = { kind: 'person', userId: 'hal' }
  const state = await w.svc.enroll(hal, { itemId: SEC.slug })
  const full = state.slates.tour
  assert.deepEqual(full.quick, markedQuick(SEC.script), 'the published tour carries the quick run')
  const c = compiledCourse(SEC)
  const keysOf = (id) => { for (const slate of Object.values(c.keys)) if (slate[id]) return slate[id]; return null }
  const boards = new Map()
  for (const k of new Set(full.steps.map((s) => s.slate))) for (const b of (await w.stepSlate(slateShareOf(state.slates, k))).boards) boards.set(b.id, b)

  // the quick run, as ?run=quick plays it: the same stops of the same slate, ending on the finale
  const quick = quickTour(full, state.script)
  assert.ok(quick.steps.length < 20, `${quick.steps.length} stops`)
  const first = await play(w, hal, { itemId, state, tour: quick, boards, keysOf })
  assert.equal(first.progress.complete, false, 'no badge for the quick run')
  assert.ok(first.progress.percent > 0 && first.progress.percent < 100, `${first.progress.percent}% carried into the full course`)
  const between = await w.svc.state(hal, { itemId })
  assert.notEqual(between.enrollment.at, quick.steps.at(-1).id, 'the place is the run\'s last lesson, never the finale')
  assert.ok(quick.steps.some((s) => s.id === between.enrollment.at), 'the place is a stop of the run')
  const passed = Object.entries(between.components).filter(([, mine]) => mine?.correct === true || mine?.passed === true).map(([id]) => id)
  assert.ok(passed.some((id) => id.startsWith('c-check-phishing')), 'the quick run\'s badge checks are passed and kept')
  assert.equal(w.t.certCollection.docs().length, 0, 'no certificate for the quick run')
  // the claim on the quick run's finale says what is left for the badge, never a certificate
  const said = claimAction({ progress: between.progress, criteria: between.course.badge.criteria, path: between.course.path })
  assert.equal(said.open, undefined)
  assert.match(said.say, /You are \d+% of the way there\./)
  // Continue the full course opens the first stop the badge still needs
  const next = finaleJump(full, between.progress)
  assert.ok(next && full.steps.some((s) => s.id === next), `Continue the full course goes to ${next}`)
  assert.equal(fullCoursePath(SEC.slug, next), `/library/${SEC.slug}/play?step=${encodeURIComponent(next)}`)

  // the full course: every stop again, the quick run's answers already the learner's own, on to the finale
  const second = await play(w, hal, { itemId, state: between, tour: full, boards, keysOf, answered: new Set(Object.keys(between.components)) })
  assert.equal(second.progress.complete, true, `the course is complete (${second.progress.done}/${second.progress.required})`)
  assert.equal(second.progress.percent, 100)
  const after = await w.svc.state(hal, { itemId })
  assert.equal(after.enrollment.at, full.steps.at(-1).id, 'the full course ends on its finale')
  assert.equal(full.steps.at(-1).kind, 'finale')
  const row = w.t.certCollection.docs()[0]
  assert.ok(row, 'the certificate is issued: the end screen reached')
  const { certificate } = await w.t.learn.certificates.get(hal, { certificateId: row._id })
  assert.equal(certificate.badge.name, SEC.course.badge.name)
  assert.ok(certificate.checks.every((check) => check.percent === 100), 'every badge check passed, the quick run\'s among them')
  assert.equal(after.progress.credential?.certificateId, row._id)
  const claim = claimAction({ progress: after.progress, criteria: after.course.badge.criteria, path: after.course.path })
  assert.match(String(claim.open || ''), /^https?:\/\//, 'Claim your badge opens the certificate')
})

// posture 2026-12-11, edges B11: at 390 the quick run's finale stacked confetti, the finish line and "Still to do: 2
// lessons and 3 knowledge checks". On a phone the finish line alone says what is left.
test('the quick run finale on a phone: no "Still to do" list under the finish line; the burst plays on every screen (feedback is fun)', () => {
  const noteId = (stopId, part) => `${stopId}__${part}`
  const stop = { id: 'finale', kind: 'finale', quickFinale: true }
  const script = { steps: [{ id: 'finale', kind: 'finale', headline: 'Phishing', body: 'Pass the checks.' }] }
  const progress = { complete: false, percent: 40, next: 'l2', steps: [{ stepId: 'l1', done: true }, { stepId: 'l2', done: false }, { stepId: 'c1', done: false }] }
  const path = [{ stepId: 'l1', kind: 'read' }, { stepId: 'l2', kind: 'read' }, { stepId: 'c1', kind: 'check' }]
  const wide = finaleFill({ stop, progress, path, script, title: 'Phishing', noteId })
  assert.match(wide.find((f) => f.id === 'finale__body').text, /^Still to do: /)
  const phone = finaleFill({ stop, progress, path, script, title: 'Phishing', noteId, quickCompact: true })
  assert.equal(phone.find((f) => f.id === 'finale__body').text, '', 'the list is cleared, not left as the compiled words')
  assert.equal(phone.find((f) => f.id === 'finale__kicker').text, '40% of the badge', 'the rest of the card stays')
  const player = readFileSync(new URL('../web/app/imports/ui/components/learn/CourseSlatePlayer.jsx', import.meta.url), 'utf8')
  assert.match(player, /const quickOnPhone = \(at\) => Boolean\(at\?\.quickFinale && playsPhone\(hostRef\.current\?\.clientWidth \|\| window\.innerWidth\)\)/)
  assert.match(player, /const quickCompact = quickOnPhone\(step\)/)
  // 2026-12-13 (the course finish brief, feedback is fun): a finish always gets its confetti, the phone included
  assert.match(player, /finaleDelightEvent\(progressRef\.current\) \|\| \(step\.quickFinale \? 'pass' : null\)/, 'the quick finale bursts on every screen')
  assert.match(player, /noteId: noteIdOf\.current, quickCompact \}\)\)/, 'on landing')
  assert.match(player, /noteId: noteIdOf\.current, quickCompact: quickOnPhone\(stop\) \}\)\)/, 'and as progress comes back')
})

// ---- 6. the finish line, round 3 (2026-12-13): the probe's walk and the resume counts, through the real server -------

/** The server's methods as the probe calls them over DDP, for one principal (course-finish-probe.mjs walkQuickRun). */
const probeCall = (w, principal) => async (method, input) => {
  const svc = { 'learn.enroll': 'enroll', 'learn.courseStep': 'step', 'learn.respond': 'respond', 'learn.course': 'state' }[method]
  assert.ok(svc, `the probe calls only the player's methods (${method})`)
  return w.svc[svc](principal, input)
}

test('the finish-line probe walks Security awareness\'s quick run to its finale on the real server, and times it', async () => {
  const { walkQuickRun } = await import('./course-finish-probe.mjs')
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const w = await finishWorld(SEC)
  const walk = await walkQuickRun({ call: probeCall(w, { kind: 'guest', userId: 'probe-guest' }), slug: SEC.slug, sleep: async (ms) => w.t.clock.add(ms), now: w.t.clock.now })
  assert.deepEqual(walk.problems, [])
  assert.equal(walk.ok, true)
  assert.equal(walk.perStop.at(-1).kind, 'finale', 'the finale was reached')
  assert.equal(walk.stops, 10)
  assert.equal(walk.progress.complete, false, 'no badge for the quick run')
  assert.ok(walk.progress.percent > 0, `${walk.progress.percent}% carried into the full course`)
  // time to the finish: each lesson on screen for the read time at least (4 lessons × 22 s on the server's clock)
  assert.ok(walk.ms >= 4 * 22_000 && walk.ms < 10 * 60_000, `${walk.ms} ms`)
  assert.equal(w.t.certCollection.docs().length, 0, 'no certificate')
})

test('coming back mid-way: learn.course and learn.myEnrollments count the stops to the finish, in the run the learner took', async () => {
  const { walkQuickRun } = await import('./course-finish-probe.mjs')
  const { continueEntries } = await import('../web/app/imports/api/common/learn/course-continue.mjs')
  const { groupedCount, stopsToFinish } = await import('../web/app/imports/api/common/learn/course-finish.mjs')
  const { openingFirst } = await import('../web/app/imports/api/common/learn/course-opening.mjs')
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const itemId = COURSE_PACK_PREFIX + SEC.slug
  const w = await finishWorld(SEC)
  // a guest leaves the quick run after its 6th screen
  const guest = { kind: 'guest', userId: 'g-quick' }
  await walkQuickRun({ call: probeCall(w, guest), slug: SEC.slug, sleep: async (ms) => w.t.clock.add(ms), now: w.t.clock.now, limit: 6 })
  const state = await w.svc.state(guest, { itemId })
  const run = openingFirst(quickTour(state.slates.tour, state.script), { from: state.slates.tour })
  const at = run.steps.findIndex((s) => s.id === state.enrollment.at)
  assert.equal(at, 5, 'the place is the 6th screen of the run')
  assert.deepEqual(state.enrollment.finish, { left: stopsToFinish(run.steps, 5), run: 'quick' })
  assert.ok(state.enrollment.finish.left > 0 && state.enrollment.finish.left < groupedCount(run.steps))
  const [mine] = (await w.svc.mine(guest)).courses
  assert.deepEqual(mine.finish, state.enrollment.finish, 'the library card counts the same')
  const [card] = continueEntries([mine])
  assert.equal(card.to, `/library/${SEC.slug}/play?run=quick`, 'the card reopens the quick run')
  assert.equal(card.resume, `Pick up where you left off: ${state.enrollment.finish.left} ${state.enrollment.finish.left === 1 ? 'stop' : 'stops'} to the finish`)

  // a member taking the full course, past a stop the quick run never plays: the full course's count
  const ann = { kind: 'person', userId: 'ann' }
  const begun = await w.svc.enroll(ann, { itemId: SEC.slug })
  const full = openingFirst(begun.slates.tour)
  const off = full.steps.findIndex((s) => !run.steps.some((r) => r.id === s.id))
  assert.ok(off > 0, 'the full course plays a stop the quick run does not')
  const stepIds = new Set(begun.script.steps.map((s) => s.id))
  for (let i = 0; i <= off; i += 1) {
    const { stopId, stepId } = savePoint(full, i, stepIds)
    await w.svc.step(ann, { itemId, stepId: stepId || stopId, stopId, event: 'open' })
    w.t.clock.add(6_000)
  }
  const annState = await w.svc.state(ann, { itemId })
  assert.equal(annState.enrollment.at, full.steps[off].id)
  assert.deepEqual(annState.enrollment.finish, { left: stopsToFinish(full.steps, off), run: 'full' })
  const [annCard] = continueEntries((await w.svc.mine(ann)).courses)
  assert.equal(annCard.to, `/library/${SEC.slug}/play`)
})

// ---- 7. which run an enrollment played (posture 2026-12-13, fun P2-5 / edges C10) ---------------------------------------
// The quickFirst keep-or-revert rule ("10% reach the quick-run finale") had to guess the run from the stops seen.

test('runFields: a new enrollment keeps its run; a quick one stays quick and gains full: true going on; no run changes nothing', async () => {
  const { runFields } = await import('../web/app/server/learn/enrollments.mjs')
  assert.deepEqual(runFields(null, 'quick'), { run: 'quick' })
  assert.deepEqual(runFields({}, 'full'), { run: 'full' })
  assert.deepEqual(runFields({ run: 'quick' }, 'full'), { full: true })
  assert.equal(runFields({ run: 'quick', full: true }, 'full'), null)
  assert.equal(runFields({ run: 'quick' }, 'quick'), null)
  assert.equal(runFields({ run: 'full' }, 'quick'), null, 'a full-course starter is never relabeled quick')
  for (const none of [null, undefined, '', 'fast', 42]) assert.equal(runFields({}, none), null, String(none))
})

test('a ?run=quick start stores run: quick, its finale counts course-quick-finale once, and going on in the full course keeps it with full: true', async () => {
  const SEC = LIBRARY_COURSES.find((e) => e.slug === 'security-awareness')
  const itemId = COURSE_PACK_PREFIX + SEC.slug
  const counted = []
  const w = await finishWorld(SEC, { funnel: (accountId, step, kind) => { counted.push([accountId, step, kind]) } })
  const doc = (userId) => w.enrollments.docs.find((row) => row.userId === userId || row.guestId === userId)
  const quickSteps = () => counted.filter(([, step]) => step === 'course-quick-finale')
  const hal = { kind: 'person', userId: 'hal' }
  const state = await w.svc.enroll(hal, { itemId: SEC.slug, run: 'quick' })
  assert.equal(doc('hal').run, 'quick')
  assert.equal(doc('hal').full, undefined)
  const full = state.slates.tour
  const quick = quickTour(full, state.script)
  const finale = quick.steps.at(-1)
  assert.equal(finale.quickFinale, true)
  // the run's stops before its finale, said as the quick run: nothing counted yet
  for (const stop of quick.steps.slice(0, -1)) await w.svc.step(hal, { itemId, stepId: stop.id, stopId: stop.id, run: 'quick' }).catch(() => null)
  assert.deepEqual(quickSteps(), [])
  // the finale, as the player saves it (2026-12-13): counted for this learner and course, as its library item id
  await w.svc.step(hal, { itemId, stepId: finale.id, stopId: finale.id, run: 'quick' })
  assert.deepEqual(quickSteps(), [['hal', 'course-quick-finale', itemId]])
  assert.equal(doc('hal').run, 'quick')
  // a heartbeat or a leave on the finale is no second count (the funnel also keeps it once per account and course)
  await w.svc.step(hal, { itemId, stepId: finale.id, stopId: finale.id, run: 'quick', event: 'stay' })
  assert.equal(quickSteps().length, 1)
  // Continue the full course (a new page: learn.enroll with run full): still quick, now full: true
  await w.svc.enroll(hal, { itemId: SEC.slug, run: 'full' })
  assert.equal(doc('hal').run, 'quick')
  assert.equal(doc('hal').full, true)
  // the full course's own finale is not the quick run's
  await w.svc.step(hal, { itemId, stepId: finale.id, stopId: finale.id, run: 'full' })
  assert.equal(quickSteps().length, 1)

  // a quick starter who goes on through a full-course stop (no new enroll) is marked full there too
  const ivy = { kind: 'guest', userId: 'ivy-guest' }
  await w.svc.enroll(ivy, { itemId: SEC.slug, run: 'quick' })
  const lesson = full.steps.find((stop) => stop.kind === 'exhibit' && !quick.steps.some((q) => q.id === stop.id))
  assert.ok(lesson, 'a stop of the full course outside the quick run')
  await w.svc.step(ivy, { itemId, stepId: lesson.id, stopId: lesson.id, run: 'full' })
  assert.equal(doc('ivy-guest').run, 'quick')
  assert.equal(doc('ivy-guest').full, true)

  // a full-course start is run full; an agent's quick finale is never a learner's
  const jo = { kind: 'person', userId: 'jo' }
  await w.svc.enroll(jo, { itemId: SEC.slug, run: 'full' })
  assert.equal(doc('jo').run, 'full')
  const bot = { kind: 'agent', userId: 'kim' }
  await w.svc.enroll(bot, { itemId: SEC.slug })
  assert.equal(doc('kim').run, undefined, 'an agent names no run')
  await w.svc.step(bot, { itemId, stepId: finale.id, stopId: finale.id, run: 'quick' })
  assert.equal(quickSteps().length, 1)
})

test('the player says its run: enroll with run quick or full, each move with the run it plays', () => {
  const page = read('web/app/imports/ui/pages/CoursePlayer.jsx')
  // (a course answer the tab kept, the last page gone before it was answered, is settled between the two: leave-save.test.mjs)
  assert.match(page, /const run = recallDay \? \{\} : \{ run: quick \? 'quick' : 'full' \}\n(\s*\/\/[^\n]*\n)*\s*await settleKeptCourseAnswers\(\)\n\s*if \(gone\) return\n\s*let taken = await learnApi\.player\.enroll\(\{ itemId: slug, \.\.\.run \}\)/)
  assert.match(page, /learnApi\.player\.enroll\(\{ itemId: slug, latest: true, \.\.\.run \}\)/)
  const player = read('web/app/imports/ui/components/learn/CourseSlatePlayer.jsx')
  assert.match(player, /const run = quickRun \? 'quick' : 'full'/)
  assert.match(player, /learnApi\.player\.step\(\{ \.\.\.input, run \}\)/)
})

test('course-quick-finale is a course side step: labeled, kept once per account per course under the course\'s id', async () => {
  const { COURSE_QUICK_STEPS, COURSE_QUICK_LABELS, SIDE_STEPS, STEPS } = await import('../web/app/imports/api/common/growth.mjs')
  assert.deepEqual(COURSE_QUICK_STEPS, ['course-quick-finale'])
  assert.ok(SIDE_STEPS.includes('course-quick-finale') && !STEPS.includes('course-quick-finale'))
  assert.doesNotMatch(COURSE_QUICK_LABELS['course-quick-finale'], /\bAI\b/)
  const core = read('web/app/server/growth/funnel-core.mjs')
  assert.match(core, /if \(COURSE_STEPS\.includes\(step\) \|\| COURSE_QUICK_STEPS\.includes\(step\)\) \{\n\s*const course = courseStepKind\(kind\)/)
})

// ---- 6. courses everywhere (2026-12-13): the quick run leads wherever a course is offered ---------------------------
// Zero course enrollments in the 14 hours after quick-run-first went live, while the hosted MCP served hundreds of calls
// a day. A course card, a library course and a shown course carry quickRunUrl; an agent's result names it first with
// "hand them this link first"; the library page and the start page show three featured quick runs that open the run.

test('courses everywhere: a course card and the catalog export carry the quick run; the slim content keeps its marks', async () => {
  const { courseCard, slimContent, llmsLine, quickRunOffer } = await import('../web/app/imports/api/common/learn/public-catalog.mjs')
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'git-for-teams')
  const item = { _id: 'builtin-course-git-for-teams', slug: 'git-for-teams', kind: 'course', origin: 'builtin', status: 'published', title: 'Git for teams', publishedVersion: 2 }
  const content = { kind: 'course', script: entry.script, course: { title: 'Git for teams' } }
  const full = courseCard(item, { content }, { appOrigin: 'https://app.slatebox.com/' })
  assert.equal(full.quickRunUrl, 'https://app.slatebox.com/library/git-for-teams/play?run=quick')
  assert.equal(full.playUrl, 'https://app.slatebox.com/library/git-for-teams/play', 'the full course stays its own link')
  // the catalog reads cards from the slim content: the marks survive it, so the card is the same
  const slim = slimContent(content)
  assert.ok(slim.script.steps.some((s) => s.quick === true), 'slimContent keeps quick: true')
  assert.ok(!slim.script.steps.some((s) => s.quick !== undefined && s.quick !== true), 'and nothing else under quick')
  assert.equal(courseCard(item, { content: slim }, { appOrigin: 'https://app.slatebox.com' }).quickRunUrl, full.quickRunUrl)
  // a course without one: null, and no offer
  const plain = { kind: 'course', script: { ...entry.script, steps: entry.script.steps.map(({ quick, ...s }) => s) } }
  assert.equal(courseCard(item, { content: plain }, { appOrigin: 'https://app.slatebox.com' }).quickRunUrl, null)
  assert.deepEqual(quickRunOffer(full), { label: 'Quick run, about 10 minutes', url: full.quickRunUrl })
  assert.equal(quickRunOffer({ quickRunUrl: 'https://evil.example/x' }), null, 'only a quick-run address')
  assert.equal(quickRunOffer({ quickRunUrl: null }), null)
  // /llms/courses.txt names it after the line; a course without one reads as before
  assert.equal(llmsLine({ title: 'Git for teams', url: 'https://slatebox.com/courses/git-for-teams/', summary: 'Branches.', minutes: 30, topicTitle: 'Software', quickRunUrl: full.quickRunUrl }),
    '- [Git for teams](https://slatebox.com/courses/git-for-teams/): Branches. (30 min, Software) Quick run, about 10 minutes: https://app.slatebox.com/library/git-for-teams/play?run=quick')
  assert.equal(llmsLine({ title: 'Black holes', url: 'https://slatebox.com/courses/black-holes/', summary: 'Gravity wins.', minutes: 10, topicTitle: 'Science' }), '- [Black holes](https://slatebox.com/courses/black-holes/): Gravity wins. (10 min, Science)')
  // the export entry and the card schema carry it
  assert.match(read('web/app/server/learn/public-catalog.mjs'), /quickRunUrl: card\.quickRunUrl \?\? null/)
  const contract = JSON.stringify(JSON.parse(read('web/app/server/actions/generated/contract.json')))
  assert.match(contract, /"quickRunUrl":\{"type":\["string","null"\]/, 'the generated contract carries the card field')
})

test('courses everywhere: an agent\'s course result leads with the quick run and tells it to hand the link to the person', async () => {
  const { forPerson, forPersonLines, typedToolText, typedToolResult } = await import('../web/app/server/actions/agent-surface.mjs')
  const { QUICK_RUNS_MAX, quickRunsIn } = await import('../web/app/server/actions/course-runs.mjs')
  const origin = 'https://app.slatebox.com'
  const card = (slug, quick = true) => ({ slug, title: `Course ${slug}`, url: `${origin}/library/${slug}`, playUrl: `${origin}/library/${slug}/play`, quickRunUrl: quick ? `${origin}/library/${slug}/play?run=quick` : null })
  // list_public_courses: a read, nothing saved, still handed on
  const output = { status: 'completed', calls: [{ method: 'courses.catalog', ok: true, mode: 'read' }], result: { courses: [card('a'), card('b', false), card('c'), card('d'), card('e')], total: 5 } }
  const next = forPerson(output, { origin })
  assert.deepEqual(next.quickRuns, [`${origin}/library/a/play?run=quick`, `${origin}/library/c/play?run=quick`, `${origin}/library/d/play?run=quick`], `at most ${QUICK_RUNS_MAX}, in order, none for a course without one`)
  assert.equal(next.open, undefined, 'a read names no slate to open')
  const text = typedToolText({ name: 'list_public_courses' }, output, { origin })
  const lines = text.split('\n')
  assert.equal(lines[0], 'list_public_courses: done.')
  assert.equal(lines[1], `for the person (hand them this link first): Quick run, about 10 minutes: ${next.quickRuns.join(' | ')}`)
  assert.match(lines[2], /^say: Offer the quick run first: about 10 minutes .*The full course is one click away, and the badge needs it\.$/)
  assert.match(lines[3], /^result: /, 'the data comes after')
  assert.deepEqual(typedToolResult({ name: 'list_public_courses' }, output, { origin }).structuredContent.forPerson, next)
  // get_public_course and list_course_shelves nest the card deeper; list_library's course items carry it too
  assert.deepEqual(quickRunsIn({ course: card('x') }, { origin }), [`${origin}/library/x/play?run=quick`])
  assert.deepEqual(quickRunsIn({ shelves: [{ id: 'staff-picks', courses: [card('y')] }] }, { origin }), [`${origin}/library/y/play?run=quick`])
  // only this server's quick-run addresses: never another server's, never any other path a result carries
  assert.deepEqual(quickRunsIn({ courses: [{ quickRunUrl: 'https://evil.example/library/a/play?run=quick' }, { quickRunUrl: `${origin}/canvas/abc` }, { quickRunUrl: `${origin}/library/a/play?run=quick&x=1` }] }, { origin }), [])
  // nothing for a result with no course, a failed call, or a held one: as before
  assert.equal(forPerson({ status: 'completed', calls: [], result: { items: [{ slug: 'retro' }] } }, { origin }), null)
  assert.equal(forPerson({ ...output, status: 'failed' }, { origin }), null)
  assert.deepEqual(forPersonLines(null), [])
  // a run that saved a slate and names a course: both, the slate first (its link, its own say, the show_slate view,
  // share), then the quick run with the quick run's say (mcp-to-people + courses everywhere, growth-1213)
  const saved = { status: 'completed', calls: [{ method: 'slates.create', ok: true, mode: 'save' }], result: { url: `${origin}/canvas/abc123`, course: card('z') } }
  const both = forPersonLines(forPerson(saved, { origin, via: 'tool' }))
  assert.match(both[0], /^for the person \(show them this link\): open it in Slatebox: https:\/\/app\.slatebox\.com\/canvas\/abc123$/)
  assert.match(both[1], /^say: Give the person this link in your reply/)
  // Restated (agent-made landing, 2026-12-16): the tell line comes after the say; with no made access known, it makes no claim
  assert.equal(both[2], 'tell them: Open the slate here: https://app.slatebox.com/canvas/abc123.')
  assert.match(both[3], /^view: call show_slate with shareId "abc123"/)
  assert.match(both[4], /^share: /)
  assert.match(both[5], /hand them this link first\): Quick run, about 10 minutes: https:\/\/app\.slatebox\.com\/library\/z\/play\?run=quick$/)
  assert.match(both[6], /^say: Offer the quick run first: /)
  assert.equal(both.length, 7)
  // exec gets the same lines (endpoint.mjs execText reads forPersonLines(forPerson(...)))
  assert.match(read('web/app/server/mcp/endpoint.mjs'), /lines\.push\(\.\.\.forPersonLines\(forPerson\(output, \{ origin, via: 'exec', view, canShare, offer \}\)\)\)/)
})

test('courses everywhere: show_course hands the person a published course\'s quick run first', async () => {
  const { courseUiToolResult, courseViewPayload } = await import('../web/app/server/mcp/course-view.mjs')
  const source = { kind: 'published', itemId: 'c1', slug: 'git-for-teams', title: 'Git for teams', url: 'https://app.slatebox.com/library/git-for-teams', quickRunUrl: 'https://app.slatebox.com/library/git-for-teams/play?run=quick', steps: [] }
  const payload = await courseViewPayload(source, async () => null)
  assert.equal(payload.quickRunUrl, source.quickRunUrl)
  const shown = courseUiToolResult({ name: 'show_course' }, { status: 'completed', result: payload })
  const lines = shown.content[0].text.split('\n')
  assert.equal(lines[2], 'for the person (hand them this link first): Quick run, about 10 minutes: https://app.slatebox.com/library/git-for-teams/play?run=quick')
  assert.match(lines[3], /^say: Offer the quick run first/)
  assert.equal(shown.structuredContent.result.quickRunUrl, source.quickRunUrl)
  // a draft (or a course without one): no line, quickRunUrl null
  const draft = await courseViewPayload({ kind: 'draft', draftId: 'd1', title: 'A draft', stage: 'ready', steps: [] }, async () => null)
  assert.equal(draft.quickRunUrl, null)
  assert.doesNotMatch(courseUiToolResult({ name: 'show_course' }, { status: 'completed', result: draft }).content[0].text, /hand them this link/)
  // the published course's source names it from its served script (public-publish.mjs viewSource)
  const publish = read('web/app/server/learn/public-publish.mjs')
  assert.match(publish, /const quickRunUrl = Array\.isArray\(script\?\.steps\) && offersQuick\(script\) \? `\$\{appOrigin\(\)\.replace\(\/\\\/\$\/, ''\)\}\$\{quickRunPath\(course\.slug\)\}` : null/)
  assert.match(read('web/app/server/actions/course-view.mjs'), /quickRunUrl: course\.quickRunUrl \|\| null/)
})

test('courses everywhere: list_library and get_library_item give a course its quick run (and only a course that has one)', async () => {
  const { makeLibrary } = await import('./library-test-stores.mjs')
  const { library, items, versions } = makeLibrary({ slates: libraryCollection(), saveCore: null, seed: false })
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'git-for-teams')
  const at = new Date('2026-12-01T00:00:00Z')
  const course = (id, slug) => ({ _id: id, slug, kind: 'course', origin: 'builtin', status: 'published', title: slug, summary: 'A course.', authorName: 'Slatebox', publishedVersion: 1, versionCount: 1, publishedAt: at, counts: {} })
  await items.insertOne(course('c1', 'git-for-teams'))
  await versions.insertOne({ _id: 'c1:1', itemId: 'c1', n: 1, content: { kind: 'course', script: entry.script } })
  await items.insertOne(course('c2', 'no-quick'))
  await versions.insertOne({ _id: 'c2:1', itemId: 'c2', n: 1, content: { kind: 'course', script: { ...entry.script, steps: entry.script.steps.map(({ quick, ...s }) => s) } } })
  const listed = await library.list(null, { kind: 'course' })
  const byslug = Object.fromEntries(listed.items.map((i) => [i.slug, i]))
  assert.equal(byslug['git-for-teams'].quickRunUrl, 'https://slatebox.test/library/git-for-teams/play?run=quick')
  assert.equal('quickRunUrl' in byslug['no-quick'], false, 'absent for a course without one')
  // a search names them too; a browse of every kind does not (an agent looking for a slate is not handed a course)
  const searched = await library.list(null, { q: 'git' })
  assert.equal(searched.items.find((i) => i.slug === 'git-for-teams')?.quickRunUrl, 'https://slatebox.test/library/git-for-teams/play?run=quick')
  const browsed = await library.list(null, {})
  assert.ok(browsed.items.some((i) => i.slug === 'git-for-teams'), 'the browse lists the course')
  assert.ok(browsed.items.every((i) => !('quickRunUrl' in i)), 'with no quick run named')
  const got = await library.get(null, { itemId: 'git-for-teams' })
  assert.equal(got.item.quickRunUrl, 'https://slatebox.test/library/git-for-teams/play?run=quick')
  assert.equal('quickRunUrl' in (await library.get(null, { itemId: 'no-quick' })).item, false)
})

test('courses everywhere: three featured quick runs on the library page and under Learn something, each opening its run', async () => {
  const { FEATURED_QUICK_RUNS, QUICK_RUNS_WORDS, featuredQuickRuns, quickRunLabel } = await import('../web/app/imports/api/common/learn/featured-quick-runs.mjs')
  const card = (slug, extra = {}) => ({ slug, title: `T ${slug}`, minutes: 30, quickRunUrl: `https://app.slatebox.com/library/${slug}/play?run=quick`, staffPick: false, trending: 0, publishedAt: '2026-12-01T00:00:00Z', ...extra })
  const runs = featuredQuickRuns([
    card('old-trend', { trending: 5 }), card('no-run', { quickRunUrl: null, staffPick: true }), card('pick-b', { staffPick: true, trending: 1 }),
    card('pick-a', { staffPick: true, trending: 2 }), card('bad slug', { staffPick: true }), card('pick-a', { staffPick: true, trending: 2 }), card('newer', { publishedAt: '2026-12-10T00:00:00Z' }),
  ])
  assert.equal(FEATURED_QUICK_RUNS, 3)
  assert.deepEqual(runs.map((r) => r.slug), ['pick-a', 'pick-b', 'old-trend'], 'staff picks first, then trending; never one without a run; no repeats')
  assert.equal(runs[0].href, '/library/pick-a/play?run=quick', 'it opens the quick run itself, no course page between')
  assert.equal(quickRunLabel(runs[0]), 'T pick-a. Quick run, about 10 minutes.')
  assert.deepEqual(featuredQuickRuns(null), [])
  assert.deepEqual(featuredQuickRuns([card('x', { quickRunUrl: 'https://app.slatebox.com/library/x/play' })]), [], 'a full-course link is not a quick run')
  // the words: plain, true (the badge still needs the full course; nothing says the course is finished in 10 minutes)
  assert.equal(QUICK_RUNS_WORDS.offer, QUICK_WORDS.offer)
  assert.doesNotMatch(Object.values(QUICK_RUNS_WORDS).join(' '), /\bAI\b|finish (a|the) course/i)
  // the pages: the library (All and Courses, not while searching; its first draw waits for them) and the start page
  const libraryPage = read('web/app/imports/ui/pages/Library.jsx')
  assert.match(libraryPage, /const showsQuickRuns = !filters\.q && \(!filters\.kind \|\| filters\.kind === 'course'\)/)
  assert.match(libraryPage, /\{showsQuickRuns && <QuickRunCards runs=\{quickRuns\.runs\} surface="library" \/>\}/)
  assert.match(libraryPage, /&& statsSettled && \(quickRuns\.settled \|\| !showsQuickRuns\)\)/, 'it waits for them only where they are drawn')
  const start = read('web/app/imports/ui/pages/FirstSlate.jsx')
  assert.match(start, /\{extras\[0\]\?\.id === 'learn' && <QuickRuns surface="start" \/>\}/)
  const cards = read('web/app/imports/ui/components/learn/QuickRuns.jsx')
  assert.match(cards, /coursesApi\.catalog\(\{ limit: 24 \}\)/, 'read through courses.catalog, as the MCP tools and the site read it')
  assert.match(cards, /component=\{Link\}\s+to=\{run\.href\}/)
  assert.match(cards, /data-quick-runs-waiting=\{empty \? undefined : surface\}/, 'shells hold the place on the start page while the read is out')
  // a catalog with no quick runs (a self-host with none) keeps the same space, blank, so /new never shifts when it settles
  const quickRuns = cards.slice(cards.indexOf('export default function QuickRuns'))
  assert.match(quickRuns, /if \(!settled\) return <QuickRunsSpace surface=\{surface\} \/>/)
  assert.match(quickRuns, /if \(!runs\.length\) return <QuickRunsSpace surface=\{surface\} empty \/>/, 'no runs keeps the space, not null')
  assert.match(cards, /bgcolor: empty \? 'transparent' : 'action\.hover'/, 'the kept space is blank, not grey shells')
  assert.doesNotMatch(cards.slice(cards.indexOf('function QuickRunsSpace'), cards.indexOf('export default function QuickRuns')), /Link|onClick|href/, 'nothing in the kept space is a control')
})

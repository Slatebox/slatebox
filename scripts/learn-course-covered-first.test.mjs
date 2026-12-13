// Never ask what was not covered (owner 2026-12-13, standing rule): a course may only test what the learner already saw,
// earlier in the same run. Every step with a right answer is a test, graded or not (a badge check's questions, and each
// guess, estimate, practice timeline, tree or flow), and the rule holds for the full course and, apart, for the quick run
// (?run=quick), which skips screens. Only a spectrum, a poll, a reflection or a ranking with no answer may come first.
//
// The library courses carry explicit coverage data (course-coverage.mjs): each test names the facts it needs (its
// factId, factIds, chips', cards' and pieces' facts, and `needs`), each teaching screen names the facts it covers
// (COVERS in its script, checked against what the screen draws). This file compiles every public course, plays both
// runs in the order a learner sees them (course-opening.mjs openingFirst) and fails any test asked before a screen of
// that run covers it. A course built by people or agents has no fact list: course-teach.mjs teachBeforeTest holds it to
// the same rule by its words, as the 'teach-before-test' item its build and its publish run (the author sees why).
import test from 'node:test'
import assert from 'node:assert/strict'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { QUICK_LIMITS, quickSteps } from '../web/app/imports/api/common/learn/course-quick.mjs'
import { coverClaims, coverageLine, coverageProblems, isTest, playedRuns, testStops, withCovers } from '../web/app/imports/api/common/learn/course-coverage.mjs'
import { teachBeforeTest, teachProblemLine } from '../web/app/imports/api/common/learn/course-teach.mjs'
import { quickTeachProblems } from '../web/app/imports/api/common/learn/course-quick-teach.mjs'
import { teachItem } from '../web/app/imports/api/common/learn/course-quality.mjs'

const compiled = new Map(LIBRARY_COURSES.map((e) => [e.slug, compileCourse(e.script, { path: e.steps })]))
const entryOf = (slug) => LIBRARY_COURSES.find((e) => e.slug === slug)
const problemsOf = (entry, script = entry.script) => coverageProblems(script === entry.script ? compiled.get(entry.slug) : compileCourse(script, { path: entry.steps }), { script, path: entry.steps })
/** The script with step `id` moved to just before step `before`. */
const moved = (script, id, before) => {
  const steps = script.steps.filter((s) => s.id !== id)
  steps.splice(steps.findIndex((s) => s.id === before), 0, script.steps.find((s) => s.id === id))
  return { ...script, steps }
}

test('every public course asks only what an earlier screen of the same run covered, in the full course and in the quick run', () => {
  assert.equal(LIBRARY_COURSES.length, 19)
  for (const entry of LIBRARY_COURSES) {
    const out = compiled.get(entry.slug)
    const runs = playedRuns(out, entry.script)
    assert.ok(runs.full, entry.slug)
    // every course over the quick-run length marks one, and it is measured on its own
    if (quickSteps(entry.script).length) assert.ok(runs.quick, `${entry.slug}: the quick run is measured too`)
    const tests = testStops(runs.full, { script: entry.script, path: entry.steps })
    assert.ok(tests.length >= 9, `${entry.slug}: its tests are read (${tests.length})`)
    assert.deepEqual(coverageProblems(out, { script: entry.script, path: entry.steps, runs }).map(coverageLine), [], entry.slug)
  }
})

test('the coverage data is explicit and true: each teaching screen names what it covers, and its screen shows each of those facts', () => {
  for (const entry of LIBRARY_COURSES) {
    const teaching = entry.script.steps.filter((s) => Array.isArray(s.covers) && s.covers.length)
    assert.ok(teaching.length >= 3, `${entry.slug}: COVERS names its teaching screens`)
    for (const step of teaching) assert.ok(!isTest(step), `${entry.slug} ${step.id}: only a teaching screen covers`)
    assert.deepEqual(coverClaims(compiled.get(entry.slug), { script: entry.script, path: entry.steps }), [], entry.slug)
    // every test names a fact it rests on, so nothing can pass by naming nothing
    const runs = playedRuns(compiled.get(entry.slug), entry.script)
    for (const t of testStops(runs.full, { script: entry.script, path: entry.steps })) for (const item of t.items) assert.ok(item.needs.length, `${entry.slug} ${t.stop.id}: names what it needs`)
  }
})

test('the word gate agrees: every answer step of every public course, guesses included, comes after its teaching, in both runs', () => {
  for (const entry of LIBRARY_COURSES) {
    const out = compiled.get(entry.slug)
    const { problems } = teachBeforeTest(out, { script: entry.script, path: entry.steps })
    assert.deepEqual(problems.map(teachProblemLine), [], `${entry.slug} full`)
    assert.deepEqual(quickTeachProblems(out, { script: entry.script, path: entry.steps }).map(teachProblemLine), [], `${entry.slug} quick`)
  }
})

test('the quick runs stay short while they keep their teaching: 15 screens or fewer as played', () => {
  for (const entry of LIBRARY_COURSES) {
    const quick = playedRuns(compiled.get(entry.slug), entry.script).quick
    if (quick) assert.ok(quick.steps.length <= QUICK_LIMITS.screens, `${entry.slug}: ${quick.steps.length} screens`)
  }
})

test('a guess before its teaching screen fails, though it is never scored: its own reveal does not cover it (incident response, 2026-12-13)', () => {
  const entry = entryOf('incident-response')
  // the shape the course had: "2 a.m. sign-in: an incident?" right after the opening, before the room that defines events
  const before = moved(entry.script, 'q-predict-login', 'x-incidents')
  const problems = problemsOf(entry, before)
  for (const run of ['full', 'quick']) {
    const p = problems.find((x) => x.run === run && x.stepId === 'q-predict-login')
    assert.ok(p, `${run}: the guess is asked before it is covered`)
    assert.equal(p.kind, 'predict')
    assert.deepEqual(p.missing, ['inc-f1'])
  }
  assert.match(coverageLine(problems.find((x) => x.stepId === 'q-predict-login')), /^full run, stop \d+ \(q-predict-login, predict\), "Someone signs in.*": inc-f1 not covered before it$/)
  // and the room after it stops drawing the fact (a guess asked first keeps its answer off the one slate), so its claim
  // to cover it is false: the guess's reveal is no teaching screen. The word gate fails the guess as well.
  const out = compileCourse(before, { path: entry.steps })
  assert.deepEqual(coverClaims(out, { script: before, path: entry.steps }).map((c) => [c.stepId, c.factId]), [['x-incidents', 'inc-f1']])
  assert.ok(teachBeforeTest(out, { script: before, path: entry.steps }).problems.some((x) => x.stepId === 'q-predict-login' && x.guess === 'predict'))
  // the course as it plays now: the room first, then the guess
  assert.deepEqual(problemsOf(entry), [])
})

test('a quick run that skips the teaching screen has no coverage in that run, even when the full course has it', () => {
  const entry = entryOf('incident-response')
  // the quick run without the lesson 1 room: its guess and its badge check are asked with nothing covered first
  const script = { ...entry.script, steps: entry.script.steps.map((s) => (s.id === 'x-incidents' ? { ...s, quick: undefined } : s)) }
  const problems = problemsOf(entry, script)
  assert.ok(problems.length > 0)
  assert.ok(problems.every((p) => p.run === 'quick'), 'the full course still covers it')
  assert.ok(problems.some((p) => p.stepId === 'q-predict-login'))
  assert.ok(problems.some((p) => p.stepId === 'c-check-incidents'))
})

test('every kind with a right answer is a test: a guess, an estimate, a practice timeline, tree and flow, a ranking with an answer', () => {
  for (const kind of ['eraCheck', 'check', 'predict', 'estimate', 'timeline', 'tree', 'pipeline']) assert.ok(isTest({ kind }), kind)
  assert.ok(isTest({ kind: 'rank', answer: ['a', 'b'] }))
  for (const kind of ['spectrum', 'poll', 'reflect', 'rank', 'exhibit', 'chapter', 'video', 'artifact']) assert.ok(!isTest({ kind }), kind)
  // the estimates the audit found (AlexNet's 15.3%, the Korean greeting's 15 bytes): each fails when moved before its room
  for (const [slug, id, room] of [['ai-2010-2026', 'q-estimate-alexnet', 'x-alexnet'], ['tokenizer-from-scratch', 'q-hangul-bytes', 'x-bytes'], ['accessibility-for-product-teams', 'q-estimate-contrast', 'x-contrast']]) {
    const entry = entryOf(slug)
    assert.ok(problemsOf(entry, moved(entry.script, id, room)).some((p) => p.stepId === id && p.kind === 'estimate'), `${slug} ${id}`)
  }
})

test('withCovers is checked data: an unknown step or a test that claims to cover throws, so a rename cannot drop coverage', () => {
  const steps = [{ id: 'x1', kind: 'exhibit' }, { id: 'q1', kind: 'predict' }]
  assert.deepEqual(withCovers(steps, { x1: ['f1', 'f1'] })[0].covers, ['f1'])
  assert.throws(() => withCovers(steps, { x9: ['f1'] }), /no step called x9/)
  assert.throws(() => withCovers(steps, { q1: ['f1'] }), /q1 asks a question/)
  // a claim the screen does not show is caught (coverClaims reads the words the room draws)
  const entry = entryOf('incident-response')
  const script = { ...entry.script, steps: entry.script.steps.map((s) => (s.id === 'x-roles' ? { ...s, covers: [...s.covers, 'inc-f1'] } : s)) }
  assert.deepEqual(coverClaims(compileCourse(script, { path: entry.steps }), { script, path: entry.steps }).map((c) => [c.stepId, c.factId]), [['x-roles', 'inc-f1']])
})

test('a course built by people or agents is held to the same rule: a guess before the exhibit that teaches it fails its build and publish item, with words the author can act on', () => {
  // a public course has no fact list: the word gate reads what each stop shows
  const script = { steps: [
    { id: 'p1', kind: 'predict', interactionId: 'p1', prompt: 'Who launched the first satellite?', choices: ['The Soviet Union', 'The United States'], answer: 'The Soviet Union', reveal: 'The Soviet Union launched it.' },
    { id: 'x1', kind: 'exhibit', title: 'Sputnik 1', whatChanged: 'The Soviet Union launched Sputnik 1.' },
    { id: 'p2', kind: 'predict', interactionId: 'p2', prompt: 'Who launched the first satellite?', choices: ['The Soviet Union', 'The United States'], answer: 'The Soviet Union', reveal: 'The Soviet Union launched it.' },
  ] }
  const stub = { tour: { steps: [{ id: 'p1', kind: 'predict' }, { id: 'x1', kind: 'exhibit' }, { id: 'p2', kind: 'predict' }] }, slates: [{ nodes: [{ id: 'p1__prompt', text: 'Who launched the first satellite?' }, { id: 'x1__story', text: 'The Soviet Union launched Sputnik 1.' }] }] }
  const { checked, problems } = teachBeforeTest(stub, { script })
  assert.equal(checked, 2, 'both guesses are read')
  assert.deepEqual(problems.map((p) => [p.stepId, p.guess]), [['p1', 'predict']], 'the guess before the room fails; the one after it passes')
  const item = teachItem(stub, { script })
  assert.equal(item.pass, false)
  assert.equal(item.severity, 'error')
  assert.match(item.detail, /1 of 2 questions and guesses ask what was not taught before them: stop 1 \(p1, a guess\), "Who launched the first satellite\?"/)
  assert.match(item.fixHint, /A course may only ask what an earlier stop taught/)
  assert.match(item.fixHint, /A guess counts too/)
})

test('the public builder mends a guess asked before its section\'s first exhibit: it moves after that exhibit, and the author is told', async () => {
  const { createSourceVerifier } = await import('../web/app/server/learn/source-verify.mjs')
  const { compileDraft, confirmedSources, partsFromDraft, scriptFrom, taughtFirstNote, teachFirst } = await import('../web/app/server/learn/public-builder.mjs')
  const { CANDIDATES, DRAFT, webFetch } = await import('./public-builder-fixture.mjs')
  const sources = confirmedSources(await createSourceVerifier({ fetchUrl: async (url) => webFetch(url), sleep: async () => {} }).verifySources(CANDIDATES))
  const d = structuredClone(DRAFT)
  // the agent wrote the guess first, as the old prompt asked ("the one question asked before its teaching")
  const steps = d.sections[0].steps
  const [guess] = steps.splice(steps.findIndex((s) => s.kind === 'predict'), 1)
  steps.splice(1, 0, guess)
  const parts = partsFromDraft(d, { sources }).parts
  const asked = (ps) => {
    const made = scriptFrom(ps, { sources })
    return teachBeforeTest(compileDraft(made.script, made.path).compiled, { script: made.script, path: made.path }).problems.filter((p) => p.guess)
  }
  assert.ok(asked(parts).some((p) => p.prompt === 'Who launched the first satellite?'), 'asked before the room that teaches it')
  const out = teachFirst(parts, { sources, minutes: 10 })
  assert.deepEqual(asked(out.parts), [])
  const s1 = out.parts.find((p) => p.sectionId === 's1').steps
  assert.ok(s1.findIndex((s) => s.kind === 'predict') > s1.findIndex((s) => s.kind === 'exhibit' && s.title === 'Sputnik 1'), 'the guess now follows the Sputnik room')
  const said = taughtFirstNote(out.taught, out.parts.map((p) => ({ sectionId: p.sectionId, title: p.title })))
  assert.match(said, /^So no question asks about something before the course teaches it, I made /)
  // its reveal stays off the slate: only the room's own words teach it
  for (const p of out.parts) for (const s of p.steps) assert.ok(!(s.keyFacts || []).includes(guess.reveal))
})

test('the teaching lines no fact names stay on a screen before the question that rests on them, in every run that asks it (2026-12-13 review)', async () => {
  const { teachText, visibleByStop } = await import('../web/app/imports/api/common/learn/course-teach.mjs')
  // each of these questions names a fact that does not hold its whole answer: the rest is a key fact line written for
  // it, which the fact-based check above cannot see. Dropping one of these lines must fail here.
  const LINES = [
    ['gpt-from-scratch', 'q-predict-softmax', 'A softmax turns scores into weights that add up to 1'],
    ['tokenizer-from-scratch', 'q-predict-replace', 'a token can end halfway through a multi-byte character'],
    ['bigrams-to-mlp', 'q-table-explodes', 'A counting table needs one row for every possible context'],
    ['transformer-visually', 'c-check-output~q3', 'e to the 0.5 is about 1.65, e to the 1 about 2.72'],
  ]
  for (const [slug, stopId, line] of LINES) {
    const entry = entryOf(slug)
    const out = compiled.get(slug)
    const seen = visibleByStop(out, { script: entry.script, path: entry.steps })
    const words = new Map()
    out.tour.steps.forEach((stop, i) => { const b = String(stop.id).split('~')[0]; words.set(b, `${words.get(b) || ''} \n ${seen[i] || ''}`) })
    let asked = 0
    for (const [run, tour] of Object.entries(playedRuns(out, entry.script))) {
      const at = tour.steps.findIndex((s) => s.id === stopId)
      if (at < 0) continue
      asked += 1
      const before = tour.steps.slice(0, at).map((s) => words.get(String(s.id).split('~')[0]) || '').join(' \n ')
      assert.ok(before.includes(teachText(line)), `${slug} ${run} run: "${line}" is on a screen before ${stopId}`)
    }
    assert.ok(asked > 0, `${slug}: ${stopId} is a stop of the course`)
  }
})

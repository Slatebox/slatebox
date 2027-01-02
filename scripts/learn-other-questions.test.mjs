// The library courses' other questions (library-courses/<slug>.questions.mjs): what the second and the third attempt at a
// badge check ask (server/learn/check-guide.mjs). Each stands in the first one's place, on the first one's board, so it
// must prove the same thing, have one right answer, and be taught before it is asked, in the full run and in the quick
// run. The words are checked here. That each has one right answer was checked by hand: every question answered from the
// course's own text without its key, then compared (2026-12-25).
import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { withOtherQuestions } from '../web/app/imports/api/common/learn/library-courses/other-questions.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { askedSize, textHeight } from '../web/app/imports/api/common/learn/course-layout.mjs'
import { factIdsOf, teachBeforeTest, teachProblemLine } from '../web/app/imports/api/common/learn/course-teach.mjs'
import { quickTeachProblems } from '../web/app/imports/api/common/learn/course-quick-teach.mjs'
import { compiledCourse, coursePackContent } from '../web/app/server/learn/course-pack.mjs'
import { formFor, poolProblems, questionAt } from '../web/app/server/learn/check-guide.mjs'
import { groupMembers } from '../web/app/imports/api/common/learn/course-stations.mjs'

/** How many other questions each place has: a second and a third attempt ask two different ones. */
const EACH = 2
const checksOf = (entry) => entry.steps.filter((step) => step.kind === 'check')
const written = LIBRARY_COURSES.filter((entry) => checksOf(entry).some((step) => step.questions.some((q) => q.alternates)))
const places = (entry) => checksOf(entry).flatMap((step) => step.questions.map((first, i) => ({ step, first, others: first.alternates || [], at: `${entry.slug} ${step.stepId} question ${i + 1}` })))
const norm = (words) => String(words).toLowerCase().replace(/[^a-z0-9.%-]+/g, ' ').trim()

/** The parts of a question, counted: the board an attempt asks is the one the slate already holds. */
const shape = (q) => ({
  type: q.type, choices: q.choices?.length, picks: Array.isArray(q.answer) ? q.answer.length : undefined, targets: q.targets?.length, pairs: q.pairs?.length, items: q.items?.length,
  chips: q.chips?.length, parents: q.parents?.length, toPlace: q.parents?.filter((p) => p.place).length, cards: q.cards?.length, slots: q.slots?.length, pieces: q.pieces?.length,
})
/** Every label a board draws, by its kind. */
const labels = (q) => ({ choice: q.choices || [], target: q.targets || [], pair: (q.pairs || []).map((p) => p.item), item: q.items || [], chip: (q.chips || []).map((c) => c.label), parent: (q.parents || []).map((p) => p.label), card: (q.cards || []).map((c) => c.label), piece: (q.pieces || []).map((p) => p.label) })
const ROOM = { choice: 60, target: 60, pair: 60, item: 60, chip: 48, parent: 44, card: 60, piece: 44 }
/** A question and its answer as one string: two questions of a place never ask for the same thing in the same way. */
const keyOf = (q) => JSON.stringify([q.answer, (q.pairs || []).map((p) => [norm(p.item), norm(p.target)]).sort(), (q.items || []).map(norm), (q.chips || []).map((c) => [norm(c.label), c.at]).sort(), (q.cards || []).map((c) => norm(c.label)).sort(), (q.pieces || []).filter((p) => p.slot).map((p) => norm(p.label))])

/** The board a question makes, as a check group draws it. */
const boardOf = (q) => groupMembers({ id: 'check', kind: 'eraCheck', title: 'Check', questions: [q] }, new Map())[0].build({ checks: new Map() })
/** How far the nearest place a marker snaps to is from the answer: a line that snaps past its own answer can't be answered. */
function missedBy(q) {
  const { axis, behaviour } = boardOf(q).model
  if (axis.scale === 'log') return 0
  const step = behaviour.rules.find((r) => r.kind === 'axisSnap')?.step ?? axis.tick / 10
  return Math.abs(axis.min + Math.round((q.answer - axis.min) / step) * step - q.answer)
}

/** What is wrong with a course's other questions, one line each. */
export function otherQuestionProblems(entry) {
  const out = []
  for (const { first, others, at } of places(entry)) {
    if (others.length !== EACH) { out.push(`${at}: ${others.length} other questions, not ${EACH}`); continue }
    out.push(...poolProblems(first, at))
    const all = [first, ...others]
    if (new Set(all.map((q) => norm(q.prompt))).size !== all.length && first.type !== 'tree') out.push(`${at}: two of its questions have the same words`)
    if (first.type !== 'truefalse' && new Set(all.map(keyOf)).size !== all.length) out.push(`${at}: two of its questions have the same answer in the same words`)
    if (first.type === 'estimate' && new Set(all.map((q) => q.answer)).size !== all.length) out.push(`${at}: two of its numbers are the same`)
    others.forEach((q, i) => {
      const here = `${at}, form ${i + 2}`
      if (JSON.stringify(shape(q)) !== JSON.stringify(shape(first))) out.push(`${here}: another shape: ${JSON.stringify(shape(q))} for ${JSON.stringify(shape(first))}`)
      const size = boardOf(first).size, mine = boardOf(q).size
      if (size && (mine.width > size.width * 1.02 || mine.height > size.height * 1.02)) out.push(`${here}: its board is ${Math.round(mine.width)} by ${Math.round(mine.height)}, the first one's ${Math.round(size.width)} by ${Math.round(size.height)}`)
      if (q.type === 'estimate' && missedBy(q) > (q.tolerance?.full && q.tolerance.kind === 'abs' ? q.tolerance.full : 1e-6)) out.push(`${here}: the marker can't stand on ${q.answer}`)
      const own = labels(first)
      for (const [kind, list] of Object.entries(labels(q))) for (const label of list) if (label.length > Math.max(ROOM[kind], ...own[kind].map((l) => l.length))) out.push(`${here}: the ${kind} "${label}" is ${label.length} characters`)
      if (q.prompt.length > Math.max(170, first.prompt.length)) out.push(`${here}: the question is ${q.prompt.length} characters`)
      if (!q.explain || q.explain.length > 240) out.push(`${here}: a reason of one or two sentences (${q.explain?.length || 0} characters)`)
      if (/\bAI\b/.test(`${q.prompt} ${q.explain}`) && !/ai|gpt|transformer|backprop|bigram|token|evals|agents/.test(entry.slug)) out.push(`${here}: "agent", not "AI"`)
      if (/ {2}|\bcolour|\borganis|\u2014|\s$/.test(`${q.prompt} ${q.explain}`)) out.push(`${here}: spelling or spaces`)
    })
  }
  return out
}

test('the other questions: two for each place, the same kind and shape, about the same facts, with a reason', () => {
  // a course whose questions are written has them wired: <slug>.questions.mjs beside its entry
  const files = readdirSync(new URL('../web/app/imports/api/common/learn/library-courses/', import.meta.url)).filter((f) => f.endsWith('.questions.mjs')).map((f) => f.replace('.questions.mjs', ''))
  assert.ok(files.length >= 1)
  assert.deepEqual(written.map((entry) => entry.slug).sort(), files.sort())
  assert.deepEqual(written.flatMap(otherQuestionProblems), [])
})

test('each is taught before it is asked, in the full run and in the quick run', () => {
  for (const entry of written) {
    const compiled = compileCourse(entry.script, { path: entry.steps })
    const { checked, problems } = teachBeforeTest(compiled, { script: entry.script, path: entry.steps })
    assert.ok(checked >= places(entry).length * (1 + EACH), `${entry.slug}: the other questions are read too (${checked})`)
    assert.deepEqual(problems.map(teachProblemLine), [], `${entry.slug} full`)
    assert.deepEqual(quickTeachProblems(compiled, { script: entry.script, path: entry.steps }).map(teachProblemLine), [], `${entry.slug} quick`)
  }
})

test('a question about a fact taught later is caught (the control)', () => {
  const entry = LIBRARY_COURSES.find((e) => e.slug === 'ransomware-tabletop')
  const steps = structuredClone(entry.steps)
  const later = steps.find((s) => s.stepId === 'after').facts[0]
  const q = steps.find((s) => s.stepId === 'check-prepare').questions[2]
  q.alternates[0] = { ...q.alternates[0], factId: later.id }
  const { problems } = teachBeforeTest(compileCourse(entry.script, { path: steps }), { script: entry.script, path: steps })
  assert.equal(problems.length, 1)
  assert.match(poolProblems(q, 'Check')[0], /the same facts/)
})

test('the answers of an attempt show no pattern: True and False both occur, the right choice stands in every place', () => {
  const out = []
  for (const entry of written) {
    const others = places(entry).flatMap((p) => p.others)
    const said = others.filter((q) => q.type === 'truefalse').map((q) => q.answer)
    if (said.length >= 4) for (const answer of [true, false]) if (said.filter((a) => a === answer).length < said.length * 0.3) out.push(`${entry.slug}: ${answer} ${said.filter((a) => a === answer).length} of ${said.length}`)
    const singles = others.filter((q) => q.type === 'single')
    if (singles.length < 6) continue
    const at = singles.map((q) => q.choices.indexOf(q.answer))
    if (new Set(at).size < 3 || [...new Set(at)].some((place) => at.filter((a) => a === place).length > singles.length * 0.6)) out.push(`${entry.slug}: the right choice stands at ${at.join(' ')}`)
    const longest = singles.filter((q) => q.choices.every((c) => c === q.answer || c.length < q.answer.length))
    if (longest.length > singles.length * 0.6) out.push(`${entry.slug}: the right choice is the longest in ${longest.length} of ${singles.length}: ${longest.map((q) => q.answer).join(' | ')}`)
  }
  assert.deepEqual(out, [])
})

test('nothing of them reaches what everyone may read, and the course keeps its version', () => {
  const out = []
  for (const entry of written) {
    const { content, secrets } = coursePackContent(entry)
    const before = coursePackContent({ ...entry, steps: entry.steps.map((s) => (s.questions ? { ...s, questions: s.questions.map((q) => questionAt(q, 0)) } : s)) })
    assert.deepEqual({ content, secrets }, before, `${entry.slug}: the same version with and without them`)
    const said = JSON.stringify(content)
    for (const { others, at } of places(entry)) for (const q of others) if (said.includes(JSON.stringify(q.prompt).slice(1, -1))) out.push(`${at}: "${q.prompt}" is in the course`)
    // the control: a check's own title is found the same way
    assert.ok(said.includes(JSON.stringify(checksOf(entry)[0].title).slice(1, -1)))
  }
  assert.deepEqual(out, [])
})

test('attempts one, two and three ask three different questions in every place', () => {
  for (const entry of written) for (const step of checksOf(entry)) {
    const asked = [1, 2, 3].map((n) => formFor(step.questions, n).map((pick, i) => questionAt(step.questions[i], pick).prompt))
    asked[0].forEach((_, i) => assert.equal(new Set(asked.map((form) => form[i])).size, 3, `${entry.slug} ${step.stepId} question ${i + 1}`))
  }
})

test('a longer question stands in the first one\'s place: smaller by as much as it takes, on a computer and a phone', () => {
  let smaller = 0
  for (const entry of written) {
    const slates = compiledCourse(entry).slates, boards = slates.flatMap((s) => s.boards), notes = new Map(slates.flatMap((s) => s.nodes.map((n) => [n.id, n])))
    for (const { step, first, others, at } of places(entry)) {
      const board = boards.filter((b) => b.pathStepId === step.stepId && b.role === 'era-check')[step.questions.indexOf(first)]
      const note = notes.get(board?.prompt)
      if (!note || step.questions.length < 2) continue
      const look = { family: note.style.fontFamily, size: note.style.fontSize, weight: note.style.fontWeight }
      for (const place of [{ ...note, look }, { ...board.phone.notes[board.prompt], look: { ...look, size: board.phone.notes[board.prompt].size } }]) for (const other of others) {
        const size = askedSize(other.prompt, place.look, place.width, place.height), room = place.height + 0.585 * place.look.size
        assert.ok(textHeight(other.prompt, { ...place.look, size }, place.width) <= room, `${at}: "${other.prompt}" runs into its board`)
        assert.ok(size >= place.look.size * 0.6)
        if (size < place.look.size) smaller += 1
      }
    }
  }
  assert.ok(smaller > 50, `the longer ones: ${smaller}`)
})

test('withOtherQuestions refuses a check or a place that is not there', () => {
  const steps = [{ kind: 'check', stepId: 'c1', questions: [{ type: 'truefalse', prompt: 'One.', answer: true, factId: 'f1' }] }]
  assert.throws(() => withOtherQuestions(steps, { c2: [[]] }), /no check called c2/)
  assert.throws(() => withOtherQuestions(steps, { c1: [[], []] }), /has 1 questions, not 2/)
  const [step] = withOtherQuestions(steps, { c1: [[{ type: 'truefalse', prompt: 'Two.', answer: false }]] })
  assert.deepEqual(step.questions[0].alternates, [{ type: 'truefalse', prompt: 'Two.', answer: false, factId: 'f1' }])
  assert.equal(steps[0].questions[0].alternates, undefined, 'the first list stays as it was')
  assert.deepEqual(factIdsOf(step.questions[0].alternates[0]), ['f1'])
})

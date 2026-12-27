// A5, per-learner answers on a course slate (a course IS a slate): every feedback piece is a smart component, and a
// learner answers it as their own.
//   - answers are kept per learner (learnResponses, '<enrollment>:<componentId>') and never written to the slate: the
//     compiled course (its boards, their chips) and the library version are byte-identical after every answer;
//   - the reveal text reaches the browser only after the learner answers: never in the compiled client slates, the
//     version, the course state before answering, or another learner's state;
//   - learn.tally sends aggregates only (counts by column and a total), as the tally rule says (after-answer, always,
//     host);
//   - grading on the server against the compiled keys matches today's results on the existing check fixtures: every
//     predict and check choice of both library courses, and the era checks' graded attempts;
//   - useComponentTaking replaces useCheckTaking: one hook answers a course component (learn.respond with a
//     componentId, learn.tally) and an ordinary slate's knowledge check (its attempt), never a slate save.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { gradeQuiz, readPlacements } from 'slateboxjs/workshops/model'
import { AI_2010_2026_CLASSIC, SECURITY_AWARENESS_CLASSIC } from './fixtures/classic-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { keyFactsByExhibit } from '../web/app/imports/api/common/learn/course-teach.mjs'
import { gradeAnswer, questionChoices, scriptFromCourse, splitScript } from '../web/app/imports/api/common/learn/course-script.mjs'
import { coursePackContent, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { checkSlateId, courseKey, createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { componentsOf, gradeComponent, legacyAnswer, packCompiled, readComponentAnswer, releaseFor, tallyOf } from '../web/app/server/learn/component-answers.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import enrollActions from '../web/app/server/actions/learn-enroll.mjs'
import {
  answersOnDrop, courseAttempt, courseTransport, everyQuestionAnswered, revealChanges, wantsTally, withTally,
} from '../web/app/imports/api/common/learn/component-taking.mjs'
import { libraryCollection, matches } from './library-test-stores.mjs'

// The server mechanics here are proven over every classic kind on the courses as they were before round 2 (frozen
// fixtures); the live round 2 courses play end to end in learn-course-slate-play.test.mjs and learn-round2-answers.
const AI = AI_2010_2026_CLASSIC
const SEC = SECURITY_AWARENESS_CLASSIC
const scriptOf = (entry) => entry.script || scriptFromCourse(entry)
const compiledOf = (entry) => compileCourse(scriptOf(entry), { path: entry.steps })
const AI_ITEM = 'builtin-course-ai-2010-2026'
const SEC_ITEM = 'builtin-course-security-awareness'
const grade = { read: readPlacements, quiz: gradeQuiz }
const person = (userId) => ({ kind: 'person', userId })

function store(rows = []) {
  const c = libraryCollection(rows)
  c.deleteMany = async (selector) => {
    const before = c.docs.length
    for (let i = c.docs.length - 1; i >= 0; i -= 1) if (matches(c.docs[i], selector)) c.docs.splice(i, 1)
    return { deletedCount: before - c.docs.length }
  }
  return c
}

async function world({ reviewers = ['admin'], courses = [AI, SEC] } = {}) {
  let clock = Date.parse('2026-12-03T12:00:00Z')
  const now = () => clock
  const items = store(); const versions = store(); const events = store(); const secrets = store()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now, courses })
  const progress = createLearnProgress({ collection: store(), now })
  const attemptsCol = store()
  const attempts = createLearnAttempts({ collection: attemptsCol, now })
  const enrollments = store(); const responses = store()
  const svc = createEnrollments({
    enrollments, responses, items, versions, secrets, progress, attempts, grade, now,
    isReviewer: async (id) => reviewers.includes(id), appOrigin: () => 'https://app.test',
    compiledFallback: createCompiledFallback({ courses }),
  })
  return { svc, items, versions, secrets, enrollments, responses, progress, attemptsCol, tick: (ms) => { clock += ms } }
}

/** The placements that put a one-question component's chip in column `laneId`. */
const chipIn = (component, laneId) => ({ placements: [{ cardId: component.model.quiz.questions[0].cards[0], laneId, index: 0 }] })

/** The placements that answer a quiz board right, from its keys. */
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

const COMPILED = { ai: compiledOf(AI), sec: compiledOf(SEC) }
const PACKED = { ai: packCompiled(COMPILED.ai), sec: packCompiled(COMPILED.sec) }
const COMPONENTS = { ai: componentsOf(PACKED.ai.content, PACKED.ai.secrets), sec: componentsOf(PACKED.sec.content, PACKED.sec.secrets) }
const byKind = (which, kind) => [...COMPONENTS[which].values()].filter((c) => c.kind === kind)
const AI_SECRETS = splitScript(scriptOf(AI)).secrets
// What the lesson itself says in public (every step but the questions, and the key facts its rooms draw: teach before
// you test, course-teach.mjs): an explanation may repeat a sentence of it.
const QUESTION_KINDS = new Set(['poll', 'confidence', 'predict', 'check', 'eraCheck', 'reflect'])
const lessonOf = (entry) => JSON.stringify([...splitScript(scriptOf(entry)).script.steps.filter((s) => !QUESTION_KINDS.has(s.kind)), ...keyFactsByExhibit(scriptOf(entry), entry.steps || []).values()])
const LESSON = { ai: lessonOf(AI), sec: lessonOf(SEC) }

// ---- the compiled course, split: what the browser may hold and what only the server reads -------------------------

test('every board of a compiled course is a component by its id; the client half holds no key, reveal or explanation', () => {
  for (const which of ['ai', 'sec']) {
    const boards = COMPILED[which].slates.flatMap((s) => s.boards)
    assert.equal(COMPONENTS[which].size, boards.length, which)
    const client = JSON.stringify(PACKED[which].content)
    assert.ok(!('keys' in PACKED[which].content) && !('releases' in PACKED[which].content), which)
    for (const [id, release] of Object.entries(COMPILED[which].releases)) {
      if (release.reveal) assert.ok(!client.includes(release.reveal), `${id}: the reveal is not in the client slates`)
      // an explanation is never on a board, and nowhere on the client slates unless the lesson itself says the same
      // words (a short one may also be a sentence of a source card, as in the Security course)
      const boards = JSON.stringify(PACKED[which].content.slates.map((s) => s.boards))
      for (const words of Object.values(release.explain || {})) {
        assert.ok(!boards.includes(words), `${id}: an explanation is not on any board`)
        if (!LESSON[which].includes(words)) assert.ok(!client.includes(words), `${id}: an explanation is not on the client slates`)
      }
    }
    for (const c of COMPONENTS[which].values()) {
      if (c.kind === 'predict' || c.kind === 'check' || c.kind === 'eraCheck') assert.ok(c.keys, `${c.id} has its keys server side`)
    }
  }
  const kinds = new Set([...COMPONENTS.ai.values()].map((c) => c.kind))
  // every kind of the course's feedback, and the finale's "Was this worth your time?" (u08: a rating board, never tallied)
  assert.deepEqual([...kinds].sort(), ['check', 'confidence', 'eraCheck', 'poll', 'predict', 'rating', 'reflect'])
  for (const c of byKind('ai', 'rating')) assert.deepEqual([c.tally, c.keys, c.release], [null, null, null], `${c.id}: a rating is the learner's own`)
  for (const c of byKind('ai', 'predict')) assert.equal(c.reveal.length, 1, `${c.id} names its reveal note`)
  for (const c of [...byKind('ai', 'poll'), ...byKind('ai', 'confidence')]) assert.equal(c.tally, 'after-answer', c.id)
})

// ---- grading parity: today's results on the existing fixtures ------------------------------------------------------

test('grading on the server against the compiled keys matches today for every predict and check choice of both courses', () => {
  let compared = 0
  for (const c of [...byKind('ai', 'predict'), ...byKind('ai', 'check')]) {
    const step = scriptOf(AI).steps.find((s) => s.id === c.stepId)
    const secret = AI_SECRETS[step.interactionId]
    const choices = step.kind === 'predict' ? step.choices : questionChoices(step.question)
    const multi = step.kind === 'check' && step.question.type === 'multi'
    const answers = multi
      ? Array.from({ length: (1 << choices.length) - 1 }, (_, mask) => choices.map((_, i) => i).filter((i) => ((mask + 1) >> i) & 1))
      : choices.map((_, i) => i)
    for (const answer of answers) {
      const today = gradeAnswer(secret, answer).correct
      const placements = multi
        ? answer.map((i, j) => ({ cardId: c.model.quiz.questions[0].cards[j], laneId: 'c' + (i + 1), index: 0 }))
        : [{ cardId: c.model.quiz.questions[0].cards[0], laneId: 'c' + (answer + 1), index: 0 }]
      const clean = readComponentAnswer(c, { placements }, grade)
      const marked = gradeComponent(c, clean, grade)
      assert.equal(marked.score === marked.max, today, `${c.id} answer ${JSON.stringify(answer)}`)
      assert.deepEqual(legacyAnswer(c, clean), answer, `${c.id}: the row keeps the answer as the results read it`)
      compared += 1
    }
  }
  assert.ok(compared >= 30, `compared ${compared} answers`)
})

test('era checks grade the same on the course slate as on today\'s check boards, for right, wrong and mixed answers', () => {
  let compared = 0
  for (const [which, entry] of [['ai', AI], ['sec', SEC]]) {
    const { content, secrets } = coursePackContent(entry)
    for (const c of byKind(which, 'eraCheck')) {
      const old = content.steps[c.pathStepId].slate.creative.model.workshop
      const oldKeys = secrets.keys[c.pathStepId]
      // the same chip on both boards is the chip with the same words in the same question (the compiled ids say nothing)
      const label = (board, id) => board.cards.find((card) => card.id === id).label
      const toNew = (placements) => placements.map((p) => {
        const q = old.quiz.questions.find((x) => x.cards.includes(p.cardId))
        const stage = c.model.quiz.questions.find((x) => x.qid === q.qid)
        // chips with the same words (multi picks) are matched by their turn among them
        const twins = q.cards.filter((id) => label(old, id) === label(old, p.cardId))
        const mine = stage.cards.filter((id) => label(c.model, id) === label(old, p.cardId))
        return { ...p, cardId: mine[twins.indexOf(p.cardId)] }
      })
      const right = rightPlacements(old, oldKeys)
      const shifted = old.quiz.questions.flatMap((q) => q.cards.map((cardId, j) => ({ cardId, laneId: q.lanes[(j + 1) % q.lanes.length], index: 0 })))
      const half = [...right.filter((p) => old.quiz.questions.findIndex((q) => q.cards.includes(p.cardId)) % 2 === 0), ...shifted.filter((p) => old.quiz.questions.findIndex((q) => q.cards.includes(p.cardId)) % 2 === 1)]
      for (const placements of [right, shifted, half]) {
        const today = gradeQuiz(old, placements, oldKeys)
        const now = gradeComponent(c, readComponentAnswer(c, { placements: toNew(placements) }, grade), grade)
        assert.equal(now.score, today.score, `${c.id}: score`)
        assert.equal(now.max, today.max, `${c.id}: max`)
        assert.deepEqual(now.perQuestion.map((q) => [q.qid, q.correct]), today.perQuestion.map((q) => [q.qid, q.correct]), `${c.id}: per question`)
        compared += 1
      }
      assert.equal(gradeComponent(c, readComponentAnswer(c, { placements: toNew(right) }, grade), grade).percent, 100, `${c.id}: right is 100%`)
    }
  }
  assert.ok(compared >= 24, `compared ${compared}`)
})

// ---- per learner, never on the slate ---------------------------------------------------------------------------------

test('answers are saved for each learner, keyed by componentId, and never written to the slate or the version', async () => {
  const w = await world()
  const ann = person('ann'); const bob = person('bob')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  await w.svc.enroll(bob, { itemId: AI_ITEM })
  const before = { versions: JSON.stringify(w.versions.docs), secrets: JSON.stringify(w.secrets.docs), compiled: JSON.stringify(PACKED.ai) }
  const poll = byKind('ai', 'poll')[0]
  await w.svc.step(ann, { itemId: AI_ITEM, stepId: poll.stepId })
  w.tick(3_000)
  const out = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'c2') })
  assert.equal(out.componentId, poll.id)
  assert.equal(out.stepId, poll.stepId)
  assert.equal(out.correct, null)
  await w.svc.respond(bob, { itemId: AI_ITEM, stepId: poll.stepId, componentId: poll.id, answer: chipIn(poll, 'c1') })
  const rows = w.responses.docs.filter((r) => r.componentId === poll.id)
  assert.deepEqual(rows.map((r) => r._id).sort(), [`${courseKey(AI_ITEM)}:ann:${poll.id}`, `${courseKey(AI_ITEM)}:bob:${poll.id}`])
  const annRow = rows.find((r) => r.userId === 'ann')
  assert.deepEqual(annRow.placements, chipIn(poll, 'c2').placements)
  assert.equal(annRow.answer, 1, 'the poll keeps the chosen column\'s index for the results')
  assert.equal(annRow.stopId, poll.stepId)
  assert.equal(annRow.msOnStep, 3_000)
  // answering again replaces the answer, keeps the first, counts the change
  await w.svc.respond(ann, { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'c3') })
  const again = w.responses.docs.find((r) => r._id === annRow._id)
  assert.equal(again.answer, 2)
  assert.equal(again.firstAnswer, 1)
  assert.equal(again.changes, 1)
  // nothing of either learner's reached the slate, the version or the pack
  assert.equal(JSON.stringify(w.versions.docs), before.versions)
  assert.equal(JSON.stringify(w.secrets.docs), before.secrets)
  assert.equal(JSON.stringify(PACKED.ai), before.compiled)
  const fallback = await createCompiledFallback({ courses: [AI, SEC] })(w.items.docs.find((i) => i._id === AI_ITEM), w.versions.docs.find((v) => v.itemId === AI_ITEM))
  const board = componentsOf(fallback.content, fallback.secrets).get(poll.id).model
  assert.ok(board.cards.every((card) => card.laneId === 'tray'), 'every chip still sits in the tray on the board everyone sees')
  // each learner reads only their own
  const annState = await w.svc.state(ann, { itemId: AI_ITEM })
  const bobState = await w.svc.state(bob, { itemId: AI_ITEM })
  assert.deepEqual(annState.components[poll.id].placements, chipIn(poll, 'c3').placements)
  assert.deepEqual(bobState.components[poll.id].placements, chipIn(poll, 'c1').placements)
  // refusals: an unknown component, a component at another step, a chip left in the tray, words on a board of chips
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, componentId: 'nope__board', answer: chipIn(poll, 'c1') }), { code: 'not_found' })
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, stepId: 'q-start-confidence', componentId: poll.id, answer: chipIn(poll, 'c1') }), { code: 'not_found' })
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'tray') }), { code: 'invalid_request' })
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, componentId: poll.id, answer: { placements: [{ cardId: 'someone-else', laneId: 'c1' }] } }), { code: 'invalid_request' })
  await assert.rejects(w.svc.respond(person('cat'), { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'c1') }), { code: 'not_enrolled' })
})

test('the reveal text reaches the browser only after the learner answers, and only theirs', async () => {
  const w = await world()
  const ann = person('ann'); const bob = person('bob')
  const first = await w.svc.enroll(ann, { itemId: AI_ITEM })
  await w.svc.enroll(bob, { itemId: AI_ITEM })
  const predict = byKind('ai', 'predict')[0]
  const words = COMPILED.ai.releases[predict.id].reveal
  assert.ok(words.length > 10)
  assert.ok(!JSON.stringify(first).includes(words), 'not in the course as enrolled')
  assert.ok(!JSON.stringify(w.versions.docs).includes(words), 'not in the library version a browser reads')
  assert.ok(!JSON.stringify(await w.svc.state(ann, { itemId: AI_ITEM })).includes(words), 'not in the state before answering')
  assert.equal(releaseFor(predict, { answered: false }), null, 'nothing is released without an answer')
  // a wrong guess still releases it (predict-then-reveal), with the notes it is drawn into
  const step = scriptOf(AI).steps.find((s) => s.id === predict.stepId)
  const right = AI_SECRETS[step.interactionId].answer
  const wrong = (right + 1) % step.choices.length
  const out = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: predict.id, answer: chipIn(predict, 'c' + (wrong + 1)) })
  assert.equal(out.correct, false)
  assert.equal(out.release.reveal.text, words)
  assert.deepEqual(out.release.reveal.notes, predict.reveal)
  assert.equal(out.reveal, words)
  assert.deepEqual(revealChanges(out.release), predict.reveal.map((id) => ({ id, text: words, opacity: 1 })))
  assert.equal((await w.svc.respond(ann, { itemId: AI_ITEM, componentId: predict.id, answer: chipIn(predict, 'c' + (right + 1)) })).correct, true)
  // ann's state now carries it; bob, who has not answered, still has nothing of it
  assert.equal((await w.svc.state(ann, { itemId: AI_ITEM })).components[predict.id].release.reveal.text, words)
  assert.ok(!JSON.stringify(await w.svc.state(bob, { itemId: AI_ITEM })).includes(words), 'another learner who has not answered never sees it')
  // a check's explanation is released the same way, only after an answer, never the answer key
  const check = byKind('ai', 'check')[0]
  const explain = COMPILED.ai.releases[check.id].explain.q1
  assert.ok(!JSON.stringify(await w.svc.state(bob, { itemId: AI_ITEM })).includes(explain))
  const checked = await w.svc.respond(bob, { itemId: AI_ITEM, componentId: check.id, answer: chipIn(check, 'c1') })
  assert.equal(checked.release.explain.q1, explain)
  assert.ok(!JSON.stringify(checked).includes('"lane"'), 'the key itself never comes back')
})

test('learn.tally sends aggregates only, as the tally rule says: after an answer, always, or only to the host', async () => {
  const w = await world()
  const poll = byKind('ai', 'poll')[0]
  const people = ['ann', 'bob', 'cat', 'dee']
  for (const id of people) await w.svc.enroll(person(id), { itemId: AI_ITEM })
  const guest = { kind: 'guest', userId: 'g9' }
  await w.svc.enroll(guest, { itemId: AI_ITEM })
  // after-answer: refused before this learner answers
  await assert.rejects(w.svc.tally(person('ann'), { itemId: AI_ITEM, componentId: poll.id }), { code: 'answer_first' })
  const votes = { ann: 'c1', bob: 'c2', cat: 'c2', dee: 'c3' }
  for (const [id, lane] of Object.entries(votes)) await w.svc.respond(person(id), { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, lane) })
  await w.svc.respond(guest, { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'c2') })
  const seen = await w.svc.tally(person('ann'), { itemId: AI_ITEM, componentId: poll.id })
  const lanes = poll.model.lanes.filter((l) => l.id !== 'tray').map((l) => l.id)
  assert.deepEqual(Object.keys(seen).sort(), ['componentId', 'counts', 'show', 'total'], 'numbers only: no learner, no answer, no time')
  assert.deepEqual(seen.counts, Object.fromEntries(lanes.map((id) => [id, { c1: 1, c2: 3, c3: 1 }[id] || 0])))
  assert.equal(seen.total, 5)
  assert.equal(seen.show, 'after-answer')
  const said = JSON.stringify(seen)
  for (const id of [...people, 'g9']) assert.ok(!said.includes(id), `${id} is not named`)
  // the course's host (a reviewer for Slatebox's own) sees them without answering or enrolling
  const host = await w.svc.tally(person('admin'), { itemId: AI_ITEM, componentId: poll.id })
  assert.equal(host.viewer, 'host')
  assert.equal(host.total, 5)
  await assert.rejects(w.svc.tally(person('eve'), { itemId: AI_ITEM, componentId: poll.id }), { code: 'not_enrolled' })
  // a component with no tally rule keeps none
  await assert.rejects(w.svc.tally(person('ann'), { itemId: AI_ITEM, componentId: byKind('ai', 'predict')[0].id }), { code: 'not_found' })
  // the rule's show, pure: always, host
  const always = { ...poll, tally: 'always' }
  const hostOnly = { ...poll, tally: 'host' }
  assert.equal(wantsTally({ behaviour: { rules: [{ kind: 'tally', on: true, show: 'always' }] } }), true)
  assert.equal(wantsTally({ behaviour: { rules: [{ kind: 'tally', on: true, show: 'host' }] } }, { answered: true }), false)
  assert.equal(wantsTally(poll.model, { answered: false }), false)
  assert.equal(wantsTally(poll.model, { answered: true }), true)
  assert.deepEqual(tallyOf(always, [{ placements: [{ cardId: 'vote', laneId: 'c1' }], userId: 'zed' }, { placements: [] }]), { counts: Object.fromEntries(lanes.map((id) => [id, id === 'c1' ? 1 : 0])), total: 1 })
  assert.equal(hostOnly.tally, 'host')
})

test('a reflection is the learner\'s own words, private; an era check on the slate is graded on the server and counts toward the badge', async () => {
  const w = await world()
  const ann = person('ann')
  await w.svc.enroll(ann, { itemId: AI_ITEM })
  const reflect = byKind('ai', 'reflect')[0]
  const out = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: reflect.id, answer: { text: '  Deep learning\u0007 changed  my field.  ' } })
  assert.equal(out.correct, null)
  const row = w.responses.docs.find((r) => r.componentId === reflect.id)
  assert.equal(row.text, 'Deep learning changed my field.')
  assert.equal(row.private, true)
  await assert.rejects(w.svc.respond(ann, { itemId: AI_ITEM, componentId: reflect.id, answer: { text: '   ' } }), { code: 'invalid_request' })
  const results = await w.svc.results(person('admin'), { itemId: AI_ITEM })
  assert.deepEqual(results.people[0].answers[row.interactionId], { wrote: true }, 'the owner sees only that they wrote one')
  assert.ok(!JSON.stringify(results).includes('Deep learning changed'))
  // the era check: graded against the compiled keys, kept as a graded attempt under its check slot, progress made
  const era = byKind('ai', 'eraCheck')[0]
  const graded = await w.svc.respond(ann, { itemId: AI_ITEM, componentId: era.id, answer: { placements: rightPlacements(era.model, era.keys) } })
  assert.equal(graded.correct, true)
  assert.equal(graded.percent, 100)
  assert.equal(graded.perQuestion.length, era.model.quiz.questions.length)
  assert.ok(graded.progress, 'progress comes back')
  const attempt = w.attemptsCol.docs.find((a) => a.slateId === checkSlateId(AI_ITEM, era.pathStepId))
  assert.equal(attempt.state, 'submitted')
  assert.ok(graded.progress.steps.find((s) => s.stepId === era.pathStepId).done, 'the era check step is done')
  assert.ok(Object.keys(graded.release?.explain || {}).length > 0, 'the explanations come once graded')
})

test('a guest who signs in keeps their component answers (rows move with their keys); results count each question once', async () => {
  const w = await world()
  const guest = { kind: 'guest', userId: 'g1' }
  await w.svc.enroll(guest, { itemId: AI_ITEM })
  const poll = byKind('ai', 'poll')[0]
  await w.svc.respond(guest, { itemId: AI_ITEM, componentId: poll.id, answer: chipIn(poll, 'c2') })
  // the older player's answer to the same question, then the slate's: the results count the latest once
  const step = scriptOf(AI).steps.find((s) => s.id === poll.stepId)
  w.tick(1000)
  await w.svc.respond(guest, { itemId: AI_ITEM, stepId: step.id, answer: 0 })
  assert.equal(await w.svc.claimGuest('g1', 'dee'), 1)
  const state = await w.svc.state(person('dee'), { itemId: AI_ITEM })
  assert.deepEqual(state.components[poll.id].placements, chipIn(poll, 'c2').placements)
  assert.ok(w.responses.docs.some((r) => r._id === `${courseKey(AI_ITEM)}:dee:${poll.id}`))
  assert.equal(w.responses.docs.filter((r) => r.guestId === 'g1').length, 0)
  const results = await w.svc.results(person('admin'), { itemId: AI_ITEM })
  const row = results.steps.find((s) => s.stepId === poll.stepId)
  assert.equal(row.answered, 1, 'one learner, one answer')
  assert.equal(row.counts[0], 1, 'the latest answer counts')
})

test('a version with no compiled slates (and no fallback) has no components to answer', async () => {
  const w = await world()
  const svc = createEnrollments({ ...w, enrollments: w.enrollments, responses: w.responses, attempts: createLearnAttempts({ collection: store() }), grade })
  await svc.enroll(person('ann'), { itemId: AI_ITEM })
  await assert.rejects(svc.respond(person('ann'), { itemId: AI_ITEM, componentId: byKind('ai', 'poll')[0].id, answer: chipIn(byKind('ai', 'poll')[0], 'c1') }), { code: 'not_found' })
  // a fallback only compiles the entry the version was published from
  const other = createCompiledFallback({ courses: [{ ...AI, script: { ...AI.script, title: 'Another script' } }] })
  assert.equal(await other(w.items.docs.find((i) => i._id === AI_ITEM), w.versions.docs.find((v) => v.itemId === AI_ITEM)), null)
})

// ---- the browser side: one hook, the learner's own answer ------------------------------------------------------------

test('the course transport answers a one-question component on drop and an era check at Submit, through learn.respond', async () => {
  const poll = byKind('ai', 'poll')[0]
  const era = byKind('ai', 'eraCheck')[0]
  const calls = []
  const respond = async (input) => { calls.push(input); return { correct: null, release: null } }
  assert.equal(answersOnDrop(poll.model), true)
  assert.equal(answersOnDrop(era.model), false)
  const t = courseTransport({ componentId: poll.id, stopId: poll.stepId, board: poll.model, respond })
  // a move queued behind the answer in flight: the same request, made as the page is hidden (leave-save.mjs)
  assert.deepEqual(t.waitingRequest({ placements: chipIn(poll, 'c2').placements }), { componentId: poll.id, stepId: poll.stepId, answer: chipIn(poll, 'c2') })
  assert.equal(t.waitingRequest({ placements: [] }), null)
  assert.equal(t.waitingRequest(null), null)
  const shown = await t.send({ placements: chipIn(poll, 'c2').placements })
  assert.deepEqual(calls, [{ componentId: poll.id, stepId: poll.stepId, answer: chipIn(poll, 'c2') }])
  assert.equal(shown.state, 'open', 'a poll stays open: the learner may move their vote')
  await t.send({ placements: [] })
  assert.equal(calls.length, 1, 'a chip back in the tray sends nothing')
  const e = courseTransport({ componentId: era.id, board: era.model, respond: async (input) => { calls.push(input); return { correct: true, score: 4, max: 4, perQuestion: [] } } })
  const partial = rightPlacements(era.model, era.keys).slice(0, 1)
  assert.equal((await e.send({ placements: partial })).state, 'open')
  assert.equal(everyQuestionAnswered(era.model, partial), false)
  assert.equal(calls.length, 1, 'an era check is not sent until Submit')
  assert.equal(e.waitingRequest({ placements: rightPlacements(era.model, era.keys) }), null, 'nor as the page is hidden')
  const done = await e.submit(rightPlacements(era.model, era.keys))
  assert.equal(done.state, 'submitted')
  assert.equal(calls.length, 2)
  // a saved graded answer is shown ringed until Try again; a saved poll answer stays open
  assert.equal(courseAttempt(era.id, era.model, { placements: [], perQuestion: [], score: 1, max: 4 }).state, 'submitted')
  assert.equal(courseAttempt(poll.id, poll.model, { placements: chipIn(poll, 'c1').placements }).state, 'open')
  // the class's counts ride on the learner's view as the engine's Workshop.tally (only columns of this board)
  const view = withTally(poll.model, { counts: { c1: 2, c2: 1, elsewhere: 9 }, total: 3 })
  assert.deepEqual(view.tally, { counts: { c1: 2, c2: 1 } })
  assert.equal(withTally(poll.model, null), poll.model)
  assert.deepEqual(revealChanges(null), [])
})

test('the course transport reads its board at each answer: a board that arrives after the component is shown still answers on drop', async () => {
  const poll = byKind('ai', 'poll')[0]
  const calls = []
  let board = null
  const t = courseTransport({ componentId: poll.id, stopId: poll.stepId, board: () => board, respond: async (input) => { calls.push(input); return { correct: null } } })
  assert.equal((await t.send({ placements: chipIn(poll, 'c1').placements })).state, 'open')
  assert.equal(calls.length, 0, 'no board yet: nothing is sent')
  board = poll.model
  await t.send({ placements: chipIn(poll, 'c1').placements })
  assert.equal(calls.length, 1, 'the board arrived: the drop answers')
})

test('a hook moved to another component shows that component\'s own release and words, never the last one\'s', () => {
  const hook = readFileSync(new URL('../web/app/imports/ui/components/learn/useComponentTaking.js', import.meta.url), 'utf8')
  assert.match(hook, /board: \(\) => boardRef\.current/)
  assert.match(hook, /setTally\(null\)\s*\n(?:\s*\/\/.*\n)*\s*if \(course\) \{ setRelease\(from\.saved\?\.release \?\? null\); setWords\(from\.saved\?\.text \?\? ''\) \}/)
})

test('useComponentTaking replaces useCheckTaking: one hook, learn.respond with a componentId and learn.tally, never a slate save', () => {
  const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  assert.equal(existsSync(new URL('../web/app/imports/ui/components/learn/useCheckTaking.js', import.meta.url)), false, 'the old hook is gone')
  const hook = ui('components/learn/useComponentTaking.js')
  // (kept: learn.respond with its idempotency key, sent again over HTTP if the page goes first, leaveSave.js)
  assert.match(hook, /kept\('learn\.respond', \{ itemId: fromRef\.current\.itemId, \.\.\.input \}\)/)
  assert.match(hook, /const kept = \(method, input\) => callKept\(method, input, \{ idempotencyKey: Random\.id\(24\) \}\)/)
  assert.match(hook, /Meteor\.callAsync\('learn\.tally', \{ itemId: now\.itemId, componentId: now\.componentId \}\)/)
  assert.match(hook, /componentId: from\.componentId/)
  // the learner's answer is theirs: no slate write, no board save, no grading or keys in the browser
  assert.doesNotMatch(hook, /slates\.|saveSlate|updateSlate|setWorkshop|gradeQuiz|keyRef|\.keys\b/)
  assert.doesNotMatch(hook, /\bAI\b|colour|behaviour/)
  const canvas = ui('pages/Canvas.jsx')
  assert.match(canvas, /import useComponentTaking, \{ useFurtherChecks \} from '\.\.\/components\/learn\/useComponentTaking'/)
  assert.doesNotMatch(canvas, /useCheckTaking/)
  const pure = readFileSync(new URL('../web/app/imports/api/common/learn/component-taking.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(pure, /from 'meteor\/|gradeQuiz|keyRef/)
})

test('the actions: learn.respond takes a componentId and { text }; learn.tally is a read whose output is aggregates only', () => {
  const respond = enrollActions.find((a) => a.id === 'learn.respond')
  assert.ok(respond.input.properties.componentId)
  assert.ok(respond.input.properties.answer.anyOf.some((s) => s.properties?.text))
  assert.ok(respond.output.properties.release)
  const tally = enrollActions.find((a) => a.id === 'learn.tally')
  assert.equal(tally.kind, 'read')
  assert.deepEqual(tally.principals, ['person', 'guest', 'agent'])
  // round 2 (A1): counts by column, or a distribution / a ranking's Borda points (as, tally, means) and an estimate's
  // closerThanMost yes or no: still an exact list, and nothing that names a learner, an answer or a time
  assert.deepEqual(Object.keys(tally.output.properties).sort(), ['as', 'closerThanMost', 'componentId', 'counts', 'means', 'show', 'tally', 'total', 'viewer'])
  assert.equal(tally.mounts.http.path, '/learning/courses/{itemId}/components/{componentId}/tally')
})

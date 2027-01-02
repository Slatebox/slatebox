// Why an answer is right, in the author's words: every reason of our own courses reaches the learner once the server gave
// it out, and never before. Each question is answered here,
// graded and released by the server's own code. (The strip itself, right and wrong: learn-course-reasons-render.test.mjs.)
import assert from 'node:assert/strict'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { componentsOf, gradeComponent, packCompiled, readComponentAnswer, releaseFor } from '../web/app/server/learn/component-answers.mjs'
import { attemptAfterRespond, courseAttempt, reasonOf, reopenedAttempt } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { rightAnswer } from './fixtures/course-right-answers.mjs'

const asked = LIBRARY_COURSES.flatMap((entry) => {
  const { content, secrets } = packCompiled(compiledCourse(entry))
  return [...componentsOf(content, secrets).values()].filter((c) => c.release?.explain).map((c) => ({ ...c, name: `${entry.slug} ${c.id}`, badge: Boolean(c.pathStepId || c.checkStepId) }))
})
const reasons = asked.flatMap((c) => Object.keys(c.release.explain).map((qid) => ({ c, qid, words: c.release.explain[qid] })))

/** What learn.respond would send back for `answer`, and the attempt the page then holds. */
function respond(c, answer) {
  const clean = readComponentAnswer(c, answer), graded = gradeComponent(c, clean)
  const result = { ...graded, correct: graded.score >= graded.max, release: releaseFor(c, { answered: true, perQuestion: graded.perQuestion, truth: graded.truth }) }
  return { result, attempt: attemptAfterRespond(c.id, c.model, clean.placements || [], result, { response: clean.response }) }
}

test('answered right, every question says its reason, word for word, and so it does when the learner comes back', () => {
  assert.ok(reasons.length > 300, `${reasons.length} reasons`)
  for (const { c, qid, words } of reasons) {
    const { result, attempt } = respond(c, rightAnswer(c.model, c.keys))
    assert.equal(result.correct, true, `${c.name}: answered right`)
    assert.equal(reasonOf({ attempt, board: c.model, release: result.release, qid, badge: c.badge }), words.trim(), `${c.name} ${qid}`)
    const back = courseAttempt(c.id, c.model, { ...result, placements: attempt.placements, response: attempt.response })
    assert.equal(reasonOf({ attempt: back, board: c.model, release: result.release, qid, badge: c.badge }), words.trim(), `${c.name} ${qid}: come back`)
  }
})

test('never before the server gives it out: an open question, an answer on its way, a badge check not passed', () => {
  for (const { c, qid } of reasons) {
    const open = courseAttempt(c.id, c.model, null), { result, attempt } = respond(c, rightAnswer(c.model, c.keys))
    assert.equal(reasonOf({ attempt: open, board: c.model, release: null, qid, badge: c.badge }), '')
    // even with words at hand from an earlier answer, a question open again says nothing
    assert.equal(reasonOf({ attempt: reopenedAttempt(attempt), board: c.model, release: result.release, qid, badge: c.badge, tries: 9 }), '')
    assert.equal(reasonOf({ attempt, board: c.model, release: null, qid, badge: c.badge, tries: 9 }), '')
    assert.equal(releaseFor(c, { answered: false }), null)
  }
})

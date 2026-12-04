// TEST walk r2 (i), 2026-12-04: on an era check of one question a stop (a check group), a classic question's station
// heading asked the question in large type and its board's title (quizStageBoard: the question's prompt) asked it again
// right under it ("Which 2017 paper proposed the Transformer?" twice). A station's question is said once: the board
// under its heading says what to do ("Drag your answer into a column"), as a one-question board already does.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { quizStageBoard } from 'slateboxjs/workshops/model'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'

const norm = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const textOf = (node) => node?.options?.text ?? node?.text ?? ''
const idOf = (node) => node?.options?.id ?? node?.id

for (const env of ['test', 'prod']) {
  test(`${env}: every course station's board says what to do, never its heading's question again`, () => {
    let seen = 0
    for (const entry of seededLibraryCourses(env)) {
      const compiled = compiledCourse(entry)
      for (const slate of compiled.slates) {
        const notes = new Map((slate.json?.nodes || slate.nodes || []).map((n) => [idOf(n), textOf(n)]))
        for (const board of slate.boards || []) {
          const station = String(board.id).replace(/__board$/, '')
          const heading = notes.get(`${station}__prompt`)
          if (!heading) continue
          const questions = board.model?.quiz?.questions || []
          const titles = questions.length ? questions.map((q) => quizStageBoard(board.model, q.qid).title) : [board.model?.title]
          for (const title of titles) {
            seen += 1
            assert.notEqual(norm(title), norm(heading), `${entry.slug} ${board.id}: the board's title repeats its heading "${heading}"`)
          }
        }
      }
    }
    assert.ok(seen > 20, `stations checked: ${seen}`)
  })
}

test('an era check question under its own heading says what to do, by its kind', () => {
  const entry = seededLibraryCourses('test').find((e) => e.slug === 'ai-2010-2026')
  const boards = compiledCourse(entry).slates.flatMap((s) => s.boards || [])
  const titleOf = (id) => { const b = boards.find((x) => x.id === id); return quizStageBoard(b.model, b.model.quiz.questions[0].qid).title }
  assert.equal(titleOf('c-check-era-2-q1__board'), 'Drag your answer into a column')
  assert.equal(titleOf('c-check-era-2-q2__board'), 'Drag a pick into every right column')
  assert.equal(titleOf('c-check-era-1-q3__board'), 'Drag each one into the column it matches')
})

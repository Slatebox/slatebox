// learn.respond's stepId takes the course compiler's sub-question ids ('<stepId>~q2', course-compile.mjs) and nothing
// looser. On TEST (2026-12-04) Submit on question 2 of a reworked era check answered "stepId has characters that are not
// allowed": the compiler names a group's later questions '<stepId>~q<n>' and the action's pattern refused the '~'.
// Every multi-question check of both seeded courses (production's and the reworked ones TEST and previews seed) goes
// through the real action schema here.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { validate } from '../web/app/server/actions/schema.mjs'
import { seededLibraryCourses } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { scriptFromCourse } from '../web/app/imports/api/common/learn/course-script.mjs'

const registry = createAppRegistry()
const respond = registry.get('learn.respond')
const stepIdSchema = respond.input.properties.stepId

const subIds = (value, out = new Set()) => {
  if (typeof value === 'string') { if (/~q\d+$/.test(value)) out.add(value) }
  else if (Array.isArray(value)) value.forEach((v) => subIds(v, out))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => subIds(v, out))
  return out
}

test('every sub-question id the compiler gives a multi-question check is a valid learn.respond stepId (both courses, prod and preview seeds)', () => {
  let seen = 0
  for (const env of ['prod', 'test']) {
    for (const entry of seededLibraryCourses(env)) {
      const compiled = compileCourse(entry.script || scriptFromCourse(entry), { path: entry.steps })
      for (const id of subIds(compiled)) {
        seen++
        assert.equal(validate(stepIdSchema, id), null, `${env} ${entry.slug}: ${id}`)
      }
    }
  }
  assert.ok(seen > 0, 'the courses have multi-question checks with ~q ids')
})

test('the pattern takes the compiler form exactly, nothing looser', () => {
  for (const ok of ['c-check-era-1', 'c-check-era-1~q2', 'ec-check-phishing~q4', 'x~q10']) assert.equal(validate(stepIdSchema, ok), null, ok)
  for (const bad of ['c-check~', 'c-check~q', 'c-check~q0', 'c-check~x2', '~q2', 'a~q2~q3', 'a b', 'a/b', 'a~q2x']) assert.notEqual(validate(stepIdSchema, bad), null, bad)
})

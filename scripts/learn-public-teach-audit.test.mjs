// The read-only teach-before-test audit of courses people published (server/learn/public-teach-audit.mjs, 2026-12-10).
import test from 'node:test'
import assert from 'node:assert/strict'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { auditPublicCourses } from '../web/app/server/learn/public-teach-audit.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const entryOf = (slug) => structuredClone(LIBRARY_COURSES.find((e) => e.slug === slug))

test('every published person\'s course is read, and a check asked before its lesson is named stop by stop; nothing is written', async () => {
  const good = entryOf('your-first-week-here')
  // the same course with its first badge check moved before the lesson that teaches it
  const early = entryOf('your-first-week-here')
  const steps = [...early.script.steps]
  const [check] = steps.splice(steps.findIndex((s) => s.id === 'c-check-first-weeks'), 1)
  steps.splice(steps.findIndex((s) => s.id === 'x-first-weeks'), 0, check)
  early.script = { ...early.script, steps }
  const items = libraryCollection([
    { _id: 'c1', kind: 'course', origin: 'user', status: 'published', slug: 'good', title: 'Good', publishedVersion: 1 },
    { _id: 'c2', kind: 'course', origin: 'user', status: 'published', slug: 'early', title: 'Early', publishedVersion: 1 },
    { _id: 'c3', kind: 'course', origin: 'user', status: 'published', slug: 'gone', title: 'Gone', publishedVersion: 2 },
    { _id: 'c4', kind: 'course', origin: 'builtin', status: 'published', slug: 'ai-2010-2026', publishedVersion: 1 },
    { _id: 'c5', kind: 'course', origin: 'user', status: 'hidden', slug: 'hidden', publishedVersion: 1 },
  ])
  const versions = libraryCollection([{ _id: 'c1:1', itemId: 'c1', n: 1, content: {} }, { _id: 'c2:1', itemId: 'c2', n: 1, content: {} }])
  const entries = { c1: good, c2: early }
  const before = JSON.stringify([...(await items.find({}).toArray()), ...(await versions.find({}).toArray())])
  const rows = await auditPublicCourses({ items, versions, secrets: libraryCollection(), courseSource: async (item) => entries[item._id] || null })
  assert.deepEqual(rows.map((r) => [r.slug, r.status]), [['good', 'ok'], ['early', 'asks_before_teaching'], ['gone', 'no_version']])
  const early2 = rows.find((r) => r.slug === 'early')
  assert.ok(early2.problems.length >= 1 && early2.problems.every((p) => p.stepId === 'c-check-first-weeks' && /not taught before it$/.test(p.line)), JSON.stringify(early2.problems.map((p) => p.line)))
  assert.equal(JSON.stringify([...(await items.find({}).toArray()), ...(await versions.find({}).toArray())]), before, 'read-only')
  for (const row of rows) assert.deepEqual(Object.keys(row).filter((k) => /author|email|owner/i.test(k)), [], 'no author name or address')
})

test('a course published before a compiler change is still read: its version\'s kept entry, not "no source" (2026-12-10)', async () => {
  // the version's slates no longer match what today's compiler makes (content {} here, "pass this era" on PROD), so the
  // strict source answers nothing; the course packs' store kept the entry that very version was published from
  const early = entryOf('your-first-week-here')
  const steps = [...early.script.steps]
  const [check] = steps.splice(steps.findIndex((s) => s.id === 'c-check-first-weeks'), 1)
  steps.splice(steps.findIndex((s) => s.id === 'x-first-weeks'), 0, check)
  early.script = { ...early.script, steps }
  const items = libraryCollection([
    { _id: 'k1', kind: 'course', origin: 'user', status: 'published', slug: 'kept-good', title: 'Kept good', publishedVersion: 1 },
    { _id: 'k2', kind: 'course', origin: 'user', status: 'published', slug: 'kept-early', title: 'Kept early', publishedVersion: 3 },
    { _id: 'k3', kind: 'course', origin: 'user', status: 'published', slug: 'nothing-kept', title: 'Nothing kept', publishedVersion: 1 },
  ])
  const versions = libraryCollection([{ _id: 'k1:1', itemId: 'k1', n: 1, content: {} }, { _id: 'k2:3', itemId: 'k2', n: 3, content: {} }, { _id: 'k3:1', itemId: 'k3', n: 1, content: {} }])
  // k2 kept an entry for an older version too: only the published version's is read
  const secrets = libraryCollection([{ _id: 'k1:1', entry: entryOf('your-first-week-here') }, { _id: 'k2:2', entry: entryOf('your-first-week-here') }, { _id: 'k2:3', entry: early }])
  const rows = await auditPublicCourses({ items, versions, secrets })
  assert.deepEqual(rows.map((r) => [r.slug, r.status, r.source ?? null]), [['kept-good', 'ok', 'kept'], ['kept-early', 'asks_before_teaching', 'kept'], ['nothing-kept', 'no_source', null]])
  assert.ok(rows[1].problems.every((p) => p.stepId === 'c-check-first-weeks'))
})

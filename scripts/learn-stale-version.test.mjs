// A learner pinned to a built-in course version the server can no longer answer (owner on TEST, 2026-12-05: the AI
// course still showed the old callouts, and dropping the marker on the spectrum said "That component is not in this
// course."). A preview seeds every course at its newest at startup; a built-in version keeps no compiled record, so its
// components come from compiledFallback, which compiles the library entry as it is NOW and only for a version whose
// script is still that entry's. An enrollment made on the version before (v9 on TEST) kept playing its own slates
// (callouts and all) while every answer was refused. enroll now moves such an enrollment to the latest version (its
// place carried along); one still answerable stays where it is; a respond on a stale version says the course changed.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { gradeQuiz, readPlacements, validateWorkshop } from 'slateboxjs/workshops/model'
import { LIBRARY_COURSES, WALKED_LIBRARY_VERSIONS } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { coursePlayable } from '../web/app/imports/api/common/learn/course-play.mjs'
import { COURSE_PACK_PREFIX, compiledCourse, seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { createCoursePublisher } from '../web/app/server/learn/course-publish.mjs'
import { createCompiledFallback } from '../web/app/server/learn/course-compiled.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import { createLearnProgress } from '../web/app/server/learn/progress.mjs'
import { createLearnAttempts } from '../web/app/server/learn/attempts.mjs'
import { createLearnKeys } from '../web/app/server/learn/keys.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const NEWEST = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const WALKED = WALKED_LIBRARY_VERSIONS['ai-2010-2026']
const ITEM = COURSE_PACK_PREFIX + 'ai-2010-2026'
const person = (userId) => ({ kind: 'person', userId })

function store() {
  const c = libraryCollection([])
  c.deleteMany = async () => ({ deletedCount: 0 })
  return c
}

/** A server that first seeded `before`, a learner enrolled on it, then restarted seeding `after` (its fallback knows `after` only). */
async function restarted(before, after, { fallbackKnows = [after] } = {}) {
  let clock = Date.parse('2026-12-05T12:00:00Z')
  const now = () => clock
  const slates = store(); const events = store(); const access = store(); const presentations = store()
  const keys = createLearnKeys({ collection: store(), now })
  let share = 0; let key = 0
  const publisher = createCoursePublisher({
    saveCore: createSlateSaveCore({ slates, events, now }), slates, access, presentations, keys,
    generateShareId: async () => 'sh' + String(share += 1).padStart(6, '0'), applyPlan: applyPlanToJSON, validate: validateWorkshop,
    linkTo: (id) => `https://app.test/canvas/${id}`, newKey: () => 'k' + (key += 1), now,
  })
  const items = store(); const versions = store(); const libEvents = store(); const secrets = store()
  const enrollments = store(); const responses = store()
  let n = 0
  const seed = (courses) => seedCoursePack({ items, versions, events: libEvents, secrets, newId: () => 'e' + (n += 1), now, courses, publisher })
  const service = (known) => createEnrollments({
    enrollments, responses, items, versions, secrets,
    progress: createLearnProgress({ collection: store(), now }), attempts: createLearnAttempts({ collection: store(), now }),
    grade: { read: readPlacements, quiz: gradeQuiz }, now, appOrigin: () => 'https://app.test', presentations,
    compiledFallback: createCompiledFallback({ courses: known }),
  })
  await seed([before])
  const first = await service([before]).enroll(person('owner'), { itemId: 'ai-2010-2026' })
  clock += 3_600_000
  await seed([after])
  return { first, svc: service(fallbackKnows), items, versions }
}

/** The first spectrum board a compiled entry's tour asks about, and an answer to it. */
function spectrumOf(entry) {
  const compiled = compiledCourse(entry)
  for (const slate of compiled.slates) for (const board of slate.boards || []) if (board.kind === 'spectrum') return { id: board.id, answer: { t: 'values', at: { [board.model.cards[0].id]: 60 } } }
  return null
}

test('the newest AI course differs from the version before it, so a restart publishes a new version', async () => {
  const w = await restarted(WALKED, NEWEST)
  assert.equal(w.first.enrollment.version, 1)
  assert.equal((await w.items.findOne({ _id: ITEM })).publishedVersion, 2)
})

test('an enrollment on a version the server can no longer answer moves to the latest on open, and its answers record', async () => {
  const w = await restarted(WALKED, NEWEST)
  const ann = person('owner')
  // before the fix the open answered version 1 (its old slates: the player showed them), and every answer was refused
  const state = await w.svc.enroll(ann, { itemId: 'ai-2010-2026' })
  assert.equal(state.enrollment.version, 2, 'moved to the latest version')
  assert.equal(state.updatedFrom, 1, 'the player is told once that the course was updated')
  assert.equal(coursePlayable(state), 'play')
  assert.equal(state.slates.version, 2, 'the player is handed the latest version\'s slates')
  const spectrum = spectrumOf(NEWEST)
  assert.ok(spectrum, 'the newest AI course asks a spectrum')
  const stop = state.slates.tour.steps.find((s) => s.gate?.component === spectrum.id || (s.boards || []).includes(spectrum.id))
  assert.ok(stop, 'the spectrum is on the latest version\'s tour')
  const out = await w.svc.respond(ann, { itemId: ITEM, componentId: spectrum.id, stepId: stop.id, answer: spectrum.answer })
  assert.equal(out.componentId, spectrum.id)
  // idempotent: a second open stays on the latest, and says nothing more
  const again = await w.svc.enroll(ann, { itemId: 'ai-2010-2026' })
  assert.equal(again.enrollment.version, 2)
  assert.equal(again.updatedFrom, undefined)
})

test('a respond on a stale version (no open first: an agent) says the course changed, not that the component is missing', async () => {
  const w = await restarted(WALKED, NEWEST)
  const spectrum = spectrumOf(WALKED) || { id: 'c' + 'x'.repeat(10), answer: { placements: [] } }
  await assert.rejects(() => w.svc.respond(person('owner'), { itemId: ITEM, componentId: spectrum.id, stepId: 'any', answer: spectrum.answer }),
    (error) => error.code === 'course_updated' && error.status === 409 && /updated/.test(error.message))
})

test('an enrollment on an older version the server still answers stays on it (a learner is never moved without cause)', async () => {
  const w = await restarted(WALKED, NEWEST, { fallbackKnows: [WALKED] })
  const state = await w.svc.enroll(person('owner'), { itemId: 'ai-2010-2026' })
  assert.equal(state.enrollment.version, 1)
  assert.equal(state.enrollment.latestVersion, 2)
  assert.equal(state.updatedFrom, undefined)
  // and latest: true still moves it, as the player's own choice does
  assert.equal((await w.svc.enroll(person('owner'), { itemId: 'ai-2010-2026', latest: true })).enrollment.version, 2)
})

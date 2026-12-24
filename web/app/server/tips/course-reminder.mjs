import { LIBRARY_COURSES } from '../../imports/api/common/learn/library-courses/index.mjs'
import { deriveProgress, passMarkOf } from '../../imports/api/common/learn/course-model.mjs'
import { DAY, RUN } from './series.mjs'

const courses = new Map(LIBRARY_COURSES.map(entry => ['builtin-course-' + entry.slug, entry]))
const coursePath = entry => entry.steps.map(step => ({ ...step, required:step.required !== false }))
export const reminderCourses = [...courses].map(([id, entry]) => ({ id, title:entry.course.title }))
export const resumePath = itemId => {
  const entry = courses.get(itemId)
  return entry ? '/library/' + entry.slug + '/play' : null
}

// Only a published built-in with matching art can supply copy. Never use a private
// project title, a learner response or a URL from a progress record in an email.
export function reminderDetails(itemId) {
  const entry = courses.get(itemId)
  if (!entry) return null
  const { course, steps, slug } = entry
  const required = steps.filter(step => step.required !== false)
  const team = required.some(step => step.kind === 'exercise')
  const checks = required.filter(step => step.kind === 'check')
  const marks = new Set(checks.map(step => passMarkOf(course, step)))
  const threshold = marks.size === 1 ? ' Score at least ' + [...marks][0] + '% on each required check.' :
    checks.length ? ' Pass each required check at its listed score.' : ''
  const how = (team
    ? 'Choose “Run it with your team” at the exercise. Complete the required steps in the shared project and participate in the live exercise.'
    : 'Finish the full course while signed in.') + threshold
  return { slug, title:course.title, badge:course.badge.name, team, how, required:required.length }
}

// A waiting learner may reserve the last tip slot. Only a ready learner returns
// an itemId. Nothing from their answers or their private project is returned.
export async function unfinishedCourse(db, userId, now) {
  if (!userId || !Number.isFinite(now)) return null
  const opts = projection => ({ projection, maxTimeMS: 2500 })
  const latest = await db.collection('learnEnrollments').findOne({
    userId, via:'app', itemId:{ $in:[...courses.keys()] }, startedAt:{ $gte:new Date(now - RUN) },
    'seen.0':{ $exists:true },
  }, { ...opts({ itemId:1, version:1, updatedAt:1 }), sort:{ updatedAt:-1 } })
  if (!(latest?.updatedAt instanceof Date) || !Number.isInteger(latest.version)) return null
  const { itemId, version } = latest
  const entry = courses.get(itemId)
  if (!entry) return null
  const [published, progress] = await Promise.all([
    db.collection('libraryItems').findOne({ _id:itemId, kind:'course', status:'published', origin:'builtin',
      publishedVersion:version, 'course.visibility':{ $ne:'unlisted' } }, opts({ _id:1 })),
    db.collection('learnProgress').findOne({ _id:latest._id, userId }, opts({ completedAt:1, credentialId:1, updatedAt:1, steps:1 })),
  ])
  if (!published || progress?.completedAt || progress?.credentialId) return null
  const last = Math.max(latest.updatedAt.getTime(), progress?.updatedAt ? new Date(progress.updatedAt).getTime() : 0)
  if (!Number.isFinite(last) || last > now) return null
  // Use the same required-step and pass-mark rules as the course player. A
  // completed path suppresses the email even if issuing its credential is delayed.
  const { done, complete } = deriveProgress({ ...entry.course, path:coursePath(entry) }, progress?.steps || {})
  if (complete) return null
  if (reminderDetails(itemId).team) {
    // The public version stays unfinished even after a learner switches to a shared copy.
    const projects = await db.collection('learnProgress').distinct('projectId',
      { userId, projectId:{ $not:/^lib:/ } }, { maxTimeMS:2500 })
    const first = entry.steps[0].stepId
    if (projects.length && await db.collection('learnBuild').findOne({ _id:{ $in:projects },
      ['steps.' + first + '.fromLibrary']:itemId }, opts({ _id:1 }))) return null
  }
  const waitUntil = last + 3 * DAY
  return waitUntil > now ? { waitUntil } : { itemId, done }
}

// A shared copy issues its own credential. Match the original required steps and
// their server-side provenance before counting it for the public course reminder.
// Standalone rehearsals and unrelated projects never count as that course.
export async function completedTeamCourse(builds, { projectId, steps, completedAt }) {
  if (!completedAt || !projectId || !steps) return null
  for (const [itemId, entry] of courses) {
    if (!entry.steps.some(s => s.kind === 'exercise' && s.required !== false)) continue
    const path = coursePath(entry)
    if (!deriveProgress({ ...entry.course, path }, steps).complete) continue
    const filter = { _id:projectId }
    for (const s of path) if (s.required) filter['steps.' + s.stepId + '.fromLibrary'] = itemId
    if (await builds.findOne(filter, { projection:{ _id:1 }, maxTimeMS:2500 })) return itemId
  }
  return null
}

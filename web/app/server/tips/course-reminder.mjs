import { LIBRARY_COURSES } from '../../imports/api/common/learn/library-courses/index.mjs'
import { passMarkOf } from '../../imports/api/common/learn/course-model.mjs'
import { DAY, RUN } from './series.mjs'

const courses = new Map(LIBRARY_COURSES.map(entry => ['builtin-course-' + entry.slug, entry]))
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
  return { slug, title:course.title, badge:course.badge.name, team, how }
}

export async function unfinishedCourse(db, userId, now) {
  const opts = projection => ({ projection, maxTimeMS: 2500 })
  const latest = await db.collection('learnEnrollments').findOne({
    userId, via:'app', itemId:{ $in:[...courses.keys()] }, startedAt:{ $gte:new Date(now - RUN) },
    'seen.0':{ $exists:true },
  }, { ...opts({ itemId:1, version:1, updatedAt:1 }), sort:{ updatedAt:-1 } })
  const cutoff = now - 3 * DAY
  if (!(latest?.updatedAt instanceof Date && latest.updatedAt.getTime() <= cutoff)) return null
  const { itemId, version } = latest
  const [published, progress] = await Promise.all([
    db.collection('libraryItems').findOne({ _id:itemId, kind:'course', status:'published', origin:'builtin',
      publishedVersion:version, 'course.visibility':{ $ne:'unlisted' } }, opts({ _id:1 })),
    db.collection('learnProgress').findOne({ _id:latest._id }, opts({ completedAt:1, credentialId:1, updatedAt:1 })),
  ])
  if (!published || progress?.completedAt || progress?.credentialId || progress?.updatedAt > cutoff) return null
  if (reminderDetails(itemId).team) {
    // The public version stays unfinished even after a learner switches to a shared copy.
    const projects = await db.collection('learnProgress').distinct('projectId',
      { userId, projectId:{ $not:/^lib:/ } }, { maxTimeMS:2500 })
    const first = courses.get(itemId).steps[0].stepId
    if (projects.length && await db.collection('learnBuild').findOne({ _id:{ $in:projects },
      ['steps.' + first + '.fromLibrary']:itemId }, opts({ _id:1 }))) return null
  }
  return itemId
}

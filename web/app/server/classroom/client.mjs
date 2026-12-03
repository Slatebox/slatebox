/* eslint-disable no-await-in-loop, no-restricted-syntax, no-control-regex */
// The Google Classroom API (v1) calls Slatebox makes, and nothing else. Pure over an injected call:
//   call(method, path, body?) → the parsed JSON answer (it adds the person's token and turns Google's
//   refusals into plain ones: service.mjs).
// Each list reads every page, up to a limit, so one huge class cannot hold a request open.
//
//   courses()                       the teacher's own active classes (teacherId=me)
//   course(id)                      one class
//   teachers(id), students(id)      a class's people: Google account id and name only (no email: the
//                                   classroom.profile.emails scope is never asked for)
//   createCourseWork(id, work)      an assignment with one link
//   submissions(id, workId)         its student submissions
//   setDraftGrade(id, workId, subId, grade)   one draft grade (the teacher returns it in Classroom)
// Grades can only be set on coursework this Google project made (Google refuses the rest with 403
// ProjectPermissionDenied); service.mjs also refuses any coursework Slatebox did not post itself.

export const CLASSROOM_LIMITS = Object.freeze({ pageSize: 100, pages: 20, people: 1000, courses: 500 })

const ID = /^[A-Za-z0-9_-]{1,64}$/
export const isClassroomId = (value) => typeof value === 'string' && ID.test(value)
const enc = encodeURIComponent

async function every(call, path, field, limit) {
  const out = []
  let token = null
  for (let page = 0; page < CLASSROOM_LIMITS.pages; page += 1) {
    const sep = path.includes('?') ? '&' : '?'
    const answer = await call('GET', `${path}${sep}pageSize=${CLASSROOM_LIMITS.pageSize}${token ? `&pageToken=${enc(token)}` : ''}`)
    for (const row of Array.isArray(answer?.[field]) ? answer[field] : []) {
      out.push(row)
      if (out.length >= limit) return out
    }
    token = typeof answer?.nextPageToken === 'string' && answer.nextPageToken ? answer.nextPageToken : null
    if (!token) break
  }
  return out
}

const text = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')

/** A class as Slatebox shows it: id, name, section, room and its Classroom link. */
export function courseView(course) {
  if (!course || !isClassroomId(course.id)) return null
  const link = typeof course.alternateLink === 'string' && /^https:\/\/classroom\.google\.com\//.test(course.alternateLink) ? course.alternateLink : null
  return { id: course.id, name: text(course.name, 120) || 'Untitled class', section: text(course.section, 120), room: text(course.room, 60), state: text(course.courseState, 20) || 'ACTIVE', link }
}

/** A person on a class: their Google account id and name, nothing else. */
export function personView(row) {
  const id = row?.userId || row?.profile?.id
  if (!isClassroomId(id)) return null
  const name = row?.profile?.name || {}
  return { googleId: id, first: text(name.givenName, 40), last: text(name.familyName, 40), full: text(name.fullName, 80) }
}

export function createClassroomClient(call) {
  return {
    async courses() {
      const rows = await every(call, '/v1/courses?teacherId=me&courseStates=ACTIVE', 'courses', CLASSROOM_LIMITS.courses)
      return rows.map(courseView).filter(Boolean)
    },
    async course(id) {
      return courseView(await call('GET', `/v1/courses/${enc(id)}`))
    },
    async teachers(id) {
      return (await every(call, `/v1/courses/${enc(id)}/teachers`, 'teachers', CLASSROOM_LIMITS.people)).map(personView).filter(Boolean)
    },
    async students(id) {
      return (await every(call, `/v1/courses/${enc(id)}/students`, 'students', CLASSROOM_LIMITS.people)).map(personView).filter(Boolean)
    },
    async createCourseWork(id, work) {
      const made = await call('POST', `/v1/courses/${enc(id)}/courseWork`, work)
      if (!isClassroomId(made?.id)) return null
      return { id: made.id, link: typeof made.alternateLink === 'string' && /^https:\/\/classroom\.google\.com\//.test(made.alternateLink) ? made.alternateLink : null }
    },
    async submissions(id, workId) {
      const rows = await every(call, `/v1/courses/${enc(id)}/courseWork/${enc(workId)}/studentSubmissions`, 'studentSubmissions', CLASSROOM_LIMITS.people)
      return rows.filter((row) => isClassroomId(row?.id) && isClassroomId(row?.userId)).map((row) => ({ id: row.id, googleId: row.userId, state: text(row.state, 30), draftGrade: Number.isFinite(row.draftGrade) ? row.draftGrade : null, assignedGrade: Number.isFinite(row.assignedGrade) ? row.assignedGrade : null }))
    },
    async setDraftGrade(id, workId, submissionId, grade) {
      return call('PATCH', `/v1/courses/${enc(id)}/courseWork/${enc(workId)}/studentSubmissions/${enc(submissionId)}?updateMask=draftGrade`, { draftGrade: grade })
    },
  }
}

/**
 * The coursework body for a post: an assignment, published, with one link to the slate or course.
 * → Classroom's CourseWork resource. dueDate: { year, month, day } or null (due at 23:59 UTC that day).
 */
export function courseWorkBody({ title, instructions = '', url, linkTitle = '', maxPoints = null, dueDate = null }) {
  return {
    title,
    ...(instructions && { description: instructions }),
    materials: [{ link: { url, ...(linkTitle && { title: linkTitle }) } }],
    workType: 'ASSIGNMENT',
    state: 'PUBLISHED',
    ...(Number.isFinite(maxPoints) && maxPoints > 0 && { maxPoints }),
    ...(dueDate && { dueDate, dueTime: { hours: 23, minutes: 59 } }),
  }
}

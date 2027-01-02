/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax, no-continue */
// Google Classroom for teachers: connect it one job at a time, bring a class in as a Slatebox class,
// post a slate or a Learn course as an assignment, and send knowledge-check scores back as draft grades.
// All the logic is here, Meteor-free, on injected parts; the actions (server/actions/classroom.mjs) are
// thin and the wiring is the Google connector's (enterprise/server/meteor.js). Tested in
// scripts/google-classroom.test.mjs against a stub Google.
//
// google   the person's Google grant for Classroom, kept by the connector's vault (address google://classroom):
//   usable() → whether Google is set up and on here; clientId() → the public OAuth client id
//   exchange(code) → { tokens: { accessToken, refreshToken, expiresAt, scopes }, granted: [scope] } | throws
//   save(userId, tokens), token(userId, { force }) → access token | null (throws { code: 'needs_sign_in' })
//   remove(userId, { revoke }), revoke(tokens), driveConnected(userId) → whether Google Drive shares the grant
// fetch    a guarded fetch for classroom.googleapis.com
// stores   links (one row per teacher: { _id: userId, scopes, googleId, connectedAt, updatedAt }),
//          imports (classes brought in), posts (assignments Slatebox posted): MongoDB driver collections
// seams (each may be null; a job whose seam is missing is not offered):
//   rosterImporter() → { import(principal, { roster, course }) → { classId?, counts? }, forget?(principal, courseIds) }
//                      Slatebox Classes' roster core (server/roster) once it is on this server
//   scores() → async (principal, projectId) → [{ userId, checks: [{ score, max }] }]   Learn's course report
//   gradePassback() → whether sending grades is turned on (off until Learn's checks are settled)
// people   isStudent(userId), googleIdsOf(userIds) → Map(userId → Google account id)
import { CLASSROOM_SCOPES, CLASSROOM_CAPABILITIES, POST_KINDS, POST_LIMITS, capabilitiesOf, classroomScopesIn, consentScopes, dueDateOf, gradeOf, missingScopes } from '../../imports/api/common/google-classroom.mjs'
import { courseWorkBody, createClassroomClient, isClassroomId } from './client.mjs'
import { classroomRoster } from './roster.mjs'

export const CLASSROOM_BASE = 'https://classroom.googleapis.com'
// What Google may grant alongside on a Classroom consent, and is harmless: sign-in's own scopes, and
// Google Drive's file scope and Google Cloud's read-only ones when the person connected those under the same
// Slatebox app (enterprise/server/infra/providers/gcp.mjs GCP_READ_SCOPES).
export const CLASSROOM_TOLERATED = Object.freeze([
  ...Object.values(CLASSROOM_SCOPES),
  'openid', 'email', 'profile',
  'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/drive.file',
  ...['cloud-platform.read-only', 'cloudplatformprojects.readonly', 'compute.readonly', 'container.read-only', 'run.readonly', 'devstorage.read_only', 'ndev.clouddns.readonly', 'redis.read-only'].map((scope) => `https://www.googleapis.com/auth/${scope}`),
])

export class ClassroomError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => {
  throw new ClassroomError(status, code, message)
}

const NEED_WORDS = Object.freeze({
  classes: 'Connect Google Classroom first, so Slatebox can see your classes.',
  roster: 'Let Slatebox see who is in your classes first (Connect Google Classroom, then Bring this class in).',
  coursework: 'Let Slatebox post assignments first (Post as an assignment asks Google once).',
})

export function createClassroomService({
  google,
  fetch,
  stores,
  people,
  rosterImporter = () => null,
  scores = () => null,
  gradePassback = () => false,
  // before posts are forgotten: the slates they give out keep that they were a class's (class-leaving.mjs postsEnd)
  keepAssignedMarks = async () => {},
  base = () => CLASSROOM_BASE,
  newId,
  audit = () => {},
  now = Date.now,
}) {
  const { links: linkRows, imports, posts } = stores
  const at = () => new Date(now())
  const record = (entry) => {
    try {
      audit({ ...entry, at: at().toISOString() })
    } catch {
      // the log never stops the job
    }
  }

  // ---------- who is asking ----------

  async function person(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Google Classroom.')
    if (await people.isStudent(principal.userId)) refuse(403, 'forbidden', 'Google Classroom is connected by teachers. Your school looks after this account.')
  }
  async function on(principal) {
    await person(principal)
    if (!(await google.usable())) refuse(422, 'not_configured', 'Google Classroom is not set up on this server.')
  }
  const linkOf = (userId) => linkRows.findOne({ _id: userId })
  async function need(principal, capability) {
    await on(principal)
    const row = await linkOf(principal.userId)
    const missing = missingScopes(row?.scopes || [], capability)
    if (missing.length) refuse(409, 'needs_consent', NEED_WORDS[capability])
    return row
  }

  // ---------- one Classroom call as the person ----------

  function callFor(userId) {
    return async function call(method, path, body = null, retried = false) {
      let token = null
      try {
        token = await google.token(userId, { force: retried })
      } catch (error) {
        refuse(401, error?.code === 'busy' ? 'busy' : 'needs_sign_in', error?.code === 'busy' ? 'Google is busy. Try again in a minute.' : 'Connect Google Classroom again.')
      }
      if (!token) refuse(401, 'needs_sign_in', 'Connect Google Classroom again.')
      let response
      try {
        response = await fetch(base() + path, { method, headers: { authorization: `Bearer ${token}`, accept: 'application/json', ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })
      } catch {
        refuse(502, 'google_unreachable', 'Couldn\'t reach Google Classroom. Try again in a minute.')
      }
      if (response.status === 401 && !retried) return call(method, path, body, true)
      if (response.status === 401) refuse(401, 'needs_sign_in', 'Connect Google Classroom again.')
      if (response.status === 403) refuse(403, 'classroom_forbidden', 'Google Classroom refused that. You can only use classes you teach, and grades only on assignments Slatebox posted.')
      if (response.status === 404) refuse(404, 'not_found', 'Google Classroom couldn\'t find that class or assignment.')
      if (response.status === 429) refuse(429, 'busy', 'Google Classroom is busy. Try again in a minute.')
      if (!response.ok) refuse(502, 'google_failed', 'Google Classroom couldn\'t do that just now. Try again in a minute.')
      try {
        const textBody = await response.text()
        return textBody ? JSON.parse(textBody) : {}
      } catch {
        return refuse(502, 'google_failed', 'Google Classroom answered something Slatebox could not read.')
      }
    }
  }
  const clientFor = (userId) => createClassroomClient(callFor(userId))

  // ---------- status and connecting ----------

  /** Whether Classroom works here and for this person, which jobs they allowed, and which jobs this server offers. Never a token. */
  async function status(principal) {
    await person(principal)
    const usable = await google.usable()
    const row = usable ? await linkOf(principal.userId) : null
    const granted = row?.scopes || []
    return {
      available: usable,
      clientId: usable ? google.clientId() : null,
      connected: Boolean(row && classroomScopesIn(granted).length),
      capabilities: capabilitiesOf(granted),
      offers: { roster: Boolean(rosterImporter()), grades: Boolean(gradePassback() && scores()) },
      // what the browser asks Google for, per job: what is granted plus what the job needs
      consent: Object.fromEntries(CLASSROOM_CAPABILITIES.map((cap) => [cap, consentScopes(granted, cap)])),
      ...(row && { connectedAt: row.connectedAt?.toISOString?.() || null }),
    }
  }

  /**
   * The page's one-time code from Google's consent for a job (classes, roster or coursework): exchanged
   * here, sealed in the vault. The new grant replaces the old only when it carries what the job needs.
   */
  async function connect(principal, { code, capability = 'classes' }) {
    await on(principal)
    if (principal.tokenId || principal.kind !== 'person') refuse(403, 'runs_in_app', 'Connecting Google Classroom runs from your own click in Slatebox.')
    if (!CLASSROOM_CAPABILITIES.includes(capability)) refuse(400, 'invalid_request', 'capability is classes, roster or coursework.')
    if (typeof code !== 'string' || code.length < 8 || code.length > 2048) refuse(400, 'invalid_request', 'Google didn\'t send a sign-in code. Try again.')
    const existing = await linkOf(principal.userId)
    let exchanged
    try {
      exchanged = await google.exchange(code)
    } catch {
      refuse(422, 'google_refused', 'Google didn\'t finish the sign-in. Try again.')
    }
    const { tokens, granted } = exchanged || {}
    if (!tokens?.accessToken) refuse(422, 'google_refused', 'Google didn\'t finish the sign-in. Try again.')
    // Revoking at Google ends the person's whole grant to this app, so it happens only when nothing
    // else (an earlier Classroom grant, Google Drive) stands on it.
    const dropNew = async () => {
      if (!existing && !(await google.driveConnected(principal.userId).catch(() => true))) await google.revoke(tokens).catch(() => {})
    }
    const extra = (granted || []).filter((scope) => !CLASSROOM_TOLERATED.includes(scope))
    if (extra.length) {
      await dropNew()
      refuse(422, 'scope_wrong', 'Google granted more than Slatebox asked for, so Slatebox did not keep it. Ask your admin to check the Google app\'s setup.')
    }
    if (missingScopes(granted, capability).length) {
      await dropNew()
      refuse(422, 'scope_missing', 'Google didn\'t allow what this needs. Try again and leave the box ticked.')
    }
    if (!tokens.refreshToken) {
      await dropNew()
      refuse(422, 'no_offline', 'Google didn\'t give Slatebox lasting access. Try again.')
    }
    const scopes = classroomScopesIn(granted)
    await google.save(principal.userId, { ...tokens, scopes })
    if (existing) await linkRows.updateOne({ _id: principal.userId }, { $set: { scopes, updatedAt: at() } })
    else await linkRows.insertOne({ _id: principal.userId, scopes, googleId: null, connectedAt: at(), updatedAt: at() })
    record({ kind: 'classroom_connect', userId: principal.userId, capability, scopes: scopes.length })
    return { ok: true, capabilities: capabilitiesOf(scopes) }
  }

  // ---------- classes ----------

  async function courses(principal) {
    await need(principal, 'classes')
    const list = await clientFor(principal.userId).courses()
    const brought = new Set((await imports.find({ userId: principal.userId }).toArray()).map((row) => row.courseId))
    return { courses: list.map((course) => ({ ...course, imported: brought.has(course.id) })) }
  }

  // The teacher's own Google account id (userProfiles/me under the roster scope), kept on their link.
  async function teacherOf(principal, call) {
    const row = await linkOf(principal.userId)
    const me = await call('GET', '/v1/userProfiles/me')
    const googleId = isClassroomId(me?.id) ? me.id : null
    if (!googleId) refuse(502, 'google_failed', 'Google Classroom didn\'t say who you are. Try again.')
    if (row && row.googleId !== googleId) await linkRows.updateOne({ _id: principal.userId }, { $set: { googleId } })
    const name = me?.name || {}
    return { googleId, first: typeof name.givenName === 'string' ? name.givenName.slice(0, 40) : '', last: typeof name.familyName === 'string' ? name.familyName.slice(0, 40) : '' }
  }

  /** Bring a Classroom class in as a Slatebox class: its students become classroom-mode students of it. Teachers of that class only. */
  async function importClass(principal, { courseId }) {
    await need(principal, 'roster')
    const importer = rosterImporter()
    if (!importer) refuse(501, 'roster_unavailable', 'Bringing a class in needs Slatebox Classes, which is not on this server yet.')
    if (!isClassroomId(courseId)) refuse(400, 'invalid_request', 'Name a Google Classroom class.')
    const call = callFor(principal.userId)
    const client = createClassroomClient(call)
    const course = await client.course(courseId)
    if (!course) refuse(404, 'not_found', 'Google Classroom couldn\'t find that class.')
    const teacher = await teacherOf(principal, call)
    const teachers = await client.teachers(courseId)
    if (!teachers.some((t) => t.googleId === teacher.googleId)) refuse(403, 'forbidden', 'Only a teacher of this class can bring it in.')
    const students = await client.students(courseId)
    const roster = classroomRoster({ course, teacher, students })
    const result = (await importer.import(principal, { roster, course })) || {}
    const row = await imports.findOne({ userId: principal.userId, courseId })
    const fields = { name: course.name, section: course.section, students: roster.users.length - 1, classId: result.classId || null, importedAt: at() }
    if (row) await imports.updateOne({ _id: row._id }, { $set: fields })
    else await imports.insertOne({ _id: newId(), userId: principal.userId, courseId, ...fields })
    record({ kind: 'classroom_import', userId: principal.userId, students: fields.students })
    return { courseId, name: course.name, students: fields.students, classId: fields.classId, ...(result.counts && { counts: result.counts }) }
  }

  // ---------- posting ----------

  /**
   * link: { url, title } the slate's or course's student link, found and checked by the action (server/actions/classroom.mjs).
   */
  async function post(principal, { courseId, kind, shareId = null, projectId = null, title = '', instructions = '', dueDate = null, maxPoints = null }, link) {
    await need(principal, 'coursework')
    if (!isClassroomId(courseId)) refuse(400, 'invalid_request', 'Name a Google Classroom class.')
    if (!POST_KINDS.includes(kind)) refuse(400, 'invalid_request', 'kind is slate or course.')
    const target = kind === 'slate' ? shareId : projectId
    if (typeof target !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(target)) refuse(400, 'invalid_request', kind === 'slate' ? 'Name the slate (shareId).' : 'Name the course\'s project (projectId).')
    const due = dueDateOf(dueDate, now())
    if (due === undefined) refuse(400, 'invalid_request', 'The due date is a day from today on, as YYYY-MM-DD.')
    if (maxPoints != null && (!Number.isInteger(maxPoints) || maxPoints < 1 || maxPoints > POST_LIMITS.maxPoints)) refuse(400, 'invalid_request', `Points are a whole number from 1 to ${POST_LIMITS.maxPoints}.`)
    if (!link?.url) refuse(409, 'needs_link', 'Make a link students can open first.')
    const name = (typeof title === 'string' && title.trim() ? title.trim() : link.title || 'Slatebox').slice(0, POST_LIMITS.titleChars)
    const words = typeof instructions === 'string' ? instructions.trim().slice(0, POST_LIMITS.instructionsChars) : ''
    // a course is graded by its checks: it carries points (100 unless the teacher chose)
    const points = maxPoints ?? (kind === 'course' ? 100 : null)
    const made = await clientFor(principal.userId).createCourseWork(courseId, courseWorkBody({ title: name, instructions: words, url: link.url, linkTitle: link.title, maxPoints: points, dueDate: due }))
    if (!made) refuse(502, 'google_failed', 'Google Classroom didn\'t make the assignment. Try again.')
    const _id = newId()
    await posts.insertOne({ _id, userId: principal.userId, courseId, courseWorkId: made.id, kind, target, title: name, maxPoints: points, link: made.link, url: link.url, createdAt: at(), gradesSentAt: null })
    record({ kind: 'classroom_post', userId: principal.userId, what: kind })
    return { postId: _id, courseWorkId: made.id, link: made.link, title: name, maxPoints: points }
  }

  const postView = (row) => ({ postId: row._id, courseId: row.courseId, courseWorkId: row.courseWorkId, kind: row.kind, ...(row.kind === 'slate' ? { shareId: row.target } : { projectId: row.target }), title: row.title, maxPoints: row.maxPoints ?? null, link: row.link || null, createdAt: row.createdAt?.toISOString?.() || null, gradesSentAt: row.gradesSentAt?.toISOString?.() || null })

  async function postsOf(principal, { courseId = null } = {}) {
    await person(principal)
    const query = { userId: principal.userId, ...(courseId && { courseId }) }
    return { posts: (await posts.find(query, { sort: { createdAt: -1 }, limit: 200 }).toArray()).map(postView) }
  }

  // ---------- grades (behind gradePassback) ----------

  /**
   * Each student's knowledge-check score on a posted Learn course → their draft grade in Classroom, only
   * on an assignment Slatebox posted for this teacher. A student with no answered check, or with no
   * Slatebox account signed in with that Google account, is left alone.
   */
  async function sendGrades(principal, { postId }) {
    await need(principal, 'coursework')
    const readScores = gradePassback() ? scores() : null
    if (!readScores) refuse(409, 'grades_off', 'Sending grades to Google Classroom is not turned on on this server yet.')
    if (typeof postId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(postId)) refuse(400, 'invalid_request', 'Name an assignment Slatebox posted (postId).')
    const row = await posts.findOne({ _id: postId, userId: principal.userId })
    if (!row) refuse(404, 'not_found', 'There is no such assignment from Slatebox.')
    if (row.kind !== 'course' || !row.maxPoints) refuse(409, 'not_graded', 'Only a Learn course posted with points has grades to send.')
    const rows = await readScores(principal, row.target)
    const ids = await people.googleIdsOf(rows.map((r) => r.userId))
    const grades = new Map()
    for (const r of rows) {
      const googleId = ids.get(r.userId)
      const grade = gradeOf(r, row.maxPoints)
      if (googleId && grade != null) grades.set(googleId, grade)
    }
    const client = clientFor(principal.userId)
    const submissions = await client.submissions(row.courseId, row.courseWorkId)
    let sent = 0
    let unchanged = 0
    for (const sub of submissions) {
      const grade = grades.get(sub.googleId)
      if (grade == null) continue
      if (sub.draftGrade === grade) {
        unchanged += 1
        continue
      }
      await client.setDraftGrade(row.courseId, row.courseWorkId, sub.id, grade)
      sent += 1
    }
    await posts.updateOne({ _id: row._id }, { $set: { gradesSentAt: at() } })
    record({ kind: 'classroom_grades', userId: principal.userId, sent })
    return { sent, unchanged, noScore: Math.max(0, submissions.length - sent - unchanged) }
  }

  // ---------- disconnecting ----------

  /**
   * Forget Google Classroom: the grant (revoked at Google unless Google Drive stands on it too), the
   * classes brought in (Slatebox Classes deletes their students on its usual schedule) and the posts.
   * Assignments already in Classroom stay there.
   */
  async function disconnect(principal) {
    await person(principal)
    await keepAssignedMarks(await posts.find({ userId: principal.userId }, { projection: { target: 1 } }).toArray())
    const brought = await imports.find({ userId: principal.userId }).toArray()
    const importer = rosterImporter()
    if (brought.length && importer?.forget) await importer.forget(principal, brought.map((row) => row.courseId))
    await imports.deleteMany({ userId: principal.userId })
    const removedPosts = await posts.deleteMany({ userId: principal.userId })
    const drive = await google.driveConnected(principal.userId).catch(() => true)
    await google.remove(principal.userId, { revoke: !drive }).catch(() => {})
    await linkRows.deleteOne({ _id: principal.userId })
    record({ kind: 'classroom_disconnect', userId: principal.userId, classes: brought.length })
    return { ok: true, classes: brought.length, posts: removedPosts?.deletedCount ?? 0 }
  }

  return Object.freeze({ status, connect, courses, importClass, post, posts: postsOf, sendGrades, disconnect })
}

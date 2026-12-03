// Google Classroom for teachers (classroom.*) on every surface: the Classroom page and the Share dialog
// (Meteor methods), /api/v1, exec scripts, the MCP tools and the CLI. The rules are in
// server/classroom/service.mjs; the running service comes from server/classroom/hub.mjs.
//   classroom.status       whether Classroom works here and for the caller, and which jobs they allowed
//   classroom.connect      the app's own page finishes Google's consent for one job (people, in the app only)
//   classroom.courses      the classes the caller teaches in Google Classroom
//   classroom.importClass  bring one in as a Slatebox class (when Slatebox Classes is on this server)
//   classroom.post         post a slate or a Learn course as an assignment with a link students can open
//   classroom.posts        the assignments Slatebox posted for the caller
//   classroom.sendGrades   a posted course's knowledge-check scores → draft grades (when turned on here)
//   classroom.disconnect   forget it all; assignments already in Classroom stay there
/* eslint-disable no-underscore-dangle */
// Tool-only ('education' toolset): typed tools an agent calls on its own, never lines of exec's description.
import { defineAction } from './registry.mjs'
import { ActionError, problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { projectIdInput } from './project-schemas.mjs'
import { classroomLinks, classroomService } from '../classroom/hub.mjs'
import { ClassroomError } from '../classroom/service.mjs'
import { sharingVisibility } from '../methods/general-slate-link.mjs'
import { slateClassroomLink, CLASSROOM_WORDS as SHARE_WORDS } from '../../imports/api/common/education.mjs'
import { CLASSROOM_CAPABILITIES, POST_KINDS, POST_LIMITS } from '../../imports/api/common/google-classroom.mjs'
import { atLeast } from '../../imports/api/common/project-roles.mjs'

const TOOLSET = 'education'
export const NOT_CONFIGURED = 'Google Classroom is not set up on this server.'
export const COURSE_NEEDS_LINK = 'Students open a course by its project\'s link. Make one first: open the project, choose Share, and make a link anyone with it can open.'

const serviceOf = () => {
  const service = classroomService()
  if (!service) throw problem(422, 'not_configured', NOT_CONFIGURED)
  return service
}
// The service's refusals keep their status and code on every surface (a Google outage is a 502, not a 500).
const run = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    if (error instanceof ClassroomError) throw new ActionError(error.status, error.code, error.message)
    throw error
  }
}

const courseIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A Google Classroom class id, as list_classroom_classes gives it.' }
const postIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'An assignment Slatebox posted, as list_classroom_posts gives it.' }
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length && { required }) })
const capabilityFlags = obj({ classes: { type: 'boolean' }, roster: { type: 'boolean' }, coursework: { type: 'boolean' } })
const integration = (actionId) => ({ action: 'integration.changed', target: () => ({ type: 'integration', name: 'Google Classroom' }), details: () => ({ actionId }) })

/** The link students open for a slate: its unlisted or public link. The caller must be able to edit it. */
async function slateLink(principal, shareId, ctx) {
  const slate = await loadSlate(true)(principal, { shareId }, ctx)
  const grant = await classroomLinks()?.slateGrant?.(slate._id)
  const url = slateClassroomLink({ visibility: sharingVisibility(slate), grant, origin: ctx.deps.appOrigin?.() })
  if (!url) throw problem(409, 'needs_link', SHARE_WORDS.needsLink)
  return { url, title: slate.options?.name || 'Slate' }
}

/** The link students open for a Learn course: its project's link. A manager of the course's project only. */
async function courseLink(principal, projectId, ctx) {
  if (!ctx.deps.projects?.get) throw problem(501, 'not_available', 'Courses are not available on this server.')
  const project = await ctx.deps.projects.get(principal, projectId)
  if (!atLeast(project.role, 'manager')) throw problem(403, 'forbidden', 'Only a manager of this course\'s project can post it to a class.')
  if (!project.course) throw problem(404, 'no_course', 'This project is not a course yet.')
  const key = await classroomLinks()?.projectLinkKey?.(project.projectId)
  if (!key) throw problem(409, 'needs_link', COURSE_NEEDS_LINK)
  return { url: new URL(`/p/${key}`, ctx.deps.appOrigin?.() || 'https://app.slatebox.com').href, title: project.course.title || project.name || 'Course' }
}

export default [
  defineAction({
    id: 'classroom.status',
    title: 'Google Classroom connection',
    description: 'Whether Google Classroom works on this server and for you: connected or not, which jobs you allowed (see your classes, bring a class in, post assignments), and which jobs this server offers (bringing a class in needs Slatebox Classes; sending grades is turned on by the server). Never a token, never an email address.',
    toolset: TOOLSET,
    kind: 'read',
    scope: 'slates:read',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'GET', path: '/classroom', operationId: 'getClassroomStatus' } },
    input: { type: 'object', properties: {}, additionalProperties: false },
    output: obj({
      available: { type: 'boolean' },
      clientId: { type: ['string', 'null'], description: 'The Google OAuth client id the page asks Google with (public by nature).' },
      connected: { type: 'boolean' },
      capabilities: capabilityFlags,
      offers: obj({ roster: { type: 'boolean' }, grades: { type: 'boolean' } }),
      consent: { type: 'object', description: 'Per job, the Google scopes the page asks for (what is granted plus what the job needs).' },
      connectedAt: { type: ['string', 'null'] },
    }),
    tool: { name: 'get_classroom_status', title: 'Read the Google Classroom connection', description: 'Read whether Google Classroom is connected for the person and which jobs they allowed.' },
    async handler(principal) {
      const service = classroomService()
      if (!service) return { available: false, clientId: null, connected: false, capabilities: { classes: false, roster: false, coursework: false }, offers: { roster: false, grades: false }, consent: {} }
      return run(() => service.status(principal))
    },
  }),
  defineAction({
    id: 'classroom.connect',
    title: 'Connect Google Classroom',
    description: 'Finish Google\'s consent for one job (classes, roster or coursework) from the app\'s own page: the one-time code Google gave this browser is exchanged on the server, and what Google issues is kept encrypted for you alone. People only, in the app.',
    toolset: TOOLSET,
    kind: 'write',
    idempotency: 'optional',
    changesNoSlate: true,
    openWorld: true,
    scope: 'slates:write',
    principals: ['person'],
    mounts: { ddp: true },
    input: { type: 'object', properties: { code: { type: 'string', minLength: 8, maxLength: 2048, writeOnly: true }, capability: { type: 'string', enum: [...CLASSROOM_CAPABILITIES] } }, required: ['code', 'capability'], additionalProperties: false },
    output: obj({ ok: { type: 'boolean' }, capabilities: capabilityFlags }),
    audit: integration('classroom.connect'),
    handler: (principal, input) => run(() => serviceOf().connect(principal, input)),
  }),
  defineAction({
    id: 'classroom.courses',
    title: 'Your Google Classroom classes',
    description: 'The active Google Classroom classes you teach: id, name, section, room, its Classroom link, and whether you brought it into Slatebox. Needs Google Classroom connected.',
    toolset: TOOLSET,
    kind: 'read',
    scope: 'slates:read',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'GET', path: '/classroom/courses', operationId: 'listClassroomCourses' } },
    input: { type: 'object', properties: {}, additionalProperties: false },
    output: obj({ courses: { type: 'array', items: obj({ id: { type: 'string' }, name: { type: 'string' }, section: { type: 'string' }, room: { type: 'string' }, link: { type: ['string', 'null'] }, imported: { type: 'boolean' } }) } }),
    tool: { name: 'list_classroom_classes', title: 'List the person\'s Google Classroom classes', description: 'List the Google Classroom classes the person teaches.' },
    handler: (principal) => run(() => serviceOf().courses(principal)),
  }),
  defineAction({
    id: 'classroom.importClass',
    title: 'Bring a Google Classroom class in',
    description: 'Bring one of your Google Classroom classes into Slatebox as a class: its students become classroom-mode student accounts in your class, matched by their Google account (never by email). Students under 13, or of unknown age, get the school rules for young students. Only a teacher of that class. Needs Slatebox Classes on this server (classroom.status offers.roster).',
    toolset: TOOLSET,
    kind: 'write',
    idempotency: 'optional',
    changesNoSlate: true,
    openWorld: true,
    scope: 'projects:write',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'POST', path: '/classroom/courses/{courseId}/import', operationId: 'importClassroomCourse' } },
    input: { type: 'object', properties: { courseId: courseIdInput }, required: ['courseId'], additionalProperties: false },
    output: obj({ courseId: { type: 'string' }, name: { type: 'string' }, students: { type: 'integer' }, classId: { type: ['string', 'null'] }, counts: { type: 'object' } }),
    tool: { name: 'import_classroom_class', title: 'Bring a Google Classroom class into Slatebox', description: 'Bring one of the person\'s Google Classroom classes in as a Slatebox class with its students.', annotations: { openWorldHint: true } },
    audit: integration('classroom.importClass'),
    handler: (principal, input) => run(() => serviceOf().importClass(principal, input)),
  }),
  defineAction({
    id: 'classroom.post',
    title: 'Post to Google Classroom',
    description: 'Post a slate (kind slate, shareId) or a Learn course (kind course, projectId) to one of your Google Classroom classes as an assignment, with a link students open in Slatebox: the slate\'s unlisted or public link, or the course project\'s link (make one first; needs_link says how). Optional title, instructions, due date (YYYY-MM-DD) and points (a course gets 100 unless you choose). Students see it at once in Classroom.',
    toolset: TOOLSET,
    kind: 'write',
    idempotency: 'optional',
    openWorld: true,
    confirm: true,
    scope: 'slates:write',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'POST', path: '/classroom/courses/{courseId}/posts', operationId: 'postToClassroom' } },
    input: {
      type: 'object',
      properties: {
        courseId: courseIdInput,
        kind: { type: 'string', enum: [...POST_KINDS] },
        shareId: { ...shareIdInput, description: 'kind slate: the slate to post.' },
        projectId: { ...projectIdInput, description: 'kind course: the course\'s project.' },
        title: { type: 'string', maxLength: POST_LIMITS.titleChars, description: 'The assignment\'s title (else the slate\'s or course\'s name).' },
        instructions: { type: 'string', maxLength: POST_LIMITS.instructionsChars },
        dueDate: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Due that day (23:59 UTC).' },
        maxPoints: { type: 'integer', minimum: 1, maximum: POST_LIMITS.maxPoints },
      },
      required: ['courseId', 'kind'],
      additionalProperties: false,
    },
    output: obj({ postId: { type: 'string' }, courseWorkId: { type: 'string' }, link: { type: ['string', 'null'], description: 'The assignment in Classroom.' }, title: { type: 'string' }, maxPoints: { type: ['integer', 'null'] } }),
    tool: { name: 'post_to_classroom', title: 'Post a slate or Learn course to a Google Classroom class', description: 'Post a slate or a Learn course to one of the person\'s Google Classroom classes as an assignment with a link.', annotations: { openWorldHint: true } },
    audit: integration('classroom.post'),
    async handler(principal, input, ctx) {
      const service = serviceOf()
      // the link first: a slate or course the caller may not post answers before anything reaches Google
      let link = null
      if (input.kind === 'course' && input.projectId) link = await courseLink(principal, input.projectId, ctx)
      else if (input.kind === 'slate' && input.shareId) link = await slateLink(principal, input.shareId, ctx)
      if (!link) throw problem(400, 'invalid_request', input.kind === 'course' ? 'Name the course\'s project (projectId).' : 'Name the slate (shareId).')
      return run(() => service.post(principal, input, link))
    },
  }),
  defineAction({
    id: 'classroom.posts',
    title: 'Assignments Slatebox posted to Google Classroom',
    description: 'The assignments Slatebox posted to Google Classroom for you (newest first), optionally for one class: the slate or course, its title, points, its Classroom link, and when grades were last sent.',
    toolset: TOOLSET,
    kind: 'read',
    scope: 'slates:read',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'GET', path: '/classroom/posts', operationId: 'listClassroomPosts' } },
    input: { type: 'object', properties: { courseId: courseIdInput }, additionalProperties: false },
    output: obj({ posts: { type: 'array', items: { type: 'object' } } }),
    tool: { name: 'list_classroom_posts', title: 'List assignments Slatebox posted to Google Classroom', description: 'List the assignments Slatebox posted to Google Classroom for the person.' },
    handler: (principal, input) => run(() => serviceOf().posts(principal, input)),
  }),
  defineAction({
    id: 'classroom.sendGrades',
    title: 'Send scores to Google Classroom',
    description: 'For a Learn course Slatebox posted with points: each student\'s knowledge-check score goes to Google Classroom as a draft grade (the share of check points earned, times the assignment\'s points). The teacher reviews and returns grades in Classroom. Only on assignments Slatebox posted; a student with no answered check, or not signed in to Slatebox with that Google account, is left alone. Off until this server turns it on (grades_off).',
    toolset: TOOLSET,
    kind: 'write',
    idempotency: 'optional',
    openWorld: true,
    confirm: true,
    scope: 'projects:write',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'POST', path: '/classroom/posts/{postId}/grades', operationId: 'sendClassroomGrades' } },
    input: { type: 'object', properties: { postId: postIdInput }, required: ['postId'], additionalProperties: false },
    output: obj({ sent: { type: 'integer' }, unchanged: { type: 'integer' }, noScore: { type: 'integer' } }),
    tool: { name: 'send_classroom_grades', title: 'Send a Learn course\'s scores to Google Classroom as draft grades', description: 'Send knowledge-check scores for a posted Learn course to Google Classroom as draft grades.', annotations: { openWorldHint: true } },
    audit: integration('classroom.sendGrades'),
    handler: (principal, input) => run(() => serviceOf().sendGrades(principal, input)),
  }),
  defineAction({
    id: 'classroom.disconnect',
    title: 'Disconnect Google Classroom',
    description: 'Forget Google Classroom: Slatebox lets go of its access, the classes you brought in (their student accounts are deleted on Slatebox Classes\' usual schedule) and its record of the assignments it posted. Assignments already in Classroom stay there.',
    toolset: TOOLSET,
    kind: 'write',
    idempotency: 'optional',
    destructive: true,
    confirm: true,
    openWorld: true,
    scope: 'slates:write',
    principals: ['person', 'agent'],
    mounts: { ddp: true, http: { method: 'POST', path: '/classroom/disconnect', operationId: 'disconnectClassroom' } },
    input: { type: 'object', properties: {}, additionalProperties: false },
    output: obj({ ok: { type: 'boolean' }, classes: { type: 'integer' }, posts: { type: 'integer' } }),
    tool: { name: 'disconnect_classroom', title: 'Disconnect Google Classroom', description: 'Disconnect Google Classroom and forget the classes and assignments Slatebox kept from it.', annotations: { destructiveHint: true, openWorldHint: true } },
    audit: integration('classroom.disconnect'),
    handler: (principal) => run(() => serviceOf().disconnect(principal)),
  }),
]

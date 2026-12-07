// Courses (Slatebox Learn U3) on every surface: the project page and the canvas (Meteor methods over DDP), /api/v1,
// exec scripts, the MCP tools and the CLI. A course is a project with a course record: a path of its slates (lessons,
// overviews, knowledge checks, group exercises), taken in learn mode. The rules are in server/learn/courses.mjs.
//   learn.setCourse      an editor: make the project a course or change its record; null takes it away (a manager)
//   learn.updatePath     an editor: the path, the whole list, on the course's revision
//   learn.publishCourse  a manager: freeze what learners take (contentHash) and bump the version when it changed
//   learn.progress       anyone who may open the project: the course and their place in it
//   learn.markSeen       the learner: a step opened, still open (a lesson read), or an overview's last slide
//   learn.mine           the courses the learner has started ("My learning")
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { projectIdInput } from './project-schemas.mjs'
import { COURSE_LEVELS, COURSE_LIMITS, EXERCISE_MODES, RECERT_MONTHS, STEP_KINDS } from '../../imports/api/common/learn/course-model.mjs'

const TOOLSET = 'learning'

const coursesOf = (deps) => {
  if (!deps.learn?.courses) throw problem(501, 'not_available', 'Courses are not available on this server.')
  return deps.learn.courses
}
const asProblem = (error) => (error?.name === 'LearnError'
  ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) })
  : error)
const run = async (fn) => {
  try { return await fn() } catch (error) { throw asProblem(error) }
}

const linkKeyInput = { type: 'string', minLength: 16, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The key of a link to the project (/p/<key>), for someone who opens it by link. Not used by tokens.' }
const slug = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$' }

const stepInput = {
  type: 'object',
  description: 'One step: a slate of the project, by slateId or shareId.',
  properties: {
    stepId: { ...slug, description: 'Its own short id, used once in the path.' },
    kind: { type: 'string', enum: [...STEP_KINDS], description: 'read: a lesson; present: an overview played as a deck; check: a knowledge check (a quiz board); exercise: a group exercise.' },
    slateId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' },
    shareId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' },
    title: { type: 'string', maxLength: COURSE_LIMITS.stepTitle, description: 'What the step is called (else its slate\'s name).' },
    required: { type: 'boolean', default: true },
    parentStepId: { ...slug, description: 'A drill-in moment: the read or present step it sits under (one level deep).' },
    passMark: { type: 'integer', minimum: 0, maximum: 100, description: 'A check step\'s pass mark, in percent (else the course\'s).' },
    boardId: { type: 'string', pattern: '^[a-z0-9]{1,12}$', description: 'A check step: the board that is the check (main by default).' },
    exercise: {
      type: 'object',
      properties: { format: { type: 'string', maxLength: 40 }, minPeople: { type: 'integer', minimum: 1, maximum: COURSE_LIMITS.minPeople }, mode: { type: 'string', enum: [...EXERCISE_MODES] } },
      additionalProperties: false,
    },
  },
  required: ['stepId', 'kind'],
  additionalProperties: false,
}
const courseInput = {
  type: ['object', 'null'],
  description: 'The course record (only the fields you send change), or null to stop the project being a course.',
  properties: {
    title: { type: 'string', minLength: 1, maxLength: COURSE_LIMITS.title },
    summary: { type: 'string', maxLength: COURSE_LIMITS.summary },
    level: { type: 'string', enum: [...COURSE_LEVELS] },
    minutes: { type: 'integer', minimum: 0, maximum: COURSE_LIMITS.minutes },
    path: { type: 'array', maxItems: COURSE_LIMITS.steps, items: stepInput },
    completion: { type: 'object', properties: { passMark: { type: 'integer', minimum: 0, maximum: 100 } }, additionalProperties: false },
    badge: {
      type: ['object', 'null'],
      properties: { name: { type: 'string', maxLength: COURSE_LIMITS.badgeName }, color: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, icon: { type: 'string', pattern: '^[0-9]{1,12}$', description: 'A Noun Project icon id.' }, criteria: { type: 'string', maxLength: COURSE_LIMITS.criteria } },
      additionalProperties: false,
    },
    recertMonths: { type: 'integer', enum: [...RECERT_MONTHS] },
  },
  additionalProperties: false,
}

const stepOutput = {
  type: 'object',
  properties: {
    n: { type: 'integer' },
    stepId: { type: 'string' },
    kind: { type: 'string', enum: [...STEP_KINDS] },
    title: { type: 'string', description: 'The step\'s own title, else its slate\'s name.' },
    titleSet: { type: 'boolean', description: 'The author named the step (else the title is the slate\'s name).' },
    slateId: { type: 'string' },
    shareId: { type: ['string', 'null'], description: 'null when the slate is no longer in the project.' },
    url: { type: ['string', 'null'], description: 'Opens the step in learn mode.' },
    parentStepId: { type: ['string', 'null'] },
    required: { type: 'boolean' },
    passMark: { type: 'integer', description: 'A check step\'s pass mark: its own, else the course\'s.' },
    passMarkSet: { type: 'boolean', description: 'The step has a pass mark of its own.' },
    boardId: { type: 'string' },
    exercise: { type: 'object' },
  },
  required: ['n', 'stepId', 'kind', 'title', 'slateId', 'shareId', 'parentStepId', 'required'],
}
const courseOutput = {
  type: 'object',
  properties: {
    projectId: { type: 'string' },
    projectName: { type: 'string' },
    title: { type: 'string' },
    summary: { type: 'string' },
    level: { type: 'string' },
    minutes: { type: 'integer' },
    minutesText: { type: 'string' },
    version: { type: 'integer', description: 'The published version (0 before the first publish).' },
    rev: { type: 'integer', description: 'The record\'s revision: learn.setCourse and learn.updatePath name it as rev.' },
    publishedAt: { type: ['string', 'null'] },
    changedSincePublished: { type: 'boolean' },
    contentHash: { type: ['string', 'null'] },
    completion: { type: 'object', properties: { allRequired: { type: 'boolean' }, passMark: { type: 'integer' } } },
    badge: { type: ['object', 'null'], description: 'The badge; name is the one its certificate carries (the course title or a short form of it).' },
    badgeTypedName: { type: ['string', 'null'], description: 'The badge name the author typed, when it is not the course title or a short form of it (so certificates use the course title).' },
    recertMonths: { type: 'integer' },
    role: { type: 'string' },
    canEdit: { type: 'boolean' },
    canPublish: { type: 'boolean' },
    path: { type: 'array', items: stepOutput },
  },
  required: ['projectId', 'title', 'version', 'rev', 'path', 'role', 'canEdit'],
}
const problemsOutput = {
  type: 'array',
  description: 'What still stops the course being published (a check with no answers yet, no steps ...).',
  items: { type: 'object', properties: { code: { type: 'string' }, stepId: { type: 'string' }, rule: { type: 'string', description: 'certificate_policy: the badge or issuer rule (reserved_word, brand, issuer, title).' }, field: { type: 'string', description: 'certificate_policy: title, badgeName or issuer.' }, message: { type: 'string' } }, required: ['code', 'message'] },
}
// Why a completed course earned no certificate (certificates.mjs heldOf), so an agent can say it as the player does.
export const certificateHeldOutput = {
  type: 'object',
  description: 'Present when the course is complete but no certificate was issued: why (code certificate_policy: the author must change the badge, title or issuer; agent_attempt; not_passed; renew_checks) and what to tell the learner.',
  properties: { code: { type: 'string' }, message: { type: 'string' } },
  required: ['code', 'message'],
}
const progressOutput = {
  type: 'object',
  properties: {
    courseVersion: { type: 'integer' },
    startedAt: { type: ['string', 'null'] },
    completedAt: { type: ['string', 'null'] },
    complete: { type: 'boolean' },
    done: { type: 'integer' },
    required: { type: 'integer' },
    percent: { type: 'integer' },
    next: { type: ['string', 'null'], description: 'The next step to take.' },
    credentialId: { type: ['string', 'null'], description: 'The certificate this learner earned for the course (learn.getCertificate).' },
    credential: {
      type: ['object', 'null'],
      description: 'The certificate earned for the course, once complete: its id, the address anyone checks it at, when it lapses, and issuedNow (it was issued by this very call).',
      properties: { certificateId: { type: 'string' }, verifyUrl: { type: 'string' }, issuedAt: { type: 'string' }, expiresAt: { type: ['string', 'null'] }, expired: { type: 'boolean' }, issuedNow: { type: 'boolean' }, linkedInUrl: { type: ['string', 'null'], description: 'LinkedIn\'s Add to profile address, filled in.' }, issuer: { type: ['string', 'null'] } },
    },
    certificateHeld: certificateHeldOutput,
    steps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          stepId: { type: 'string' }, done: { type: 'boolean' }, seen: { type: 'boolean' }, attempts: { type: 'integer' }, doneAt: { type: ['string', 'null'] },
          best: { type: ['object', 'null'], properties: { score: { type: 'integer' }, max: { type: 'integer' }, percent: { type: 'integer' }, via: { type: 'string' } } },
        },
        required: ['stepId', 'done', 'seen'],
      },
    },
  },
  required: ['done', 'required', 'percent', 'complete', 'next', 'steps'],
}
const courseTarget = (input, output) => ({ type: 'project', id: output?.course?.projectId || input.projectId, ...(output?.course?.title && { name: output.course.title }) })

export const learnSetCourse = defineAction({
  id: 'learn.setCourse',
  title: 'Set a project\'s course',
  description:
    'Make a project a course, or change its course: title, summary, level, minutes, the path of steps (each a slate of the project, by slateId or shareId: read for a lesson, present for an overview deck, check for a knowledge check, exercise for a group exercise; parentStepId makes a drill-in moment under a read or present step, one level deep), the pass mark, the badge and how often it must be taken again (recertMonths). Only the fields sent change. Answers the course and the problems that still stop it being published. course null stops the project being a course (a manager). An editor of the project, signed in.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'PUT', path: '/projects/{projectId}/course', operationId: 'setCourse' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, course: courseInput, rev: { type: 'integer', minimum: 0, description: 'The course revision you read: a stale one is refused (409 stale).' } },
    required: ['projectId', 'course'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { course: { anyOf: [courseOutput, { type: 'null' }] }, problems: problemsOutput, removed: { type: 'boolean' } }, required: ['course', 'problems'] },
  audit: { action: 'learn.course_changed', target: courseTarget, details: (input) => ({ mode: input.course === null ? 'removed' : 'changed' }) },
  // destructiveHint true (reviewed with the OpenAI rescan, 2026-12-04): the fields sent overwrite the course's, and
  // course null stops the project being a course.
  tool: { name: 'set_course', title: 'Make a project a course', description: 'Make a project a course or change its course: title, level, minutes and the path of slates (lessons, overviews, knowledge checks, exercises). The fields sent replace the course\'s; course null stops the project being a course.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps }) => run(() => coursesOf(deps).setCourse(principal, input)),
})

export const learnUpdatePath = defineAction({
  id: 'learn.updatePath',
  title: 'Update a course\'s path',
  description:
    'Replace a course\'s path of steps, the whole list in order (each a slate of the project by slateId or shareId; drill-ins name parentStepId). A slate outside the project is refused. Name the course revision you read as rev to be refused (409 stale) when someone changed it since. An editor of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'PUT', path: '/projects/{projectId}/course/path', operationId: 'updateCoursePath' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, path: { type: 'array', maxItems: COURSE_LIMITS.steps, items: stepInput }, rev: { type: 'integer', minimum: 0 } },
    required: ['projectId', 'path'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { course: courseOutput, problems: problemsOutput }, required: ['course', 'problems'] },
  audit: { action: 'learn.course_changed', target: courseTarget, details: () => ({ mode: 'path' }) },
  // destructiveHint true (reviewed with the OpenAI rescan, 2026-12-04): the whole path is replaced; steps left out are gone.
  tool: { name: 'update_course_path', title: 'Change a course\'s steps', description: 'Replace the whole path of steps of a course (lessons, overviews, knowledge checks and exercises, in order): steps left out are removed.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps }) => run(() => coursesOf(deps).updatePath(principal, input)),
})

export const learnPublishCourse = defineAction({
  id: 'learn.publishCourse',
  title: 'Publish a course',
  description:
    'Publish a course: what learners take is frozen as a hash of the path, each step slate\'s saved revision and its answers\' revision (contentHash), and the version goes up by one when that changed since the last publish (changed false: nothing to publish). Refused (409 course_not_ready) while a step\'s slate is outside the project, a check step\'s slate has no knowledge check or a check has questions with no answers kept; refused (409 certificate_policy) while the course title, badge name or issuer (the team, or the owner for a personal project) claims an authority the course does not have (Slatebox, official, accredited, certified by, or a brand or organization as if it gave the badge). certificate says what its certificates will name: the issuer (the author, verified by the server) and the badge (the course title or a short form of it). A manager of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/publish', operationId: 'publishCourse' } },
  input: { type: 'object', properties: { projectId: projectIdInput }, required: ['projectId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      course: courseOutput,
      version: { type: 'integer' },
      contentHash: { type: 'string' },
      changed: { type: 'boolean' },
      certificate: {
        type: 'object',
        description: 'What the course\'s certificates will name.',
        properties: {
          issuer: { type: 'string', description: 'The issuer: Slatebox for a Slatebox library course, else the team or the project owner (verified by the server that signs it).' },
          badgeName: { type: 'string', description: 'The badge: the course title or a short form of it.' },
          library: { type: 'boolean' },
          note: { type: 'string', description: 'Set when the badge name was not the course title or a short form of it, so the badge is named after the title.' },
        },
        required: ['issuer', 'badgeName', 'library'],
      },
    },
    required: ['course', 'version', 'contentHash', 'changed'],
  },
  audit: { action: 'learn.course_published', target: courseTarget, details: (_input, output) => ({ count: output?.version ?? 0, hash: String(output?.contentHash || '').slice(0, 16) }) },
  // destructiveHint true (reviewed with the OpenAI rescan, 2026-12-04): the new version replaces the one learners take.
  tool: { name: 'publish_course', title: 'Publish a course', description: 'Publish a course\'s current path and slates as a new version for learners: it replaces the version they take.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps }) => run(() => coursesOf(deps).publish(principal, input)),
})

export const learnProgress = defineAction({
  id: 'learn.progress',
  title: 'Course progress',
  description:
    'A project\'s course and your place in it: every step (with the address that opens it in learn mode), which are done, your highest score on each knowledge check, how many of the required steps are done, the next step and whether you completed it. A step is done: a lesson (read) once open 20 seconds in learn mode with every drill-in under it opened; an overview (present) once its deck reached the last slide; a check once an attempt of your own (never an agent\'s practice) scored at least its pass mark; an exercise once you were credited. Anyone who may open the project; linkKey for a project opened by link.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}/course/progress', operationId: 'getCourseProgress' } },
  input: { type: 'object', properties: { projectId: projectIdInput, linkKey: linkKeyInput }, required: ['projectId'], additionalProperties: false },
  output: { type: 'object', properties: { course: courseOutput, progress: progressOutput }, required: ['course', 'progress'] },
  tool: { name: 'get_course_progress', title: 'Read a course and your progress', description: 'Read a project\'s course: its steps, which you have done, your highest check scores and the next step.' },
  handler: (principal, input, { deps }) => run(() => coursesOf(deps).progress(principal, input)),
})

export const learnMarkSeen = defineAction({
  id: 'learn.markSeen',
  title: 'Mark a course step seen',
  description:
    'Tell the course what you saw of a step: event open (its slate opened in learn mode), stay (still open: a lesson counts as read 20 seconds after it opened, on the server\'s clock) or lastSlide (an overview\'s deck reached its last slide). Answers your progress. The learner, or their agent.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/steps/{stepId}/seen', operationId: 'markStepSeen' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, stepId: slug, event: { type: 'string', enum: ['open', 'stay', 'lastSlide'], default: 'open' }, linkKey: linkKeyInput },
    required: ['projectId', 'stepId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { stepId: { type: 'string' }, course: courseOutput, progress: progressOutput }, required: ['stepId', 'course', 'progress'] },
  audit: { off: 'a learner\'s own progress through a course: kept to themselves', agentWrite: false },
  tool: { name: 'mark_step_seen', title: 'Mark a course step seen', description: 'Record that a course step was opened, read, or its overview deck finished.' },
  handler: (principal, input, { deps }) => run(() => coursesOf(deps).markSeen(principal, input)),
})

export const learnMine = defineAction({
  id: 'learn.mine',
  title: 'My learning',
  description: 'The courses you have started, newest first: how many of their required steps you have done, and whether you completed them.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning', operationId: 'listMyLearning' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      courses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            projectId: { type: 'string' }, title: { type: 'string' }, minutesText: { type: 'string' }, version: { type: 'integer' },
            done: { type: 'integer' }, required: { type: 'integer' }, percent: { type: 'integer' }, complete: { type: 'boolean' },
            startedAt: { type: ['string', 'null'] }, updatedAt: { type: ['string', 'null'] }, completedAt: { type: ['string', 'null'] },
            credentialId: { type: ['string', 'null'] }, url: { type: ['string', 'null'] },
          },
          required: ['projectId', 'title', 'done', 'required', 'percent', 'complete'],
        },
      },
    },
    required: ['courses'],
  },
  tool: { name: 'list_my_learning', title: 'List my courses', description: 'List the courses you have started, with how far along you are.' },
  handler: (principal, _input, { deps }) => run(() => coursesOf(deps).mine(principal)),
})

export default [learnSetCourse, learnUpdatePath, learnPublishCourse, learnProgress, learnMarkSeen, learnMine]

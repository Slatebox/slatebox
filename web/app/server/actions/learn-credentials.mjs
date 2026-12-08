// Certificates, assignments and the learners report (Slatebox Learn U4) on every surface: the app (Meteor methods over
// DDP), /api/v1, exec scripts, the MCP tools and the CLI. The rules are in server/learn/certificates.mjs,
// assignments.mjs and report.mjs. Free for everyone (MIT).
//   learn.certificates     your own certificates (list_certificates)
//   learn.getCertificate   one certificate by its id, as anyone with its address reads it, with its signed Open Badges
//                          3.0 credential and that credential's check (get_certificate)
//   learn.revokeCertificate  a manager or owner of the course's project, or a team admin: revoke one (revoke_certificate)
//   learn.setCertificateSharing  the holder: show their name on the badge's share card and live README badge, or not
//                          (set_certificate_sharing; off unless they turn it on)
//   learn.assign           a manager: ask a person, a team or an address to take the course (assign_course)
//   learn.unassign         a manager: take an assignment back (unassign_course)
//   learn.report           a manager: the course's learners, their progress, scores and certificates (course_report)
// A certificate is issued on its own when a learner completes a course (learn.markSeen, learn.submit, learn.progress
// answer it as progress.credential): there is no action that issues one.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { projectIdInput } from './project-schemas.mjs'
import { RECERT_MONTHS } from '../../imports/api/common/learn/course-model.mjs'
import { LEARNER_STATUSES } from '../../imports/api/common/learn/report.mjs'

const TOOLSET = 'learning'

const learnPart = (deps, part, words) => {
  if (!deps.learn?.[part]) throw problem(501, 'not_available', words)
  return deps.learn[part]
}
const asProblem = (error) => (error?.name === 'LearnError'
  ? problem(error.status, error.code, error.message, error.details && { details: error.details })
  : error)
const run = async (fn) => {
  try { return await fn() } catch (error) { throw asProblem(error) }
}

const certificateIdInput = { type: 'string', minLength: 17, maxLength: 40, pattern: '^[A-Za-z0-9]+$', description: 'The certificate\'s id: the end of its /verify/<id> address.' }
const certificateOutput = {
  type: 'object',
  properties: {
    certificateId: { type: 'string' },
    kind: { type: 'string', enum: ['certificate'] },
    learner: { type: 'object', properties: { name: { type: 'string' } }, description: 'Who earned it, by name (never an address).' },
    course: { type: 'object', properties: { projectId: { type: 'string' }, title: { type: 'string' }, version: { type: 'integer' }, contentHash: { type: ['string', 'null'] } } },
    badge: { type: 'object', properties: { name: { type: 'string' }, color: { type: 'string' }, icon: { type: 'string' }, criteria: { type: 'string' } } },
    score: { type: 'object', properties: { score: { type: 'integer' }, max: { type: 'integer' }, percent: { type: 'integer' } }, description: 'The highest score of the learner\'s own attempts at the course\'s knowledge checks, added up.' },
    checks: { type: 'array', items: { type: 'object' } },
    steps: { type: 'integer', description: 'How many required steps the course had.' },
    issuer: { type: 'string', description: 'Who issued it: Slatebox for a Slatebox library course; otherwise the course\'s author (its project\'s team, or the owner\'s name for a personal project).' },
    issuedBy: {
      type: 'object',
      description: 'Who issued it and who checks it: name (as issuer), kind (library, team or person), library (a Slatebox library course: only then Slatebox\'s LinkedIn page), verifiedBy (the host that signed it or keeps its record; /verify only).',
      properties: { name: { type: 'string' }, kind: { type: ['string', 'null'], enum: ['library', 'team', 'person', null] }, library: { type: 'boolean' }, verifiedBy: { type: ['string', 'null'] } },
    },
    issuedAt: { type: 'string' },
    expiresAt: { type: ['string', 'null'], description: 'When it lapses (the course\'s recertMonths, or the learner\'s assignment\'s); null: never.' },
    expired: { type: 'boolean' },
    renews: { type: ['string', 'null'], description: 'The certificate this one renewed.' },
    seq: { type: 'integer', description: 'Its place in the course\'s chain of certificates.' },
    entryHash: { type: 'string' },
    chain: { type: 'string' },
    previous: { type: 'string' },
    chainOk: { type: 'boolean', description: 'Whether the course\'s chain of certificates checks out (every record unchanged, none missing).' },
    verifyUrl: { type: 'string', description: 'The public page anyone checks it at.' },
    badgeUrls: { type: 'object', properties: { svg: { type: 'string' }, png: { type: 'string' } } },
    linkedInUrl: { type: 'string', description: 'LinkedIn\'s Add to profile address, filled in.' },
    mine: { type: 'boolean' },
    sharing: {
      type: 'object',
      description: 'The holder\'s own sharing choices (only to the holder): showName, whether their name is on the share card (/verify/<id>/share.png) and the live README badge (/badges/<id>.svg). Off unless they turned it on.',
      properties: { showName: { type: 'boolean' } },
    },
    revoked: { type: 'boolean', description: 'Its issuer revoked it.' },
    revokedAt: { type: ['string', 'null'] },
    credential: {
      type: ['object', 'null'],
      description: 'Its signed Open Badges 3.0 credential: where it is hosted, and its downloads (the JSON, and the badge with the credential baked in). null: none (the server signs no certificates).',
      properties: { id: { type: 'string' }, url: { type: 'string' }, json: { type: 'string' }, png: { type: 'string' }, svg: { type: 'string' } },
    },
    credentialCheck: {
      type: ['object', 'null'],
      description: 'The signed credential checked against the issuer\'s published key and revocation list: ok, revoked, signedBy (the issuer\'s host), problems.',
      properties: { ok: { type: 'boolean' }, revoked: { type: ['boolean', 'null'] }, signedBy: { type: ['string', 'null'] }, issuer: { type: ['string', 'null'] }, key: { type: ['string', 'null'] }, problems: { type: 'array', items: { type: 'object' } } },
    },
    credentialJson: { type: 'object', description: 'The signed credential itself (learn.getCertificate only).' },
  },
  required: ['certificateId', 'learner', 'course', 'issuedAt', 'verifyUrl'],
}
const assignmentOutput = {
  type: 'object',
  properties: {
    assignmentId: { type: 'string' },
    projectId: { type: 'string' },
    assignee: { type: 'object', properties: { userId: { type: 'string' }, teamId: { type: 'string' }, email: { type: 'string' } } },
    dueAt: { type: ['string', 'null'] },
    recertMonths: { type: ['integer', 'null'] },
    createdAt: { type: 'string' },
  },
  required: ['assignmentId', 'projectId', 'assignee'],
}
const courseTarget = (input) => ({ type: 'project', id: input.projectId })

export const learnCertificates = defineAction({
  id: 'learn.certificates',
  title: 'My certificates',
  description: 'The certificates you earned by finishing courses, newest first (one course\'s with projectId): the badge, the course and its version, your score, when each was issued and when it lapses, and the /verify address anyone checks it at.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/certificates', operationId: 'listCertificates' } },
  input: { type: 'object', properties: { projectId: projectIdInput }, additionalProperties: false },
  output: { type: 'object', properties: { certificates: { type: 'array', items: certificateOutput } }, required: ['certificates'] },
  tool: { name: 'list_certificates', title: 'List my certificates', description: 'List the course certificates you earned, with their badges, scores, dates and check addresses.' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'certificates', 'Certificates are not available on this server.').mine(principal, input)),
})

export const learnGetCertificate = defineAction({
  id: 'learn.getCertificate',
  title: 'Read a certificate',
  description: 'A course certificate by its id, as anyone with its address reads it: who earned it (by name), the course and version, the score, when it was issued and when it lapses, and whether the course\'s chain of certificates checks out. mine: it is yours.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/certificates/{certificateId}', operationId: 'getCertificate' } },
  input: { type: 'object', properties: { certificateId: certificateIdInput }, required: ['certificateId'], additionalProperties: false },
  output: { type: 'object', properties: { certificate: certificateOutput }, required: ['certificate'] },
  tool: { name: 'get_certificate', title: 'Read a certificate', description: 'Read a course certificate by its id, with its signed Open Badges 3.0 credential, and verify both.' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'certificates', 'Certificates are not available on this server.').get(principal, input)),
})

export const learnRevokeCertificate = defineAction({
  id: 'learn.revokeCertificate',
  title: 'Revoke a certificate',
  description: 'Revoke a course certificate: /verify and every Open Badges verifier then say it was revoked (its signed credential\'s bit is set in the revocation list). For a manager or the owner of the course\'s project, or an admin of its team. The learner does not earn it again on their own. Once: revoking again changes nothing.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  destructive: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/certificates/{certificateId}/revoke', operationId: 'revokeCertificate' } },
  input: {
    type: 'object',
    properties: { certificateId: certificateIdInput, reason: { type: 'string', maxLength: 500, description: 'Why: kept with the revocation.' } },
    required: ['certificateId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { certificate: certificateOutput, already: { type: 'boolean', description: 'It was revoked already.' } }, required: ['certificate', 'already'] },
  audit: { inside: 'the certificates core records learn.credential_revoked, in the course team\x27s log (server/learn/certificates.mjs revoke)' },
  tool: { name: 'revoke_certificate', title: 'Revoke a certificate', description: 'Revoke a course certificate (course managers and team admins).' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'certificates', 'Certificates are not available on this server.').revoke(principal, input)),
})

export const learnSetCertificateSharing = defineAction({
  id: 'learn.setCertificateSharing',
  title: 'Choose how a badge is shared',
  description: 'The person who earned a certificate (only they) chooses whether their name is on its share card (/verify/<id>/share.png, the picture a LinkedIn post of it shows) and its live README badge (/badges/<id>.svg). Off unless they turn it on; the /verify page itself is unchanged.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/certificates/{certificateId}/sharing', operationId: 'setCertificateSharing' } },
  input: {
    type: 'object',
    properties: { certificateId: certificateIdInput, showName: { type: 'boolean', description: 'true: your name is on the share card and the README badge. false: nobody is named there.' } },
    required: ['certificateId', 'showName'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { certificateId: { type: 'string' }, sharing: { type: 'object', properties: { showName: { type: 'boolean' } }, required: ['showName'] } },
    required: ['certificateId', 'sharing'],
  },
  audit: { off: "the holder's own choice to show their name on their badge's share card; the course, its certificates and the team are unchanged" },
  tool: { name: 'set_certificate_sharing', title: 'Choose how a badge is shared', description: 'Show or hide your name on your course badge\'s share card and README badge (your own certificates only).' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'certificates', 'Certificates are not available on this server.').setSharing(principal, input)),
})

export const learnAssign = defineAction({
  id: 'learn.assign',
  title: 'Assign a course',
  description:
    'Ask someone to take a project\'s course: a person (userId, or email when they have an account), your team (teamId) or an address with no account yet (email: they are invited to the project, and the course is theirs once they sign in with that address verified). Anyone who cannot open the project yet is let in as a viewer (a role they have is never lowered). dueAt: when it is due; recertMonths: how often it must be taken again (0, 6, 12 or 24), for this assignment. Assigning the same person again changes the due date. Assigned by email, the address gets one plain invite with a link to the course and a way to stop course emails (emailed says whether it went). A manager of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/assignments', operationId: 'assignCourse' } },
  input: {
    type: 'object',
    properties: {
      projectId: projectIdInput,
      userId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' },
      email: { type: 'string', minLength: 3, maxLength: 254 },
      teamId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'Your own team: everyone in it.' },
      dueAt: { type: ['string', 'null'], maxLength: 40, description: 'A date, such as 2026-12-31.' },
      recertMonths: { type: ['integer', 'null'], enum: [...RECERT_MONTHS, null] },
    },
    required: ['projectId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      assignment: assignmentOutput,
      granted: { type: 'boolean', description: 'They could not open the project, and were let in as a viewer.' },
      invited: { type: 'boolean', description: 'An address with no account: invited to the project.' },
      updated: { type: 'boolean', description: 'They were assigned already: the due date and recertMonths changed.' },
      emailed: { type: 'boolean', description: 'Assigned by email: the address got one plain invite with a link to the course (one per course and address; never on a test server, to a K-12 school or student address, or to an address that stopped course emails).' },
    },
    required: ['assignment', 'granted', 'invited'],
  },
  audit: { action: 'learn.assigned', target: courseTarget, details: (input, output) => ({ mode: input.teamId ? 'team' : output?.invited ? 'invite' : 'person', projectId: input.projectId }) },
  // openWorldHint true (reviewed with the OpenAI rescan, 2026-12-04): assigned by email, the address gets an invite email.
  tool: { name: 'assign_course', title: 'Assign a course', description: 'Assign a project\'s course to a person, your team or an email address, with a due date; lets them in as viewers when needed. An address is sent an invite email.', annotations: { openWorldHint: true } },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'assignments', 'Assigning courses is not available on this server.').assign(principal, input)),
})

export const learnUnassign = defineAction({
  id: 'learn.unassign',
  title: 'Take back a course assignment',
  description: 'Take back an assignment of a project\'s course (learn.report names each assignmentId). The access it gave stays: change that in the project\'s Share. A manager of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/projects/{projectId}/course/assignments/{assignmentId}', operationId: 'unassignCourse' } },
  input: {
    type: 'object',
    properties: { projectId: projectIdInput, assignmentId: { type: 'string', pattern: '^[a-f0-9]{24}$' } },
    required: ['projectId', 'assignmentId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { ok: { type: 'boolean' }, assignmentId: { type: 'string' } }, required: ['ok', 'assignmentId'] },
  audit: { action: 'learn.unassigned', target: courseTarget, details: (input) => ({ projectId: input.projectId }) },
  tool: { name: 'unassign_course', title: 'Take back a course assignment', description: 'Take back an assignment of a project\'s course.' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'assignments', 'Assigning courses is not available on this server.').unassign(principal, input)),
})

const learnerRow = {
  type: 'object',
  properties: {
    userId: { type: 'string' },
    name: { type: 'string' },
    assigned: { type: 'boolean' },
    viaTeam: { type: 'boolean', description: 'Assigned through their team.' },
    assignmentId: { type: ['string', 'null'] },
    dueAt: { type: ['string', 'null'] },
    overdue: { type: 'boolean' },
    status: { type: 'string', enum: [...LEARNER_STATUSES] },
    done: { type: 'integer' },
    required: { type: 'integer' },
    percent: { type: 'integer' },
    startedAt: { type: ['string', 'null'] },
    completedAt: { type: ['string', 'null'] },
    checks: { type: 'array', items: { type: 'object' }, description: 'Each knowledge check: their highest score of their own (score, max, percent; null when none).' },
    certificateId: { type: ['string', 'null'] },
    certificateUrl: { type: ['string', 'null'] },
    issuedAt: { type: ['string', 'null'] },
    expiresAt: { type: ['string', 'null'] },
    revoked: { type: 'boolean', description: 'Their certificate was revoked.' },
  },
  required: ['userId', 'name', 'status', 'done', 'required', 'percent'],
}

export const learnReport = defineAction({
  id: 'learn.report',
  title: 'Course learners report',
  description:
    'A course\'s learners, for the managers and the owner of its project: everyone it was assigned to (in person or through their team) and everyone who started it, with their status (not started, in progress, finished, certified, certificate lapsed), steps done, highest score of their own on each knowledge check, certificate and when it lapses, due date and whether it is overdue; addresses invited and not signed up yet; and how many guests took it by its link. Members and editors are refused: each learner reads only their own progress.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}/course/report', operationId: 'getCourseReport' } },
  input: { type: 'object', properties: { projectId: projectIdInput }, required: ['projectId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      projectId: { type: 'string' },
      title: { type: 'string' },
      version: { type: 'integer' },
      checks: { type: 'array', items: { type: 'object', properties: { stepId: { type: 'string' }, title: { type: 'string' }, passMark: { type: 'integer' } } } },
      learners: { type: 'array', items: learnerRow },
      invited: { type: 'array', items: { type: 'object', properties: { assignmentId: { type: 'string' }, email: { type: 'string' }, dueAt: { type: ['string', 'null'] }, status: { type: 'string' } } } },
      guests: { type: 'integer' },
      totals: { type: 'object' },
    },
    required: ['projectId', 'title', 'learners', 'invited', 'totals'],
  },
  tool: { name: 'course_report', title: 'Report on a course\'s learners', description: 'See who was assigned a course, who started it, their progress, check scores and certificates (managers).' },
  handler: (principal, input, { deps }) => run(() => learnPart(deps, 'report', 'The learners report is not available on this server.').report(principal, input)),
})

export default [learnCertificates, learnGetCertificate, learnRevokeCertificate, learnSetCertificateSharing, learnAssign, learnUnassign, learnReport]

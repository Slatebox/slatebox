// Building a public course by talking with the agent (public courses u05, slatebox.com/courses) on every surface: the
// builder page and Ask Slatebox (Meteor methods), /api/v1, exec scripts, the MCP tools and the CLI. A guest can build
// one too. Each build has its own spending limit (learn.publicCourses.today says what is left today); when it runs
// out, keep, discard and status still work (server/learn/public-builder.mjs).
//   courses.build.start    a course on a topic: the policy, then the agent's quick check, then the interview chips
//   courses.build.answer   the interview (audience, length, angle; or "Just build it"): research, draft and review
//   courses.build.revise   one section again, the way the author asks (one of the build's revisions)
//   courses.build.keep     keep a section (its pending revision, or a discarded section back)
//   courses.build.discard  discard a section's pending revision (back to how it was), or the section itself
//   courses.build.status   one build, or your recent builds
//   courses.build.preview  the draft as the slates a learner plays (compileCourse: a course IS a slate), never the keys
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { ANGLE_MAX_CHARS, TOPIC_MAX_CHARS } from '../../imports/api/common/learn/course-policy.mjs'
import { AUDIENCES, PUBLIC_BUILD_LIMITS } from '../learn/public-builder.mjs'

const TOOLSET = 'learning'
const builderOf = (deps) => {
  if (!deps.publicCourseBuilder) throw problem(501, 'not_available', 'Building public courses is not available on this server.')
  return deps.publicCourseBuilder
}
const draftIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The course build, as courses.build.start gives it.' }
const sectionIdInput = { type: 'string', minLength: 1, maxLength: 16, pattern: '^(overview|finale|s[1-4])$', description: 'The section: overview, s1 to s4, or finale.' }

const sectionOutput = {
  type: 'object',
  properties: {
    sectionId: { type: 'string' },
    kind: { type: 'string', enum: ['overview', 'section', 'finale'] },
    title: { type: 'string' },
    status: { type: 'string', enum: ['proposed', 'kept', 'discarded'] },
    steps: { type: 'array', items: { type: 'object' }, description: 'The steps as a learner sees them (no answers, no check phrases).' },
    questions: { type: 'integer', description: 'Questions in the section\'s closing check.' },
    pending: { type: 'object', description: 'A revision waiting for keep or discard: its title, steps and the words it was asked with.' },
    versions: { type: 'integer' },
    advice: { type: 'array', items: { type: 'string' }, description: 'What the quality review suggests revising here.' },
  },
  required: ['sectionId', 'kind', 'title', 'status', 'steps'],
}
const draftOutput = {
  type: 'object',
  properties: {
    draftId: { type: ['string', 'null'], description: 'The build (null when the topic was declined before one started).' },
    stage: { type: 'string', enum: ['interview', 'working', 'ready', 'declined', 'failed'] },
    working: { type: 'string', description: 'While working: scope, research, draft or review.' },
    topic: { type: 'string' },
    message: { type: 'string', description: 'Declined: one plain sentence why.' },
    failure: { type: 'object', description: 'What stopped the last try, in plain words (code, message). Answer again to try once more.' },
    chips: { type: 'object', description: 'The interview: audience choices, the lengths open to you, an optional angle, and "Just build it".' },
    interview: { type: ['object', 'null'] },
    policy: { type: 'object', description: 'sensitive (medical, legal, financial) and the disclaimers the course opens with.' },
    title: { type: ['string', 'null'] },
    summary: { type: ['string', 'null'] },
    badgeName: { type: ['string', 'null'] },
    sections: { type: 'array', items: sectionOutput },
    sources: { type: ['object', 'null'], description: 'How many confirmed artifacts, quotes and videos the course may cite, and how many found sources were dropped.' },
    rubric: { type: ['object', 'null'], description: 'The quality review: scores 1 to 5, their mean, findings; stale after a change.' },
    slates: { type: ['object', 'null'], description: 'The draft as slates (a course IS a slate): ok, how many slates, stops, smart component boards and gated stops; or the problems that keep it from becoming slates. courses.build.preview gives the slates themselves.' },
    budget: { type: ['object', 'null'], description: 'What is left of this build\'s agent time, in plain words, and whether the agent can still write.' },
    createdAt: { type: 'string' },
    expiresAt: { type: 'string' },
  },
  required: ['draftId', 'stage'],
}
const run = (fn) => fn()
const auditOff = { off: 'a course build changes only the author\'s own draft; publishing it is logged (courses.publish)' }

export const coursesBuildStart = defineAction({
  id: 'courses.build.start',
  title: 'Start a public course',
  description:
    'Start building a public course on a topic with the agent. The topic is checked first (a topic that is not a course, or one Slatebox will not build, gets one plain sentence back and nothing is spent); then one quick agent check marks medical, legal or financial topics, which open with a disclaimer. The answer offers the interview: audience, length and an optional angle (answer with courses.build.answer, or skip it). Takes one of today\'s builds (learn.publicCourses.today). A guest can build too.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  openWorld: true,
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/builds', operationId: 'startCourseBuild' } },
  input: {
    type: 'object',
    properties: {
      topic: { type: 'string', minLength: 1, maxLength: TOPIC_MAX_CHARS, description: 'What the course is about, in plain words ("how vaccines were invented").' },
      url: { type: 'string', maxLength: 2000, description: 'A website to build it from (https): Slatebox reads its home page and a few of its pages first. Optional.' },
    },
    required: ['topic'],
    additionalProperties: false,
  },
  output: draftOutput,
  audit: auditOff,
  tool: { name: 'start_course_build', title: 'Start a public course', description: 'Start building a public course on a topic. Declines topics that are not courses; then asks who it is for, how long, and any angle.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).start(principal, input)),
})

export const coursesBuildAnswer = defineAction({
  id: 'courses.build.answer',
  title: 'Answer the course interview',
  description:
    'Answer the course interview, or skip it with skip true ("Just build it": new to it, 15 minutes when open to you). Then the agent researches the topic on the web, keeps only sources it could confirm (each page fetched and checked), drafts the course from those alone, and reviews it. The answer is the draft: the overview, two to four sections and the finale, each to keep, discard or revise. Three agent calls on the build\'s spending limit. It can take a minute or two: if the call times out, the build keeps going on the server, so read it with courses.build.status (get_course_build) until its stage is ready or failed.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  openWorld: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/builds/{draftId}/answer', operationId: 'answerCourseBuild' } },
  input: {
    type: 'object',
    properties: {
      draftId: draftIdInput,
      audience: { type: 'string', enum: [...AUDIENCES], description: 'new (new to it), some (some background) or deep.' },
      minutes: { type: 'integer', enum: [10, 15, 30], description: 'How long: one of the lengths the interview offers.' },
      angle: { type: 'string', maxLength: ANGLE_MAX_CHARS, description: 'An angle, in plain words ("the women behind it"). Optional.' },
      skip: { type: 'boolean', description: 'Just build it: skip the questions.' },
    },
    required: ['draftId'],
    additionalProperties: false,
  },
  output: draftOutput,
  audit: auditOff,
  tool: { name: 'answer_course_interview', title: 'Answer the course interview', description: 'Say who the course is for, how long, and any angle (or skip): the agent then researches, drafts and reviews the course. If the call times out, the build keeps going: read it with get_course_build until it is ready.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).answer(principal, input)),
})

export const coursesBuildRevise = defineAction({
  id: 'courses.build.revise',
  title: 'Revise a course section',
  description: `Ask the agent to change one section of a drafted course, in plain words (up to ${PUBLIC_BUILD_LIMITS.revise} characters). The change waits as a pending revision: keep it (courses.build.keep) or discard it to go back (courses.build.discard). One of the build's revisions and one agent call on its spending limit.`,
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/builds/{draftId}/revise', operationId: 'reviseCourseSection' } },
  input: {
    type: 'object',
    properties: { draftId: draftIdInput, sectionId: sectionIdInput, message: { type: 'string', minLength: 1, maxLength: PUBLIC_BUILD_LIMITS.revise, description: 'How the section should change.' } },
    required: ['draftId', 'sectionId', 'message'],
    additionalProperties: false,
  },
  output: draftOutput,
  audit: auditOff,
  tool: { name: 'revise_course_section', title: 'Revise a course section', description: 'Change one section of a drafted course in plain words; the change waits to be kept or discarded.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).revise(principal, input)),
})

const choiceInput = { type: 'object', properties: { draftId: draftIdInput, sectionId: sectionIdInput }, required: ['draftId', 'sectionId'], additionalProperties: false }

export const coursesBuildKeep = defineAction({
  id: 'courses.build.keep',
  title: 'Keep a course section',
  description: 'Keep a section of a drafted course: its pending revision becomes the section, or a discarded section comes back. No agent call: it works when the build\'s spending limit is used up.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/builds/{draftId}/keep', operationId: 'keepCourseSection' } },
  input: choiceInput,
  output: draftOutput,
  audit: auditOff,
  tool: { name: 'keep_course_section', title: 'Keep a course section', description: 'Keep a section of a drafted course, or its pending revision.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).keep(principal, input)),
})

export const coursesBuildDiscard = defineAction({
  id: 'courses.build.discard',
  title: 'Discard a course section',
  description: 'Discard a section\'s pending revision (the section goes back to how it was), or, with none pending, leave the section out of the course (keep brings it back). Nothing is lost. No agent call.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/builds/{draftId}/discard', operationId: 'discardCourseSection' } },
  input: choiceInput,
  output: draftOutput,
  audit: auditOff,
  tool: { name: 'discard_course_section', title: 'Discard a course section', description: 'Undo a section\'s pending revision, or leave the section out of the course. Nothing is lost.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).discard(principal, input)),
})

export const coursesBuildStatus = defineAction({
  id: 'courses.build.status',
  title: 'Course builds',
  description: 'One public course build by draftId (where it is, its sections, the quality review and what is left of its agent time in plain words), or your builds of the last 30 days, newest first. No agent call.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/courses/builds', operationId: 'listCourseBuilds' } },
  input: { type: 'object', properties: { draftId: draftIdInput }, additionalProperties: false },
  output: { type: 'object', properties: { drafts: { type: 'array', items: draftOutput } }, required: ['drafts'] },
  tool: { name: 'get_course_build', title: 'Read a course build', description: 'Read a public course build (its sections, review and agent time left), or list your recent builds.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).status(principal, input)),
})

export const coursesBuildPreview = defineAction({
  id: 'courses.build.preview',
  title: 'Preview a course as slates',
  description:
    'The drafted course as the slates a learner plays: the one course compiler\'s slates (locked notes, art, lines and a smart component board for every poll, prediction and check) and its tour of stops, for the presenter\'s learn mode. Never the answers or the reveals. With sectionId, that section\'s pending revision is shown in place, so it can be seen before it is kept. No agent call: it works when the build\'s spending limit is used up.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/courses/builds/{draftId}/preview', operationId: 'previewCourseBuild' } },
  input: { type: 'object', properties: { draftId: draftIdInput, sectionId: sectionIdInput }, required: ['draftId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      draftId: { type: 'string' },
      sectionId: { type: ['string', 'null'] },
      pending: { type: 'boolean', description: 'True when the section\'s pending revision is shown in place.' },
      title: { type: ['string', 'null'] },
      course: { type: 'object', description: 'The compiled course a browser may hold: v, courseId, slates (notes, lines, boards), tour (a version 5 deck with learn-mode stops) and stats.' },
      slates: { type: 'object', description: 'How many slates, stops, boards and gated stops.' },
    },
    required: ['draftId', 'course', 'slates'],
  },
  tool: { name: 'preview_course_build', title: 'Preview a course as slates', description: 'Get a drafted course as the slates and tour a learner plays (no answers), optionally with one section\'s pending revision in place.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).preview(principal, input)),
})

export default [coursesBuildStart, coursesBuildAnswer, coursesBuildRevise, coursesBuildKeep, coursesBuildDiscard, coursesBuildStatus, coursesBuildPreview]

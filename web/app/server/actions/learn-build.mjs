// Building a course with the agent (Slatebox Learn U5a) on every surface: the Course tab and Ask Slatebox (Meteor
// methods), /api/v1, exec scripts, the MCP tools and the CLI. The agent proposes; a person keeps or discards each part
// and can undo a kept one for 30 days (server/learn/builder.mjs).
//   learn.build.propose    an outline for a topic, a document or a page: modules, steps, key facts with sources
//   learn.build.list       the course's suggestions (or, with no project, your own outlines not kept yet)
//   learn.build.apply      keep an outline (all of it or some steps) or a step's draft; it changes the course; keep []
//                          puts a suggestion aside
//   learn.build.undo       take back a kept suggestion (only what nobody changed since)
//   learn.build.draftStep  the agent drafts one step: a lesson, an overview, a knowledge check or an exercise
//   learn.build.revise     the agent drafts a step again, changed the way you ask
//   learn.build.review     a checklist of what to fix before publishing (no agent request)
//   learn.build.slates     the course as slates: compiled by the one course compiler and published as real slates
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { projectIdInput } from './project-schemas.mjs'
import { BUILD_LIMITS } from '../../imports/api/common/learn/course-build.mjs'
import { STEP_KINDS } from '../../imports/api/common/learn/course-model.mjs'

const TOOLSET = 'learning'
const builderOf = (deps) => {
  if (!deps.learn?.builder) throw problem(501, 'not_available', 'Building courses with the agent is not available on this server.')
  return deps.learn.builder
}
const suggestionIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A suggestion, as learn.build.propose, learn.build.draftStep or learn.build.list give it.' }
const stepIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The step, by its stepId in the course\'s path.' }

const factOutput = { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, source: { type: ['string', 'null'], description: 'The address it comes from; null when the agent had none (the review says so).' } }, required: ['id', 'text', 'source'] }
const suggestionOutput = {
  type: 'object',
  properties: {
    suggestionId: { type: 'string' },
    kind: { type: 'string', enum: ['outline', 'step'] },
    projectId: { type: ['string', 'null'], description: 'The project (null for an outline not kept yet that names none: keeping it makes one).' },
    status: { type: 'string', enum: ['proposed', 'applying', 'applied', 'undoing', 'undone', 'discarded', 'expired'] },
    created: { type: 'string' },
    expiresAt: { type: 'string', description: 'Keep it before then (7 days).' },
    cost: { type: 'object', properties: { route: { type: 'string' }, micros: { type: 'integer' } } },
    input: { type: 'object', description: 'outline: what it was asked for.' },
    outline: {
      type: 'object',
      description: 'outline: what the agent proposes. Each step has a ref (keep some steps by their refs).',
      properties: {
        title: { type: 'string' }, summary: { type: 'string' }, level: { type: 'string' }, minutes: { type: 'integer' }, audience: { type: 'string' },
        badge: { type: 'object', properties: { name: { type: 'string' }, criteria: { type: 'string' } } },
        modules: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    ref: { type: 'string' }, kind: { type: 'string', enum: [...STEP_KINDS] }, title: { type: 'string' }, goal: { type: 'string' },
                    when: { type: 'string' }, parentRef: { type: 'string', description: 'A drill-in: the step it sits under.' },
                    facts: { type: 'array', items: factOutput }, exercise: { type: 'object' },
                  },
                  required: ['ref', 'kind', 'title', 'facts'],
                },
              },
            },
            required: ['title', 'steps'],
          },
        },
        dropped: { type: 'object', description: 'What the agent proposed that could not be kept (steps past the limits, facts with no words).' },
      },
    },
    stepId: { type: 'string', description: 'step: the step drafted.' },
    stepKind: { type: 'string', enum: [...STEP_KINDS] },
    shareId: { type: 'string', description: 'step: its slate.' },
    revisedFrom: { type: ['string', 'null'], description: 'step: the draft it changes.' },
    draft: { type: ['object', 'null'], description: 'step: what keeping it puts on the slate (a check\'s questions and the fact each tests, never its answers; rejected lists questions thrown away because they cite no lesson fact with a source).' },
    applied: { type: 'object', description: 'Once kept: when, the steps it added (and their slates), and what still stops the course being published.' },
    undone: { type: 'object', description: 'Once undone: how many slates it took away, and what it left (changed since) and why.' },
    undoable: { type: 'boolean' },
    undoUntil: { type: 'string' },
  },
  required: ['suggestionId', 'kind', 'status', 'created'],
}
const run = (fn) => fn()

export const learnBuildPropose = defineAction({
  id: 'learn.build.propose',
  title: 'Propose a course outline',
  description:
    'Ask the agent to plan a course: its modules and steps (lessons, an overview, knowledge checks, group exercises; drill-in moments under an overview, in date order), each lesson\'s goal and two to four key facts, each with the address it comes from. From a topic in plain words, a document\'s text (documentText), a web page (url, read first) or one of the person\'s slates (slateId: its notes, frames, lines and linked slates; each fact cites its note). It changes nothing: keep all or some of it with learn.build.apply (with no projectId, keeping it makes a new project). One agent request (your daily agent requests, then Pro credits or your own key). An editor of the project, signed in.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  // It writes only the suggestion: no slate, no course. It spends an agent request and may read an outside page.
  changesNoSlate: true,
  openWorld: true,
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/outlines', operationId: 'proposeCourseOutline' } },
  input: {
    type: 'object',
    properties: {
      projectId: { ...projectIdInput, description: 'The project the course is for (left out: keeping the outline makes a new project).' },
      topic: { type: 'string', maxLength: BUILD_LIMITS.topic, description: 'What the course is about, in plain words ("security basics for a sales team").' },
      documentText: { type: 'string', maxLength: BUILD_LIMITS.documentText, description: 'A document to build it from (a policy, a runbook), as text.' },
      url: { type: 'string', maxLength: BUILD_LIMITS.source, description: 'A page to build it from (https), read first.' },
      slateId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A slate to build it from (its shareId), one the person may open: its frames and groups become modules, and each fact cites the note it comes from. The slate is only read.' },
      audience: { type: 'string', maxLength: BUILD_LIMITS.audience, description: 'Who it is for.' },
      minutes: { type: 'integer', minimum: 5, maximum: 600, default: 30, description: 'About how long it should take.' },
    },
    additionalProperties: false,
  },
  output: suggestionOutput,
  audit: { off: 'an outline changes nothing; keeping it is logged (learn.course_changed)' },
  tool: { name: 'propose_course_outline', title: 'Plan a course with the agent', description: 'Plan a course (modules, lessons, an overview, knowledge checks, exercises, key facts with sources) from a topic, a document or a page. Changes nothing until it is kept.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).propose(principal, input)),
})

export const learnBuildList = defineAction({
  id: 'learn.build.list',
  title: 'Course suggestions',
  description: 'A course\'s suggestions from the agent, newest first (the last 30): outlines and step drafts waiting to be kept, kept ones (and whether they can still be undone), discarded and undone ones. With no projectId: your own outlines that name no project yet. Or one, by suggestionId. An editor of the project.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/courses/suggestions', operationId: 'listCourseSuggestions' } },
  input: { type: 'object', properties: { projectId: projectIdInput, suggestionId: suggestionIdInput }, additionalProperties: false },
  output: { type: 'object', properties: { suggestions: { type: 'array', items: suggestionOutput } }, required: ['suggestions'] },
  tool: { name: 'list_course_suggestions', title: 'Read course suggestions', description: 'Read the agent\'s outlines and step drafts for a course, and whether a kept one can still be undone.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).list(principal, input)),
})

export const learnBuildApply = defineAction({
  id: 'learn.build.apply',
  title: 'Keep a course suggestion',
  description:
    'Keep what the agent suggested, or put it aside with keep []. An outline: all of it, or the steps named in keep (by ref): it makes the course on the project (a new project when the outline named none), an empty slate per step and keeps each lesson\'s facts; a drill-in kept without its overview comes up a level. A step\'s draft: it writes the step\'s slate (a lesson\'s notes and its "›" links to new moment slates, an overview\'s dated moments linking to their slates, a knowledge check whose answers go to the key store and never onto the slate, or an exercise board). The course is checked after: a keep that would break the path is refused, and what still stops it being published comes back in applied.problems. It can be undone for 30 days (learn.build.undo). A script or agent waits for a person\'s yes.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  confirm: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/suggestions/{suggestionId}/apply', operationId: 'applyCourseSuggestion' } },
  input: {
    type: 'object',
    properties: {
      suggestionId: suggestionIdInput,
      keep: {
        oneOf: [{ type: 'string', enum: ['all'] }, { type: 'array', maxItems: BUILD_LIMITS.steps, items: { type: 'string', maxLength: 64 } }],
        default: 'all',
        description: '"all", or an outline\'s step refs to keep. An empty list puts the suggestion aside (discards it). A step\'s draft is kept whole.',
      },
    },
    required: ['suggestionId'],
    additionalProperties: false,
  },
  output: suggestionOutput,
  audit: { inside: 'the builder records learn.course_changed (server/learn/builder.mjs)' },
  tool: { name: 'apply_course_suggestion', title: 'Keep a course suggestion', description: 'Keep all or some of the agent\'s course outline, or a step\'s draft: it builds the course and its slates. Waits for the person\'s yes.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps, mayChange }) => run(async () => {
    await mayChange(() => builderOf(deps).projectOf(principal, input.suggestionId))
    return builderOf(deps).apply(principal, input.suggestionId, { keep: input.keep ?? 'all' })
  }),
})

export const learnBuildUndo = defineAction({
  id: 'learn.build.undo',
  title: 'Undo a kept course suggestion',
  description:
    'Take back a kept outline or step draft within 30 days. An outline: its steps leave the course (the course is as it was before, when nobody changed it since), the slates it made go while nobody changed them, and a project it made goes while it holds nothing. A step\'s draft: the slate goes back to how it was, the moments it made go, a check\'s answers go back; refused when someone changed the slate since (their work would be lost). undone.left names what stayed and why. A script or agent waits for a person\'s yes.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  confirm: true,
  destructive: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/courses/suggestions/{suggestionId}/undo', operationId: 'undoCourseSuggestion' } },
  input: { type: 'object', properties: { suggestionId: suggestionIdInput }, required: ['suggestionId'], additionalProperties: false },
  output: suggestionOutput,
  audit: { action: 'learn.build_undone', target: (input, output) => ({ type: 'project', id: output?.projectId || input.suggestionId }), details: (_input, output) => ({ mode: output?.kind || 'outline', count: output?.undone?.removed ?? 0 }) },
  tool: { name: 'undo_course_suggestion', title: 'Undo a kept course suggestion', description: 'Take back a kept course outline or step draft, within 30 days, leaving anything someone changed since. Waits for the person\'s yes.', annotations: { destructiveHint: true } },
  handler: (principal, input, { deps, mayChange }) => run(async () => {
    await mayChange(() => builderOf(deps).projectOf(principal, input.suggestionId))
    return builderOf(deps).undo(principal, input.suggestionId)
  }),
})

const stepInputs = { type: 'object', properties: { projectId: projectIdInput, stepId: stepIdInput }, required: ['projectId', 'stepId'], additionalProperties: false }

export const learnBuildDraftStep = defineAction({
  id: 'learn.build.draftStep',
  title: 'Draft a course step',
  description:
    'Ask the agent to draft one step of a course from its goal and the key facts of its lessons: a lesson\'s notes and a few moments worth a closer look (each its own slate, linked with a "›" note), an overview\'s dated moments, a knowledge check\'s questions (each tests one lesson fact that has a source, named by factId; a question with none is thrown away, and a check is refused when its lessons have no facts with a source), or an exercise (an incident tabletop with roles and injects, a private round, a dot-vote decision or a retro). The draft changes nothing: keep it with learn.build.apply. A newer draft of the same step puts an older one aside. One agent request. An editor of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/steps/{stepId}/draft', operationId: 'draftCourseStep' } },
  input: stepInputs,
  output: suggestionOutput,
  audit: { off: 'a draft changes nothing; keeping it is logged' },
  tool: { name: 'draft_course_step', title: 'Draft a course step with the agent', description: 'Draft a course step: a lesson, an overview timeline, a knowledge check (every question cites a lesson fact) or a group exercise. Changes nothing until it is kept.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).draftStep(principal, input)),
})

export const learnBuildRevise = defineAction({
  id: 'learn.build.revise',
  title: 'Revise a course step',
  description: 'Ask the agent to draft a step again from its latest draft, changed the way feedback says ("simpler words", "one more question on 2017"). The same rules as learn.build.draftStep; keep it with learn.build.apply. One agent request. An editor of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/steps/{stepId}/revise', operationId: 'reviseCourseStep' } },
  input: { ...stepInputs, properties: { ...stepInputs.properties, feedback: { type: 'string', minLength: 1, maxLength: BUILD_LIMITS.feedback, description: 'How to change it, in plain words.' } }, required: ['projectId', 'stepId', 'feedback'] },
  output: suggestionOutput,
  audit: { off: 'a draft changes nothing; keeping it is logged' },
  tool: { name: 'revise_course_step', title: 'Revise a course step', description: 'Have the agent draft a course step again, changed the way you say. Changes nothing until it is kept.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).revise(principal, input)),
})

export const learnBuildReview = defineAction({
  id: 'learn.build.review',
  title: 'Review a course',
  description: 'A checklist of what to fix in a course before publishing it, each item with its fix: what stops publishing (a check with no board or no answers, a slate outside the project, no steps), a lesson with no knowledge check after it, a fact with no source, an overview that does not link each moment, a timeline out of date order, and minutes that do not fit its steps. No agent request; it changes nothing. An editor of the project.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/projects/{projectId}/course/review', operationId: 'reviewCourse' } },
  input: { type: 'object', properties: { projectId: projectIdInput }, required: ['projectId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      projectId: { type: 'string' },
      ok: { type: 'boolean' },
      items: { type: 'array', items: { type: 'object', properties: { code: { type: 'string' }, stepId: { type: 'string' }, message: { type: 'string' }, fix: { type: 'string' } }, required: ['code', 'message', 'fix'] } },
      checkedAt: { type: 'string' },
    },
    required: ['projectId', 'ok', 'items'],
  },
  tool: { name: 'review_course', title: 'Review a course before publishing', description: 'Check a course: every lesson has a check, every fact a source, the overview links each moment, the timeline is in order and the minutes fit. Answers a checklist of fixes.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).review(principal, input)),
})

export const learnBuildSlates = defineAction({
  id: 'learn.build.slates',
  title: 'Make a course into slates',
  description: 'Make the course what every Slatebox course is: real slates, played with pan and zoom. What was kept for the course (its path, each lesson\'s facts with their sources, each knowledge check\'s kept questions) goes through the course compiler: locked notes with the art baked in, a smart component board for every question (the answers go to the key store, never onto a slate), and the tour saved as the root slate\'s presentation. The slates belong to the project\'s owner, are read-only to everyone else and readable by anyone holding their address. Each run makes a new version; the earlier slates stay as they were. A check with no kept questions is left out and listed in skipped. No agent request. An editor of the project.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  audit: { inside: 'the builder records learn.course_changed (mode: course slates) once the slates are published (server/learn/builder.mjs)' },
  mounts: { ddp: true, http: { method: 'POST', path: '/projects/{projectId}/course/slates', operationId: 'makeCourseSlates' } },
  input: { type: 'object', properties: { projectId: projectIdInput }, required: ['projectId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      projectId: { type: 'string' },
      version: { type: 'integer', description: 'This run\'s version of the course slates.' },
      root: { type: 'string', description: 'The share id of the course\'s root slate.' },
      url: { type: 'string', description: 'The root slate\'s address.' },
      presentationId: { type: 'string', description: 'The tour: the root slate\'s presentation.' },
      slates: { type: 'integer', description: 'How many slates (more than one when the course is split per era).' },
      stops: { type: 'integer', description: 'The tour\'s stops.' },
      quick: { type: 'array', items: { type: 'string' }, description: 'The steps of its quick run (about 10 minutes: the opening, a few core lessons and up to two badge checks, each after what teaches it), picked by the compiler for a course over 20 steps; empty for a shorter one. Once the course is published to the library, the quick run plays at /library/<slug>/play?run=quick.' },
      split: { type: 'boolean' },
      skipped: { type: 'array', items: { type: 'object', properties: { stepId: { type: 'string' }, reason: { type: 'string', enum: ['no_questions', 'no_exercise'] } }, required: ['stepId', 'reason'] } },
      stats: { type: 'object' },
    },
    required: ['projectId', 'version', 'root', 'presentationId', 'slates', 'stops', 'skipped'],
  },
  tool: { name: 'make_course_slates', title: 'Make a course into slates', description: 'Compile a course built with the agent into real slates: art baked in as notes, a smart component for every question, the tour as a presentation. Answers the root slate\'s address.' },
  handler: (principal, input, { deps }) => run(() => builderOf(deps).slates(principal, input)),
})

export default [learnBuildPropose, learnBuildList, learnBuildApply, learnBuildUndo, learnBuildDraftStep, learnBuildRevise, learnBuildReview, learnBuildSlates]

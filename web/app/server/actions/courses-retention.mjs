// Coming back to a course you took (Slatebox Learn, public courses), on every surface: the player and the course page
// (Meteor methods over DDP), /api/v1, exec scripts, the MCP tools and the CLI. The rules are in
// server/learn/enrollments.mjs and imports/api/common/learn/recall.mjs.
//   courses.recall        your quick recalls: a 3-question recall at +3 and +10 days from your own check answers
//   courses.recallAnswer  answer the recall that is due: one check board on the course slate (the player), or the
//                         questions by choice index (an agent in conversation, the API, the CLI); an agent's answers
//                         are practice, never kept
// The finale's "Was this worth your time?" is public courses u06's courses.rate (courses-publish.mjs); the finale's rating
// board answers through that same rate (learn.respond).
// A recall plays on the course's own slate, in learn mode (its check boards again). Shown under Continue learning and
// on the course page. Nothing is emailed.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { RECALL_DAYS } from '../../imports/api/common/learn/recall.mjs'

const TOOLSET = 'learning'
const enrollmentsOf = (deps) => {
  if (!deps.learn?.enrollments) throw problem(501, 'not_available', 'Courses are not available on this server.')
  return deps.learn.enrollments
}
const asProblem = (error) => (error?.name === 'LearnError'
  ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) })
  : error)
const run = async (fn) => {
  try { return await fn() } catch (error) { throw asProblem(error) }
}

const itemIdInput = { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The library course: its item id or its slug (such as ai-2010-2026).' }
const questionOutput = {
  type: 'object',
  description: 'A question from the course\'s own check, asked again. Its answer is never sent.',
  properties: {
    stepId: { type: 'string' }, stopId: { type: 'string', description: 'The check\'s stop on the course slate.' }, interactionId: { type: 'string' },
    componentId: { type: ['string', 'null'], description: 'The check\'s board on the course slate.' }, prompt: { type: 'string' },
    type: { type: 'string', enum: ['single', 'truefalse', 'multi'] }, choices: { type: 'array', items: { type: 'string' } },
  },
  required: ['interactionId', 'prompt', 'type', 'choices'],
}
const roundOutput = {
  type: 'object',
  properties: {
    day: { type: 'integer', description: 'Days after the course: 3 or 10.' },
    dueAt: { type: 'string' },
    state: { type: 'string', enum: ['later', 'due', 'done', 'missed'], description: 'later: not yet; due: take it now; done: every question answered; missed: a later recall came due first.' },
    questions: { type: 'array', items: questionOutput },
    answered: { type: 'array', items: { type: 'string' }, description: 'The interaction ids already answered in this recall.' },
    score: { type: 'integer' }, max: { type: 'integer' }, doneAt: { type: ['string', 'null'] },
  },
  required: ['day', 'dueAt', 'state', 'questions'],
}
const placementsInput = {
  type: 'object',
  properties: { placements: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'object', properties: { cardId: { type: 'string', maxLength: 64 }, laneId: { type: 'string', maxLength: 64 }, index: { type: 'integer', minimum: 0, maximum: 64 } }, required: ['cardId', 'laneId'], additionalProperties: false } } },
  required: ['placements'],
  additionalProperties: false,
}
const off = { off: 'a learner\'s own recall answers: kept to themselves', agentWrite: false }

export const coursesRecall = defineAction({
  id: 'courses.recall',
  title: 'Quick recalls',
  description:
    'Your quick recalls: 3 questions from your own answers to a course\'s checks (the ones you missed first), due 3 days and 10 days after you answered them. With itemId: that course\'s recalls, due or not. Without: the recalls due now across the courses you take, as Continue learning shows them. Only one recall per course is due at a time. Each question names its prompt and choices (never its answer) and its check board on the course slate, where the player asks it again. Nothing is emailed. A course you have not answered a check in has no recall.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learning/recalls', operationId: 'listCourseRecalls' } },
  input: { type: 'object', properties: { itemId: itemIdInput }, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      recalls: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            itemId: { type: 'string' }, slug: { type: 'string' }, title: { type: 'string' }, anchorAt: { type: 'string' }, palette: { type: ['object', 'null'] },
            rounds: { type: 'array', items: roundOutput }, due: { anyOf: [roundOutput, { type: 'null' }], description: 'The recall to take now, or null.' },
            nextAt: { type: ['string', 'null'], description: 'When the next recall comes due.' }, url: { type: ['string', 'null'], description: 'The course page.' },
            playUrl: { type: ['string', 'null'], description: 'Where the recall due now plays, on the course slate.' },
          },
          required: ['itemId', 'slug', 'title', 'rounds', 'due'],
        },
      },
    },
    required: ['recalls'],
  },
  tool: { name: 'list_course_recalls', title: 'List quick recalls', description: 'List your quick recalls: 3 questions from your own course check answers, due 3 and 10 days later. Never emailed.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).recall(principal, input)),
})

export const coursesRecallAnswer = defineAction({
  id: 'courses.recallAnswer',
  title: 'Answer a quick recall',
  description:
    'Answer the quick recall that is due now in a course you take (day 3 or 10). In conversation: answers by interaction id, each a choice\'s index (indexes for a multi question). On the course slate: componentId (the check\'s board) and answer { placements }. Each is graded against the course\'s key, as its check was: right or not and the explanation come back, never the key. A question already answered in this recall stays as it was (already_answered). The recall is done once every question is answered. Refused with not_due before it is due or once a later one has come due. An agent\'s answers are practice: graded, not kept.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: '/learning/courses/{itemId}/recall', operationId: 'answerCourseRecall' } },
  input: {
    type: 'object',
    properties: {
      itemId: itemIdInput,
      day: { type: 'integer', enum: [...RECALL_DAYS], description: 'Which recall: 3 or 10 days after.' },
      answers: {
        type: 'object',
        maxProperties: 3,
        description: 'By interaction id: a choice\'s index, or a list of indexes for a multi question.',
        additionalProperties: { anyOf: [{ type: 'integer', minimum: 0, maximum: 10 }, { type: 'array', maxItems: 6, items: { type: 'integer', minimum: 0, maximum: 10 } }] },
      },
      componentId: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9_:.-]*$', description: 'One question\'s check board on the course slate (with answer).' },
      answer: { ...placementsInput, description: 'With componentId: where you put your chips on that board.' },
    },
    required: ['itemId', 'day'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      itemId: { type: 'string' }, day: { type: 'integer' },
      practice: { type: 'boolean', description: 'An agent\'s answers: graded, not kept.' },
      round: {
        type: 'object', description: 'The recall so far: how many of its questions are answered, how many right, done once all are.',
        properties: { day: { type: 'integer' }, answered: { type: 'integer' }, max: { type: 'integer' }, score: { type: 'integer' }, done: { type: 'boolean' }, passed: { type: 'boolean', description: 'Done, every question right.' } },
        required: ['answered', 'max', 'score', 'done', 'passed'],
      },
      results: { type: 'array', items: { type: 'object', properties: { interactionId: { type: 'string' }, stepId: { type: 'string' }, componentId: { type: ['string', 'null'] }, correct: { type: 'boolean' }, explain: { type: 'string' } }, required: ['interactionId', 'correct'] } },
      componentId: { type: 'string' }, stepId: { type: 'string' }, kind: { type: 'string' }, correct: { type: ['boolean', 'null'] },
      score: { type: 'integer' }, max: { type: 'integer' }, percent: { type: 'integer' }, perQuestion: { type: 'array', items: { type: 'object' } },
      release: { type: 'object', description: 'One board answered: its explanation, now that you answered.' },
    },
    required: ['itemId', 'day', 'round', 'results'],
  },
  audit: off,
  tool: { name: 'answer_course_recall', title: 'Answer a quick recall', description: 'Answer the quick recall due now in a course you take, by choice index. Graded like the course\'s checks; an agent\'s answers are practice.' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).recallAnswer(principal, input)),
})

export default [coursesRecall, coursesRecallAnswer]

// Between two attempts at a badge check in a library course (server/learn/enrollments.mjs checkCard and checkPractice,
// the rules in check-guide.mjs):
//   learn.checkCard       one badge check as its card shows it: where you stand, the stops to look at again after an
//                         attempt that did not pass, what this attempt asks, and every answer with its reason once passed
//   learn.checkPractice   the short practice at such a stop; the last one opens the next attempt
// The course player's own calls, for a person or a guest over DDP. A badge check is never an agent's to take, so neither
// is a tool, a REST route or a script method.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

const enrollmentsOf = (deps) => {
  if (!deps.learn?.enrollments) throw problem(501, 'not_available', 'Courses are not available on this server.')
  return deps.learn.enrollments
}
const run = async (fn) => {
  try { return await fn() } catch (error) {
    throw error?.name === 'LearnError' ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) }) : error
  }
}
const where = {
  itemId: { type: 'string', minLength: 1, maxLength: 128, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The library course: its item id or its slug.' },
  pathStepId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The check: its step in the course path.' },
}

export const learnCheckCard = defineAction({
  id: 'learn.checkCard',
  title: 'Where I stand on a badge check',
  description: 'One badge check of a course you take: passed, ready, in its wait, or with stops to look at again first (each with a short practice). Its answers and reasons only once you passed it.',
  toolset: 'learning',
  kind: 'read',
  principals: ['person', 'guest'],
  mounts: { ddp: true },
  input: { type: 'object', properties: where, required: ['itemId', 'pathStepId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      pathStepId: { type: 'string' }, title: { type: 'string' }, state: { type: 'string', enum: ['ready', 'review', 'locked', 'passed'] },
      assessment: { type: 'object' }, last: { type: ['object', 'null'], description: 'The attempt that passed, else the last one: its number and score.' },
      review: { type: ['object', 'null'], description: 'The stops to look at again before the next attempt: { left, stops: [{ stopId, title, done, ask }] }.' },
      boards: { type: 'array', items: { type: 'object' }, description: 'What this attempt shows other than the course slate: the order of its choices, or another question\'s board. No answers.' },
      answers: { type: ['array', 'null'], items: { type: 'object' }, description: 'After a pass: every question, its right answer, its reason and the attempts it was missed in.' },
    },
    required: ['pathStepId', 'state', 'assessment', 'boards', 'answers'],
  },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).checkCard(principal, input)),
})

export const learnCheckPractice = defineAction({
  id: 'learn.checkPractice',
  title: 'Practice at a stop to look at again',
  description: 'After an attempt at a badge check that did not pass: the short practice at one of the stops it named. Any number of tries. Once each stop is done, the next attempt opens.',
  toolset: 'learning',
  kind: 'write',
  principals: ['person', 'guest'],
  changesNoSlate: true,
  idempotency: 'optional',
  mounts: { ddp: true },
  input: {
    type: 'object',
    properties: { ...where, stopId: { type: 'string', minLength: 1, maxLength: 96, pattern: '^[A-Za-z0-9~][A-Za-z0-9_~-]*$' }, pick: { type: 'integer', minimum: 0, maximum: 9, description: 'The statement this stop says, by its place in the list. Left out where the stop has no question.' } },
    required: ['itemId', 'pathStepId', 'stopId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { stopId: { type: 'string' }, right: { type: 'boolean' }, done: { type: 'boolean' }, left: { type: 'integer' } }, required: ['stopId', 'right', 'done', 'left'] },
  successStatus: 200,
  audit: { off: 'a learner\'s own practice in a course: kept to themselves' },
  handler: (principal, input, { deps }) => run(() => enrollmentsOf(deps).checkPractice(principal, input)),
})

export default [learnCheckCard, learnCheckPractice]

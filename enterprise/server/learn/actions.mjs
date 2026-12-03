// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team learning as registry actions (each a Meteor method, an /api/v1 route, an exec call and an MCP tool, with the same
// checks in service.mjs): the report across all of a team's courses, and the rules that assign courses on their own and
// remind members before a certificate lapses. A team's owner and admins only.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { RULE_LIMITS } from './service.mjs'

const orgId = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$' }
const rule = {
  type: 'object',
  properties: {
    projectId: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'A course of one of the team\'s projects.' },
    assignOnJoin: { type: 'boolean', default: true, description: 'Every member gets the course, and so does everyone who joins later.' },
    dueDays: { type: ['integer', 'null'], minimum: 1, maximum: RULE_LIMITS.dueDays, description: 'Due this many days after a member joined (or after the rule was set, for members already in the team).' },
    recertMonths: { type: ['integer', 'null'], enum: [0, 6, 12, 24, null], description: 'How often members must take it again.' },
    remindDays: { type: ['integer', 'null'], minimum: 1, maximum: RULE_LIMITS.remindDays, description: 'Remind a member this many days before their certificate lapses.' },
  },
  required: ['projectId'],
  additionalProperties: false,
}
const base = { toolset: 'team', principals: ['person', 'agent'], failure: { code: 'team_learning_failed', message: 'Team learning could not answer. Try again.' } }
const asProblem = (error) => (error?.name === 'LearnError' ? problem(error.status, error.code, error.message, error.details && { details: error.details }) : error)

/** The actions, over a getter for the running service (set at server start). */
export function teamLearningActions(service) {
  const call = (name) => async (principal, input) => {
    try {
      return { status: 200, body: await service()[name](principal, input) }
    } catch (error) { throw asProblem(error) }
  }
  return [
    defineAction({
      ...base,
      id: 'learn.teamReport',
      title: 'Team learning report',
      description: 'Every course of your team\'s projects and every member: how many are assigned, started, certified, in progress, not started, lapsed, lapsing within 30 days and overdue, the average score, and each member\'s status, progress, score on each knowledge check and certificate in each course. Your team\'s owner and admins. On Slatebox Cloud it comes with the Business plan (plan_required otherwise); free on a self-hosted server.',
      kind: 'read',
      scope: 'projects:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/teams/{orgId}/learning/report', operationId: 'getTeamLearningReport' } },
      tool: { name: 'team_learning_report', title: 'Read the team learning report', description: 'See every course of your team: who is assigned, started and finished, their scores and certificates (team admins).' },
      input: { type: 'object', properties: { orgId }, required: ['orgId'], additionalProperties: false },
      output: { type: 'object', properties: { orgId: { type: 'string' }, courses: { type: 'array', items: { type: 'object' } }, people: { type: 'array', items: { type: 'object' } } }, required: ['orgId', 'courses', 'people'] },
      handler: call('report'),
    }),
    defineAction({
      ...base,
      id: 'learn.teamRules.get',
      title: 'Read team course rules',
      description: 'The courses your team assigns on its own: to every member (and everyone who joins), with a due date, how often it must be taken again, and when members are reminded before their certificate lapses. Your team\'s owner and admins.',
      kind: 'read',
      scope: 'projects:read',
      mounts: { ddp: true, http: { method: 'GET', path: '/teams/{orgId}/learning/rules', operationId: 'getTeamCourseRules' } },
      tool: { name: 'get_team_course_rules', title: 'Read team course rules', description: 'See which courses your team assigns to every member, and its reminders (team admins).' },
      input: { type: 'object', properties: { orgId }, required: ['orgId'], additionalProperties: false },
      output: { type: 'object', properties: { orgId: { type: 'string' }, rules: { type: 'array', items: rule }, limits: { type: 'object' } }, required: ['orgId', 'rules'] },
      handler: call('getRules'),
    }),
    defineAction({
      ...base,
      id: 'learn.teamRules.set',
      title: 'Set team course rules',
      description: 'Replace the courses your team assigns on its own (each a course of one of the team\'s projects), and apply them at once: members with no assignment of a course get one, and members whose certificate lapses soon are reminded. They apply again on their own for members who join later. Your team\'s owner and admins.',
      kind: 'write',
      scope: 'projects:write',
      idempotent: true,
      idempotency: 'optional',
      replay: 'rerun',
      successStatus: 200,
      mounts: { ddp: true, http: { method: 'PUT', path: '/teams/{orgId}/learning/rules', operationId: 'setTeamCourseRules' } },
      tool: { name: 'set_team_course_rules', title: 'Set team course rules', description: 'Assign courses to every team member automatically, with due dates and recertification reminders (team admins).' },
      input: { type: 'object', properties: { orgId, rules: { type: 'array', maxItems: RULE_LIMITS.rules, items: rule } }, required: ['orgId', 'rules'], additionalProperties: false },
      output: { type: 'object', properties: { orgId: { type: 'string' }, rules: { type: 'array', items: rule }, applied: { type: 'object', properties: { assigned: { type: 'integer' }, reminded: { type: 'integer' } } } }, required: ['orgId', 'rules', 'applied'] },
      audit: { action: 'learn.team_rules_changed', target: (input) => ({ type: 'team', id: input.orgId }), details: (input) => ({ count: input.rules.length }) },
      handler: call('setRules'),
    }),
  ]
}

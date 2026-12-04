// Public course caps on every surface (owner 2026-12-03: anyone can make a public course at slatebox.com/courses):
// the Course builder tab in Admin → AI control and the builder's page call these over DDP; a token, exec, the MCP tools
// and the CLI call the same ones.
//   learn.publicCourses.today      what you may still do today: builds you can start, courses you can publish, in words
//   learn.publicCourses.caps.get   the caps in force, where they come from, and today's spend (administrators)
//   learn.publicCourses.caps.set   change the caps; null goes back to the deploy value or the default (administrators,
//                                  audit-logged as course-caps-changed)
// The ledger itself (builds, spending a build, revisions, publishes, reports) is server/learn/public-caps.mjs; the
// builder takes from it through deps.publicCourseCaps, never through an action a browser could call to skip it.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { requireAIControlAdmin } from './ai-control-get.mjs'
import { DEFAULT_PUBLIC_COURSE_CAPS, PUBLIC_COURSE_TIERS } from '../../imports/api/common/learn/public-course-caps.mjs'

const capsOf = (deps) => {
  if (!deps.publicCourseCaps) throw problem(501, 'not_available', 'Public courses are not available on this server.')
  return deps.publicCourseCaps
}
const CAP_KEYS = Object.keys(DEFAULT_PUBLIC_COURSE_CAPS)
const capsSchema = { type: 'object', properties: Object.fromEntries(CAP_KEYS.map((k) => [k, { type: 'integer', minimum: 0 }])) }

const tierCapsOutput = {
  type: 'object',
  properties: {
    tier: { type: 'string', enum: [...PUBLIC_COURSE_TIERS] },
    metered: { type: 'boolean' },
    buildsPerDay: { type: 'integer', description: 'Course builds you can start a day (0: building is off for you).' },
    publishesPerDay: { type: 'integer' },
    buildMicros: { type: ['integer', 'null'], description: 'What one build may cost Slatebox, in micro-dollars; null: no limit (your own key pays, or no meter).' },
    maxMinutes: { type: 'integer' },
    revisionsPerBuild: { type: ['integer', 'null'] },
    lengths: { type: 'array', items: { type: 'integer' }, description: 'The course lengths (minutes) you can pick.' },
  },
}

export const publicCoursesToday = defineAction({
  id: 'learn.publicCourses.today',
  title: 'What you can build today',
  description:
    'What you may still do today with public courses: how many course builds you can start (null: no limit), how many courses you can publish, the course lengths open to you, whether course building is busy for the day, and all of it in plain words. Guests, saved accounts, confirmed members, Pro and Business, and people whose own key pays have different caps. Reading the course catalog never counts.',
  toolset: 'learning',
  kind: 'read',
  // the caller's own build budget, read beside the course build tools (learn-public-build.mjs: slates:read and
  // slates:write, which every new token and the MCP directory profile have), not a projects permission
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/learn/public-courses/today', operationId: 'getPublicCoursesToday' } },
  tool: { name: 'get_public_course_allowance', title: 'Public course allowance today', description: 'How many public courses you can still build and publish today, and the course lengths open to you, in plain words.' },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      tier: { type: 'string', enum: [...PUBLIC_COURSE_TIERS] },
      caps: tierCapsOutput,
      buildsLeft: { type: ['integer', 'null'] },
      publishesLeft: { type: 'integer' },
      busy: { type: 'boolean', description: 'Course building is busy for the rest of the day (UTC); reading courses goes on.' },
      words: { type: 'string' },
    },
    required: ['tier', 'caps', 'buildsLeft', 'publishesLeft', 'busy', 'words'],
  },
  handler: async (principal, _input, { deps }) => capsOf(deps).today(principal.userId),
})

export const publicCoursesCapsGet = defineAction({
  id: 'learn.publicCourses.caps.get',
  title: 'Course builder caps',
  description:
    'Returns the public course builder caps in force for each tier (guest, unconfirmed, member, pro, ownKey: builds started a day, published a day, what a build may cost in micro-dollars, the longest course in minutes, revisions a build), guest builds per network address, what all builds on Slatebox Cloud and guests\' builds may cost a day, and reports a day; the defaults, the deploy settings and what an administrator saved (which wins); and today\'s spend and counts. metered false: this server has no meter, so the spending and revision caps are off; builds a day, publish, length and report caps apply. Administrators only.',
  toolset: 'admin',
  kind: 'read',
  scope: 'ai:admin:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/ai/control/course-builder', operationId: 'getPublicCourseCaps' } },
  tool: { name: 'get_course_builder_caps', title: 'Get course builder caps', description: 'Read the public course builder caps by tier and today\'s spend. Administrators only.' },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      metered: { type: 'boolean' },
      caps: capsSchema,
      defaults: capsSchema,
      stored: { type: 'object' },
      deploy: { type: 'object' },
      today: {
        type: ['object', 'null'],
        properties: {
          day: { type: 'string' }, spentMicros: { type: 'integer' }, heldMicros: { type: 'integer' }, guestSpentMicros: { type: 'integer' },
          guestHeldMicros: { type: 'integer' }, builds: { type: 'integer' }, guestBuilds: { type: 'integer' }, publishes: { type: 'integer' },
        },
      },
    },
    required: ['metered', 'caps', 'defaults', 'stored', 'deploy', 'today'],
  },
  handler: async (principal, _input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'read the course builder caps')
    return capsOf(deps).admin(principal.userId)
  },
})

export const publicCoursesCapsSet = defineAction({
  id: 'learn.publicCourses.caps.set',
  title: 'Change course builder caps',
  description:
    `Changes the public course builder caps. caps: any of ${CAP_KEYS.join(', ')}; each a whole number (0 turns that part off; amounts are micro-dollars), or null to go back to the deploy value or the default. Saved values win over the deploy settings, every server picks them up within 15 seconds, and each change is recorded as course-caps-changed. Administrators only.`,
  toolset: 'admin',
  kind: 'write',
  scope: 'ai:admin',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'PATCH', path: '/ai/control/course-builder', operationId: 'setPublicCourseCaps' } },
  tool: { name: 'set_course_builder_caps', title: 'Change course builder caps', description: 'Change the public course builder caps (0 turns a part off, null goes back to the default). Administrators only.' },
  changesNoSlate: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  input: {
    type: 'object',
    properties: {
      caps: {
        type: 'object',
        properties: Object.fromEntries(CAP_KEYS.map((k) => [k, { type: ['integer', 'null'], minimum: 0 }])),
        additionalProperties: false,
        minProperties: 1,
      },
    },
    required: ['caps'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { changed: { type: 'boolean' } }, required: ['changed'] },
  handler: async (principal, input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'change the course builder caps')
    return { changed: await capsOf(deps).set(principal.userId, input.caps) }
  },
})

export default [publicCoursesToday, publicCoursesCapsGet, publicCoursesCapsSet]

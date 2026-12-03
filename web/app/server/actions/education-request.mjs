// education.request (POST /api/v1/education/requests): "My school isn't recognized". A person at
// Slatebox checks the school and, if it is one, sends the link to the school address; the person
// confirms it there themselves.
import { defineAction } from './registry.mjs'
import { educationOf } from './education-status.mjs'
import { educationProblem } from './education-verify.mjs'

export default defineAction({
  id: 'education.request',
  title: 'Ask Slatebox to check a school',
  description:
    'For a school Slatebox does not recognize yet (education.verify answered unrecognized): sends the school\'s name and website, the person\'s school email address, country (two letters), school type (k12 or higher-ed) and role (teacher, staff, faculty, administrator, librarian or other) to a person at Slatebox, who checks it, usually within two working days, and emails the link if it is a school. attest is true only when the person told you they teach or work at that school and are not a student. Slatebox Cloud only.',
  toolset: 'education',
  kind: 'write',
  changesNoSlate: true,
  scope: 'profile:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: false, http: { method: 'POST', path: '/education/requests', operationId: 'requestEducationReview' } },
  input: {
    type: 'object',
    properties: {
      email: { type: 'string', maxLength: 254 },
      schoolName: { type: 'string', minLength: 1, maxLength: 160 },
      website: { type: 'string', minLength: 1, maxLength: 200 },
      country: { type: 'string', maxLength: 2 },
      track: { type: 'string', enum: ['k12', 'higher-ed'] },
      role: { type: 'string', enum: ['teacher', 'staff', 'faculty', 'administrator', 'librarian', 'other'] },
      attest: { type: 'boolean', enum: [true] },
    },
    required: ['email', 'schoolName', 'website', 'attest'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { review: { type: 'boolean' }, message: { type: 'string' } },
    required: ['review', 'message'],
  },
  failure: { code: 'education_failed', message: 'That could not be sent. Retry.' },
  audit: { off: 'a person\'s own school check, waiting for a person at Slatebox: Admin › Education records what is decided', agentWrite: false },
  tool: { name: 'request_education_review', title: 'Ask Slatebox to check a school', description: 'Ask a person at Slatebox to check a school it does not recognize yet, so the person can be verified as a teacher or staff member.' },
  async handler(principal, input, { deps }) {
    try {
      const out = await educationOf(deps).request(principal.userId, { ...input, attest: input.attest === true })
      return { review: true, message: out.message }
    } catch (error) {
      throw educationProblem(error)
    }
  },
})

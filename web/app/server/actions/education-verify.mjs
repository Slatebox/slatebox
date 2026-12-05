// education.verify (POST /api/v1/education/verify): sends the link that verifies a teacher or staff
// member to their school email address. It never returns the link or its token: the person opens it
// from their school inbox, signed in, and confirms there themselves that they teach or work at the
// school and are not a student. An agent can start it; only the person finishes it.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { educationOf } from './education-status.mjs'

// the verification's own refusals (server/education/verify.mjs) as the caller's answer
export const VERIFY_PROBLEMS = Object.freeze({
  'sign-in': 401, attest: 400, invalid: 400, 'public-mail': 422, denied: 422, student: 422, taken: 409, unrecognized: 422,
  busy: 429, already: 409, revoked: 403, off: 503, 'not-on-this-server': 404,
  // educator mode (education.staffMode): only Slatebox staff
  forbidden: 403,
})
export function educationProblem(error) {
  const status = VERIFY_PROBLEMS[error?.error]
  if (!status) return error
  return problem(status, String(error.error).replace(/-/g, '_'), error.reason, error.details?.canRequest ? { details: { canRequest: true } } : undefined)
}

export default defineAction({
  id: 'education.verify',
  title: 'Verify a teacher or staff member',
  description:
    'Sends a link to the person\'s school email address that verifies them as a teacher or school staff member, for Slatebox Pro at no cost on Slatebox Cloud. attest is true only when the person told you they teach or work at that school and are not a student; they confirm it again when they open the link. The answer says sent (a link went out, it works once for 24 hours and only for this account) or review (a person at Slatebox checks first). Never the link or its token. A school Slatebox does not know answers unrecognized with canRequest: use education.request. Personal addresses, student addresses and addresses already used by another account are refused. Slatebox Cloud only.',
  toolset: 'education',
  kind: 'write',
  changesNoSlate: true,
  // it sends mail to an outside address: the registry counts it per account for every caller (people too)
  openWorld: true,
  scope: 'profile:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: false, http: { method: 'POST', path: '/education/verify', operationId: 'verifyEducation' } },
  input: {
    type: 'object',
    properties: {
      email: { type: 'string', maxLength: 254, description: 'The person\'s school email address, such as ms.lee@school.org.' },
      attest: { type: 'boolean', enum: [true], description: 'The person said they teach or work at this school and are not a student.' },
    },
    required: ['email', 'attest'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      sent: { type: 'boolean' },
      review: { type: 'boolean' },
      message: { type: 'string' },
    },
    required: ['message'],
  },
  failure: { code: 'education_failed', message: 'That could not be sent. Retry.' },
  audit: { off: 'a person\'s own school check: server/education/meteor.js records education.verified when they confirm the link', agentWrite: false },
  tool: { name: 'verify_education', title: 'Send a teacher or staff verification link', description: 'Send the link that verifies the person as a teacher or school staff member to their school email, when they ask for Slatebox for teachers.' },
  async handler(principal, input, { deps }) {
    const education = educationOf(deps)
    try {
      const out = await education.start(principal.userId, { email: input.email, attest: input.attest === true })
      return { ...(out.sent && { sent: true }), ...(out.review && { review: true }), message: out.message }
    } catch (error) {
      throw educationProblem(error)
    }
  },
})

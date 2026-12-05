// education.get (GET /api/v1/education): free Slatebox Pro for teachers and staff, for the caller.
// Their status, school type and school domain, when they were verified and when it renews, and
// whether the allowance is Pro's (owner, 2026-12-03). Never the school address or its hash. Slatebox
// Cloud only: a self-hosted server has no plans, and answers 404 not_on_this_server.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'

export const NOT_HERE = 'Free Slatebox Pro for teachers and staff is part of Slatebox Cloud. This server has no plans to verify.'

/** The education service, or 404 on a server without it (self-hosted, or no meter). */
export function educationOf(deps) {
  if (!deps.education || deps.education.here() !== true) throw problem(404, 'not_on_this_server', NOT_HERE)
  return deps.education
}

export const EDUCATOR_SCHEMA = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['none', 'pending', 'review', 'verified', 'denied', 'revoked', 'lapsed'] },
    active: { type: 'boolean', description: 'Everything in Slatebox Pro is theirs now, at no cost.' },
    track: { type: ['string', 'null'], enum: ['k12', 'higher-ed', null] },
    domain: { type: ['string', 'null'], description: 'The school\'s domain.' },
    source: { type: ['string', 'null'], enum: ['email-link', 'google', 'microsoft', 'admin', 'staff', null], description: 'How they verified; staff is Slatebox staff\'s educator mode, a preview.' },
    verifiedOn: { type: ['string', 'null'] },
    renewsBy: { type: ['string', 'null'], description: 'Renew by this date (once a year); it stays on for a short grace after.' },
    inGrace: { type: 'boolean' },
    inReview: { type: 'boolean', description: 'A person at Slatebox is checking their school.' },
    on: { type: 'boolean', description: 'Whether Slatebox is verifying teachers and staff now.' },
    allowance: { type: ['string', 'null'], enum: ['pro', null], description: 'pro: the month\'s agent use and listening time are Pro\'s. Past them, their own key only.' },
  },
  required: ['status', 'active'],
}

export default defineAction({
  id: 'education.get',
  title: 'Education',
  description:
    'Slatebox Pro at no cost for verified teachers and school staff: the person\'s status (none, pending, review, verified, denied, revoked, lapsed), whether it is active, the school type (k12 or higher-ed) and the school\'s domain, how they verified, when it renews (once a year), and whether a person at Slatebox is checking their school. Past the month\'s agent use and listening time, only their own key works: nothing is ever paid. Never the school address. Slatebox Cloud only: a self-hosted server answers 404 not_on_this_server.',
  toolset: 'education',
  kind: 'read',
  principals: ['person', 'agent'],
  mounts: { ddp: false, http: { method: 'GET', path: '/education', operationId: 'getEducation' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: EDUCATOR_SCHEMA,
  tool: { name: 'get_education', title: 'Read the person\'s teacher or staff status', description: 'Read whether the person is verified as a teacher or school staff member on Slatebox Cloud, their school, and when it renews.' },
  async handler(principal, _input, { deps }) {
    const status = await educationOf(deps).status(principal.userId)
    if (!status) throw problem(404, 'not_found', 'This account no longer exists.')
    const { here: _here, ...out } = status
    return out
  },
})

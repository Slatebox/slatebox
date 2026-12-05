// education.staffMode (POST /api/v1/education/staff-mode; exec education.staffMode, so MCP and the CLI
// too): Slatebox staff's educator mode, the account menu's "Educator mode (staff preview)" toggle
// (imports/api/education/staff-mode.mjs). The same server check as the menu: only an account whose
// verified primary email address is @slatebox.com; anyone else is refused 403 forbidden. On, the
// account sees Slatebox as a verified teacher does; off, the education record there was comes back
// exactly. A preview: never a real verification, never on a badge or a certificate.
import { defineAction } from './registry.mjs'
import { educationOf, EDUCATOR_SCHEMA } from './education-status.mjs'
import { educationProblem } from './education-verify.mjs'

export default defineAction({
  id: 'education.staffMode',
  title: 'Educator mode (staff preview)',
  description:
    'For Slatebox staff only (a verified @slatebox.com primary email address; anyone else is refused 403 forbidden): on (true) shows Slatebox as a verified teacher sees it, with the school type to preview as (k12, the default, or higher-ed); off (false) puts back the education record the account had before. A preview, never a real verification: it is not on badges or certificates and Admin › Education leaves it out. Slatebox Cloud only.',
  toolset: 'education',
  kind: 'write',
  changesNoSlate: true,
  scope: 'profile:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: false, http: { method: 'POST', path: '/education/staff-mode', operationId: 'setEducationStaffMode' } },
  input: {
    type: 'object',
    properties: {
      on: { type: 'boolean', description: 'true turns educator mode on, false turns it off.' },
      track: { type: 'string', enum: ['k12', 'higher-ed'], description: 'The school type to preview as (on only). k12 when left out.' },
    },
    required: ['on'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { ...EDUCATOR_SCHEMA.properties, staffMode: { type: 'boolean', description: 'Whether educator mode is on now.' } },
    required: ['status', 'active', 'staffMode'],
  },
  failure: { code: 'education_failed', message: 'Educator mode could not be changed. Retry.' },
  audit: { off: 'server/education/meteor.js records education.staffToggle for each change', agentWrite: false },
  tool: { name: 'set_educator_mode', title: 'Turn educator mode (staff preview) on or off', description: 'For Slatebox staff only: preview Slatebox as a verified teacher sees it, or turn the preview off.' },
  async handler(principal, input, { deps }) {
    try {
      const out = await educationOf(deps).staffMode(principal.userId, { on: input.on === true, track: input.track ?? null })
      const { here: _here, ...rest } = out
      return rest
    } catch (error) {
      throw educationProblem(error)
    }
  },
})

// feedback.send: an idea, a problem or a question for the people who make Slatebox, from the app's
// Send feedback dialog, from Ask Slatebox ("feedback: …", "I wish it could …"), or from an agent on a
// person's behalf. An agent's call waits for the person to agree (confirm: the exec gate holds it), and
// an agent sends text only, never a picture. On a self-hosted server an agent sends to the admin only:
// nothing leaves the server unless a person sends it there, in the app. The service and where it goes: server/feedback/core.mjs.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { auditContext } from '../audit/recorder.mjs'
import { AGENT_ADMIN_ONLY, DESTINATIONS, KINDS, LIMITS, PAGES } from '../../imports/api/common/feedback.mjs'

const serviceOf = (deps) => {
  if (!deps.feedback) throw problem(501, 'not_available', 'Feedback is not available on this server.')
  return deps.feedback
}

// A refusal from the service, as the registry's error.
const asProblem = (error) => {
  if (error?.name !== 'FeedbackError') return error
  return problem(error.status, error.code, error.message, {
    ...(error.fields && { details: { fields: Object.keys(error.fields) } }),
    ...(error.retryAfter && { retryAfter: error.retryAfter }),
  })
}

const send = defineAction({
  id: 'feedback.send',
  title: 'Send feedback',
  description:
    'Send an idea, a problem or a question to the people who make Slatebox, in the person\'s own words. On Slatebox Cloud it goes to the Slatebox team. On a self-hosted server an agent sends it to that server\'s admin (to: "admin", the default there); only the person, in the app, can send it to the Slatebox team from there. It waits for the person to agree before it is sent. contactOk: true only if the person said the team may reply by email (their account\'s address unless email is given). An agent sends text only: no picture and nothing from a slate unless the person wrote it in.',
  toolset: 'feedback',
  kind: 'write',
  scope: null,
  principals: ['person', 'guest', 'agent'],
  confirm: true,
  openWorld: true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/feedback', operationId: 'sendFeedback' } },
  bodyLimit: LIMITS.body,
  tool: {
    name: 'send_feedback',
    title: 'Send feedback',
    description: 'Send the person\'s idea, problem or question to the Slatebox team (on a self-hosted server, to its admin). Waits for the person to agree first. Text only.',
  },
  audit: {
    action: 'feedback.sent',
    target: () => null,
    details: (input, output) => ({ kind: input?.kind || 'none', to: output?.to || input?.to || 'slatebox' }),
    scope: () => 'server',
  },
  input: {
    type: 'object',
    properties: {
      text: { type: 'string', minLength: 1, maxLength: LIMITS.text, description: 'What the person wants to say, in their words.' },
      kind: { type: ['string', 'null'], enum: [...KINDS, null], description: 'idea, problem or question; leave out when unsure.' },
      to: { type: 'string', enum: [...DESTINATIONS], description: 'slatebox: the Slatebox team (from a self-hosted server, the app only, never an agent). admin: this self-hosted server\'s admin (not on Slatebox Cloud).' },
      contactOk: { type: 'boolean', description: 'true only if the person agreed to be contacted about it by email.' },
      email: { type: 'string', maxLength: LIMITS.email, description: 'Where to reply, when contactOk; else their account\'s address.' },
      screenshot: {
        type: 'object',
        description: 'The app only: a picture of the slate the person attached (a JPEG of at most 1 MB, base64). Never from an agent.',
        properties: {
          type: { type: 'string', enum: ['image/jpeg'] },
          data: { type: 'string', maxLength: Math.ceil(LIMITS.shotBytes / 3) * 4 },
        },
        required: ['type', 'data'],
        additionalProperties: false,
      },
      page: { type: 'string', enum: [...PAGES], description: 'Where in the app it was sent from.' },
      via: { type: 'string', enum: ['app', 'chat'], description: 'The app only: the dialog (app) or Ask Slatebox (chat).' },
      browser: { type: 'string', maxLength: LIMITS.browser, description: 'The app only: the browser\'s name, major version and system, such as "Chrome 131 on macOS".' },
    },
    required: ['text'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      id: { type: 'string' },
      to: { type: 'string', enum: [...DESTINATIONS] },
      received: { type: 'boolean' },
    },
    required: ['id', 'to', 'received'],
  },
  // Refused before an agent's call is held for the person: a picture from an agent, an agent sending from a
  // self-hosted server to Slatebox, a destination this server does not have, or sending to Slatebox when
  // the admin has turned it off.
  async precheck(principal, input, { deps }) {
    const service = serviceOf(deps)
    if (principal.kind === 'agent' && input?.screenshot) throw problem(400, 'no_screenshot', 'An agent sends text only. A picture of a slate is attached by the person, in the app.')
    const where = await service.destination(input?.to)
    if (principal.kind === 'agent' && where.to === 'slatebox' && !where.cloud) throw problem(403, 'agent_admin_only', AGENT_ADMIN_ONLY)
    if (where.refusal) throw problem(where.refusal.status, where.refusal.code, where.refusal.message)
  },
  async handler(principal, input, { deps }) {
    const service = serviceOf(deps)
    const context = auditContext()
    try {
      // an agent's call often comes from its vendor's servers, shared by all of its customers: counted by person, not address
      return await service.submit(principal, input, { address: (context?.via === 'app' && context.address) || null })
    } catch (error) {
      throw asProblem(error)
    }
  },
})

export default [send]

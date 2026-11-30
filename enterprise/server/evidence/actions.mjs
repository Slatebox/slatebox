// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Compliance tools (evidence destinations) as registry actions (evidence.*): the tools shown here and
// your connection to each, connect with your key, disconnect, the controls one tool offers, Send to
// compliance tool, and where a signed-off version already went. People only for everything that
// touches a key or sends a file; listing is open to a person's agent too (never a key).
import { defineAction } from '/server/actions/registry.mjs'
import { ActionError } from '/server/actions/errors.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }
const DESTINATION = { type: 'string', pattern: '^[a-z][a-z0-9-]{1,30}$', description: 'The compliance tool, as evidence.destinations lists it (drata, sprinto, vanta, …).' }
const ATTESTATION = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'The signed-off (attested) version\'s id.' }
const TOOL = (input, output) => ({ type: 'integration', name: output?.destinationName || input?.destination || 'compliance tool' })

/** The actions, over a getter for the running service (set at server start). */
export function evidenceActions(service) {
  // A tool that is down or failed (a 5xx refusal: "Couldn't reach Drata") is said in the tool's own
  // words with its status, not as this server's failure: an expected vendor outage, no stack logged.
  const run = (name) => async (principal, input) => {
    try {
      return { status: 200, body: await service()[name](principal, input) }
    } catch (error) {
      if (Number.isInteger(error?.status) && error.status >= 500 && error.status < 600 && typeof error.code === 'string' && !(error instanceof ActionError)) {
        throw new ActionError(error.status, error.code, error.message, { ...(error.retryAfter !== undefined && { retryAfter: error.retryAfter }) })
      }
      throw error
    }
  }
  return [
    defineAction({
      id: 'evidence.destinations',
      title: 'Compliance tools',
      description: 'The compliance tools (Drata, Sprinto, Vanta and others) a signed-off version can be sent to on this server, what each needs to connect, and whether you are connected. ready: false until signed-off versions can be sent. Never a key.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/evidence/destinations', operationId: 'listEvidenceDestinations' } },
      input: NONE,
      output: obj({ enabled: { type: 'boolean' }, ready: { type: 'boolean' }, vault: { type: 'boolean' }, destinations: { type: 'array', items: { type: 'object' } } }),
      handler: run('list'),
    }),
    defineAction({
      id: 'evidence.connect',
      title: 'Connect a compliance tool',
      description: 'Connects a compliance tool with the key (or client id and secret) you made in it. Where the tool offers a call to check it with, it is checked before it is kept; otherwise (Sprinto) checked: false and the first send checks it. For a one-click tool, starts its sign-in. The key is sealed on the server and never shown again. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { destination: DESTINATION, fields: { type: 'object', additionalProperties: { type: 'string', maxLength: 2000 }, description: 'What the tool asks for, by field id (evidence.destinations lists them).' } }, required: ['destination'], additionalProperties: false },
      output: obj({ connected: { type: 'boolean' }, destination: { type: 'string' }, account: { type: ['string', 'null'] }, checked: { type: 'boolean' }, flowId: { type: 'string' }, authHost: { type: 'string' }, delegate: { type: 'string' } }),
      audit: { action: 'integration.changed', target: TOOL, details: () => ({ actionId: 'evidence.connect' }) },
      handler: run('connect'),
    }),
    defineAction({
      id: 'evidence.disconnect',
      title: 'Disconnect a compliance tool',
      description: 'Forgets your key for a compliance tool (delete it in the tool too). A one-click sign-in is also ended at the tool where it offers that (revoked). Files already sent stay there. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { destination: DESTINATION }, required: ['destination'], additionalProperties: false },
      output: obj({ disconnected: { type: 'boolean' }, destination: { type: 'string' }, revoked: { type: 'boolean' } }),
      audit: { action: 'integration.changed', target: TOOL, details: () => ({ actionId: 'evidence.disconnect' }) },
      handler: run('disconnect'),
    }),
    defineAction({
      id: 'evidence.targets',
      title: 'Controls in a compliance tool',
      description: 'The controls (or tests) a connected compliance tool offers, to pick where a signed-off version goes. list: false when the tool has no such list (paste the id instead). People only.',
      toolset: 'connectors',
      kind: 'read',
      openWorld: true,
      scope: 'slates:read',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { destination: DESTINATION, query: { type: 'string', maxLength: 100 } }, required: ['destination'], additionalProperties: false },
      output: obj({ destination: { type: 'string' }, list: { type: 'boolean' }, targets: { type: 'array', items: obj({ id: { type: 'string' }, label: { type: 'string' } }) } }),
      handler: run('targets'),
    }),
    defineAction({
      id: 'evidence.send',
      title: 'Send to compliance tool',
      description: 'Sends a signed-off version\'s evidence file (its PDF report: reviewer, date, source commit and content hash; or the full evidence bundle as a ZIP where the tool takes one) to the control, document, test or task you pick in a connected compliance tool. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: {
        type: 'object',
        properties: {
          destination: DESTINATION,
          attestationId: ATTESTATION,
          target: { type: 'string', minLength: 1, maxLength: 500, description: 'Where it goes in the tool: an id, or the link to it.' },
          format: { type: 'string', enum: ['pdf', 'zip'], description: 'pdf (the report) or zip (the full bundle), where the tool takes both. Default: the PDF.' },
        },
        required: ['destination', 'attestationId', 'target'],
        additionalProperties: false,
      },
      output: obj({ sent: { type: 'boolean' }, destination: { type: 'string' }, destinationName: { type: 'string' }, target: { type: 'string' }, ref: { type: ['string', 'null'] }, url: { type: ['string', 'null'] }, fileName: { type: 'string' }, format: { type: 'string' }, sentAt: { type: 'string' }, shareId: { type: 'string' } }),
      audit: {
        action: 'export.evidence',
        target: (input, output) => (output?.shareId ? { type: 'slate', id: output.shareId } : TOOL(input, output)),
        details: (input, output) => ({ provider: output?.destinationName || input?.destination, format: (output?.format || 'pdf').toUpperCase(), attestationId: input?.attestationId, evidenceTarget: String(output?.target || '').slice(0, 120) }),
      },
      handler: run('send'),
    }),
    defineAction({
      id: 'evidence.sent',
      title: 'Sent to compliance tools',
      description: 'Where you sent one signed-off version: each tool, where in it, the file and when (newest first). People only.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { attestationId: ATTESTATION }, required: ['attestationId'], additionalProperties: false },
      output: obj({ deliveries: { type: 'array', items: { type: 'object' } } }),
      handler: run('sent'),
    }),
  ]
}

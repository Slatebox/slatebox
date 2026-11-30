// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Vanta (for evidence) as registry actions (vanta.*). Connecting is a person's own, in this browser:
// vanta.connect makes the sign-in flow the page's popup claims (signin.js followSignIn), and Allow on
// Vanta finishes it (the callback, signin.mjs finish → vanta.mjs finishInstall). vanta.send puts a
// signed-off version's evidence file into a Vanta document the person picked.
import { defineAction } from '/server/actions/registry.mjs'
import { slateTarget } from '/server/audit/action-specs.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }
const ATTESTATION = { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'The signed-off (attested) version\'s id.' }
const VANTA = () => ({ type: 'integration', name: 'Vanta' })

/** The actions, over a getter for the running Vanta service (set at server start). */
export function vantaActions(service) {
  const run = (name) => async (principal, input) => ({ status: 200, body: await service()[name](principal, input) })
  return [
    defineAction({
      id: 'vanta.status',
      title: 'Vanta connection',
      description: 'Whether Vanta works on this server and for you: set up or not, connected or not, the region of your Vanta account, and the access Slatebox asks Vanta for (upload documents only). Never a token.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/vanta/status', operationId: 'getVantaStatus' } },
      input: NONE,
      output: obj({ enabled: { type: 'boolean' }, configured: { type: 'boolean' }, connected: { type: 'boolean' }, sendable: { type: 'boolean', description: 'Whether a signed-off version can be sent from this server.' }, status: { type: 'string' }, region: { type: 'string' }, connectedAt: {}, regions: { type: 'array', items: obj({ id: { type: 'string' }, name: { type: 'string' } }) }, scopes: { type: 'array', items: { type: 'string' } } }),
      handler: run('status'),
    }),
    defineAction({
      id: 'vanta.connect',
      title: 'Connect Vanta',
      description: 'Starts connecting Vanta: a sign-in on Vanta\'s own page for your region, in a window this browser opens. Slatebox asks only to upload documents. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { region: { type: 'string', enum: ['us', 'eu', 'aus'] } }, additionalProperties: false },
      output: obj({ flowId: { type: 'string' }, authHost: { type: 'string' } }),
      // Starting a sign-in changes nothing; the entry is written when Vanta's Allow finishes.
      audit: { inside: 'vanta.mjs finishInstall records integration.changed once Vanta\'s Allow finishes' },
      handler: run('connect'),
    }),
    defineAction({
      id: 'vanta.disconnect',
      title: 'Disconnect Vanta',
      description: 'Ends Slatebox\'s access to your Vanta account and forgets it. Files already sent stay in Vanta. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({ disconnected: { type: 'boolean' }, revoked: { type: 'boolean' } }),
      audit: { action: 'integration.changed', target: VANTA, details: () => ({ actionId: 'vanta.disconnect' }) },
      handler: run('disconnect'),
    }),
    defineAction({
      id: 'vanta.send',
      title: 'Send to Vanta',
      description: 'Puts a signed-off version\'s evidence file (its PDF: reviewer, date, source commit and content hash) into the Vanta document you pick. document: the link to the document in Vanta (open it there and copy the address), or its id. Check it in Vanta and submit the document there. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { attestationId: ATTESTATION, document: { type: 'string', minLength: 1, maxLength: 500, description: 'The Vanta document: its link, or its id.' } }, required: ['attestationId', 'document'], additionalProperties: false },
      output: obj({ sent: { type: 'boolean' }, documentId: { type: 'string' }, uploadId: { type: ['string', 'null'] }, fileName: { type: 'string' }, url: { type: ['string', 'null'] }, sentAt: { type: 'string' }, shareId: { type: 'string', description: 'The slate the signed-off version is of.' } }),
      // The slate whose signed-off version went, which version, and where in Vanta.
      audit: { action: 'export.vanta', target: slateTarget, details: (input, output) => ({ format: 'PDF', attestationId: input.attestationId, ...(output?.documentId && { documentId: output.documentId }) }) },
      handler: run('send'),
    }),
    defineAction({
      id: 'vanta.sent',
      title: 'Sent to Vanta',
      description: 'Where you sent one signed-off version in Vanta: each document, the file and when (newest first). People only.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person'],
      mounts: { ddp: true },
      input: { type: 'object', properties: { attestationId: ATTESTATION }, required: ['attestationId'], additionalProperties: false },
      output: obj({ deliveries: { type: 'array', items: obj({ documentId: { type: 'string' }, uploadId: { type: ['string', 'null'] }, url: { type: ['string', 'null'] }, fileName: { type: 'string' }, sentAt: { type: 'string' } }) } }),
      handler: run('sent'),
    }),
  ]
}

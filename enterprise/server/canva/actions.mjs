// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Connecting Canva as registry actions (canva.status, canva.connect, canva.disconnect). Connecting is
// a person's own, in this browser: canva.connect makes the sign-in flow the page's popup claims
// (signin.js followSignIn), and Allow on Canva finishes it (the callback, signin.mjs finish →
// canva.mjs finishInstall). Save to Canva (slates.saveToCanva, infographics.sendToCanva) and Import
// from Canva (canva.designs, canva.importDesign) then work as the person, through their own Canva.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { CanvaRefused } from './canva.mjs'

const obj = (properties) => ({ type: 'object', properties })
const NONE = { type: 'object', properties: {}, additionalProperties: false }

const asProblem = (error) => (error instanceof CanvaRefused ? problem(error.status, error.code, error.message, error.extra) : error)

// A person's Canva is reached by them or their own agents and tokens, never by an app connected to
// Slatebox (OAuth): granting an app slates:read or slates:write never lets it reach into Canva.
function refuseConnectedApp(principal) {
  if (principal?.oauth) throw problem(403, 'connected_app_refused', 'Canva is reached only by you, your agents and your own tokens, not by apps connected to Slatebox.')
}

/** The actions, over a getter for the running Canva service (set at server start). */
export function canvaActions(service) {
  const run = (name) => async (principal, input) => {
    refuseConnectedApp(principal)
    try {
      return { status: 200, body: await service()[name](principal, input) }
    } catch (error) {
      throw asProblem(error)
    }
  }
  return [
    defineAction({
      id: 'canva.status',
      title: 'Canva connection',
      description: 'Whether Canva works on this server and for you: set up or not (configured: an admin adds the Canva integration once; until then message says "Canva isn\'t set up on this server yet"), connected or not, and the scopes Slatebox asks Canva for. Never a token.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/canva/status', operationId: 'getCanvaStatus' } },
      input: NONE,
      tool: { name: 'canva_status', title: 'Check the Canva connection', description: 'Check whether the person can save to and import from Canva here: set up on this server, and connected to their Canva.' },
      output: obj({ enabled: { type: 'boolean' }, configured: { type: 'boolean' }, connected: { type: 'boolean' }, status: { type: 'string' }, message: { type: 'string' }, scopes: { type: 'array', items: { type: 'string' } } }),
      handler: run('status'),
    }),
    defineAction({
      id: 'canva.connect',
      title: 'Connect Canva',
      description: 'Starts connecting Canva: a sign-in on Canva\'s own page, in a window this browser opens. Slatebox asks to read your designs, make designs from files you send, and upload pictures. People only.',
      toolset: 'connectors',
      kind: 'write',
      idempotency: 'optional',
      changesNoSlate: true,
      openWorld: true,
      scope: 'slates:write',
      principals: ['person'],
      mounts: { ddp: true },
      input: NONE,
      output: obj({ flowId: { type: 'string' }, authHost: { type: 'string' } }),
      handler: run('connect'),
    }),
    defineAction({
      id: 'canva.disconnect',
      title: 'Disconnect Canva',
      description: 'Ends Slatebox\'s access to your Canva (at Canva too) and forgets it. Designs already saved to Canva and slates already imported stay as they are. People only.',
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
      handler: run('disconnect'),
    }),
  ]
}

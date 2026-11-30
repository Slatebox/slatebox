// Admin › AI control › Apps that sign in to Slatebox: the automation services (Zapier, Make) that sign in
// to this server as pre-registered OAuth clients (server/oauth/integrations.mjs). An administrator
// turns one on, pastes the redirect address the service gives, and makes its client secret, which is
// shown once and kept only as its hash. People only (never a token), audited. deps.oauthIntegrations
// is the running store (server/oauth/integrations-meteor.js).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { requireAIControlAdmin } from './ai-control-get.mjs'
import { guardControlWrite } from './ai-providers.mjs'
import { INTEGRATION_REDIRECT_LIMIT, OFFERED_INTEGRATIONS } from '../oauth/integrations.mjs'

const ROW_OUT = {
  type: 'object',
  description: 'One service: integration, name, clientId (public), enabled, redirects, hasSecret, secretFingerprint (never the secret), scopes and actions (what its sign-in may do), updatedAt, updatedBy.',
  properties: {
    integration: { type: 'string' },
    name: { type: 'string' },
    clientId: { type: 'string' },
    enabled: { type: 'boolean' },
    redirects: { type: 'array', items: { type: 'string' } },
    hasSecret: { type: 'boolean' },
    secretFingerprint: { type: ['string', 'null'] },
    scopes: { type: 'array', items: { type: 'string' } },
    actions: { type: 'array', items: { type: 'string' } },
  },
}

const asProblem = (error) => (error?.status && error?.code ? problem(error.status, error.code, error.message) : error)
const store = (deps) => {
  if (!deps.oauthIntegrations) throw problem(503, 'unavailable', 'Apps that sign in to Slatebox are not set up on this server.')
  return deps.oauthIntegrations
}

export const oauthIntegrationsGet = defineAction({
  id: 'oauthIntegrations.get',
  title: 'Apps that sign in to Slatebox',
  description: 'Lists the automation services (Zapier, Make) that sign in to this server: whether each is on, its client id, the redirect addresses it may send people back to, and which client secret is set (a fingerprint, never the secret). Administrators only.',
  toolset: 'admin',
  kind: 'read',
  scope: 'ai:admin:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: { type: 'object', properties: { integrations: { type: 'array', items: ROW_OUT } }, required: ['integrations'] },
  handler: async (principal, _input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'read the apps that sign in to Slatebox')
    return { status: 200, body: await store(deps).list() }
  },
})

export const oauthIntegrationsSet = defineAction({
  id: 'oauthIntegrations.set',
  title: 'Change an app that signs in to Slatebox',
  description: 'Turns an automation service (Zapier, Make) on or off, sets the https redirect addresses it may send people back to, or makes a new client secret (rotateSecret). A new secret is returned once, in this answer only, and the old one stops working at once; Slatebox keeps only its hash. Turning a service on needs a redirect and a secret. Audited. A person only. Administrators only.',
  toolset: 'admin',
  kind: 'write',
  scope: 'ai:admin',
  principals: ['person'],
  mounts: { ddp: true },
  confirm: true,
  idempotent: false,
  // No idempotency record: a stored answer would keep a new secret on the server.
  successStatus: 200,
  input: {
    type: 'object',
    properties: {
      integration: { type: 'string', enum: [...OFFERED_INTEGRATIONS] },
      enabled: { type: 'boolean' },
      redirects: { type: 'array', maxItems: INTEGRATION_REDIRECT_LIMIT, items: { type: 'string', minLength: 1, maxLength: 2000 } },
      rotateSecret: { type: 'boolean' },
    },
    required: ['integration'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { integration: ROW_OUT, secret: { type: 'string', description: 'The new client secret, only when rotateSecret made one. Shown once.' } }, required: ['integration'] },
  handler: async (principal, input, { deps }) => {
    const actor = await guardControlWrite(principal, deps, { action: 'oauthIntegrations.set', target: { kind: 'oauth-integration', id: input.integration }, doing: 'change the apps that sign in to Slatebox' })
    try {
      return { status: 200, body: await store(deps).set({ actor, integration: input.integration, enabled: input.enabled, redirects: input.redirects, rotateSecret: input.rotateSecret === true }) }
    } catch (error) {
      throw asProblem(error)
    }
  },
})

export default [oauthIntegrationsGet, oauthIntegrationsSet]

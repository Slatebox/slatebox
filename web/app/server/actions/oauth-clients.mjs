// Admin › AI control › Registered agent apps: the MCP clients that registered themselves with this server over OAuth
// (RFC 7591, server/oauth/core.mjs). An administrator sees each one, its live connections and when an unused one is
// removed on its own (server/oauth/client-housekeeping.mjs), and removes one that has no live connection. A person
// only (never a token), audited in the AI control audit trail, refused tries too. deps.oauthClients is the running
// housekeeping (oauth/meteor.js oauth.housekeeping).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { requireAIControlAdmin } from './ai-control-get.mjs'
import { guardControlWrite } from './ai-providers.mjs'

const ROW_OUT = {
  type: 'object',
  description: 'One registered app: clientId, name (as the app gave it, unchecked), createdAt, redirects, method, softwareId, liveConnections, connections (every connection it made, ended ones too), signingIn, lastUsedAt, removableAt (when it is removed on its own if it stays unused; null while in use), canRemove. Never a secret.',
  properties: {
    clientId: { type: 'string' },
    name: { type: 'string' },
    createdAt: { type: ['integer', 'null'] },
    redirects: { type: 'array', items: { type: 'string' } },
    liveConnections: { type: 'integer' },
    connections: { type: 'integer' },
    signingIn: { type: 'boolean' },
    lastUsedAt: { type: ['integer', 'null'] },
    removableAt: { type: ['integer', 'null'] },
    canRemove: { type: 'boolean' },
  },
}

// AI control's audit trail wants a reason for every removal (ai-control/store.mjs NEEDS_REASON: a removal cannot be
// undone by saving again). The person may give one; otherwise the removal says why it was allowed at all.
export const DEFAULT_REMOVE_REASON = 'Removed a registered agent app with no live connection and no sign-in in progress.'

const asProblem = (error) => (error?.status && error?.code ? problem(error.status, error.code, error.message) : error)
const store = (deps) => {
  if (!deps.oauthClients) throw problem(503, 'unavailable', 'Registered agent apps are not set up on this server.')
  return deps.oauthClients
}

export const oauthClientsList = defineAction({
  id: 'oauthClients.list',
  title: 'Registered agent apps',
  description: 'Lists the agent apps (MCP clients) that registered themselves with this server: each one\'s client id, name, redirect addresses, live connections, last use, and when it is removed on its own if it stays unused (days: how long that is). Never a secret. Administrators only.',
  toolset: 'admin',
  kind: 'read',
  scope: 'ai:admin:read',
  principals: ['person'],
  mounts: { ddp: true },
  input: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 1000 } }, additionalProperties: false },
  output: { type: 'object', properties: { days: { type: 'integer' }, clients: { type: 'array', items: ROW_OUT } }, required: ['days', 'clients'] },
  handler: async (principal, input, { deps }) => {
    await requireAIControlAdmin(principal, deps, 'read the registered agent apps')
    return { status: 200, body: await store(deps).list({ limit: input.limit }) }
  },
})

export const oauthClientsRemove = defineAction({
  id: 'oauthClients.remove',
  title: 'Remove a registered agent app',
  description: 'Removes one agent app\'s registration (an MCP client that registered itself). Refused while it has a live connection or a sign-in in progress: those are never removed. The person\'s connection history stays. Audited. A person only. Administrators only.',
  toolset: 'admin',
  kind: 'write',
  scope: 'ai:admin',
  principals: ['person'],
  mounts: { ddp: true },
  destructive: true,
  successStatus: 200,
  input: { type: 'object', properties: { clientId: { type: 'string', minLength: 1, maxLength: 100 }, reason: { type: 'string', maxLength: 500 } }, required: ['clientId'], additionalProperties: false },
  output: { type: 'object', properties: { removed: ROW_OUT }, required: ['removed'] },
  handler: async (principal, input, { deps }) => {
    const target = { kind: 'oauth-client', id: input.clientId }
    const reason = (typeof input.reason === 'string' && input.reason.trim()) || DEFAULT_REMOVE_REASON
    const actor = await guardControlWrite(principal, deps, { action: 'oauthClients.remove', target, doing: 'remove a registered agent app', reason })
    let removed
    try {
      removed = await store(deps).remove(input.clientId)
    } catch (error) {
      await deps.aiControlStore?.refused({ action: 'oauthClients.remove', actor, target, reason, error: error.message, trusted: true }).catch(() => {})
      throw asProblem(error)
    }
    // eslint-disable-next-line no-console
    console.log('[oauth]', JSON.stringify({ kind: 'oauthClients.remove', client: input.clientId, by: actor?.userId ?? null, at: new Date().toISOString() }))
    await deps.aiControlStore.record({ action: 'oauthClients.remove', actor, target, reason, before: removed, after: null })
    return { status: 200, body: { removed } }
  },
})

export default [oauthClientsList, oauthClientsRemove]

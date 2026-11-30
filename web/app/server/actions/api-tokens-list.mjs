import { defineAction } from './registry.mjs'
import { tokenRecord } from './token-schemas.mjs'

export default defineAction({
  id: 'apiTokens.list',
  title: 'List API tokens',
  description:
    'Signed in, lists every token of your account. Called with a token, lists that token only: a token never sees the others. scopes: the permissions a token may hold on this server (the ones some action here checks).',
  toolset: 'account',
  kind: 'read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/tokens', operationId: 'listApiTokens' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: { tokens: { type: 'array', items: tokenRecord }, scopes: { type: 'array', items: { type: 'string' } } },
    required: ['tokens'],
  },
  async handler(principal, _input, { deps }) {
    const onlyTokenId = principal.kind === 'agent' ? principal.tokenId : undefined
    const tokens = await deps.apiTokens.listApiTokens(principal.userId, { onlyTokenId })
    // what the token form offers: only the scopes some action on this server checks
    const scopes = deps.tokenScopes?.()
    return { tokens, ...(scopes && { scopes }) }
  },
})

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Who the agent acts as while it listens: the person who started it, through a teammate-style
// principal (server/agents/teammate.mjs teammatePrincipal). builtin 'slatebox' is Slatebox's own
// agent: slates.applyOperations saves its plans directly (no suggestions), presence shows them under
// the "Slatebox agent" cursor, and slates.undo takes back its runs per tokenId, so every session's
// updates are undone apart from anyone else's. It can do no more than the person could (their edit
// rights on the slate are checked by every save). Pure.
import { SLATEBOX_AGENT } from '/server/agents/agentTasks.mjs'

export const LIVE_TOKEN_PREFIX = 'agent:live:'

/** The token id of a session's saves (undo and presence key on it). */
export const liveTokenId = (sessionId) => `${LIVE_TOKEN_PREFIX}${sessionId}`

/**
 * session: { id, starterId } (starterId: the person who started listening); runId: the window's run
 * (a save's run, so presence and undo group what one window did).
 */
export function livePrincipal({ id, starterId }, runId = null) {
  if (typeof id !== 'string' || !id) throw new Error('livePrincipal needs the session id')
  if (typeof starterId !== 'string' || !starterId) throw new Error('livePrincipal needs the person who started it')
  return Object.freeze({
    kind: 'agent',
    userId: starterId,
    tokenId: liveTokenId(id),
    tokenName: SLATEBOX_AGENT.label,
    builtin: 'slatebox',
    scopes: Object.freeze(['slates:read', 'slates:write']),
    runId,
  })
}

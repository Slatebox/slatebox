// Who is calling. Every action runs as a principal, whichever surface it arrived on:
//   person  a signed-in account, through the app (DDP)
//   guest   an anonymous account the app made for a visitor (DDP)
//   agent   a personal access token, through /api/v1 (and so MCP and the CLI)
//   seat    a phone in a Join by phone room, from its seat token (imports/api/common/rooms/token.mjs). No account,
//           no slate: it may answer in its own room and nothing else. The registry refuses it for every action;
//           only the rooms HTTP handlers accept it.
// Handlers read principal.userId and never Meteor.userId(). Tier 3 adds a principal from a
// link assertion here, with no handler change.

import { keptTeam } from '../teams/own-team.mjs'
import { RESERVED_CLIENT_PREFIX, updateAccessPath } from '../oauth/core.mjs'

export function principalFromUser(user, allScopes) {
  if (!user?._id) return null
  return {
    kind: user.isAnonymous ? 'guest' : 'person',
    userId: user._id,
    tokenId: null,
    tokenName: null,
    // A session acts with the account's own rights; slate access is still decided per slate.
    scopes: [...allScopes],
  }
}

// An outside app's connection (not one of Slatebox's own clients): where the person updates its access
// (Profile → Developer), on the server that issued it, for the refusal the agent passes on (lacksScopeText).
function updateAccessUrl(token) {
  if (token.kind !== 'oauth' || typeof token.clientId !== 'string' || token.clientId.startsWith(RESERVED_CLIENT_PREFIX)) return null
  try {
    // eslint-disable-next-line no-underscore-dangle
    return new URL(updateAccessPath(token._id), new URL(token.resource).origin).href
  } catch {
    return null
  }
}

// A connected app's token (sbo_) authenticates on /api/v1 only when it was issued for a purpose
// that names its actions: a move sign-in (server/oauth/device.mjs, purpose "move") or the viewer
// app (server/oauth/viewer.mjs) is bound to `audiences` → its action ids (or { actions, refusal }),
// and the registry admits it for those actions only (onlyActions), saying `refusal` otherwise.
export function principalFromToken(authenticated, { audiences = null } = {}) {
  if (!authenticated?.token?._id) return null
  const { token } = authenticated
  const updateAccess = updateAccessUrl(token)
  const purpose = token.kind === 'oauth' && audiences && Object.hasOwn(audiences, token.resource) ? audiences[token.resource] : null
  const only = Array.isArray(purpose) ? purpose : purpose?.actions || null
  const refusal = !Array.isArray(purpose) && typeof purpose?.refusal === 'string' ? purpose.refusal : null
  // Slatebox's own app (the viewer, purpose.firstParty 'viewer'): what it adds is the person's own edit.
  const firstParty = !Array.isArray(purpose) && typeof purpose?.firstParty === 'string' ? purpose.firstParty : null
  return {
    ...(only && { onlyActions: [...only] }),
    ...(only && refusal && { onlyRefusal: refusal }),
    ...(only && firstParty && { firstParty }),
    kind: 'agent',
    userId: token.userId,
    tokenId: token._id,
    tokenName: token.name,
    // the team the token was made in (null: none; absent on one from before tokens kept it), for the actions on the
    // person's current team (teams/named-team.mjs)
    ...(token.orgId !== undefined && { teamId: token.orgId }),
    // its person has another team open: refused in words, before anything is read (registry.mjs refuseWaiting)
    ...(authenticated.waits && { waits: true }),
    scopes: [...(token.scopes || [])],
    // A connected app's token (server/oauth): it can sign the person in again for more scopes.
    ...(token.kind === 'oauth' && { oauth: true }),
    // An outside app's connection: where the person updates its access (updateAccessUrl).
    ...(updateAccess && { updateAccess }),
  }
}

// Someone with no token and no account: reads what is public. Over HTTP it carries the
// address it is counted by (limited per address); a signed-out app page (DDP) has none.
export function principalFromVisitor(address) {
  return { kind: 'visitor', userId: null, tokenId: null, tokenName: null, address: address ? `${address}` : null, scopes: [] }
}

// A seat in a Join by phone room, from the claims verifySeatToken returned (never from an unchecked token): only
// the rooms handlers take it. It has no account (userId null), only the respond scope, and no slate.
export function principalFromSeat(claims) {
  if (!claims || typeof claims.room !== 'string' || !claims.room || typeof claims.seat !== 'string' || !claims.seat) return null
  return { kind: 'seat', userId: null, tokenId: null, tokenName: null, roomId: claims.room, seatId: claims.seat, scopes: ['respond'] }
}

// The shape the existing operation cores take for "who is writing": a token id for receipts
// and an account id for permissions. A session principal has no token id. teamId: the team it keeps to (teams/own-team.mjs),
// where it keeps to one; a token's id without it is looked up by the slate rule.
export const tokenLike = (principal) => {
  const team = principal.teamId === undefined ? undefined : keptTeam(principal)
  return { _id: principal.tokenId, userId: principal.userId, name: principal.tokenName, ...(team !== undefined && { teamId: team }) }
}

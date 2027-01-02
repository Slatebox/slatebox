// Ask Slatebox's cards run registry actions (conversational parity): a button on a chat card (Create link, Send
// invite, Present to everyone, End room...) calls chatActions.run, which runs the very action MCP, exec and the API
// run, with the registry's own checks. The click is the person's consent, so it runs as them:
//   an action a person may call (principals include person) runs as their session, as Share and Present do;
//   an action only a token may call (slates.issueInvite, presentations.create, presentations.live.*) runs as the
//   person's own first-party agent for this one click, holding only the scope that action needs.
// Only the actions the chat's cards name (allowed) run here; guests run only what a guest may, and one thing more: the
// presentation of a slate they may edit, which the Present button makes for them too (the meter has a day's count for guests).
// Pure: the registry and the stores are passed in (meteor.js gives the real ones).

const KEY = /^[!-~]{1,128}$/
const problem = (status, code, message) => Object.assign(new Error(message), { status, code })

// A guest's press makes a presentation of a slate that is there, never of a topic (that would be a new slate with no owner to keep it).
const guestMay = (action, input) => action.id === 'presentations.create' && typeof input?.shareId === 'string' && input.topic === undefined && input.outline === undefined

/** The principal one click runs an action as. input: what it is run with (a guest may run one action with it, guestMay). */
export function chatPrincipal(action, { user, connectionId, scopes, input }) {
  if (!user?._id) throw problem(401, 'unauthorized', 'Sign in to do this.')
  const guest = Boolean(user.isAnonymous)
  if (action.principals.includes(guest ? 'guest' : 'person')) {
    return { kind: guest ? 'guest' : 'person', userId: user._id, tokenId: null, tokenName: null, scopes: [...scopes] }
  }
  if ((!guest || guestMay(action, input)) && action.principals.includes('agent')) {
    return {
      kind: 'agent', userId: user._id, tokenId: 'chat:' + (connectionId || 'app'), tokenName: 'Ask Slatebox (your click)',
      scopes: [action.scope, ...(action.alsoScopes || [])].filter(Boolean),
      // the app's own conversation, not an outside client: a team's outside-clients policy is not about it
      firstParty: true,
    }
  }
  throw problem(403, guest ? 'registration_required' : 'forbidden', guest ? 'Create an account to do this.' : 'This is not available to your account.')
}

/**
 * registry: the app registry; allowed: action ids the chat cards run; scopes: every scope a session holds;
 * sharedLinkOn(shareId, userId) → the id of the slate's link for anyone while it is on (server/shared-links), or null
 * currentInvite(shareId, userId) → { inviteId } | { public: true } | null (the owner's slate link, for "withdraw the link")
 */
export function createChatActionRunner({ registry, allowed, scopes, currentInvite, sharedLinkOn = async () => null, newKey }) {
  const allow = new Set(allowed)
  return async function runChatAction({ user, connectionId, actionId, input, idempotencyKey }) {
    if (typeof actionId !== 'string' || !allow.has(actionId)) throw problem(403, 'forbidden', 'Ask Slatebox cannot do that from here.')
    const action = registry.get(actionId)
    if (!action) throw problem(404, 'unknown_action', 'That is not available on this server.')
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem(400, 'invalid_request', 'Reload and try again.')
    const principal = chatPrincipal(action, { user, connectionId, scopes, input })
    let given = { ...input }
    // Withdrawing a link: whether the slate is public is read either way, so the card never says "private again" of a
    // public slate (the Withdraw link button names its invitation; "withdraw the link" in words does not).
    const revoking = actionId === 'slates.revokeInvite'
    const current = revoking ? await currentInvite(given.shareId, user._id) : null
    // "Withdraw the link" names no invitation: the slate's current link is the one (owner only, as revoking is)
    if (revoking && !given.inviteId) {
      if (current?.public) throw problem(409, 'public_slate', 'This slate is public. Make it private in Share.')
      // no invitation, but a link for anyone that is on: said, never "private already"
      const linkId = current?.inviteId ? null : await sharedLinkOn(given.shareId, user._id)
      if (linkId) return { shareId: given.shareId, revoked: false, sharedLink: { linkId } }
      if (!current?.inviteId) throw problem(409, 'no_link', 'This slate has no link to withdraw. It is private already, or only its owner can change it.')
      given = { ...given, inviteId: current.inviteId }
    }
    const takesKey = action.kind === 'write' && action.idempotency !== 'none'
    const key = takesKey ? (typeof idempotencyKey === 'string' && KEY.test(idempotencyKey) ? idempotencyKey : newKey()) : undefined
    const result = await registry.run(principal, actionId, given, key ? { idempotencyKey: key } : {})
    // The invitation is gone, and the slate is still public or still has its link for anyone: the card says so (share-present-cards.mjs).
    if (revoking && result.body && typeof result.body === 'object') {
      const linkId = await sharedLinkOn(given.shareId, user._id)
      return { ...result.body, ...(current?.public && { public: true }), ...(linkId && { sharedLink: { linkId } }) }
    }
    return result.body
  }
}

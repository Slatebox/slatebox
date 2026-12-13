// The Connect, Disconnect, Connected and Invite cards' behavior, apart from how they look (MIT, pure:
// the calls are passed in). The cards (ui/components/chat-cards/) and the transcript tests
// (scripts/chat-transcripts/connect.test.mjs) run these same functions, so what a test proves is
// what a click does.
//
// Everything about a vendor comes from integrations.connectLink (the same read an outside agent gets
// as get_connect_link): its state, the address of its Integrations page, and the registry action the
// person's click runs (link.connect, link.disconnect, link.invite). The card holds no per-vendor table.
//
// The person's click is the only thing that starts a sign-in or a consent: runConnect is called from
// a click handler, and a window opens there (signIn: enterprise/client/chat-connect.js, the same
// popup the Integrations page uses). Disconnect runs only from the confirm card's Confirm.

export const CONNECT_STATES = Object.freeze(['connected', 'connect', 'add', 'unset'])

/** The card's state from the link: connected, connect (sign in), add (no sign-in: straight onto this slate), unset. */
export function connectState(link) {
  if (!link || typeof link !== 'object') return 'unset'
  if (link.state === 'connected') return 'connected'
  if (link.state === 'unset') return 'unset'
  return link.signIn ? 'connect' : 'add'
}

// How each sign-in kind is said on the card (the gallery's signIn values; anything else is a sign-in page).
const SIGN_IN_WORDS = Object.freeze({
  oauth: (name) => `Sign in on ${name}'s own page. You choose what it may do next.`,
  key: (name) => `Paste a ${name} key on the Integrations page.`,
  none: () => 'No sign-in: it reads public sources only.',
})
export function signInLine(link) {
  const name = link?.card?.name || 'the vendor'
  if (!link?.signIn) return SIGN_IN_WORDS.none(name)
  return (SIGN_IN_WORDS[link.signIn] || ((n) => `Sign in with your ${n} account, in a window Slatebox opens.`))(name)
}

/** What the card says and offers, in its words. */
export function connectView(link, { onSlate = false } = {}) {
  const state = connectState(link)
  const name = link?.card?.name || 'This integration'
  const base = { state, name, job: link?.card?.job || '', lands: link?.card?.lands || '', cost: link?.card?.cost || '', url: link?.url || null }
  if (state === 'connected') return { ...base, heading: `${name} is connected`, line: link?.onSlate ? `${name} is on this slate.` : `Invite ${name} onto a slate to ask it things.`, button: onSlate && !link?.onSlate && link?.invite ? 'Invite here' : null }
  if (state === 'unset') return { ...base, heading: `${name} isn't set up on this server`, line: link?.message || `An administrator adds ${name}'s app once in Admin, then anyone here can connect it.`, button: null }
  if (state === 'add') return { ...base, heading: `Add ${name}`, line: signInLine(link), button: link?.connect ? 'Add to this slate' : null }
  return { ...base, heading: `Connect ${name}`, line: signInLine(link), button: link?.connect ? `Connect ${name}` : null }
}

/**
 * The person's click on Connect or Add. call(actionId, args): the app's method call; signIn(plan): opens
 * the sign-in window for a plan and waits ({ ok, code?, message? }). → { ok, next: 'consent' | 'done' |
 * 'link', message? }. next 'consent': an MCP vendor's tools to choose (consentTools, then saveConsent).
 */
export async function runConnect({ link, call, signIn, shareId = null }) {
  const plan = link?.connect
  if (!plan?.actionId) return { ok: false, next: 'link', message: 'Open the Integrations page to connect it.' }
  // No sign-in (Context7, DeepWiki): its tools as the server suggests them, then onto this slate.
  if (plan.actionId === 'connectors.connect') {
    const args = { ...plan.args, ...(shareId && { shareId }) }
    if (!args.shareId) return { ok: false, next: 'link', message: 'Open a slate to add it there.' }
    const found = await call('connectors.discover', { shareId: args.shareId, address: args.address })
    const tools = (found?.tools || []).map(({ name, hash, policy }) => ({ name, hash, policy: policy === 'allow' ? 'allow' : 'off' }))
    await call('connectors.connect', { ...args, tools })
    return { ok: true, next: 'done' }
  }
  const outcome = await signIn({ actionId: plan.actionId, args: { ...(plan.args || {}) }, cardId: link.cardId })
  if (!outcome?.ok) return { ok: false, next: outcome?.code === 'cancelled' ? 'connect' : 'retry', message: outcome?.message || 'Sign-in didn\'t finish. Try again.' }
  // An MCP vendor: signed in, now its tools are the person's to choose (integrations.connect).
  return { ok: true, next: link.consent ? 'consent' : 'done' }
}

/** An MCP vendor's tools after sign-in, as the server suggests allowing them (integrations.discover). */
export async function consentTools({ link, call }) {
  const found = await call(link.consent.discover || 'integrations.discover', { address: link.consent.address })
  return (found?.tools || []).map(({ name, title, group, destructive, hash, policy }) => ({ name, title: title || name, group: group || 'lookup', destructive: Boolean(destructive), hash, allow: policy === 'allow' }))
}

/** Allow on the consent step: the person's own choice of tools, saved once (integrations.connect). */
export async function saveConsent({ link, call, tools }) {
  return call(link.consent.save || 'integrations.connect', {
    address: link.consent.address,
    // integrations.connect takes a name of at most 32 characters (the name it wears on slates)
    name: String(link.card?.name || link.cardId).slice(0, 32).trim(),
    tools: tools.map(({ name, hash, allow }) => ({ name, hash, policy: allow ? 'allow' : 'off' })),
    rule: 'ask',
  })
}

/** Confirm on the disconnect card (never before): this slate's agent, or the person's whole connection.
 * From the slate → { ok, removedIntegrationId }: the integration whose agent left (null when the link names none). */
export async function runDisconnect({ link, call, from = 'account' }) {
  if (from === 'slate') {
    if (!link?.onSlate?.connectionId) return { ok: false, message: `${link?.card?.name || 'It'} isn't on this slate.` }
    await call('connectors.disconnect', { connectionId: link.onSlate.connectionId })
    // which integration's agent left, so the card can hide its "Show <agent> in your menus?" card the way Remove does
    return { ok: true, removedIntegrationId: link.onSlate.integrationId || link.integrationId || null }
  }
  if (!link?.disconnect?.actionId) return { ok: false, message: `${link?.card?.name || 'It'} isn't connected.` }
  await call(link.disconnect.actionId, { ...(link.disconnect.args || {}) })
  return { ok: true }
}

/** Confirm on the card for an agent on this slate named in words: its own connection, gallery card or not.
 * → { ok, removedIntegrationId } (null when the agent names no integration). */
export async function runSlateAgentRemove({ args, call }) {
  if (typeof args?.connectionId !== 'string' || !args.connectionId) return { ok: false, message: `${args?.vendor || 'It'} isn't on this slate.` }
  await call('connectors.disconnect', { connectionId: args.connectionId })
  return { ok: true, removedIntegrationId: typeof args.integrationId === 'string' && args.integrationId ? args.integrationId : null }
}

/** Invite on the invite card: one of the person's integrations onto this slate, no new sign-in. */
export async function runInvite({ link, call, shareId }) {
  if (!link?.invite?.actionId) return { ok: false, message: `Connect ${link?.card?.name || 'it'} first.` }
  await call(link.invite.actionId, { ...(link.invite.args || {}), ...(shareId && { shareId }) })
  return { ok: true }
}

/** The connected-list card's rows: integrations.list's, each with what it is on. */
export function connectedRows(list, onSlate = []) {
  const here = new Set((Array.isArray(onSlate) ? onSlate : []).map((agent) => agent?.integrationId).filter(Boolean))
  return (Array.isArray(list?.integrations) ? list.integrations : []).map((row) => ({
    integrationId: row.integrationId,
    cardId: row.galleryId || null,
    name: row.name,
    status: row.status,
    needsSignIn: row.status === 'needs_sign_in' || row.status === 'paused',
    slateCount: Number(row.slateCount) || 0,
    here: here.has(row.integrationId),
  }))
}

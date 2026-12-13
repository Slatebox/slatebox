// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The connect link (owner, 2026-12-04: "connect to PostHog, with the connection link appearing"):
// integrations.connectLink tells anyone, the app's Ask Slatebox or an outside agent (get_connect_link),
// where a vendor stands for this person (connected, connect, or not set up on this server) and the
// address of its Integrations page (<app>/integrations?connect=<id>), where the PERSON signs in and
// approves. It never signs in or consents for anyone: signing in stays person-only
// (connectors.signIn, canva.connect, google.connect, ...), and this read only says which of those the
// person's click runs (connect, disconnect, invite), so the app's Connect card holds no per-vendor table.
//
// integrations.connectables lists every vendor that can be named in a chat message (the gallery's
// cards, the built-in integrations and their `say` words), so "connect PostHog" is read from data.
import { defineAction } from '/server/actions/registry.mjs'
import { problem } from '/server/actions/errors.mjs'
import { shareIdInput } from '/server/actions/slate-schemas.mjs'
import { INVITE_CARDS, NATIVE_CARDS } from '../common/gallery.mjs'
import { PLACE_VERBS } from '../common/places.mjs'
import { CONNECT_ONLY_CARDS, NATIVE_TARGETS } from '../common/connect-targets.mjs'

const obj = (properties) => ({ type: 'object', properties })
const planOut = { type: ['object', 'null'], description: 'The registry action the person\'s own click runs in the app, with its arguments: actionId, args. Person-only actions (signing in) cannot be called with a token: hand the person the url instead.' }
export const CONNECT_LINK_OUT = obj({
  cardId: { type: 'string' },
  state: { type: 'string', enum: ['connected', 'connect', 'unset'], description: 'connected: the person connected it; connect: they can connect it now (signing in, or adding it when signIn is null); unset: this server has not set it up yet (nothing to connect).' },
  url: { type: 'string', description: 'Where the person connects it: the Integrations page, opened on this vendor. Give this link to the person; they sign in and approve there themselves.' },
  needsApp: { type: ['string', 'null'], description: 'The vendor app an administrator registers once before anyone here can connect it (unset until then).' },
  signIn: { type: ['string', 'null'], description: 'How the person signs in: oauth (the vendor\'s own page), key, a built-in kind (canva, google, slack, vanta), or null (no sign-in).' },
  card: obj({ id: { type: 'string' }, name: { type: 'string' }, job: { type: 'string' }, lands: { type: 'string' }, cost: { type: 'string' }, kind: { type: 'string' }, signIn: { type: ['string', 'null'] } }),
  message: { type: 'string', description: 'Plain words for an unset vendor.' },
  integrationId: { type: ['string', 'null'] },
  onSlate: { type: ['object', 'null'], description: 'With shareId: the agent it is on that slate as (connectionId, name, integrationId), or null.' },
  connect: planOut,
  consent: { type: ['object', 'null'], description: 'For a vendor whose tools are chosen after sign-in: discover, save (the actions) and address.' },
  disconnect: planOut,
  invite: planOut,
})

const cardIdInput = { type: 'string', minLength: 2, maxLength: 40, pattern: '^[a-z0-9]{2,40}$', description: 'The integration\'s card id, as list_agent_gallery (connectors.gallery) or integrations.connectables gives it, such as posthog, github, canva or googledrive.' }

const BUILT_IN = [...INVITE_CARDS, ...NATIVE_CARDS, ...CONNECT_ONLY_CARDS]
const builtIn = (id) => BUILT_IN.find((card) => card.id === id) || null
const text = (value, max = 400) => (typeof value === 'string' ? value.slice(0, max) : '')

/**
 * The link's logic over its readers (tested without Meteor):
 *   gallery(principal)          → { cards, notSetUp } (connectors.gallery)
 *   integrations(principal)     → integrations.list's rows
 *   slateAgents(principal, id)  → connectors.list's connections on a slate
 *   status(name, principal)     → a built-in integration's status read (canva, google, slack, vanta)
 *   origin()                    → this app's address
 */
export function createConnectLink({ gallery, integrations, slateAgents, status, origin }) {
  async function vendorOf(principal, cardId) {
    const native = NATIVE_TARGETS[cardId]
    if (native) {
      const card = builtIn(cardId)
      if (card) return { card, native, ready: null }
    }
    const listed = await gallery(principal)
    const ready = (listed?.cards || []).find((card) => card.id === cardId)
    if (ready) return { card: { ...builtIn(cardId), ...ready }, native: null, ready: true }
    const unset = (listed?.notSetUp || []).find((card) => card.id === cardId)
    if (unset) return { card: { ...builtIn(cardId), ...unset }, native: null, ready: false }
    return null
  }

  async function connectLink(principal, { cardId, shareId = null }) {
    const found = await vendorOf(principal, cardId)
    if (!found) throw problem(404, 'unknown_integration', 'No integration has that id here. integrations.connectables (or list_agent_gallery) lists the ones that can be connected.', { details: { cardId } })
    const { card, native } = found
    const name = text(card.name, 60) || cardId
    const url = `${String(origin() || '').replace(/\/+$/, '')}/integrations?connect=${encodeURIComponent(cardId)}`
    const rows = (await integrations(principal).catch(() => [])) || []
    const row = rows.find((r) => r.galleryId === cardId && r.status !== 'removed') || (native?.kind ? rows.find((r) => r.kind === native.kind && r.status !== 'removed') : null) || null
    const agents = shareId ? ((await slateAgents(principal, shareId).catch(() => [])) || []) : []
    const agent = agents.find((a) => a.galleryId === cardId && a.status !== 'removed' && (a.mine ?? true)) || null
    const signIn = card.signIn || null
    const base = {
      cardId,
      url,
      needsApp: card.needsApp || null,
      signIn,
      card: { id: cardId, name, job: text(card.job, 80), lands: text(card.lands), cost: text(card.cost, 80), kind: card.kind || 'mcp', signIn },
      integrationId: row?.integrationId || null,
      onSlate: agent ? { connectionId: agent.connectionId, name: agent.name, integrationId: agent.integrationId || row?.integrationId || null } : null,
      connect: null,
      consent: null,
      disconnect: null,
      invite: null,
    }
    const invitePlan = row && shareId && !agent ? { actionId: 'integrations.invite', args: { shareId, integrationId: row.integrationId } } : null
    if (native) {
      const now = (await status(native.status, principal).catch(() => null)) || {}
      if (now.enabled === false || now.configured === false) return { ...base, state: 'unset', message: text(now.message) || `${name} isn't set up on this server yet.` }
      const connected = Boolean(now.connected)
      const connectArgs = { ...(native.connectArgs || {}), ...(native.connectArgs?.region && typeof now.region === 'string' && now.region && { region: now.region }) }
      const disconnect = native.disconnect === 'integrations.disconnect'
        ? (row ? { actionId: 'integrations.disconnect', args: { integrationId: row.integrationId } } : null)
        : (connected || now.status === 'needs_sign_in' ? { actionId: native.disconnect, args: {} } : null)
      return {
        ...base,
        state: connected ? 'connected' : 'connect',
        connect: connected ? null : { actionId: native.connect, args: connectArgs },
        disconnect,
        invite: connected ? invitePlan : null,
      }
    }
    if (!found.ready) return { ...base, state: 'unset', message: `${name} isn't set up on this server yet. An administrator adds its app once in Admin › AI control › Integration apps.` }
    const address = typeof card.url === 'string' && /^https:\/\//.test(card.url) ? card.url : null
    const disconnect = row ? { actionId: 'integrations.disconnect', args: { integrationId: row.integrationId } } : null
    if (row && row.status === 'active') return { ...base, state: 'connected', disconnect, invite: invitePlan }
    if (!address) return { ...base, state: 'connect', disconnect }
    if (!signIn) {
      // No sign-in (Context7, DeepWiki): added straight onto a slate with the tools its server suggests.
      return { ...base, state: 'connect', disconnect, connect: { actionId: 'connectors.connect', args: { ...(shareId && { shareId }), address, name, contextLevel: 'request' } } }
    }
    if (signIn !== 'oauth') return { ...base, state: 'connect', disconnect }
    return {
      ...base,
      state: 'connect',
      disconnect,
      connect: { actionId: 'connectors.signIn', args: { address } },
      consent: { discover: 'integrations.discover', save: 'integrations.connect', address },
    }
  }

  async function connectables(principal) {
    const listed = await gallery(principal)
    const seen = new Set()
    const cards = []
    const add = (card, ready) => {
      if (!card?.id || seen.has(card.id)) return
      seen.add(card.id)
      const known = builtIn(card.id) || {}
      const say = Array.isArray(known.say) ? known.say.filter((word) => typeof word === 'string').slice(0, 8) : []
      cards.push({ id: card.id, name: text(card.name || known.name, 60), job: text(card.job || known.job, 80), kind: card.kind || known.kind || 'mcp', signIn: card.signIn ?? known.signIn ?? null, ready, ...(say.length && { say }) })
    }
    for (const card of listed?.cards || []) add(card, true)
    for (const card of [...NATIVE_CARDS, ...CONNECT_ONLY_CARDS]) add(card, null)
    for (const card of listed?.notSetUp || []) add(card, false)
    return { cards, verbs: [...PLACE_VERBS] }
  }

  return { connectLink, connectables }
}

/** The registry actions, over a getter for the running connectors (set at server start). */
export function connectLinkActions(started) {
  const link = () => {
    const s = started()
    return createConnectLink({
      gallery: (principal) => s.service.gallery(principal),
      integrations: async (principal) => (await s.service.integrationsList(principal))?.integrations || [],
      slateAgents: async (principal, shareId) => (await s.service.list(principal, { shareId }))?.connections || [],
      status: async (name, principal) => (s[name]?.status ? s[name].status(principal, {}) : null),
      origin: () => s.origin(),
    })
  }
  return [
    defineAction({
      id: 'integrations.connectLink',
      failure: { code: 'internal_error', message: 'Slatebox could not read that integration just now. Try again in a moment.' },
      title: 'Get an integration\'s connect link',
      description: 'Where an integration stands for you (connected, connect, or not set up on this server) and the link to its Integrations page. The person opens the link and approves there themselves: an agent never signs in or consents for them. With shareId, also whether it is on that slate.',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/integrations/{cardId}/connect-link', operationId: 'getConnectLink' } },
      input: { type: 'object', properties: { cardId: cardIdInput, shareId: shareIdInput }, required: ['cardId'], additionalProperties: false },
      output: CONNECT_LINK_OUT,
      tool: {
        name: 'get_connect_link',
        title: 'Get the link a person opens to connect an integration',
        description: 'Get the link to connect an integration (PostHog, GitHub, Canva, Google Drive, ...) and whether it is already connected or not set up on this server. Show the link to the person: they open it, sign in and approve themselves. You never sign in or consent for them.',
      },
      handler: async (principal, input) => ({ status: 200, body: await link().connectLink(principal, input) }),
    }),
    defineAction({
      id: 'integrations.connectables',
      failure: { code: 'internal_error', message: 'Slatebox could not list the integrations just now. Try again in a moment.' },
      title: 'List integrations that can be connected',
      description: 'Every integration that can be named to connect it here: the gallery\'s agents, the built-in integrations (Google Drive, Slack, Canva, Vanta) and the words each answers to (say), with ready false for one this server has not set up. Ask Slatebox reads it to understand "connect PostHog".',
      toolset: 'connectors',
      kind: 'read',
      scope: 'slates:read',
      principals: ['person', 'agent'],
      mounts: { ddp: true, http: { method: 'GET', path: '/integrations/connectable', operationId: 'listConnectableIntegrations' } },
      input: { type: 'object', properties: {}, additionalProperties: false },
      output: obj({ cards: { type: 'array', items: { type: 'object' } }, verbs: { type: 'array', items: { type: 'string' } } }),
      handler: async (principal) => ({ status: 200, body: await link().connectables(principal) }),
    }),
  ]
}

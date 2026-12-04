// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// How each built-in (native) integration is connected, as data, for the connect link
// (enterprise/server/connect-link.mjs: integrations.connectLink, get_connect_link) and the
// Integrations page's ?connect=<id> (enterprise/client/IntegrationsPage.jsx). MCP vendors need no row:
// every gallery card with an MCP address connects the same way (connectors.signIn, then
// integrations.connect), and one with no sign-in is added straight onto a slate (connectors.connect).
//
//   status      the service whose status read says configured and connected (started[status].status)
//   connect     the person-only action their click runs (in their window, never an agent's)
//   connectArgs fixed arguments for it ({ region } is filled from the status read when it has one)
//   disconnect  the action Confirm runs; 'integrations.disconnect' takes the person's integration row
//   kind        the integration row's kind for it (integrations.list), when it has one
//   tile        the Integrations page tile ?connect=<id> opens (null: the page's search for its name)

export const NATIVE_TARGETS = Object.freeze({
  googledrive: Object.freeze({ status: 'google', connect: 'google.connect', disconnect: 'integrations.disconnect', kind: 'google', tile: 'google' }),
  slack: Object.freeze({ status: 'slack', connect: 'slack.connect', disconnect: 'integrations.disconnect', kind: 'slack', tile: null }),
  canva: Object.freeze({ status: 'canva', connect: 'canva.connect', disconnect: 'canva.disconnect', tile: 'canva' }),
  vanta: Object.freeze({ status: 'vanta', connect: 'vanta.connect', connectArgs: Object.freeze({ region: 'us' }), disconnect: 'vanta.disconnect', tile: 'vanta' }),
})

// Integrations that are connected but are not gallery cards (no agent to invite): their card words.
export const CONNECT_ONLY_CARDS = Object.freeze([
  Object.freeze({
    id: 'vanta',
    kind: 'native',
    group: 'business',
    name: 'Vanta',
    job: 'Compliance evidence',
    lands: 'Sends a signed-off version of a slate to Vanta as an evidence document, when you send it.',
    signIn: 'vanta',
    cost: 'Uses your Vanta account',
  }),
])

/** The Integrations page address for ?connect=<id> when it is a native integration: its tile, or a search. */
export function nativeConnectAddress(id, name) {
  const target = NATIVE_TARGETS[id]
  if (!target) return null
  return target.tile ? { open: target.tile } : { tab: 'browse', q: name || id }
}

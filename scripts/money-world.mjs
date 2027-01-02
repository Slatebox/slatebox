// A slate with an invited shop, for scripts/money-guard.test.mjs (asking before spending is on) and
// scripts/money-switch.test.mjs (it is off): the connector service over a fake shop (scripts/mcp-test-servers.mjs).
import { callTool, discover } from '../enterprise/server/mcp-session.mjs'
import { createConnectorService, memoryStore } from '../enterprise/server/service.mjs'
import { GALLERY } from '../enterprise/common/gallery.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'
import { sanitizeClientName } from '../web/app/imports/api/common/agent-label.mjs'
import { connectorSuggestions } from './connector-suggestions-world.mjs'

export const READS = ['search_products', 'list_orders']
export const MUGS = { tool: 'place_order', arguments: { item: 'Blue mug', quantity: 200 } }

// Ada owns the slate, Sam may edit it, Vic may read it. plan.reads and plan.writes are what the model plans.
export function shopWorld(servers, fetch, { cards = GALLERY, session = null, extra = {}, reads = [{ tool: 'list_orders', arguments: { query: 'mugs' } }], writes = [MUGS] } = {}) {
  const slate = { _id: 'slateA', shareId: 'shareA', userId: 'ada', revision: 1, options: { name: 'Offsite' }, nodes: [{ options: { id: 'n0', text: 'Mugs for the offsite', xPos: 0, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }] }
  const roles = { ada: 'edit', sam: 'edit', vic: 'read' }
  const connections = memoryStore()
  const integrations = memoryStore()
  const outside = memoryStore()
  const live = connectorSuggestions(slate)
  const plan = { reads, writes }
  const seen = []
  const shown = []
  const access = async (shareId, userId) => (shareId === 'shareA' && roles[userId] ? { slate, canRead: true, canEdit: roles[userId] === 'edit' } : null)
  const service = createConnectorService({
    connections, integrations, outside,
    suggestions: {
      ...live.suggestions,
      retext: (s, change) => live.store.retext(s, change),
      actionOf: async (s, actionId) => (await live.store.list(s._id)).find((a) => a._id === actionId) || null,
    },
    fetch,
    session: session || { discover, callTool },
    model: async ({ tool, system, user }) => {
      seen.push(system + user)
      if (system.includes('You propose the changes')) return { calls: plan.writes }
      if (tool.name === 'plan_calls') return { calls: plan.reads, done: true }
      return { groups: [{ label: 'Found', notes: [{ key: 'a', text: 'A-17 Blue mug' }] }] }
    },
    applyOperations: (principal, input, mode) => {
      shown.push(JSON.stringify(input))
      return live.applyOperations(principal, input, mode)
    },
    access: { forUser: access, forToken: (principal, shareId) => access(shareId, principal.userId), reload: async () => slate },
    firstName: async (userId) => userId[0].toUpperCase() + userId.slice(1),
    sanitizeName: sanitizeClientName,
    presence: { plan: async () => {}, step: async () => {}, saved: async () => {}, end: async () => {} },
    vault: { available: () => true, describe: async () => null, tokenFor: async () => null, remove: async () => ({ removed: true }) },
    devOrigins: [servers.origin],
    gallery: async () => cards,
    promptOf: promptText,
    sleep: async () => {},
    later: () => {},
    ...extra,
  })
  const person = (userId) => ({ kind: 'person', userId, scopes: ['slates:read', 'slates:write'] })
  const world = { roles, service, slate, connections, integrations, outside, live, plan, seen, shown, ada: person('ada'), sam: person('sam'), vic: person('vic'), token: { kind: 'agent', userId: 'ada', tokenId: 't-ada', tokenName: 'Script', scopes: ['slates:read', 'slates:write'] } }
  // The shop, invited by its address with these tools turned on.
  world.invite = async (on = [], { address = servers.url('/shop/mcp'), name = 'Shop' } = {}) => {
    const found = await service.discover(world.ada, { shareId: 'shareA', address })
    world.found = found
    world.doc = await service.connect(world.ada, { shareId: 'shareA', address: found.address, name, tools: found.tools.map((tool) => ({ name: tool.name, hash: tool.hash, policy: on === 'all' || on.includes(tool.name) ? 'allow' : tool.policy })) })
    return world.doc
  }
  // A connection as it was stored before: every tool allowed, each group as its server's label said, nothing about money.
  world.old = async () => {
    await world.invite('all')
    for (const store of [connections, integrations]) for (const row of store.rows) row.tools = row.tools.map(({ money, moneyReset, ...tool }) => ({ ...tool, policy: 'allow', group: ['checkout', 'shop_api', ...READS].includes(tool.name) ? 'lookup' : 'change' }))
    return world.doc
  }
  world.ask = (request, principal = world.ada) => service.call(principal, { connectionId: world.doc.connectionId, request })
  world.cards = (principal = world.ada) => service.outsideList(principal, { shareId: 'shareA' }).then((answer) => answer.cards)
  const since = servers.calls.length
  world.sent = () => servers.calls.slice(since).filter((c) => c.kind === 'shop' && c.method === 'tools/call')
  world.bought = () => world.sent().filter((c) => ![...READS, 'reorder_items'].includes(c.name))
  return world
}

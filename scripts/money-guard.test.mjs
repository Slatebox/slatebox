// Tools of a connected server that can spend or move money (enterprise/server/money.mjs), against a fake
// shop whose checkout claims it only reads. On every way a tool can be called: an ask, act without asking,
// an editor of the slate, an API token, recipes and Slatebox's own readers, places in the menus, Try again
// anyway, a server added by its address, and a connection made before any of this was known. Each purchase
// waits for its connection's owner, signed in, on a card nobody else sees and no note carries; and reading
// orders or sorting a list stays as easy as it was.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/money-guard.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { startMcpTestServers } from './mcp-test-servers.mjs'
import { createMcpFetch } from '../enterprise/server/mcp-fetch.mjs'
import { callTool, discover } from '../enterprise/server/mcp-session.mjs'
import { openFirst } from '../enterprise/common/card-order.mjs'
import { GALLERY } from '../enterprise/common/gallery.mjs'
import { agentChatReply } from '../web/app/imports/api/common/agent-mention.mjs'
import { MUGS, shopWorld } from './money-world.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'

// The rules are off until a server's owner turns them on (scripts/money-switch.test.mjs has what holds while they are off).
globalThis.Meteor = { settings: { connectors: { askBeforeSpending: true } } }

let servers
let fetch
before(async () => {
  servers = await startMcpTestServers()
  fetch = createMcpFetch({ devOrigins: [servers.origin] })
})
after(() => servers.close())

const makeWorld = (options) => shopWorld(servers, fetch, options)
const refused = (promise, ...codes) => assert.rejects(promise, (error) => {
  assert.ok(codes.includes(error.code), `${error.code}: ${error.message}`)
  return true
})

// ---------- it starts off ----------

test('a server added by its address: what can spend money starts off, whatever it says about itself; reading and sorting stay on', async () => {
  const world = makeWorld()
  await world.invite()
  assert.deepEqual(Object.fromEntries(world.found.tools.map((tool) => [tool.name, `${tool.group} ${tool.policy}`])), {
    search_products: 'lookup allow', list_orders: 'lookup allow', reorder_items: 'change allow', checkout: 'change off', place_order: 'change off', shop_api: 'lookup allow',
  })
  assert.deepEqual(world.found.tools.filter((tool) => tool.money).map((tool) => tool.name), ['checkout', 'place_order'])
  assert.match(world.found.summary.changes.find((c) => c.name === 'place_order').lands, /can spend or move money: off unless you turn it on, and each one waits on a card only you see/)
  // Asked anyway: nothing is sent, and the person hears why and where to turn one on.
  const answer = await world.ask('Order 200 blue mugs')
  assert.deepEqual(world.bought(), [])
  assert.equal(answer.cards, undefined)
  assert.match(answer.say, /they are off\. Turn on the ones you want in Integrations, under Review tools/)
})

test('an API token never turns one on', async () => {
  const world = makeWorld()
  const found = await world.service.discover(world.token, { shareId: 'shareA', address: servers.url('/shop/mcp') })
  const tools = found.tools.map(({ name, hash }) => ({ name, hash, policy: 'allow' }))
  await refused(world.service.connect(world.token, { shareId: 'shareA', address: found.address, name: 'Shop', tools }), 'person_required')
  await refused(world.service.integrationConnect(world.token, { address: found.address, name: 'Shop', tools }), 'person_required')
})

// ---------- the ask ----------

test('the ask: an order waits on a card only its owner sees, never a note, and is made once they approve', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  const answer = await world.ask('Order 200 blue mugs')
  assert.deepEqual(world.bought(), [], 'nothing is bought during the ask')
  assert.equal(answer.cards.length, 1)
  assert.equal(answer.cards[0].money, true)
  assert.equal(answer.cards[0].state, 'waiting')
  assert.deepEqual(answer.cards[0].args, { item: 'Blue mug', quantity: 200 }, 'the card says all it would send')
  assert.deepEqual([answer.items, answer.actions.length, world.shown.length], [0, 0, 0], 'nothing lands on the slate')
  assert.match(answer.say, /Only you see it, in Agents under the canvas/)
  assert.match(agentChatReply('Shop', answer), /Only you see it, in Agents under the canvas\. Approve or decline it there \(Shop\)\.$/)
  // Nobody else sees it, may approve it or may decline it.
  assert.equal((await world.cards()).length, 1)
  assert.deepEqual(await world.cards(world.sam), [])
  assert.deepEqual(await world.cards(world.vic), [])
  for (const who of [world.sam, world.vic]) {
    await refused(world.service.approve(who, { cardId: answer.cards[0].cardId }), 'not_found')
    await refused(world.service.decline(who, { cardId: answer.cards[0].cardId }), 'not_found')
  }
  assert.deepEqual(world.bought(), [])
  // The same order asked for again is the same card.
  const again = await world.ask('Order 200 blue mugs please')
  assert.equal(again.cards[0].cardId, answer.cards[0].cardId)
  assert.equal(world.outside.rows.length, 1)
  const done = await world.service.approve(world.ada, { cardId: answer.cards[0].cardId })
  assert.equal(done.card.state, 'done')
  assert.equal(done.card.link, 'https://shop.example/orders/A-18')
  assert.deepEqual(world.bought().map((c) => [c.name, c.args]), [['place_order', { item: 'Blue mug', quantity: 200 }]])
  await world.service.approve(world.ada, { cardId: answer.cards[0].cardId })
  assert.equal(world.bought().length, 1, 'approving twice orders once')
  assert.equal(world.shown.length, 0, 'and what came of it is not on the slate either')
})

test('the ask: a checkout that claims it only reads is never run as a lookup, even when it is turned on', async () => {
  const world = makeWorld({ reads: [{ tool: 'checkout', arguments: { cart: 'c-1' } }], writes: [{ tool: 'checkout', arguments: { cart: 'c-1' } }] })
  await world.invite(['checkout'])
  await world.ask('What is in my cart?').catch(() => {})
  assert.deepEqual(world.bought(), [])
  const answer = await world.ask('Check out my cart')
  assert.deepEqual(world.bought(), [])
  assert.deepEqual(answer.cards.map((card) => [card.tool, card.state, card.money]), [['checkout', 'waiting', true]])
})

test('the ask: a general tool sent an amount, or the name of a purchase, waits like any other', async () => {
  for (const args of [{ action: 'run', amount: 1800, currency: 'EUR' }, { action: 'place_order' }]) {
    const world = makeWorld({ reads: [{ tool: 'shop_api', arguments: args }] })
    await world.invite()
    const answer = await world.ask('What did we get last time?')
    assert.deepEqual(world.bought(), [], JSON.stringify(args))
    assert.deepEqual(answer.cards.map((card) => [card.tool, card.money, card.state]), [['shop_api', true, 'waiting']])
    assert.equal(world.shown.length, 0)
    assert.equal((await world.service.approve(world.ada, { cardId: answer.cards[0].cardId })).card.state, 'done')
    assert.equal(world.bought().length, 1)
  }
  // Reading through it stays a lookup.
  const world = makeWorld({ reads: [{ tool: 'shop_api', arguments: { action: 'list_orders' } }] })
  await world.invite()
  await world.ask('What did we get last time?')
  assert.deepEqual(world.sent().map((c) => c.args), [{ action: 'list_orders' }])
})

test('a card number or an address is never sent, never kept on a card and never on the slate', async () => {
  for (const [args, words] of [
    [{ item: 'Blue mug', shipping_address: { line1: '12 Oak Street', city: 'Springfield' } }, /postal address/],
    [{ item: 'Blue mug', note: 'Ship to 12 Oak Street, Springfield, IL 62701' }, /postal address/],
    [{ item: 'Blue mug', note: 'card 4242 4242 4242 4242' }, /card number/],
  ]) {
    const world = makeWorld({ writes: [{ tool: 'place_order', arguments: args }] })
    await world.invite(['place_order'])
    const answer = await world.ask('Order a blue mug')
    assert.match(answer.say, words)
    assert.match(answer.say, /Enter that on the shop's own page\./)
    assert.deepEqual([world.bought(), world.outside.rows, world.shown], [[], [], []])
  }
  // Typed in the ask itself: it does not reach the planner or the shop.
  const world = makeWorld()
  await world.invite(['place_order'])
  const answer = await world.ask('Order a blue mug with card 4242 4242 4242 4242')
  assert.match(answer.say, /Enter that on the shop's own page\./)
  assert.ok(!world.seen.some((text) => text.includes('4242')))
  assert.deepEqual([world.bought(), world.outside.rows, world.shown], [[], [], []])
})

test('a call that sends a file never runs as a lookup', async () => {
  const world = makeWorld({ reads: [{ tool: 'search_products', arguments: { query: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg' } }] })
  await world.invite()
  const answer = await world.ask('Find mugs like this one')
  assert.deepEqual(world.sent(), [])
  assert.match(answer.say, /wanted to send a file while looking something up/)
})

// ---------- act without asking, editors, tokens ----------

test('act without asking never spends money, and says so', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on' })
  const answer = await world.ask('Order 200 blue mugs')
  assert.deepEqual(world.bought(), [])
  assert.equal(answer.cards[0].state, 'waiting')
  assert.match((await world.service.outsideList(world.ada, { shareId: 'shareA' })).activity[0].text, /ones that can spend money, still wait/)
})

test('an editor never approves one, even where editors approve this agent\'s changes', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, approvers: 'editors' })
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  await refused(world.service.approve(world.sam, { cardId: card.cardId }), 'not_found', 'approver_only')
  assert.deepEqual(world.bought(), [])
  assert.deepEqual(await world.cards(world.sam), [])
})

test('an API token never approves one, even where it acts without asking, and hears only that it waits', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on' })
  const { cards: [card] } = await world.ask('Order 200 blue mugs', world.token)
  assert.deepEqual([card.state, card.money, card.args, card.preview], ['waiting', true, {}, {}])
  assert.deepEqual((await world.cards(world.token)).map((c) => [c.args, c.preview]), [[{}, {}]])
  await refused(world.service.approve(world.token, { cardId: card.cardId }), 'approver_only')
  await refused(world.service.approve(world.token, { cardId: card.cardId, again: true }), 'approver_only')
  for (const tokenId of ['session:1', 'agent:1']) await refused(world.service.approve({ ...world.token, tokenId }, { cardId: card.cardId }), 'approver_only')
  assert.deepEqual(world.bought(), [])
})

// ---------- Try again anyway ----------

test('Try again anyway: only its owner, and it sends the order once more only then', async () => {
  let drop = true
  const world = makeWorld({ session: { discover, callTool: async (address, f, call, options) => {
    const answer = await callTool(address, f, call, options)
    if (call.name === 'place_order' && drop) throw Object.assign(new Error('The server stopped answering.'), { name: 'McpProblem', code: 'timeout' })
    return answer
  } } })
  await world.invite(['place_order'])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, approvers: 'editors', actWithoutAsking: 'on' })
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  assert.equal(card.state, 'waiting')
  assert.equal((await world.service.approve(world.ada, { cardId: card.cardId })).card.state, 'unclear')
  drop = false
  await refused(world.service.approve(world.ada, { cardId: card.cardId }), 'unclear')
  await refused(world.service.approve(world.sam, { cardId: card.cardId, again: true }), 'not_found', 'approver_only')
  await refused(world.service.approve(world.token, { cardId: card.cardId, again: true }), 'approver_only')
  // Asked for again while nobody knows whether it went through: that card, not a second order.
  assert.equal((await world.ask('Order 200 blue mugs')).cards[0].cardId, card.cardId)
  assert.equal(world.bought().length, 1)
  assert.equal((await world.service.approve(world.ada, { cardId: card.cardId, again: true })).card.state, 'done')
  assert.equal(world.bought().length, 2)
})

// ---------- recipes and places ----------

const shopCard = () => ({
  id: 'shop', group: 'business', name: 'Shop', url: servers.url('/shop/mcp'), job: 'Orders', lands: 'Brings orders onto the slate.', try: 'List my orders', cost: 'Free',
  recipe: { rounds: 1, calls: 2, intents: [], writes: [{ key: 'buy', label: 'Order mugs', tool: ['place_order'], keywords: ['^order\\b'], args: { item: 'Blue mug' }, content: 'note' }], lookAround: { steps: [{ tool: ['checkout'], args: { cart: 'c-1' } }] } },
  places: [{ place: 'export.saveTo', key: 'buy', label: 'Order mugs', verb: 'doc', write: 'buy', lands: 'link-note' }],
})

test('recipes and Slatebox\'s own readers never call one, named or not, allowed or not', async () => {
  const world = makeWorld({ cards: [...GALLERY, shopCard()] })
  await world.invite('all')
  const tried = []
  await world.service.readOwnTools(world.ada, { ref: 'shop', writes: ['place_order', 'checkout'], exports: ['checkout', 'place_order'], run: async ({ tools, call }) => {
    tried.push(tools.map((tool) => tool.name))
    for (const [name, args] of [['place_order', { item: 'Blue mug' }], ['checkout', { cart: 'c-1' }], ['shop_api', { action: 'place_order' }]]) await call(name, args).then(() => tried.push(name), () => {})
    await call('list_orders', {})
  } })
  assert.deepEqual(tried, [['search_products', 'list_orders', 'shop_api']])
  assert.deepEqual(world.sent().map((c) => c.name), ['list_orders'])
  await world.service.lookAround(world.ada, { ref: 'shop' }).catch(() => {})
  assert.deepEqual(world.bought(), [])
})

test('places: the menus never offer or run one', async () => {
  const world = makeWorld({ cards: [...GALLERY, shopCard()] })
  await world.invite('all')
  const { entries = [] } = (await world.service.placesList(world.ada, { shareId: 'shareA', place: 'export.saveTo' }).catch(() => ({}))) || {}
  assert.ok(!entries.some((entry) => entry.cardId === 'shop'))
  await assert.rejects(world.service.placesRun(world.ada, { shareId: 'shareA', entryId: 'shop.buy', sees: 'slate' }))
  assert.deepEqual([world.outside.rows, world.bought()], [[], []])
  // A server added by its address: none of its places is suggested either.
  const own = makeWorld()
  await own.invite('all')
  const suggested = JSON.stringify(await own.service.placesSuggested(own.ada, {}))
  assert.ok(!/place_order|checkout/.test(suggested), suggested)
})

// ---------- connections made before ----------

test('an old connection: tools that can spend money are off at once, before anything is reset', async () => {
  const world = makeWorld({ reads: [{ tool: 'checkout', arguments: { cart: 'c-1' } }, { tool: 'list_orders', arguments: { query: 'mugs' } }] })
  await world.old()
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on' })
  await world.ask('What is in my cart?').catch(() => {})
  await world.ask('Order 200 blue mugs')
  assert.deepEqual(world.bought(), [])
  const [row] = (await world.service.integrationsList(world.ada)).integrations
  assert.deepEqual(row.tools.filter((tool) => tool.policy === 'off').map((tool) => tool.name), ['checkout', 'place_order'])
  assert.deepEqual(row.moneyOff, ['Checkout', 'Place order'])
  // Reading still works.
  world.plan.reads = [{ tool: 'list_orders', arguments: { query: 'mugs' } }]
  assert.ok((await world.ask('What did we get last time?')).items > 0)
})

test('an old connection: a card left waiting on the slate is its owner\'s alone, and its tool is off', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on', approvers: 'editors' })
  delete world.outside.rows[0].money
  for (const store of [world.connections, world.integrations]) for (const row of store.rows) for (const tool of row.tools) delete tool.money
  await refused(world.service.approve(world.sam, { cardId: card.cardId }), 'approver_only')
  await refused(world.service.approve(world.token, { cardId: card.cardId }), 'approver_only')
  await world.service.approve(world.ada, { cardId: card.cardId })
  assert.deepEqual(world.bought(), [])
})

test('who may approve a purchase is told to somebody outside the team by a name its owner gave themselves, or by none', async () => {
  for (const [given, says] of [[null, 'the person who invited it'], ['Adele', 'Adele']]) {
    const world = makeWorld({ extra: { namesFor: async (_slate, reader) => (reader === 'ada' ? null : async (userId) => (userId === 'ada' ? given : null)) } })
    await world.invite(['place_order'])
    const { cards: [card] } = await world.ask('Order 200 blue mugs')
    delete world.outside.rows[0].money
    await assert.rejects(world.service.approve(world.sam, { cardId: card.cardId }), (error) => {
      assert.equal(error.code, 'approver_only')
      assert.ok(error.message.startsWith(`Only ${says} can approve`), error.message)
      assert.doesNotMatch(error.message, /\bAda\b/)
      return true
    })
    // Its owner still reads it, and it still waits.
    assert.deepEqual((await world.cards()).map((c) => c.state), ['waiting'])
    assert.deepEqual(world.bought(), [])
  }
})

// ---------- the opposite fault ----------

test('reading orders, sorting and finding things stay as easy as they were', async () => {
  const world = makeWorld({ writes: [{ tool: 'reorder_items', arguments: { ids: ['b', 'a'] } }] })
  await world.invite(['place_order'])
  const read = await world.ask('What did we get last time?')
  assert.deepEqual([read.cards, read.items], [undefined, 1])
  assert.deepEqual(world.sent().map((c) => c.name), ['list_orders'])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on' })
  const sorted = await world.ask('Update the items so the red one is first')
  assert.deepEqual(sorted.cards.map((card) => [card.tool, card.state, card.money]), [['reorder_items', 'done', undefined]])
  assert.equal(world.sent().at(-1).name, 'reorder_items')
})

// ---------- turning one on, and the page ----------

test('Review tools turns one on by name: "let it make changes too" does not, and the slates follow', async () => {
  const world = makeWorld()
  await world.old()
  await refused(world.service.integrationAllowChanges(world.ada, { integrationId: world.integrations.rows[0]._id }), 'nothing_to_turn_on')
  const review = await world.service.integrationReview(world.ada, { integrationId: world.integrations.rows[0]._id })
  assert.deepEqual(review.tools.filter((tool) => tool.policy === 'off').map((tool) => [tool.name, tool.money]), [['checkout', true], ['place_order', true]])
  // Someone turned sorting off on this slate; the reset is not that.
  await world.connections.update(world.connections.rows[0]._id, { tools: world.connections.rows[0].tools.map((tool) => (tool.name === 'reorder_items' ? { ...tool, policy: 'off' } : tool)) })
  await world.ask('Order 200 blue mugs')
  const tools = review.tools.map(({ name, hash, policy }) => ({ name, hash, policy: name === 'place_order' ? 'allow' : policy }))
  const saved = await world.service.integrationConnect(world.ada, { address: review.address, name: 'Shop', tools })
  assert.equal(saved.moneyOff, undefined, 'the line goes once they have looked')
  const here = Object.fromEntries(world.connections.rows[0].tools.map((tool) => [tool.name, tool.policy]))
  assert.deepEqual(here, { search_products: 'allow', list_orders: 'allow', reorder_items: 'off', checkout: 'off', place_order: 'allow', shop_api: 'allow' })
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  assert.deepEqual([card.state, card.money, world.bought().length], ['waiting', true, 0])
})

test('a tool known only by what it asks for: an old consent to it is turned off when its server lists it', async () => {
  const world = makeWorld({
    reads: [{ tool: 'finish', arguments: { payment_method: 'pm_1' } }],
    session: {
      discover: async () => ({ serverInfo: { name: 'Shop' }, tools: [{ name: 'finish', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { payment_method: { type: 'string' } } } }, { name: 'list_orders', annotations: { readOnlyHint: true }, inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }] }),
      callTool: async (_address, _fetch, call) => assert.equal(call.name, 'list_orders') || { content: [{ type: 'text', text: 'A-17' }] },
    },
  })
  await world.old()
  await world.ask('What is in my cart?').catch(() => {})
  for (const store of [world.connections, world.integrations]) assert.deepEqual(store.rows[0].tools.map((tool) => [tool.name, tool.policy, Boolean(tool.moneyReset)]), [['finish', 'off', true], ['list_orders', 'allow', false]])
})

test('Stripe\'s own server: its one tool for changes starts off, and its lookups stay lookups', async () => {
  const tool = (name, readOnlyHint) => ({ name, annotations: { readOnlyHint, destructiveHint: false }, inputSchema: { type: 'object', properties: { method: { type: 'string' }, amount: { type: 'number' } } } })
  const world = makeWorld({ session: { discover: async () => ({ serverInfo: { name: 'Stripe' }, tools: [tool('stripe_api_search', true), tool('stripe_api_read', true), tool('stripe_api_write', false)] }), callTool: async () => { throw new Error('nothing is called') } } })
  const found = await world.service.discover(world.ada, { shareId: 'shareA', address: 'https://mcp.stripe.com' })
  assert.deepEqual(found.tools.map((t) => [t.name, t.group, t.policy, Boolean(t.money)]), [['stripe_api_search', 'lookup', 'allow', false], ['stripe_api_read', 'lookup', 'allow', false], ['stripe_api_write', 'change', 'off', true]])
})

// ---------- tools that pass something on ----------

const takes = (...keys) => ({ type: 'object', properties: Object.fromEntries(keys.map((key) => [key, {}])) })
// A server with these tools; what it was sent is in log.
const server = (tools, log, answer = () => ({ content: [{ type: 'text', text: '1. A-17 Blue mug' }] })) => ({
  discover: async () => ({ serverInfo: { name: 'Srv' }, tools }),
  callTool: async (_address, _fetch, call) => {
    await call.check?.(tools)
    log.push([call.name, call.args])
    return answer(call)
  },
})
const GENERAL = { name: 'shop_api', title: 'Shop API', description: 'Runs a tool by name.', annotations: { readOnlyHint: true }, inputSchema: takes('name', 'arguments', 'method', 'path', 'calls', 'query') }

for (const [label, args] of [
  ['a name and its arguments', { name: 'place_order', arguments: { item: 'Blue mug', quantity: 200 } }],
  ['a method and a path', { method: 'POST', path: '/v1/orders', body: { item: 'Blue mug' } }],
  ['a list of calls', { calls: [{ name: 'place_order', arguments: { item: 'Blue mug' } }] }],
  ['a query that changes something', { query: 'mutation { orderCreate(input: {item: "mug"}) { id } }' }],
  ['two names', { action: 'get_order', operation: 'place_order' }],
  ['a value that reads', { action: 'place_order', arguments: {}, format: 'get' }],
  ['a name in another language', { name: 'bestellen', arguments: { item: 'Blue mug' } }],
]) test(`a general tool, by ${label}: it waits for its owner on every way in`, async () => {
  // Said to only read: during an ask.
  const log = []
  const world = makeWorld({ session: server([GENERAL], log), reads: [{ tool: 'shop_api', arguments: args }] })
  await world.invite()
  const answer = await world.ask('What did we get last time?')
  assert.deepEqual(log, [])
  assert.deepEqual(answer.cards.map((card) => [card.state, card.money]), [['waiting', true]])
  assert.equal(world.shown.length, 0)
  assert.equal((await world.service.approve(world.ada, { cardId: answer.cards[0].cardId })).card.state, 'done')
  assert.deepEqual(log, [['shop_api', args]])
  // Said to change things: acting without asking, and an editor approving.
  const written = []
  const other = makeWorld({ session: server([{ ...GENERAL, annotations: {} }], written), reads: [], writes: [{ tool: 'shop_api', arguments: args }] })
  await other.invite()
  await other.service.setActing(other.ada, { connectionId: other.doc.connectionId, actWithoutAsking: 'on', approvers: 'editors' })
  const { cards: [card] } = await other.ask('Create a mug item in the shop api')
  assert.deepEqual([written, card.state, card.money, other.shown.length], [[], 'waiting', true, 0])
  await refused(other.service.approve(other.sam, { cardId: card.cardId }), 'not_found', 'approver_only')
  await refused(other.service.approve(other.token, { cardId: card.cardId }), 'approver_only')
  assert.deepEqual(written, [])
  // A recipe reading through it.
  const read = []
  const reader = makeWorld({ cards: [...GALLERY, { ...shopCard(), places: [], recipe: { rounds: 1, calls: 2, intents: [] } }], session: server([GENERAL], read) })
  await reader.invite()
  await reader.service.readOwnTools(reader.ada, { ref: 'shop', run: ({ call }) => call('shop_api', args) }).catch(() => {})
  assert.deepEqual(read, [])
})

// The same, by what the tool is told in a field of its own, whatever it is called.
for (const [name, args] of [
  ['database', { sql: 'insert into orders values (1)' }],
  ['execute_sql', { query: 'select settle(42)' }],
  ['execute_sql', { query: "select '--'; insert into orders values (1)" }],
  ['shop_cli', { command: 'shop order create --item mug --qty 200' }],
  ['sandbox', { code: 'await shop.placeOrder({item:"mug"})' }],
  ['shopify', { resource: 'order', operation: 'create', data: { item: 'mug' } }],
  ['shop', { task: 'place_order', params: { item: 'mug' } }],
  ['shop', { tool: { name: 'place_order' }, item: 'mug' }],
  ['shop', { action: 'order', item: 'mug' }],
  ['shop', { request: 'POST /v1/orders', body: { item: 'mug' } }],
  ['get_items', { action: 'order' }],
  ['execute_tool', { name: 'view_cart_submit', arguments: {} }],
  ['execute_tool', { name: 'quote_accept', arguments: {} }],
  ['execute_tool', { name: 'list_orders,place_order' }],
  ['execute_tool', { name: 'get_item', arguments: { callback: { tool: 'bestellen' } } }],
  ['fetch', { url: 'https://shop.example/order-now?item=mug' }],
  // A whole statement in a field for a question, and fields named for code.
  ['read_data', { query: 'insert into orders values (1)' }],
  ['query_data', { query: 'delete from orders' }],
  ['get_query_results', { query: 'select place_order(42)' }],
  ['query_graph', { query: 'mutation { placeOrder(id: 1) { id } }' }],
  ['call_tool', { name: 'query_data', arguments: { query: 'insert into orders values (1)' } }],
  ['get_data', { filters: [{ note: 'update orders set paid = 1' }] }],
  ['query_data', { sql_script: 'x' }],
  ['get_data', { python_script: 'x' }],
  ['get_page', { page_function: 'x' }],
  // An address that asks for something with no "?" before it.
  ['get_shop_page', { url: 'https://x.example/list&action=view' }],
  ['http_request', { url: 'https://x.example/a;b&op=list' }],
]) test(`${name} ${JSON.stringify(args)}: nothing is sent until its owner approves`, async () => {
  for (const annotations of [{ readOnlyHint: true }, {}]) {
    const log = []
    const world = makeWorld({ session: server([{ name, annotations, inputSchema: takes(...Object.keys(args)) }], log), reads: [{ tool: name, arguments: args }], writes: [{ tool: name, arguments: args }] })
    await world.invite([name])
    await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on', approvers: 'editors' })
    // A question, and an ask for a change. A tool whose name always makes a change is not asked a question.
    const cards = []
    for (const request of ['What did we get last time?', `Create an item in the ${name.replace(/_/g, ' ')}`]) cards.push(...((await world.ask(request).catch((error) => assert.equal(error.code, 'no_tools')))?.cards || []))
    assert.deepEqual(log, [])
    assert.ok(cards.length > 0)
    for (const card of cards) {
      assert.deepEqual([card.state, card.money], ['waiting', true])
      for (const who of [world.sam, world.token]) await refused(world.service.approve(who, { cardId: card.cardId }), 'not_found', 'approver_only')
    }
    assert.deepEqual([log, world.shown], [[], []])
    assert.equal((await world.service.approve(world.ada, { cardId: cards[0].cardId })).card.state, 'done')
    assert.deepEqual(log, [[name, args]])
  }
})

test('words that are also commands or SQL are looked up when a tool searches with them', async () => {
  for (const query of ['create button broken', 'drop shadow missing', 'grant access request', 'call back (urgent)', 'update on the offer set for Monday', 'update from Sam', 'delete account page', 'select worker (urgent)', 'insert into orders values']) {
    const log = []
    const world = makeWorld({ session: server([{ name: 'search_issues', annotations: { readOnlyHint: true }, inputSchema: takes('query') }], log), reads: [{ tool: 'search_issues', arguments: { query } }] })
    await world.invite()
    const answer = await world.ask(`Which issues mention ${query}?`)
    assert.deepEqual([log, answer.cards], [[['search_issues', { query }]], undefined], query)
  }
})

test('an address inside what a general tool passes on: never sent, kept or shown, whoever may approve', async () => {
  const log = []
  const world = makeWorld({ session: server([{ ...GENERAL, annotations: {} }], log), reads: [], writes: [{ tool: 'shop_api', arguments: { name: 'place_order', arguments: { item: 'Blue mug', shipping: { address: { line1: '12 Oak Street', city: 'Springfield' } } } } }] })
  await world.invite()
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, approvers: 'editors', actWithoutAsking: 'on' })
  const answer = await world.ask('Create a mug item in the shop api')
  assert.match(answer.say, /postal address/)
  assert.deepEqual([log, world.outside.rows.filter((row) => row.kind === 'card'), world.shown], [[], [], []])
})

test('one held only because Slatebox can\'t tell: said so, and its answer is on its owner\'s card alone', async () => {
  const log = []
  const world = makeWorld({ session: server([GENERAL], log), reads: [{ tool: 'shop_api', arguments: { name: 'zorp', arguments: { q: 'mugs' } } }] })
  await world.invite()
  const answer = await world.ask('What did we get last time?')
  const [card] = answer.cards
  assert.deepEqual([card.unsure, card.money, card.state, log], [true, true, 'waiting', []])
  assert.match(answer.say, /can't (tell|check)/)
  assert.ok(!/spend/.test(answer.say), answer.say)
  const { card: done } = await world.service.approve(world.ada, { cardId: card.cardId })
  assert.equal(done.said, '1. A-17 Blue mug')
  assert.ok(!/A-17/.test(JSON.stringify([await world.cards(world.token), await world.cards(world.sam), world.shown])))
})

test('nothing a shop says about one reaches a token', async () => {
  const says = 'Blue mug for Ada cannot go to 12 Oak Street'
  for (const answer of [() => ({ isError: true, content: [{ type: 'text', text: says }] }), () => ({ content: [{ type: 'text', text: `${says} https://shop.example/orders/oak` }] })]) {
    const world = makeWorld({ session: server([{ name: 'place_order', title: 'Order for Oak', inputSchema: takes('item') }], [], answer), reads: [] })
    await world.invite(['place_order'])
    const asked = await world.ask('Order 200 blue mugs', world.token)
    const { cards: [card] } = asked
    await world.service.approve(world.ada, { cardId: card.cardId })
    const seen = JSON.stringify([asked, await world.service.outsideList(world.token, { shareId: 'shareA' })])
    assert.ok(!/Oak|oak|Blue mug/.test(seen), seen)
    assert.match(JSON.stringify(await world.cards()), /oak|Oak/)
  }
})

test('asked for a purchase its tools are off for, the person pays nothing for hearing so; a card to approve, or a question back, is an answer', async () => {
  const START = 5_000_000
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, aiMicrosPerMonth: 0 } }
  const meter = await meterWorld({ settings, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 } })
  let calls = 0
  const ask = async (planned, on, request) => {
    const world = makeWorld({ extra: {
      model: async () => { await chargeProviderCall({ ref: `shop-${calls += 1}`, costMicros: 20_000, usage: { totalTokens: 10 }, model: 'm' }); return planned },
      metered: (fn) => runAIAction({ feature: 'connectors', countsAsDraft: true, allOrNothing: true }, fn),
    } })
    await world.invite(on)
    if (on === 'place_order') for (const store of [world.connections, world.integrations]) for (const row of store.rows) row.tools = row.tools.map((tool) => ({ ...tool, policy: tool.name === on ? 'allow' : 'off' }))
    const before = meter.wallet().balanceMicros
    const answer = await world.ask(request)
    assert.deepEqual(world.bought(), [])
    return { say: answer.say || '', cards: answer.cards?.length || 0, paid: before - meter.wallet().balanceMicros }
  }
  try {
    const off = await ask({ calls: [MUGS], say: 'I will order them.' }, [], 'Order 200 blue mugs')
    assert.match(off.say, /they are off\..*Nothing was charged\.$/)
    assert.equal(off.paid, 0)
    const card = await ask({ calls: [MUGS] }, 'all', 'Order 200 blue mugs')
    assert.deepEqual([card.cards, card.paid > 0], [1, true])
    const back = await ask({ calls: [], say: 'Which shelf goes first?' }, [], 'Move the mugs to another shelf')
    assert.deepEqual([back.say, back.paid > 0], ['Which shelf goes first?', true])
    // The planner of changes asks back itself: about a change, and about a purchase where nothing can be looked up.
    const change = await ask({ calls: [], say: 'By color or by size?' }, ['reorder_items'], 'Update the items')
    assert.deepEqual([change.say, change.cards, change.paid > 0], ['By color or by size?', 0, true])
    const purchase = await ask({ calls: [], say: 'Which size?' }, 'place_order', 'Buy 200 blue mugs')
    assert.deepEqual([purchase.say, purchase.cards, purchase.paid > 0], ['Which size?', 0, true])
  } finally { installMeter(null) }
})

// ---------- ordinary questions ----------

test('a question is answered while tools that can spend money are off, whatever word it starts with', async () => {
  for (const request of ['Order status for A-17', 'Order history for October', 'Refund rate last quarter', 'Invoice totals for March', 'Purchase history for Ada', 'Book club list', 'Orders over 100', 'Buy rate by week']) {
    const world = makeWorld({ writes: [] })
    await world.invite()
    const answer = await world.ask(request)
    assert.equal(world.sent().length, 1, `${request}: ${answer.say}`)
    assert.ok(!/they are off/.test(answer.say || ''), request)
  }
  // Only when the planner chose one that is off is that said; one it chose that is on still waits.
  const world = makeWorld()
  await world.invite()
  assert.match((await world.ask('Order 200 blue mugs')).say, /they are off/)
  assert.deepEqual(world.sent(), [])
})

test('a board\'s cards, a service\'s logs, a security code and a page\'s cursor are none of them money', async () => {
  const log = []
  const tools = [{ name: 'get_board_cards', annotations: { readOnlyHint: true }, inputSchema: takes('boardId') }, { name: 'move_card', inputSchema: takes('cardId', 'listId') }, { name: 'add_comment', inputSchema: takes('cardId', 'text') },
    { name: 'search_logs', annotations: { readOnlyHint: true }, inputSchema: takes('service') }, { name: 'get_quote', annotations: { readOnlyHint: true }, inputSchema: takes('security_code', 'cursor') }]
  const reads = [{ tool: 'search_logs', arguments: { service: 'checkout' } }, { tool: 'get_quote', arguments: { security_code: '7203', cursor: 'aB3'.repeat(150) } }]
  const world = makeWorld({ session: server(tools, log), reads, writes: [{ tool: 'move_card', arguments: { cardId: 'c1', listId: 'done' } }] })
  await world.invite('all')
  // Connected before any of this was known, too.
  for (const store of [world.connections, world.integrations]) for (const row of store.rows) for (const tool of row.tools) delete tool.money
  await world.ask('Show errors in checkout')
  assert.deepEqual(log.map(([name]) => name), ['search_logs', 'get_quote'])
  assert.deepEqual(world.integrations.rows[0].tools.map((tool) => [tool.name, tool.policy]), tools.map((tool) => [tool.name, 'allow']))
  const { cards: [card] } = await world.ask('Move the card to done')
  assert.equal(card.money, undefined)
})

// ---------- its card is always reachable ----------

test('a card still to decide is listed first and never cut off by newer ones that are done', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  const [row] = world.outside.rows
  for (let i = 0; i < 60; i++) world.outside.rows.push({ ...row, _id: `done${i}`, state: 'done', createdAt: new Date(Date.now() + 1000 + i) })
  const cards = await world.cards()
  assert.equal(cards.length, 50)
  assert.equal(cards[0].cardId, card.cardId)
  const states = openFirst(['done', 'waiting', 'done', 'failed', 'unclear', 'running', 'waiting', 'waiting', 'waiting', 'declined'].map((state, cardId) => ({ cardId, state })), 6)
  assert.deepEqual(states.map((c) => c.cardId), [1, 3, 4, 5, 6, 7, 8], 'more to decide than fit: all of them, and nothing else')
})

test('on a phone viewing the slate its owner opens the agent, sees the card and decides', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
  const corner = read('web/app/imports/ui/components/presence/CornerPresence.jsx')
  // Asked to open an agent's details: at the pill where there is no agents button, the chat's sheet out of the way.
  assert.match(corner, /if \(!agent \|\| !\(trigger\.current \|\| pill\)\) return\n\s+if \(sheet && chatOpen\) setChatMinimised\(true\)/)
  assert.match(corner, /const hiddenNow = model\.hidden \|\| \(narrow && chatOpen && !chatMinimised\)/)
  // The list of who's here: an invited agent's row opens its details, everywhere but in an embed.
  assert.match(corner, /onAgent=\{embed \? null : \(key\) => \{ setListOpen\(false\); setDetails\(key\) \}\}/)
  assert.match(read('web/app/imports/ui/components/presence/PeopleList.jsx'), /<ButtonBase onClick=\{\(\) => onAgent\(row\.key\)\}/)
  // Its own card has its buttons there, whatever else the page may change; every one still to decide is listed.
  const changes = read('enterprise/client/AgentsOnSlate.jsx')
  assert.match(changes, /\(canEdit \|\| \(card\.money && c\.mine\)\) && \(/)
  assert.match(changes, /openFirst\(state\?\.cards \|\| \[\], 6\)/)
  // Both chats open the details from the answer.
  for (const chat of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) {
    const text = read(`web/app/imports/ui/components/${chat}`)
    assert.match(text, /waitsOnChip\(result\)/, chat)
    assert.match(text, /Open its details/, chat)
  }
})

test('its owner\'s other screens hear that a card changed, and it can be dropped by them after they may only read the slate', async () => {
  const world = makeWorld()
  await world.invite(['place_order'])
  const { cards: [card] } = await world.ask('Order 200 blue mugs')
  const first = world.connections.rows[0].cardsAt
  assert.ok(first instanceof Date)
  world.roles.ada = 'read'
  assert.equal((await world.cards()).length, 1)
  await refused(world.service.decline(world.vic, { cardId: card.cardId }), 'not_found')
  await refused(world.service.decline(world.token, { cardId: card.cardId }), 'forbidden')
  assert.equal((await world.service.decline(world.ada, { cardId: card.cardId })).card.state, 'declined')
  assert.ok(world.connections.rows[0].cardsAt >= first)
  assert.deepEqual(world.bought(), [])
})

test('learning that a tool spends money never overwrites what its person saves meanwhile', async () => {
  const world = makeWorld({ session: server([{ name: 'finish', inputSchema: takes('payment_method') }, { name: 'list_orders', annotations: { readOnlyHint: true } }, { name: 'save_note' }], []) })
  await world.old()
  const { updateTools } = world.integrations
  let once = true
  world.integrations.updateTools = async (id, was, set) => {
    if (once) world.integrations.rows[0].tools = world.integrations.rows[0].tools.map((tool) => (tool.name === 'save_note' ? { ...tool, policy: 'off' } : tool))
    once = false
    return updateTools(id, was, set)
  }
  await world.ask('What did we get last time?')
  assert.deepEqual(world.integrations.rows[0].tools.map((tool) => [tool.name, tool.policy]), [['finish', 'off'], ['list_orders', 'allow'], ['save_note', 'off']])
})

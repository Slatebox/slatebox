// Asking before a connected tool spends money is off until a server's owner turns it on
// (settings.connectors.askBeforeSpending, enterprise/common/spending.mjs). Off, nothing of it is there: no stored tool is
// changed at the start or later, none is marked, a tool that buys is a change like any other, on a card everyone on the slate
// sees, and no page speaks of money. scripts/money-guard.test.mjs and money-names.test.mjs have what holds while it is on.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/money-switch.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, test } from 'node:test'
import { startMcpTestServers } from './mcp-test-servers.mjs'
import { MUGS, shopWorld } from './money-world.mjs'
import { GALLERY } from '../enterprise/common/gallery.mjs'
import { changesOffer, stillAsks, toolSummary } from '../enterprise/common/integration-words.mjs'
import { asksBeforeSpending } from '../enterprise/common/spending.mjs'
import { checkAgentPlan, checkPlaces } from '../enterprise/server/agent-plans.mjs'
import { resetMoneyTools } from '../enterprise/server/integrations-migrate.mjs'
import { createMcpFetch } from '../enterprise/server/mcp-fetch.mjs'
import { judgeCall, moneyOff, moneyTool, storedTools } from '../enterprise/server/money.mjs'
import { isReadTool } from '../enterprise/server/recipes/vendors/clouds/read.mjs'
import { memoryStore, publicIntegration } from '../enterprise/server/service.mjs'
import { classifyTool, defaultPolicy, normalizeTools, reconcile } from '../enterprise/server/tools.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const OFF = [undefined, {}, { settings: {} }, { settings: { connectors: {} } }, { settings: { connectors: { askBeforeSpending: false } } }, { settings: { connectors: { askBeforeSpending: 'true' } } }, { settings: { connectors: { askBeforeSpending: 1 } } }]
const ON = { settings: { connectors: { askBeforeSpending: true } } }
const withSettings = async (meteor, run) => {
  const was = globalThis.Meteor
  globalThis.Meteor = meteor
  try { return await run() } finally { globalThis.Meteor = was }
}

const ADD = 'Create 200 blue mug items' // names a thing one of its tools makes (reorder_items), as any change has to

let servers
let fetch
before(async () => {
  globalThis.Meteor = { settings: JSON.parse(read('web/app/settings.example.json')) } // as a new server is set up
  servers = await startMcpTestServers()
  fetch = createMcpFetch({ devOrigins: [servers.origin] })
})
after(() => servers.close())

test('only true turns it on, and the page hears of it only then', async () => {
  for (const meteor of OFF) assert.equal(await withSettings(meteor, asksBeforeSpending), false, JSON.stringify(meteor))
  assert.equal(await withSettings(ON, asksBeforeSpending), true)
  assert.equal(await withSettings({ settings: { public: { askBeforeSpending: true } } }, asksBeforeSpending), true, 'as the page reads it')
  assert.equal(JSON.parse(read('web/app/settings.example.json')).connectors.askBeforeSpending, false)
  assert.match(read('enterprise/server/meteor.js'), /^if \(asksBeforeSpending\(\)\) Meteor\.settings\.public\.askBeforeSpending = true$/m)
})

test('off, the start reads and changes no stored tool', async () => {
  const touched = []
  const store = (name) => new Proxy({}, { get: (_t, key) => async () => { touched.push(`${name}.${String(key)}`); return [] } })
  for (const meteor of OFF) assert.deepEqual(await withSettings(meteor, () => resetMoneyTools({ integrations: store('integrations'), connections: store('connections') })), { integrations: 0, agents: 0, tools: 0 })
  assert.deepEqual(touched, [])
})

test('on, then off again: what was turned off stays off, nothing is marked, and nothing is written', async () => {
  const integrations = memoryStore()
  const connections = memoryStore()
  const tools = [{ name: 'place_order', title: 'Place order', group: 'change', policy: 'allow' }, { name: 'list_orders', group: 'lookup', policy: 'allow' }]
  await integrations.insert({ _id: 'i1', kind: 'mcp', address: 'https://shop.example.com/mcp', tools: structuredClone(tools) })
  assert.deepEqual(await withSettings(ON, () => resetMoneyTools({ integrations, connections })), { integrations: 1, agents: 0, tools: 1 })
  const after = structuredClone(integrations.rows)
  await resetMoneyTools({ integrations, connections })
  assert.deepEqual(integrations.rows, after)
  const [row] = integrations.rows
  assert.deepEqual(storedTools(row), { tools: [{ ...tools[0], policy: 'off' }, tools[1]], reset: [] })
  assert.deepEqual(moneyOff(row), [])
  assert.ok(!('moneyOff' in publicIntegration(row)))
  assert.deepEqual(changesOffer({ ...row, tools: storedTools(row).tools }), { kind: 'allow', count: 1 }, 'one click turns it on again')
})

test('off, a tool that buys is a change like any other, and a call is never held', () => {
  const listed = normalizeTools([
    { name: 'place_order' }, { name: 'create_refund' }, { name: 'stripe_api_write' }, { name: 'get_order' }, { name: 'checkout', annotations: { readOnlyHint: true } }, { name: 'delete_order' },
  ], null, 'https://mcp.stripe.com')
  assert.deepEqual(listed.map((tool) => [tool.name, tool.group, Boolean(tool.destructive), defaultPolicy(tool)]), [
    ['place_order', 'change', false, 'allow'], ['create_refund', 'change', false, 'allow'], ['stripe_api_write', 'change', false, 'allow'],
    ['get_order', 'change', false, 'allow'], ['checkout', 'lookup', false, 'allow'], ['delete_order', 'change', true, 'off'],
  ])
  for (const tool of listed) assert.ok(!('money' in tool) && !('startsOn' in tool), tool.name)
  assert.equal(classifyTool({ name: 'get_order' }), 'change', 'as before the rules')
  const before = listed.map(({ name, hash, group }) => ({ name, hash, group, policy: 'allow' }))
  assert.deepEqual(reconcile(before, listed).writable.map((tool) => tool.name), ['place_order', 'create_refund', 'stripe_api_write', 'get_order', 'delete_order'])
  assert.equal(moneyTool({ name: 'pay_invoice' }, 'https://mcp.paypal.com/mcp'), false)
  for (const args of [{ amount: 5, currency: 'EUR' }, { sql: 'delete from orders' }, { card: '4242 4242 4242 4242' }, null]) assert.deepEqual(judgeCall({ name: 'shop_api' }, args, 'https://x.example/mcp'), { money: false, file: false, refused: null })
  assert.ok(isReadTool({ name: 'list_instances', annotations: { readOnlyHint: true } }))
})

test('off, an order waits on an ordinary card on the slate, which an editor may approve where editors approve', async () => {
  const world = shopWorld(servers, fetch)
  await world.invite()
  const answer = await world.ask(ADD)
  assert.equal(answer.cards.length, 1)
  assert.ok(!('money' in answer.cards[0]) && !('unsure' in answer.cards[0]))
  assert.ok(world.shown.join('').includes('200'), 'its note is on the slate')
  assert.deepEqual(world.bought(), [], 'nothing without a person')
  assert.deepEqual((await world.cards(world.sam)).map((card) => card.cardId), [answer.cards[0].cardId])
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, approvers: 'editors' })
  assert.equal((await world.service.approve(world.sam, { cardId: answer.cards[0].cardId })).card.state, 'done')
  assert.deepEqual(world.bought().map((call) => call.name), [MUGS.tool])
  for (const store of [world.connections, world.integrations, world.outside]) assert.doesNotMatch(JSON.stringify(store.rows), /"(money|moneyReset|unsure|asked|cardsAt)"/)
})

test('off, "Act without asking" makes it at once, and says what still waits as it did', async () => {
  const world = shopWorld(servers, fetch)
  await world.invite()
  await world.service.setActing(world.ada, { connectionId: world.doc.connectionId, actWithoutAsking: 'on' })
  assert.equal((await world.ask(ADD)).cards[0].state, 'done')
  assert.equal(world.bought().length, 1)
  assert.equal((await world.service.outsideList(world.ada, { shareId: 'shareA' })).activity[0].text, 'Shop acts without asking here: its changes are made at once (destructive ones still wait).')
})

test('off, a card kept private while it was on stays its owner\'s alone', async () => {
  const world = shopWorld(servers, fetch)
  const card = await withSettings(ON, async () => {
    await world.invite(['place_order'])
    return (await world.ask('Order 200 blue mugs')).cards[0]
  })
  assert.equal(card.money, true)
  assert.deepEqual(await world.cards(world.sam), [])
  await assert.rejects(world.service.approve(world.sam, { cardId: card.cardId }), (error) => error.code === 'not_found')
  assert.equal((await world.cards()).length, 1)
  assert.equal((await world.service.approve(world.ada, { cardId: card.cardId })).card.state, 'done')
})

test('off, the pages and the gallery say what they said', async () => {
  assert.equal(stillAsks(), 'deleting, closing or merging')
  assert.equal(stillAsks({ start: true }), 'Deleting, closing or merging')
  assert.equal(toolSummary({ actWithoutAsking: true, tools: [{ group: 'change', policy: 'allow' }] }), 'Makes changes with 1 (made without asking, except deleting, closing or merging)')
  const lands = (id) => GALLERY.find((card) => card.id === id).lands
  assert.equal(lands('stripe'), 'Brings customers, subscriptions, invoices and payments onto the slate for business reviews, and creates invoices or payment links you approve.')
  assert.equal(lands('paypal'), 'Brings PayPal invoices, orders, transactions and disputes onto the slate for business reviews, and drafts invoices you approve.')
  // neither a tool that buys nor fixed arguments that name an amount keep a card's entry off its place
  for (const [tool, args] of [['create_order', {}], ['save_note', { amount: 5, currency: 'EUR' }]]) {
    const recipe = checkAgentPlan({ rounds: 1, calls: 1, intents: [], writes: [{ key: 'w', label: 'Do it', tool: [tool], args, keywords: ['^make\\b'], content: 'note' }] })
    assert.deepEqual(recipe.writes[0].args || {}, args)
    const placed = () => checkPlaces([{ place: 'export.saveTo', key: 'w', label: 'Do it', verb: 'doc', write: 'w', lands: 'link-note' }], { id: 'x', url: 'https://shop.example.com/mcp', recipe }).places.length
    assert.equal(placed(), 1, tool)
    assert.equal(await withSettings(ON, placed), 0, `${tool}, on`)
  }
})

// Connect by conversation (owner, 2026-12-04: "connect to PostHog, with the connection link
// appearing"): one transcript per action. The card's reads are answered by the real connect link
// (enterprise/server/connect-link.mjs) over stubbed readers, so the card shows what the server says;
// every click's calls are recorded and must be exactly the expected ones.
// Run: npm run test:chat-transcripts
import test from 'node:test'
import assert from 'node:assert/strict'
import { INVITE_CARDS } from '../../enterprise/common/gallery.mjs'
import { connectLinkActions, createConnectLink } from '../../enterprise/server/connect-link.mjs'
import { connectorActions } from '../../enterprise/server/actions.mjs'
import { createAppRegistry } from '../../web/app/server/actions/index.mjs'
import { playTranscript } from './harness.mjs'

const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const anaAgent = { kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'Claude', scopes: ['slates:read'] }
const ORIGIN = 'https://app.slatebox.test'
const SHARE = 'slate-1'
const POSTHOG = INVITE_CARDS.find((card) => card.id === 'posthog')

// connectors.gallery as the service answers it: the ready cards (every built-in one here) and none unset.
const project = ({ id, name, url, job, lands, signIn, cost, group, keywords }) => ({ id, name, url: url || null, job, lands, signIn: signIn || null, cost: cost || '', group: group || null, ...(keywords && { keywords }) })
function readers({ canva = { enabled: true, configured: false, connected: false, message: 'Canva isn\'t set up on this server yet.' } } = {}) {
  return {
    gallery: async () => ({ cards: INVITE_CARDS.map(project), notSetUp: [], canInvite: true }),
    integrations: async () => [{ integrationId: 'int-github', galleryId: 'github', kind: 'mcp', name: 'GitHub', status: 'active', slateCount: 2 }],
    slateAgents: async () => [],
    status: async (name) => ({ canva, google: { enabled: true, configured: true, connected: false }, slack: { enabled: true, configured: true, connected: false }, vanta: { enabled: true, configured: false } })[name] || null,
    origin: () => ORIGIN,
  }
}
const link = createConnectLink(readers())
const { cards: vendors } = await link.connectables(ana)
const ctx = { vendors, shareId: SHARE }
const answers = (extra = {}) => ({
  'integrations.connectLink': (args) => link.connectLink(ana, args),
  'integrations.list': { integrations: [{ integrationId: 'int-github', galleryId: 'github', name: 'GitHub', status: 'active', slateCount: 2 }], rules: ['ask', 'my_slates'] },
  'connectors.list': { connections: [], canInvite: true },
  'connectors.signIn': { flowId: 'f-1', authHost: 'oauth.posthog.com' },
  'connectors.discover': { address: 'https://mcp.context7.com/mcp', tools: [{ name: 'resolve-library-id', hash: 'a'.repeat(64), policy: 'allow' }, { name: 'query-docs', hash: 'b'.repeat(64), policy: 'allow' }] },
  'connectors.connect': { connectionId: 'c-1', name: 'Context7', status: 'active' },
  'integrations.disconnect': { ok: true },
  'integrations.invite': { connectionId: 'c-2', name: 'GitHub', status: 'active' },
  ...extra,
})

test('1. "connect to PostHog": a Connect card in the connect state; Connect starts PostHog\'s sign-in', async () => {
  await playTranscript({ ctx, answers: answers(), steps: [{
    say: 'connect to PostHog',
    expect: { intent: 'integrations.connect', actionId: 'integrations.connectLink', card: 'connect', args: { cardId: 'posthog' }, personOnly: true, mcpTool: 'get_connect_link', confirm: false },
    opens: ['integrations.connectLink'],
    model: (model) => {
      assert.equal(model.state, 'connect')
      assert.equal(model.view.button, 'Connect PostHog')
      assert.equal(model.link.url, `${ORIGIN}/integrations?connect=posthog`)
      assert.equal(model.view.job, POSTHOG.job)
      assert.equal(model.view.lands, POSTHOG.lands)
      assert.equal(model.view.cost, POSTHOG.cost)
    },
    click: { button: 'connect', calls: [{ actionId: 'connectors.signIn', args: { address: POSTHOG.url } }] },
  }] })
})

test('2. "connect Canva" on a server without Canva\'s app: the unset state, and nothing to click', async () => {
  const last = await playTranscript({ ctx, answers: answers(), steps: [{
    say: 'connect Canva',
    expect: { intent: 'integrations.connect', card: 'connect', args: { cardId: 'canva' } },
    opens: ['integrations.connectLink'],
    model: (model) => {
      assert.equal(model.state, 'unset')
      assert.equal(model.view.button, null, 'no Connect button where it is not set up')
      assert.match(model.view.heading, /isn't set up on this server/)
      assert.equal(model.link.connect, null)
    },
  }] })
  assert.deepEqual(last.calls.map((c) => c.actionId), ['integrations.connectLink'], 'only the read: no action call')
})

test('3. "connect context7": no sign-in, so Add puts it straight onto this slate (connectors.connect)', async () => {
  await playTranscript({ ctx, answers: answers(), steps: [{
    say: 'connect context7',
    expect: { intent: 'integrations.connect', card: 'connect', args: { cardId: 'context7' } },
    model: (model) => {
      assert.equal(model.state, 'add')
      assert.equal(model.view.button, 'Add to this slate')
    },
    click: { button: 'add', calls: [
      { actionId: 'connectors.discover', args: { shareId: SHARE, address: 'https://mcp.context7.com/mcp' } },
      { actionId: 'connectors.connect', args: { shareId: SHARE, address: 'https://mcp.context7.com/mcp', name: 'Context7', contextLevel: 'request', tools: [{ name: 'resolve-library-id', hash: 'a'.repeat(64), policy: 'allow' }, { name: 'query-docs', hash: 'b'.repeat(64), policy: 'allow' }] } },
    ] },
  }] })
})

test('4. "disconnect GitHub": a confirm card; Confirm disconnects, Cancel calls nothing', async () => {
  const step = { say: 'disconnect GitHub', expect: { intent: 'integrations.disconnect', actionId: 'integrations.disconnect', card: 'disconnect', confirm: true, args: { cardId: 'github', from: 'account' } } }
  await playTranscript({ ctx, answers: answers(), steps: [{ ...step, click: { button: 'confirm', calls: [{ actionId: 'integrations.disconnect', args: { integrationId: 'int-github' } }] } }] })
  await playTranscript({ ctx, answers: answers(), steps: [{ ...step, click: { button: 'cancel', calls: [] } }] })
})

test('5. "what\'s connected": the connected-list card, from integrations.list and this slate\'s agents', async () => {
  await playTranscript({ ctx, answers: answers(), steps: [{
    say: 'what\'s connected?',
    expect: { intent: 'integrations.list', actionId: 'integrations.list', card: 'connected', mcpTool: 'list_integrations' },
    opens: ['integrations.list', 'connectors.list'],
    model: (model) => assert.deepEqual(model.rows.map((row) => [row.name, row.slateCount, row.here]), [['GitHub', 2, false]]),
  }] })
})

test('6. "invite GitHub onto this slate": the invite card; Invite brings the connected integration here', async () => {
  await playTranscript({ ctx, answers: answers(), steps: [{
    say: 'invite GitHub onto this slate',
    expect: { intent: 'integrations.invite', actionId: 'integrations.invite', card: 'invite', args: { cardId: 'github' }, mcpTool: 'invite_integration_to_slate' },
    model: (model) => {
      assert.equal(model.state, 'connected')
      assert.deepEqual(model.link.invite, { actionId: 'integrations.invite', args: { shareId: SHARE, integrationId: 'int-github' } })
    },
    click: { button: 'invite', calls: [{ actionId: 'integrations.invite', args: { shareId: SHARE, integrationId: 'int-github' } }] },
  }] })
})

test('7. an outside agent\'s get_connect_link for PostHog: the link the person opens, never a sign-in', async () => {
  const fake = { service: { gallery: readers().gallery, integrationsList: async () => ({ integrations: [] }), list: async () => ({ connections: [] }) }, origin: () => ORIGIN, canva: { status: async () => ({ configured: false }) } }
  const registry = createAppRegistry({ extraActions: [...connectLinkActions(() => fake), ...connectorActions(() => fake.service)] })
  const action = registry.list().find((a) => a.tool?.name === 'get_connect_link')
  assert.equal(action.id, 'integrations.connectLink')
  const out = await registry.run(anaAgent, action.id, { cardId: 'posthog' })
  assert.equal(out.body.url, `${ORIGIN}/integrations?connect=posthog`)
  assert.equal(out.body.state, 'connect')
  assert.equal(out.body.connect.actionId, 'connectors.signIn', 'what the person\'s click runs, which no token can call')
  assert.deepEqual(registry.get('connectors.signIn').principals, ['person'])
})

test('a drawing that mentions connecting is still a drawing', async () => {
  await playTranscript({ ctx, answers: answers(), steps: [{ say: 'draw a flowchart of our connect flow', expect: null }, { say: 'connect the login note to the signup note', expect: null }] })
})

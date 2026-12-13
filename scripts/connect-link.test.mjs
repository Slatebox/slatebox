// integrations.connectLink (get_connect_link) and integrations.connectables: the agent-callable read
// that gives the link a PERSON opens to connect an integration, and the list Ask Slatebox reads vendor
// names from. Its shape, the unset and unknown cases, the native integrations' person-only connect
// actions, and that both are bound into exec (agent principals, an HTTP mount, not NEVER_BOUND)
// while signing in stays person-only.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/connect-link.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { INVITE_CARDS } from '../enterprise/common/gallery.mjs'
import { NATIVE_TARGETS, nativeConnectAddress } from '../enterprise/common/connect-targets.mjs'
import { CONNECT_LINK_OUT, connectLinkActions, createConnectLink } from '../enterprise/server/connect-link.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions, isNeverBound } from '../web/app/server/actions/exec-binding.mjs'

const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }
const agent = { kind: 'agent', userId: 'ana', tokenId: 't1', tokenName: 'Claude', scopes: ['slates:read'] }
const ORIGIN = 'https://app.slatebox.test'
const project = ({ id, name, url, job, lands, signIn, cost, group }) => ({ id, name, url: url || null, job, lands, signIn: signIn || null, cost: cost || '', group: group || null })
const asana = INVITE_CARDS.find((card) => card.id === 'asana')

function rig({ integrations = [], agents = [], status = {} } = {}) {
  const readers = {
    gallery: async () => ({ cards: INVITE_CARDS.filter((card) => card.id !== 'asana').map(project), notSetUp: [{ id: asana.id, name: asana.name, job: asana.job, lands: asana.lands, group: asana.group }], canInvite: true }),
    integrations: async () => integrations,
    slateAgents: async () => agents,
    status: async (name) => status[name] ?? { enabled: true, configured: true, connected: false },
    origin: () => `${ORIGIN}/`,
  }
  return createConnectLink(readers)
}

test('the link\'s shape: state, the Integrations page address, the card\'s words, what the person\'s click runs', async () => {
  const out = await rig().connectLink(ana, { cardId: 'posthog' })
  assert.equal(out.state, 'connect')
  assert.equal(out.url, `${ORIGIN}/integrations?connect=posthog`)
  assert.equal(out.signIn, 'oauth')
  assert.equal(out.needsApp, null)
  assert.deepEqual(Object.keys(out.card).sort(), ['cost', 'id', 'job', 'kind', 'lands', 'name', 'signIn'])
  assert.equal(out.card.name, 'PostHog')
  assert.deepEqual(out.connect, { actionId: 'connectors.signIn', args: { address: 'https://mcp.posthog.com/mcp' } })
  assert.deepEqual(out.consent, { discover: 'integrations.discover', save: 'integrations.connect', address: 'https://mcp.posthog.com/mcp' })
  assert.equal(out.disconnect, null)
  assert.equal(out.invite, null)
  // every key the output schema names, and nothing else
  assert.deepEqual(Object.keys(out).filter((key) => !(key in CONNECT_LINK_OUT.properties)), [])
})

test('connected: its disconnect and, on a slate it is not on yet, its invite', async () => {
  const out = await rig({ integrations: [{ integrationId: 'int-1', galleryId: 'github', kind: 'mcp', status: 'active' }] }).connectLink(ana, { cardId: 'github', shareId: 'slate-1' })
  assert.equal(out.state, 'connected')
  assert.equal(out.connect, null)
  assert.deepEqual(out.disconnect, { actionId: 'integrations.disconnect', args: { integrationId: 'int-1' } })
  assert.deepEqual(out.invite, { actionId: 'integrations.invite', args: { shareId: 'slate-1', integrationId: 'int-1' } })
  const here = await rig({ integrations: [{ integrationId: 'int-1', galleryId: 'github', kind: 'mcp', status: 'active' }], agents: [{ connectionId: 'c-9', galleryId: 'github', name: 'GitHub', status: 'active', mine: true }] }).connectLink(ana, { cardId: 'github', shareId: 'slate-1' })
  // its integration rides along (the agent's own, else the person's row), so a chat removal can hide its menus card
  assert.deepEqual(here.onSlate, { connectionId: 'c-9', name: 'GitHub', integrationId: 'int-1' })
  const own = await rig({ integrations: [{ integrationId: 'int-1', galleryId: 'github', kind: 'mcp', status: 'active' }], agents: [{ connectionId: 'c-9', integrationId: 'int-9', galleryId: 'github', name: 'GitHub', status: 'active', mine: true }] }).connectLink(ana, { cardId: 'github', shareId: 'slate-1' })
  assert.equal(own.onSlate.integrationId, 'int-9')
  assert.equal(here.invite, null, 'already here')
  // signed out at the vendor: connect again, still disconnectable
  const lapsed = await rig({ integrations: [{ integrationId: 'int-1', galleryId: 'github', kind: 'mcp', status: 'needs_sign_in' }] }).connectLink(ana, { cardId: 'github' })
  assert.equal(lapsed.state, 'connect')
  assert.equal(lapsed.connect.actionId, 'connectors.signIn')
  assert.equal(lapsed.disconnect.actionId, 'integrations.disconnect')
})

test('unset: a vendor whose app this server has not registered, and a native one not set up, offer nothing to click', async () => {
  const mcp = await rig().connectLink(ana, { cardId: 'asana' })
  assert.equal(mcp.state, 'unset')
  assert.equal(mcp.needsApp, 'asana')
  assert.equal(mcp.connect, null)
  assert.match(mcp.message, /isn't set up on this server/)
  const canva = await rig({ status: { canva: { enabled: true, configured: false, connected: false, message: 'Canva isn\'t set up on this server yet.' } } }).connectLink(ana, { cardId: 'canva' })
  assert.equal(canva.state, 'unset')
  assert.equal(canva.message, 'Canva isn\'t set up on this server yet.')
  assert.equal(canva.connect, null)
})

test('native integrations: each one\'s own person-only connect and disconnect, from data', async () => {
  const canva = await rig().connectLink(ana, { cardId: 'canva' })
  assert.deepEqual(canva.connect, { actionId: 'canva.connect', args: {} })
  assert.equal(canva.url, `${ORIGIN}/integrations?connect=canva`)
  const drive = await rig({ status: { google: { enabled: true, configured: true, connected: true } }, integrations: [{ integrationId: 'int-g', kind: 'google', status: 'active' }] }).connectLink(ana, { cardId: 'googledrive' })
  assert.equal(drive.state, 'connected')
  assert.deepEqual(drive.disconnect, { actionId: 'integrations.disconnect', args: { integrationId: 'int-g' } })
  const vanta = await rig({ status: { vanta: { enabled: true, configured: true, connected: false, region: 'eu' } } }).connectLink(ana, { cardId: 'vanta' })
  assert.deepEqual(vanta.connect, { actionId: 'vanta.connect', args: { region: 'eu' } })
  const slack = await rig().connectLink(ana, { cardId: 'slack' })
  assert.deepEqual(slack.connect, { actionId: 'slack.connect', args: {} })
  // the Integrations page opens each one's own tile (or its search) for ?connect=<id>
  assert.deepEqual(nativeConnectAddress('canva', 'Canva'), { open: 'canva' })
  assert.deepEqual(nativeConnectAddress('googledrive', 'Google Drive'), { open: 'google' })
  assert.deepEqual(nativeConnectAddress('slack', 'Slack'), { tab: 'browse', q: 'Slack' })
  assert.equal(nativeConnectAddress('posthog', 'PostHog'), null)
  for (const target of Object.values(NATIVE_TARGETS)) assert.match(target.connect, /^[a-z]+\.connect$/)
})

test('no sign-in (Context7): added straight onto the slate, with the tools its server suggests', async () => {
  const out = await rig().connectLink(ana, { cardId: 'context7', shareId: 'slate-1' })
  assert.equal(out.state, 'connect')
  assert.equal(out.signIn, null)
  assert.deepEqual(out.connect, { actionId: 'connectors.connect', args: { shareId: 'slate-1', address: 'https://mcp.context7.com/mcp', name: 'Context7', contextLevel: 'request' } })
})

test('an unknown id is a typed error: 404 unknown_integration, with the id in its details', async () => {
  await assert.rejects(rig().connectLink(ana, { cardId: 'nosuchvendor' }), (error) => error.status === 404 && error.code === 'unknown_integration' && error.details?.cardId === 'nosuchvendor')
})

test('connectables: every gallery card, the native ones and their say words, the unset ones marked, and the place verbs', async () => {
  const { cards, verbs } = await rig().connectables(ana)
  const byId = Object.fromEntries(cards.map((card) => [card.id, card]))
  for (const id of ['posthog', 'github', 'linear', 'context7', 'slack', 'canva', 'googledrive', 'vanta']) assert.ok(byId[id], id)
  assert.equal(byId.asana.ready, false)
  assert.ok(byId.googledrive.say.includes('drive'))
  assert.ok(verbs.includes('import') && verbs.includes('save'))
  assert.equal(new Set(cards.map((card) => card.id)).size, cards.length, 'each once')
})

test('bound into exec, MCP and the API: agent principals, an HTTP mount, the typed tool, never NEVER_BOUND; signing in stays the person\'s', async () => {
  const fake = { service: { gallery: async () => ({ cards: INVITE_CARDS.map(project), notSetUp: [] }), integrationsList: async () => ({ integrations: [] }), list: async () => ({ connections: [] }) }, origin: () => ORIGIN }
  const registry = createAppRegistry({ extraActions: connectLinkActions(() => fake) })
  const action = registry.get('integrations.connectLink')
  assert.deepEqual(action.principals, ['person', 'agent'])
  assert.deepEqual(action.mounts.http, { method: 'GET', path: '/integrations/{cardId}/connect-link', operationId: 'getConnectLink' })
  assert.equal(action.tool.name, 'get_connect_link')
  assert.match(action.tool.description, /they open it, sign in and approve themselves/)
  assert.match(action.description, /never signs in or consents for them/)
  assert.equal(isNeverBound('integrations.connectLink'), false)
  const bound = boundActions(registry).map((a) => a.id)
  assert.ok(bound.includes('integrations.connectLink'))
  assert.ok(bound.includes('integrations.connectables'))
  // an agent token reads it with slates:read
  const out = await registry.run(agent, 'integrations.connectLink', { cardId: 'github' })
  assert.equal(out.body.url, `${ORIGIN}/integrations?connect=github`)
  await assert.rejects(registry.run(agent, 'integrations.connectLink', { cardId: 'Not An Id!' }), (error) => error.status === 400)
  // enterprise-only: the generated client (core actions only) does not list it; unit 6 advertises enterprise actions
  const generated = readFileSync(new URL('../web/app/server/actions/generated/client.json', import.meta.url), 'utf8')
  assert.ok(!generated.includes('integrations.connectLink'))
})

test('the server registers it with the other integrations actions', () => {
  const index = readFileSync(new URL('../enterprise/server/index.js', import.meta.url), 'utf8')
  assert.match(index, /api\.addActions\(connectLinkActions\(/)
})

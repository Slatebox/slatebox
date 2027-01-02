// @Slatebox asked in a comment: an answer that is a question for what only the person knows, or a drawing that was refused, costs
// them what it costs in the chat, nothing. The agent's own server file (server/agents/meteor.js) with the real conversation and the
// real meter; only the model's answer is a stand-in.
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { AGENT_FIELD } from '../web/app/server/metering/agent-allowance.mjs'
import { chargeProviderCall, installMeter } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'

const COST = 20_000, START = 5_000_000
let answers = [], asked = 0, agent = null
const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000 } })
const real = await import('../web/app/server/exec/conversation.mjs?real')
const { teammatePrincipal } = await import('../web/app/server/agents/teammate.mjs?real')
const model = async () => {
  const answer = answers[asked]
  asked += 1
  await chargeProviderCall({ ref: `t-${asked}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: COST })
  return answer ? { toolCall: { name: 'exec', arguments: { intent: 'Draw', ...answer } }, rejected: async () => {} } : { abort: true }
}
const nothing = new Proxy(() => nothing, { get: (_t, key) => (key === 'then' || typeof key === 'symbol' ? undefined : nothing) })
const stand = (...names) => Object.fromEntries(names.map((name) => [name, nothing]))
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/learn/in-flight', {})
meteor.mock('server/actions/mount', stand('deps', 'exec', 'idempotency', 'limiter'))
meteor.mock('server/actions/index', { createAppRegistry: () => world.registry })
meteor.mock('server/exec/meteor', { createMeteorExec: () => world.exec, readSlateByShareId: nothing })
meteor.mock('server/exec/conversation', { ...real })
meteor.mock('server/methods/canvas-conversation', { modelFor: () => model })
meteor.mock('server/methods/creative-slates', stand('resolvePresentationSlate'))
meteor.mock('server/metering/meteor', { canStartAI: async () => true })
meteor.mock('server/tool-boards/meteor', { toolsOf: async () => [] })
meteor.mock('server/agents/teammate', { teammatePrincipal, createTeammate: (deps) => { agent = deps; return { kick() {} } } })
await import('../web/app/server/agents/meteor.js')
const { Meteor } = await import('meteor/meteor')
await Meteor.users.insertAsync({ _id: 'u1', emails: [{ address: 'a@example.com', verified: true }] })
afterEach(() => installMeter(null))
test.after(() => world.close())

const note = (id, text, x) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], text, x, y: 0, width: 200, height: 80 })
const program = (operations) => `const s = await slatebox.slates.get({ shareId: "demo", limit: 1 });
return await slatebox.slates.applyOperations({ shareId: "demo", expectedRevision: s.revision, plan: { message: "Done", operations: ${JSON.stringify(operations)} } });`
const OWN = { ownFacts: 'missing', ownFactsSay: 'Which tickets are yours? Paste them here.' }
const CASES = {
  'a question instead of a drawing': [{ ...OWN, code: '' }],
  'a drawing refused for tickets nobody gave': [{ ...OWN, code: program([note('a', 'PROJ-101 login', 0), note('b', 'PROJ-102 logout', 300)]) }],
}
const settings = (free) => ({ ...structuredClone(DEFAULT_METERING), ownKeys: true, free: { ...DEFAULT_METERING.free, ...free } })
async function comment(given, meter) {
  const w = await meterWorld({ address: '203.0.113.9', ...meter })
  answers = given
  asked = 0
  world.slate('demo').nodes = []
  const text = 'draw a board of the tickets I worked on this week', paid = {}
  const preview = await agent.draft({ userId: 'u1', text, board: structuredClone(world.slate('demo')), paid }, ({ useAI, model: drawing }) =>
    agent.conversation.preview({ principal: real.sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message: text, id: 'A'.repeat(17), useAI, model: drawing }))
  await agent.made(paid)
  return { w, preview, routes: [...w.events.values()].map(({ route }) => route) }
}

for (const [name, given] of Object.entries(CASES)) {
  test(`${name}: a paying person pays nothing for it`, async () => {
    const { w, preview, routes } = await comment(given, { wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, settings: settings({ aiMicrosPerMonth: 0 }) })
    assert.equal(preview.reply, OWN.ownFactsSay, 'they read the question, and no word about a bill behind it')
    assert.deepEqual([START - w.wallet().balanceMicros, w.wallet().heldMicros || 0], [0, 0])
    // (a question alone is asked for a form with marked blanks once more, 2027-01-02: that call is no more theirs to pay than the first)
    assert.deepEqual(routes, given[0].code ? ['absorbed'] : ['absorbed', 'absorbed'])
  })
  test(`${name}: a free request comes back`, async () => {
    const { w } = await comment(given, { person: { included: false, anonymous: false, emailVerified: true }, settings: settings({ proRequiredFrom: 'now' }) })
    assert.equal(w.stores.counters.get(`user:u1:${dayKey(NOW)}`)?.[AGENT_FIELD] ?? 0, 0)
  })
}

test('a drawing that is there is charged as before', async () => {
  const { w, preview, routes } = await comment([{ code: program([note('a', 'Tickets of the week', 0)]) }], { wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, settings: settings({ aiMicrosPerMonth: 0 }) })
  assert.ok(preview.writes.length)
  assert.deepEqual([START - w.wallet().balanceMicros, routes], [21_000, ['balance']])
})

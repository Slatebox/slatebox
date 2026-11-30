// Slatebox Cloud Connect's model relay and the 'connect' meter route (docs/cloud-connect.md §6, §9):
// only "slatebox:<surface>" models, text only, Slatebox's own tools, 2 MB; the team pays (its Business
// pool, else its balance, else refused) with holds taken before and released after; the daily caps;
// the per-server and per-person limits; telemetry with no prompt or answer; and the install's key hook.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CONNECT_PATHS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { checkRelayRequest, TELEMETRY_FIELDS } from '../enterprise/server/connect-hub/relay/models.mjs'
import { createConnectMeter, memoryMeterIo } from '../enterprise/server/connect-hub/meter.mjs'
import { chooseRoute, relayKeyHook, relayPreset, RELAY_PRESET_ID } from '../web/app/server/cloud-connect/relay-provider.mjs'
import { ADMIN, PERSON, cloudWithInstall, pair } from './connect-test-kit.mjs'

const tools = new Set(['emit_board'])
const msg = (content) => ({ model: 'slatebox:workshop', messages: [{ role: 'user', content }] })

test('the relay takes only slatebox:<surface>, text, and Slatebox\'s own tools', () => {
  assert.equal(checkRelayRequest(msg('hi'), { toolNames: tools }).surface, 'workshop')
  for (const model of ['gpt-4o', 'slatebox:anything', 'slatebox:', undefined]) assert.throws(() => checkRelayRequest({ ...msg('hi'), model }, { toolNames: tools }), { code: 'invalid_request' }, String(model))
  assert.throws(() => checkRelayRequest(msg([{ type: 'image_url', image_url: { url: 'https://x' } }]), { toolNames: tools }), /Only text/)
  assert.throws(() => checkRelayRequest(msg([{ type: 'input_audio', input_audio: {} }]), { toolNames: tools }), /Only text/)
  assert.throws(() => checkRelayRequest({ ...msg('hi'), modalities: ['audio'] }, { toolNames: tools }), /does not take "modalities"/)
  assert.throws(() => checkRelayRequest({ ...msg('hi'), tools: [{ type: 'function', function: { name: 'browse_web' } }] }, { toolNames: tools }), /Slatebox's own tools/)
  assert.throws(() => checkRelayRequest({ ...msg('hi'), n: 3 }, { toolNames: tools }), /One answer/)
  const ok = checkRelayRequest({ ...msg([{ type: 'text', text: 'hi' }]), tools: [{ type: 'function', function: { name: 'emit_board' } }], stream: true, user: 'abcdefgh12345678' }, { toolNames: tools })
  assert.equal(ok.subject, 'abcdefgh12345678')
  assert.equal(ok.request.model, undefined, 'Cloud\'s binding sets the model')
  assert.equal(ok.request.user, undefined)
  assert.deepEqual(ok.request.stream_options, { include_usage: true })
})

async function relayReady(t, { models = true } = {}) {
  const { cloud, install, hub } = await cloudWithInstall()
  t.after(() => cloud.close())
  await pair(install, cloud)
  if (models) await install.pairing.setServices(ADMIN, { models: true })
  const keyFor = relayKeyHook({ pairing: () => install.pairing })
  const send = async (body, { raw } = {}) => {
    const key = await keyFor()
    if (key.error) return { status: 0, key }
    const response = await fetch(cloud.origin + CONNECT_PATHS.relayModels, { method: 'POST', headers: { authorization: `Bearer ${key.apiKey}`, 'content-type': 'application/json' }, body: raw ?? JSON.stringify(body) })
    const text = await response.text()
    let json = null
    try {
      json = JSON.parse(text)
    } catch {}
    return { status: response.status, json, text }
  }
  return { cloud, install, hub, send }
}

test('the install\'s key hook: a fresh assertion per request while paired and on; a fallback otherwise', async (t) => {
  const { install, hub, send } = await relayReady(t, { models: false })
  const keyFor = relayKeyHook({ pairing: () => install.pairing })
  assert.deepEqual(await keyFor(), { error: 'Agent models from Slatebox Cloud are off on this server.', fallback: true })
  await install.pairing.setServices(ADMIN, { models: true })
  const [a, b] = [await keyFor(), await keyFor()]
  assert.notEqual(a.apiKey, b.apiKey, 'one assertion per request')
  assert.equal(relayKeyHook({ pairing: () => null })().constructor.name, 'Promise')
  assert.equal((await relayKeyHook({ pairing: () => null })()).fallback, true)
  const preset = relayPreset('https://app.slatebox.com')
  assert.equal(preset.protocol, 'openai-chat')
  assert.equal(preset.baseUrl, 'https://app.slatebox.com/connect/v1/relay')
  assert.ok(preset.models.every((m) => m.model.startsWith('slatebox:') && m.prices === null), 'no prices on a self-hosted page')
  assert.deepEqual(chooseRoute({ relayOn: false, binding: { preset: RELAY_PRESET_ID, fallback: 'own:model' } }), { use: 'fallback', modelId: 'own:model' })
  assert.equal(chooseRoute({ relayOn: false, binding: { preset: RELAY_PRESET_ID } }).use, 'off')
  assert.equal(chooseRoute({ relayOn: true, binding: { preset: RELAY_PRESET_ID } }).use, 'relay')
  // the service off on Cloud: refused there too
  hub.state.settings = { cloudConnect: { ...hub.state.settings.cloudConnect, services: { models: false, listen: true, broker: true } } }
  assert.equal((await send(msg('hi'))).json.error.code, 'service_off')
})

test('the team pays: refused with no pool and no balance; the balance with its margin; the pool first', async (t) => {
  const { install, hub, send } = await relayReady(t)
  const refused = await send(msg('hi'))
  assert.equal(refused.status, 402)
  assert.equal(refused.json.error.code, 'plan_required')
  assert.equal(hub.model.requests.length, 0, 'nothing is sent without a hold')
  // the balance
  const wallet = hub.io.wallets.get('org:teamAcme0000001')
  wallet.balanceMicros = 1_000_000
  const paid = await send({ ...msg('Plan the offsite'), user: 'subjectAbcdefgh1' })
  assert.equal(paid.status, 200)
  assert.equal(paid.json.choices[0].message.content, 'Hello from Cloud')
  assert.equal(hub.model.requests[0].surface, 'workshop')
  assert.equal(wallet.balanceMicros, 1_000_000 - 1650, 'cost 1500 plus the 10% balance margin')
  assert.equal(wallet.heldMicros, 0, 'the hold released')
  const [event] = hub.io.events
  assert.equal(event.route, 'connect')
  assert.equal(event.payerType, 'team')
  assert.equal(event.payerId, 'teamAcme0000001')
  assert.equal(event.installId, install.state.peek().installId)
  assert.equal(event.subject, 'subjectAbcdefgh1')
  assert.equal(event.feature, 'workshop')
  // the Business pool comes first
  hub.setPool({ aiMicrosPerMonth: 100_000 })
  await send(msg('again'))
  assert.equal(wallet.balanceMicros, 1_000_000 - 1650, 'the pool paid this one')
  const month = [...hub.io.counters.values()].find((c) => c._id.startsWith('org:teamAcme0000001:'))
  assert.equal(month.aiMicros, 1500)
  assert.equal(month.heldAiMicros, 0)
  // the month's use for both admin pages
  const usage = await hub.hub.meter.usage(install.state.peek().installId)
  assert.deepEqual({ requests: usage.requests, people: usage.people }, { requests: 2, people: 1 })
})

test('telemetry and logs keep counts, never a prompt or an answer', async (t) => {
  const { hub, send } = await relayReady(t)
  hub.io.wallets.get('org:teamAcme0000001').balanceMicros = 1_000_000
  await send(msg('my secret plan'))
  const [row] = hub.telemetry
  assert.deepEqual(Object.keys(row).sort(), [...TELEMETRY_FIELDS].sort())
  assert.ok(!Object.keys(row).some((k) => /message|content|prompt|completion|choices/i.test(k)))
  assert.equal(row.inputTokens, 120)
  assert.equal(row.status, 'ok')
  const everything = JSON.stringify([hub.telemetry, hub.io.events, hub.routeLog, [...hub.io.counters.values()]])
  assert.ok(!everything.includes('my secret plan'))
  assert.ok(!everything.includes('Hello from Cloud'))
})

test('daily caps: the team\'s ceiling, this server\'s share and Cloud\'s own day', async (t) => {
  const { install, hub, send } = await relayReady(t)
  hub.io.wallets.get('org:teamAcme0000001').balanceMicros = 1_000_000
  hub.state.teamDailyMicros = 3000
  assert.equal((await send(msg('hi'))).json.error.code, 'connect_cap', 'a hold of 5000 does not fit a 3000 ceiling')
  hub.state.teamDailyMicros = 100_000
  await hub.tables.installs.set(install.state.peek().installId, { limits: { sharePercent: 4 } })
  assert.equal((await send(msg('hi'))).json.error.code, 'connect_cap', 'this server\'s 4% share is 4000')
  await hub.tables.installs.set(install.state.peek().installId, { limits: {} })
  hub.state.cloudMicrosPerDay = 4000
  assert.equal((await send(msg('hi'))).json.error.code, 'connect_cap', 'Cloud\'s own day')
  hub.state.cloudMicrosPerDay = undefined
  assert.equal((await send(msg('hi'))).status, 200)
  // every refused hold gave back what it took
  for (const counter of hub.io.counters.values()) assert.equal(counter.heldMicros || 0, 0, counter._id)
})

test('limits: 10 requests a minute per person, 2 MB per request, holds released when the model fails', async (t) => {
  const { hub, send } = await relayReady(t)
  const wallet = hub.io.wallets.get('org:teamAcme0000001')
  wallet.balanceMicros = 1_000_000
  for (let i = 0; i < 10; i += 1) assert.equal((await send({ ...msg('hi'), user: 'subjectPerson0001' })).status, 200)
  const eleventh = await send({ ...msg('hi'), user: 'subjectPerson0001' })
  assert.equal(eleventh.status, 429)
  assert.equal(eleventh.json.error.code, 'rate_limited')
  assert.equal((await send({ ...msg('hi'), user: 'subjectPerson0002' })).status, 200, 'another person still can')
  const big = await send(null, { raw: JSON.stringify(msg('x'.repeat(2 * 1024 * 1024 + 10))) })
  assert.equal(big.status, 413)
  hub.model.fail = true
  const before = wallet.balanceMicros
  assert.equal((await send(msg('hi'))).status, 502)
  assert.equal(wallet.balanceMicros, before, 'nothing charged')
  assert.equal(wallet.heldMicros, 0, 'the hold released')
  assert.equal(hub.telemetry.at(-1).status, 'upstream')
})

test('streaming passes through as it streams', async (t) => {
  const { hub, send } = await relayReady(t)
  hub.io.wallets.get('org:teamAcme0000001').balanceMicros = 1_000_000
  const streamed = await send({ ...msg('hi'), stream: true })
  assert.equal(streamed.status, 200)
  assert.match(streamed.text, /data: \{"choices":\[\{"delta":\{"content":"Hi"\}\}\]\}/)
  assert.match(streamed.text, /data: \[DONE\]/)
  assert.equal(hub.model.requests[0].request.stream, true)
})

test('only the relay may leave the body hash out; every other route needs it', async (t) => {
  const { cloud, install } = await relayReady(t)
  const paired = await install.pairing.current()
  const noHash = paired.identity.mint({ installId: paired.installId, htm: 'GET', htu: cloud.origin + CONNECT_PATHS.status, body: null, audience: cloud.origin })
  assert.equal((await fetch(cloud.origin + CONNECT_PATHS.status, { headers: { authorization: `Bearer ${noHash}` } })).status, 401)
})

test('the meter alone: a hold that fits nowhere takes nothing', async () => {
  const io = memoryMeterIo()
  const meter = createConnectMeter({ io, poolFor: async () => null, policy: async () => ({ cloudMicrosPerDay: 10_000, marginPercent: 0 }) })
  const install = { _id: 'ci_x', limits: {} }
  const held = await meter.hold({ orgId: 'teamX', install, estimateMicros: 100, ceilingMicros: 500 })
  assert.deepEqual(held, { ok: false, code: 'plan_required' })
  for (const counter of io.counters.values()) assert.equal(counter.heldMicros || 0, 0)
  assert.equal(PERSON.length > 0, true)
})

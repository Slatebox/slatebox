// The slate changes in the very moment between the charge of an answer and its showing: they read "The drawing changed" and were
// shown nothing, so it costs them nothing. The real meter; the four methods that show a preview all pass server/exec/held.mjs sealing.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { heldPreviews } from './fakes/held-previews.mjs'
import { AGENT_FIELD } from '../web/app/server/metering/agent-allowance.mjs'
import { chargeProviderCall, installMeter, runAIAction, shownOrFree } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'

const START = 5_000_000
const WHO = {
  'on a balance': { wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, aiMicrosPerMonth: 0 } } },
  'on Pro': { person: { included: true, pro: true, emailVerified: true } },
  'on a free request': { person: { included: false, emailVerified: true }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' } } },
}
let n = 0
const asked = (micros = 20_000) => runAIAction({ feature: 'workshop', allOrNothing: true }, async () => { await chargeProviderCall({ ref: `late-${n += 1}`, provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: micros }); return { writes: [1] } })
const changed = () => Object.assign(new Error('The drawing changed. Preview the request again.'), { error: 'stale', reason: 'The drawing changed. Preview the request again.' })
const { held } = heldPreviews({ orFree: shownOrFree })
const method = held.sealing('waits', async function preview(meanwhile, times = 1) { let made; for (let i = 0; i < times; i += 1) made = await asked(); if (meanwhile) throw changed(); return made })
const call = (...args) => method.apply({ connection: { id: 'c' } }, args)
const used = (w) => { const day = w.stores.counters.get(`user:u1:${dayKey(NOW)}`) ?? {}; return [START - (w.wallet()?.balanceMicros ?? START), w.wallet()?.heldMicros || 0, day.freeMicros || 0, day[AGENT_FIELD] || 0] }
afterEach(() => installMeter(null))

for (const [who, meter] of Object.entries(WHO)) {
  test(`${who}: nothing is paid for an answer nobody was shown, and one that is shown is paid as ever`, async () => {
    const w = await meterWorld({ address: '203.0.113.9', ...meter })
    await assert.rejects(call(true), (error) => { assert.equal(error.error, 'stale'); if (who !== 'on a free request') assert.match(error.reason, /^The drawing changed\. Preview the request again\. .*(?:charged|any of your included agent use)/); return true })
    assert.deepEqual(used(w), [0, 0, 0, 0])
    await assert.rejects(call(true, 2), { error: 'stale' })
    assert.deepEqual(used(w), [0, 0, 0, 0], 'two requests inside it, both back')
    await call(false)
    assert.ok(used(w).some((value) => value > 0))
  })
}

test('what failed inside it is given back once, not twice, and with no meter it is only the method', async () => {
  const w = await meterWorld({ address: '203.0.113.9', ...WHO['on a balance'] })
  await assert.rejects(shownOrFree(async () => { await runAIAction({ feature: 'workshop', allOrNothing: true }, async () => { await chargeProviderCall({ ref: 'failed', provider: 'p', model: 'm', usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 }, costMicros: 20_000 }); throw changed() }) }), { error: 'stale' })
  assert.deepEqual([used(w)[0], w.stores.counters.get(`user:u1:${dayKey(NOW)}`).givenBackMicros], [0, 20_000])
  installMeter(null)
  await assert.rejects(call(true), { error: 'stale' })
  assert.deepEqual((await call(false)).writes, [1])
})

test('every method that shows a preview passes it, with the meter behind it', () => {
  const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(read('exec/held-meteor.js'), /createHeld\(\{[^}]*orFree: shownOrFree/)
  for (const [path, names] of [['methods/canvas-conversation.js', ['canvasConversation.preview', 'canvasConversation.redraw']], ['methods/native-conversation.js', ['nativeCanvas.preview']]]) for (const name of names) assert.match(read(path), new RegExp(`'${name.replace('.', '\\.')}': \\w+\\.sealing\\(KEY, `))
})

// Absorbed spend (fix/meter-absorbed): failed provider attempts Slatebox pays for and charges nobody, bounded by a
// day's ceiling (metering/absorbed.mjs): at it a request makes one attempt only (the real req() checks are in
// ai-binding-fallback.test.mjs), and operators are told at half and at the ceiling, once each a day.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { DEFAULT_ABSORBED, absorbedAlerts, absorbedCapReached, resolveAbsorbed } from '../web/app/server/metering/absorbed.mjs'
import { absorbedCapReached as capNow, chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, resolveMetering } from '../web/app/server/metering/policy.mjs'

const app = new URL('../web/app/', import.meta.url).pathname
const source = (path) => readFileSync(join(app, path), 'utf8')
const QWEN = 'Qwen/Qwen3-235B-A22B-Instruct-2507'

test('the ceiling: $10 a day by default, from the deploy settings, then an administrator\'s; a wrong deploy value stops the start', () => {
  assert.equal(DEFAULT_ABSORBED.dailyMicros, 10_000_000)
  assert.deepEqual(resolveAbsorbed(), { dailyMicros: 10_000_000 })
  assert.deepEqual(resolveAbsorbed({ deploy: { dailyMicros: 5_000_000 } }), { dailyMicros: 5_000_000 })
  assert.deepEqual(resolveAbsorbed({ deploy: { dailyMicros: 5_000_000 }, stored: { dailyMicros: 2_000_000 } }), { dailyMicros: 2_000_000 })
  assert.deepEqual(resolveAbsorbed({ stored: { dailyMicros: 'lots' } }), { dailyMicros: 10_000_000 }, 'a wrong stored value is left out')
  assert.throws(() => resolveAbsorbed({ deploy: { dailyMicros: -1 } }), /metering\.absorbed\.dailyMicros/)
  assert.deepEqual(resolveMetering({ deploy: { absorbed: { dailyMicros: 3_000_000 } } }).absorbed, { dailyMicros: 3_000_000 })
  assert.deepEqual(resolveMetering({}).absorbed, { dailyMicros: 10_000_000 })
  assert.equal(absorbedCapReached({ absorbedMicros: 9_999_999, dailyMicros: 10_000_000 }), false)
  assert.equal(absorbedCapReached({ absorbedMicros: 10_000_000, dailyMicros: 10_000_000 }), true)
  assert.equal(absorbedCapReached({ absorbedMicros: 0, dailyMicros: 0 }), true, '0: one attempt always')
})

test('the meter reads today\'s absorbed spend: under the ceiling nothing changes, at it the request makes one attempt', async () => {
  const settings = { ...structuredClone(DEFAULT_METERING), absorbed: { dailyMicros: 50_000 } }
  const w = await meterWorld({ settings })
  const total = () => w.stores.counters.get(`global:${dayKey(NOW)}`).absorbedMicros
  // one person's fill a tenth of it at most, however many there are (the lead's ruling, 2026-12-28)
  await runAIAction({ feature: 'workshop' }, async () => {
    assert.equal(await capNow(), false)
    for (let i = 0; i < 12; i += 1) await chargeProviderCall({ ref: `a${i}`, model: QWEN, usage: null, absorbed: true })
    assert.deepEqual([await capNow(), total()], [false, 5_000], 'twelve of 5,000, one counted')
  })
  for (let i = 1; i < 10; i += 1) {
    assert.equal(await capNow(), false, `${total()} of 50,000`)
    await runAIAction({ feature: 'workshop', userId: `p${i}` }, () => chargeProviderCall({ ref: `b${i}`, model: QWEN, usage: null, absorbed: true }))
  }
  assert.deepEqual([await capNow(), total()], [true, 50_000], 'ten people reach it')
  // with no meter (self-host, dev) there is no ceiling to reach
  installMeter(null)
  assert.equal(await capNow(), false)
})

test('alerts: once each a day at 50% and at 100% of the ceiling, never below half', async () => {
  const keys = new Set()
  const once = async (key) => (keys.has(key) ? false : (keys.add(key), true))
  const sent = []
  const send = async (text) => { sent.push(text) }
  const at = (absorbedMicros, day = '2026-12-03') => absorbedAlerts({ absorbedMicros, dailyMicros: 10_000_000, day, once, send })
  assert.deepEqual(await at(4_999_999), [])
  assert.equal((await at(5_000_000)).length, 1)
  assert.match(sent[0], /\$5\.00 today, 50% of the absorbed ceiling \(\$10\.00\)/)
  assert.deepEqual(await at(7_000_000), [], 'half is told once')
  assert.equal((await at(10_000_000)).length, 1)
  assert.match(sent[1], /reached today's absorbed ceiling \(\$10\.00\).*one attempt/)
  assert.deepEqual(await at(12_000_000), [], 'the ceiling is told once')
  assert.equal(sent.length, 2)
  // the next day starts again; jumping straight past the ceiling tells both
  assert.equal((await at(11_000_000, '2026-12-04')).length, 2)
  assert.deepEqual(await absorbedAlerts({ absorbedMicros: 1, dailyMicros: 0, day: 'x', once, send }), [], 'no ceiling, no alerts')
})

test('the server: absorbed spend runs the existing alert check, and the ceiling is read before each retry, hedge and fallback', () => {
  const meteor = source('server/metering/meteor.js')
  assert.match(meteor, /spentOn === 'free' \|\| spentOn === 'allowance' \|\| spentOn === 'plan' \|\| spentOn === 'absorbed'\) checkAlerts\(now\)/)
  const check = meteor.slice(meteor.indexOf('export async function checkAlerts'))
  assert.ok(check.indexOf('absorbedAlerts(') > 0 && check.indexOf('absorbedAlerts(') < check.indexOf('globalTotals('))
  const req = source('server/methods/ai/req.js')
  assert.equal((req.match(/absorbedCapReached\(\)/g) || []).length, 7, 'thrown retry, the flat schema after a failure, error-body retry, hedge, before the request, own fallback, default fallback')
  assert.match(req, /if \(await absorbedCapReached\(\)\) \{\n\s+return requestFromProvider\(\{ \.\.\.requested, route, \.\.\.\(ownFallback\(route\) && \{ routeRole: 'primary' \}\), infraRetries: 0 \}\)/)
})

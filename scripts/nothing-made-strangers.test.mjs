// What strangers' failures do to somebody who has done nothing: nothing (the lead's ruling, 2026-12-28, on money-reader-2's trials).
// While the image service is out, or people's infographics fail all day, everybody else's requests are still tried again after an
// error, and one that makes nothing still costs them nothing. The real meter; only the models and the image service are stand-ins.
import assert from 'node:assert/strict'
import test, { afterEach } from 'node:test'
import { meterWorld } from './fixtures/meter-world.mjs'
import { absorbedCapReached, chargeMade, chargeProviderCall, installMeter, mayTryAgain, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { LINE_SHARE } from '../web/app/server/metering/absorbed.mjs'
import { KEEP_MS } from '../web/app/server/infographics/kept.mjs'
import { FIXED_PRICES } from '../web/app/server/metering/prices.mjs'
import { ImageConnectionError } from '../web/app/server/methods/ai/image-connection.mjs'

const START = Date.UTC(2026, 10, 19, 0, 1), DAY = dayKey(START), RICH = 90_000_000, LINE = 10_000_000
const settings = structuredClone(DEFAULT_METERING)
const { warn, error: loud } = console
afterEach(() => { installMeter(null); Object.assign(console, { warn, error: loud }) })

async function world() {
  Object.assign(console, { warn() {}, error() {} })
  const at = { now: START }
  const w = await meterWorld({ person: { included: false }, settings, address: '203.0.113.9', clock: () => at.now, madeCheck: async () => false })
  let n = 0
  const rich = (id) => { if (!w.stores.wallets.has(`user:${id}`)) w.stores.wallets.set(`user:${id}`, { balanceMicros: RICH, refundableMicros: 0 })
    // (their free requests of today are used up, so it is the balance that pays)
    const today = `user:${id}:${dayKey(at.now)}`
    w.stores.counters.set(today, { ...w.stores.counters.get(today), [AGENT_FIELD]: DEFAULT_AGENT_ALLOWANCE.memberPerDay }) }
  const pay = (costMicros) => chargeProviderCall({ ref: `x${n += 1}`, provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros })
  const as = (userId, opts, fn) => { rich(userId); return runAIAction({ kind: 'ai', userId, estimateMicros: 25_000, ceilingMicros: 150_000, ...opts }, fn) }
  return {
    at, as, pay,
    row: (key) => w.stores.counters.get(key) || {},
    off: (id) => RICH - (w.stores.wallets.get(`user:${id}`)?.balanceMicros ?? RICH),
    infographic: (id) => as(id, { feature: 'infographic', estimateMicros: 280_000, ceilingMicros: 450_000, fitsHold: true, whenMade: { keepMs: KEEP_MS, what: `t${n += 1}` } }, async () => { await pay(290_000); throw new Error('unusable') }),
    picture: (id, error) => as(id, { feature: 'image-generation', kind: 'imageGeneration', apart: true, whenMade: { keepMs: 300_000 } },
      () => chargeMade({ ref: `i${n += 1}`, kind: 'imageGeneration', costMicros: FIXED_PRICES.imageGeneration, model: 'm' }, async () => { throw new ImageConnectionError('No picture.', error) })),
  }
}
async function somebodyElse(c) {
  assert.equal(await absorbedCapReached(), false, 'requests are still tried again')
  assert.equal(await c.as('d', { feature: 'generation' }, () => mayTryAgain()), true, 'and a drawing asks once more by itself')
  await assert.rejects(c.as('d', { feature: 'workshop', allOrNothing: true }, async () => { await c.pay(90_000); throw new Error('nothing') }))
  assert.equal(c.off('d'), 0, 'what made nothing costs them nothing')
  assert.ok((c.row(`global:${DAY}`).absorbedMicros || 0) <= LINE * LINE_SHARE * 2, `${c.row(`global:${DAY}`).absorbedMicros}`)
}

test('ten people\'s infographics fail until each has had $2 of them', async () => {
  const c = await world()
  let failed = 0
  for (let p = 0; p < 10; p += 1) for (let i = 0; i < 40; i += 1) {
    const said = await c.infographic(`a${p}`).then(() => null, (error) => error.message)
    if (said === 'unusable') failed += 1
    else if (/few minutes/.test(said)) c.at.now += 601_000
    else break
  }
  assert.ok(failed >= 50, `${failed}`)
  for (let p = 0; p < 10; p += 1) assert.equal(c.off(`a${p}`), 0)
  await somebodyElse(c)
})

for (const [how, error, counts] of [['is out (HTTP 503)', { outage: true, billed: false }, 0], ['refuses them (HTTP 400)', { refused: true, billed: false }, 0], ['is not reached, so nobody knows what it bills', { outage: true }, 1]]) {
  test(`one person asks for a picture 400 times while the image service ${how}`, async () => {
    const c = await world()
    let tries = 0
    for (let i = 0; i < 400; i += 1) {
      const said = await c.picture('a', error).then(() => null, (failed) => failed.message)
      if (said === 'No picture.') tries += 1
      else c.at.now += 601_000
    }
    assert.ok(tries >= 200, `${tries}`)
    assert.equal(c.off('a'), 0)
    const { picturesUnmadeMicros = 0, unmadeMicros = 0, absorbedMicros = 0 } = c.row(`global:${DAY}`)
    assert.deepEqual([picturesUnmadeMicros + unmadeMicros > 0, absorbedMicros], [Boolean(counts), 0], 'what nobody bills Slatebox for counts nowhere')
    await somebodyElse(c)
  })
}

test('a hundred people\'s other requests fail, from ten addresses of ten', async () => {
  const c = await world()
  for (let p = 0; p < 100; p += 1) await assert.rejects(c.as(`b${p}`, { feature: 'workshop', allOrNothing: true }, async () => { await c.pay(5_000); throw new Error('nothing') }))
  for (let p = 0; p < 100; p += 1) assert.equal(c.off(`b${p}`), 0)
  await somebodyElse(c)
})

// free use: a picture nobody got takes nothing of the person's own day, so it has a stop of its own (unmade-limit.mjs freePicturesMicros), or a few people could use up
// what everybody shares that day (money-reader-2, 2026-12-28)
const PIC = 80_000
async function free(person = { included: false, pro: false, emailVerified: true }, nothingMade = {}, agentAllowance = {}, wallet = null) {
  Object.assign(console, { warn() {}, error() {} })
  const at = { now: START, address: '203.0.113.9' }
  const w = await meterWorld({ person, wallet, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, nothingMade: { ...DEFAULT_METERING.nothingMade, ...nothingMade }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, ...agentAllowance } }, clock: () => at.now, madeCheck: async () => false })
  let n = 0
  const hero = (id, made) => runAIAction({ feature: 'infographic-hero', kind: 'ai', userId: id, address: at.address, estimateMicros: PIC, ceilingMicros: PIC, whenMade: { keepMs: 300_000 } },
    // charged as its door does (infographics/meteor.js makePictureWith)
    async (action) => { await chargeProviderCall({ ref: `h${n += 1}`, provider: 'images', model: 'm', ...(!made && { absorbed: false, unmade: false, refused: true }) }); if (!made) throw new ImageConnectionError('No picture.', { made: true, refused: true }); await action.bill.settle(true); return 'made' })
  const blurred = (id) => hero(id, false).then(() => 'made', (error) => error.message)
  return {
    at, wallet: () => w.wallet(), row: (key) => w.stores.counters.get(key) || {}, good: (id) => hero(id, true), blurred,
    /** Asks all day, as soon as each wait is over. → how many were tried, and the last words */
    async allDay(id) {
      let tries = 0, said = ''
      for (let i = 0; i < 400 && dayKey(at.now) === DAY; i += 1) {
        said = await blurred(id)
        if (said === 'No picture.') tries += 1
        else if (/minutes?\./.test(said)) at.now += 601_000
        else break
      }
      return { tries, said }
    },
  }
}
const PAUSED = 'Pictures didn\'t work out several times today, so new ones are paused until tomorrow. You weren\'t charged for them.'
const NETWORK_PAUSED = 'Several pictures from your network didn\'t work out today, so new free ones are paused until tomorrow. You weren\'t charged for them.'

test('free use: twelve hours and more of one person\'s blurred pictures stop before $0.60, nothing of it shows as used, and somebody else is served', async () => {
  const c = await free()
  const { tries, said } = await c.allDay('a')
  assert.equal(said, PAUSED)
  assert.deepEqual([tries, c.row(`global:${DAY}`).agentMicros, c.row(`user:a:unmade:${DAY}`).lostMicros], [7, 7 * PIC, 7 * PIC], 'the shared day knows all of it')
  const day = c.row(`user:a:${DAY}`)
  assert.deepEqual([day.agentMicros || 0, day.allowance_agent || 0, day.agentHeldMicros || 0], [0, 0, 0])
  // only new pictures stop: the rest of their free day is theirs
  assert.equal(await runAIAction({ feature: 'workshop', userId: 'a', address: c.at.address, estimateMicros: 3000, allOrNothing: true }, async () => 'made'), 'made')
  assert.equal(await c.good('b'), 'made', 'somebody else at the same address')
  c.at.now = START + 24 * 3_600_000
  assert.equal(await c.good('a'), 'made', 'the next day')
})

test('free use: many blurred pictures at one moment cost no more, and nothing stays held', async () => {
  // (their own day has room for all of them here, or it alone would let only a few run at once: the stop holds by itself)
  const c = await free(undefined, {}, { memberPerDay: 1000, personMicrosPerDay: 100_000_000 })
  for (let i = 0; i < 5; i += 1) assert.equal(await c.blurred('a'), 'No picture.')
  const said = await Promise.all(Array.from({ length: 40 }, () => c.blurred('a')))
  assert.ok(said.filter((words) => words === 'No picture.').length <= 2, JSON.stringify(said))
  const row = c.row(`user:a:unmade:${DAY}`)
  assert.ok(row.lostMicros > 0 && row.lostMicros <= 600_000, `${row.lostMicros}`)
  assert.equal(row.lostHeldMicros || 0, 0)
  // and forty people of one network, one each
  const all = await free()
  const told = await Promise.all(Array.from({ length: 40 }, (_, i) => all.blurred(`m${i}`)))
  const place = all.row(`address:unmade:203.0.113.9:${DAY}`)
  assert.ok(told.filter((words) => words === 'No picture.').length <= 25 && place.lostMicros > 0 && place.lostMicros <= 2_000_000, `${place.lostMicros} ${JSON.stringify(told)}`)
  assert.equal(place.lostHeldMicros || 0, 0)
})

test('free use: a picture that is made never brings the stop nearer', async () => {
  const c = await free()
  for (let i = 0; i < 4; i += 1) assert.equal(await c.good('a'), 'made')
  const row = c.row(`user:a:unmade:${DAY}`)
  assert.deepEqual([row.lostMicros || 0, row.lostHeldMicros || 0], [0, 0])
})

test('free use: a network address together stops before $2, for members and for guests, and nobody elsewhere is stopped', async () => {
  for (const person of [undefined, { anonymous: true, emailVerified: false, included: false, pro: false }]) {
    const c = await free(person)
    let tries = 0, last = ''
    for (let g = 0; g < 6; g += 1) { const { tries: more, said } = await c.allDay(`g${g}`); tries += more; last = said; c.at.now = START }
    assert.deepEqual([tries, last], [25, NETWORK_PAUSED])
    c.at.address = '198.51.100.7'
    assert.equal(await c.good('h'), 'made', 'somebody somewhere else')
  }
})

// (the free agent requests come first for them as well, so the stop is met on the way: money-reader-2, 2026-12-28)
test('free pictures are paused for a whole school: somebody there with a balance goes on with it, and so does one whose own are paused', async () => {
  const rich = { balanceMicros: RICH, refundableMicros: RICH, firstTopUpAt: START - 90 * 86_400_000 }
  for (const whose of ['strangers', 'their own']) {
    const c = await free(undefined, {}, {}, rich)
    if (whose === 'strangers') for (let g = 0; g < 6; g += 1) { await c.allDay(`g${g}`); c.at.now = START }
    else for (let i = 0; i < 7; i += 1) { if (i === 6) c.at.now += 601_000; assert.equal(await c.blurred('u1'), 'No picture.') }
    c.at.now += 601_000
    assert.equal(c.wallet().balanceMicros, RICH, whose)
    const lost = c.row(`user:u1:unmade:${DAY}`).lostMicros || 0
    assert.equal(await c.blurred('u1'), 'No picture.', whose)
    assert.deepEqual([c.wallet().balanceMicros, c.wallet().heldMicros || 0], [RICH, 0], `${whose}: nothing is charged for nothing`)
    c.at.now += 601_000
    assert.equal(await c.good('u1'), 'made', whose)
    assert.ok(c.wallet().balanceMicros < RICH, `${whose}: their balance pays`)
    assert.equal(c.row(`user:u1:unmade:${DAY}`).lostMicros || 0, lost, `${whose}: and nothing more counts there`)
    // who has nothing else that pays reads why
    if (whose === 'strangers') assert.equal(await c.blurred('g9'), NETWORK_PAUSED)
  }
})

test('the pause of free pictures holds nobody who pays, and both its numbers are the server\'s to set', async () => {
  const c = await world()
  let tries = 0
  for (let i = 0; i < 12; i += 1) {
    const said = await c.picture('a', { made: true, refused: true }).then(() => null, (failed) => failed.message)
    if (said === 'No picture.') tries += 1
    else { assert.match(said, /minutes?\.$/); c.at.now += 601_000 }
  }
  assert.ok(tries >= 9)
  assert.equal(c.row(`user:a:unmade:${DAY}`).lostMicros || 0, 0)
  const set = await free(undefined, { freePicturesMicros: 2 * PIC })
  assert.deepEqual(await set.allDay('a'), { tries: 2, said: PAUSED })
})

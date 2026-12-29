// Today's free agent requests are used up, and the person or their team has a balance: whatever is asked for inside a running
// request (an infographic, its picture, a picture by hand, a search, a presentation, a design, a drawing, a board) is paid from
// that balance, never from free use. The free allowance is on here, as on Slatebox Cloud. The real meter over an in-memory store.
// Run with: node --test scripts/used-up-pays.test.mjs
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { chargeMade, chargeProviderCall, currentAIAction, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { CANVAS_ASK_METER } from '../web/app/server/metering/canvas-ask.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'

afterEach(() => installMeter(null))
const PER_DAY = DEFAULT_AGENT_ALLOWANCE.memberPerDay, DAY = `user:u1:${dayKey(NOW)}`, START = 5_000_000, COST = 1_000
const whenMade = { keepMs: 5 * 60_000 }
// as each part of the app asks for it
const INSIDE = {
  'an infographic': { feature: 'infographic', kind: 'ai', estimateMicros: 45_000, whenMade },
  'an infographic priced whole': { feature: 'infographic', kind: 'ai', estimateMicros: 60_000, ceilingMicros: 420_000, fitsHold: true, whenMade },
  'the picture of an infographic': { feature: 'infographic-hero', kind: 'ai', estimateMicros: 80_000, whenMade },
  'a picture by hand': { feature: 'image-generation', kind: 'imageGeneration', estimateMicros: 80_000, apart: true, whenMade },
  'a picture search': { feature: 'image-search', kind: 'imageSearch', estimateMicros: 5_000 },
  'a presentation': { feature: 'presentation', estimateMicros: 20_000, allOrNothing: true },
  'a design page': { feature: 'design', kind: 'ai', estimateMicros: 20_000, ceilingMicros: 40_000 },
  'a design page at a dear price': { feature: 'design', kind: 'ai', estimateMicros: 20_000, ceilingMicros: 400_000 },
  'a drawing': { feature: 'shape', kind: 'ai', estimateMicros: 20_000, allOrNothing: true },
  'a board': { feature: 'workshop', allOrNothing: true },
}
const wallet = (balanceMicros = START) => ({ balanceMicros, refundableMicros: balanceMicros, firstTopUpAt: NOW - 90 * 86_400_000 })
const WHO = { 'their own balance': (money) => ({ wallet: wallet(money) }), 'their team\'s': (money) => ({ team: wallet(money) }) }

let refs = 0
const pay = () => chargeProviderCall({ ref: `u${refs += 1}`, provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros: COST })
async function world(payer, day, { person = {}, settings = {} } = {}) {
  const w = await meterWorld({ person: { included: false, ...person }, address: '203.0.113.9', ...payer,
    settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE }, ...settings } })
  w.stores.counters.set(DAY, { ...day })
  w.left = () => (w.stores.wallets.get('org:t1') ?? w.stores.wallets.get('user:u1'))
  w.day = () => w.stores.counters.get(DAY)
  return w
}
/** An ask in Ask Slatebox, and in it what `opts` asks for. → the routes of both, or the inner one's refusal */
async function ask(w, opts) {
  const out = {}
  await runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async (outer) => {
    out.outer = outer.route
    await pay()
    try {
      await runAIAction({ ...opts, userId: 'u1' }, async () => {
        const running = currentAIAction()
        out.inner = running.route
        if (/image/i.test(opts.kind ?? '')) await chargeMade({ ref: `u${refs += 1}`, kind: opts.kind, costMicros: COST }, async () => 'a picture')
        else await pay()
        out.bill = running.bill
        return 'made'
      })
    } catch (error) { out.refused = error }
  })
  if (out.bill) await w.bills.settle(out.bill.id, true)
  return out
}

for (const [whose, payer] of Object.entries(WHO)) for (const [what, opts] of Object.entries(INSIDE)) {
  test(`${what} inside an ask, free requests used up: ${whose} pays, and free use is not touched`, async () => {
    const w = await world(payer(), { [AGENT_FIELD]: PER_DAY })
    const out = await ask(w, opts)
    assert.deepEqual([out.outer, out.inner, out.refused], ['balance', 'balance', undefined])
    assert.deepEqual([...w.events.values()].map(({ route }) => route), ['balance', 'balance'])
    assert.ok(START - w.left().balanceMicros >= 2 * COST, `${START - w.left().balanceMicros}`)
    assert.deepEqual([w.day()[AGENT_FIELD], w.day().agentMicros || 0, w.day().agentHeldMicros || 0, w.left().heldMicros || 0], [PER_DAY, 0, 0, 0])
  })
}

for (const [whose, payer] of Object.entries(WHO)) {
  test(`${whose} is too small: refused with what to do, nothing taken, and free use is no way round it`, async () => {
    // too little for the ask itself
    let w = await world(payer(500), { [AGENT_FIELD]: PER_DAY })
    await assert.rejects(runAIAction({ ...CANVAS_ASK_METER, userId: 'u1' }, async () => assert.fail('it ran')), (error) => { assert.match(error.reason ?? error.message, /^You've used today's 15 free agent requests\. .*Your balance is too low for this request\.$/); return true })
    assert.deepEqual([w.left().balanceMicros, w.left().heldMicros || 0, w.day()[AGENT_FIELD], w.day().agentMicros || 0], [500, 0, PER_DAY, 0])
    // enough for the ask, too little for the infographic in it
    w = await world(payer(60_000), { [AGENT_FIELD]: PER_DAY })
    const out = await ask(w, { ...INSIDE['an infographic priced whole'], estimateMicros: 200_000 })
    assert.equal(out.outer, 'balance')
    assert.equal(out.inner, undefined, 'it did not run')
    assert.match(out.refused.reason ?? out.refused.message, /Your balance is too low for this request\.$/)
    assert.deepEqual([...w.events.values()].map(({ route }) => route), ['balance'], 'the ask alone')
    assert.deepEqual([w.left().heldMicros || 0, w.day()[AGENT_FIELD], w.day().agentMicros || 0], [0, PER_DAY, 0])
  })
}

test('free requests are left, but today\'s free money is gone: the balance pays for both', async () => {
  const w = await world(WHO['their own balance'](), { [AGENT_FIELD]: 2, agentMicros: DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay })
  const out = await ask(w, INSIDE['an infographic'])
  assert.deepEqual([out.outer, out.inner], ['balance', 'balance'])
  assert.deepEqual([w.day()[AGENT_FIELD], w.day().agentMicros], [2, DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay])
})

test('the ask takes the last free request: what is made in it is part of that one, as before', async () => {
  const w = await world(WHO['their own balance'](), { [AGENT_FIELD]: PER_DAY - 1 })
  const out = await ask(w, INSIDE['an infographic'])
  assert.deepEqual([out.outer, out.inner], ['allowance', 'allowance'])
  assert.deepEqual([w.day()[AGENT_FIELD], w.left().balanceMicros], [PER_DAY, START])
})

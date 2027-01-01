// No picture, no charge (owner, 2026-12-28), at every door that asks an image service: a picture for a note by hand, a presentation's
// pictures and an infographic's (from its picker, the chat or an agent from outside: one action). Through the server's own code and
// the real meter; only the image service, the store and the model's connection are stand-ins. The money is set aside before
// anything is sent, and charged once the picture is stored; a refusal, an outage, a service that never answers, an empty answer and
// a picture nobody could store cost the person nothing. What they cost Slatebox stays on its own total.
// Drawings, designs and the agent's notes ask no image service: their pictures are drawn by the agent (nothing-made.test.mjs) or found.
import './fixtures/before-google-ends.mjs'
import { meteor } from './meteor-stubs.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import test, { afterEach, beforeEach } from 'node:test'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { absorbedCapReached, chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { FIXED_PRICES } from '../web/app/server/metering/prices.mjs'
import { givenBackMost } from '../web/app/server/metering/nothing-made.mjs'

const START = 5_000_000, PRICE = FIXED_PRICES.imageGeneration
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
let at = NOW, w = null, chosen = null, service = null, storing = null, sent = [], stored = [], set = [], searching = 0, google = null, searches = 0

const stand = (key, given = {}) => {
  const file = ['', '.js', '.mjs'].map((ext) => new URL(`../web/app/${key}${ext}`, import.meta.url)).find((url) => /\.m?js$/.test(url.pathname) && existsSync(url))
  const source = readFileSync(file, 'utf8')
  const names = [...source.matchAll(/^export (?:async )?(?:function\*?|const|let|class) (\w+)/gm)].map((m) => m[1])
  for (const m of source.matchAll(/^export \{([^}]*)\}/gm)) names.push(...m[1].split(',').map((n) => n.trim().split(/\s+as\s+/).pop()).filter(Boolean))
  meteor.mock(key.replace(/\/index\.m?js$/, ''), { ...Object.fromEntries(names.map((name) => [name, () => null])), ...given })
}
const ask = async (url, init) => {
  if (String(url).includes('customsearch')) { searching = w.wallet()?.heldMicros || 0; searches += 1; return json(google(searches)) }
  // (what is set aside as the request goes out)
  set.push(w.wallet()?.heldMicros || 0)
  sent.push(JSON.parse(init.body))
  return service(init, sent.length)
}
meteor.mock('node-fetch', { default: ask })
stand('server/methods/ai/ai-settings', { resolveRequestConnection: async () => chosen, auxCredential: async (kind) => (kind === 'google-cse' ? google && { apiKey: 'k', model: 'm' } : { apiKey: 'k' }), guardedFetch: () => ask, surfaceOffFor: async () => null })
stand('server/metering/meteor', { bills: new Proxy({}, { get: (_target, name) => (...args) => w.bills[name](...args) }), meterSettings: async () => structuredClone(DEFAULT_METERING), meterOn: () => true })
stand('server/ai-control/index.mjs', { snapshotHolder: { current: () => null } })
stand('server/agent-policy/images.mjs', { imagePolicyRefusal: async () => null })
stand('server/classroom/outside-search-meteor.js', { agentPicturesRefusal: async () => null, refuseOutsideSearch: async () => {}, agentMakingRefusal: async () => null })
// Google's picture search (server/methods/images.js, its own code): on where a test says what it finds
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
stand('server/pictures/meteor')
stand('server/common/fileStore', { storedFileBase: () => 'https://files.test', storeFile: async (file) => storing(file) })
stand('server/common/photo-clean.mjs', { cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 512, height: 512 }) })
stand('server/slate-save')
// (whose team pays is slate-team-pays.test.mjs)
stand('server/teams/opens-meteor.js', { workOnOpened: (_user, _shareId, fn) => fn() })

const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
await import('../web/app/server/methods/stabilityai.js')
const { deckPictures } = await import('../web/app/server/methods/presentations.js')
const { createInfographicsService } = await import('../web/app/server/infographics/meteor.js')
const { Meteor } = await import('meteor/meteor')
const { askImageService } = await import('../web/app/server/methods/ai/image-service.mjs')
const { whyNoPicture } = await import('../web/app/server/methods/ai/image-connection.mjs')
await Meteor.users.insertAsync({ _id: 'u1', emails: [{ address: 'a@example.com', verified: true }] })
const infographics = createInfographicsService({ storePicture: ({ bytes, ...file }) => storing({ body: bytes, ...file }).then((url) => ({ url, key: 'k' })) })

const { log, warn, error: loud, info } = console
beforeEach(async () => {
  Object.assign(console, { log() {}, warn() {}, error() {}, info() {} })
  await fresh()
})
const fresh = async (options = {}) => {
  at = NOW
  searching = 0; searches = 0; google = null
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  w = await meterWorld({ settings, clock: () => at, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, ...options })
  chosen = null; sent = []; stored = []; set = []
  storing = async (file) => { stored.push(file); return `https://files.test/${stored.length}.png` }
}
afterEach(() => { installMeter(null); Object.assign(console, { log, warn, error: loud, info }) })

const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
const OPERATORS = { connection: { type: 'openai', baseUrl: 'https://images.test/v1', model: 'image-x', name: 'Pictures' }, provider: 'p', scope: 'server', rules: {} }
// the built-in image service, and a connection the operator chose
const VIA = {
  'the built-in service': { chosen: null, good: () => json({ artifacts: [{ base64: PNG.toString('base64'), finishReason: 'SUCCESS' }] }), refused: () => json({ message: 'Invalid prompts detected', name: 'invalid_prompts' }, 400), empty: () => json({ artifacts: [] }),
    // it answers with a blurred picture, and says that this is what it did
    blurred: () => json({ artifacts: [{ base64: PNG.toString('base64'), finishReason: 'CONTENT_FILTERED' }] }), nonsense: () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <') } }) },
  'a connection of the operator\'s': { chosen: OPERATORS, good: () => json({ data: [{ b64_json: PNG.toString('base64') }] }), refused: () => json({ error: { message: 'no' } }, 400), empty: () => json({ data: [] }), nonsense: () => ({ ok: false, status: 502, json: async () => { throw new SyntaxError('Unexpected token <') } }) },
}
// → whether the person got a picture, and what they were told when not
const STEPS = (n) => ({ steps: Array.from({ length: n }, (_, i) => ({ image: { why: 'It shows the place.', query: `lighthouse ${i}`, prompt: `a lighthouse ${i}` } })) })
const deck = async (n) => (await deckPictures(STEPS(n), { user: await Meteor.users.findOneAsync({ _id: 'u1' }), slateShareId: 's1', timeLimitMs: 60_000, asked: true })).direction.steps.filter(({ image }) => image.url).length
const DOORS = {
  'by hand': async () => { const out = await meteor.call(CONSTANTS.methods.stabilityai.generate, { userId: 'u1' }, { prompts: ['a lighthouse'], slateShareId: 's1' }); return { got: typeof out?.[0] === 'string', said: out?.[0]?.message } },
  'a presentation': async () => ({ got: await deck(1) === 1 }),
  'an infographic': async () => { const out = await infographics.makePicture({ userId: 'u1' }, { prompt: 'a lighthouse', width: 512, height: 512, shareId: 's1' }).catch((error) => ({ refused: 'failed', message: error.reason || error.message })); if (out.bill) await w.bills.settle(out.bill, true); return { got: Boolean(out.url), said: out.message } },
}
const OUT = "Pictures aren't available right now. Nothing was charged. Try again later."
const LATER = (minutes) => new RegExp(`Slatebox couldn't make your last pictures\\. Nothing was charged\\. Try again in ${minutes}\\.`)
const DAY = dayKey(NOW), mine = () => w.stores.counters.get(`user:u1:unmade:${DAY}`) || {}
const paid = () => START - w.wallet().balanceMicros
const day = () => w.stores.counters.get(`global:${dayKey(NOW)}`) || {}
const slateboxs = () => (day().unmadeMicros || 0) + (day().picturesUnmadeMicros || 0)
const nothingHeld = (what) => assert.equal(w.wallet().heldMicros || 0, 0, `${what}: nothing stays set aside`)

for (const [via, answers] of Object.entries(VIA)) for (const [door, make] of Object.entries(DOORS)) {
  test(`${door}, ${via}: set aside before it is asked for, charged once the picture is stored`, async () => {
    chosen = answers.chosen
    service = async () => answers.good()
    const { got } = await make()
    assert.deepEqual([got, sent.length, stored.length], [true, 1, 1])
    assert.ok(set[0] > 0, 'set aside before anything is sent')
    assert.ok(paid() >= PRICE, `${paid()}`)
    assert.equal([...w.events.values()].filter(({ route }) => route === 'balance').length, 1)
    assert.equal(slateboxs() + (day().absorbedMicros || 0), 0)
    nothingHeld('made')
  })
  const wrong = { ...Object.fromEntries(['refused', 'empty', 'blurred', 'nonsense'].filter((how) => answers[how]).map((how) => [how, async () => answers[how]()])), 'not reached': async () => { throw new Error('ECONNRESET') } }
  for (const [how, answer] of [...Object.entries(wrong), ['made, and could not be stored', null]]) {
    test(`${door}, ${via}, ${how}: no picture and no charge; what it cost is Slatebox's`, async () => {
      chosen = answers.chosen
      service = answer ?? (async () => answers.good())
      if (!answer) storing = async () => { throw new Error('storage is down: s3://internal') }
      const { got, said } = await make()
      assert.deepEqual([got, sent.length], [false, 1])
      assert.equal(paid(), 0)
      // an answer that is an error costs nobody anything; one that says nothing, or a picture that is no use, may cost Slatebox
      const free = how === 'refused' || how === 'nonsense'
      assert.equal(slateboxs() > 0, !free, 'the day\'s own count knows what it cost')
      assert.equal(day().absorbedMicros || 0, 0, 'and nobody\'s retries wait for it')
      nothingHeld(how)
      // one that was made and is no use was paid for: it counts on the day's ceilings for what came to nothing
      if (!answer || how === 'blurred') assert.ok(w.stores.counters.get(`global:${dayKey(NOW)}`).unmadeMicros > 0, 'on the ceilings')
      if (said !== undefined && ['empty', 'nonsense', 'not reached'].includes(how)) assert.equal(said, OUT)
      if (said !== undefined) { assert.match(said, /Nothing was charged\./); assert.doesNotMatch(said, /undefined|s3:|ECONNRESET|Unexpected token/) }
    })
  }
}

test('a presentation asks for two at once, one is made and one refused: one is charged', async () => {
  for (const [via, answers] of Object.entries(VIA)) {
    const before = paid(), ours = slateboxs()
    sent = []
    chosen = answers.chosen
    service = async (_init, n) => (n === 1 ? answers.good() : answers.refused())
    assert.equal(await deck(2), 1, via)
    assert.equal(sent.length, 2)
    const one = paid() - before
    assert.ok(one >= PRICE && one < 2 * PRICE, `${via}: ${one}`)
    assert.equal(slateboxs() - ours, 0, `${via}: a refusal costs nobody anything`)
    nothingHeld(via)
  }
})

test('a service that never answers is given up, whether it says nothing or stops half way, and costs nothing', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ended = (signal) => new Promise((_resolve, reject) => { signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))) })
  for (const answers of Object.values(VIA)) for (const door of ['by hand', 'an infographic']) for (const service_ of [({ signal }) => ended(signal), async ({ signal }) => ({ ok: true, status: 200, json: () => ended(signal) })]) {
    await fresh()
    chosen = answers.chosen
    service = service_
    let out = null
    const going = DOORS[door]().then((made) => { out = made })
    for (let i = 0; i < 400 && !out; i += 1) { await new Promise((resolve) => { setImmediate(resolve) }); if (sent.length) t.mock.timers.tick(5_000) }
    assert.ok(out, `${door}: it still waits`)
    await going
    assert.equal(out.got, false)
    assert.equal(out.said, OUT)
    assert.equal(paid(), 0)
    nothingHeld(door)
  }
})

test('a presentation whose searches find nothing: two pictures made are charged, the two empty searches are not', async () => {
  google = () => ({ queries: {} })
  service = async () => VIA['the built-in service'].good()
  assert.equal(await deck(2), 2)
  assert.deepEqual([searches, sent.length], [2, 2])
  const charged = [...w.events.values()].filter(({ route }) => route === 'balance')
  assert.deepEqual(charged.map(({ kind, costMicros }) => [kind, costMicros]), [['imageGeneration', PRICE], ['imageGeneration', PRICE]])
  assert.equal(paid(), charged.reduce((sum, { chargeMicros }) => sum + chargeMicros, 0))
  assert.equal(day().absorbedMicros, 2 * FIXED_PRICES.imageSearch, 'the searches are Slatebox\'s')
  nothingHeld('two made')
  // and with every picture refused after them, nothing at all
  await fresh()
  google = () => ({ queries: {} })
  service = async () => VIA['the built-in service'].refused()
  assert.equal(await deck(2), 0)
  assert.deepEqual([searches, sent.length, paid()], [2, 2, 0])
  nothingHeld('none made')
})

test('what led to the picture is charged as ever: the agent\'s own words are not a picture', async () => {
  const { chargeProviderCall } = await import('../web/app/server/metering/context.mjs')
  service = async () => VIA['the built-in service'].refused()
  await runAIAction({ feature: 'presentation', userId: 'u1' }, async () => {
    await chargeProviderCall({ ref: 'plan', costMicros: 20_000, usage: { totalTokens: 10 }, model: 'm' })
    assert.equal(await deck(1), 0)
  })
  const events = [...w.events.values()]
  assert.deepEqual(events.map(({ route, costMicros }) => [route, costMicros]), [['balance', 20_000], ['absorbed', 0]])
  assert.equal(paid(), events[0].chargeMicros)
})

test('a server that stops while a picture is made: the money comes back by itself, and nobody is charged', async () => {
  for (const door of ['by hand', 'a presentation', 'an infographic']) {
    await fresh()
    google = () => ({ queries: {} })
    let answer = null
    service = () => new Promise((resolve) => { answer = resolve })
    const going = DOORS[door]().catch(() => {})
    for (let i = 0; i < 200 && !sent.length; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
    assert.equal(sent.length, 1, door)
    assert.ok(w.wallet().heldMicros > 0, `${door}: set aside while it runs`)
    at += 4 * 60_000
    await w.bills.sweep()
    // (a presentation's search is a request around it, with its own few cents set aside as before: holds.mjs clears those)
    assert.equal(w.wallet().heldMicros || 0, searching, `${door}: the picture's money is back`)
    // (it was only standing still, and the picture comes after all: still nobody is charged)
    answer(VIA['the built-in service'].good())
    await going
    nothingHeld(`${door}, late`)
    assert.equal(paid(), 0, door)
  }
})

test('refused again and again: free every time, and the person waits a little after six, before anything more is sent', async () => {
  service = async () => VIA['the built-in service'].blurred()
  for (let i = 1; i <= 6; i += 1) assert.equal((await DOORS['by hand']()).got, false)
  assert.equal(sent.length, 6)
  await assert.rejects(DOORS['by hand'](), LATER('10 minutes'))
  // (in an infographic it is the same picture: it is not asked for either)
  assert.match((await DOORS['an infographic']()).said, LATER('10 minutes'))
  assert.equal(await deck(1), 0, 'a presentation is made all the same, with its style\'s own art')
  assert.deepEqual([sent.length, paid()], [6, 0])
  // and it is ours, on the day's ceilings for what came to nothing
  assert.equal(w.stores.counters.get(`global:${dayKey(NOW)}`).unmadeMicros, 6 * PRICE)
  nothingHeld('six')
  at += 9 * 60_000 + 1
  await assert.rejects(DOORS['by hand'](), LATER('1 minute'))
  // it is for pictures only: an infographic, which failed at nothing, is made
  assert.equal(await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', whenMade: { keepMs: 60_000, what: 'bread' } }, async () => 'made'), 'made')
  at += 60_000
  service = async () => VIA['the built-in service'].good()
  assert.equal((await DOORS['by hand']()).got, true)
  assert.ok(paid() >= PRICE)
  // one that was made ends the row
  assert.equal(mine().picturesFailedInARow, 0)
})

test('infographics that failed in a row keep no picture waiting', async () => {
  for (let i = 0; i < 7; i += 1) await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', whenMade: { keepMs: 60_000, what: `text ${i}` } }, async () => {
    const { chargeProviderCall } = await import('../web/app/server/metering/context.mjs')
    await chargeProviderCall({ ref: `plan${i}`, costMicros: 20_000, usage: { totalTokens: 10 }, model: 'm' })
    throw new Error('unusable')
  }).catch(() => {})
  assert.ok(mine().failedInARow >= 6)
  service = async () => VIA['the built-in service'].good()
  assert.equal((await DOORS['by hand']()).got, true)
  assert.ok(mine().failedInARow >= 6, 'and a picture does not end their row')
})

test('the image service is out: however often somebody tries, nobody waits for it, and nobody is charged', async () => {
  const outs = { 'not reached': async () => { throw new Error('ECONNRESET') }, 'HTTP 503': async () => json({}, 503), 'too much at once': async () => json({ message: 'rate limit: org-123' }, 429), 'our key': async () => json({ message: 'Incorrect API key provided: sk-abc' }, 401),
    'no credit': async () => json({ message: 'Your organization does not have enough balance' }, 402), 'no picture': async () => json({ artifacts: [], data: [] }), 'no picture in it': async () => json({ artifacts: [{ base64: 'aGVsbG8=', finishReason: 'SUCCESS' }], data: [{ b64_json: 'aGVsbG8=' }] }) }
  for (const [via, answers] of Object.entries(VIA)) for (const door of ['by hand', 'an infographic']) for (const [how, answer] of Object.entries(outs)) {
    await fresh()
    chosen = answers.chosen
    service = answer
    for (let i = 1; i <= 8; i += 1) assert.deepEqual(await DOORS[door](), { got: false, said: OUT }, `${door}, ${via}, ${how}, ${i}`)
    assert.deepEqual([sent.length, mine().picturesFailedInARow || 0, mine().failedInARow || 0, paid()], [8, 0, 0, 0], `${door}, ${via}, ${how}`)
    service = async () => answers.good()
    assert.equal((await DOORS[door]()).got, true, 'as soon as it is back, so are they')
  }
  // nor for a store of ours that is down, which is not the image service either
  await fresh()
  service = async () => VIA['the built-in service'].good()
  storing = async () => { throw new Error('down') }
  for (let i = 0; i < 8; i += 1) assert.match((await DOORS['by hand']()).said, /could not be saved.*Nothing was charged\./)
  assert.equal(mine().picturesFailedInARow || 0, 0)
  // five refused, then the service is out, then one more refused: six of their own
  await fresh()
  for (let i = 0; i < 7; i += 1) { service = i === 5 ? outs['HTTP 503'] : async () => VIA['the built-in service'].refused(); await DOORS['by hand']() }
  assert.equal(mine().picturesFailedInARow, 6)
  await assert.rejects(DOORS['by hand'](), LATER('10 minutes'))
})

test('one person tries all day while the image service is out: no request of anybody changes, and what makes nothing still costs nothing', async () => {
  for (const [how, answer] of [['HTTP 503', async () => json({}, 503)], ['no picture in the answer', async () => VIA['the built-in service'].empty()], ['blurred', async () => VIA['the built-in service'].blurred()]]) {
    await fresh()
    service = answer
    let tries = 0
    // (until $11 are reached, or the person has to wait)
    while (tries < 400 && slateboxs() < 11_000_000) { tries += 1; if (await DOORS['by hand']().then(() => false, () => true)) break }
    assert.ok(tries > 5, `${how}: ${tries}`)
    if (how === 'HTTP 503') assert.deepEqual([tries, slateboxs()], [400, 0], 'nobody bills Slatebox for it, so it counts nowhere')
    if (how === 'no picture in the answer') assert.ok(slateboxs() > 10_000_000, `${slateboxs()}`)
    assert.equal(await absorbedCapReached(), false, `${how}: a request that fails is still tried again`)
    const before = paid()
    await assert.rejects(runAIAction({ feature: 'workshop', userId: 'u1', estimateMicros: 25_000, allOrNothing: true }, async () => { await chargeProviderCall({ ref: 'whole', model: 'm', provider: 'p', usage: { totalTokens: 2 }, costMicros: 90_000 }); throw new Error('nothing') }))
    assert.equal(paid() - before, 0, `${how}: and one that made nothing is still free`)
  }
})

// ---------- everybody's $5 a day ----------
const drawn = () => w.stores.counters.set(`global:${DAY}`, { unmadeMicros: givenBackMost() })
const INCLUDED = { settings: structuredClone(DEFAULT_METERING), wallet: null }

test('everybody\'s $5 is used up: whoever pays goes on, also after failures of their own, at every door', async () => {
  for (const [name, options] of [['a balance', {}], ['Slatebox Pro', { ...INCLUDED, person: { pro: true } }], ['Business', { ...INCLUDED, person: { pro: true, pool: { id: 't1', members: 3 } } }]]) {
    for (const [door, make] of Object.entries(DOORS)) {
      await fresh(options)
      drawn()
      const held = () => mine().unmadeHeldMicros || 0
      service = async () => VIA['the built-in service'].blurred()
      assert.equal((await make()).got, false)
      assert.ok(mine().oursMicros > 0, `${name}, ${door}: one of theirs was ours already`)
      service = async () => VIA['the built-in service'].good()
      assert.equal((await make()).got, true, `${name}, ${door}`)
      assert.deepEqual([held(), sent.length], [0, 2])
    }
  }
})

test('everybody\'s $5 is used up: somebody on free use waits for the next day, is told so, and is charged nothing', async () => {
  await fresh({ ...INCLUDED, person: {} })
  drawn()
  service = async () => VIA['the built-in service'].good()
  await assert.rejects(DOORS['by hand'](), (error) => /Free pictures are paused for today\. Nothing was charged\. Try again tomorrow\./.test(error.reason || error.message))
  const { got, said } = await DOORS['an infographic']()
  assert.equal(got, false)
  assert.match(said, /^Free pictures are paused for today\. Nothing was charged\. Try again tomorrow\./)
  assert.deepEqual([sent.length, w.events.size], [0, 0])
  const counted = [...w.stores.counters].filter(([key]) => key.startsWith('user:u1'))
  assert.ok(counted.every(([, row]) => Object.values(row).every((value) => typeof value !== 'number' || value === 0 || value > NOW - 1)), JSON.stringify(counted))
})

test('an own key and an own server know none of it: no $5, no wait, and an own model is named with where to look', async () => {
  const { meterOn } = await import('../web/app/server/metering/context.mjs')
  for (const own of ['key', 'server']) {
    await fresh({ person: { included: false }, keys: { ai: true } })
    if (own === 'server') installMeter(null)
    else drawn()
    assert.equal(meterOn(), own === 'key')
    for (const [via, answers] of Object.entries(VIA)) {
      if (own === 'key' && !answers.chosen) continue
      chosen = own === 'key' ? { ...OPERATORS, own: true, scope: 'user' } : answers.chosen
      for (const door of Object.keys(DOORS)) {
        service = async () => answers.refused()
        for (let i = 0; i < 8; i += 1) assert.equal((await DOORS[door]()).got, false)
        service = async () => answers.good()
        assert.equal((await DOORS[door]()).got, true, `own ${own}, ${via}, ${door}`)
      }
    }
    assert.equal(paid(), 0)
    service = async () => json({}, 503)
    const { said } = await DOORS['by hand']()
    assert.match(said, own === 'key' ? /^image-x can't make pictures right now\. Check it in your AI settings, or try again later\.$/ : /^Pictures aren't available right now\. Try again later\.$/)
  }
})

test('an error answer is told apart by what the service says: about the words, or about the account that asks', async () => {
  const about = {
    words: [[400, { error: { message: 'no' } }], [422, null], [400, { name: 'invalid_prompts', message: 'Invalid prompts detected' }], [403, { name: 'content_moderation', errors: ['Your request was flagged.'] }],
      [400, { error: { code: 'moderation_blocked', type: 'image_generation_user_error', message: 'Your request was rejected by the safety system.' } }]],
    service: [[403, null], [403, { message: 'Your organization must be verified to use this model.' }], [401, null], [402, null], [429, { error: { code: 'insufficient_quota' } }], [500, null],
      [400, { error: { code: 'billing_hard_limit_reached', type: 'image_generation_user_error', message: 'Billing hard limit has been reached.' } }]],
  }
  for (const [via, answers] of Object.entries(VIA)) for (const [whose, all] of Object.entries(about)) for (const [status, body] of all) {
    await fresh()
    chosen = answers.chosen
    service = async () => json(body, status)
    const said = []
    for (let i = 0; i < 7; i += 1) said.push(await DOORS['by hand']().then((out) => out.said, (error) => error.reason || error.message))
    const what = `${via}, ${status} ${JSON.stringify(body)}: ${said[0]} / ${said[6]}`
    assert.equal(sent.length, whose === 'words' ? 6 : 7, what)
    if (whose === 'words') {
      assert.match(said[0], /[^.]\. Say it another way\. Nothing was charged\.$/, what)
      assert.match(said[6], LATER('10 minutes'), what)
    } else for (const one of said) assert.equal(one, OUT, what)
    assert.deepEqual([paid(), slateboxs()], [0, 0], what)
  }
})

test('free use: a picture that is no use, or can\'t be stored, takes nothing of the day\'s free money or requests, as the words say', async () => {
  const free = () => fresh({ wallet: null, person: { included: false, emailVerified: true }, settings: structuredClone(DEFAULT_METERING) })
  for (const how of ['blurred', 'not stored', 'refused', 'empty']) {
    await free()
    service = async () => VIA['the built-in service'][how === 'not stored' ? 'good' : how]()
    if (how === 'not stored') storing = async () => { throw new Error('the store is down') }
    const { got, said } = await DOORS['an infographic']()
    const today = w.stores.counters.get(`user:u1:${DAY}`) || {}
    assert.equal(got, false, how)
    assert.match(said, /[^.]\. This didn't use any of today's free requests\./, how)
    if (how === 'refused') assert.match(said, /^The picture couldn't be made from those words\. Say it another way\. This didn't use/)
    assert.deepEqual([today.agentMicros || 0, today.agentHeldMicros || 0, today.allowance_agent || 0], [0, 0, 0], `${how}: ${said}`)
  }
  await free()
  service = async () => VIA['the built-in service'].good()
  assert.equal((await DOORS['an infographic']()).got, true)
  assert.ok(w.stores.counters.get(`user:u1:${DAY}`).agentMicros > 0, 'one that is made is counted')
})

test('the server\'s log says how the built-in service names its reason, never what it said: that may repeat the person\'s words', async (t) => {
  const written = []
  for (const how of ['log', 'warn']) t.mock.method(console, how, (...said) => written.push(JSON.stringify(said)))
  const fetch = async () => json({ name: 'invalid_prompts', message: 'Invalid prompts detected: my secret garden' }, 400)
  const error = await askImageService({ endpoint: 'https://pictures.invalid', apiKey: 'k', prompts: ['my secret garden'], width: 64, height: 64 }, { fetch }).then(() => null, (one) => one)
  assert.equal(whyNoPicture(error, 'the service'), "The picture couldn't be made from those words. Say it another way.")
  assert.ok(written.some((line) => line.includes('invalid_prompts')), written.join('\n'))
  assert.doesNotMatch(written.join('\n'), /secret garden/)
})

test('nobody else asks an image service: a new door has to come here', () => {
  const from = new URL('../web/app/server/', import.meta.url), found = []
  for (const name of readdirSync(from, { recursive: true })) {
    if (!/\.m?js$/.test(name) || name.includes('node_modules')) continue
    const code = readFileSync(new URL(name, from), 'utf8')
    if (/\b(?:generateImages|askImageService|generateImagesFor)\(/.test(code)) found.push(name)
  }
  assert.deepEqual(found.sort(), ['infographics/meteor.js', 'methods/ai/image-connection.mjs', 'methods/ai/image-service.mjs', 'methods/presentations.js', 'methods/stabilityai.js'])
})

test('whatever the image service answers, the person reads plain words: no status, no address, no file kinds, no name of a model that is not theirs', async () => {
  const TECHNICAL = /HTTP|endpoint|\bAPI\b|JSON|PNG|JPEG|\b[45]\d\d\b|invalid[ _]prompts|safety system|undefined/i
  const answersOf = (answers) => ({
    'refused, plain': () => json({}, 400), 'refused, in its own words': () => json({ error: { code: 'moderation_blocked', message: 'Your request was rejected by the safety system.' }, message: 'Invalid prompts detected', name: 'invalid_prompts' }, 400),
    'its key': () => json({ message: 'Unauthorized' }, 401), out: () => json({}, 503), 'no picture': () => json({}), 'not a picture': () => (answers.chosen ? json({ data: [{ b64_json: 'aGVsbG8gdGhlcmUgeW91IGFsbA==' }] }) : json({ artifacts: [{ base64: 'aGVsbG8gdGhlcmUgeW91IGFsbA==', finishReason: 'SUCCESS' }] })),
    'no connection': () => { throw new Error('ECONNREFUSED') },
  })
  for (const own of [false, true]) for (const [via, answers] of Object.entries(VIA)) {
    if (own && !answers.chosen) continue
    for (const [how, answer] of Object.entries(answersOf(answers))) {
      await fresh(own ? { person: { included: false }, keys: { ai: true }, settings: { ...structuredClone(DEFAULT_METERING), ownKeys: true } } : {})
      chosen = own ? { ...OPERATORS, own: true, scope: 'user' } : answers.chosen
      service = async () => answer()
      for (const door of ['by hand', 'an infographic']) {
        const { got, said } = await DOORS[door](), what = `${own ? 'own key, ' : ''}${door}, ${via}, ${how}: ${said}`
        assert.equal(got, false, what)
        assert.doesNotMatch(said, TECHNICAL, what)
        const refused = how.startsWith('refused')
        assert.equal(/another way/.test(said), refused, `only where the words were the trouble: ${what}`)
        // a key of their own: which model it was, and where to look
        assert.equal(said.includes('image-x'), own, what)
        if (own && !refused) assert.match(said, /^image-x can't make pictures right now\. Check it in your AI settings, or try again later\.$/, what)
        if (refused) assert.match(said, own ? (how === 'refused, plain' ? /^image-x didn't take this request\. Say it another way, or check the model in your AI settings\.$/ : /^image-x couldn't make a picture from those words\. Say it another way\.$/) : /^The picture couldn't be made from those words\. Say it another way\. Nothing was charged\.$/, what)
      }
    }
  }
})

test('an own key: only an answer about the words sends its owner to other words; any other refusal names the model\'s settings too', async () => {
  const words = "image-x couldn't make a picture from those words. Say it another way."
  const either = "image-x didn't take this request. Say it another way, or check the model in your AI settings."
  const answers = [
    [400, { error: { code: 'moderation_blocked', message: 'Your request was rejected by the safety system.' } }, words],
    [400, { name: 'invalid_prompts', message: 'Invalid prompts detected' }, words],
    [403, { name: 'content_moderation', errors: ['Your request was flagged.'] }, words],
    [400, { error: { message: "Unknown parameter: 'response_format'" } }, either],
    [400, { error: { message: "Invalid value: '256x256'" } }, either],
    [400, { error: { message: "The model 'image-x' does not exist" } }, either],
    [400, { error: { message: 'API key not valid' } }, either],
    [422, null, either],
  ]
  for (const door of ['by hand', 'an infographic']) for (const [status, body, sentence] of answers) {
    await fresh({ person: { included: false }, keys: { ai: true }, settings: { ...structuredClone(DEFAULT_METERING), ownKeys: true } })
    chosen = { ...OPERATORS, own: true, scope: 'me' }
    service = async () => json(body, status)
    assert.deepEqual(await DOORS[door](), { got: false, said: sentence }, `${door}, ${status} ${JSON.stringify(body)}`)
    // a team's: whoever is in the team reads who can look after it
    chosen = { ...chosen, scope: 'team' }
    const { said } = await DOORS[door]()
    assert.equal(said, sentence.replace('check the model in your AI settings', 'ask a team admin to check the model'), `${door}, a team's, ${status}`)
    // Slatebox's or the operator's: there is nothing for the person to check
    await fresh()
    chosen = OPERATORS
    assert.equal((await DOORS[door]()).said, "The picture couldn't be made from those words. Say it another way. Nothing was charged.", `${door}, Slatebox's, ${status}`)
  }
  await fresh()
  chosen = { ...OPERATORS, own: true, scope: 'team' }
  service = async () => json({}, 503)
  assert.equal((await DOORS['by hand']()).said, "image-x can't make pictures right now. Ask a team admin to check it, or try again later.")
})

test('the server\'s log says which model gave no picture and how the service named the reason, never the words somebody wrote', async () => {
  const lines = []
  await fresh()
  chosen = OPERATORS
  console.warn = (...parts) => lines.push(parts.join(' '))
  service = async () => json({ error: { code: 'moderation_blocked', message: 'Rejected: "a lighthouse for Rosa"' } }, 400)
  await DOORS['by hand']()
  assert.equal(lines.filter((line) => /no picture/.test(line) && /image-x/.test(line) && /400/.test(line) && /moderation_blocked/.test(line)).length, 1, lines.join('\n'))
  assert.doesNotMatch(lines.join('\n'), /Rosa/)
})

// Words on a new slate, from the page's own call on (openai.chat, server/methods/openai.js), with the real pipeline and the
// real meter and a stand-in model: the server itself knows a slate's first drawing, and however one ends empty, the page
// is told and nothing is charged. (Its flag was set by hand in the other tests, and the real call never set it.)
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { USES_BACK_PER_ADDRESS, USES_BACK_PER_DAY } from '../web/app/server/metering/nothing-made.mjs'
import { DEFAULT_METERING, dayKey } from '../web/app/server/metering/policy.mjs'
import { readFileSync } from 'node:fs'
import { chargeProviderCall, currentAIAction, giveBackOpening, nowMaking, rememberOpening, runAIAction, takeUpOpening } from '../web/app/server/metering/context.mjs'
import { giveBackOpen } from '../web/app/server/metering/open-charges.mjs'

const asked = []
let answers = []
let calls = 0
let picturesFor = true, iconsBreak = false
const spend = (costMicros) => chargeProviderCall({ ref: `c${calls++}`, costMicros, usage: { totalTokens: 5 }, model: 'm' })
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/methods/ai/req', { default: async (opts) => { asked.push(opts); await spend(20_000); return structuredClone(answers.shift()) } })
meteor.mock('server/methods/images', {
  picturesOpen: async () => picturesFor, searchGoogleImages: async () => ({ items: [] }), ownPicturesOpen: async () => false, freePicturesOn: () => false,
  googleOrOwnPictureForNote: async () => null, accountBringsPictures: async () => false, ownPictureForNote: async () => null,
  articlePicturesFor: async () => new Map(), googlePicturesFirst: async () => false, pictureForNote: async () => null, searchYourselfWords: async () => null,
})
meteor.mock('server/methods/ai/getNounPaths', { default: async () => { if (iconsBreak) throw new Error('away'); return 'M0,0' } })
await import('../web/app/server/methods/openai.js')
const { db } = meteor
const { Meteor } = await import('meteor/meteor')
const { AIContent } = await import('../web/app/imports/api/common/models.js')
const { default: prepAISlate } = await import('../web/app/imports/api/common/prepAISlate.js')

const FULL = 5_000_000
const notes = (list, more = {}) => ({ provider: 'openai', json: {}, toolCall: { arguments: { notes: list, ...more } } })
const drawn = notes([{ id: 'n1', parentId: 'main', description: 'Book the hall' }])
const failed = { abort: true, abortMessage: 'The agent ran out of room before it finished.' }
let world
const spent = () => FULL - world.wallet().balanceMicros
const told = async () => (await db.aiContent.find({ abort: true }).toArray()).map((row) => row.text)

beforeEach(async () => {
  meteor.resetDb()
  asked.length = 0
  await db.users.insertOne({ _id: 'u1', orgId: null, emails: [{ address: 'a@qa.slatebox.invalid', verified: true }] })
  await db.slates.insertOne({ _id: 's1', shareId: 'sh1', userId: 'u1', options: {} })
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  world = await meterWorld({ settings, wallet: { balanceMicros: FULL, refundableMicros: FULL, firstTopUpAt: NOW - 90 * 86_400_000 } })
  // the call before it, which chose the kind of slate
  await runAIAction({ feature: 'welcome' }, async () => { await spend(400); opened = rememberOpening({ userId: 'u1', shareId: 'sh1' }) })
})
let opened // its name, which the page's own call carries (SlateAIRunner.jsx)
async function draw(list, more = {}) {
  answers = [...list]
  const out = await meteor.call('openai.chat', { userId: 'u1' }, {
    content: ['draw a plan for a school fair'], shareId: 'sh1', type: 'conversation', errorChecks: [], isConversation: { id: 'timeline-visualizer' },
    functions: [{ name: 'respond', parameters: { type: 'object', properties: {} } }], ...(!more.aid && { opening: opened }), ...more,
  })
  let last = '', same = 0
  while (same < 6) {
    await new Promise((resolve) => setTimeout(resolve, 15))
    const now = JSON.stringify([asked.length, spent(), await db.aiContent.countDocuments({}), await db.messages.countDocuments({}), [...world.stores.counters.values()].map((row) => row.givenBackOpen ?? 0)])
    same = now === last ? same + 1 : 0; last = now
  }
  return out
}

test('a slate\'s first drawing that fails: the page is told, and the whole of it is given back', async () => {
  await draw([failed])
  assert.deepEqual([asked.length, asked[0].askOnce], [1, true])
  assert.deepEqual(await told(), [free(failed.abortMessage)])
  assert.equal(spent(), 0)
})

const chat = async () => (await db.messages.find({ userId: 'ai' }).toArray()).map((row) => row.text)
const UNUSABLE = 'The agent’s answer could not be used. Try again, or say it another way.'
const free = (words) => `${words} Nothing was charged.`

test('a question back is an answer: shown, on the slate and in the chat, and charged', async () => {
  await draw([notes([], { suggestion: 'Which month is it?' })])
  assert.deepEqual([await told(), await chat()], [['Which month is it?'], ['Which month is it?']])
  assert.ok(spent() >= 20_400, String(spent()))
})

test('an answer that is no drawing is asked for once more, and the person pays for the second alone', async () => {
  const words = notes([], { suggestion: 'Here is your plan.' }), inText = { abort: true, shape: true, abortMessage: UNUSABLE }
  for (const none of [words, inText, notes([]), notes([{ id: 'n1', description: '' }])]) {
    const before = spent(), had = asked.length
    await db.aiContent.deleteMany({})
    await db.messages.deleteMany({})
    await draw([none, drawn])
    assert.deepEqual([asked.length - had, await told(), await chat()], [2, [], []])
    assert.equal(await db.aiContent.countDocuments({ nodeId: { $exists: true } }), 1)
    const paid = [...world.events.values()].filter((event) => event.route === 'balance')
    assert.equal(paid.length, 1 + (had + 2) / 2, 'one more charge') // (the first call of all, and one for each drawing)
    assert.ok(spent() > before)
  }
})

test('a second answer that asks something back is shown and charged, the first is not', async () => {
  const from = Date.now()
  await draw([notes([], { suggestion: 'Here is your plan.' }), notes([], { suggestion: 'Which month is it?' })])
  // one end for both tries, before the page stops waiting (four minutes)
  assert.equal(asked[0].deadline, asked[1].deadline)
  assert.ok(asked[0].deadline >= from + 60_000 && asked[0].deadline <= Date.now() + 200_000)
  assert.deepEqual([asked.length, await chat()], [2, ['Which month is it?']])
  assert.equal([...world.events.values()].filter((event) => event.route === 'balance').length, 2)
})

test('an answer that ran out of room is not asked for again', async () => {
  await draw([{ abort: true, shape: true, cut: true, abortMessage: failed.abortMessage }])
  assert.deepEqual([asked.length, await told(), spent()], [1, [free(failed.abortMessage)], 0])
})

test('past the day\'s limit there is no second try, and what made nothing is given back all the same', async () => {
  world.stores.counters.set(`user:u1:${dayKey(NOW)}`, { givenBack: 20 })
  await draw([notes([], { suggestion: 'Here is your plan.' })])
  assert.deepEqual([asked.length, await told(), spent()], [1, [free(UNUSABLE)], 0])
})

test('other words where a drawing was asked for: asked once more, never shown, and given back', async () => {
  await draw([notes([], { suggestion: 'Here is your plan.' }), notes([], { suggestion: 'Here is your plan.' })])
  assert.equal(asked.length, 2)
  assert.deepEqual([await told(), await chat()], [[free(UNUSABLE)], [free(UNUSABLE)]])
  assert.equal(spent(), 0)
})

test('a request without a question mark is in doubt: asked once more, then shown and charged', async () => {
  const plea = notes([], { suggestion: 'Please tell me the month.' })
  await draw([plea, plea])
  assert.equal(asked.length, 2)
  assert.deepEqual(await chat(), ['Please tell me the month.'])
  assert.ok(spent() >= 20_400)
})

test('no free answers: what breaks off keeps the agent\'s words out of the chat, and twenty asks in words show none', async () => {
  const error = console.error
  console.error = () => {}
  iconsBreak = true
  try { await draw([notes([{ id: 'n1', description: 'Trade', noun: 'ship' }], { suggestion: 'Trade, debt and pride. Is that all?' })]) } finally { console.error = error; iconsBreak = false }
  assert.deepEqual(await chat(), [free('Slatebox could not finish this drawing.')])
  assert.equal(spent(), 0)
  for (let i = 0; i < 20; i += 1) await draw(Array(2).fill(notes([], { suggestion: 'Trade, debt and pride.' })))
  assert.equal((await chat()).filter((text) => /Trade/.test(text)).length, 0)
  // (giving back hangs on no number of the day, the lead 2026-12-28: what bounds it is what it cost Slatebox, on their day here, past which nothing new starts)
  assert.equal(spent(), 0)
  const day = world.stores.counters.get(`user:u1:${dayKey(NOW)}`), had = asked.length
  assert.ok(day.givenBack > 20 && day.givenBackMicros >= 20 * 20_400, JSON.stringify(day))
  day.givenBackMicros = 2_000_000
  await assert.rejects(draw([drawn]), /Too many of your requests to the agent today came to nothing\. Nothing was charged\. Try again tomorrow\./)
  assert.deepEqual([asked.length, spent()], [had, 0])
})

test('a slate with notes on it, as stored, is not new; the one note a kind begins with does not count', async () => {
  const put = (count) => db.slates.updateOne({ _id: 's1' }, { $set: { nodes: Array.from({ length: count }, (_, i) => ({ options: { id: `m${i}` } })) } })
  await put(1)
  await draw([failed])
  await draw([failed], { mainNodeId: 'm0' })
  await put(2)
  await draw([failed], { mainNodeId: 'm0' })
  assert.deepEqual(asked.map((one) => one.askOnce === true), [false, true, false])
})

test('a fault of ours on the way is told and given back too', async () => {
  const error = console.error
  console.error = () => {}
  try { await draw([notes({ a: 1 })]) } finally { console.error = error }
  assert.deepEqual(await told(), [free('Slatebox could not finish this drawing.')])
  assert.equal(spent(), 0)
})

test('a drawing is charged, its first call too; a later turn that fails costs nothing itself, and gives none of the drawing back', async () => {
  const { aid } = await draw([drawn])
  assert.deepEqual(await told(), [])
  const paid = spent()
  assert.ok(paid >= 20_400, String(paid))
  await draw([failed], { aid })
  assert.equal(asked[1].askOnce, undefined)
  assert.equal(spent(), paid)
  assert.deepEqual(await told(), [free(failed.abortMessage)])
})

test('a note\'s own action is not a slate\'s first drawing, and costs nothing when it fails', async () => {
  await draw([failed], { isConversation: { id: 'adhoc' }, opening: undefined })
  assert.equal(asked[0].askOnce, undefined)
  // (the call before it chose the slate's kind, and is no part of it)
  assert.ok(spent() >= 400 && spent() < 1_000, String(spent()))
})

// A drawing and the short call that led to it share one fate, whatever the person draws after (the lead, 2026-12-29).
const HOUR = 60 * 60_000
/** The short call as the page makes it, and what its answer gives the page to carry. */
async function welcome() {
  answers = [{ toolCall: { id: 'call', name: 'setIntention', arguments: { intentionId: 'timeline-visualizer', intentionItems: [{ key: 'topic', value: 'tea' }] } } }]
  const shown = await meteor.call('openai.welcome', { userId: 'u1' }, { shareId: 'sh1', initialPrompt: 'a timeline of tea', currentSlate: { nodes: [] } })
  asked.length = 0
  return shown
}
const paidFor = () => [...world.events.values()].filter((event) => event.route === 'balance').map((event) => event.costMicros)
const asPage = (fn) => { Meteor.methods({ 'test.page': fn }); return meteor.call('test.page', { userId: 'u1' }) }
/** The person's page, as far as it carries the opening: the page's own function, with the real call behind it. */
async function pageDraws(list, { opening: carried } = {}) {
  answers = [...list]
  const out = await asPage(() => prepAISlate({ slate: { shareId: 'sh1' }, prompt: ['draw a timeline of tea'], isOnCanvas: true, opening: carried,
    aiSettings: { isConversation: { id: 'timeline-visualizer' }, errorChecks: [], functions: [{ name: 'respond', parameters: { type: 'object', properties: {} } }] } }))
  await new Promise((resolve) => setTimeout(resolve, 200))
  return out
}

test('a drawing fails, five minutes later the same person draws again on that slate and it works: charged once in all, with its own first call', async () => {
  world.events.clear() // (the first call every test here begins with is not part of it)
  const one = await welcome()
  assert.ok(one.opening && typeof one.opening === 'string', JSON.stringify(one))
  await pageDraws([failed], one)
  assert.deepEqual(paidFor(), [], 'the drawing that failed gave its own first call back')
  const two = await welcome()
  assert.notEqual(two.opening, one.opening)
  await pageDraws([drawn], two)
  assert.deepEqual(paidFor(), [20_000, 20_000], 'the second drawing and its own first call')
  assert.equal([...world.events.values()].filter((event) => event.open).length, 0, 'nothing is left open')
})

test('the same when the server stopped in the first drawing: only that one and its first call go back, by what is saved', async () => {
  world.events.clear()
  const one = await welcome()
  // (its server is gone: nobody answers, and nothing of it is saved)
  await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async () => { nowMaking({ kind: 'drawing', shareId: 'sh1' }); await takeUpOpening({ userId: 'u1', shareId: 'sh1', id: one.opening }); await spend(30_000) })
  const two = await welcome(), second = world.events.get(`c${calls - 1}`)
  await pageDraws([drawn], two)
  // and the second's first call is still open too, as when its server stops before it could close it
  assert.deepEqual(paidFor(), [20_000, 30_000, 20_000, 20_000])
  world.events.get(second.ref).open = { at: NOW, by: two.opening, what: { kind: 'opening', shareId: 'sh1' } }
  assert.deepEqual(await giveBackOpen(world.io, NOW + 2 * HOUR), { back: 2, kept: 1, unknown: 0 })
  assert.deepEqual(paidFor(), [20_000, 20_000])
})

test('a page from before the name: its first call goes back, whatever its drawing comes to', async () => {
  for (const answer of [failed, drawn]) {
    world.events.clear()
    await db.aiContent.deleteMany({})
    await welcome()
    await pageDraws([answer])
    assert.deepEqual(paidFor(), answer === drawn ? [20_000] : [])
  }
  // and when it was another server that knew it, by what is saved: the drawing there names no first call
  world.events.clear()
  await db.aiContent.deleteMany({})
  await runAIAction({ feature: 'welcome', userId: 'u1', untilShown: true }, async () => { nowMaking({ kind: 'opening', shareId: 'sh1' }); await spend(400) })
  await pageDraws([drawn])
  assert.deepEqual(await giveBackOpen(world.io, NOW + 2 * HOUR), { back: 1, kept: 0, unknown: 0 })
  assert.deepEqual(paidFor(), [20_000])
})

test('the name goes to the server only, never into what the slate keeps, and to the first drawing alone', async () => {
  const one = await welcome()
  const { aiContext } = await pageDraws([drawn], one)
  assert.ok(aiContext.aid && !JSON.stringify(aiContext).includes(one.opening), JSON.stringify(aiContext))
  const page = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
  assert.match(page('api/common/initAIConversation.js'), /await prepAISlate\(\{[\s\S]*?isOnCanvas: true,\n\s+opening,\n\s+\}\)/)
  const runner = page('ui/components/ai/SlateAIRunner.jsx')
  assert.match(runner, /await initAIConversation\(\{[\s\S]*?\n\s+opening: resp\.opening,\n/)
  assert.match(runner, /const drawAgain = \(resp, words\) => draw\(\{ \.\.\.resp, opening: undefined \}, words\)/)
  assert.doesNotMatch(runner, /=> draw\(resp,/)
  // anything else than a name is no name
  for (const wrong of [{ $exists: true }, '', 'a b', 'x'.repeat(65), 7]) {
    await db.aiContent.deleteMany({})
    await draw([drawn], { opening: wrong })
    assert.equal(await db.aiContent.countDocuments({ openedBy: { $exists: true } }), 0)
  }
})

// The free agent allowance (roster-reviewer, 2026-12-24): a drawing's first call answers with words the caller reads, so its
// use must not come back as often as somebody asks for a drawing that is refused.
const allowance = async (person, address = '203.0.113.9') => {
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.proRequiredFrom = 'now'
  // (a refusal as the app throws it)
  world = await meterWorld({ person, settings, address, makeError: (code, message, details) => new Meteor.Error(code, message, details) })
}
const guest = { anonymous: true, emailVerified: false, included: false, pro: false }
const member = { included: false, pro: false, proPastDue: false, emailVerified: true }
const used = () => world.stores.counters.get(`user:u1:${dayKey(NOW)}`)?.[AGENT_FIELD] ?? 0
const opening = () => runAIAction({ feature: 'welcome' }, async () => { await spend(400); opened = rememberOpening({ userId: 'u1', shareId: 'sh1' }) }).then(() => true, () => false)

for (const [who, person, perDay] of [['a guest', guest, DEFAULT_AGENT_ALLOWANCE.guestPerDay], ['a member', member, DEFAULT_AGENT_ALLOWANCE.memberPerDay]]) {
  test(`${who} who asks for a drawing its method refuses, again and again, gets the day's requests, the three uses that may come back, and no more`, async () => {
    await allowance(person)
    let answered = 0
    for (let i = 0; i < 40; i += 1) {
      if (!await opening()) break
      answered += 1
      await draw([drawn], { content: ['x'.repeat(200_001)] }).catch(() => {})
    }
    // what the method refuses gives nothing back; once the day is used the meter refuses, and that does, three times
    assert.equal(answered, perDay + USES_BACK_PER_DAY)
    assert.equal(asked.length, 0)
  })
  test(`${who} at the end of the day: the use of a first call comes back three times at most`, async () => {
    await allowance(person)
    let answered = 0
    while (await opening()) { answered += 1; if (answered > 60) break; await giveBackOpening({ userId: 'u1', shareId: 'sh1' }) }
    const day = used()
    assert.ok(answered <= day + 3, `${answered} answers, ${day} counted`)
    assert.ok(answered < 20, String(answered))
  })
}

test('guests made again and again behind one address give back a bounded number of uses', async () => {
  await allowance(guest)
  const key = [...world.stores.counters.keys()].find((name) => !name.startsWith('user:u1') && /203|addr/.test(name))
  await opening(); await giveBackOpening({ userId: 'u1', shareId: 'sh1' })
  const address = key ?? [...world.stores.counters.entries()].find(([name, row]) => row.usesBack && !name.startsWith('user:'))?.[0]
  assert.ok(address, [...world.stores.counters.keys()].join())
  const row = world.stores.counters.get(address)
  assert.equal(row.usesBack, 1)
  world.stores.counters.set(address, { ...row, usesBack: USES_BACK_PER_ADDRESS })
  const before = used()
  await opening(); await giveBackOpening({ userId: 'u1', shareId: 'sh1' })
  assert.equal(used(), before + 1, 'kept')
})

test('a first try that used up what one request may spend is not followed by a second', async () => {
  const ceiling = spend
  answers = []
  await runAIAction({ feature: 'generation' }, async () => {
    const { mayTryAgain } = await import('../web/app/server/metering/context.mjs')
    await ceiling(currentAIAction().ceilingMicros)
    assert.equal(await mayTryAgain(), false)
  })
})

test('a question shown before something breaks off is not followed by "could not finish", with picture search closed too', async () => {
  const error = console.error
  console.error = () => {}
  picturesFor = false
  const real = AIContent.insertAsync
  AIContent.insertAsync = async (row) => { if (row.answered) throw new Error('the database is away'); return real.call(AIContent, row) }
  try {
    await draw([notes([], { suggestion: 'Which month is it?' })], { functions: [{ name: 'respond', parameters: { type: 'object', properties: { imageSearch: { type: 'string' } } } }] })
  } finally { console.error = error; picturesFor = true; AIContent.insertAsync = real }
  assert.deepEqual(await chat(), ['Which month is it?'])
  assert.ok(spent() >= 20_400, 'and charged')
})

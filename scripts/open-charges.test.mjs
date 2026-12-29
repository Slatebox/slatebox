// A charge whose thing isn't there yet comes back when its server stops (web/app/server/metering/open-charges.mjs). The real meter and
// the real roads: a presentation saved after its request, a drawing that shows its work as it goes, the searches for a presentation's
// pictures, a request whose answer is all there is, and the short call that opens a drawing. The server is stopped before and after
// every step to the database; then another server looks, an hour later.
import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { mongoSkip, mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import sweeps from '../web/app/server/indexes/sweeps.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import {
  chargeMade, chargeProviderCall, delivered, giveBackRequest, giveBackSearches, installMeter, markEmptyDrawing, mayTryAgain, nowMaking, paidStamp, partMade, rememberOpening, runAIAction, runSearches,
  takeUpOpening, workSaved, workShown,
} from '../web/app/server/metering/context.mjs'
import { OPEN_MOST_MS, checkThereWith, giveBackOpen } from '../web/app/server/metering/open-charges.mjs'
import { REFUND_QUIET_MS, createRefundRows, finishRefund, finishRefunds } from '../web/app/server/metering/refunds.mjs'
import { createRunThere, runKeys } from '../web/app/server/agents/run-there.mjs'
import { deriveKey } from '../web/app/server/exec/keys.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const START = 5_000_000
const PAYERS = {
  'a balance': { free: 0, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 } },
  'their credits': { free: null },
}
const { error: loud, warn } = console
beforeEach(() => { for (const how of ['error', 'warn']) console[how] = () => {} })
afterEach(() => { installMeter(null); Object.assign(console, { error: loud, warn }) })

/** One server and its database. at.step(name) is told of every step; saved: what is there for the person: name of the request → true. */
async function world(who) {
  const settings = structuredClone(DEFAULT_METERING), { free, wallet = null } = PAYERS[who]
  if (free !== null) settings.free.aiMicrosPerMonth = free
  const at = { now: NOW, step: null }
  const w = await meterWorld({ settings, wallet, clock: () => at.now, fault: (name, method) => at.step?.(`${name}.${method}`) })
  for (const name of ['insertEvent', 'inc', 'incIf', 'add', 'get']) {
    const real = w.io[name]
    w.io[name] = async (...args) => {
      const wrong = await at.step?.(name)
      const out = await real(...args)
      if (wrong?.after) throw wrong.after
      if (wrong?.stop) await wrong.stop
      return out
    }
  }
  const saved = new Map()
  const save = async (...names) => { const wrong = await at.step?.('save'); for (const name of names) saved.set(name, true); if (wrong?.after) throw wrong.after; if (wrong?.stop) await wrong.stop }
  const looked = []
  const there = async ({ by, what }) => { looked.push(what?.kind ?? null); return saved.has(by) }
  return { w, at, saved, save, there, looked }
}
const theirs = (w) => {
  const row = (key) => w.stores.counters.get(`user:u1:${key}`) ?? {}
  return [w.wallet()?.balanceMicros ?? null, w.wallet()?.refundableMicros ?? null, row(monthKey(NOW)).aiMicros || 0, row(dayKey(NOW)).freeMicros || 0]
}
const NOTHING = { 'a balance': [START, START, 0, 0], 'their credits': [null, null, 0, 0] }
const PAID = (who, micros) => (who === 'a balance' ? [START - Math.ceil(micros * (100 + DEFAULT_METERING.marginPercent) / 100), START - Math.ceil(micros * (100 + DEFAULT_METERING.marginPercent) / 100), 0, 0] : [null, null, micros, micros])
// the ledger tells the same story as the balance
const told = (w) => START + [...w.ledger.values()].reduce((sum, line) => sum + line.amountMicros, 0)
const open = (w) => [...w.events.values()].filter((event) => event.open).length
const marks = (w) => [...w.stores.counters.values(), ...w.stores.wallets.values()].reduce((sum, row) => sum + (row.took?.length ?? 0), 0)
// (the marks on the rows go by themselves after a charge is closed)
const settled = () => new Promise((resolve) => { setTimeout(resolve, 10) })
const call = (ref, costMicros) => chargeProviderCall({ ref, costMicros, usage: { totalTokens: 10 }, model: 'm' })
/** Another server, an hour later. */
async function later({ w, at, there }) {
  at.step = null
  at.now += OPEN_MOST_MS + 1
  const out = await giveBackOpen(w.io, at.now, { there })
  at.now += REFUND_QUIET_MS + 1
  await finishRefunds(w.io, at.now)
  return out
}

// each: does the whole of it, and → true once the person has it. micros: what it costs them.
const ROADS = {
  'a presentation, saved after its request has ended': { micros: 50_000, run: async ({ save }) => {
    let request
    await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'presentation' } }, async (action) => { request = action; await call('one', 20_000); await call('two', 30_000) })
    await save(request.actionId)
    await delivered(request)
  } },
  'a drawing, charged as it is answered': { micros: 50_000, run: async ({ save }) => {
    await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async (action) => {
      nowMaking({ kind: 'drawing', shareId: 's1' })
      await call('one', 20_000)
      await call('two', 30_000)
      await workShown()
      await save(paidStamp().paidBy)
      workSaved()
      assert.equal(paidStamp().paidBy, action.actionId)
    })
  } },
  'a drawing and the short call that opened it': { micros: 50_000, run: async ({ save }) => {
    const slate = { userId: 'u1', shareId: 's1' }
    let opened
    await runAIAction({ feature: 'welcome', userId: 'u1', untilShown: true }, async () => { nowMaking({ kind: 'opening', shareId: 's1' }); await call('one', 20_000); opened = rememberOpening(slate) })
    await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async (action) => {
      nowMaking({ kind: 'drawing', shareId: 's1' })
      await takeUpOpening({ ...slate, id: opened })
      await call('two', 30_000)
      assert.deepEqual(paidStamp(), { paidBy: action.actionId, openedBy: opened })
      await save(action.actionId, opened)
      workSaved()
    })
  } },
  'a drawing whose first answer drew nothing and went back': { micros: 30_000, run: async ({ save }) => {
    await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async (action) => {
      nowMaking({ kind: 'drawing', shareId: 's1' })
      await call('one', 20_000)
      if (!await mayTryAgain()) { markEmptyDrawing(); return }
      await call('two', 30_000)
      await save(action.actionId)
      workSaved()
    })
  } },
  'the searches for a presentation\'s pictures': { micros: null, run: async ({ save }) => {
    let group
    await runSearches({ feature: 'image-search', kind: 'imageSearch', userId: 'u1', estimateMicros: 10_000, makes: { kind: 'presentation' } }, async (one) => {
      group = one
      for (const ref of ['one', 'two']) await chargeMade({ ref, kind: 'imageSearch', costMicros: 5000 }, async () => ['found'])
    })
    await save(group.id)
    await delivered(group)
  } },
  'a request whose answer is all there is': { micros: 50_000, run: async ({ saved }) => {
    await runAIAction({ feature: 'workshop', userId: 'u1', allOrNothing: true }, async () => { await call('one', 20_000); await call('two', 30_000) })
    // (handed to the person: nothing is written, so closing its charges is the last thing before it, and is what counts)
    saved.set('answered', true)
  }, there: ({ w }) => w.events.size === 2 && open(w) === 0 },
}

for (const who of Object.keys(PAYERS)) {
  for (const [road, { run, micros, there: isThere = ({ saved }) => saved.size > 0 }] of Object.entries(ROADS)) {
    test(`${who}, ${road}: when all goes well it is charged once, nothing stays open, and nothing comes back later`, async () => {
      const one = await world(who)
      await run(one)
      await settled()
      const paid = theirs(one.w)
      if (micros) assert.deepEqual(paid, PAID(who, micros))
      else assert.notDeepEqual(paid, NOTHING[who])
      assert.deepEqual([open(one.w), marks(one.w)], [0, 0])
      assert.deepEqual(await later(one), { back: 0, kept: 0, unknown: 0 })
      assert.deepEqual(theirs(one.w), paid)
    })

    for (const [how, stops] of Object.entries({
      before: (gate) => gate,
      after: (gate) => ({ stop: gate }),
    })) {
      test(`${who}, ${road}: its server stops ${how} each step: what isn't there costs nothing, what is there stays paid, and a server that goes on hours later changes neither`, async () => {
        let reached = true, unmade = 0
        for (let n = 1; reached; n += 1) {
          assert.ok(n < 120)
          const one = await world(who)
          let steps = 0, goOn
          reached = false
          const gate = new Promise((resolve) => { goOn = resolve })
          const stopped = new Promise((resolve) => {
            one.at.step = (name) => { steps += 1; if (steps !== n) return null; reached = true; one.name = name; resolve('stopped'); return stops(gate) }
          })
          const running = run(one).then(() => 'through', (error) => error)
          assert.equal(await Promise.race([stopped, running]), reached ? 'stopped' : 'through')
          await new Promise((resolve) => { setTimeout(resolve, 2) })
          const there = isThere(one), label = `step ${n} (${one.name}), ${there ? 'there' : 'not there'}`
          const before = theirs(one.w)
          await later(one)
          assert.deepEqual(theirs(one.w), there ? before : NOTHING[who], label)
          if (!there) unmade += 1
          assert.equal(open(one.w), 0, label)
          if (one.w.wallet()) assert.equal(told(one.w), one.w.wallet().balanceMicros, `${label}: the ledger`)
          await later(one)
          assert.deepEqual(theirs(one.w), there ? before : NOTHING[who], `${label}: and not once more`)
          // it had only stood still, and goes on now: nothing it does charges a request that came back, and what is not charged yet may be
          const came = [...one.w.events.values()].filter((event) => event.givenBack).map(({ ref }) => ref)
          goOn()
          await running
          const now = [...one.w.events.values()].filter((event) => event.route !== 'absorbed').map(({ ref }) => ref)
          assert.ok(came.every((ref) => !now.includes(ref)), label)
          if (came.length && !now.length) assert.deepEqual(theirs(one.w), NOTHING[who], `${label}: it went on`)
        }
        assert.ok(unmade > 3, 'it was stopped before there was anything, more than once')
      })
    }
  }

  for (const [road, { run, micros }] of Object.entries(ROADS)) {
    test(`${who}, ${road}: a step to the database fails, or its answer is lost: what isn't there costs nothing in the end, and what is there never more than its price`, async () => {
      for (const lost of [false, true]) {
        let reached = true
        for (let n = 1; reached; n += 1) {
          assert.ok(n < 120)
          const one = await world(who)
          let steps = 0
          reached = false
          one.at.step = (name) => {
            steps += 1
            if (steps !== n) return null
            reached = true
            one.name = name
            const error = new Error('the database was away')
            if (lost) return { after: error }
            throw error
          }
          await run(one).catch(() => {})
          const there = one.saved.size > 0, label = `step ${n} (${one.name}), ${lost ? 'its answer lost' : 'failed'}, ${there ? 'there' : 'not there'}`
          await later(one)
          await later(one)
          await settled()
          const left = theirs(one.w)
          if (!there) assert.deepEqual(left, NOTHING[who], label)
          else {
            const most = micros ? PAID(who, micros) : null
            left.forEach((value, at) => {
              if (value === null) return
              const nothing = NOTHING[who][at]
              assert.ok(at < 2 ? value <= nothing && (!most || value >= most[at]) : value >= nothing && (!most || value <= most[at]), `${label}: ${left}`)
            })
          }
          assert.equal(open(one.w), 0, label)
        }
      }
    })
  }

  test(`${who}: given back at once when it came to nothing, and never a second time by the call tick`, async () => {
    const one = await world(who)
    let request
    await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'presentation' } }, async (action) => { request = action; await call('one', 20_000) })
    assert.deepEqual([open(one.w), theirs(one.w)], [1, PAID(who, 20_000)])
    assert.match(await giveBackRequest(request), /./)
    await delivered(request)
    await settled()
    assert.deepEqual([open(one.w), marks(one.w), theirs(one.w)], [0, 0, NOTHING[who]])
    assert.deepEqual(await later(one), { back: 0, kept: 0, unknown: 0 })
    assert.deepEqual(theirs(one.w), NOTHING[who])
  })

  test(`${who}: twenty-four servers look at the same moment: it is back once`, async () => {
    const one = await world(who)
    await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'presentation' } }, async () => { await call('one', 20_000); await call('two', 30_000) })
    one.at.now += OPEN_MOST_MS + 1
    await Promise.all(Array.from({ length: 24 }, () => giveBackOpen(one.w.io, one.at.now, one)))
    one.at.now += REFUND_QUIET_MS + 1
    await finishRefunds(one.w.io, one.at.now)
    assert.deepEqual([theirs(one.w), open(one.w), marks(one.w)], [NOTHING[who], 0, 0])
  })

  test(`${who}: it is there, and closing it failed: nothing comes back; this server tries again, and else the call tick closes it`, async () => {
    for (const again of [true, false]) {
      const one = await world(who), { closeCharges } = one.w.io
      one.w.io.closeCharges = async () => { throw new Error('the database was away') }
      await ROADS['a presentation, saved after its request has ended'].run(one)
      assert.equal(open(one.w), 2)
      one.w.io.closeCharges = closeCharges
      if (again) { await one.w.waiting.shift().fn(); assert.equal(open(one.w), 0) }
      assert.deepEqual(await later(one), { back: 0, kept: again ? 0 : 2, unknown: 0 })
      await settled()
      assert.deepEqual([theirs(one.w), open(one.w), marks(one.w)], [PAID(who, 50_000), 0, 0])
    }
  })
}

test('nobody can tell whether it is there: nothing is guessed, the others are looked at first, and it is asked again', async () => {
  const one = await world('a balance')
  let tells = false
  await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'something new' } }, async () => { await call('one', 20_000) })
  await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'presentation' } }, async () => { await call('two', 30_000) })
  const there = async ({ what }) => { if (what.kind !== 'presentation' && !tells) throw new Error('nobody here can tell'); return false }
  one.at.now += OPEN_MOST_MS + 1
  assert.deepEqual(await giveBackOpen(one.w.io, one.at.now, { there, most: 1 }), { back: 0, kept: 0, unknown: 1 })
  assert.deepEqual(await giveBackOpen(one.w.io, one.at.now + 1, { there, most: 1 }), { back: 1, kept: 0, unknown: 0 })
  assert.deepEqual(theirs(one.w), PAID('a balance', 20_000))
  tells = true
  assert.deepEqual(await giveBackOpen(one.w.io, one.at.now + OPEN_MOST_MS + 2, { there }), { back: 1, kept: 0, unknown: 0 })
  assert.deepEqual(theirs(one.w), NOTHING['a balance'])
  // the same by the app's own way of asking
  const own = await world('a balance')
  await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'never heard of' } }, async () => { await call('one', 20_000) })
  assert.deepEqual(await giveBackOpen(own.w.io, own.at.now + OPEN_MOST_MS + 1), { back: 0, kept: 0, unknown: 1 })
  checkThereWith('never heard of', async () => true)
  assert.deepEqual(await giveBackOpen(own.w.io, own.at.now + 2 * OPEN_MOST_MS + 2), { back: 0, kept: 1, unknown: 0 })
})

test('not before the longest a making can take, whatever anybody has used up today', async () => {
  const one = await world('a balance')
  await runAIAction({ feature: 'presentation', userId: 'u1', allOrNothing: true, makes: { kind: 'presentation' } }, async () => { await call('one', 20_000) })
  for (const key of [`user:u1:${dayKey(NOW)}`, `global:${dayKey(NOW)}`]) one.w.stores.counters.set(key, { ...one.w.stores.counters.get(key), givenBack: 9999, givenBackMicros: 1e12, absorbedMicros: 1e12, usesBack: 9999, unmadeMicros: 1e12 })
  assert.deepEqual(await giveBackOpen(one.w.io, one.at.now + OPEN_MOST_MS, one), { back: 0, kept: 0, unknown: 0 })
  assert.deepEqual(await giveBackOpen(one.w.io, one.at.now + OPEN_MOST_MS + 1, one), { back: 1, kept: 0, unknown: 0 })
  assert.deepEqual(theirs(one.w), NOTHING['a balance'])
})

test('a drawing of which nothing was seen to be saved is looked up, not believed; an empty one comes back at once', async () => {
  const one = await world('a balance')
  await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async () => { nowMaking({ kind: 'drawing', shareId: 's1' }); await call('one', 20_000) })
  assert.equal(open(one.w), 1)
  assert.deepEqual(await later(one), { back: 1, kept: 0, unknown: 0 })
  const two = await world('a balance')
  await runAIAction({ feature: 'generation', userId: 'u1', untilShown: true }, async () => { nowMaking({ kind: 'drawing', shareId: 's1' }); await call('one', 20_000); markEmptyDrawing() })
  assert.deepEqual([open(two.w), theirs(two.w)], [0, NOTHING['a balance']])
})

test('what is there already when it is charged is never open: one part of several, and a request that gives nothing back', async () => {
  const one = await world('a balance')
  await runAIAction({ feature: 'workshop', userId: 'u1', allOrNothing: true }, async () => { await call('one', 20_000); await partMade(); assert.equal(open(one.w), 0); await call('two', 30_000) })
  assert.deepEqual([open(one.w), theirs(one.w)], [0, PAID('a balance', 50_000)])
  const two = await world('a balance')
  await runAIAction({ feature: 'generation', userId: 'u1' }, async () => { await call('one', 20_000); assert.equal(open(two.w), 0) })
})

test('searches inside a request that waits are part of it: closed with it, and given back alone', async () => {
  for (const used of [true, false]) {
    const one = await world('a balance')
    await runAIAction({ feature: 'workshop', userId: 'u1', allOrNothing: true, ceilingMicros: 900_000 }, async () => {
      await call('one', 20_000)
      let group
      await runSearches({ feature: 'image-search', kind: 'imageSearch', userId: 'u1', estimateMicros: 5000, makes: { kind: 'presentation' } }, async (it) => { group = it; await chargeMade({ ref: 'two', kind: 'imageSearch', costMicros: 5000 }, async () => ['found']) })
      if (used) await delivered(group)
      else await giveBackSearches(group)
    })
    await settled()
    assert.deepEqual([open(one.w), marks(one.w), theirs(one.w)], [0, 0, PAID('a balance', used ? 25_000 : 20_000)])
    assert.deepEqual(await later(one), { back: 0, kept: 0, unknown: 0 })
  }
})

test('a task or a connected app: its slate, a suggestion or its task says whether the answer is there', async () => {
  const coll = () => createMemoryCollection('x', new Map())
  const runs = coll(), suggestions = coll(), tasks = coll(), there = createRunThere({ runs, suggestions, tasks })
  const what = { slateId: 's1', tokenId: 'agent:slatebox:t1', runId: 'r.1', taskId: 't1', keys: runKeys('agent:slatebox:t1', 'e1') }
  await tasks.insertOne({ _id: 't1', status: 'working' })
  await runs.insertOne({ _id: 'other', tokenId: what.tokenId, idempotencyKey: deriveKey(what.tokenId, 'e2', 0) })
  await suggestions.insertOne({ _id: 'other', slateId: 's1', runId: 'rx1' })
  assert.equal(await there({ what }), false)
  await runs.insertOne({ _id: 'mine', tokenId: what.tokenId, idempotencyKey: deriveKey(what.tokenId, 'e1', 0) })
  assert.equal(await there({ what }), true)
  assert.equal(await there({ what: { ...what, keys: null } }), false)
  await suggestions.insertOne({ _id: 'mine', slateId: 's1', runId: 'r.1' })
  assert.equal(await there({ what: { ...what, keys: null } }), true)
  for (const [status, is] of [['completed', true], ['input-required', true], ['failed', false], ['canceled', false], ['working', false]]) {
    await tasks.updateOne({ _id: 't1' }, { $set: { status } })
    assert.equal(await there({ what: { ...what, keys: null, runId: 'none' } }), is, status)
  }
  // an app's own run: the keys of its saves begin with its name
  await runs.insertOne({ _id: 'app', tokenId: 'connector:c1', idempotencyKey: 'r7:n1' })
  assert.equal(await there({ what: { slateId: 's2', tokenId: 'connector:c1', runId: 'r7', keys: 'r7:' } }), true)
  assert.equal(await there({ what: { slateId: 's2', tokenId: 'connector:c1', runId: 'r', keys: 'r:' } }), false)
})

test('everything that is saved after it was charged says so, carries the name of what paid, and is asked for by it', () => {
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const count = (text, pattern) => text.match(pattern)?.length ?? 0
  const decks = read('web/app/server/methods/presentations.js')
  assert.equal(count(decks, /makes: PRESENTATION/g), 4, 'Present, create_presentation, the pictures of either, and another picture for a step')
  assert.match(decks, /insertAsync\(\{\s+\.\.\.paidBy\(\),/)
  assert.match(decks, /\$set: \{ \.\.\.paidBy\(was\), \[SAVE_MARK\]/)
  assert.match(decks, /await delivered\(paid\.request\)/)
  assert.match(decks, /if \(got !== CHANGED_BETWEEN\) \{ await delivered\(found\.request\); return got \}/)
  const talk = read('web/app/server/methods/ai/processConversation.js')
  assert.equal(count(talk, /\.\.\.paidStamp\(\)/g), 3, 'a note, words that are the answer, words in the chat')
  assert.equal(count(talk, /workSaved\(\)/g), 2)
  assert.match(read('web/app/server/methods/openai.js'), /nowMaking\(\{ kind: 'drawing', shareId: opts\.shareId \}\)/)
  assert.match(read('web/app/server/methods/openai.js'), /if \(initialPrompt\) nowMaking\(\{ kind: 'opening', shareId \}\)/)
  const team = read('web/app/server/agents/teammate.mjs')
  assert.equal(count(team, /await made\(paid\)/g), 4, 'an answer in words, held for a yes, saved, and saved in part')
  assert.match(read('web/app/server/agents/meteor.js'), /nowMaking\(\{ kind: 'agentRun', \.\.\.run, keys:/)
  assert.match(read('enterprise/server/service.mjs'), /makes: \{ kind: 'agentRun', slateId: slate\._id, tokenId: agent\.tokenId, runId, keys: `\$\{runId\}:` \}/)
  assert.match(read('enterprise/server/service.mjs'), /else await delivered\(paidFor\)/)
  // (part of it placed, or a change made in the other app: what is there stays paid)
  assert.match(read('enterprise/server/service.mjs'), /return giveBackRequest\(paidFor\)\n\s+await delivered\(paidFor\)\n\s+return ''/)
  // an opening is looked up by its own name, which only the drawing it led to carries (nothing-made-road.test.mjs)
  assert.match(talk, /checkThereWith\('opening', \(\{ by, what \}\) => savedWith\(what\.shareId, \{ openedBy: by \}\)\)/)
  assert.match(read('enterprise/server/meteor.js'), /allOrNothing: true, makes \}, fn\)/)
  // every kind has somebody who can tell
  for (const [file, kind] of [['web/app/server/methods/ai/processConversation.js', 'drawing'], ['web/app/server/methods/ai/processConversation.js', 'opening'], ['web/app/server/agents/meteor.js', 'agentRun']]) assert.ok(read(file).includes(`checkThereWith('${kind}'`), kind)
  assert.match(decks, /checkThereWith\(PRESENTATION\.kind/)
  assert.match(read('web/app/server/metering/meteor.js'), /await giveBackOpen\(usageIo, now\)\.catch\([^\n]+\n\s+await finishRefunds\(usageIo, now\)/)
})

test('in a real database: a balance is charged, closed and given back by four servers at once, and says exactly what is so', { skip: mongoSkip(mongoUnavailable()) }, async (t) => {
  const { db, close } = await openDatabase('slatebox_open_charges_')
  t.after(close)
  const coll = (name) => db.collection(name)
  for (const [, spec, options] of sweeps.filter(([name]) => name === 'meterEvents')) await coll('events').createIndex(spec, options)
  await coll('ledger').createIndex({ idempotencyKey: 1 }, { unique: true })
  await coll('events').createIndex({ ref: 1 }, { unique: true })
  await coll('wallets').insertOne({ _id: 'user:u1', balanceMicros: START, refundableMicros: START, refunding: null, heldMicros: 0 })
  const day = dayKey(NOW), month = monthKey(NOW), at = NOW - OPEN_MOST_MS - 1
  const inc = (_id, fields) => coll('counters').updateOne({ _id }, { $inc: fields }, { upsert: true })
  const io = { ...createRefundRows({ coll }), inc }
  const event = (ref, route, by) => ({ ref, payerType: 'user', payerId: 'u1', kind: 'ai', feature: 'presentation', route, costMicros: 1000, chargeMicros: 1050, day, month, open: { at, by } })
  await coll('events').insertMany([...['b-gone', 'b-there', 'b-never'].map((by) => event(by, 'balance', by)), ...['f-gone', 'f-half', 'f-never'].map((by) => event(by, 'free', by))])
  for (const ref of ['b-gone', 'b-there']) await io.debitWallet('user:u1', 1050, event(ref, 'balance', ref))
  const rows = [`user:u1:${month}`, `user:u1:${day}`]
  await io.takeOnce(rows[0], 'f-gone', { aiMicros: 1000 }, at)
  await io.takeOnce(rows[1], 'f-gone', { freeMicros: 1000 }, at)
  await io.takeOnce(rows[0], 'f-half', { aiMicros: 1000 }, at)
  // the ledger never got its line for either: the one that is given back and the one that stays charged both have it in the end
  await coll('ledger').deleteMany({ idempotencyKey: { $in: ['spend:b-gone', 'spend:b-there'] } })
  await Promise.all(Array.from({ length: 4 }, () => giveBackOpen(io, NOW, { there: async ({ by }) => by === 'b-there' })))
  await finishRefunds(io, NOW + REFUND_QUIET_MS + 1)
  await new Promise((resolve) => { setTimeout(resolve, 100) })
  const wallet = await coll('wallets').findOne({ _id: 'user:u1' })
  assert.deepEqual([wallet.balanceMicros, wallet.refundableMicros, wallet.took ?? []], [START - 1050, START - 1050, []])
  assert.deepEqual((await coll('ledger').find({}).toArray()).map(({ idempotencyKey }) => idempotencyKey).sort(), ['giveback:b-gone', 'spend:b-gone', 'spend:b-there'])
  const [m, d] = await Promise.all(rows.map((_id) => coll('counters').findOne({ _id })))
  assert.deepEqual([m.aiMicros || 0, d.freeMicros || 0, m.took ?? [], d.took ?? []], [0, 0, [], []])
  assert.equal(await coll('events').countDocuments({ $or: [{ open: { $exists: true } }, { backOpen: { $exists: true } }] }), 0)
  // servers that stood still and go on now: what came back is not taken any more
  assert.equal((await io.debitWallet('user:u1', 1050, event('b-never', 'balance', 'b-never'))).debitedMicros, 0)
  for (const [row, field] of [[rows[0], 'aiMicros'], [rows[1], 'freeMicros']]) assert.equal(await io.takeOnce(row, 'f-never', { [field]: 1000 }, NOW), false)
  assert.equal(await io.takeOnce(rows[1], 'f-half', { freeMicros: 1000 }, NOW), false)
  assert.equal((await coll('wallets').findOne({ _id: 'user:u1' })).balanceMicros, START - 1050)
  assert.equal((await coll('counters').findOne({ _id: rows[1] })).freeMicros || 0, 0)
  await finishRefund(io, { ...event('b-gone', 'absorbed', 'b-gone'), absorbedFrom: 'balance', backOpen: {} }, NOW)
  assert.equal((await coll('wallets').findOne({ _id: 'user:u1' })).balanceMicros, START - 1050)
})

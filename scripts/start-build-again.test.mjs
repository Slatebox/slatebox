// A guest's free build of the day, asked for again after it stopped part way: the rest is the same build, what made nothing
// used nothing up, and what is no longer on the slate does not count either. The real meter and the real build
// (server/start/talk-build.mjs) over stand-ins for the slate, the drafting and the library.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { createTalkBuild } from '../web/app/server/start/talk-build.mjs'
import * as allowance from '../web/app/server/metering/allowance.mjs'
import { chargeProviderCall, partMade, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, route } from '../web/app/server/metering/policy.mjs'
import { parseComponentDraft } from '../web/app/server/methods/workshop-component-draft.mjs'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'

const FEATURE = 'start.build', FIELD = allowance.allowanceField(FEATURE), ADDRESS = '203.0.113.7'
const settings = () => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true })
const board = (name) => ({ kind: 'component', name, brief: `A board of ${name} steps: to do, doing and done.`, why: 'You asked for it.' })
const PLAN = { title: 'Onboarding', blurb: 'For new engineers.', boards: [board('First week'), board('First month')] }
const workshop = () => parseComponentDraft({
  version: 1, title: 'Path', lanes: [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing', capacity: 3 }, { id: 'done', label: 'Done' }],
  cards: ['Laptop', 'Read the code', 'First change', 'Pair', 'Ship a fix', 'Join on-call'].map((label, i) => ({ id: `c${i}`, label, laneId: 'todo' })), rules: [{ kind: 'one-step' }],
})
const weak = () => Object.assign(new Error('That board did not come out well.'), { code: 'weak_draft', status: 422 })

let refs = 0
/** One day of one guest: their slates, the meter, and as many servers as a test needs. draft(n): runs as the n-th board is drafted. */
async function day({ user = { _id: 'gus', isAnonymous: true }, person = { anonymous: true }, feature = FEATURE } = {}) {
  let at = NOW
  const clock = () => at
  const w = await meterWorld({ person, settings: settings(), address: ADDRESS, clock })
  const slates = new Map(), held = {}, field = allowance.allowanceField(feature)
  const slate = (id, plan = PLAN) => slates.set(id, { talk: { v: 1, brief: 'onboarding', state: 'talk', summary: 'For new engineers.', plan }, boards: [] }).get(id)
  let drafted = 0, away = false
  const server = (draft = () => {}) => createTalkBuild({
    now: clock,
    loadUser: async () => user,
    talkOf: async (_, id) => (slates.has(id) ? structuredClone(slates.get(id).talk) : null),
    // as server/start/meteor.js allowedFor: whether one may start, in the meter's words
    allowed: async (_, shareId) => {
      const said = route({ kind: 'ai', feature, person: { id: user._id, emailVerified: true, ...person }, keys: {}, usage: w.usage(user._id, shareId && { feature, of: `talk-${shareId}` }), wallets: { personal: null }, estimateMicros: 10_000, global: { freeMicros: 0 }, settings: settings(), now: clock() })
      if (!said.ok) throw Object.assign(new Error(said.message), { status: 403, code: said.code })
    },
    unkept: (_, stays) => allowance.giveBackUnkept?.(w.io, { feature, day: `user:${user._id}:${dayKey(clock())}`, stays }, clock()),
    lock: async () => { if (held.at) return null; const mine = held.at = {}; return async () => { if (held.at === mine) held.at = null } },
    run: (_, fn, shareId) => runAIAction({ feature, userId: user._id, estimateMicros: 10_000, allOrNothing: true, ...(shareId && { sameUse: `talk-${shareId}` }) }, fn),
    draft: async () => {
      if (away) throw Object.assign(new Error('This took too long.'), { code: 'timeout' })
      drafted += 1
      await chargeProviderCall({ ref: `again-${refs++}`, provider: 'p', model: 'm', usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 }, costMicros: 2000 })
      await draft(drafted)
      return workshop()
    },
    partMade,
    library: { saveMade: async () => ({ itemId: `item${drafted}` }) },
    addBoard: async ({ shareId }) => { const id = `b${drafted}`; slates.get(shareId).boards.push(id); return { boardId: id } },
    leftOf: async (_, id) => (slates.has(id) ? { talk: structuredClone(slates.get(id).talk), boards: slates.get(id).boards.length } : null),
    setTalk: async (id, patch) => { Object.assign(slates.get(id).talk, structuredClone(patch)) },
    facts: async () => '',
  })
  const press = (build, shareId) => build.build({ userId: user._id }, { shareId })
  const used = () => w.stores.counters.get(`user:${user._id}:${dayKey(clock())}`)?.[field] || 0
  const usedHere = () => w.stores.counters.get(`address:${user.isAnonymous ? 'guest:' : ''}${ADDRESS}:${dayKey(clock())}`)?.[field] || 0
  return { w, slate, slates, server, press, used, usedHere, count: () => drafted, away: (is) => { away = is }, later: (ms) => { at += ms }, serverGone: () => { held.at = null; at += 6 * 60_000 } }
}
const once = (n, fn) => { let left = true; return (at) => { if (left && at === n) { left = false; return fn() } } }
const settled = () => new Promise((done) => setTimeout(done, 60))

test('the second board fails: asked for again, the rest is the same build, and the first is not made twice', async () => {
  const d = await day(), it = d.slate('one')
  const server = d.server(once(2, () => { throw weak() }))
  await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  assert.deepEqual([it.boards.length, d.used()], [1, 1], 'one board is there, and today\'s build is used')
  const out = await d.press(server, 'one')
  assert.deepEqual([out.boards, it.boards.length, it.talk.state, d.count()], [2, 2, 'built', 3])
  assert.deepEqual([d.used(), d.usedHere()], [1, 1], 'one build, for them and for their network')
  // it is whole now, so the next is another build
  d.slate('two')
  await assert.rejects(d.press(server, 'two'), { code: 'guest' })
})

test('the rest fails again and again: it stays the same build until it is there', async () => {
  const d = await day(), it = d.slate('one')
  let fails = 3
  const server = d.server((n) => { if (n > 1 && fails-- > 0) throw weak() })
  for (let i = 0; i < 3; i += 1) await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  await d.press(server, 'one')
  assert.deepEqual([it.boards.length, it.talk.state, d.used(), d.usedHere()], [2, 'built', 1, 1])
})

test('the first board runs out of time: nothing was made, so nothing is used up, here or on another slate', async () => {
  const d = await day(), it = d.slate('one')
  const server = d.server(once(1, () => { throw Object.assign(new Error('This took too long.'), { code: 'timeout' }) }))
  await assert.rejects(d.press(server, 'one'), { code: 'timeout' })
  assert.deepEqual([d.used(), d.usedHere(), it.boards.length], [0, 0, 0])
  d.slate('two')
  assert.equal((await d.press(server, 'two')).boards, 2)
  assert.equal(d.used(), 1)
})

test('the server goes away while the first board is made: asked for again, it is built, on this slate or on another', async () => {
  for (const next of ['one', 'two']) {
    const d = await day()
    d.slate('one')
    d.press(d.server(() => new Promise(() => {})), 'one').catch(() => {})
    await settled()
    d.serverGone()
    const it = next === 'one' ? d.slates.get('one') : d.slate('two')
    assert.equal((await d.press(d.server(), next)).boards, 2, next)
    assert.deepEqual([it.boards.length, d.used()], [2, 1], next)
  }
})

test('the server goes away while the second board is made: the rest is the same build, another slate is another one', async () => {
  const d = await day(), it = d.slate('one')
  d.press(d.server((n) => (n === 2 ? new Promise(() => {}) : null)), 'one').catch(() => {})
  await settled()
  d.serverGone()
  assert.equal(it.boards.length, 1)
  d.slate('two')
  await assert.rejects(d.press(d.server(), 'two'), { code: 'guest' }, 'its first board stayed on the slate')
  assert.equal((await d.press(d.server(), 'one')).boards, 2)
  assert.deepEqual([it.boards.length, d.used()], [2, 1])
})

test('a build still at work is never given back, though its lock ran out', async () => {
  const d = await day()
  d.slate('one')
  d.press(d.server(() => new Promise(() => {})), 'one').catch(() => {})
  await settled()
  d.serverGone()
  d.later(-3 * 60_000)
  d.slate('two')
  await assert.rejects(d.press(d.server(), 'two'), { code: 'guest' })
  assert.equal(d.used(), 1)
})

test('a board put on the slate a moment before its server went away counts, though the talk does not list it yet', async () => {
  const d = await day(), it = d.slate('one')
  d.press(d.server(() => new Promise(() => {})), 'one').catch(() => {})
  await settled()
  it.boards.push('b1')
  it.talk.placing = true
  d.serverGone()
  d.slate('two')
  await assert.rejects(d.press(d.server(), 'two'), { code: 'guest' })
})

test('a board that was put on the slate counts, wherever it is now: off the slate, or with its slate in the trash', async () => {
  const d = await day(), it = d.slate('one')
  const server = d.server(once(2, () => { throw weak() }))
  await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  it.boards.length = 0
  d.slate('two')
  await assert.rejects(d.press(server, 'two'), { code: 'guest' })
  it.trashed = true
  await assert.rejects(d.press(server, 'two'), { code: 'guest' })
  assert.equal(d.used(), 1)
})

test('the server went away before the first board, and asked again it is drawn instead: nothing was made, nothing is used up', async () => {
  const d = await day(), it = d.slate('one')
  d.press(d.server(() => new Promise(() => {})), 'one').catch(() => {})
  await settled()
  d.serverGone()
  const out = await d.press(d.server(once(2, () => { throw weak() })), 'one')
  assert.deepEqual([out.boards, Boolean(out.drawBrief), it.talk.state, it.boards.length], [0, true, 'built', 0])
  d.slate('two')
  assert.equal((await d.press(d.server(), 'two')).boards, 2)
  assert.equal(d.used(), 1)
})

test('five tries a day that the agent answered, then a sentence with the way on and no draft; the next day it goes on', async () => {
  const d = await day(), it = d.slate('one')
  const server = d.server((n) => { if (n > 1 && n < 8) throw weak() })
  for (let i = 0; i < 5; i += 1) await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  assert.equal(d.count(), 6)
  const message = 'This build was tried five times today and could not be finished. Save your work with a free account to keep going. Everything you made comes with you.'
  for (let i = 0; i < 2; i += 1) await assert.rejects(d.press(server, 'one'), { code: 'guest', message })
  assert.deepEqual([d.count(), d.used(), it.boards.length], [6, 1, 1])
  d.later(24 * 3600_000)
  await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  assert.equal((await d.press(server, 'one')).boards, 2)
})

test('the agent away is no try: seven presses, nothing used, and it builds as soon as the agent is back', async () => {
  const d = await day(), it = d.slate('one')
  d.away(true)
  for (let i = 0; i < 7; i += 1) await assert.rejects(d.press(d.server(), 'one'), { code: 'timeout' })
  d.away(false)
  assert.equal((await d.press(d.server(), 'one')).boards, 2)
  assert.deepEqual([it.boards.length, d.used()], [2, 1])
})

test('signed in: the words name the ways on, a new slate goes on, and who pays another way is not held at five', async () => {
  const person = { included: false, pro: false }, d = await day({ user: { _id: 'ann' }, person, feature: 'personal.build' })
  d.slate('one')
  const server = d.server((n) => { if (n > 1 && n < 7) throw weak() })
  for (let i = 0; i < 5; i += 1) await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  await assert.rejects(d.press(server, 'one'), (error) => error.message.startsWith('This build was tried five times today and could not be finished. Keep going with Pro or your own key, start a new slate, or try again tomorrow.'))
  d.slate('two')
  assert.equal((await d.press(server, 'two')).boards, 2)
  assert.equal(allowance.usedUpWords('personal.build', { ownKeys: false }, 'tried'), 'This build was tried five times today and could not be finished. Keep going with Pro, start a new slate, or try again tomorrow.')
  Object.assign(person, { included: true, pro: true })
  assert.equal((await d.press(server, 'one')).boards, 2)
})

test('two of the same build at once, its lock run out: the one that fails gives nothing back once the other made it, whichever ends first', async () => {
  for (const failsFirst of [true, false]) {
    const d = await day(), it = d.slate('one')
    let fail, make
    const first = d.press(d.server(() => new Promise((_, no) => { fail = () => no(new Error('Lost.')) })), 'one').catch(() => 'failed')
    await settled()
    d.serverGone()
    const second = d.press(d.server(once(2, () => new Promise((yes) => { make = yes }))), 'one')
    await settled()
    if (failsFirst) { fail(); await first; make(); await second } else { make(); await second; fail(); await first }
    assert.equal(await first, 'failed')
    assert.deepEqual([it.boards.length, d.used(), d.usedHere()], [2, 1, 1], String(failsFirst))
  }
})

test('a page left while it was being made: the build ends without it and counts once, whatever becomes of its boards', async () => {
  const d = await day(), it = d.slate('one')
  // nobody waits for the answer
  d.press(d.server(), 'one').catch(() => {})
  await settled()
  assert.deepEqual([it.boards.length, it.talk.state, d.used()], [2, 'built', 1])
  assert.equal((await d.press(d.server(), 'one')).built, true, 'their page, opened again, is told it is built')
  it.boards.length = 0
  d.slate('two')
  await assert.rejects(d.press(d.server(), 'two'), { code: 'guest' }, 'a whole build counts, as it always did')
  assert.equal(d.used(), 1)
})

test('a slate in the trash whose build ended before its first board does not count; one gone for good, which nobody can look at, does', async () => {
  const d = await day()
  d.slate('one')
  d.press(d.server(() => new Promise(() => {})), 'one').catch(() => {})
  await settled()
  d.serverGone()
  const server = d.server(), one = d.slates.get('one')
  d.slates.delete('one')
  d.slate('two')
  await assert.rejects(d.press(server, 'two'), { code: 'guest' })
  d.slates.set('one', { ...one, trashed: true })
  assert.equal((await d.press(server, 'two')).boards, 2)
  assert.equal(d.used(), 1)
})

test('a signed-in person\'s builds of the day are counted the same way', async () => {
  const d = await day({ user: { _id: 'ann' }, person: { included: false, pro: false }, feature: 'personal.build' }), it = d.slate('one')
  const server = d.server(once(2, () => { throw weak() }))
  await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  await d.press(server, 'one')
  assert.deepEqual([it.boards.length, d.used(), d.usedHere()], [2, 1, 1])
})

test('two uses are never taken for one name, nor one given back twice, however many ask at once', async () => {
  const { w } = await day(), now = NOW, row = `user:gus:${dayKey(now)}`
  const hold = (of) => allowance.holdAllowance(w.io, { feature: FEATURE, of, perDay: 3, perAddress: 150, keys: { day: row, global: 'g', address: 'a' }, ceilingMicros: 10, estimateMicros: 1, globalCap: 1e9, now })
  const holds = await Promise.all([hold('talk-a'), hold('talk-b')])
  assert.ok(holds.every(({ ok }) => ok))
  const again = await hold('talk-a')
  assert.deepEqual([again.ok, again.uses, w.stores.counters.get(row)[FIELD], w.stores.counters.get('a')[FIELD]], [true, null, 2, 2])
  // it fails, having made nothing: the use taken for its first part stays, for whoever took it to give back
  await allowance.releaseAllowance(w.io, Object.assign(again, { nothingMade: true }), { ok: false }, now)
  assert.equal(w.stores.counters.get(row)[FIELD], 2)
  const back = () => allowance.giveBackUnkept(w.io, { feature: FEATURE, day: row, stays: async (of) => of !== 'talk-a' }, now)
  assert.equal((await Promise.all([back(), back(), back()])).reduce((sum, n) => sum + n), 1)
  assert.equal(w.stores.counters.get(row)[FIELD], 1)
  // a name that is none is a use like any other
  for (const of of ['talk a', 'talk.a', '$a', '', 5, 'x'.repeat(61)]) assert.deepEqual(Object.keys((await hold(of)).uses?.day ?? { [FIELD]: 1 }), [FIELD], String(of))
})

test('the next day the rest is that day\'s build', async () => {
  const d = await day(), it = d.slate('one')
  const server = d.server(once(2, () => { throw weak() }))
  await assert.rejects(d.press(server, 'one'), { code: 'weak_draft' })
  d.later(24 * 3600_000)
  assert.equal((await d.press(server, 'one')).boards, 2)
  assert.deepEqual([it.boards.length, d.used()], [2, 1])
})

test('wiring: the app names the slate to the meter, for the look before and for the build', () => {
  const server = readFileSync(new URL('../web/app/server/start/meteor.js', import.meta.url), 'utf8')
  const talk = server.slice(server.indexOf('function createAppTalkBuild'))
  assert.match(talk, /allowed: \(user, shareId\) => allowedFor\(user, buildFeature\(user\), `talk-\$\{shareId\}`\)/)
  assert.match(talk, /sameUse: `talk-\$\{shareId\}`/)
  // (the trash holds its slates apart from the others: trash/core.mjs)
  assert.match(server, /await Slates\.findOneAsync\(mine, leftIn\(\)\) \?\? \(await SlateTrash\.findOneAsync\(mine, leftIn\('slate\.'\)\)\)\?\.slate\n/)
  assert.match(talk, /unkept: \(user, stays\) => giveBackUnkept\(meterIo, /)
})

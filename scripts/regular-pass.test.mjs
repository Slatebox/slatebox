// The regular pass (link-protection/regular-pass.mjs): every half minute, one batched read of what every open feed's access
// rests on, and only the changed ones asked again.
// Run: node --test scripts/regular-pass.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRegularPass } from '../web/app/server/link-protection/regular-pass.mjs'

// a print as common/relay-seat-prints.mjs makes it: the slate's part first, with its sharingRevision
const printOf = (revision, extra = '') => JSON.stringify([JSON.stringify([{ sharingRevision: revision }]), extra])

function world(more = {}) {
  let clock = 0
  const state = new Map() // slateId → print
  const reads = []
  const errors = []
  let failNext = false
  const prints = async (feeds) => {
    reads.push(feeds.length)
    if (failNext) { failNext = false; throw new Error('database away') }
    return new Map(feeds.map((one) => [one, state.get(one.slateId) ?? null]))
  }
  const pass = createRegularPass({ prints, now: () => clock, onError: (error) => errors.push(error.message), ...more })
  const asked = []
  const sub = async (_id, sharingRevision, options = {}) => pass.add({ slate: { _id, sharingRevision }, userId: 'reader', ...options }, async () => { asked.push(_id) })
  return { pass, state, sub, asked, errors, reads, tick: (ms) => { clock += ms }, failNext: () => { failNext = true } }
}

test('every open slate is watched; a quiet half minute asks nobody, a changed print asks that one', async () => {
  const w = world()
  for (const id of ['a', 'b']) w.state.set(id, printOf(1))
  w.state.set('never-shared', printOf(undefined))
  await w.sub('a', 1)
  await w.sub('b', 1)
  await w.sub('never-shared', undefined)
  assert.equal(w.pass.size(), 3)
  assert.deepEqual(w.asked, [], 'nothing changed since they opened')
  w.tick(20_000)
  assert.equal(await w.pass.look(), 0, 'not half a minute yet')
  w.tick(10_000)
  w.reads.length = 0
  assert.equal(await w.pass.look(), 0)
  assert.deepEqual(w.reads, [3], 'one read for them all')
  w.state.set('b', printOf(1, 'the team changed'))
  w.tick(30_000)
  assert.equal(await w.pass.look(), 1)
  assert.deepEqual(w.asked, ['b'])
  w.state.delete('a')
  w.tick(30_000)
  assert.equal(await w.pass.look(), 1, 'a slate that is gone')
})

test('the feeds one person has on a slate are read once, and read together in parts', async () => {
  const w = world()
  const feeds = []
  for (let i = 0; i < 300; i += 1) {
    w.state.set(`s${i}`, printOf(1))
    for (let feed = 0; feed < 4; feed += 1) feeds.push(w.sub(`s${i}`, 1))
  }
  await Promise.all(feeds)
  await w.sub('s0', 1, { userId: 'other' })
  w.reads.length = 0
  w.tick(30_000)
  await w.pass.look()
  assert.deepEqual(w.reads, [250, 51])
  w.state.set('s7', printOf(2))
  w.tick(30_000)
  assert.equal(await w.pass.look(), 4, 'each of its feeds is asked')
})

test('a new feed is asked at once only when its slate changed since it opened', async () => {
  const w = world()
  w.state.set('a', printOf(3))
  await w.sub('a', 2)
  assert.deepEqual(w.asked, ['a'])
  await w.sub('gone', 1)
  assert.deepEqual(w.asked, ['a', 'gone'])
  await w.sub('gone too', undefined)
  assert.deepEqual(w.asked, ['a', 'gone', 'gone too'])
  const early = world()
  early.state.set('a', printOf(1))
  await early.sub('a', undefined)
  assert.deepEqual(early.asked, ['a'], 'shared for the first time meanwhile')
})

test('a first read that fails: the next pass reads it and asks it, and later changes are caught too', async () => {
  const w = world()
  w.state.set('a', printOf(1))
  w.failNext()
  await w.sub('a', 1)
  assert.deepEqual(w.asked, ['a'], 'asked when its print could not be read')
  w.tick(30_000)
  assert.equal(await w.pass.look(), 1, 'read at the next pass, and asked: nothing it opened with is known')
  w.state.set('a', printOf(1, 'changed'))
  w.tick(30_000)
  assert.equal(await w.pass.look(), 1)
  w.tick(30_000)
  assert.equal(await w.pass.look(), 0, 'and quiet after')
})

test('a pass that cannot read is tried again at the next look, and loses no change', async () => {
  const w = world()
  w.state.set('a', printOf(1))
  await w.sub('a', 1)
  w.state.set('a', printOf(1, 'changed'))
  w.tick(30_000)
  w.failNext()
  assert.equal(await w.pass.look(), 0)
  assert.deepEqual(w.errors, ['database away'])
  assert.equal(await w.pass.look(), 1)
})

test('a feed whose right shows in no print is asked at every pass', async () => {
  const w = world()
  let every = true
  w.state.set('a', printOf(1))
  await w.sub('a', 1, { every: () => every })
  for (let i = 0; i < 2; i += 1) { w.tick(30_000); assert.equal(await w.pass.look(), 1) }
  every = false
  w.tick(30_000)
  assert.equal(await w.pass.look(), 0)
})

test('other checks run with the pass; one that fails or never answers stops neither the rest nor the next pass', { timeout: 5000 }, async () => {
  const w = world({ within: 20 })
  let ran = 0
  w.pass.also(() => { throw new Error('mine') })
  w.pass.also(() => new Promise(() => {}))
  const out = w.pass.also(() => { ran += 1 })
  w.state.set('stuck', printOf(1))
  w.state.set('a', printOf(1))
  await w.pass.add({ slate: { _id: 'stuck', sharingRevision: 1 } }, () => new Promise(() => {}))
  await w.sub('a', 1)
  for (const id of ['stuck', 'a']) w.state.set(id, printOf(2))
  w.tick(30_000)
  const first = w.pass.look()
  w.tick(30_000)
  assert.equal(await w.pass.look(), 0, 'never two at once')
  assert.equal(await first, 2)
  assert.deepEqual(w.asked, ['a'])
  assert.deepEqual(w.errors.sort(), ['mine', 'no answer in time'])
  out()
  await w.pass.look()
  assert.equal(ran, 1)
})

test('a feed that stops is no longer asked', async () => {
  const w = world()
  w.state.set('a', printOf(1))
  const stop = await w.sub('a', 1)
  stop()
  w.state.set('a', printOf(2))
  w.tick(30_000)
  assert.equal(await w.pass.look(), 0)
  assert.deepEqual(w.asked, [])
})

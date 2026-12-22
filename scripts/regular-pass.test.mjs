// The regular pass (link-protection/regular-pass.mjs): once a minute, one batched read of every watched subscription's
// print, and only the changed ones asked again; only a school's slates are watched.
// Run: node --test scripts/regular-pass.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRegularPass } from '../web/app/server/link-protection/regular-pass.mjs'
import { memoryCollection } from './sharing-test-stores.mjs'

// a print as common/relay-seat-prints.mjs makes it: the slate's part first, with its sharingRevision
const printOf = (revision, extra = '') => JSON.stringify([JSON.stringify([{ sharingRevision: revision }]), extra])

async function world() {
  let clock = 0
  const projects = memoryCollection([{ _id: 'class-drive', rootId: 'class-drive', roster: { classId: 'c1' } }, { _id: 'plain', rootId: 'plain' }])
  const users = memoryCollection([{ _id: 'kid', classroom: { student: true } }, { _id: 'grown' }])
  const state = new Map() // slateId → print
  let reads = 0
  let failNext = false
  const prints = async (subs) => {
    reads += 1
    if (failNext) { failNext = false; throw new Error('database away') }
    return new Map(subs.map((one) => [one, state.get(one.slateId) ?? null]))
  }
  const pass = createRegularPass({ prints, projects, users, now: () => clock })
  const asked = []
  const sub = async (slate) => pass.add({ slate, userId: 'reader' }, async () => { asked.push(slate._id) })
  return { pass, state, sub, asked, tick: (ms) => { clock += ms }, reads: () => reads, failNext: () => { failNext = true } }
}

test('only a class\'s or a student\'s slates are watched; a quiet minute asks nobody, a changed print asks that one', async () => {
  const w = await world()
  for (const id of ['inclass', 'kids', 'plainone']) w.state.set(id, printOf(1))
  await w.sub({ _id: 'inclass', userId: 'grown', projectId: 'class-drive', sharingRevision: 1 })
  await w.sub({ _id: 'kids', userId: 'kid', sharingRevision: 1 })
  await w.sub({ _id: 'plainone', userId: 'grown', projectId: 'plain', sharingRevision: 1 })
  assert.equal(w.pass.size(), 2)
  assert.deepEqual(w.asked, [], 'nothing changed since they opened')
  w.tick(30_000)
  assert.equal(await w.pass.look(), 0, 'not a minute yet')
  w.tick(30_000)
  const before = w.reads()
  assert.equal(await w.pass.look(), 0)
  assert.equal(w.reads(), before + 1, 'one read for them all')
  w.state.set('kids', printOf(1, 'the roster changed'))
  w.tick(60_000)
  assert.equal(await w.pass.look(), 1)
  assert.deepEqual(w.asked, ['kids'])
})

test('a new subscription is asked at once only when its slate changed since it opened', async () => {
  const w = await world()
  w.state.set('kids', printOf(3))
  await w.sub({ _id: 'kids', userId: 'kid', sharingRevision: 2 })
  assert.deepEqual(w.asked, ['kids'])
})

test('a first read that fails: the next pass reads it and asks it, and later changes are caught too', async () => {
  const w = await world()
  w.state.set('kids', printOf(1))
  w.failNext()
  await w.sub({ _id: 'kids', userId: 'kid', sharingRevision: 1 })
  assert.deepEqual(w.asked, ['kids'], 'asked when its print could not be read')
  w.tick(60_000)
  assert.equal(await w.pass.look(), 1, 'read at the next pass, and asked: nothing it opened with is known')
  w.state.set('kids', printOf(1, 'changed'))
  w.tick(60_000)
  assert.equal(await w.pass.look(), 1)
  assert.deepEqual(w.asked, ['kids', 'kids', 'kids'])
  w.tick(60_000)
  assert.equal(await w.pass.look(), 0, 'and quiet after')
})

test('a slate first opened outside a class and then moved into one is watched when opened again', async () => {
  const w = await world()
  w.state.set('moved', printOf(1))
  await w.sub({ _id: 'moved', userId: 'grown', projectId: 'plain', sharingRevision: 1 })
  assert.equal(w.pass.size(), 0)
  await w.sub({ _id: 'moved', userId: 'grown', projectId: 'class-drive', sharingRevision: 1 })
  assert.equal(w.pass.size(), 1)
})

test('a subscription that stops is no longer asked', async () => {
  const w = await world()
  w.state.set('kids', printOf(1))
  const stop = await w.sub({ _id: 'kids', userId: 'kid', sharingRevision: 1 })
  stop()
  w.state.set('kids', printOf(2))
  w.tick(60_000)
  assert.equal(await w.pass.look(), 0)
  assert.deepEqual(w.asked, [])
})

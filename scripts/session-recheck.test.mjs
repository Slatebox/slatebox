// The per-server session recheck (web/app/server/common/session-recheck.mjs), run by the regular pass's timer: it closes a
// signed-in connection whose login token is no longer on its account, or whose account is gone or turned off, and closes no
// one when the token is still there, when the read fails or does not answer in time, or when the connection signed in again.
// Pure module, so it is driven here with fake sessions, token lookup, read and timers.
// Run: node --test scripts/session-recheck.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createSessionRecheck, MAX_IDS } from '../web/app/server/common/session-recheck.mjs'

// row = { id, userId, connToken, account } ; account = { tokens:[hashed...], isDisabled } or undefined (gone).
const row = (id, userId, connToken, account) => ({ id, userId, connToken, account })

function harness(rows, { failFirst = 0 } = {}) {
  const closed = []
  const errors = []
  let reads = 0
  const recheck = createSessionRecheck({
    sessions: () => rows.map((r) => ({ id: r.id, userId: r.userId, close: () => closed.push(r.id) })),
    loginTokenOf: (id) => rows.find((r) => r.id === id)?.connToken ?? null,
    readUsers: async (ids) => {
      reads += 1
      if (reads <= failFirst) throw new Error('database away')
      const map = new Map()
      for (const id of ids) {
        const acct = rows.find((r) => r.userId === id && r.account !== undefined)?.account
        if (acct) map.set(id, { isDisabled: acct.isDisabled === true, hashed: new Set(acct.tokens || []) })
      }
      return map
    },
    onError: (e) => errors.push(e),
  })
  return { recheck, closed, errors, readsNow: () => reads }
}

test('token still in the account: kept', async () => {
  const { recheck, closed, errors } = harness([row('c1', 'u1', 'hA', { tokens: ['hA', 'hB'] })])
  const r = await recheck.pass()
  assert.deepEqual(closed, [])
  assert.equal(r.read, true)
  assert.equal(errors.length, 0)
})

test('token gone (pulled from the account): closed', async () => {
  const { recheck, closed } = harness([row('c1', 'u1', 'hGONE', { tokens: ['hB'] })])
  await recheck.pass()
  assert.deepEqual(closed, ['c1'])
})

test('account turned off: closed even though the token is still listed', async () => {
  const { recheck, closed } = harness([row('c1', 'u1', 'hA', { tokens: ['hA'], isDisabled: true })])
  await recheck.pass()
  assert.deepEqual(closed, ['c1'])
})

test('account deleted (read returns no row for it): closed', async () => {
  const { recheck, closed } = harness([row('c1', 'u1', 'hA', undefined)])
  await recheck.pass()
  assert.deepEqual(closed, ['c1'])
})

test('a failing read closes no one and says read:false', async () => {
  const { recheck, closed, readsNow } = harness([row('c1', 'u1', 'hGONE', { tokens: ['hB'] })], { failFirst: 1 })
  const r = await recheck.pass()
  assert.deepEqual(closed, [])
  assert.equal(r.read, false)
  assert.equal(readsNow(), 1)
})

test('database away then back: nobody closed while away; the right one closed once it returns', async () => {
  const { recheck, closed } = harness([
    row('stale', 'u1', 'hGONE', { tokens: ['hB'] }),
    row('good', 'u2', 'hC', { tokens: ['hC'] }),
  ], { failFirst: 1 })
  const away = await recheck.pass()
  assert.equal(away.read, false)
  assert.deepEqual(closed, [])
  const back = await recheck.pass()
  assert.equal(back.read, true)
  assert.deepEqual(closed, ['stale'])
})

test('a read that never answers times out, closes no one, and says read:false', async () => {
  const closed = []
  const errors = []
  let fire = null
  const recheck = createSessionRecheck({
    sessions: () => [{ id: 'c1', userId: 'u1', close: () => closed.push('c1') }],
    loginTokenOf: () => 'hGONE',
    readUsers: () => new Promise(() => {}), // never answers
    setTimer: (fn) => { fire = fn; return 1 },
    clearTimer: () => {},
    onError: (e) => errors.push(e),
  })
  const p = recheck.pass()
  await Promise.resolve() // let pass() reach the read
  assert.equal(typeof fire, 'function', 'a read timeout was armed')
  fire() // the read-timeout fires
  const r = await p
  assert.equal(r.read, false)
  assert.deepEqual(closed, [])
  assert.equal(errors.length, 1)
})

test('a token renewed in the same moment: the connection carries the new token and the account has it, so kept', async () => {
  const { recheck, closed } = harness([
    row('renewing', 'u1', 'hNEW', { tokens: ['hOLD', 'hNEW'] }),
    row('renewed', 'u2', 'hNEW2', { tokens: ['hNEW2'] }),
  ])
  await recheck.pass()
  assert.deepEqual(closed, [])
})

test('a connection that signed out and in again while the read was on its way is left alone', async () => {
  const closed = []
  let token = 'hGONE' // judged with the old token, which the account no longer lists
  const recheck = createSessionRecheck({
    sessions: () => [{ id: 'c1', userId: 'u1', close: () => closed.push('c1') }],
    loginTokenOf: () => token,
    // the read takes a moment; meanwhile the same connection signs in again and now carries a fresh token
    readUsers: async (ids) => { token = 'hNEW'; return new Map(ids.map((id) => [id, { isDisabled: false, hashed: new Set(['hB']) }])) },
  })
  const r = await recheck.pass()
  assert.deepEqual(closed, [], 'the re-signed-in connection (now a different token) is not closed')
  assert.equal(r.closed, 0)
})

test('a guest (no userId) is skipped: no read, no close', async () => {
  const { recheck, closed, readsNow } = harness([row('guest', null, null, undefined)])
  const r = await recheck.pass()
  assert.deepEqual(closed, [])
  assert.equal(r.checked, 0)
  assert.equal(readsNow(), 0)
})

test('a signed-in connection carrying no token is left to Meteor: no read, no close', async () => {
  const { recheck, closed, readsNow } = harness([row('leaving', 'u2', null, { tokens: ['hX'] })])
  const r = await recheck.pass()
  assert.deepEqual(closed, [])
  assert.equal(r.checked, 0)
  assert.equal(readsNow(), 0)
})

test('look() never runs two passes at once; otherwise each call runs (the shared timer decides how often)', async () => {
  let hold = true
  let release = null
  const answer = new Map([['u1', { isDisabled: false, hashed: new Set(['hA']) }]])
  const recheck = createSessionRecheck({
    sessions: () => [{ id: 'c1', userId: 'u1', close() {} }],
    loginTokenOf: () => 'hA',
    readUsers: () => (hold ? new Promise((r) => { release = () => r(answer) }) : Promise.resolve(answer)),
    setTimer: () => 0, // no real read-timeout in the test
    clearTimer: () => {},
  })
  const first = recheck.look() // starts a pass, awaiting the read
  await Promise.resolve()
  assert.deepEqual(await recheck.look(), { ran: false, busy: true }, 'a second look while one runs does nothing')
  hold = false
  release() // the first read answers
  assert.equal((await first).ran, true)
  assert.equal((await recheck.look()).ran, true, 'once the first finishes, the next look runs')
})

test('500 connections on one server: time for one pass, and the batched read count', async () => {
  const N = 500
  const rows = Array.from({ length: N }, (_, i) => row(`c${i}`, `u${i}`, 'hA', { tokens: ['hA'] }))
  let readCalls = 0
  let readIds = 0
  const recheck = createSessionRecheck({
    sessions: () => rows.map((r) => ({ id: r.id, userId: r.userId, close() {} })),
    loginTokenOf: () => 'hA',
    readUsers: async (ids) => { readCalls += 1; readIds += ids.length; return new Map(ids.map((id) => [id, { isDisabled: false, hashed: new Set(['hA']) }])) },
  })
  const t0 = process.hrtime.bigint()
  const r = await recheck.pass()
  const ms = Number(process.hrtime.bigint() - t0) / 1e6
  console.log(`[session-recheck] 500 conns, one pass: checked=${r.checked} readCalls=${readCalls} readIds=${readIds} ms=${ms.toFixed(3)}`)
  assert.equal(r.checked, N)
  assert.equal(readCalls, 1, 'one batched read (500 fits in one $in at MAX_IDS)')
  assert.equal(readIds, N)
  assert.ok(ms < 50)
})

test('more than MAX_IDS connections: read in more than one batched query', async () => {
  const rows = Array.from({ length: 1200 }, (_, i) => row(`c${i}`, `u${i}`, 'hGONE', { tokens: ['hB'] }))
  const reads = []
  let closed = 0
  const recheck = createSessionRecheck({
    sessions: () => rows.map((r) => ({ id: r.id, userId: r.userId, close: () => { closed += 1 } })),
    loginTokenOf: () => 'hGONE',
    readUsers: async (ids) => { reads.push(ids.length); return new Map(ids.map((id) => [id, { isDisabled: false, hashed: new Set(['hB']) }])) },
    maxIds: MAX_IDS,
  })
  await recheck.pass()
  assert.equal(closed, 1200)
  assert.deepEqual(reads, [500, 500, 200])
})

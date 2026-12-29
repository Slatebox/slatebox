// The self-hosted server's side of the one-click upgrade and the paid move (owner, 2026-12-16), without
// Meteor (web/app/server/selfhost-options/upgrade.mjs, service.mjs, imports/api/common/selfhost-upgrade.mjs):
// - the quantity: the people who have joined this server, never a guest, a disabled account, an
//   invitation not yet accepted or a student; counted here, never taken from the browser;
// - the license: kept only when it checks out offline as this server's bought on-prem key (host,
//   signature, kind, id); a bad key changes nothing; renewals and seat changes arrive through refresh
//   and syncPeople;
// - payment first: a move is refused (payment_required) until Slatebox Cloud says it is paid; an open,
//   declined or canceled payment moves nothing; a Cloud team that already has Business moves at once;
// - the words: short, plain, US spelling, "agent" not "AI", and no figure of our own.
// Run: node --test scripts/selfhost-upgrade.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createUpgradeService, planOf, serverSeats, UpgradeError } from '../web/app/server/selfhost-options/upgrade.mjs'
import { createMoveService, memoryFlows, MoveError } from '../web/app/server/selfhost-options/service.mjs'
import { signLicense } from '../web/app/server/enterprise-license.mjs'
import { CONNECT_PATHS } from '../web/app/imports/api/common/connect-protocol.mjs'
import { MOVE_ACTION, UPGRADE_ACTION, moneyText, quantityLine, upgradeOn, upgradeWords } from '../web/app/imports/api/common/selfhost-upgrade.mjs'
import { generateKeyPairSync } from 'node:crypto'

// Cloud's signing key for these tests (as fake-slatebox-cloud.mjs testSigner makes it, without its Express import:
// the self-host CI job installs no express at the root).
function testSigner(kid = 'test-cloud-2026') {
  const pair = generateKeyPairSync('ed25519')
  return {
    kid,
    privateKey: pair.privateKey,
    privatePem: pair.privateKey.export({ type: 'pkcs8', format: 'pem' }),
    spki: pair.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    get keys() {
      return { [kid]: this.spki }
    },
  }
}

const signer = testSigner()
const NOW = Date.parse('2026-12-16T12:00:00Z')
const HOST = 'boards.acme.test'
const ATTEMPT = '0b3f2c1e-8d4a-4f6b-9c2d-1e2f3a4b5c6d'
const key = (over = {}) => signLicense({ id: 'onprem_sub_1', licensee: 'Acme', kind: 'on-prem', seats: 7, term: 'month', issuedAt: '2026-12-16', expiresAt: '2027-01-15', hosts: [HOST], ...over }, { kid: signer.kid, privateKey: signer.privateKey })

const joined = (id, extra = {}) => ({ _id: id, emails: [{ address: `${id}@acme.test`, verified: true }], ...extra })

test('the quantity: people who joined, never guests, disabled accounts, open invitations or students', () => {
  const users = [
    joined('ana'), joined('bo'),
    { _id: 'pw', emails: [{ address: 'pw@acme.test', verified: false }], services: { password: { bcrypt: 'x' } } },
    { _id: 'invited', emails: [{ address: 'inv@acme.test', verified: false }] },
    joined('guest', { isAnonymous: true }),
    joined('gone', { isDisabled: true }),
    joined('kid', { classroom: { student: true } }),
  ]
  assert.equal(serverSeats(users), 3)
  assert.equal(serverSeats([]), 1, 'at least one')
})

function world({ paired = true, answers = {}, seats = 7, moveSeats = 4 } = {}) {
  const sent = []
  const row = { value: null }
  const client = {
    get: async (path) => { sent.push(['GET', path]); return answers[path] ?? {} },
    post: async (path, body) => { sent.push(['POST', path, body]); const a = answers[path]; return typeof a === 'function' ? a(body) : a ?? {} },
  }
  const service = createUpgradeService({
    connection: async () => ({ paired, client }),
    isServerAdmin: async (userId) => userId === 'alice',
    countSeats: async () => seats,
    moveSeats: async () => ({ seats: moveSeats, turnedOff: [] }),
    store: { get: async () => row.value, set: async (fields) => { row.value = { ...row.value, ...fields } } },
    host: HOST,
    keys: signer.keys,
    now: () => NOW,
  })
  return { service, sent, row }
}

test('the checkout: the server counts the people; only an administrator; Cloud must be paired', async () => {
  const w = world({ answers: { [CONNECT_PATHS.upgradeCheckout]: (body) => ({ clientSecret: 'cs_secret', sessionId: 'cs_test_1', publishableKey: 'pk_test', offer: { interval: body.interval, unitAmount: 800, currency: 'usd', seats: body.seats } }) } })
  const answer = await w.service.checkout('alice', { kind: 'server', interval: 'year', attemptId: ATTEMPT, seats: 9999 })
  assert.deepEqual(w.sent.at(-1), ['POST', CONNECT_PATHS.upgradeCheckout, { kind: 'server', interval: 'year', seats: 7, attemptId: ATTEMPT }], 'seats counted here, the browser\'s ignored')
  assert.equal(answer.seats, 7)
  await w.service.checkout('alice', { kind: 'move', interval: 'month', attemptId: ATTEMPT })
  assert.equal(w.sent.at(-1)[2].seats, 4, 'a move pays for the team being moved')
  await assert.rejects(w.service.checkout('bob', { kind: 'server', interval: 'month', attemptId: ATTEMPT }), (e) => e.code === 'admin_required')
  await assert.rejects(w.service.checkout('alice', { kind: 'server', interval: 'week', attemptId: ATTEMPT }), (e) => e.code === 'invalid_request')
  await assert.rejects(w.service.checkout('alice', { kind: 'server', interval: 'month', attemptId: 'x' }), (e) => e.code === 'invalid_request')
  const unpaired = world({ paired: false })
  await assert.rejects(unpaired.service.checkout('alice', { kind: 'server', interval: 'month', attemptId: ATTEMPT }), (e) => e instanceof UpgradeError && e.code === 'not_paired')
})

test('the license: kept only when it checks out here; a key for another host, a forged one or a trial changes nothing', async () => {
  const good = await key()
  assert.deepEqual(planOf(good, { host: HOST, keys: signer.keys, now: NOW }), { active: true, grace: false, seats: 7, term: 'month', expiresAt: '2027-01-15', licenseId: 'onprem_sub_1' })
  assert.equal(planOf(good, { host: 'other.test', keys: signer.keys, now: NOW }), null)
  assert.equal(planOf(good, { host: HOST, now: NOW }), null, 'not signed by Slatebox\'s key: refused')
  assert.equal(planOf(await key({ trial: true, id: 'trial_1' }), { host: HOST, keys: signer.keys, now: NOW }), null, 'a free trial is not a bought upgrade')
  assert.equal(planOf(await key({ kind: 'cloud' }), { host: HOST, keys: signer.keys, now: NOW }), null)
  assert.equal(planOf(good, { host: HOST, keys: signer.keys, now: Date.parse('2027-02-20T00:00:00Z') }), null, 'past its end and grace')
  assert.equal(planOf(good, { host: HOST, keys: signer.keys, now: Date.parse('2027-01-20T00:00:00Z') }).grace, true)

  const forged = good.slice(0, -4) + 'AAAA'
  const w = world({ answers: { [CONNECT_PATHS.upgradeConfirm]: { paid: true, kind: 'server', license: { key: forged } } } })
  await assert.rejects(w.service.confirm('alice', { kind: 'server', sessionId: 'cs_test_1' }), (e) => e.code === 'bad_license')
  assert.equal(w.row.value, null, 'nothing kept')
})

test('confirm: only Cloud\'s paid counts; a paid upgrade turns the plan on', async () => {
  const good = await key()
  let paid = false
  const w = world({ answers: { [CONNECT_PATHS.upgradeConfirm]: () => (paid ? { paid: true, kind: 'server', license: { key: good } } : { paid: false, status: 'open' }) } })
  assert.deepEqual(await w.service.confirm('alice', { kind: 'server', sessionId: 'cs_test_1' }), { paid: false, status: 'open' })
  assert.equal(await w.service.plan(), null)
  paid = true
  const done = await w.service.confirm('alice', { kind: 'server', sessionId: 'cs_test_1' })
  assert.equal(done.paid, true)
  assert.equal(done.plan.seats, 7)
  assert.equal((await w.service.status('alice')).plan.active, true)
  await assert.rejects(w.service.confirm('alice', { kind: 'move', sessionId: 'cs_test_1' }), (e) => e.code === 'not_yours', 'a server payment never counts as a move')
  await assert.rejects(w.service.confirm('alice', { kind: 'server', sessionId: 'pi_123' }), (e) => e.code === 'invalid_request')
})

test('renewals and seat changes: refresh keeps a newer key, syncPeople tells Cloud the new count', async () => {
  const first = await key()
  const renewed = await key({ expiresAt: '2027-02-15' })
  const w = world({ seats: 9, answers: { [CONNECT_PATHS.upgradeLicense]: { license: { key: renewed } }, [CONNECT_PATHS.upgradeSeats]: async (body) => ({ license: { key: await key({ seats: body.seats }) } }) } })
  await w.service.activate(first)
  assert.equal((await w.service.refresh()).expiresAt, '2027-02-15')
  const changed = await w.service.syncPeople()
  assert.deepEqual(changed, { changed: true, from: 7, to: 9 })
  assert.deepEqual(w.sent.find((s) => s[1] === CONNECT_PATHS.upgradeSeats), ['POST', CONNECT_PATHS.upgradeSeats, { seats: 9 }])
  assert.equal((await w.service.plan()).seats, 9)
  assert.deepEqual(await w.service.syncPeople(), { changed: false }, 'nothing to change')
})

test('payment first: no move starts until Cloud says it is paid; a declined or canceled payment moves nothing', async () => {
  let paidAnswer = { paid: false, status: 'open' }
  const w = world({ answers: { [CONNECT_PATHS.upgradeConfirm]: () => paidAnswer } })
  const started = []
  const flows = memoryFlows()
  const moves = createMoveService({
    cloud: { origin: 'https://app.slatebox.com', deviceAuthorize: async () => { started.push('sign-in'); return { device_code: 'd', user_code: 'ABCD-EFGH', verification_uri: 'https://app.slatebox.com/device', expires_in: 600, interval: 5 } }, deviceToken: async () => new Promise(() => {}) },
    flows,
    isServerAdmin: async (userId) => userId === 'alice',
    preflight: async () => ({ team: { name: 'Acme' }, members: 4, slates: 2 }),
    exportStream: async () => { started.push('export'); return null },
    install: { label: HOST },
    paid: () => w.service.movePaid(),
    sleep: () => new Promise(() => {}),
  })
  // nothing paid: refused, nothing signed in, nothing exported, no flow written
  await assert.rejects(moves.startMove('alice'), (e) => e instanceof MoveError && e.code === 'payment_required' && e.status === 402)
  assert.deepEqual(started, [])
  assert.equal(flows.rows.size, 0)
  // the card was declined (Stripe kept the session open): still nothing
  assert.equal((await w.service.confirm('alice', { kind: 'move', sessionId: 'cs_test_9' })).paid, false)
  await assert.rejects(moves.startMove('alice'), (e) => e.code === 'payment_required')
  assert.deepEqual(started, [])
  // paid: the move starts
  paidAnswer = { paid: true, kind: 'move', seats: 4 }
  assert.deepEqual(await w.service.confirm('alice', { kind: 'move', sessionId: 'cs_test_9' }), { paid: true, kind: 'move' })
  const flow = await moves.startMove('alice')
  assert.equal(flow.state, 'signing_in')
  assert.deepEqual(started, ['sign-in'])
  // once that move went live its payment is used up: another team on this server pays for its own people
  await w.service.moveSpent()
  assert.equal(await w.service.movePaid(), false)
  assert.equal((await w.service.status('alice')).movePaid, false)
})

test('a Cloud team that already has Business needs no payment: the move may start', async () => {
  const w = world({ answers: { [CONNECT_PATHS.upgradeCheckout]: { covered: true } } })
  assert.equal(await w.service.movePaid(), false)
  const answer = await w.service.checkout('alice', { kind: 'move', interval: 'month', attemptId: ATTEMPT })
  assert.equal(answer.covered, true)
  assert.equal(await w.service.movePaid(), true)
  // a server upgrade answer never marks a move paid
  const s = world({ answers: { [CONNECT_PATHS.upgradeCheckout]: { covered: true } } })
  await s.service.checkout('alice', { kind: 'server', interval: 'month', attemptId: ATTEMPT })
  assert.equal(await s.service.movePaid(), false)
})

test('who gets the offer: self-hosted only, on by default, off with either switch', () => {
  assert.equal(upgradeOn({ public: { edition: 'self-host' } }), true)
  assert.equal(upgradeOn({}), true)
  assert.equal(upgradeOn({ public: { edition: 'cloud' } }), false)
  assert.equal(upgradeOn({ public: { selfhostUpgrade: false } }), false)
  assert.equal(upgradeOn({ public: { selfhostDoMore: false } }), false)
})

test('the words: short, plain, US spelling, "agent" not "AI"; amounts only as Stripe gives them', () => {
  assert.equal(UPGRADE_ACTION, 'Upgrade this server')
  assert.equal(MOVE_ACTION, 'Move your team')
  for (const w of upgradeWords()) {
    assert.doesNotMatch(w, /\bAI\b/, w)
    assert.doesNotMatch(w, /colour|organis|licence|behaviour|cancelled|favourite/i, w)
    assert.doesNotMatch(w, /\$\s?\d/, `${w}: no figure of our own`)
    assert.ok(w.length <= 140, w)
  }
  assert.equal(moneyText(800, 'usd'), '$8.00')
  assert.equal(quantityLine({ seats: 7, unitAmount: 800, currency: 'usd', interval: 'month' }), '7 people × $8.00 a month')
  assert.equal(quantityLine({ seats: 1, unitAmount: 8000, currency: 'usd', interval: 'year' }), '1 person × $80.00 a year')
})

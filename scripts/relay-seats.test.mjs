// Who is in a slate's live room follows who may be there (web/app/server/common/relay-seats.mjs): run as Meteor
// runs it, on the real methods and the real slate rule. Every way of changing someone's access is one row below.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { readRoomToken, verifyRoomToken, RELAY_TOKEN_SHORT_SECONDS } from '../web/app/server/common/relay-token.mjs'
import { controlUrl, createRelayControl, signControlMessage } from '../web/app/server/common/relay-control.mjs'

const KEYS = { publicKey: 'pk-test', secretKey: 'sk-test-relay-secret' }
meteor.Meteor.settings.slateboxAPI = { ...KEYS }
meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public, wsUrl: 'ws://relay.invalid' }

// The relay, as the app reaches it: what it was sent.
let relay = { sent: [], answer: () => ({ status: 200, text: async () => '{"ok":true,"control":1}' }) }
const open = (message) => JSON.parse(Buffer.from(message.split('.')[0], 'base64url').toString('utf8'))
const realFetch = globalThis.fetch
globalThis.fetch = async (url, options) => {
  if (!String(url).startsWith('http://relay.invalid')) return realFetch(url, options)
  relay.sent.push({ url: String(url), ...open(options.body) })
  return relay.answer()
}
await import('../web/app/server/methods/collaborators.js')
const { createRelaySeats, FULL_MS, HERE_MS, KEEP_SECONDS, LOOK_MS, REPEAT_MS } = await import('../web/app/server/common/relay-seats.mjs')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
relaySeats.stop()
const { db } = meteor
const hash = 'hash-of-session'
const session = { resume: { loginTokens: [{ hashedToken: hash }, { hashedToken: 'another' }] } }
meteor.loginToken('conn-person', hash)

beforeEach(async () => {
  meteor.resetDb()
  relay = { sent: [], answer: () => ({ status: 200, text: async () => '{"ok":true,"control":1}' }) }
  await db.users.insertMany([
    { _id: 'owner', orgId: 'team1', emails: [{ address: 'owner@example.com' }] },
    { _id: 'person', orgId: 'team1', emails: [{ address: 'person@example.com' }], services: session },
  ])
  await db.projects.insertMany([
    { _id: 'drive', rootId: 'drive', parentId: null, ownerId: 'owner' },
    { _id: 'folder', rootId: 'drive', parentId: 'drive', ownerId: 'owner' },
    { _id: 'other', rootId: 'other', parentId: null, ownerId: 'owner' },
  ])
  await db.projectAccess.insertMany([
    { _id: 'g1', projectId: 'drive', kind: 'user', userId: 'person', role: 'editor' },
  ])
  await db.slates.insertMany([
    { _id: 's1', shareId: 'share1', userId: 'owner', projectId: 'folder', options: { id: 'room1', isPrivate: true } },
    { _id: 's2', shareId: 'share2', userId: 'owner', options: { id: 'room2', isUnlisted: true } },
    { _id: 's3', shareId: 'share3', userId: 'owner', options: { id: 'room3', isPrivate: true } },
    { _id: 's4', shareId: 'share4', userId: 'owner', orgId: 'team1', options: { id: 'room4', isPrivate: true } },
    { _id: 's5', shareId: 'share5', userId: 'owner', projectId: 'team-drive', options: { id: 'room5', isPrivate: true } },
  ])
  await db.projects.insertOne({ _id: 'team-drive', rootId: 'team-drive', parentId: null, ownerId: 'owner', orgId: 'team1' })
  await db.projectAccess.insertOne({ _id: 'g2', projectId: 'team-drive', kind: 'team', orgId: 'team1', role: 'editor' })
  await db.slateAccess.insertMany([
    { _id: 'link', slateId: 's2', type: 'unlisted', owningUserId: 'owner', accessKey: 'key2', slateAccessPermissionId: 'EDIT' },
    { _id: 'invite', slateId: 's3', type: 'private', owningUserId: 'owner', userId: 'person', accessKey: 'key3', slateAccessPermissionId: 'EDIT' },
  ])
})

const connection = { id: 'conn-person', clientAddress: '127.0.0.1' }
const joins = (args, ctx = { userId: 'person', connection }) => meteor.call('collaborators.init', ctx, { id: 'visitor-1', ...args })
const nonce = (details) => readRoomToken(details.wsParams.token).n
const ends = () => relay.sent.flatMap((message) => message.ends ?? [])
const look = async () => { await relaySeats.look() }

// [what happens, the slate it is asked for, what the server stores when it does, the role that is left]
const WAYS = [
  ['made a viewer of the project', { shareId: 'share1' }, () => db.projectAccess.updateOne({ _id: 'g1' }, { $set: { role: 'viewer' } }), 'read'],
  ['made a commenter of the project', { shareId: 'share1' }, () => db.projectAccess.updateOne({ _id: 'g1' }, { $set: { role: 'commenter' } }), 'read'],
  ['removed from the project', { shareId: 'share1' }, () => db.projectAccess.deleteOne({ _id: 'g1' }), 'none'],
  ['a student removed from the class (the roster takes the grant alone)', { shareId: 'share1' }, () => db.projectAccess.deleteMany({ userId: 'person' }), 'none'],
  ['removed from the team', { shareId: 'share5' }, () => db.users.updateOne({ _id: 'person' }, { $unset: { orgId: '' } }), 'none'],
  ['the team no longer has the project', { shareId: 'share5' }, () => db.projectAccess.deleteOne({ _id: 'g2' }), 'none'],
  ['the project deleted', { shareId: 'share1' }, async () => { await db.projects.deleteMany({ rootId: 'drive' }); await db.projectAccess.deleteMany({ projectId: 'drive' }) }, 'none'],
  ['the class archived', { shareId: 'share1' }, () => db.projects.updateOne({ _id: 'drive' }, { $set: { lastTerm: true } }), 'read'],
  ['the slate moved to another project', { shareId: 'share1' }, () => db.slates.updateOne({ _id: 's1' }, { $set: { projectId: 'other' } }), 'none'],
  ['the slate taken out of its project', { shareId: 'share1' }, () => db.slates.updateOne({ _id: 's1' }, { $set: { projectId: null } }), 'none'],
  ['the slate in the trash', { shareId: 'share1' }, () => db.slates.deleteOne({ _id: 's1' }), 'none'],
  ['the slate made private', { shareId: 'share2', routeKey: 'key2' }, () => db.slates.updateOne({ _id: 's2' }, { $set: { 'options.isUnlisted': false, 'options.isPrivate': true } }), 'none'],
  ['the link changed to view', { shareId: 'share2', routeKey: 'key2' }, () => db.slateAccess.updateOne({ _id: 'link' }, { $set: { slateAccessPermissionId: 'READ' } }), 'read'],
  ['the link turned off', { shareId: 'share2', routeKey: 'key2' }, () => db.slateAccess.deleteOne({ _id: 'link' }), 'none'],
  ['the link given a new address', { shareId: 'share2', routeKey: 'key2' }, () => db.slateAccess.updateOne({ _id: 'link' }, { $set: { accessKey: 'key2b' } }), 'none'],
  ['the link given a password', { shareId: 'share2', routeKey: 'key2' }, () => db.slateAccess.updateOne({ _id: 'link' }, { $set: { guard: { passwordStamp: 'x' } } }), 'none'],
  ['the invitation revoked', { shareId: 'share3' }, () => db.slateAccess.deleteOne({ _id: 'invite' }), 'none'],
  ['the invitation changed to view', { shareId: 'share3' }, () => db.slateAccess.updateOne({ _id: 'invite' }, { $set: { slateAccessPermissionId: 'READ' } }), 'read'],
  ['the account deleted', { shareId: 'share1' }, () => db.users.deleteOne({ _id: 'person' }), 'none'],
  ['the account turned off', { shareId: 'share1' }, () => db.users.updateOne({ _id: 'person' }, { $set: { isDisabled: true } }), 'none'],
  ['signed out everywhere', { shareId: 'share1' }, () => db.users.updateOne({ _id: 'person' }, { $set: { 'services.resume.loginTokens': [] } }), 'none'],
  ['signed out here', { shareId: 'share1' }, () => db.users.updateOne({ _id: 'person' }, { $set: { 'services.resume.loginTokens': [{ hashedToken: 'another' }] } }), 'none'],
  // as a sync writes it (roster/service.mjs): the teacher's roster row archived, then their classes' projects and slates
  // asked again (askAgainOf), so the seat ends at the next look; the class still names them (roster/departed.mjs)
  ['the class\'s teacher went off the school roster', { shareId: 'share1' }, async () => {
    const at = new Date()
    await db.rosterConnections.insertOne({ _id: 'conn1', source: 'oneroster', scope: 'district', ownerUserId: 'owner', adminUserIds: [] })
    await db.rosterClasses.insertOne({ _id: 'class1', connectionId: 'conn1', externalId: 'k1', teacherUserId: 'person', projectId: 'drive', orgId: 'team1', coTeacherIds: [], studentIds: [] })
    await db.rosterIdentities.insertOne({ _id: 'row1', connectionId: 'conn1', externalId: 't1', role: 'teacher', userId: 'person', archivedAt: at })
    await db.projects.updateMany({ rootId: 'drive' }, { $inc: { sharingRevision: 1 } })
    await db.slates.updateMany({ projectId: { $in: ['drive', 'folder'] } }, { $inc: { sharingRevision: 1 } })
  }, 'none'],
]
for (const [what, ask, change, left] of WAYS) {
  test(`${what}: the next look tells the relay and the page`, async (t) => {
    const details = await joins(ask)
    assert.equal(details.relayRole, 'write')
    const told = []
    const seat = await meteor.subscribe('collaborators.seat', { userId: 'person', connection }, { id: 'visitor-1', ...ask })
    const roleShown = () => seat.docs[0]?.role
    t.after(() => seat.stop())
    told.push(roleShown())
    await look()
    assert.deepEqual(ends(), [], 'nothing changed, nothing is sent')
    await change()
    await look()
    const mine = ends().filter((end) => end.n === nonce(details))
    assert.equal(mine.length, 1)
    assert.equal(mine[0].role, left)
    assert.equal(mine[0].room, verifyRoomToken(details.wsParams.token, { room: mine[0].room, secretFor: () => KEYS.secretKey }).room)
    assert.ok(mine[0].until >= readRoomToken(details.wsParams.token).exp + 60, 'held for as long as the token could open anything')
    told.push(roleShown())
    assert.deepEqual(told, ['write', left])
  })
}

test('an API token revoked: the seat it was given ends', async () => {
  const { seatIssued } = await import('../web/app/server/common/relay-seats-meteor.js')
  const { createRelayLive } = await import('../web/app/server/common/relay-live.mjs')
  const { relayStores } = await import('../web/app/server/common/relay-seats-meteor.js')
  await db.slateApiTokens.insertOne({ _id: 'tok', userId: 'person', revokedAt: null })
  const live = createRelayLive({ stores: relayStores, loadUser: (id) => db.users.findOne({ _id: id }), settings: () => meteor.Meteor.settings, issued: seatIssued })
  const seat = await live.live({ userId: 'person', shareId: 'share1', tokenId: 'tok' })
  assert.equal(seat.exp, readRoomToken(seat.token).exp, 'its end is as documented: 15 minutes')
  await look()
  assert.deepEqual(ends(), [])
  await db.slateApiTokens.updateOne({ _id: 'tok' }, { $set: { revokedAt: Date.now() } })
  await look()
  assert.deepEqual(ends().map(({ n, role }) => [n, role]), [[readRoomToken(seat.token).n, 'none']])
})

test('nobody else\'s seat is touched, and access given back is told to the page', async (t) => {
  const owner = await joins({ shareId: 'share1' }, { userId: 'owner' })
  const person = await joins({ shareId: 'share1' })
  const seat = await meteor.subscribe('collaborators.seat', { userId: 'person', connection }, { id: 'visitor-1', shareId: 'share1' })
  const shown = () => seat.docs[0]?.role
  t.after(() => seat.stop())
  await db.projectAccess.updateOne({ _id: 'g1' }, { $set: { role: 'viewer' } })
  await look()
  const here = [nonce(owner), nonce(person)]
  assert.deepEqual(ends().map((end) => end.n).filter((n) => here.includes(n)), [nonce(person)])
  await db.projectAccess.updateOne({ _id: 'g1' }, { $set: { role: 'editor' } })
  await look()
  assert.equal(shown(), 'write')
  const again = await joins({ shareId: 'share1' })
  await look()
  assert.ok(!ends().some((end) => end.n === nonce(again)), 'the new token stands')
})

test('a renewal: the access rule is asked again, and the connection carries on only with a token of ours', async () => {
  const first = await joins({ shareId: 'share1' })
  const renew = (pass) => meteor.call('collaborators.refresh', { userId: 'person', connection }, { id: 'visitor-1', shareId: 'share1', pass })
  const next = await renew(first.wsParams.token)
  await new Promise((resolve) => setImmediate(resolve))
  const renews = () => relay.sent.flatMap((message) => message.renews ?? [])
  const claims = readRoomToken(next.wsParams.token)
  assert.deepEqual(renews(), [{ n: nonce(first), room: 'room1', to: claims.n, role: 'write', s: claims.s, exp: claims.exp }])
  assert.equal(next.wsParams.exp, claims.s, 'the page renews by the short limit')
  assert.ok(claims.exp - claims.s >= 700 && claims.s - Date.now() / 1000 <= RELAY_TOKEN_SHORT_SECONDS)
  // (one signature in 1,024 ends in AA by itself)
  const forged = first.wsParams.token.slice(0, -2) + (first.wsParams.token.endsWith('AA') ? 'BB' : 'AA')
  for (const pass of [undefined, 'x.y', forged, (await joins({ shareId: 'share2', routeKey: 'key2' })).wsParams.token]) await renew(pass)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(renews().length, 1)
  await db.projectAccess.deleteOne({ _id: 'g1' })
  assert.equal((await renew(first.wsParams.token)).wsParams, null)
})

test('a slate\'s picture keeps its token to the end', async () => {
  const claims = readRoomToken((await joins({ shareId: 'share1', readOnly: true })).wsParams.token)
  assert.equal(claims.s, undefined)
  assert.equal(claims.role, 'read')
})

// ---------------------------------------------------------------- the ledger alone, on a clock
const ledger = (over = {}) => {
  const world = { at: 1_000_000_000_000, role: 'write', print: 'a', sent: [], answer: 'ok', checks: 0, ...over }
  const seats = createRelaySeats({
    now: () => world.at,
    check: async (ask) => { world.checks += 1; if (world.role === 'broken' || (world.fails && ask.userId === world.fails)) throw new Error('away'); return world.role === 'none' ? { code: 'no-access' } : { code: 'ok', role: world.role, room: 'r', slateId: 's' } },
    prints: async (list) => { if (world.print === 'broken') throw new Error('away'); return new Map(list.map((seat) => [seat, world.print])) },
    post: async (message) => { world.sent.push(message); return world.answer },
  })
  const exp = world.at / 1000 + 900
  seats.issued({ userId: 'u', shareId: 'x' }, { code: 'ok', role: 'write', room: 'r', slateId: 's' }, { n: 'n1', exp, soft: world.at / 1000 + 180 })
  const said = () => world.sent.flatMap((message) => message.ends ?? [])
  return { world, seats, said, exp }
}

test('a message that was not answered is sent again at the next look, then again until the token has run out', async () => {
  const { world, seats, said, exp } = ledger({ answer: 'failed' })
  await seats.look()
  Object.assign(world, { role: 'none', print: 'b' })
  for (let i = 0; i < 3; i += 1) { world.at += 1500; await seats.look() }
  assert.equal(said().length, 3, 'every look until the relay answers')
  world.answer = 'ok'
  world.at += 1500; await seats.look()
  world.at += 1500; await seats.look()
  assert.equal(said().length, 4, 'answered')
  world.at += REPEAT_MS; await seats.look()
  assert.equal(said().length, 5, 'and again, for a relay that restarted')
  world.at = (exp + 61) * 1000
  await seats.look()
  assert.equal(said().length, 5)
  assert.deepEqual(seats.size(), { seats: 0, over: 0 })
})

test('a check that cannot be made ends nobody\'s access, and is made again', async () => {
  const { world, seats, said } = ledger()
  await seats.look()
  Object.assign(world, { role: 'broken', print: 'b' })
  world.at += 1500; await seats.look()
  world.print = 'broken'
  world.at += 1500; await seats.look()
  assert.equal(said().length, 0)
  Object.assign(world, { role: 'none', print: 'b' })
  world.at += 1500; await seats.look()
  assert.equal(said().length, 1)
})

test('a change the access fields do not show is seen within a minute', async () => {
  const { world, seats, said } = ledger()
  await seats.look()
  world.role = 'read'
  world.at += FULL_MS - 1000; await seats.look()
  assert.equal(said().length, 0)
  world.at += 1000; await seats.look()
  assert.deepEqual(said().map((end) => end.role), ['read'])
})

test('a token issued on an answer older than the last look is asked about at the next', async () => {
  const { world, seats, said, exp } = ledger()
  await seats.look()
  Object.assign(world, { role: 'none', print: 'b' })
  world.at += 1500; await seats.look()
  seats.issued({ userId: 'u', shareId: 'x' }, { code: 'ok', role: 'write', room: 'r', slateId: 's' }, { n: 'n2', exp, soft: null })
  world.at += 1500; await seats.look()
  assert.ok(said().some((end) => end.n === 'n2' && end.role === 'none'))
})

test('a page that cannot renew: this server carries its connection on while its person may stay, to the token\'s own end', async () => {
  const { world, seats, said, exp } = ledger()
  const kept = () => world.sent.flatMap((message) => message.renews ?? [])
  const start = world.at
  let soft = start / 1000 + 180
  let least = Infinity
  while (world.at < (exp - 1) * 1000) {
    const before = kept().length
    await seats.look()
    if (kept().length > before) soft = kept().at(-1).s
    if (soft < exp) least = Math.min(least, soft - world.at / 1000)
    world.at += LOOK_MS
  }
  assert.ok(kept().length > 5 && kept().length < 12, String(kept().length))
  assert.ok(least > 60, `never near its end: ${least}`)
  assert.ok(kept().every((one) => one.n === 'n1' && one.to === 'n1' && one.role === 'write' && one.exp === exp && one.s <= exp))
  assert.equal(said().length, 0)
})

test('a connection is carried on for nobody whose access ended, and not beyond three minutes from the last yes', async () => {
  const { world, seats } = ledger({ answer: 'ok' })
  const kept = () => world.sent.flatMap((message) => message.renews ?? [])
  world.at += 100000; await seats.look()
  assert.deepEqual(kept().map((one) => one.s), [Math.floor(world.at / 1000) + KEEP_SECONDS])
  Object.assign(world, { role: 'none', print: 'b' })
  for (let i = 0; i < 400; i += 1) { world.at += LOOK_MS; await seats.look() }
  assert.equal(kept().length, 1)
})

test('a page that renews: nothing is carried on for it, and the token before is let go', async () => {
  const { world, seats, exp } = ledger()
  let n = 1
  for (let i = 1; i <= 400; i += 1) {
    world.at += LOOK_MS
    if (i % 40 === 0) {
      seats.issued({ userId: 'u', shareId: 'x' }, { code: 'ok', role: 'write', room: 'r', slateId: 's' }, { n: `n${n + 1}`, exp, soft: world.at / 1000 + 180 })
      await seats.renewed({ from: `n${n}`, to: `n${n + 1}`, room: 'r', role: 'write', soft: world.at / 1000 + 180, exp })
      n += 1
    }
    await seats.look()
  }
  assert.equal(world.sent.flatMap((message) => message.renews ?? []).filter((one) => one.n === one.to).length, 0)
})

test('a server that cannot check does not say it is there, and carries nobody on', async () => {
  const { world, seats } = ledger()
  await seats.look()
  const { length } = world.sent
  world.print = 'broken'
  for (let i = 0; i < 100; i += 1) { world.at += LOOK_MS; await seats.look() }
  assert.equal(world.sent.length, length)
  Object.assign(world, { role: 'write', print: 'a' })
  world.at += LOOK_MS; await seats.look()
  assert.ok(world.sent.length > length)
})

test('one person who cannot be checked is not carried on; the others are, and the server says it is there', async () => {
  const { world, seats } = ledger({ print: null })
  seats.issued({ userId: 'v', shareId: 'x' }, { code: 'ok', role: 'write', room: 'r', slateId: 's' }, { n: 'n2', exp: world.at / 1000 + 900, soft: world.at / 1000 + 180 })
  world.fails = 'v'
  for (let i = 0; i < 100; i += 1) { world.at += LOOK_MS; await seats.look() }
  assert.deepEqual([...new Set(world.sent.flatMap((message) => message.renews ?? []).map((one) => one.n))], ['n1'])
  assert.ok(world.sent.some((message) => !message.ends && !message.renews))
})

test('nothing changed: the rule is not asked again, and the relay hears this server is there', async () => {
  const { world, seats } = ledger()
  await seats.look()
  const { checks } = world
  for (let i = 0; i < 20; i += 1) { world.at += 1500; await seats.look() }
  assert.equal(world.checks, checks)
  const here = world.sent.filter((message) => !message.ends && !message.renews).length
  assert.ok(here >= 30000 / HERE_MS && here <= 5, String(here))
})

test('read-only first, then nothing: both are said, the later one last', async () => {
  const { world, seats, said } = ledger()
  await seats.look()
  Object.assign(world, { role: 'read', print: 'b' }); world.at += 1500; await seats.look()
  Object.assign(world, { role: 'none', print: 'c' }); world.at += 1500; await seats.look()
  assert.deepEqual(said().map((end) => end.role), ['read', 'none'])
})

test('where the relay is reached, and what its answers mean', async () => {
  assert.equal(controlUrl({ public: { wsUrl: 'wss://live.example.com/relay' } }), 'https://live.example.com/relay')
  assert.equal(controlUrl({ public: { wsUrl: 'wss://live.example.com' }, relay: { controlUrl: 'http://127.0.0.1:7000' } }), 'http://127.0.0.1:7000')
  assert.equal(controlUrl({}), null)
  const settings = () => ({ slateboxAPI: KEYS, public: { wsUrl: 'ws://r' } })
  const asked = async (status, text) => createRelayControl({ settings, fetchFn: async () => ({ status, text: async () => text }) })({ room: 'a/b' })
  assert.equal(await asked(200, '{"ok":true,"control":1}'), 'ok')
  assert.equal(await asked(200, 'SB Websocket Server Is Rocking'), 'old')
  assert.equal(await asked(200, '<html>'), 'unknown')
  assert.equal(await asked(401, '{"ok":false,"reason":"control_expired"}'), 'failed')
  assert.equal(await asked(503, ''), 'failed')
  assert.equal(await createRelayControl({ settings, fetchFn: async () => { throw new Error('no') } })({}), 'failed')
  let url
  await createRelayControl({ settings, fetchFn: async (to) => { url = to; return { status: 200, text: async () => '' } } })({ room: 'a/b' })
  assert.equal(url, 'http://r/a%2Fb')
})

test('the relay accepts what this app signs, and a room token is no message', async (t) => {
  const { createRequire } = await import('node:module')
  const { existsSync } = await import('node:fs')
  const path = process.env.RELAY_REPO && `${process.env.RELAY_REPO}/src/auth/accessControl.js`
  // the relay is its own repository: checked against it where it is at hand, and against its published vector always
  const message = signControlMessage({ ...KEYS, now: Date.now(), ends: [{ n: 'n', room: 'r', role: 'none', until: 1 }] })
  const { createHmac, hkdfSync } = await import('node:crypto')
  const [payload, signature] = message.split('.')
  assert.equal(signature, createHmac('sha256', Buffer.from(hkdfSync('sha256', KEYS.secretKey, 'slatebox-relay', 'access-control-v1', 32))).update(payload).digest('base64url'))
  if (path && existsSync(path)) {
    const { verifyControlMessage } = createRequire(import.meta.url)(path)
    assert.equal(verifyControlMessage(message, { secretKey: KEYS.secretKey }).ends[0].n, 'n')
  } else t.diagnostic('RELAY_REPO is not set: the signature was checked against the format only')
})

test('a look reads by index: every collection by the field it asks for', async () => {
  const { default: lists } = await import('../web/app/server/indexes/publications.mjs')
  assert.ok(lists.some(([name, keys]) => name === 'permissions' && Object.keys(keys)[0] === 'userId'))
})

test('a seat\'s print follows the whole mark of a published course\'s slate', async () => {
  const { seatPrints } = await import('../web/app/server/common/relay-seats-meteor.js')
  const seat = { slateId: 's1', ask: { userId: 'person', shareId: 'share1' } }
  const print = async () => (await seatPrints([seat])).get(seat)
  await db.slates.updateOne({ _id: 's1' }, { $set: { 'options.learn': { compiled: true, itemId: 'course', version: 1, key: 'intro' } } })
  let before = await print()
  assert.equal(await print(), before)
  for (const [field, value] of [['itemId', 'another'], ['version', 2], ['key', 'outro'], ['compiled', false]]) {
    await db.slates.updateOne({ _id: 's1' }, { $set: { [`options.learn.${field}`]: value } })
    const now = await print()
    assert.notEqual(now, before, field)
    before = now
  }
})

// Two servers on one database: each its own ledger, as two processes have.
const { createSeatRecord, openAsk, sealAsk, BEAT_MS, GONE_MS } = await import('../web/app/server/common/relay-seat-record.mjs')
function servers(names) {
  const world = { at: Date.UTC(2026, 11, 21), role: 'write', print: 'a', sent: [] }
  const raw = (name) => db[name]
  const make = (id) => {
    const record = createSeatRecord({ seats: raw('relaySeats'), servers: raw('relayServers'), secret: () => 'secret', id, now: () => world.at })
    return createRelaySeats({
      record, now: () => world.at,
      check: async () => (world.role === 'none' ? { code: 'no-access' } : { code: 'ok', role: world.role, room: 'r', slateId: 's' }),
      prints: async (asks) => new Map(asks.map((ask) => [ask, world.print])),
      post: async (message) => { world.sent.push({ by: id, ...message }); return 'ok' },
      onError: (error) => { throw error },
    })
  }
  return { world, all: names.map(make), ends: () => world.sent.filter((message) => message.ends).map(({ by, ends }) => [by, ...ends.map((end) => `${end.n}:${end.role}`)]) }
}
const ASK = { userId: 'u', shareId: 'x', projectKey: 'link-key' }
const give = (server, world, n = 'n1') => server.issued(ASK, { code: 'ok', role: 'write', room: 'r', slateId: 's' }, { n, exp: world.at / 1000 + 900, soft: world.at / 1000 + 180 })

test('the server that issued a pass stops: another watches it, and a change ends it', async () => {
  const { world, all: [a, b, c], ends } = servers(['a', 'b', 'c'])
  give(a, world)
  for (const one of [a, b, c]) await one.look()
  assert.deepEqual([a, b, c].map((one) => one.size().seats), [1, 0, 0])
  // a is gone; the change is made elsewhere
  Object.assign(world, { role: 'none', print: 'b' })
  const from = world.at
  while (!ends().length && world.at - from < 60000) { world.at += LOOK_MS; await Promise.all([b.look(), c.look()]) }
  assert.ok(world.at - from <= GONE_MS + BEAT_MS + LOOK_MS, `${world.at - from} ms`)
  assert.equal(ends().length, 1, 'one of the two, not both')
  assert.deepEqual(ends()[0].slice(1), ['n1:none'])
})

test('a pass taken over is carried on in time, and one that was renewed is let go', async () => {
  const { world, all: [a, b] } = servers(['a', 'b'])
  give(a, world); give(a, world, 'n2')
  await a.look()
  await a.renewed({ from: 'n1', fromEnd: world.at / 1000 + 180, to: 'n2', room: 'r', role: 'write', soft: world.at / 1000 + 180, exp: world.at / 1000 + 900 })
  await a.look()
  const end = world.at + 179000
  while (world.at < end) { world.at += LOOK_MS; await b.look() }
  const kept = world.sent.filter((message) => message.by === 'b').flatMap((message) => message.renews ?? [])
  assert.deepEqual([...new Set(kept.map((one) => one.n))], ['n2'])
  assert.equal(b.size().seats, 1)
})

test('a server that is only slow keeps its passes, and one that is there loses none', async () => {
  const { world, all: [a, b] } = servers(['a', 'b'])
  give(a, world)
  for (let i = 0; i < 40; i += 1) { world.at += LOOK_MS; await a.look(); await b.look() }
  assert.deepEqual([a.size().seats, b.size().seats], [1, 0])
  Object.assign(world, { role: 'none', print: 'b' }); world.at += 30000
  await b.look(); await a.look(); await b.look()
  assert.ok(world.sent.some((message) => message.by === 'a' && message.ends))
})

test('the record holds no pass and no link key', async () => {
  const { world, all: [a] } = servers(['a'])
  give(a, world); await a.look()
  const rows = await db.relaySeats.find({}).toArray()
  assert.equal(rows.length, 1)
  assert.ok(rows[0].expireAt instanceof Date)
  assert.ok(!JSON.stringify(rows).includes('link-key'))
  assert.deepEqual(openAsk(rows[0].ask, 'secret'), ASK)
  assert.equal(openAsk(rows[0].ask, 'another'), null)
  assert.notEqual(sealAsk(ASK, 'secret'), sealAsk(ASK, 'secret'))
})

test('on the real methods: a pass is on the record, sealed', async () => {
  const wsParams = await meteor.call('collaborators.refresh', { userId: 'person', connection: { id: 'conn-person' } }, { id: 'v', shareId: 'share1', routeKey: 'share1' }).then((x) => x.wsParams)
  await relaySeats.look()
  const row = await db.relaySeats.findOne({ _id: readRoomToken(wsParams.token).n })
  assert.equal(row?.room, 'room1')
  assert.ok(!JSON.stringify(row).includes(hash))
})

test('the environment: in the pass and in the message, none for the main ones', async (t) => {
  const { environmentOf, mintRoomToken } = await import('../web/app/server/common/relay-token.mjs')
  assert.deepEqual(['prod', 'selfhost', 'test', 'dev box'].map((env) => environmentOf({ public: { env } }, null)), [null, null, 'test', 'dev-box'])
  const token = (env) => readRoomToken(mintRoomToken({ ...KEYS, room: 'r', role: 'write', env }).token).e
  assert.deepEqual([token('test'), token(null)], ['test', undefined])
  const was = meteor.Meteor.settings.public.env
  t.after(() => { meteor.Meteor.settings.public.env = was })
  meteor.Meteor.settings.public.env = 'test'
  const { wsParams } = await meteor.call('collaborators.refresh', { userId: 'person', connection: { id: 'conn-person' } }, { id: 'v', shareId: 'share1', routeKey: 'share1' })
  assert.equal(readRoomToken(wsParams.token).e, environmentOf({ public: { env: 'test' } }))
  assert.match(readRoomToken(wsParams.token).e, /^test/)
  let sent
  await createRelayControl({ settings: () => meteor.Meteor.settings, fetchFn: async (to, options) => { sent = open(options.body); return { status: 200, text: async () => '' } } })({})
  assert.equal(sent.e, readRoomToken(wsParams.token).e)
})

test('the relay out of this server\'s reach: the page is asked to carry its connection on itself', async () => {
  const refresh = () => meteor.call('collaborators.refresh', { userId: 'person', connection: { id: 'conn-person' } }, { id: 'v', shareId: 'share1', routeKey: 'share1' })
  const answers = async (answer) => { relay.answer = answer; const { wsParams } = await refresh(); await relaySeats.renewed({ from: 'x', to: readRoomToken(wsParams.token).n, room: 'room1', role: 'write', exp: 1 }); return (await refresh()).carry }
  assert.equal(await answers(() => { throw new Error('no route') }), 'room1')
  assert.equal(await answers(() => ({ status: 200, text: async () => '{"ok":true,"control":1}' })), undefined)
  assert.equal(await answers(() => ({ status: 200, text: async () => 'SB Websocket Server Is Rocking' })), undefined)
})

// ---------------------------------------------------------------- trouble
const relayRepo = process.env.RELAY_REPO
const OK = { code: 'ok', role: 'write', room: 'r', slateId: 's' }

test('the database is away for longer than ten minutes, with someone\'s access ended before it: nothing is sent, and it is said again after', async () => {
  // with and without anyone else on this server: with nobody, there is no seat to read about
  for (const alone of [false, true]) {
    const { world, seats, said, exp } = ledger()
    if (!alone) seats.issued({ userId: 'v', shareId: 'x' }, OK, { n: 'n2', exp, soft: world.at / 1000 + 180 })
    world.role = 'none'
    world.fails = 'v'
    world.print = 'b'
    await seats.look()
    assert.ok(said().some((end) => end.n === 'n1'), 'ended before')
    const { length } = world.sent
    Object.assign(world, { print: 'broken', role: 'broken' })
    const until = world.at + 11 * 60000
    while (world.at < until) { world.at += LOOK_MS; await seats.look() }
    assert.equal(world.sent.length, length, 'not a word: any would say the app is there')
    Object.assign(world, { print: 'c', role: 'none' })
    world.at += LOOK_MS; await seats.look()
    assert.ok(world.sent.length > length && said().at(-1).n === 'n1')
  }
})

test('with no seats the database is still asked whether it answers', async () => {
  const { createSeatPrints } = await import('../web/app/server/common/relay-seat-prints.mjs')
  await assert.rejects(createSeatPrints({ slates: { findOne: async () => { throw new Error('away') } } })([]), /away/)
})

test('that outage against the real relay: nobody who should stay is closed, and the one who ended stays out', { skip: !relayRepo && 'RELAY_REPO is not set' }, async () => {
  const { createRequire } = await import('node:module')
  const { createAccessControl } = createRequire(import.meta.url)(`${relayRepo}/src/auth/accessControl.js`)
  const { mock } = await import('node:test')
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_000_000_000_000 })
  try {
    const relayed = createAccessControl()
    const closed = []
    let away = false
    let role = 'write'
    const seats = createRelaySeats({
      check: async (ask) => { if (away) throw new Error('away'); return ask.userId === 'u' && role === 'none' ? { code: 'no-access' } : OK },
      prints: async (list) => { if (away) throw new Error('away'); return new Map(list.map((seat) => [seat, role])) },
      post: async (message) => { relayed.take({ pk: 'pk', ends: message.ends, renews: message.renews }); return 'ok' },
    })
    const start = Date.now() / 1000
    for (const [userId, n] of [['u', 'n1'], ['v', 'n2']]) {
      seats.issued({ userId, shareId: 'x' }, OK, { n, exp: start + 900, soft: start + 180 })
      const held = relayed.hold({ claims: { room: 'r', role: 'write', publicKey: 'pk', nonce: n, soft: start + 180, exp: start + 900 }, close: () => { closed.push(n); relayed.release(held) }, setRole() {} })
    }
    const run = async (ms) => { for (let at = 0; at < ms; at += LOOK_MS) { mock.timers.tick(LOOK_MS); await seats.look() } }
    await run(6000)
    role = 'none'
    await run(3000)
    assert.deepEqual(closed, ['n1'])
    away = true
    await run(11 * 60000)
    away = false
    await run(60000)
    assert.deepEqual(closed, ['n1'])
    assert.equal(relayed.roleOf('n1', 'write'), 'none')
    relayed.close()
  } finally { mock.timers.reset() }
})

test('5,000 cut-offs in one room: parts the relay takes, and one that fails holds up no other', async () => {
  const world = { at: 1_000_000_000_000, role: 'write', print: 'a', sent: [], refuse: null }
  const room = 'r'.repeat(128)
  const seats = createRelaySeats({
    now: () => world.at,
    check: async () => (world.role === 'none' ? { code: 'no-access' } : { ...OK, room }),
    prints: async (list) => new Map(list.map((seat) => [seat, world.print])),
    post: async (message) => {
      const size = Buffer.byteLength(signControlMessage({ ...KEYS, now: world.at, ...message, env: 'test-12345678' }))
      assert.ok(size <= 256 * 1024, `the relay takes it: ${size}`)
      const names = (message.ends ?? message.renews ?? []).map((one) => one.n)
      assert.ok(names.length <= 500)
      world.sent.push(message)
      if (names.includes(world.refuse)) throw new Error('lost')
      return 'ok'
    },
  })
  const n = (i) => `nonce-${String(i).padStart(10, '0')}`
  for (let i = 0; i < 5000; i += 1) seats.issued({ userId: `u${i}`, shareId: 'x' }, { ...OK, room }, { n: n(i), exp: world.at / 1000 + 900, soft: world.at / 1000 + 180 })
  world.at += 100000
  world.refuse = n(7)
  await seats.look()
  const renewed = () => world.sent.flatMap((message) => message.renews ?? []).map((one) => one.n)
  assert.equal(new Set(renewed()).size, 5000, 'renewals too')
  const again = renewed().length
  world.at += LOOK_MS; await seats.look()
  assert.ok(renewed().length > again && renewed().length <= again + 500, 'only the part that was lost goes again')
  Object.assign(world, { role: 'none', print: 'b', sent: [] })
  world.at += LOOK_MS; await seats.look()
  const ended = () => world.sent.flatMap((message) => message.ends ?? []).map((one) => one.n)
  assert.equal(new Set(ended()).size, 5000)
  world.refuse = null
  const before = ended().length
  world.at += LOOK_MS; await seats.look()
  assert.ok(ended().length > before && ended().length <= before + 500)
})

test('one seat holds so many tokens: past that the oldest ends, and the newest stands', async () => {
  const { SEAT_TOKENS } = await import('../web/app/server/common/relay-seats.mjs')
  const { world, seats, said, exp } = ledger()
  const ask = { userId: 'u', login: 'session', shareId: 'x' }
  seats.issued(ask, OK, { n: 'first', exp, soft: world.at / 1000 + 180 })
  for (let i = 0; i < SEAT_TOKENS + 9; i += 1) seats.issued(ask, OK, { n: `t${i}`, exp, soft: world.at / 1000 + 180 })
  await seats.look()
  assert.deepEqual(said().map((end) => end.n), ['first', ...Array.from({ length: 9 }, (_, i) => `t${i}`)])
  // and once more, until they run out, as any other end
  world.at += REPEAT_MS; await seats.look()
  assert.equal(said().length, 20)
  // a new visitor id each time is the same session's still, over any number of connections, and another room is counted on its own
  const ids = ledger()
  for (let i = 0; i < SEAT_TOKENS + 9; i += 1) ids.seats.issued({ ...ask, visitor: `v${i}` }, OK, { n: `t${i}`, exp, soft: world.at / 1000 + 180 }, `connection-${i}`)
  for (let i = 0; i < SEAT_TOKENS; i += 1) ids.seats.issued({ ...ask, shareId: 'y' }, { ...OK, room: 'other' }, { n: `o${i}`, exp, soft: world.at / 1000 + 180 }, 'connection-1')
  assert.equal(ids.seats.size().over, 9)
  // a seat many people share (REST): nobody on it is ended for the others, and an end reaches every one
  const shared = ledger()
  for (let i = 0; i < 2500; i += 1) shared.seats.issued({ shareId: 'x', readOnly: true }, { ...OK, role: 'read' }, { n: `t${i}`, exp: shared.exp })
  await shared.seats.look()
  assert.deepEqual(shared.said(), [])
  Object.assign(shared.world, { role: 'none', print: 'b' }); shared.world.at += LOOK_MS
  await shared.seats.look()
  assert.equal(new Set(shared.said().map((end) => end.n)).size, 2501)
})

test('a guest\'s visitor id is the caller\'s word: a stranger who asks with it ends their own passes, never the guest\'s', async () => {
  const { SEAT_TOKENS } = await import('../web/app/server/common/relay-seats.mjs')
  const { world, seats, said, exp } = ledger()
  const soft = world.at / 1000 + 180
  const visitor = { userId: null, login: null, visitor: 'visitor-1', shareId: 'x' }
  seats.issued(visitor, OK, { n: 'guest', exp, soft }, 'connection-guest')
  for (let i = 0; i < SEAT_TOKENS + 9; i += 1) seats.issued(visitor, OK, { n: `t${i}`, exp, soft }, 'connection-stranger')
  await seats.look()
  assert.deepEqual(said().map((end) => end.n), Array.from({ length: 9 }, (_, i) => `t${i}`))
  // another visitor id for every ask is the same connection's still, and another room is counted on its own
  const many = ledger()
  for (let i = 0; i < SEAT_TOKENS + 9; i += 1) many.seats.issued({ ...visitor, visitor: `v${i}` }, OK, { n: `t${i}`, exp, soft }, 'connection-stranger')
  for (let i = 0; i < SEAT_TOKENS; i += 1) many.seats.issued({ ...visitor, shareId: 'y' }, { ...OK, room: 'other' }, { n: `o${i}`, exp, soft }, 'connection-stranger')
  assert.equal(many.seats.size().over, 9)
  await many.seats.look()
  assert.deepEqual(many.said().map((end) => end.n).filter((n) => n.startsWith('t')), Array.from({ length: 9 }, (_, i) => `t${i}`))
  assert.ok(many.seats.callers() > 0)
  // and nothing of it is kept once its tokens have run out
  many.world.at = (exp + 61) * 1000
  await many.seats.look()
  assert.equal(many.seats.callers(), 0)
})

test('the methods count a guest\'s passes by the connection that asked', async () => {
  const { SEAT_TOKENS } = await import('../web/app/server/common/relay-seats.mjs')
  await db.slates.updateOne({ shareId: 'share1' }, { $set: { 'options.isPublic': true, 'options.isPrivate': false } })
  const pass = async (id) => readRoomToken((await joins({ shareId: 'share1' }, { userId: null, connection: { id } })).wsParams.token).n
  const guest = await pass('guest-connection')
  const strangers = []
  for (let i = 0; i <= SEAT_TOKENS; i += 1) strangers.push(await pass('stranger-connection')) // eslint-disable-line no-await-in-loop
  await look()
  const ended = new Set(ends().map((end) => end.n))
  assert.equal(ended.has(guest), false)
  assert.deepEqual(strangers.filter((n) => ended.has(n)), [strangers[0]])
})

test('an older question answered after access was given back does not end the new token, and the seat is asked again', async () => {
  let answer
  let print = 'a'
  let checks = 0
  const sent = []
  const told = []
  let at = 1_000_000_000_000
  const answers = [null]
  const seats = createRelaySeats({
    now: () => at,
    check: () => { checks += 1; return checks === 3 ? new Promise((resolve) => { answer = resolve }) : Promise.resolve(answers.at(-1) ?? OK) },
    prints: async (list) => new Map(list.map((seat) => [seat, print])),
    post: async (message) => { sent.push(message); return 'ok' },
  })
  const ends = () => sent.flatMap((message) => message.ends ?? []).map((end) => end.n)
  const ask = { userId: 'u', shareId: 'x' }
  seats.issued(ask, OK, { n: 'old', exp: at / 1000 + 900 })
  await seats.page(ask, (role) => told.push(role))
  await seats.look()
  print = 'b'
  at += LOOK_MS
  const looking = seats.look()
  while (!answer) await new Promise((resolve) => setImmediate(resolve))
  seats.issued(ask, OK, { n: 'new', exp: at / 1000 + 900 })
  answer({ code: 'no-access' })
  await looking
  assert.deepEqual([ends(), told], [[], ['write']])
  // what it is now is asked at the next look, whatever the older one was asked about
  answers.push({ code: 'no-access' })
  at += LOOK_MS
  await seats.look()
  assert.deepEqual(ends().sort(), ['new', 'old'])
})

test('a slate\'s picture: its connection ends when access changes and when its link ends, and is not asked about every minute', async () => {
  // on the real methods and rule
  const { wsParams } = await joins({ shareId: 'share1', readOnly: true })
  await look()
  const { n } = readRoomToken(wsParams.token)
  const mine = () => ends().filter((end) => end.n === n).map((end) => end.role)
  assert.deepEqual(mine(), [])
  await db.projectAccess.deleteOne({ _id: 'g1' })
  await look()
  assert.deepEqual(mine(), ['none'])
  // on a clock: ten minutes in which nothing changes, then the end of the link it came through
  const world = { at: 1_000_000_000_000, checks: 0, sent: [] }
  const until = world.at + 600000
  const seats = createRelaySeats({
    now: () => world.at,
    check: async () => { world.checks += 1; return world.at >= until ? { code: 'no-access' } : { code: 'ok', role: 'read', room: 'r', slateId: 's', until } },
    prints: async (list) => new Map(list.map((seat) => [seat, 'a'])),
    post: async (message) => { world.sent.push(message); return 'ok' },
  })
  seats.issued({ userId: 'u', login: 'l', shareId: 'x', readOnly: true }, { code: 'ok', role: 'read', room: 'r', slateId: 's', until }, { n: 'p1', exp: world.at / 1000 + 900 })
  while (world.at < until - LOOK_MS) { world.at += LOOK_MS; await seats.look() }
  assert.equal(world.checks, 1, 'once, as every new token')
  world.at += LOOK_MS; await seats.look()
  assert.deepEqual(world.sent.flatMap((message) => message.ends ?? []).map((end) => [end.n, end.role]), [['p1', 'none']])
})

test('a picture of a slate a recipe opens to anyone with the link: it ends within a minute of the recipe closing it', async () => {
  const { setRecipeHooks } = await import('../web/app/server/recipes-hooks.mjs')
  const real = Date.now
  let open = true
  setRecipeHooks({ publicView: async () => (open ? { repo: 'a/b' } : null) })
  try {
    const { wsParams } = await joins({ shareId: 'share1', readOnly: true }, { userId: null, connection })
    assert.ok(wsParams?.token, 'anyone may open it')
    const { n } = readRoomToken(wsParams.token)
    const mine = () => ends().filter((end) => end.n === n).map((end) => end.role)
    await look()
    open = false
    await look()
    assert.deepEqual(mine(), [], 'nothing the seat follows has changed')
    Date.now = () => real() + 61000
    await look()
    assert.deepEqual(mine(), ['none'])
  } finally {
    Date.now = real
    setRecipeHooks({ publicView: async () => null })
  }
})

test('a self-hosted install with a compose.yaml from before the setting: the relay is found in the Compose network, once', async () => {
  const settings = () => ({ slateboxAPI: KEYS, public: { env: 'selfhost', wsUrl: 'ws://localhost:7071' } })
  const to = []
  let down = false
  const fetchFn = async (url) => { to.push(new URL(url).origin); if (!url.startsWith('http://collab:3000') || down) throw new Error('refused'); return { status: 200, text: async () => '{"ok":true,"control":1}' } }
  const post = createRelayControl({ settings, fetchFn, env: {} })
  assert.deepEqual([await post({ room: 'r' }), await post({}), to], ['ok', 'ok', ['http://localhost:7071', 'http://collab:3000', 'http://collab:3000']])
  down = true
  assert.equal(await post({}), 'failed')
  down = false
  assert.equal(await post({}), 'ok')
  // an address that is set stands alone, and no other install looks for one
  to.length = 0
  await createRelayControl({ settings, fetchFn, env: { SLATEBOX_RELAY_CONTROL_URL: 'http://relay:1' } })({})
  await createRelayControl({ settings: () => ({ ...settings(), public: { env: 'prod', wsUrl: 'wss://live.example.com' } }), fetchFn, env: {} })({})
  assert.deepEqual(to, ['http://relay:1', 'https://live.example.com'])
})

test('two servers share live rooms only at the same address, and a server with no name for itself, or production\'s, says so', async () => {
  const { environmentNotice, environmentOf } = await import('../web/app/server/common/relay-token.mjs')
  const settings = (env) => ({ slateboxAPI: KEYS, public: { ...(env !== undefined && { env }) } })
  const PROD = 'https://app.slatebox.com/'
  const TEST = 'https://test.slatebox.com/'
  assert.equal(environmentOf(settings('prod'), PROD), null)
  assert.equal(environmentOf(settings('selfhost'), 'https://slates.example.com'), null)
  // whatever name TEST is given, or not given, its rooms are its own, and stay so over a restart
  for (const env of [undefined, '', 'prod', 'test', 'Prod', 'a-very-long-environment-name-indeed']) {
    const name = environmentOf(settings(env), TEST)
    assert.match(name, /^[a-z0-9-]{1,32}$/i)
    assert.equal(name, environmentOf(settings(env), 'https://test.slatebox.com'))
    for (const other of [undefined, 'prod', env]) assert.notEqual(name, environmentOf(settings(other), PROD))
  }
  for (const [env, at] of [[undefined, TEST], [undefined, PROD], ['prod', TEST]]) assert.match(environmentNotice(settings(env), at), /^settings\.public\.env is .* live rooms are its own .*nothing has to be changed/)
  for (const [env, at] of [['test', TEST], ['prod', PROD], ['selfhost', TEST]]) assert.equal(environmentNotice(settings(env), at), null)
})

// Sharing safety (gap W1.4, 2026-11-30): a password and an end date on a slate's unlisted invitation
// link, free for everyone (server/link-protection). The link is stored fail-closed ('NONE' with its role
// under guard.role); every door of the slate rule opens it per person; nobody at the gate gets any of
// the slate; the owner, the project's owner or manager, and their agents set it through invites.protect.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import {
  checkLinkPassword,
  guardedRole,
  hashLinkPassword,
  linkGate,
  nextGuard,
  openGuardedRows,
  readProtectInput,
} from '../web/app/server/link-protection/guard.mjs'
import { createLinkProtection, LINK_TRIES_PER_HOUR, unlockId } from '../web/app/server/link-protection/core.mjs'
import { WRONG_PASSWORDS } from '../web/app/server/link-protection/wrong-tries.mjs'
import { ASK_AGAIN_MS, nextLinkEnd, RECHECK_MAX_DELAY_MS, slateStillReadable, UNANSWERED_MS, watchSlateAccess } from '../web/app/server/link-protection/live-recheck.mjs'
import { relayAccess } from '../web/app/server/common/relay-access.mjs'
import { relayParams } from '../web/app/server/common/collaborator-details.mjs'
import { readRoomToken } from '../web/app/server/common/relay-token.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { configureGeneralLink } from '../web/app/server/methods/general-slate-link.mjs'
import { canEditNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { createGate } from '../web/app/server/exec/gate.mjs'
import { memoryCollection, runOnce } from './sharing-test-stores.mjs'

const DAY = 86400000
const T0 = Date.UTC(2026, 10, 30, 12)

function world({ role = 'EDIT', projectRoles = {} } = {}) {
  let now = T0
  const slates = memoryCollection([
    { _id: 's1', shareId: 'share1', userId: 'ana', orgId: 't1', projectId: 'p1', options: { name: 'Roadmap', isUnlisted: true }, nodes: [{ text: 'secret plan' }] },
    { _id: 's2', shareId: 'share2', userId: 'ana', options: { name: 'Private', isPrivate: true } },
  ])
  const grants = memoryCollection([
    { _id: 's1', slateId: 's1', owningUserId: 'ana', accessKey: 'KEY12345', type: 'unlisted', userId: null, slateAccessPermissionId: role, inviteId: 'a'.repeat(32) },
    { _id: 'named', slateId: 's1', type: 'unlisted', userId: 'nia', slateAccessPermissionId: 'COMMENT' },
  ])
  const secrets = memoryCollection()
  const unlocks = memoryCollection()
  const projectRoleOf = async (board, user) => (board.projectId === 'p1' ? projectRoles[user?._id] ?? null : null)
  const protection = createLinkProtection({ slates, grants, secrets, unlocks, projectRoleOf, withTransaction: runOnce, now: () => now })
  const stores = {
    findSlate: (query) => slates.findOne(query),
    findGrant: (query) => grants.findOne(query),
    listGrants: (query) => grants.find(query).toArray(),
    isTeamAdmin: async () => false,
    projectRoleOf: async (board, user) => {
      const role = await projectRoleOf(board, user)
      return role
    },
    isLinkUnlocked: (grant, user) => protection.isUnlocked(grant, user),
    now: () => now,
  }
  const registry = createAppRegistry({ deps: { linkProtection: protection }, now: () => now })
  const agent = (userId, scopes = ['slates:read', 'slates:write', 'slates:share']) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Agent', scopes })
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:share', 'slates:delete'] })
  return { slates, grants, secrets, unlocks, protection, stores, registry, agent, person, later: (ms) => { now += ms }, at: () => now }
}

const body = (result) => { const { mode: _mode, ...rest } = result.body ?? result; return rest }

test('the protect input: a password of 6 to 128 characters, a future end date within two years, null removes', () => {
  assert.throws(() => readProtectInput({}, T0), /Give a password, an end date/)
  assert.throws(() => readProtectInput({ password: 'abc' }, T0), (error) => error.status === 400 && /6 to 128/.test(error.message))
  assert.throws(() => readProtectInput({ password: 'x'.repeat(129) }, T0), /6 to 128/)
  assert.throws(() => readProtectInput({ expiresAt: new Date(T0 - 1).toISOString() }, T0), /in the future/)
  assert.throws(() => readProtectInput({ expiresAt: new Date(T0 + 800 * DAY).toISOString() }, T0), /two years/)
  assert.throws(() => readProtectInput({ expiresAt: 'soon' }, T0), /ISO 8601/)
  assert.deepEqual(readProtectInput({ password: null, expiresAt: null }, T0), { password: null, expiresAt: null })
  assert.equal(readProtectInput({ expiresAt: new Date(T0 + DAY).toISOString() }, T0).expiresAt.getTime(), T0 + DAY)
})

test('a new password gets a new stamp; an end date alone keeps it; nothing left means no guard', () => {
  let n = 0
  const stamp = () => `st${(n += 1)}`
  const first = nextGuard(null, { role: 'EDIT', change: { password: 'hunter22' }, stamp })
  assert.deepEqual(first, { role: 'EDIT', password: true, expiresAt: null, stamp: 'st1' })
  const dated = nextGuard(first, { role: 'EDIT', change: { expiresAt: new Date(T0 + DAY) }, stamp })
  assert.equal(dated.stamp, 'st1')
  assert.equal(nextGuard(dated, { role: 'EDIT', change: { password: 'another1' }, stamp }).stamp, 'st2')
  assert.equal(nextGuard(dated, { role: 'EDIT', change: { password: null, expiresAt: null }, stamp }), null)
  assert.equal(nextGuard(null, { role: 'READ', change: { expiresAt: new Date(T0 + DAY) }, stamp }).stamp, null)
})

test('a link password is kept as a salted scrypt hash and checked in constant time', async () => {
  const secret = await hashLinkPassword('open sesame')
  assert.equal(secret.algorithm, 'scrypt')
  assert.doesNotMatch(JSON.stringify(secret), /open sesame/)
  assert.notEqual((await hashLinkPassword('open sesame')).hash, secret.hash, 'a fresh salt each time')
  assert.equal(await checkLinkPassword(secret, 'open sesame'), true)
  assert.equal(await checkLinkPassword(secret, 'open sesamE'), false)
  assert.equal(await checkLinkPassword(secret, ''), false)
  assert.equal(await checkLinkPassword(null, 'open sesame'), false)
})

test('a protected link row gives nothing at a door that does not know about protection (fail closed)', async () => {
  const guarded = { _id: 'g', slateId: 's', userId: null, type: 'unlisted', slateAccessPermissionId: 'NONE', guard: { role: 'EDIT', password: true, expiresAt: null, stamp: 'x' } }
  assert.equal(linkGate(guarded, { now: T0 }), 'password')
  assert.equal(guardedRole(guarded, { now: T0 }), null)
  assert.equal(guardedRole(guarded, { now: T0, unlocked: true }), 'EDIT')
  const ended = { ...guarded, guard: { ...guarded.guard, password: false, expiresAt: new Date(T0) } }
  assert.equal(linkGate(ended, { now: T0 }), 'expired')
  // No unlock store: the row stays 'NONE'.
  const [row] = await openGuardedRows([guarded], { user: { _id: 'ben' }, now: T0 })
  assert.equal(row.slateAccessPermissionId, 'NONE')
  const [open] = await openGuardedRows([guarded], { user: { _id: 'ben' }, now: T0, isUnlocked: async () => true })
  assert.equal(open.slateAccessPermissionId, 'EDIT')
})

test('the owner (or their agent) puts a password and an end date on the link; nothing but a hash is stored', async () => {
  const w = world()
  const expiresAt = new Date(T0 + 7 * DAY).toISOString()
  const out = body(await w.registry.run(w.agent('ana'), 'invites.protect', { shareId: 'share1', password: 'open sesame', expiresAt }))
  assert.deepEqual(out, { shareId: 'share1', inviteId: 'a'.repeat(32), passwordProtected: true, expiresAt })
  const link = await w.grants.findOne({ _id: 's1' })
  assert.equal(link.slateAccessPermissionId, 'NONE', 'stored fail-closed')
  assert.equal(link.guard.role, 'EDIT')
  assert.equal(link.guard.password, true)
  const stored = JSON.stringify([w.grants.docs(), w.slates.docs(), w.secrets.docs(), w.unlocks.docs()])
  assert.doesNotMatch(stored, /open sesame/)
  assert.equal(w.secrets.docs().length, 1)
  assert.equal(w.secrets.docs()[0].stamp, link.guard.stamp)
  // Taking both off gives the link its role back and forgets the hash.
  const off = body(await w.registry.run(w.person('ana'), 'invites.protect', { shareId: 'share1', password: null, expiresAt: null }))
  assert.deepEqual([off.passwordProtected, off.expiresAt], [false, null])
  const plain = await w.grants.findOne({ _id: 's1' })
  assert.equal(plain.slateAccessPermissionId, 'EDIT')
  assert.equal(plain.guard, undefined)
  assert.equal(w.secrets.docs().length, 0)
})

test('permission denied: someone else, a token without slates:share, a project editor; a project manager may', async () => {
  const w = world({ projectRoles: { ben: 'editor', mo: 'manager' } })
  const input = { shareId: 'share1', password: 'open sesame' }
  await assert.rejects(w.registry.run(w.agent('eve'), 'invites.protect', input), (error) => error.status === 403 && error.code === 'forbidden')
  await assert.rejects(w.registry.run(w.agent('ben'), 'invites.protect', input), (error) => error.status === 403)
  await assert.rejects(w.registry.run(w.agent('ana', ['slates:read', 'slates:write']), 'invites.protect', input), (error) => error.code === 'insufficient_scope')
  assert.equal((await w.grants.findOne({ _id: 's1' })).guard, undefined, 'nothing changed')
  assert.equal(body(await w.registry.run(w.agent('mo'), 'invites.protect', input)).passwordProtected, true)
})

test('only an unlisted link is protected: a private slate has none to protect', async () => {
  const w = world()
  await assert.rejects(w.registry.run(w.agent('ana'), 'invites.protect', { shareId: 'share2', password: 'open sesame' }), (error) => error.status === 409 && error.code === 'no_invite')
  await assert.rejects(w.registry.run(w.agent('ana'), 'invites.protect', { shareId: 'nope', password: 'open sesame' }), (error) => error.status === 404)
})

test('at a password link a fresh visitor gets the gate and nothing of the slate, until they enter the password', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  // No account (a fresh browser) and a guest account: turned away by the link and by the slate's own id.
  for (const user of [null, { _id: 'gus' }]) {
    assert.equal(await openSlateRole(w.stores, 'KEY12345', user), null)
    assert.equal(await openSlateRole(w.stores, 'share1', user), null)
  }
  const gate = await w.protection.gate('KEY12345', null)
  assert.deepEqual(gate, { gate: 'password' }, 'the gate says which gate, and nothing else')
  assert.doesNotMatch(JSON.stringify(gate), /Roadmap|secret plan|ana|s1/)
  assert.deepEqual(await w.protection.gate('share1', null), { gate: 'password' })
  // Entering it needs an account (the page makes a guest one first); a wrong password is refused.
  await assert.rejects(w.protection.unlock('KEY12345', null, 'open sesame'), (error) => error.status === 401)
  await assert.rejects(w.protection.unlock('KEY12345', { _id: 'gus' }, 'wrong one'), (error) => error.status === 403 && error.code === 'wrong_password')
  assert.equal(await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' }), null)
  assert.deepEqual(await w.protection.unlock('KEY12345', { _id: 'gus' }, 'open sesame'), { unlocked: true })
  const opened = await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' })
  assert.equal(opened.accessLevel, 'EDIT')
  assert.deepEqual(await w.protection.gate('KEY12345', { _id: 'gus' }), { gate: null })
  // Someone else is still at the gate.
  assert.equal(await openSlateRole(w.stores, 'KEY12345', { _id: 'hal' }), null)
  // A new password: whoever entered the old one enters again.
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'new secret' })
  assert.equal(await w.unlocks.findOne({ _id: unlockId('s1', 'gus') }), null)
  assert.equal(await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' }), null)
})

test('after its end date a link opens for nobody: the gate says it ended; the owner and named people still open the slate', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', expiresAt: new Date(T0 + DAY).toISOString() })
  // Before the end date, no password: anyone with the link, an account or not.
  assert.equal((await openSlateRole(w.stores, 'KEY12345', null)).accessLevel, 'EDIT')
  w.later(DAY)
  assert.equal(await openSlateRole(w.stores, 'KEY12345', null), null)
  assert.equal(await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' }), null)
  assert.deepEqual(await w.protection.gate('KEY12345', null), { gate: 'expired' })
  await assert.rejects(w.protection.unlock('KEY12345', { _id: 'gus' }, 'anything'), (error) => error.status === 410)
  assert.equal((await openSlateRole(w.stores, 'share1', { _id: 'ana' })).accessLevel, 'EDIT', 'the owner')
  assert.equal((await openSlateRole(w.stores, 'KEY12345', { _id: 'nia', orgId: (await w.slates.findOne({ _id: 's1' })).orgId })).accessLevel, 'COMMENT', 'a person the sharing names, by the link too')
})

test('a guarded link saves edits only for whoever it is open to (the native save door)', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  const board = await w.slates.findOne({ _id: 's1' })
  const door = { access: w.grants, guestViews: memoryCollection(), isTeamAdmin: async () => false, isLinkUnlocked: w.stores.isLinkUnlocked, now: T0 }
  assert.equal(await canEditNativeSlate(door, { _id: 'gus' }, board, undefined, 'KEY12345'), false)
  await w.protection.unlock('KEY12345', { _id: 'gus' }, 'open sesame')
  assert.equal(await canEditNativeSlate(door, { _id: 'gus' }, board, undefined, 'KEY12345'), true)
  // A door without the unlock check lets nobody through the link.
  const { isLinkUnlocked: _off, ...blind } = door
  assert.equal(await canEditNativeSlate(blind, { _id: 'gus' }, board, undefined, 'KEY12345'), false)
})

test('the Share dialog changing the link role keeps the protection; making it public drops it with its hash', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  const context = async () => ({ board: await w.slates.findOne({ _id: 's1' }), boards: w.slates, grants: w.grants, secrets: w.secrets, owner: { _id: 's1', userId: 'ana' }, session: {} })
  await configureGeneralLink(await context(), { type: 'unlisted', permission: 'READ', generateKey: () => 'NEWKEY01' })
  const link = await w.grants.findOne({ _id: 's1' })
  assert.deepEqual([link.slateAccessPermissionId, link.guard.role, link.guard.password], ['NONE', 'READ', true])
  await configureGeneralLink(await context(), { type: 'public', permission: 'READ', generateKey: () => 'NEWKEY01' })
  const made = await w.grants.findOne({ _id: 's1' })
  assert.deepEqual([made.slateAccessPermissionId, made.guard], ['READ', undefined])
  assert.equal(w.secrets.docs().length, 0)
})

test('boot binding: invites.protect and the trash are bound into exec with idempotency, and held where they should be', async () => {
  const registry = createAppRegistry()
  // buildClientManifest runs checkBinding: a bound write without idempotency fails the build here.
  const manifest = buildClientManifest(registry)
  for (const id of ['invites.protect', 'trash.list', 'trash.restore', 'trash.purge', 'trash.purgeAll']) assert.ok(manifest.methods.some((method) => method.name === id), `${id} is a client method`)
  const bound = new Map(boundActions(registry).map((action) => [action.id, action]))
  for (const id of ['invites.protect', 'trash.restore', 'trash.purge', 'trash.purgeAll']) {
    assert.ok(bound.has(id), `${id} is bound`)
    assert.ok(['optional', 'required'].includes(bound.get(id).idempotency), `${id} declares idempotency`)
  }
  assert.ok(bound.has('trash.list'))
  assert.equal(registry.get('invites.protect').scope, 'slates:share')
  assert.equal(registry.get('invites.protect').input.properties.password.writeOnly, true, 'never shown again')
  const gate = createGate({ registry, manifest })
  const reasons = async (id, input) => (await gate.assess({}, registry.get(id), input)).reasons.map((reason) => reason.rule)
  assert.deepEqual(await reasons('invites.protect', { shareId: 'share1', password: null }), ['widens_access'])
  assert.deepEqual(await reasons('trash.purge', { shareId: 'share1' }), ['removes'])
  assert.deepEqual(await reasons('trash.restore', { shareId: 'share1' }), [])
  // An agent is refused both deletes for good before the gate is asked (trash-person-only.test.mjs)
  assert.deepEqual(await reasons('trash.purgeAll', {}), ['removes'])
})

test('every door of the slate rule reads protected links through openGuardedRows', async () => {
  const read = (path) => readFile(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  const openRole = await read('common/slate-open-role.mjs')
  assert.match(openRole, /const listed = user\?\._id && slate\.userId === user\._id \? \[\] : await listGrants\(/)
  assert.match(openRole, /const grants = await openGuardedRows\(\[\.\.\.listed, \.\.\.named\], /)
  assert.match(await read('methods/native-slate-save.mjs'), /const read = \(query\) => access\.find\(query, [\s\S]*?await openGuardedRows\(\[\.\.\.await read\(/)
  const access = await read('common/slate-access.js')
  assert.match(access, /const read = \(query\) => SlateAccess\.find\(query, [\s\S]*?openGuardedRows\(\[\.\.\.await read\(/)
  // canReadSlate no longer opens every unlisted slate: only one whose link is unprotected.
  assert.match(access, /if \(!links\.some\(isGuarded\)\) return true/)
  const slates = await read('methods/slates.js')
  assert.match(slates, /fields: \{ \.\.\.GRANT_FIELDS, guard: 1 \}/)
  assert.match(slates, /isLinkUnlocked,/)
  // The guest admission and the team-names publication follow canReadSlate for unlisted slates.
  assert.match(await read('methods/organizations.js'), /slate\.options\.isUnlisted && !slate\.options\.isPublic && !await canReadSlate\(/)
  assert.match(await read('publications.js'), /slate\.options\?\.isUnlisted && await canReadSlate\(this\.userId, slate\)/)
})

// Review fixes (2026-11-30): a per-link cap on wrong passwords, the same-password retry, the
// Share dialog forgetting the hash, and access that ends while a slate is open.

test('wrong passwords are capped per link: new accounts and new connections do not start the count again', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  // every try from a different guest account (what LinkGate makes on demand)
  for (let i = 0; i < LINK_TRIES_PER_HOUR; i += 1) {
    await assert.rejects(w.protection.unlock('KEY12345', { _id: `guest${i}` }, `guess${i}xx`), (error) => error.code === 'wrong_password')
  }
  // the link's hour is used up: refused before any hashing, the right password too, from anyone
  await assert.rejects(w.protection.unlock('KEY12345', { _id: 'fresh-guest' }, 'guess-more'), (error) => error.status === 429 && error.code === 'too_many_tries')
  await assert.rejects(w.protection.unlock('share1', { _id: 'another' }, 'open sesame'), (error) => error.status === 429)
  assert.equal(await w.unlocks.findOne({ userId: 'another' }), null)
  // whoever entered it before keeps the slate
  // the next hour starts the count again
  w.later(3600000)
  assert.deepEqual(await w.protection.unlock('KEY12345', { _id: 'another' }, 'open sesame'), { unlocked: true })
  // a right password gives its try back: a full room entering it never uses up the hour
  for (let i = 0; i < LINK_TRIES_PER_HOUR + 5; i += 1) assert.deepEqual(await w.protection.unlock('KEY12345', { _id: `room${i}` }, 'open sesame'), { unlocked: true })
  assert.equal((await w.secrets.findOne({ _id: 's1' })).tries, 0)
  // the per-address rule stands beside the per-connection and per-account ones: thirty wrong ones an hour, as before. A
  // right one no longer counts (a class of 35 behind one address was refused): scripts/classroom-start.test.mjs enters
  // passwords through the method itself. Tries of any kind have a limit too.
  const meteor = await readFile(new URL('../web/app/server/link-protection/meteor.js', import.meta.url), 'utf8')
  assert.deepEqual({ ...WRONG_PASSWORDS }, { max: 30, windowMs: 3600000 })
  assert.match(meteor, /countingWrong\(this\.connection\?\.clientAddress, \(\) => linkProtection\.unlock\(/)
  assert.match(meteor, /unlockLink, clientAddress: \(\) => true \}, 600, 3600000\)/)
})

test('a retry with the same password keeps its stamp: nobody who entered it is asked again', async () => {
  const w = world()
  const first = await w.registry.run(w.person('ana'), 'invites.protect', { shareId: 'share1', password: 'open sesame' })
  assert.equal(body(first).passwordProtected, true)
  const stamp = (await w.grants.findOne({ _id: 's1' })).guard.stamp
  await w.protection.unlock('KEY12345', { _id: 'gus' }, 'open sesame')
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  assert.equal((await w.grants.findOne({ _id: 's1' })).guard.stamp, stamp)
  assert.equal((await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' })).accessLevel, 'EDIT')
  // a different password is a new one
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'other secret' })
  assert.notEqual((await w.grants.findOne({ _id: 's1' })).guard.stamp, stamp)
  assert.equal(await openSlateRole(w.stores, 'KEY12345', { _id: 'gus' }), null)
})

test('the Share dialog making a protected link private or public forgets its hash', async () => {
  const meteor = await readFile(new URL('../web/app/server/methods/slateAccess.js', import.meta.url), 'utf8')
  assert.match(meteor, /await change\(\{ board, boards, grants, owner, session, secrets: SlateLinkSecrets\.rawCollection\(\) \}\)/)
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  const context = async () => ({ board: await w.slates.findOne({ _id: 's1' }), boards: w.slates, grants: w.grants, secrets: w.secrets, owner: { _id: 's1', userId: 'ana' }, session: {} })
  await configureGeneralLink(await context(), { type: 'private', permission: 'READ', generateKey: () => 'NEWKEY01' })
  assert.equal(w.secrets.docs().length, 0)
})

test('an end date ends the live room too: the relay token never outlives the link', async () => {
  const w = world()
  const end = T0 + 5 * 60000
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', expiresAt: new Date(end).toISOString() })
  assert.equal(nextLinkEnd(w.grants.docs(), T0), end)
  assert.equal(nextLinkEnd(w.grants.docs(), end), null)
  const stores = { ...w.stores, access: w.grants, guestViews: memoryCollection() }
  const access = await relayAccess(stores, { user: { _id: 'gus' }, routeKey: 'KEY12345', readOnly: true })
  assert.equal(access.code, 'ok')
  assert.equal(access.until, end)
  const settings = { slateboxAPI: { publicKey: 'pk-test', secretKey: 'sk-test' } }
  const params = relayParams({ settings, access, now: new Date(T0), legacy: false })
  assert.equal(params.exp, Math.floor(end / 1000))
  assert.equal(readRoomToken(params.token).exp, Math.floor(end / 1000))
  // no protected end: the usual 15 minutes; the end passed: no token at all
  assert.equal(relayParams({ settings, access: { ...access, until: undefined }, now: new Date(T0), legacy: false }).exp, Math.floor(T0 / 1000) + 15 * 60)
  assert.equal(relayParams({ settings, access, now: new Date(end), legacy: false }), null)
  // the owner's own token is not cut short
  assert.equal((await relayAccess(stores, { user: { _id: 'ana' }, shareId: 'share1', readOnly: true })).until, undefined)
})

test('an open subscription stops when the sharing changes so this person may not read, or the link ends', async () => {
  let now = T0
  const timers = []
  let changed = null
  let allowed = true
  let stopped = 0
  let observed = 0
  const stopFns = []
  const watcher = await watchSlateAccess({
    observe: async (onChange) => { changed = onChange; return { stop: () => { observed += 1 } } },
    nextEnd: async () => T0 + 60000,
    mayRead: async () => allowed,
    stop: () => { stopped += 1; for (const fn of stopFns) fn() },
    onStop: (fn) => stopFns.push(fn),
    setTimer: (fn, ms) => { timers.push({ fn, ms }); return timers.length },
    clearTimer: () => {},
    now: () => now,
  })
  assert.equal(timers.at(-1).ms, 60050, 'a moment after the link ends')
  // a sharing change that still lets them read: kept, timer armed again
  changed()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(stopped, 0)
  // the end date comes: the rule now says no, the subscription stops and the observer goes
  now = T0 + 60050
  allowed = false
  timers.at(-1).fn()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(stopped, 1)
  assert.equal(observed, 1)
  await watcher.check()
  assert.equal(stopped, 1, 'once')
  // a far end date is waited for a day at a time
  const far = []
  await watchSlateAccess({ observe: async () => ({ stop() {} }), nextEnd: async () => T0 + 400 * DAY, mayRead: async () => true, stop() {}, onStop() {},
    setTimer: (fn, ms) => far.push(ms), clearTimer() {}, now: () => T0 })
  assert.equal(far[0], RECHECK_MAX_DELAY_MS)
  // the slate's subscriptions ask again: comments, chat, agent runs, transcripts, the names beside comments, live edits
  const pubs = await readFile(new URL('../web/app/server/publications.js', import.meta.url), 'utf8')
  const kept = [...pubs.matchAll(/await keepSlateReadable\(this, slate(?:, (\{.*\}))?\)/g)].map((found) => found[1] ?? '').sort()
  assert.deepEqual(kept, [
    '', // the names beside comments: by no project's link
    '{ ...byLink, may: canReadComments }',
    // agent runs, as an editor for whoever got the words behind them; live edits. The Living architecture link counts in these two
    '{ architectureLink: true, ...byLink, ...(canEdit && { may: canEditSlate }) }',
    '{ architectureLink: true, inPage: true }',
    // chat and transcripts ask for the right to comment, before and while they are open
    '{ inPage: true, may: canReadTalk }',
    '{ inPage: true, may: canReadTalk }',
  ].sort())
  assert.equal(pubs.match(/canReadTalk\(this\.userId, slate, \{ inPage: true \}\)\) \{[^}]*?(return this\.ready\(\)\s+\}\s+)?await keepSlateReadable\(this, slate, \{ inPage: true, may: canReadTalk \}\)/g).length, 2)
  assert.equal(pubs.match(/const byLink = \{ projectKey: cleanProjectKey\((opts\?|filter)\.projectKey\), inPage: true \}/g).length, 2)
  const wiring = await readFile(new URL('../web/app/server/link-protection/live-recheck-meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /observe: \(check\) => followSlate\(slate, \['sharingRevision'\], check, /) // slate-marks.test.mjs
  // the decision is the pure slateStillReadable (live-recheck.mjs); the wiring reads the slate now, canReadSlate, and the
  // owner of a trashed slate, and keeps byRecipe current through its recipe() callback
  assert.match(wiring, /const fresh = await findSlate\(\{ slateId \}\)/)
  assert.match(wiring, /return slateStillReadable\(\{/)
  assert.match(wiring, /read: \(record, options\) => canReadSlate\(sub\.userId, record, \{ \.\.\.how, \.\.\.options \}\),/)
  // the publication's own right is asked the way the person came: by a project's link, from a page
  assert.match(wiring, /const how = \{ projectKey, inPage \}/)
  assert.match(wiring, /may: may && \(\(userId, record\) => may\(userId, record, how\)\),/)
  assert.match(wiring, /ownerWhileTrashed,/)
  // asked every pass while the slate is in the trash, so a former owner (given away or deleted) ends at the next pass
  assert.match(wiring, /trashed = !fresh/)
  assert.match(wiring, /every: \(\) => byRecipe \|\| trashed \}/)
  // the seed writes only while no question has answered yet, so a slow seed cannot undo what a question settled
  assert.match(wiring, /\.then\(\(without\) => \{ if \(!answered\) byRecipe = !without \}, \(\) => \{ if \(!answered\) byRecipe = true \}\)/)
  assert.match(wiring, /collection\('slateTrash'\)\.findOne\(\{ _id: slateId \}, \{ projection: \{ userId: 1 \} \}\)/)
  // the owner exception at the top of keepSlateReadable is gone: the owner is watched too, so a former owner is caught
  assert.doesNotMatch(wiring, /if \(sub\.userId && slate\.userId === sub\.userId\) return/)
  assert.match(wiring, /export async function keepSlateReadable\(sub, slate, \{ architectureLink = false, projectKey = null, inPage = false, may = null \} = \{\}\)/)
})

test('slateStillReadable: the owner is asked against who owns the slate now, through the trash, and the link is asked without it first', async () => {
  const seen = []
  const recipe = (onlyByLink) => seen.push(onlyByLink)
  const read = async (slate, options) => { seen.push(['read', slate.id, options?.architectureLink || false]); return slate.readable }
  const trashedOwner = (userId) => async () => userId
  // present owner, active slate: canReadSlate says yes (its own owner check), feed stays
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: { id: 's', readable: true }, read, ownerWhileTrashed: trashedOwner(null), recipe }), true)
  // former owner, active slate (ownership moved): canReadSlate says no, feed ends
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: { id: 's', readable: false }, read, ownerWhileTrashed: trashedOwner(null), recipe }), false)
  // present owner, slate in the trash (findSlate null): stays, so delete + restore needs no reload
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: null, read, ownerWhileTrashed: trashedOwner('ada'), recipe }), true)
  // a former owner, or a slate deleted for good: the trash has someone else, or nobody; the feed ends
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: null, read, ownerWhileTrashed: trashedOwner('bob'), recipe }), false)
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: null, read, ownerWhileTrashed: trashedOwner(null), recipe }), false)
  // a guest (no userId) never owns anything in the trash
  assert.equal(await slateStillReadable({ sub: { userId: null }, fresh: null, read, ownerWhileTrashed: trashedOwner('ada'), recipe }), false)
  // the may-right (chat, transcripts) is asked as given on an active slate
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: { id: 's' }, may: (u, s) => Boolean(u && s), read, ownerWhileTrashed: trashedOwner(null), recipe }), true)
  // the Living architecture link: asked without it first; only when that is no is it asked with the link, and then recipe(true)
  seen.length = 0
  assert.equal(await slateStillReadable({ sub: { userId: 'ada' }, fresh: { id: 's', readable: false }, architectureLink: true, read: async (s, o) => { seen.push(o?.architectureLink || false); return Boolean(o?.architectureLink) }, ownerWhileTrashed: trashedOwner(null), recipe: (v) => seen.push(['recipe', v]) }), true)
  assert.deepEqual(seen, [false, true, ['recipe', true]], 'without the link first (no), then with it (yes), then marked link-only')
})

test('a question that gets no answer is asked again and ends the feed after half a minute, never at once', async () => {
  const feed = async (mayRead) => {
    const timers = new Map()
    let next = 0
    let ended = 0
    let changed
    const watcher = await watchSlateAccess({ observe: async (check) => { changed = check; return { stop() {} } }, nextEnd: async () => null, mayRead, stop: () => { ended += 1 }, onStop() {},
      setTimer: (fn, ms) => { next += 1; timers.set(next, { fn, ms }); return next }, clearTimer: (id) => timers.delete(id) })
    const fire = async (ms) => { for (const [id, timer] of [...timers]) if (timer.ms === ms) { timers.delete(id); timer.fn() } await new Promise((resolve) => setImmediate(resolve)) }
    return { watcher, changed: () => changed(), fire, ended: () => ended, waiting: () => [...timers.values()].map((one) => one.ms).sort((a, b) => a - b) }
  }
  let answer = async () => { throw new Error('database away') }
  const one = await feed(() => answer())
  await one.changed()
  assert.equal(one.ended(), 0)
  assert.deepEqual(one.waiting(), [ASK_AGAIN_MS, UNANSWERED_MS])
  await one.fire(ASK_AGAIN_MS)
  await one.changed()
  assert.deepEqual(one.waiting(), [ASK_AGAIN_MS, UNANSWERED_MS], 'one of each, however often it is asked')
  answer = async () => true
  await one.fire(ASK_AGAIN_MS)
  assert.deepEqual([one.ended(), one.waiting()], [0, []], 'answered: nothing is left waiting')
  answer = async () => { throw new Error('database away') }
  await one.changed()
  await one.fire(UNANSWERED_MS)
  assert.deepEqual([one.ended(), one.waiting()], [1, []])
  // a no after a failure ends it, and so does a question that never comes back
  const two = await feed((() => { let times = 0; return async () => { times += 1; if (times === 1) throw new Error('away'); return false } })())
  await two.changed()
  await two.fire(ASK_AGAIN_MS)
  assert.deepEqual([two.ended(), two.waiting()], [1, []])
  const three = await feed(() => new Promise(() => {}))
  three.changed()
  await three.fire(UNANSWERED_MS)
  assert.equal(three.ended(), 1)
})

test('a visitor on an edit link with an end date keeps their edits and is offered to join until it ends', async () => {
  const w = world()
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', expiresAt: new Date(T0 + DAY).toISOString() })
  const link = await w.grants.findOne({ _id: 's1' })
  assert.equal(guardedRole(link, { now: T0 }), 'EDIT')
  assert.equal(guardedRole(link, { now: T0 + DAY }), null)
  await w.protection.protect({ kind: 'person', userId: 'ana' }, { shareId: 'share1', password: 'open sesame' })
  assert.equal(guardedRole(await w.grants.findOne({ _id: 's1' }), { now: T0 }), null, 'a password link: never without an account')
  const read = (path) => readFile(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(await read('methods/kept-native-slate.js'), /if \(!link \|\| guardedRole\(link, \{ now: Date\.now\(\) \}\) !== 'EDIT'\) return null/)
  const creative = await read('methods/creative-slates.js')
  assert.match(creative, /canJoin = Boolean\(link && guardedRole\(link, \{ now: Date\.now\(\) \}\) === edit\)/)
  assert.match(creative, /SlateAccess\.find\(\{ slateId: id \}, \{ fields: \{ userId: 1, type: 1, accessKey: 1, slateAccessPermissionId: 1, guard: 1, endedAt: 1 \} \}\)/)
})
test('steady slow yes answers keep the feed open: the limit is cleared after each answered question and re-armed for the next', async () => {
  const timers = new Map()
  let next = 0
  let ended = 0
  let changed
  await watchSlateAccess({
    observe: async (check) => { changed = check; return { stop() {} } },
    nextEnd: async () => null,
    mayRead: async () => true,
    stop: () => { ended += 1 },
    onStop() {},
    setTimer: (fn, ms) => { next += 1; timers.set(next, { fn, ms }); return next },
    clearTimer: (id) => timers.delete(id),
  })
  const flush = () => new Promise((r) => setImmediate(r))
  const waiting = () => [...timers.values()].map((t) => t.ms)
  for (let i = 0; i < 4; i += 1) { changed(); await flush() } // four questions, each answered yes, each end-date read done
  assert.equal(ended, 0, 'steady yes answers never end the feed')
  assert.ok(!waiting().includes(UNANSWERED_MS), 'the limit is cleared after each answered question, not left armed to fire')
})

test('the unanswered limit is re-armed before each question: a later question that hangs, or a hanging end-date read, still ends the feed at 30s', async () => {
  const run = async ({ mayRead, nextEnd = async () => null }) => {
    const timers = new Map()
    let next = 0
    let ended = 0
    let changed
    await watchSlateAccess({
      observe: async (check) => { changed = check; return { stop() {} } },
      nextEnd,
      mayRead,
      stop: () => { ended += 1 },
      onStop() {},
      setTimer: (fn, ms) => { next += 1; timers.set(next, { fn, ms }); return next },
      clearTimer: (id) => timers.delete(id),
    })
    const flush = () => new Promise((r) => setImmediate(r))
    return {
      ended: () => ended,
      waiting: () => [...timers.values()].map((t) => t.ms),
      changed: () => changed(),
      flush,
      fire: async (ms) => { for (const [id, t] of [...timers]) if (t.ms === ms) { timers.delete(id); t.fn() } await flush() },
    }
  }

  // crash-reviewer, case A: a notice arrives during a yes, and the next question in the same loop never comes back.
  let a = 0
  let yesA
  let freeA
  const caseA = await run({ mayRead: () => { a += 1; return a === 1 ? new Promise((r) => { yesA = () => r(true) }) : new Promise((r) => { freeA = () => r(true) }) } })
  caseA.changed() // question 1 pending, the limit is armed
  await caseA.flush()
  caseA.changed() // a notice during the yes: the loop will run again
  yesA() // the first answer is yes
  await caseA.flush(); await caseA.flush() // the second question starts and has not come back
  assert.ok(caseA.waiting().includes(UNANSWERED_MS), 'the limit is re-armed for the hanging second question')
  await caseA.fire(UNANSWERED_MS)
  assert.equal(caseA.ended(), 1, 'the feed ends at 30s though the first answer was yes')
  freeA(); await caseA.flush() // let the dangling question settle (the feed has ended, so the check just returns)

  // crash-reviewer, case B: a yes, then reading the link's end date never comes back. nextEnd answers at setup (the first
  // arm) and hangs on the arm that follows the yes.
  let yesB
  let freeB
  let ends = 0
  const caseB = await run({
    mayRead: () => new Promise((r) => { yesB = () => r(true) }),
    nextEnd: () => { ends += 1; return ends >= 2 ? new Promise((r) => { freeB = () => r(null) }) : Promise.resolve(null) },
  })
  caseB.changed()
  await caseB.flush()
  yesB() // yes, then arm() hangs reading the end date
  await caseB.flush(); await caseB.flush()
  assert.ok(caseB.waiting().includes(UNANSWERED_MS), 'the limit stays armed until the end-date read answers')
  await caseB.fire(UNANSWERED_MS)
  assert.equal(caseB.ended(), 1, 'a hanging end-date read ends the feed at 30s')
  freeB(); await caseB.flush()
})

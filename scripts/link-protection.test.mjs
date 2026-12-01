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
import { createLinkProtection, unlockId } from '../web/app/server/link-protection/core.mjs'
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
  assert.equal((await openSlateRole(w.stores, 'KEY12345', { _id: 'nia' })).accessLevel, 'COMMENT', 'a person the sharing names, by the link too')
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
  for (const id of ['invites.protect', 'trash.list', 'trash.restore', 'trash.purge']) assert.ok(manifest.methods.some((method) => method.name === id), `${id} is a client method`)
  const bound = new Map(boundActions(registry).map((action) => [action.id, action]))
  for (const id of ['invites.protect', 'trash.restore', 'trash.purge']) {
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
})

test('every door of the slate rule reads protected links through openGuardedRows', async () => {
  const read = (path) => readFile(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')
  assert.match(await read('common/slate-open-role.mjs'), /await openGuardedRows\(await listGrants\(/)
  assert.match(await read('methods/native-slate-save.mjs'), /await openGuardedRows\(await access\.find\(/)
  const access = await read('common/slate-access.js')
  assert.match(access, /openGuardedRows\(await SlateAccess\.find\(/)
  // canReadSlate no longer opens every unlisted slate: only one whose link is unprotected.
  assert.match(access, /if \(!links\.some\(isGuarded\)\) return true/)
  const slates = await read('methods/slates.js')
  assert.match(slates, /slateAccessPermissionId: 1, guard: 1/)
  assert.match(slates, /isLinkUnlocked,/)
  // The guest admission and the team-names publication follow canReadSlate for unlisted slates.
  assert.match(await read('methods/organizations.js'), /slate\.options\.isUnlisted && !slate\.options\.isPublic && !await canReadSlate\(/)
  assert.match(await read('publications.js'), /slate\.options\?\.isUnlisted && await canReadSlate\(this\.userId, slate\)/)
})

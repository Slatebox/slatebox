// A school roster's holder account (roster/service.mjs holderAccount: it holds a teacher-who-left's slates while their class
// waits) is nobody: no sign-in token of any kind is ever made for it, by any way in, and none made before acts.
//  - every sign-in token the server makes goes through Accounts._insertLoginToken (a password, a school or single
//    sign-on, a link by mail, an embed's session: roster/meteor.js wraps it), and it refuses the holder;
//  - an API, MCP or CLI token: none is made for it, and one that exists (an app's access token is written straight to
//    the store, server/oauth) never acts.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/roster-holder-signin.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/roster/meteor.js')
const { createApiTokenService, hashApiToken } = await import('../web/app/server/api-token-core.mjs')
const { Accounts, Meteor } = meteor

const HOLDER = 'rosterholder-c1'
await Meteor.users.insertAsync({ _id: HOLDER, profile: { firstName: 'Unattended', lastName: 'classes' }, emails: [], rosterHolder: { connectionId: 'c1' }, createdByRoster: true })
// one whose id does not say so: the field decides too
await Meteor.users.insertAsync({ _id: 'holder-2', profile: {}, emails: [], rosterHolder: { connectionId: 'c2' } })
await Meteor.users.insertAsync({ _id: 'pat', profile: { firstName: 'Pat' }, emails: [{ address: 'pat@example.test', verified: true }] })

test('no sign-in token is made for the holder, whatever makes it; a person gets theirs', async () => {
  for (const id of [HOLDER, 'holder-2']) {
    await assert.rejects(Accounts._insertLoginToken(id, Accounts._generateStampedLoginToken()), { error: 403 }, id)
    assert.equal((await Meteor.users.findOneAsync({ _id: id })).services?.resume?.loginTokens, undefined, `${id}: nothing written`)
  }
  await Accounts._insertLoginToken('pat', Accounts._generateStampedLoginToken())
  assert.equal((await Meteor.users.findOneAsync({ _id: 'pat' })).services.resume.loginTokens.length, 1)
})

test('nor for an account that is being deleted, or put together with another', async () => {
  for (const [id, classroom, error] of [['going', { deletingAt: new Date() }, 403], ['joining', { joining: 'row' }, 'putting_together']]) {
    await Meteor.users.insertAsync({ _id: id, profile: { firstName: 'Kim' }, emails: [], classroom })
    await assert.rejects(Accounts._insertLoginToken(id, Accounts._generateStampedLoginToken()), { error }, id)
    assert.equal((await Meteor.users.findOneAsync({ _id: id })).services?.resume?.loginTokens, undefined, `${id}: nothing written`)
  }
})

test('every place that makes a sign-in token makes it through Accounts._insertLoginToken', () => {
  // a sign-in token written another way would get round the refusal: the server writes loginTokens only to clear them
  const files = ['server/confirm-address/meteor.js', 'server/methods/users.js', 'server/roster/meteor.js', 'server/scim/meteor.js', 'server/scim/deprovision.mjs', 'server/methods/guest-handover.js', 'server/confirm-address/core.mjs']
  for (const file of files) {
    const text = readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /\$push[^\n]*loginTokens|_insertHashedLoginToken/, file)
  }
  const roster = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  assert.match(roster, /Accounts\._insertLoginToken = async/, 'the refusal wraps the one place')
  assert.match(roster, /attempt\.user\?\.rosterHolder\) throw/, 'and a sign-in attempt is refused before it')
})

function tokenService() {
  const rows = new Map()
  const apiTokens = {
    insertAsync: async (doc) => { const _id = `t${rows.size + 1}`; rows.set(_id, { _id, ...doc }); return _id },
    findOneAsync: async (q) => [...rows.values()].find((row) => row.tokenHash === q.tokenHash && row.revokedAt === null) || null,
    updateAsync: async () => 1,
  }
  const users = { findOneAsync: (q, o) => Meteor.users.findOneAsync(q, o) }
  return { rows, service: createApiTokenService({ apiTokens, users, slates: {}, slateAccess: {} }) }
}

test('no API, MCP or CLI token is made for the holder, and one that exists never acts', async () => {
  const { rows, service } = tokenService()
  for (const id of [HOLDER, 'holder-2']) await assert.rejects(service.createApiToken({ userId: id, name: 'x', scopes: ['slates:read'] }), { code: 'not_a_person' })
  assert.equal(rows.size, 0)
  // an app's access token, written straight to the store (server/oauth core.mjs, device.mjs), and a personal one
  const ask = (raw) => service.authenticateApiRequest({ headers: { authorization: `Bearer ${raw}` } }, { audience: 'https://app.example.test/mcp' })
  for (const [raw, kind] of [['sbx_abcd1234_secret', null], ['sbo_abcd1234_secret', 'oauth']]) {
    rows.set(raw, { _id: raw, userId: HOLDER, tokenHash: hashApiToken(raw), revokedAt: null, scopes: ['slates:read'], orgId: null, ...(kind && { kind, resource: 'https://app.example.test/mcp', expiresAt: Date.now() + 60_000 }) })
    assert.equal(await ask(raw), null, raw.slice(0, 4))
  }
  // a person's works as ever
  const made = await service.createApiToken({ userId: 'pat', name: 'mine', scopes: ['slates:read'] })
  assert.ok(made.token)
  assert.ok(await ask(made.token))
})

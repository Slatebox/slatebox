// Invite-only sign-up and per-address sign-in limits on a self-hosted Slatebox the internet can
// reach (web/app/server/self-host-setup/guard.mjs, guard-meteor.js).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  ADDRESS_LIMITS, FAILED_SIGN_IN, INVITE_ONLY_MESSAGE, createFailureCounter, signUpRefusal, signupMode,
} from '../web/app/server/self-host-setup/guard.mjs'

const read = (path) => readFileSync(new URL(`../web/app/server/${path}`, import.meta.url), 'utf8')

test('sign-up mode: invite only when the settings say so; anything else is open, as before', () => {
  assert.equal(signupMode({ selfHosted: { signup: 'invite' } }), 'invite')
  assert.equal(signupMode({ selfHosted: { signup: 'open' } }), 'open')
  assert.equal(signupMode({}), 'open')
  assert.equal(signupMode({ selfHosted: { signup: 'INVITE' } }), 'open')
})

test('invite only: no guest and no self-made password account; invitations, single sign-on and the setup link get in', () => {
  const invite = { mode: 'invite', setUp: true }
  assert.equal(signUpRefusal({ isAnonymous: true }, invite), INVITE_ONLY_MESSAGE)
  assert.equal(signUpRefusal({ services: { password: {} }, emails: [{ address: 'a@example.com' }] }, invite), INVITE_ONLY_MESSAGE)
  assert.equal(signUpRefusal({ services: { password: {} } }, { ...invite, trusted: true }), null, 'a team invitation (made by the server)')
  assert.equal(signUpRefusal({ services: { password: {} }, orgId: 'team1' }, invite), null)
  assert.equal(signUpRefusal({ services: { sso: { id: 'x' } } }, invite), null, 'single sign-on has its own rules (SLATEBOX_SSO_DEFAULT_ROLE)')
  assert.equal(signUpRefusal({ services: { password: {} } }, { ...invite, setUp: false }), null, 'before setup the setup link decides')
  assert.equal(signUpRefusal({ isAnonymous: true }, { mode: 'open', setUp: true }), null)
  assert.equal(signUpRefusal({ services: { password: {} } }, { mode: 'open' }), null)
})

test('failed sign-ins are counted per address: past the limit that address waits; others do not', () => {
  let clock = 0
  const counter = createFailureCounter({ now: () => clock })
  for (let i = 0; i < FAILED_SIGN_IN.max - 1; i += 1) counter.record('203.0.113.9')
  assert.equal(counter.blocked('203.0.113.9'), false)
  counter.record('203.0.113.9')
  assert.equal(counter.blocked('203.0.113.9'), true)
  assert.equal(counter.blocked('198.51.100.2'), false)
  assert.equal(counter.blocked(null), false, 'no address is never blocked (a loopback check)')
  clock += FAILED_SIGN_IN.windowMs
  assert.equal(counter.blocked('203.0.113.9'), false, 'the window passes')
  const small = createFailureCounter({ max: 1, limit: 3, now: () => clock })
  for (const address of ['a', 'b', 'c', 'd']) small.record(address)
  assert.equal(small.blocked('a'), false, 'the oldest address was let go past the size limit')
  assert.equal(small.blocked('d'), true)
})

test('making an account, resetting a password and making a guest are limited per address too', () => {
  const names = ADDRESS_LIMITS.map(([name]) => name)
  for (const name of ['createUser', 'forgotPassword', 'resetPassword', 'users.resetPassword', 'users.createAnonymous']) assert.ok(names.includes(name), name)
  for (const [, count, interval] of ADDRESS_LIMITS) assert.ok(count > 0 && interval >= 60000)
})

test('the guard runs on self-hosted servers only, keyed by the visitor address, and only password and passkey failures count', () => {
  const meteor = read('self-host-setup/guard-meteor.js')
  assert.match(meteor, /^if \(setupAppliesHere\) \{/m)
  assert.match(meteor, /clientAddress: \(\) => true/)
  assert.match(meteor, /\['password', 'passkey'\]\.includes\(attempt\?\.type\)/, 'a resume (every page load) is never counted')
  assert.match(meteor, /createdByServer\(\)/)
  assert.match(read('self-host-setup/meteor.js'), /import '\.\/guard-meteor\.js'/)
  assert.match(read('common/accounts.js'), /export function createdByServer\(\)/)
})

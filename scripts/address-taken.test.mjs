// A guest who saves an account with an address another account has, before the form's check of the address answered, read
// "Internal server error" (2026-12-19): the database refuses the write (Meteor's unique index on emails.address), and
// users.identify passed that on (web/app/server/common/address-taken.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/address-taken.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { ADDRESS_TAKEN, ADDRESS_TAKEN_REASON, addressTaken } from '../web/app/server/common/address-taken.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const refused = (extra) => Object.assign(new Error('E11000 duplicate key error collection: meteor.users index: emails.address_1 dup key: { emails.address: "a@b.invalid" }'), { code: 11000 }, extra)

test('the refused write is told apart by its index: only the address one means the address is taken', () => {
  assert.equal(addressTaken(refused({ keyPattern: { 'emails.address': 1 } })), true)
  assert.equal(addressTaken(refused()), true, 'a server that names the index in the message only')
  assert.equal(addressTaken(refused({ keyPattern: { username: 1 } })), false)
  assert.equal(addressTaken(Object.assign(new Error('E11000 duplicate key error index: username_1'), { code: 11000 })), false)
  for (const other of [null, undefined, new Error('emails.address'), { code: 50, message: 'emails.address' }]) assert.equal(addressTaken(other), false)
})

// users.identify's own write, run: what it throws for each refusal
const write = (updateAsync) => {
  const source = /try \{\s*await Meteor\.users\.updateAsync\(\s*\{ _id: Meteor\.userId\(\) \},[\s\S]*?\n {4}\} catch \(error\) \{[\s\S]*?\n {4}\}/.exec(read('server/methods/users.js'))?.[0]
  assert.ok(source, 'users.identify answers for a refused write')
  class MeteorError extends Error { constructor(error, reason) { super(reason); Object.assign(this, { error, reason }) } }
  const Meteor = { Error: MeteorError, userId: () => 'guest', users: { updateAsync } }
  return new Function('Meteor', 'updateUser', 'addressTaken', 'ADDRESS_TAKEN', 'ADDRESS_TAKEN_REASON', `return (async () => { ${source} })()`)(Meteor, {}, addressTaken, ADDRESS_TAKEN, ADDRESS_TAKEN_REASON)
}

test('saving an account says the address has one, in the words a passkey sign-up has; any other failure stays itself', async () => {
  await assert.rejects(write(async () => { throw refused() }), { error: ADDRESS_TAKEN, reason: ADDRESS_TAKEN_REASON })
  await assert.rejects(write(async () => { throw new Error('connection lost') }), /connection lost/)
  await write(async () => 1)
  assert.ok(read('server/passkeys/core.mjs').includes(`'${ADDRESS_TAKEN}': '${ADDRESS_TAKEN_REASON}'`), 'one code and one sentence for both ways')
  // nothing more is said than the form's own check says to anyone (users.get: how many accounts have the address)
  assert.doesNotMatch(ADDRESS_TAKEN_REASON, /google|github|microsoft|password|passkey|team/i)
})

test('the form then shows what its own check shows (sign in, or another address), and only to a guest', () => {
  const form = read('imports/ui/common/Register.jsx')
  assert.match(form, /if \(!isAnon \|\| err\?\.error !== 'email-taken'\) return false\s*handleExistingUser\(/)
  assert.equal((form.match(/catch \(err\) \{\n\s*if \(addressRefused\(err\)\) return false\n/g) || []).length, 2, 'with a password and with a passkey')
})

test('its three answers fit a phone: the buttons take a second row rather than two lines each', () => {
  assert.match(read('imports/ui/common/confirm/Confirm.jsx'), /<DialogActions disableSpacing sx=\{\{ flexWrap: 'wrap', gap: 1, pt: 2 \}\}>/)
})

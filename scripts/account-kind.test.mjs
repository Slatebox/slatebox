// A guest who opens the sign-in page signs in there (owner report 2026-12-02: in a browser that had a
// guest, /login sent them to My slates as the guest before the password could be used). The page took
// an account whose guest flag had not arrived (the 'me' subscription had stopped, so only Meteor's own
// fields were on the page) for a member's. Now one rule says who is signed in, a member only when the
// flag says so, and the server sends the flag with the account on every page.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { accountKind, isMember, SESSION_USER_FIELDS } from '../web/app/imports/api/common/account-kind.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('an account is a member only when its guest flag says false', () => {
  assert.equal(accountKind({}), 'none')
  assert.equal(accountKind({ userId: null, loggingIn: true }), 'loading')
  assert.equal(accountKind({ userId: 'u1', user: null }), 'loading', 'the account has not arrived')
  // The account as Meteor's own publication sent it before the fix: no flag. Never a member.
  assert.equal(accountKind({ userId: 'u1', user: { _id: 'u1', emails: [{ address: 'guest-x@anonymous.slatebox.invalid' }], profile: {} } }), 'loading')
  assert.equal(accountKind({ userId: 'u1', user: { _id: 'u1', isAnonymous: true } }), 'guest')
  assert.equal(accountKind({ userId: 'u1', user: { _id: 'u1', isAnonymous: false } }), 'member')
  assert.equal(isMember({ _id: 'u1' }), false)
  assert.equal(isMember(null), false)
  assert.equal(isMember({ isAnonymous: true }), false)
  assert.equal(isMember({ isAnonymous: false }), true)
})

test('the server sends the guest flag with the signed-in account on every page', () => {
  // Restated (Slatebox Classes, 2026-12-03): and a student account's flag, so no pay or upgrade prompt is drawn for it.
  // Restated (2026-12-25): and since when the school is asked whose the account is, for the question on a student's page (still-you.test.mjs).
  // and whether two accounts of a student are being put together, and which other one was theirs (together.test.mjs).
  assert.deepEqual({ ...SESSION_USER_FIELDS }, { isAnonymous: 1, 'classroom.student': 1, 'classroom.askSince': 1, 'classroom.joining': 1, 'classroom.had': 1 })
  const publications = app('server/publications.js')
  // A universal publication (null name: every connection has it, and a login waits for it).
  assert.match(publications, /Meteor\.publish\(null, function sessionAccountFlag\(\) \{\n  if \(!this\.userId\) return this\.ready\(\)\n  return Meteor\.users\.find\(\{ _id: this\.userId \}, \{ fields: \{ \.\.\.SESSION_USER_FIELDS \} \}\)/)
})

test('the sign-in pages send on a member only, never a guest or an account still arriving', () => {
  const login = app('imports/ui/pages/Login.jsx')
  assert.match(login, /useTracker\(\(\) => accountKind\(\{ userId: Meteor\.userId\(\), loggingIn: Meteor\.loggingIn\(\), user: Meteor\.user\(\) \}\)/)
  assert.match(login, /if \(kind === 'member'\) return <Navigate replace to=\{destination\} \/>/)
  assert.doesNotMatch(login, /!Meteor\.user\(\)\.isAnonymous/)
  // an emailed link's page goes on only after the link's own sign-in; whoever was here before never sends it on
  const link = app('imports/ui/pages/ConfirmAddress.jsx')
  assert.match(link, /await signIn\(session\)[\s\S]{0,420}return onward\(\)/)
  assert.match(link, /if \(proof\.clear && isMember\(Meteor\.user\(\)\)\) await signOutHere\(\)/)
  assert.doesNotMatch(link, /!Meteor\.user\(\)\.isAnonymous/)
})

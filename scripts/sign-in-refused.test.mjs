// A turned-off account: the sign-in page says so once the password was right; with a wrong one it reads what everybody
// reads, and so does the server's own answer.
// Run: node --test scripts/sign-in-refused.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { signInLinkRefusedWords, signInRefusedWords } from '../web/app/imports/ui/common/sign-in-refused.mjs'
import { DISABLED_DETAIL, DISABLED_MESSAGE, disabledLoginRefusal } from '../web/app/server/scim/deprovision.mjs'

const read = (file) => readFileSync(new URL(`../web/app/${file}`, import.meta.url), 'utf8')
const NO_MATCH = 'That email and password don’t match. Try again, or reset your password.'
const refusal = (error, reason, details) => Object.assign(new Error(reason), { error, reason, details })

// Meteor's order (accounts-base _validateLogin): each check sees the attempt, and what one throws becomes the answer
function answerOf(user, passwordRight) {
  const attempt = { type: 'password', user, allowed: passwordRight, error: passwordRight ? undefined : refusal(403, 'Something went wrong. Please check your credentials.') }
  const check = () => {
    const words = disabledLoginRefusal(attempt)
    if (words) throw refusal(403, words, DISABLED_DETAIL)
    return attempt.allowed
  }
  try { if (!check()) attempt.allowed = false } catch (error) { attempt.allowed = false; attempt.error = error }
  return attempt
}

test('the right password of a turned-off account: refused, and told why', () => {
  const { allowed, error } = answerOf({ _id: 'nia', isDisabled: true }, true)
  assert.equal(allowed, false)
  assert.equal(signInRefusedWords(error), DISABLED_MESSAGE)
})

test('a wrong password reads the same for an account that is on, one that is off and an address nobody has', () => {
  const on = answerOf({ _id: 'mia' }, false)
  const off = answerOf({ _id: 'nia', isDisabled: true }, false)
  const none = answerOf(undefined, false)
  for (const { allowed, error } of [on, off, none]) {
    assert.equal(allowed, false)
    assert.deepEqual([error.error, error.reason, error.details], [on.error.error, on.error.reason, undefined])
    assert.equal(signInRefusedWords(error), NO_MATCH)
  }
})

test('any other refusal, or none given, reads as before', () => {
  for (const error of [undefined, null, {}, refusal(403, 'x'), refusal('clearing', 'x', 'other'), { details: DISABLED_DETAIL }]) assert.equal(signInRefusedWords(error), NO_MATCH)
})

test('a sign-in link that could not be sent is said: a company\u2019s own sign-in, too many tries, or no mail', () => {
  const company = 'Your company signs in with its own sign-in.'
  assert.equal(signInLinkRefusedWords(refusal(403, company)), company)
  assert.match(signInLinkRefusedWords(refusal('too-many-requests', 'Error, too many requests. [x] 12 seconds')), /^That was a lot of tries\. Wait a minute/)
  for (const error of [refusal(500, 'Internal server error'), refusal(403), undefined]) assert.match(signInLinkRefusedWords(error), /^The sign-in link could not be sent just now\. Sign in another way/)
  assert.match(read('imports/ui/pages/Login.jsx'), /generateSpecialUseLoginToken, \{ email: eml, asEmail: true \}\)\n\s+\} catch \(error\) \{\n\s+setGlobalMessage\(\{ visible: true, text: signInLinkRefusedWords\(error\)/)
})

test('the server and the page use them', () => {
  assert.match(read('server/scim/meteor.js'), /const refusal = disabledLoginRefusal\(attempt\)\n\s+if \(refusal\) throw new Meteor\.Error\(403, refusal, DISABLED_DETAIL\)\n\s+return attempt\.allowed/)
  assert.match(read('imports/ui/pages/Login.jsx'), /text: signInRefusedWords\(err\)/)
})

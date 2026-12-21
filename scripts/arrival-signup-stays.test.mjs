// Sign-up keeps you on the slate (arrival-friction-2, LAUNCH-CRITICAL). The HN desktop walk on PROD (2026-12-06,
// hn-journey/desktop/08c-signup-after.png): right after "Save my Slatebox" a full-screen "Verify your email" page replaced
// the canvas, though the form had just said "Your slate remains available while you verify". On a phone (390, 22-after-
// signup.png) a verify sheet covered the Edit button under a toast that said the opposite ("Check your inbox" vs Resend).
// Now the form closes on every save and one toast carries the next step, with Resend beside it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { AFTER_SAVE_WORDS, REGISTRATION_MODES, STILL_WAITING, afterGuestSave, answerOrSaved, shownRegistrationMode } from '../web/app/imports/ui/common/guestRegistration.mjs'
import { registrationCopy } from '../web/app/imports/ui/common/accountCopy.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('a save always closes the form; the toast names the address and says keep working', () => {
  const mailed = afterGuestSave({ sent: true, email: ' ada@example.com ' })
  assert.deepEqual(mailed, { close: true, text: 'Your work is saved. Check ada@example.com to confirm your email. Keep working while you wait.', resend: true })
  const noMail = afterGuestSave({ sent: false, email: 'ada@example.com' })
  assert.deepEqual(noMail, { close: true, text: 'Your work is saved. You can sign in with your email and password.', resend: false })
  assert.equal(afterGuestSave({ sent: false, passkey: true }).text, 'Your work is saved. You can sign in with your passkey.')
  assert.equal(AFTER_SAVE_WORDS.resend, 'Resend')
  assert.equal(AFTER_SAVE_WORDS.resent('ada@example.com'), 'Sent again. Check ada@example.com for the link.')
  // and the promise the form makes is the one kept
  assert.match(registrationCopy({ guest: true }).emailHelper, /Your slate remains available while you verify/)
})

test('Register closes on every save and puts Resend on the toast; no step goes on to "Verify your email"', () => {
  const form = read('web/app/imports/ui/common/Register.jsx')
  const claim = form.slice(form.indexOf('async function claimGuestAccount()'), form.indexOf('const invokeRegistration'))
  assert.match(claim, /if \(after\.close\) handleClose\(\)/)
  // the old path kept the dialog open on the verification step for a plain save
  assert.doesNotMatch(claim, /registrationMessage: ''/)
  assert.doesNotMatch(claim, /else setRegistrationDetails/)
  assert.match(claim, /action: \{ label: AFTER_SAVE_WORDS\.resend, run: \(\) => resendVerification\(email\) \}/)
  // Resend is the same server method Profile › Credits uses (rate limited there)
  assert.match(form, /async function resendVerification\(address\) \{\n\s*try \{\n\s*const result = await Meteor\.callAsync\(CONSTANTS\.methods\.users\.sendVerification\)/)
  // the toast renders an action button (client/main.jsx)
  assert.match(read('web/app/client/main.jsx'), /action=\{message\.action && !message\.stay \? \(\s*<Button/)
})

// guest-sign-in.spec, 2026-12-18: the account turns member on the page before the save's answer comes back (the answer
// waits for the email to be sent). Until then the form turned into a full-screen "Verify your email", which closed by
// itself while the person reached for its X.
test('while a guest saves, the form stays the guest\'s: it never turns into "Verify your email"', () => {
  const guest = { _id: 'a', isAnonymous: true }
  const member = { _id: 'a', isAnonymous: false }
  assert.equal(shownRegistrationMode(guest), REGISTRATION_MODES.anonymous)
  assert.equal(shownRegistrationMode(guest, { claiming: true }), REGISTRATION_MODES.anonymous)
  assert.equal(shownRegistrationMode(member, { claiming: true }), REGISTRATION_MODES.anonymous)
  // not saving (the Verify your email page, a save that failed after the account was made): the member's step
  assert.equal(shownRegistrationMode(member), REGISTRATION_MODES.identified)
  assert.equal(shownRegistrationMode(null, { claiming: true }), REGISTRATION_MODES.signedOut)

  const form = read('web/app/imports/ui/common/Register.jsx')
  assert.match(form, /const mode = shownRegistrationMode\(user, \{ claiming \}\)/)
  const claim = form.slice(form.indexOf('async function claimGuestAccount()'), form.indexOf('const invokeRegistration'))
  assert.ok(claim.indexOf('setClaiming(true)') > 0 && claim.indexOf('setClaiming(true)') < claim.indexOf(': identifyUser()'), 'held before the call')
  assert.match(claim, /if \(!identified\) setClaiming\(false\)/)
  assert.match(claim, /catch \(err\) \{\s*setClaimedEmail\(''\)\s*setClaiming\(false\)/)
  // let go as the form opens, never as it closes: the closing form would show the step as it slides away
  assert.match(form, /useLayoutEffect\(\(\) => \{\s*if \(getRegistrationDetails\.registrationOpen\) setClaiming\(false\)/)
})

// The account is saved before the email is sent: a slow mail server (two minutes, when it cannot be reached) or an answer
// lost with the connection kept the form, and its spinner, over the slate (review 2026-12-19).
test('saved, and no answer: the form lets go after a while; a save that has not gone through is waited for', async () => {
  const never = new Promise(() => {})
  const fast = { limit: 40, every: 5 }
  const later = (ms, value) => new Promise((resolve) => setTimeout(resolve, ms, value))
  assert.equal(await answerOrSaved(never, { isMember: () => true, ...fast }), STILL_WAITING)
  // the answer is the answer, whatever it is, when it comes in time
  for (const value of [true, false, { verificationEmailSent: false }]) assert.equal(await answerOrSaved(later(10, value), { isMember: () => true, ...fast }), value)
  // still a guest: nothing is saved yet, so it is never called saved
  assert.equal(await Promise.race([answerOrSaved(later(200, false), { isMember: () => false, ...fast }), later(120, 'waiting')]), 'waiting')
  await assert.rejects(answerOrSaved(Promise.reject(new Error('refused')), { isMember: () => false, ...fast }), /refused/)
  // and then it is said as a save: never that an email was sent
  assert.equal(afterGuestSave({ sent: STILL_WAITING === true, email: 'ada@example.com' }).text, 'Your work is saved. You can sign in with your email and password.')

  const form = read('web/app/imports/ui/common/Register.jsx')
  assert.match(form, /await answerOrSaved\(answer, \{ isMember: \(\) => Meteor\.user\(\)\?\.isAnonymous === false \}\)/)
  // the late answer says where the link went; the closing form takes no second press
  assert.match(form, /if \(identified\.stillWaiting\) answer\.then\(/)
  assert.match(form, /const verifyDisabled = isSubmitting \|\| claiming \|\|/)
})

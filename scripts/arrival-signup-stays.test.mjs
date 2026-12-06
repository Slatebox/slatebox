// Sign-up keeps you on the slate (arrival-friction-2, LAUNCH-CRITICAL). The HN desktop walk on PROD (2026-12-06,
// hn-journey/desktop/08c-signup-after.png): right after "Save my Slatebox" a full-screen "Verify your email" page replaced
// the canvas, though the form had just said "Your slate remains available while you verify". On a phone (390, 22-after-
// signup.png) a verify sheet covered the Edit button under a toast that said the opposite ("Check your inbox" vs Resend).
// Now the form closes on every save and one toast carries the next step, with Resend beside it.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { AFTER_SAVE_WORDS, afterGuestSave } from '../web/app/imports/ui/common/guestRegistration.mjs'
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
  assert.match(read('web/app/client/main.jsx'), /action=\{message\.action \? <Button/)
})

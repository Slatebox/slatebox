// The "Verify your email" step a guest sees right after Save your work (web/app/imports/ui/common/Register.jsx).
// Growth tick 53 (PROD v2.10.0, 390x844): the step covered the whole slate until closed, and in one run its email
// field showed the guest's stand-in address (guest-...@anonymous.slatebox.invalid) while the words above named the
// new one. Cause: users.identify saves isAnonymous and emails in one write, but the page gets them from two
// publications (the session's guest flag and Meteor's account fields), as two DDP "changed" messages. When the flag
// lands first, the form was filled from the guest's address and never filled again (it refilled only on open, mode
// or account id). Reproduced on TEST by holding back the emails message for 1.5 s.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  GUEST_PLACEHOLDER_DOMAIN, REGISTRATION_MODES, buildRegistrationForm, getRegistrationMode, isGuestPlaceholderEmail,
  registrationLayout, syncVerificationEmail, verificationAddress,
} from '../web/app/imports/ui/common/guestRegistration.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const STAND_IN = `guest-AbC123@${GUEST_PLACEHOLDER_DOMAIN}`
const NEW = 'vemail+probe-x1@slatebox.invalid'

test('the stand-in address is the one createGuestAccount makes', () => {
  assert.match(read('web/app/server/common/accounts.js'), new RegExp(`guest-\\$\\{Random\\.id\\(\\)\\}@${GUEST_PLACEHOLDER_DOMAIN.replace(/\./g, '\\.')}`))
  assert.equal(isGuestPlaceholderEmail(STAND_IN), true)
  assert.equal(isGuestPlaceholderEmail(` GUEST-1@Anonymous.Slatebox.Invalid `), true)
  assert.equal(isGuestPlaceholderEmail(NEW), false)
  assert.equal(isGuestPlaceholderEmail('someone@anonymous.slatebox.invalid.example.com'), false)
  assert.equal(isGuestPlaceholderEmail(undefined), false)
})

test('address source: the account\'s own address, never the stand-in; the saved address while the account\'s is on its way', () => {
  assert.equal(verificationAddress({ emails: [{ address: ` ${NEW} ` }] }), NEW)
  assert.equal(verificationAddress({ emails: [{ address: NEW }] }, { claimed: 'other@example.com' }), NEW, 'the account\'s own address wins once it is here')
  assert.equal(verificationAddress({ emails: [{ address: STAND_IN }] }, { claimed: NEW }), NEW)
  assert.equal(verificationAddress({ emails: [{ address: STAND_IN }] }), '', 'nothing rather than the stand-in')
  assert.equal(verificationAddress({ emails: [{ address: STAND_IN }] }, { claimed: STAND_IN }), '')
  assert.equal(verificationAddress({}, { claimed: ` ${NEW}` }), NEW)
  assert.equal(verificationAddress(null), '')
})

test('the form is never filled with the stand-in address', () => {
  const halfway = { _id: 'u1', isAnonymous: false, emails: [{ address: STAND_IN }], profile: {} }
  assert.equal(getRegistrationMode(halfway), REGISTRATION_MODES.identified)
  assert.equal(buildRegistrationForm(halfway, REGISTRATION_MODES.identified).email.value, '')
  const claimed = buildRegistrationForm(halfway, REGISTRATION_MODES.identified, { claimed: NEW })
  assert.deepEqual(claimed.email, { value: NEW, valid: true })
  // a guest's form stays empty whatever is claimed
  assert.equal(buildRegistrationForm({ ...halfway, isAnonymous: true }, REGISTRATION_MODES.anonymous, { claimed: NEW }).email.value, '')
})

// What Register.jsx does as the account changes under an open step: fill on the flip, then follow the address.
function replay(docs, { claimed = '', typed = null } = {}) {
  let form = null
  let filled = ''
  let mode = null
  for (const doc of docs) {
    const nextMode = getRegistrationMode(doc)
    if (nextMode !== mode) { // the fill effect (open, mode, account id)
      form = buildRegistrationForm(doc, nextMode, { claimed })
      filled = form.email.value
      mode = nextMode
    }
    if (mode === REGISTRATION_MODES.identified) { // the follow effect (emailAddress)
      const address = verificationAddress(doc, { claimed })
      const email = syncVerificationEmail(form.email, { address, previous: filled })
      filled = address
      if (email !== form.email) form = { ...form, email }
    }
    if (typed !== null && mode === REGISTRATION_MODES.identified) form = { ...form, email: { value: typed, valid: true } }
  }
  return form
}

test('the tick-53 race: the guest flag lands before the address, and the field still ends on the new address', () => {
  const guest = { _id: 'u1', isAnonymous: true, emails: [{ address: STAND_IN }] }
  const flagFirst = { ...guest, isAnonymous: false }
  const addressAfter = { ...flagFirst, emails: [{ address: NEW, verified: false }] }
  // with the saved address known (the page sent it): right at once
  assert.equal(replay([guest, flagFirst], { claimed: NEW }).email.value, NEW)
  assert.equal(replay([guest, flagFirst, addressAfter], { claimed: NEW }).email.value, NEW)
  // even with nothing claimed (another tab saved it): empty, never the stand-in, then the new address when it lands
  assert.equal(replay([guest, flagFirst]).email.value, '')
  assert.equal(replay([guest, flagFirst, addressAfter]).email.value, NEW)
  // both in one message (most runs): the new address
  assert.equal(replay([guest, addressAfter]).email.value, NEW)
})

test('the field follows the address, but never overwrites what the person typed', () => {
  const field = { value: 'mine@example.com', valid: true }
  assert.equal(syncVerificationEmail(field, { address: NEW, previous: 'old@example.com' }), field)
  assert.deepEqual(syncVerificationEmail({ value: 'old@example.com', valid: true }, { address: NEW, previous: 'old@example.com' }), { value: NEW, valid: true })
  assert.deepEqual(syncVerificationEmail({ value: STAND_IN, valid: true }, { address: NEW }), { value: NEW, valid: true })
  const same = { value: NEW, valid: true }
  assert.equal(syncVerificationEmail(same, { address: NEW, previous: '' }), same, 'unchanged: the same object, so React keeps the form')
  const empty = { value: '', valid: null }
  assert.equal(syncVerificationEmail(empty, { address: '' }), empty)
})

test('phone layout: a member verifying on a phone gets the compact sheet; guests and larger screens keep the full form', () => {
  assert.equal(registrationLayout({ guest: false, phone: true }), 'sheet')
  assert.equal(registrationLayout({ guest: false, phone: false }), 'full')
  assert.equal(registrationLayout({ guest: true, phone: true }), 'full', 'saving your work is a form to fill in')
  assert.equal(registrationLayout({ guest: true, phone: false }), 'full')
})

test('Register.jsx: the phone sheet leaves the slate in view, closes, and sends the same verification', () => {
  const form = read('web/app/imports/ui/common/Register.jsx')
  assert.match(form, /const phone = usePhoneView\(\)/)
  assert.match(form, /const layout = registrationLayout\(\{ guest: isAnon \|\| !accountTypeReady, phone \}\)/)
  const sheet = form.slice(form.indexOf("if (layout === 'sheet') {"), form.indexOf('<Dialog'))
  assert.ok(sheet.length > 200, 'the sheet is drawn before the full-screen dialog')
  // not a modal: no Dialog, Modal or backdrop over the slate, pinned to the foot, a bounded height
  assert.doesNotMatch(sheet, /<Dialog|<Modal|<Backdrop|<Drawer/)
  assert.match(sheet, /aria-modal="false"/)
  assert.match(sheet, /position: 'fixed', left: 0, right: 0, bottom: 0/)
  assert.match(sheet, /maxHeight: '45vh'/)
  assert.match(sheet, /env\(safe-area-inset-bottom\)/)
  // closes with its X and Escape, through the one handleClose (which keeps every rule it had)
  assert.match(sheet, /<IconButton onClick=\{handleClose\} aria-label="Close"/)
  assert.match(form, /if \(event\.key === 'Escape'\) handleClose\(\)/)
  // the same form, submit and verification copy as the full step; the address in words, the field on request
  assert.match(sheet, /onSubmit=\{invokeRegistration\}/)
  assert.match(sheet, /\{verifyLede\}/)
  assert.match(sheet, /disabled=\{verifyDisabled\}/)
  assert.match(sheet, /\{editingEmail && \(/)
  assert.match(sheet, /Check your inbox\. This closes after verification\./)
  // the full step is unchanged for everyone else
  assert.match(form, /<Dialog\s+fullScreen/)
  assert.match(form, /\{isAnon \? copy\.lede : verifyLede\}/)
})

test('Register.jsx: the address comes from verificationAddress, claimed before the save is sent, followed when it lands', () => {
  const form = read('web/app/imports/ui/common/Register.jsx')
  assert.match(form, /\? verificationAddress\(user, \{ claimed: claimedEmail \}\)/)
  assert.doesNotMatch(form, /user\?\.emails\?\.\[0\]\?\.address\?\.trim\(\)/, 'no second reading of the raw account address')
  const claim = form.slice(form.indexOf('async function claimGuestAccount'), form.indexOf('const invokeRegistration'))
  assert.ok(claim.indexOf('setClaimedEmail(formVals.email.value.trim())') < claim.indexOf('await identifyUser()'), 'claimed before the call')
  assert.match(claim, /if \(!identified\) setClaimedEmail\(''\)/)
  assert.match(form, /buildRegistrationForm\(user, mode, \{ claimed: claimedEmail \}\)/)
  assert.match(form, /syncVerificationEmail\(current\.email, \{ address: emailAddress, previous \}\)/)
  assert.match(form, /\}, \[emailAddress, getRegistrationDetails\.registrationOpen, mode\]\)/)
})

// A guest who saves their work from a refused agent request: what they are promised, what they are told after,
// and the "Account already exists" check that must never find their own just-saved address (growth tick 6).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { COPY, DEFAULT_METERING, OWN_KEY_COPY, copyFor, route } from '../web/app/server/metering/policy.mjs'
import { SAVE_TO_ASK_MESSAGE } from '../web/app/imports/api/common/guest-save.mjs'
import { afterGuestSave, emailCheckDue } from '../web/app/imports/ui/common/guestRegistration.mjs'
import { inlinePayActions, OWN_KEY_HREF } from '../web/app/imports/ui/components/billing/pay/pay-notice.mjs'
import { payRoute } from '../web/app/imports/api/billing/pay-route.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 10, 29, 12)
// Slatebox Cloud: Pro is needed from now
const cloud = { ...DEFAULT_METERING, free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' } }
// what meteor.js personOf gives for a guest who has just saved their work on Cloud: a member, no Pro, email not confirmed
const justSaved = { id: 'p1', anonymous: false, emailVerified: false, included: false, pro: false, proPastDue: false }
const ask = (overrides = {}) => route({
  kind: 'ai', feature: 'canvas', person: justSaved, teamId: null, keys: {}, usage: {}, wallets: {}, global: { monthFreeMicros: 0, todayFreeMicros: 0 },
  estimateMicros: 5000, settings: cloud, now: NOW, ...overrides,
})

test('on Cloud a confirmed email alone does not unlock the agent: Pro, a balance or an own key does', () => {
  const confirmed = ask({ person: { ...justSaved, emailVerified: true } })
  assert.deepEqual([confirmed.ok, confirmed.code, confirmed.message], [false, 'pro', COPY.getPro])
  // so the registration dialog promises the run, not the answer
  assert.equal(SAVE_TO_ASK_MESSAGE, "Save your work and we'll run your request.")
  assert.doesNotMatch(SAVE_TO_ASK_MESSAGE, /right away|\bAI\b|\bPro\b|\$|price|balance|key/i)
  // an own key pays at once where own keys are on, confirmed or not
  assert.deepEqual([ask({ settings: { ...cloud, ownKeys: true }, keys: { personal: { ai: true } } }).route], ['byok'])
})

test('the request run after saving leads with confirming the email, then Pro or a balance (and an own key where keys are on)', () => {
  const off = ask()
  assert.deepEqual([off.ok, off.code], [false, 'pro'])
  assert.equal(off.message, 'Check your email to confirm your address. Then get Slatebox Pro, $5 a month, or add a balance to ask the agent.')
  assert.equal(off.message, COPY.getProUnverified)
  const on = ask({ settings: { ...cloud, ownKeys: true } })
  assert.equal(on.message, 'Check your email to confirm your address. Then get Slatebox Pro, $5 a month, or add a balance to ask the agent. Or use your own key now: it spends no Slatebox credits.')
  assert.equal(on.message, OWN_KEY_COPY.getProUnverified)
  for (const words of [off.message, on.message]) {
    assert.match(words, /^Check your email to confirm/)
    assert.doesNotMatch(words, /\bAI\b|colour|licence/)
  }
  // a confirmed member keeps the words they had; calls and images keep theirs too
  assert.equal(ask({ person: { ...justSaved, emailVerified: true }, settings: { ...cloud, ownKeys: true } }).message, OWN_KEY_COPY.getPro)
  assert.equal(ask({ kind: 'voice' }).message, COPY.getProCalls)
  // and the way on is Confirm your email (nothing is bought before), with Use your own key beside it only where keys are on
  assert.deepEqual(payRoute({ code: 'pro', summary: { emailVerified: false } }), { action: 'verify', wallet: null })
  const refusal = { code: 'pro', reason: on.message }
  const keysOn = inlinePayActions(refusal, { summary: { emailVerified: false, ownKeysAvailable: true }, ownKey: true, ownKeys: true })
  assert.deepEqual(keysOn.map(item => [item.action, item.label]), [['verify', 'Confirm your email'], ['own-key', 'Use your own key']])
  assert.equal(keysOn[1].href, OWN_KEY_HREF)
  for (const options of [{ ownKey: true, ownKeys: false }, { ownKey: true, ownKeys: true, summary: { emailVerified: false, ownKeysAvailable: false } }, { ownKey: false, ownKeys: true }]) {
    assert.deepEqual(inlinePayActions(refusal, { summary: { emailVerified: false }, ...options }).map(item => item.action), ['verify'], JSON.stringify(options))
  }
})

test('where own keys are off, no meter words offer a key; where they are on, the limit words name it', () => {
  for (const [name, words] of Object.entries(copyFor({ ownKeys: false }))) {
    assert.doesNotMatch(words, /own key|\bkeys?\b|Daily key/i, `COPY.${name} offers a key where keys are off`)
  }
  assert.equal(copyFor({ ownKeys: false }).aiToday, "You've used today's free agent requests. Get Pro or add a balance.")
  assert.equal(copyFor({ ownKeys: false }).aiMonth, "You've used this month's free agent requests. Get Pro or add a balance.")
  assert.equal(copyFor({ ownKeys: true }).aiToday, "You've used today's free agent requests. Get Pro, add a balance, or use your own key.")
  // the pay sheet's own-key button goes where own keys are kept, the same place as the chat's link
  const blocked = read('web/app/imports/ui/components/billing/pay/BlockedPane.jsx')
  assert.match(blocked, /blocked\.kind === 'own-key' && <Button variant="contained" href=\{OWN_KEY_HREF\}>/)
  assert.doesNotMatch(blocked, /href="\/profile\?tab=ai"/)
  assert.match(blocked, /given\.kind === 'own-key' && Meteor\.settings\.public\.ownKeys !== true \? \{ \.\.\.given, kind: 'help' \}/)
})

test('the "Account already exists" check: only for a guest, never for their own address, never after the form is sent', () => {
  const guest = { isAnonymous: true, emails: [] }
  assert.equal(emailCheckDue({ user: guest, email: 'ada@example.com' }), true)
  assert.equal(emailCheckDue({ user: guest, email: ' ada@example.com ' }), true)
  // saved: the account is no longer a guest, and the address is its own
  const saved = { isAnonymous: false, emails: [{ address: 'ada@example.com', verified: false }] }
  assert.equal(emailCheckDue({ user: saved, email: 'ada@example.com' }), false)
  // the address is already this account's (a guest record that carries it), in any case
  assert.equal(emailCheckDue({ user: { isAnonymous: true, emails: [{ address: 'Ada@Example.com' }] }, email: 'ada@example.com ' }), false)
  // the form was sent, nobody is signed in, the user is still loading, the address is not one yet
  assert.equal(emailCheckDue({ user: guest, email: 'ada@example.com', submitted: true }), false)
  assert.equal(emailCheckDue({ user: null, email: 'ada@example.com' }), false)
  assert.equal(emailCheckDue({ user: { emails: [] }, email: 'ada@example.com' }), false)
  assert.equal(emailCheckDue({ user: guest, email: 'ada@' }), false)
  assert.equal(emailCheckDue({ user: guest, email: undefined }), false)
})

test('Register calls off the pending check on submit, on close and once saved, and asks again when the answer comes', () => {
  const form = read('web/app/imports/ui/common/Register.jsx')
  assert.match(form, /const cancelEmailCheck = \(\) => \{\n\s*window\.clearTimeout\(emailCheckTimer\)\n\s*emailCheckTimer = null\n\s*emailCheckRound \+= 1\n\s*\}/)
  // on submit, before the account is saved
  assert.match(form, /async function claimGuestAccount\(\) \{[\s\S]*?cancelEmailCheck\(\)\n\s*setIsSubmitting\(true\)[\s\S]*?identifyUser\(\)/)
  // on close and once the account is no longer a guest
  assert.match(form, /const handleClose = React\.useCallback\(\(\) => \{\n\s*cancelEmailCheck\(\)/)
  assert.match(form, /React\.useEffect\(\(\) => \{\n\s*if \(!isAnon\) cancelEmailCheck\(\)\n\s*\}, \[isAnon\]\)/)
  // the check itself: its round, the account now, before asking and again after the answer
  assert.match(form, /const due = \(\) => round === emailCheckRound && emailCheckDue\(\{ user: Meteor\.user\(\), email: trimmedValue \}\)/)
  assert.match(form, /if \(due\(\) && \(await anyOtherUsersWithEmail\(trimmedValue\)\) && due\(\)\) \{\n\s*await handleExistingUser\(trimmedValue\)/)
  assert.equal(form.match(/window\.clearTimeout\(emailCheckTimer\)/g)?.length, 1, 'every call-off goes through cancelEmailCheck')
  // the server never counts the caller's own address as taken
  assert.match(read('web/app/server/methods/users.js'), /if \(opts\.email\) return Meteor\.users\.find\(\{ 'emails\.0\.address': opts\.email, \.\.\.\(this\.userId && \{ _id: \{ \$ne: this\.userId \} \}\) \}\)\.countAsync\(\)/)
})

test('saved from a refused request, the dialog closes so the request runs in sight; the toast says to confirm the email', () => {
  const form = read('web/app/imports/ui/common/Register.jsx')
  // every save closes the form now (arrival-friction-2: a refused request, and any other save too)
  assert.match(form, /const after = afterGuestSave\(\{ sent: identified === true, email, saved: getRegistrationDetails\.savedNote, passkey \}\)\n\s*if \(after\.close\) handleClose\(\)/)
  // what was saved is said by what opened the dialog (a recipe setup: the account), "Your work is saved." otherwise
  assert.equal(afterGuestSave({ sent: true, email: 'a@b.co' }).text, 'Your work is saved. Check a@b.co to confirm your email. Keep working while you wait.')
  assert.equal(afterGuestSave({ sent: true, email: 'a@b.co', saved: 'Your account is saved.' }).text, 'Your account is saved. Check a@b.co to confirm your email. Keep working while you wait.')
  // the hook lives in its own module since 2026-12-13 (the account menu loads only for a session; it re-exports it)
  const menu = read('web/app/imports/ui/components/saveYourWork.js')
  assert.match(menu, /returnAfterSave: options\?\.returnAfterSave === true,/)
  assert.match(read('web/app/imports/ui/components/GuestSaveTurn.jsx'), /saveYourWork\(\{ message: SAVE_TO_ASK_MESSAGE, returnAfterSave: true \}\)/)
})

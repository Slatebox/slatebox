// A new account's first session (feat/activation-1213). PROD 2026-12-05..13: 6 of 13 new accounts left with nothing of
// their own. Sign-up by email, passkey, Google, GitHub or Microsoft landed on an empty My slates under a "Your work is
// saved" message (there was no work), the "How did you hear about Slatebox?" card and the cookie notice; at 390 px the
// only create button was covered. A first board built on a phone said "Slates open in view mode here." for about 10 s.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { NEW_ACCOUNT_PLACE, signupReturn } from '../web/app/imports/ui/pages/signup-return.mjs'
import { creationRoute, startSaveReturn, hasStartSave, markStartSave } from '../web/app/imports/api/common/first-slate-route.mjs'
import { foundUsCardDue, foundUsHeldOn } from '../web/app/imports/api/common/found-us.mjs'
import { afterGuestSave } from '../web/app/imports/ui/common/guestRegistration.mjs'
import { BOARD_SETTLING_LINE, phoneBannerSlate, phoneCanvasMode } from '../web/app/imports/ui/common/phoneView.mjs'
import { emptySlatesCopy } from '../web/app/imports/ui/common/emptySlates.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

function memoryStorage() {
  const values = new Map()
  return { getItem: (k) => (values.has(k) ? values.get(k) : null), setItem: (k, v) => values.set(k, String(v)), removeItem: (k) => values.delete(k) }
}

test('a new account that asked for no place goes on to /new, not an empty My slates', () => {
  // nothing asked for: signupReturn still says so (null), and SignUp sends the account to NEW_ACCOUNT_PLACE
  assert.equal(signupReturn(new URLSearchParams('')), null)
  assert.equal(NEW_ACCOUNT_PLACE, '/new')
  const signUp = app('imports/ui/pages/SignUp.jsx')
  assert.match(signUp, /if \(!back\) \{ try \{ markStartSave\(window\.sessionStorage\) \} catch/)
  assert.match(signUp, /\.\.\.\(!back && \{ returnAfterSave: true, loginReturn: NEW_ACCOUNT_PLACE, savedNote: 'Your account is ready\.' \}\)/)
  // a member visiting /signup is not marked (the mark is set only once a guest is being made into an account)
  assert.ok(signUp.indexOf('if (!back) { try { markStartSave') > signUp.indexOf('await createAnonymousUser()'))
  // Register goes on to it after an email or passkey save; Google, GitHub and Microsoft come back to it (next)
  const register = app('imports/ui/common/Register.jsx')
  assert.match(register, /const back = getRegistrationDetails\.returnAfterSave \? getRegistrationDetails\.loginReturn : null/)
  assert.match(register, /next=\{getRegistrationDetails\.loginReturn \|\|/)
})

test('/new then opens the slate made as a guest, or the start page; a member\'s /new without the mark stays a blank slate', () => {
  const tab = memoryStorage()
  markStartSave(tab, 1000)
  assert.equal(hasStartSave(tab, 1000 + 60_000), true)
  // the account's first /new (member, or the page not yet told so): back to their work or the start page
  assert.equal(creationRoute({ member: true, startSave: true }), 'saved')
  assert.equal(creationRoute({ member: false, startSave: true }), 'saved')
  assert.equal(startSaveReturn({ lastShareId: 'aB3dE5' }), '/canvas/aB3dE5', 'the slate they made as a guest')
  assert.equal(startSaveReturn({ lastShareId: null }), '/new?again=1', 'no slate: the start page')
  assert.equal(creationRoute({ member: true, search: '?again=1' }), 'first', 'the jobs, the prompt and the courses')
  // a member's later "new slate" is still blank
  assert.equal(creationRoute({ member: true }), 'blank')
})

test('an empty My slates starts on the start page; the team list still opens a slate', () => {
  assert.deepEqual(emptySlatesCopy({ type: 'mine', signedIn: true }).action, { label: 'Start a slate', to: '/new?again=1' })
  assert.deepEqual(emptySlatesCopy({ type: 'team', signedIn: true }).action, { label: 'Start a slate', to: '/new' })
  assert.equal(creationRoute({ member: true, search: '?again=1' }), 'first')
})

test('the after-save message of a new account says the account is ready, never "Your work is saved"', () => {
  const after = afterGuestSave({ sent: true, email: 'a@example.com', saved: 'Your account is ready.' })
  assert.match(after.text, /^Your account is ready\. Check a@example\.com to confirm your email\./)
  assert.doesNotMatch(after.text, /work is saved/)
})

test('the "How did you hear about Slatebox?" card waits past the start page, still due', () => {
  for (const path of ['/new', '/new/incident-timeline', '/start', '/canvas/new', '/signup']) assert.equal(foundUsHeldOn(path), true, path)
  for (const path of ['/', '/canvas/aB3dE5', '/library', '/profile', '/newsletter']) assert.equal(foundUsHeldOn(path), false, path)
  // the card's own rule is unchanged: due for a new member, and the start page only holds it
  assert.equal(foundUsCardDue({ member: true, ask: 'due', cloud: true }), true)
  const card = app('imports/ui/components/FoundUsCard.jsx')
  assert.match(card, /dialogOpen,\n\s*\}\) && !foundUsHeldOn\(pathname\)/)
  assert.match(card, /const \{ pathname \} = useLocation\(\)/)
})

test('a board still being drawn on a phone never says "view mode"; it says it is drawing the board', () => {
  // the owner's own board, while its lanes and cards load: read-only for the moment (Canvas.jsx), so the mode is locked
  const mode = phoneCanvasMode({ phone: true, editing: true, readOnly: true })
  assert.equal(mode.locked, true)
  assert.equal(phoneBannerSlate({ phone: true, loaded: true, embedded: false, learning: false, mode, settling: true }), null)
  // once drawn, a slate this phone views still gets the banner
  assert.deepEqual(phoneBannerSlate({ phone: true, loaded: true, embedded: false, learning: false, mode: phoneCanvasMode({ phone: true, editing: false, readOnly: false }) }), { offerEdit: true })
  // true for whoever waits on it: the owner, a teammate, a viewer from a shared link
  assert.equal(BOARD_SETTLING_LINE, 'Drawing the board…')
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /const boardSettling = Boolean\(workshopSlate && !workshop\.ready && !workshop\.failure && !lostWorkshop\)/)
  assert.match(canvas, /phoneBannerSlate\(\{ phone: onPhone, [^\n]*settling: boardSettling \}\)/)
  assert.match(canvas, /\{boardSettling && !asEmbed && <SlateLoading fill=\{false\} label=\{BOARD_SETTLING_LINE\} \/>\}/)
})

// The launch sweep (2026-12-03, before Show HN and Product Hunt): the paths a first visitor takes from
// slatebox.com, Claude or ChatGPT keep where they were going through sign-in and sign-up.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loginDestination, loginQueryFor, recalledLoginReturn, rememberLoginReturn, signupPath, withRememberedLink } from '../web/app/imports/api/common/login-return.mjs'
import { businessLoginPath, businessSheetPath, loginReturn } from '../web/app/imports/ui/components/billing/pay/pay-url.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const REQUEST = '0123456789abcdef0123456789abcdef'

test('Get Business from the site: someone not signed in signs in (or makes an account) and comes back to the sheet', () => {
  const q = (s) => new URLSearchParams(s)
  assert.equal(businessLoginPath(q('plan=yearly')), '/login?pay=business&plan=yearly')
  assert.equal(businessLoginPath(q('')), '/login?pay=business&plan=monthly')
  // the sign-in page returns to the team page's sheet with the same plan
  assert.equal(loginReturn(q('pay=business&plan=yearly')), businessSheetPath(q('plan=yearly')))
  assert.equal(loginReturn(q('pay=business&plan=monthly')), '/team?pay=business&plan=monthly')
  assert.equal(loginReturn(q('pay=business')), '/team?pay=business')
  assert.equal(loginReturn(q('pay=business&plan=//evil.example')), '/team?pay=business')
  const routes = read('imports/ui/SBRoutes.jsx')
  const getBusiness = routes.slice(routes.indexOf('function GetBusiness()'), routes.indexOf('export default function SBRoutes'))
  assert.match(getBusiness, /useTracker\(\(\) => !Meteor\.loggingIn\(\) && !Meteor\.userId\(\), \[\]\)/)
  assert.match(getBusiness, /signedOut \? businessLoginPath\(params\) : businessSheetPath\(params\)/)
})

test('Create an account on the sign-in page keeps where signing in would have gone', () => {
  assert.equal(signupPath(new URLSearchParams('')), '/signup')
  assert.equal(signupPath(new URLSearchParams(`oauth=${REQUEST}`)), `/signup?oauth=${REQUEST}`)
  assert.equal(signupPath(new URLSearchParams('pay=business&plan=yearly')), '/signup?pay=business&plan=yearly')
  assert.equal(signupPath(null), '/signup')
  // whatever rides along, only the known shapes ever come back out
  assert.equal(loginDestination(new URLSearchParams(signupPath(new URLSearchParams('oauth=../evil')).split('?')[1])), '/')
  const login = read('imports/ui/pages/Login.jsx')
  assert.match(login, /component=\{RouterLink\} to=\{signupPath\(query\)\}[^>]*>\s*Create an account/)
  assert.doesNotMatch(login, /to="\/signup"/)
})

test('a new account made on the way to an app\'s consent, or the pay sheet, goes back there', () => {
  const signUp = read('imports/ui/pages/SignUp.jsx')
  assert.match(read('imports/ui/pages/signup-return.mjs'), /const place = loginDestination\(query\)\n\s*const back = place !== '\/' \? place : loginReturn\(query\)\n\s*return back && !outsideApp\(back\) \? back : null/)
  assert.match(signUp, /import \{ NEW_ACCOUNT_PLACE, signupNote, signupReturn \} from '\.\/signup-return\.mjs'/)
  assert.match(signUp, /\.\.\.\(back && \{ returnAfterSave: true, loginReturn: back, loginQuery: query\.toString\(\), savedNote: 'Your account is ready\.' \}\)/)
  assert.match(signUp, /if \(hasAccount && !ready\) return <Navigate replace to=\{back \|\| '\/'\} \/>/)
  // made here, the form goes on to it (Register below); a form closed some other way goes there too, never lost on /signup
  assert.match(signUp, /navigate\(hasAccount \? back \|\| NEW_ACCOUNT_PLACE : '\/', \{ replace: true \}\)/)
  const register = read('imports/ui/common/Register.jsx')
  assert.match(register, /const back = getRegistrationDetails\.returnAfterSave \? getRegistrationDetails\.loginReturn : null\n\s*if \(back && back !== `\$\{window\.location\.pathname\}\$\{window\.location\.search\}`\) history\(back\)/)
  // An account that already exists signs in and goes back to the consent page too.
  assert.equal(loginQueryFor(`/oauth/consent?request=${REQUEST}`), `oauth=${REQUEST}`)
  assert.equal(loginDestination(new URLSearchParams(loginQueryFor(`/oauth/consent?request=${REQUEST}`))), `/oauth/consent?request=${REQUEST}`)
  assert.equal(loginQueryFor('/oauth/consent?request=nothex'), '')
  // Review 2026-12-03: an email that already has an account, met on the way to the pay sheet (or a room, a device
  // sign-in), signs in with the sign-in page's own query, so the place is not lost; loginQueryFor alone knew only
  // a recipe setup and the consent page.
  assert.match(register, /const backQuery = \(back && getRegistrationDetails\.loginQuery\) \|\| loginQueryFor\(back\)/)
  assert.match(register, /\{ label: 'Sign in', return: `\/login\/\$\{email\}\$\{backQuery \? `\?\$\{backQuery\}` : ''\}` \}/)
  const payQuery = new URLSearchParams('pay=business&plan=yearly')
  assert.equal(loginReturn(new URLSearchParams(payQuery.toString())), '/team?pay=business&plan=yearly')
})

test('the consent page offers a new visitor an account, not only Sign in', () => {
  const consent = read('imports/ui/pages/OAuthConsent.jsx')
  assert.match(consent, /const signUp = `\/signup\?oauth=\$\{encodeURIComponent\(requestId\)\}`/)
  // directory-consent-dropoff 2026-12-17: Create an account leads (a new visitor), Sign in beside it, under the
  // Continue with Google / GitHub buttons (oauth-consent-ui.test.mjs)
  assert.match(consent, /<Button variant="contained" component=\{RouterLink\} to=\{signUp\}>Create an account<\/Button>\n\s*<Button variant="outlined" component=\{RouterLink\} to=\{signIn\}>Sign in<\/Button>/)
  assert.match(consent, /connectSignInCopy\(request\.client\.name/)
})

test('an unlisted slate shows a link, not the lock a private slate shows', () => {
  const sharing = read('imports/ui/components/slate/SlateSharing.jsx')
  const unlisted = sharing.slice(sharing.indexOf("expanded={expandedPanel === 'unlisted'}"), sharing.indexOf("expanded={expandedPanel === 'public'}"))
  assert.match(unlisted, /<InsertLinkIcon \/>/)
  assert.doesNotMatch(unlisted, /<HttpsIcon \/>/)
  const toolbar = read('imports/ui/components/CanvasToolbar.jsx')
  // one place decides the sign, and each of the three that show it asks there
  assert.match(toolbar, /const visibilityIcon = seen === 'public' \? <Public \/> : seen === 'unlisted' \|\| seen === 'projectLink' \? <InsertLink \/> : seen === 'private' \? <Lock \/> : <Group \/>/)
  assert.equal(toolbar.match(/\{visibilityIcon\}\{visibility\}/g)?.length, 3)
  assert.equal(toolbar.match(/<Lock \/>/g)?.length, 1)
})

test('a pay link survives Create an account, an address that already has an account, and Sign in (launch sweep 2026-12-03)', async () => {
  const { signupReturn } = await import('../web/app/imports/ui/pages/signup-return.mjs')
  // /login?pay=business&plan=monthly -> Create an account -> /signup?pay=business&plan=monthly: the account comes back to the sheet
  const query = new URLSearchParams('pay=business&plan=monthly')
  assert.equal(signupPath(query), '/signup?pay=business&plan=monthly')
  assert.equal(signupReturn(query), '/team?pay=business&plan=monthly')
  assert.equal(signupReturn(new URLSearchParams('pay=pro')), '/profile?tab=credits&pay=pro')
  assert.equal(signupReturn(new URLSearchParams('')), null)
  // SignUp keeps the sign-in page's whole query for an address that already exists
  assert.match(read('imports/ui/pages/SignUp.jsx'), /loginQuery: query\.toString\(\)/)
  // Register: Sign in goes to /login/<email>?<that query> as the guest, never signing out first (signing out made the root
  // route send a signed-out visitor to the start page before the navigation ran: no sign-in form, no pay sheet)
  const register = read('imports/ui/common/Register.jsx')
  const existing = register.slice(register.indexOf('const handleExistingUser'), register.indexOf('const set = (prop, value)'))
  assert.ok(existing.includes("label: 'Sign in', return: `/login/${email}${backQuery ? `?${backQuery}` : ''}`"))
  assert.doesNotMatch(existing, /Meteor\.logout/)
  assert.match(existing, /handleClose\(\)\n\s*(\/\/[^\n]*\n\s*)*history\(nextPath\)/)
  // and the sign-in page sends the signed-in account on to the sheet that query names
  assert.equal(loginReturn(query), '/team?pay=business&plan=monthly')
  const login = read('imports/ui/pages/Login.jsx')
  assert.ok(login.includes("const destination = signedInPlace !== '/' ? signedInPlace : loginReturn(query) || '/'"))
})

test('someone who has an account already, met while making one to comment: signing in comes back to the slate, by its project link, whose key is in no address', () => {
  const key = 'K'.repeat(24)
  const back = `/canvas/share-1?p=${key}`
  const query = loginQueryFor(back)
  assert.equal(query, 'slate=share-1')
  const kept = new Map()
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) }
  const asked = loginDestination(new URLSearchParams(query))
  assert.equal(withRememberedLink(asked, storage, 1000), '/canvas/share-1', 'nothing remembered')
  rememberLoginReturn(storage, back, 1000)
  assert.equal(withRememberedLink(asked, storage, 2000), back)
  assert.equal(withRememberedLink('/canvas/share-2', storage, 2000), '/canvas/share-2', 'another slate gets no key')
  assert.equal(withRememberedLink('/profile', storage, 2000), '/profile')
  assert.equal(withRememberedLink(asked, storage, 1000 + 31 * 60 * 1000), '/canvas/share-1', 'forgotten after half an hour')
  // the emailed link and a reset password read it back from this device
  assert.equal(recalledLoginReturn(storage, 2000), back)
  rememberLoginReturn(storage, `${back}&next=//evil.example`, 1000)
  assert.equal(recalledLoginReturn(storage, 1000), '/')
  assert.match(read('imports/ui/pages/Login.jsx'), /withRememberedLink\(asked, globalThis\.localStorage, Date\.now\(\)\)/)
  assert.match(read('imports/ui/common/Register.jsx'), /const back = getRegistrationDetails\.loginReturn \|\| getRegistrationDetails\.signInReturn \|\| ''/)
})

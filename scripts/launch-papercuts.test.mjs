// The launch sweep (2026-12-03, before Show HN and Product Hunt): the paths a first visitor takes from
// slatebox.com, Claude or ChatGPT keep where they were going through sign-in and sign-up.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { loginDestination, loginQueryFor, signupPath } from '../web/app/imports/api/common/login-return.mjs'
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
  assert.match(signUp, /const place = loginDestination\(query\)\n\s*const back = place !== '\/' \? place : loginReturn\(query\)\n\s*return back && !outsideApp\(back\) \? back : null/)
  assert.match(signUp, /\.\.\.\(back && \{ returnAfterSave: true, loginReturn: back, loginQuery: query\.toString\(\), savedNote: 'Your account is ready\.' \}\)/)
  assert.match(signUp, /if \(hasAccount\) return <Navigate replace to=\{back \|\| '\/'\} \/>/)
  assert.match(signUp, /if \(ready\) return <Navigate replace to="\/" \/>/)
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
  assert.match(consent, /<Button variant="contained" component=\{RouterLink\} to=\{signIn\}>Sign in<\/Button>\n\s*<Button variant="outlined" component=\{RouterLink\} to=\{signUp\}>Create an account<\/Button>/)
  assert.match(consent, /Sign in, or create a free account, first;/)
})

test('an unlisted slate shows a link, not the lock a private slate shows', () => {
  const sharing = read('imports/ui/components/slate/SlateSharing.jsx')
  const unlisted = sharing.slice(sharing.indexOf("expanded={expandedPanel === 'unlisted'}"), sharing.indexOf("expanded={expandedPanel === 'public'}"))
  assert.match(unlisted, /<InsertLinkIcon \/>/)
  assert.doesNotMatch(unlisted, /<HttpsIcon \/>/)
  const toolbar = read('imports/ui/components/CanvasToolbar.jsx')
  assert.equal(toolbar.match(/privacy\.isPublic \? <Public \/> : privacy\.isUnlisted \? <InsertLink \/> : <Lock \/>/g)?.length, 3)
  assert.doesNotMatch(toolbar, /privacy\.isPublic \? <Public \/> : <Lock \/>/)
})

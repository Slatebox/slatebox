// The link in the mail that invites an account to a team, opened by somebody who isn't signed in: they sign in, or choose
// a new password first, and come back to the invitation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { accountKind } from '../web/app/imports/api/common/account-kind.mjs'
import { INVITATIONS_PATH, invitationLogin, invitationPath, invitationSignIn, isInvitationPath } from '../web/app/imports/api/common/invitation-link.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn, untilPlaceCanBeChecked } from '../web/app/imports/api/common/login-return.mjs'
import { INVITED_WELCOME } from '../web/app/imports/ui/common/accountCopy.mjs'
import { joinedTeamWords } from '../web/app/imports/ui/common/after-reload-message.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const searchOf = (path) => path.slice(path.indexOf('?'))
const NOBODY = accountKind({ userId: null, loggingIn: false, user: null })
const GUEST = accountKind({ userId: 'g', user: { isAnonymous: true } })
const MEMBER = accountKind({ userId: 'm', user: { isAnonymous: false } })

test('the mail leads to the page the routes and the sign-in page know', () => {
  const users = read('server/methods/users.js')
  const mail = users.slice(users.indexOf('async function sendTeamInvitation('), users.indexOf('async function inviteTeam('))
  assert.ok(mail.includes('${origin}${invitationPath(key)}\\n'), 'the link in the mail: the invitation itself')
  const id = `${'Ab3-Ef5_'.repeat(5)}xyz`
  assert.match(read('imports/ui/SBRoutes.jsx'), /<Route path="\/team\/invitation\/:key" element=\{<TeamInvitation \/>\} \/>/, 'not behind PrivateRoute: signed out it asks to sign in')
  assert.equal(invitationPath(id), `/team/invitation/${id}`)
  assert.equal(loginDestination(new URLSearchParams(searchOf(invitationLogin(id)))), invitationPath(id))
  for (const bad of ['/team/invitation/', `${invitationPath(id)}/`, `${invitationPath(id)}\n`, `/${invitationPath(id)}`, `/x${id}`, '/team/invitation/../../login?to=x', '/team/invitation/Ab3dEf5hJk7mNp9qR', invitationPath(`${id.slice(1)}.`), invitationPath(`${id}a`), null]) assert.equal(isInvitationPath(bad), false, String(bad))
})

// (INVITATIONS_PATH: the link in mails sent before an invitation had its own page)
test('signed out, or as a guest: sign in first, and come back to the invitation', () => {
  for (const kind of [NOBODY, GUEST]) {
    const signIn = invitationSignIn(searchOf(INVITATIONS_PATH), kind)
    assert.equal(signIn.split('?')[0], '/login', kind)
    assert.equal(loginDestination(new URLSearchParams(searchOf(signIn))), INVITATIONS_PATH, kind)
  }
})

test('a member, a session still on its way, and any other visit to the team page: as before', () => {
  const coming = accountKind({ userId: null, loggingIn: true, user: null })
  assert.deepEqual([invitationSignIn('?invitations=1', MEMBER), invitationSignIn('?invitations=1', coming)], [null, null])
  for (const search of ['', '?new=1', '?pay=business', '?invitations=', '?invitations=2', '?ref=hn']) assert.equal(invitationSignIn(search, NOBODY), null, search)
})

// ---- the place remembered while a mail is on its way (a new password, a sign-in link) ----
const browser = () => {
  const kept = new Map()
  return { kept, getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key) }
}
const person = (address) => ({ emails: [{ address, verified: true }] })
const MINUTE = 60 * 1000
const T = 1_000_000_000

test('after "Forgot password?" the new password leads back to the invitation: once, for half an hour, in this browser', () => {
  const here = browser()
  const remember = () => rememberLoginReturn(here, INVITATIONS_PATH, T, 'Dora@Example.com ')
  remember()
  assert.equal(recalledLoginReturn(browser(), T + MINUTE, person('dora@example.com')), '/', 'another browser')
  assert.equal(recalledLoginReturn(here, T + MINUTE, person('dora@example.com')), INVITATIONS_PATH)
  assert.equal(recalledLoginReturn(here, T + MINUTE, person('dora@example.com')), '/', 'once')
  assert.equal(here.kept.size, 0, 'nothing is left behind')
  for (const late of [30 * MINUTE, 60 * MINUTE, -MINUTE]) {
    remember()
    assert.equal(recalledLoginReturn(here, T + late, person('dora@example.com')), '/', `${late / MINUTE} minutes`)
  }
})

test('a second person at the same computer never lands on the first one\'s place', () => {
  for (const place of [INVITATIONS_PATH, '/canvas/slate-of-dora', '/oauth/consent?request=0123456789abcdef0123456789abcdef']) {
    const here = browser()
    rememberLoginReturn(here, place, T, 'dora@example.com')
    assert.ok(![...here.kept.values()].join().includes('dora@'), 'the address itself is not kept')
    // (an account whose addresses are not on the page is nobody's either)
    assert.equal(recalledLoginReturn(here, T + MINUTE, person('ben@example.com')), '/', place)
    assert.equal(recalledLoginReturn(here, T + MINUTE, person('dora@example.com')), '/', 'and it is gone after that')
    for (const nobody of [undefined, null, {}, { emails: [] }]) {
      rememberLoginReturn(here, place, T, 'dora@example.com')
      assert.equal(recalledLoginReturn(here, T + MINUTE, nobody), '/', place)
    }
    // signing in, or asking for a password with nowhere to go back to, forgets the first one's
    rememberLoginReturn(here, place, T, 'dora@example.com')
    rememberLoginReturn(here, '/', T + MINUTE, 'ben@example.com')
    assert.equal(here.kept.size, 0, place)
  }
})

test('the account is on the page before its addresses are: the place waits for them, and is used up only once it was checked', async () => {
  // as the page has it right after a mailed link signed the person in, and `after` pauses later
  const arriving = (address, after) => {
    const account = { _id: 'd', createdAt: new Date(T), isAnonymous: false, orgId: null }
    let pauses = 0
    return { user: () => (pauses < after ? account : { ...account, ...person(address) }), pause: async () => { pauses += 1 }, pauses: () => pauses }
  }
  const signedIn = async (here, page) => {
    await untilPlaceCanBeChecked(here, page.user, { pause: page.pause })
    return recalledLoginReturn(here, T + MINUTE, page.user())
  }
  for (const place of [INVITATIONS_PATH, '/profile', '/oauth/consent?request=0123456789abcdef0123456789abcdef']) {
    const here = browser()
    rememberLoginReturn(here, place, T, 'dora@example.com')
    assert.equal(recalledLoginReturn(here, T + MINUTE, arriving('dora@example.com', 1).user()), '/', 'nobody can tell yet')
    assert.equal(await signedIn(here, arriving('dora@example.com', 7)), place, 'and it was not used up by that')
    assert.equal(here.kept.size, 0)
    rememberLoginReturn(here, place, T, 'dora@example.com')
    assert.equal(await signedIn(here, arriving('ben@example.com', 7)), '/', 'somebody else, just as late')
    assert.equal(here.kept.size, 0, 'and it is gone after that')
  }
  // addresses that never come: home after five seconds, not a page that stands still; the half hour goes on
  const here = browser()
  rememberLoginReturn(here, INVITATIONS_PATH, T, 'dora@example.com')
  const never = arriving('dora@example.com', Infinity)
  assert.deepEqual([await signedIn(here, never), never.pauses()], ['/', 100])
  assert.equal(recalledLoginReturn(here, T + 31 * MINUTE, person('dora@example.com')), '/')
  // no place, or one that belongs to no address: nobody waits
  const plain = browser()
  const quick = arriving('dora@example.com', Infinity)
  assert.equal(await signedIn(plain, quick), '/')
  rememberLoginReturn(plain, '/profile', T)
  assert.deepEqual([await signedIn(plain, quick), quick.pauses()], ['/profile', 0])
})

test('only a place inside the app, checked when it is stored and again when it is used', () => {
  const plain = ['//other.example', '/\\other.example', '\\\\other.example', 'https://other.example', 'https:other.example', 'javascript:alert(1)', 'data:text/html,x',
    '//other.example/team?invitations=1', `${INVITATIONS_PATH}&next=//other.example`, `${INVITATIONS_PATH}\n`, ` ${INVITATIONS_PATH}`, '/team?invitations=2', '/team/../x',
    '/canvas/x?next=//other.example', '/canvas//other.example', '/oauth/consent?request=0123456789abcdef0123456789abcdef&allow=1']
  for (const one of plain.flatMap((bad) => [bad, encodeURIComponent(bad), encodeURI(bad), `/${encodeURIComponent(bad)}`, encodeURIComponent(encodeURIComponent(bad))])) {
    const here = browser()
    rememberLoginReturn(here, one, T, 'dora@example.com')
    assert.equal(here.kept.size, 0, `stored: ${one}`)
    // written there by something else than the app: a real entry's shape, with this place in it
    rememberLoginReturn(here, INVITATIONS_PATH, T, 'dora@example.com')
    for (const [key, value] of here.kept) here.kept.set(key, value.replace(INVITATIONS_PATH, () => one))
    assert.equal(recalledLoginReturn(here, T + MINUTE, person('dora@example.com')), '/', `used: ${one}`)
    assert.equal(loginDestination(new URLSearchParams({ to: one })), '/', `asked for: ${one}`)
  }
})

test('back at an app\'s connection, the person is asked as before: only its buttons decide', () => {
  const consent = read('imports/ui/pages/OAuthConsent.jsx')
  assert.equal(consent.match(/methods\.oauth\.decide/g).length, 1)
  assert.match(consent, /const answer = async \(allow\) => \{[\s\S]{0,200}?methods\.oauth\.decide/)
  const uses = consent.match(/\banswer\(/g).length
  assert.equal(consent.match(/onClick=\{\(\) => answer\((?:true|false)\)\}/g).length, uses, 'answered by a press, nowhere else')
  // a link to update an app's access opens that same page
  const developer = read('imports/ui/components/profile/DeveloperAccess.jsx')
  assert.match(developer, /const \{ consentPath \} = await Meteor\.callAsync\(CONSTANTS\.methods\.oauth\.updateAccess,[\s\S]{0,120}?window\.location\.assign\(consentPath\)/)
})

test('back from signing in, the invitation is on the page, also for somebody who is in a team already', () => {
  const team = read('imports/ui/pages/Team.jsx')
  const invited = team.indexOf("if (org && params.get('invitations') === '1') return page(<><Box sx={{ mb: 2, '&:empty': { display: 'none' } }}><TeamInvitations /></Box><ManageOrganization /></>)")
  assert.ok(invited > 0 && invited < team.indexOf('if (org) return page(<ManageOrganization />)'), 'in a team: the invitation, then the team')
  assert.match(team, /\{!blocked && <TeamInvitations \/>\}/, 'in no team')
})

test('joining a team beside one\'s own says so, and the page starts again with both; declining says nothing', () => {
  assert.equal(joinedTeamWords('Binders'), 'You joined Binders. Switch teams from your account menu.')
  const cards = read('imports/ui/components/teams/TeamSwitcher.jsx')
  assert.match(cards, /const sayJoined = \(invitation\) => \{\n\s+sayAfterReload\(window\.sessionStorage, joinedTeamWords\(invitation\.teamName\)\)\n\s+window\.location\.reload\(\)\n\}/)
  // a first team opens as before; the account menu, which lists the new team itself, reads its list again
  assert.match(cards, /if \(joined\?\.current\) \{ window\.location\.assign\('\/team'\); return \}\n\s+if \(onJoined\) \{ onJoined\(invitation\); return \}\n\s+await refresh\(\)/)
  const [page, menu] = ['function TeamInvitations()', 'function TeamsMenuSection('].map((name) => cards.slice(cards.indexOf(name)).split('\n}\n')[0])
  assert.match(page, /useInvitationActions\(refresh, sayJoined\)/)
  assert.match(menu, /useInvitationActions\(refresh\)/)
  assert.equal(cards.match(/onJoined\(/g).length, 1, 'only after joining')
})

test('the pages do it: the team route asks, the sign-in page says what waits, the mail\'s address goes with the place', () => {
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /path="\/team"\n\s+element=\{<TeamRoute \/>\}/)
  const route = routes.slice(routes.indexOf('function TeamRoute()'), routes.indexOf('function AdminRoute('))
  assert.match(route, /const signIn = invitationSignIn\(search, kind\)\n\s+if \(signIn\) return <Navigate to=\{signIn\} replace \/>\n\s+return <PrivateRoute><Team \/><\/PrivateRoute>/)
  // it names neither the address nor the team, and nothing about an account
  assert.equal(INVITED_WELCOME.lede, 'Sign in to see your invitation.')
  const login = read('imports/ui/pages/Login.jsx')
  assert.match(login, /query\.get\('to'\) === 'invitations' \|\| invitationAsked\(query\) \? INVITED_WELCOME : greeting/)
  assert.match(login, /to="\/recover" state=\{\{ back: destination \}\} size="small" data-auth="forgot">Forgot password\?/)
  assert.match(login, /rememberLoginReturn\(localStorage, destination, Date\.now\(\), em\)/)
  assert.match(login, /rememberLoginReturn\(globalThis\.localStorage, '\/', Date\.now\(\)\)\n\s+history\(destination\)/)
  const recover = read('imports/ui/pages/RecoverPassword.jsx')
  assert.match(recover, /if \(isMember\(Meteor\.user\(\)\)\) \{\n\s+history\('\/'\)/) // a guest may ask for their account's
  assert.match(recover, /if \(sent\) \{\n[^\n]*\n\s+if \(state\?\.back\) rememberLoginReturn\(globalThis\.localStorage, state\.back, Date\.now\(\), userEmail\)/)
  for (const page of ['ResetPassword', 'ConfirmAddress']) assert.match(read(`imports/ui/pages/${page}.jsx`), /await untilPlaceCanBeChecked\(\w+\.localStorage, \(\) => Meteor\.user\(\)\)\n[\s\S]{0,400}?recalledLoginReturn\(\w+\.localStorage, Date\.now\(\), Meteor\.user\(\)\)/, page)
})

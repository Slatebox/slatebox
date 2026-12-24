// The link in the mail that invites an account to a team, opened by somebody who isn't signed in: they sign in, or choose
// a new password first, and come back to the invitation.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { accountKind } from '../web/app/imports/api/common/account-kind.mjs'
import { INVITATIONS_PATH, invitationSignIn } from '../web/app/imports/api/common/invitation-link.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const searchOf = (path) => path.slice(path.indexOf('?'))
const NOBODY = accountKind({ userId: null, loggingIn: false, user: null })
const GUEST = accountKind({ userId: 'g', user: { isAnonymous: true } })
const MEMBER = accountKind({ userId: 'm', user: { isAnonymous: false } })

test('the mail leads to the page the routes and the sign-in page know', () => {
  const users = read('server/methods/users.js')
  const mail = users.slice(users.indexOf('async function sendTeamInvitation('), users.indexOf('async function inviteTeam('))
  assert.ok(mail.includes('${origin}' + INVITATIONS_PATH + '\\n'), 'the link in the mail')
})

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

test('after "Forgot password?" the new password leads back to the invitation, once; nothing else is let through', () => {
  const kept = new Map()
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }
  rememberLoginReturn(storage, INVITATIONS_PATH, 1000)
  assert.equal(recalledLoginReturn(storage, 2000), INVITATIONS_PATH)
  assert.equal(recalledLoginReturn(storage, 2000), '/')
  for (const other of [`${INVITATIONS_PATH}&next=//evil.example`, '/team?invitations=2', '//evil.example/team?invitations=1']) {
    rememberLoginReturn(storage, other, 1000)
    assert.equal(recalledLoginReturn(storage, 2000), '/', other)
  }
})

test('the pages do it: the team route asks, the sign-in page remembers, a guest may ask for a new password', () => {
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /path="\/team"\n\s+element=\{<TeamRoute \/>\}/)
  const route = routes.slice(routes.indexOf('function TeamRoute()'), routes.indexOf('function AdminRoute('))
  assert.match(route, /const signIn = invitationSignIn\(search, kind\)\n\s+if \(signIn\) return <Navigate to=\{signIn\} replace \/>\n\s+return <PrivateRoute><Team \/><\/PrivateRoute>/)
  assert.match(read('imports/ui/pages/Login.jsx'), /to="\/recover" size="small" data-auth="forgot"\n\s+onClick=\{\(\) => \{ if \(destination !== '\/'\) rememberLoginReturn\(localStorage, destination, Date\.now\(\)\) \}\}>Forgot password\?/)
  assert.match(read('imports/ui/pages/RecoverPassword.jsx'), /if \(isMember\(Meteor\.user\(\)\)\) \{\n\s+history\('\/'\)/)
})

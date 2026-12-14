// A member always has a visible way to their account and to My slates, wherever they land (r7 TEST walk 2026-12-14:
// the /new account menu showed only on /new?again=1). Plain /new opening a blank slate for a member is intended
// (first-slate-route.mjs creationRoute: 'blank' for a member, who answered the start question before; ?again=1 is the
// way back to the start page), so the fix is on the page they land on: the slate's header always carries the account
// menu (CanvasToolbar), and that menu now names My slates for a member (the header's logo went there too, but said so
// only in a tooltip). The start page keeps its own account entry (StartAccountMenu, start-account.test.mjs).
// (AccountMenu reaches Meteor packages the node render hooks do not stand in for, so it is read, not drawn, here.)
// Run: node --test scripts/account-menu-my-slates.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { creationRoute } from '../web/app/imports/api/common/first-slate-route.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('plain /new opens a blank slate for a member (intended), the start page on ?again=1', () => {
  assert.equal(creationRoute({ search: '', member: true }), 'blank')
  assert.equal(creationRoute({ search: '?again=1', member: true }), 'first')
  // the start page shows a member its account entry; the slate's header always carries the account menu
  assert.match(read('imports/ui/pages/FirstSlate.jsx'), /\{member && <React\.Suspense[^\n]*<StartAccountMenu \/>/)
  assert.match(read('imports/ui/components/CanvasToolbar.jsx'), /\n\s+<AccountMenu sheet=\{narrow\} \/>\n/)
})

test('the account menu names My slates for a member (first of their rows), and it goes to My slates; never for a guest', () => {
  const menu = read('imports/ui/components/AccountMenu.jsx')
  const item = /\{!guest && <MenuItem onClick=\{go\(\(\) => navigate\('\/'\)\)\} data-account-my-slates="">\s*<ListItemIcon><Dashboard fontSize="small" \/><\/ListItemIcon><ListItemText>My slates<\/ListItemText>\s*<\/MenuItem>\}/
  assert.match(menu, item)
  const at = menu.search(item)
  assert.ok(at > 0 && at < menu.indexOf("navigate('/profile')"), 'above Profile')
  // the menu draws for anyone signed in (a guest too, with Save your work first): My slates is a member's row only
  assert.match(menu, /if \(!user\) return null/)
})

test('no new bytes: the icon is the app bar\'s own, already in the first load', () => {
  assert.match(read('imports/ui/Main.jsx'), /^import DashboardIcon from '@mui\/icons-material\/Dashboard'$/m)
  assert.match(read('imports/ui/components/AccountMenu.jsx'), /^import Dashboard from '@mui\/icons-material\/Dashboard'$/m)
})

// What the browser's tab says on each page: every tab said the same words, so two open pages could not be told apart
// (design walk 2026-12-21). No Meteor (scripts/page-titles.test.mjs).
//
// Pages that name themselves (the library and its items, courses, /draw) are not here. A slate's name is given only by the
// canvas that has the slate open (jotai currentSlateName): never by its address, and never by the server's page, so
// nobody who can't open a slate reads its name here or in a link preview.
import { APP_TITLE } from '../../api/client/page-drawn.mjs'

export const SITE_TITLE = APP_TITLE

const NAMES = [
  ['/', 'My slates'], ['/profile', 'Profile'], ['/integrations', 'Integrations'], ['/projects', 'Projects'], ['/trash', 'Trash'],
  ['/classes', 'Classes'], ['/classroom', 'Google Classroom'], ['/account-review', 'Account review'], ['/schools', 'Slatebox for schools'], ['/credits', 'Credits and licenses'], ['/pro', 'Slatebox Pro'], ['/business', 'Slatebox Business'],
  ['/team/slates', 'Team slates'], ['/team/settings', 'Team settings'], ['/team/audit', 'Activity log'], ['/team', 'Team'],
  ['/admin/library', 'Library review'], ['/admin', 'Server admin'], ['/library/mine', 'My library'],
  ['/new', 'New slate'], ['/login', 'Sign in'], ['/signup', 'Sign up'], ['/recover', 'Reset your password'], ['/reset-password', 'Reset your password'],
]
// these set their own title, at these addresses and under them
const OWN = ['/library', '/courses', '/draw', '/learn', '/infographics', '/c', '/i']
const under = (path, at) => path === at || (at !== '/' && path.startsWith(at + '/'))

/** The tab's words for an address, or null where the page says its own. `slate`: the open slate's name. */
export function pageTitle(pathname, { slate = '' } = {}) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : '/'
  if (under(path, '/canvas') && path !== '/canvas/new') return `${String(slate || '').trim() || 'Slate'} · Slatebox`
  const name = NAMES.find(([at]) => under(path, at))
  if (name) return `${name[1]} · Slatebox`
  return OWN.some((at) => under(path, at)) ? null : 'Slatebox'
}

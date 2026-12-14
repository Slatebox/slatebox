// The start page's account entry (components/start/StartAccountMenu.jsx): what it shows for whom. A signed-in member
// gets their initials and My slates, Settings (their account page) and Sign out; a guest or nobody gets nothing (a
// guest's way on is Save your work, which the start page offers where it matters). Pure: scripts/start-account.test.mjs.

export const START_ACCOUNT_ITEMS = Object.freeze([
  Object.freeze({ id: 'slates', label: 'My slates', path: '/' }),
  Object.freeze({ id: 'settings', label: 'Settings', path: '/profile' }),
  Object.freeze({ id: 'signout', label: 'Sign out', path: null }),
])

/** A person's name as the entry says it: first and last name, else the part of their email before the @. */
export function startAccountName(user) {
  const full = [user?.profile?.firstName, user?.profile?.lastName].filter(Boolean).join(' ').trim()
  return full || String(user?.emails?.[0]?.address || '').split('@')[0] || 'Your account'
}

const initialsOf = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'

/** user: Meteor.user(). → { name, initials, items } for a signed-in member, else null. */
export function startAccountView(user) {
  if (!user || user.isAnonymous !== false) return null
  const name = startAccountName(user)
  return { name, initials: initialsOf(name), items: START_ACCOUNT_ITEMS }
}

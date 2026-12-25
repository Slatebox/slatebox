// Who is signed in on this page: the one rule every page that sends people somewhere by it reads.
// (Owner report 2026-12-02: a guest who opened /login was sent to My slates, still the guest, before
// they could sign in. The page took an account whose guest flag had not arrived for a member's.)
//
// A member is an account whose isAnonymous is false. An account whose flag has not arrived yet (the
// page is resuming its session, or only part of the account is on the page) is 'loading', never a
// member: nothing may be decided for a member on a guess.
//   userId:    Meteor.userId()
//   loggingIn: Meteor.loggingIn()
//   user:      Meteor.user()
// → 'none' | 'loading' | 'guest' | 'member'
export function accountKind({ userId, loggingIn = false, user } = {}) {
  if (!userId) return loggingIn ? 'loading' : 'none'
  if (!user || typeof user.isAnonymous !== 'boolean') return 'loading'
  return user.isAnonymous ? 'guest' : 'member'
}

export const isMember = (user) => Boolean(user) && user.isAnonymous === false

// What the server sends of the signed-in account on every page, beside Meteor's own fields (a
// universal publication, server/publications.js), so the guest flag is on the page as soon as the
// account is, and stays there when a page's own subscription to the account stops. A student
// account's flag (Slatebox Classes) comes the same way: no pay, upgrade or Slatebox Live prompt
// is ever drawn for it, not even for a moment before a page's own subscription is ready.
export const SESSION_USER_FIELDS = Object.freeze({ isAnonymous: 1, 'classroom.student': 1, 'classroom.askSince': 1, 'classroom.joining': 1, 'classroom.had': 1 })

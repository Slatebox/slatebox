import { leftHere } from '../../api/common/left-here.mjs'

/**
 * Words a notice holds are not shown to whoever signs in here next (a guest who signs in keeps theirs), and go from the screen
 * at their person's own Sign out, in this tab or another: nobody may be signed in yet. A session that only ended leaves them.
 * set: sets the notice (notices.mjs). Answers how to stop.
 */
export function followAccounts({ Accounts, Meteor, set }) {
  const all = [
    Accounts.onLogin(() => set({ by: Meteor.user()?.isAnonymous === false ? Meteor.userId() : null })),
    Accounts.onLogout(() => { if (leftHere(Meteor.userId())) set({ by: 'nobody' }) }),
  ]
  return () => all.forEach((one) => one.stop())
}

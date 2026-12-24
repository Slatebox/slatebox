// The link in the mail that invites an account to a team (server/methods/users.js sendTeamInvitation). It's for somebody who
// has an account, so whoever isn't signed in to one in this browser, a guest too, signs in first and comes back to it
// (login-return.mjs). Any other visit to the team page is as before. Its own file: the routes read it on every page.
export const INVITATIONS_PATH = '/team?invitations=1'

/** Where the team page sends this visitor first, or null: search is the address's query, kind is accountKind's answer. */
export const invitationSignIn = (search, kind) =>
  (new URLSearchParams(search).get('invitations') === '1' && (kind === 'none' || kind === 'guest') ? '/login?to=invitations' : null)

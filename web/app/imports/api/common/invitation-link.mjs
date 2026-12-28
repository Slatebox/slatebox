// The link in the mail that invites an account to a team (server/methods/users.js sendTeamInvitation): the invitation's own
// page (ui/pages/TeamInvitation.jsx). It's for somebody who has an account, so whoever isn't signed in to one in this browser,
// a guest too, signs in there and comes back to it (login-return.mjs). Its own file: the routes read it on every page.
// key: only the mail has it (server/teams/teams-core.mjs mailKey).
const KEY = /^[A-Za-z0-9_-]{43}$/
/** The page of one invitation. */
export const invitationPath = (key) => `/team/invitation/${key}`
export const isInvitationPath = (path) => typeof path === 'string' && path === invitationPath(path.slice(-43)) && KEY.test(path.slice(-43))
/** The sign-in page that comes back to it. */
export const invitationLogin = (key) => (KEY.test(String(key || '')) ? `/login?invitation=${key}` : '/login')
/** What the sign-in page's query asks for: that invitation's page, or null. */
export const invitationAsked = (query) => (KEY.test(query.get('invitation') || '') ? invitationPath(query.get('invitation')) : null)

// The link in mails sent before an invitation had its page: the team page, with every invitation waiting. Any other visit to the
// team page is as before.
export const INVITATIONS_PATH = '/team?invitations=1'

/** Where the team page sends this visitor first, or null: search is the address's query, kind is accountKind's answer. */
export const invitationSignIn = (search, kind) =>
  (new URLSearchParams(search).get('invitations') === '1' && (kind === 'none' || kind === 'guest') ? '/login?to=invitations' : null)

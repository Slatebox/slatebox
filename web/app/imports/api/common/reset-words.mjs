// What the page of an emailed password link says when setting the password fails (pages/ResetPassword.jsx). Pure
// (scripts/session-wipe.test.mjs).

/** The server's code when an account's older sessions could not be ended (server/common/session-wipe.mjs). */
export const SESSIONS_OPEN = 'sessions-open'
export const SESSIONS_OPEN_REASON = 'We could not sign out the devices that are signed in to this account. Try again.'

/**
 * A failed reset or invitation, from the server's error: { text, used }. used: the link has done its part and works no
 * more, so the form goes and the way to a new link is shown. By the time the older sessions are ended the new password is
 * stored: said as it is, with what is still open and how to finish.
 */
export function resetFailure(error) {
  if (error?.error === SESSIONS_OPEN) {
    return {
      used: true,
      text: 'Your new password is saved, but we could not sign out the devices that were signed in before. They may still be signed in. To sign them out, request a new reset link and set your password again.',
    }
  }
  return { used: false, text: error?.reason || 'Your password could not be set. Please try again.' }
}

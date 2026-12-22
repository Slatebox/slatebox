// Someone who may comment here by the slate's sharing but has no account yet (a guest, or a visitor): the comment drawer
// shows this line and button where the box would be, never a box whose words are refused. Both ways lead back to the slate.
import { cleanProjectKey } from '../../api/common/project-link-key.mjs'

export const COMMENT_ACCOUNT_WORDS = Object.freeze({
  line: 'Commenting needs a free account.',
  button: 'Create a free account',
  message: 'Create a free account to comment. You come back to this slate.',
  saved: 'Your account is ready, and you can comment now.',
  viewLink: 'This link does not show comments. To read and write them, ask for a link for commenting, or an invitation to the project.',
  kept: 'Your comment is not posted. Its words are kept here:',
})

const SLATE_PAGE = /^\/canvas\/([A-Za-z0-9_-]{1,80})$/

/**
 * Where making or signing in to an account comes back to from this slate's page.
 *   place: the slate's address, with the project link's key it was opened with (login-return.mjs keeps it on this device);
 *   signUp: the sign-up page for a visitor who has no session at all (its address never carries the key).
 */
export function commentReturn({ pathname, projectKey = null } = {}) {
  const slate = SLATE_PAGE.exec(pathname || '')?.[1]
  if (!slate) return { place: null, signUp: '/signup' }
  const key = cleanProjectKey(projectKey)
  return { place: `/canvas/${slate}${key ? `?p=${key}` : ''}`, signUp: `/signup?slate=${slate}` }
}

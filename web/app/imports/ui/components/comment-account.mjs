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

// A comment asked for before there was an account to write it with: kept in this tab for half an hour, for this slate only,
// so its box opens by itself once the account is there (useCommentStart.js).
export const COMMENT_WISH_KEY = 'slatebox:comment-asked'
export const COMMENT_WISH_MS = 30 * 60 * 1000

/** Whether a comment is started at once ('add'), or an account is asked for first ('ask'), before any note is placed. */
export const commentStep = (account) => (account === 'none' || account === 'guest' ? 'ask' : 'add')

export function keepCommentWish(storage, shareId, now = Date.now()) {
  if (!shareId) return
  try { storage?.setItem?.(COMMENT_WISH_KEY, JSON.stringify({ slate: shareId, at: now })) } catch { /* storage blocked: they press Comment again */ }
}

export function dropCommentWish(storage) {
  try { storage?.removeItem?.(COMMENT_WISH_KEY) } catch { /* nothing was kept */ }
}

/** Reads the wish once: true when a comment was asked for on this slate a short while ago. */
export function takeCommentWish(storage, shareId, now = Date.now()) {
  let kept = null
  try { kept = JSON.parse(storage?.getItem?.(COMMENT_WISH_KEY) ?? 'null') } catch { /* not ours */ }
  if (!shareId || kept?.slate !== shareId) return false
  dropCommentWish(storage)
  return Number.isFinite(kept.at) && kept.at <= now && now - kept.at <= COMMENT_WISH_MS
}

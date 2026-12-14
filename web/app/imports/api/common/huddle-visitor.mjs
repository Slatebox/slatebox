// Huddle for someone visiting a slate (shared-link sign-up leftovers, 2026-12-14). A TEST walk of a view-only link with no
// account found Huddle in the header beside Present and Copy link. That visitor cannot start a call: the server's grant
// gives canStart only to a saved account that may speak (server/methods/huddle-provider.mjs huddleGrant), and a viewer's
// media is none. So the switch is hidden for a visitor who only views: no account, or a guest account, on a slate that is
// not theirs, with view access only. Anyone who may edit or comment there, the owner, and every saved account keep it.
// Pure (tested in scripts/shared-link-leftovers.test.mjs).

/**
 * Whether the Huddle switch shows to this person on this slate.
 *   type       the slate's huddle setting ('audio' | 'video' | 'disabled')
 *   account    accountKind ('none' | 'loading' | 'guest' | 'member')
 *   isOwner    the person made the slate
 *   readOnly   the person may only view the slate (no edit, no comment)
 */
export function huddleShownTo({ type = 'disabled', account = 'loading', isOwner = false, readOnly = false } = {}) {
  if (type === 'disabled') return false
  const visitor = (account === 'none' || account === 'guest') && !isOwner && readOnly === true
  return !visitor
}

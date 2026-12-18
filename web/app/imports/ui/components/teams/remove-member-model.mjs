// What the Remove dialog says before anyone confirms (MemberDialogs.jsx RemoveMemberDialog), from the
// server's organizations.removalPreview: { slateCount, account: 'kept' | 'deleted' }. An answer that
// could not be read is said to be unread, never shown as 0 slates. Pure (scripts/remove-member.test.mjs).

/** How long the dialog waits for the answer before it says it could not check. */
export const PREVIEW_WAIT_MS = 15000

const UNREAD = 'We could not check what is deleted with them, so you can\'t remove them yet.'

/** Said over the new answer when the server refused because more would go than the dialog had said. */
export const CHANGED = 'This changed while the dialog was open, so nothing was removed. Read it again before you remove them.'

/** The dialog's state from the answer or the error: ready with what goes, or failed with why. */
export function removalPlan(answer, error) {
  const { slateCount, account } = answer || {}
  if (!error && Number.isInteger(slateCount) && slateCount >= 0 && ['kept', 'deleted'].includes(account)) return { state: 'ready', slateCount, account }
  // the server's refusal says why; anything else (no connection, a server error) is not theirs to read
  return { state: 'failed', message: (error?.error === 'remove-denied' && error.reason) || UNREAD }
}

export function slatesLine(slateCount, teamName) {
  if (slateCount === 0) return `They own no slates in ${teamName}.`
  if (slateCount === 1) return `The 1 slate they own in ${teamName} is deleted too.`
  return `The ${slateCount} slates they own in ${teamName} are deleted too.`
}

export const accountLine = (account) => (account === 'kept'
  ? 'Their Slatebox account is kept.'
  : 'Their Slatebox account is permanently deleted too. They can\'t sign in with it again.')

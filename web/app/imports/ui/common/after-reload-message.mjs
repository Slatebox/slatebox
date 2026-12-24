// A short message said once on the next page load, for an action that ends in a full load (leaving a team: the page
// starts again without it; joining another one: it starts again with both). Kept in sessionStorage for this tab only, read once. Pure over the storage given
// (scripts/team-leave-words.test.mjs); Main.jsx says it.
const KEY = 'slatebox.afterReloadMessage'

const WARNING = '!'

/** severity: 'success' (as usual) or 'warning', for something that did not all work. */
export function sayAfterReload(storage, text, severity = 'success') {
  try {
    if (typeof text === 'string' && text) storage?.setItem(KEY, `${severity === 'warning' ? WARNING : ''}${text.slice(0, 400)}`)
  } catch { /* private mode: no message */ }
}

/** Whether a message already waits for the next load (it is not replaced by a later, shorter one). */
export function afterReloadWaiting(storage) {
  try { return Boolean(storage?.getItem(KEY)) } catch { return false }
}

/** The saved text as the app shows it: { text, severity }. */
export const afterReloadShown = (said) => (said.startsWith(WARNING)
  ? { text: said.slice(WARNING.length), severity: 'warning' }
  : { text: said, severity: 'success' })

// what this load took and showed (one page load: a module's life)
let shownAtThisLoad = ''

/** The message saved for this load, once; '' when there is none. */
export function takeAfterReloadMessage(storage) {
  try {
    const text = storage?.getItem(KEY) || ''
    if (text) storage.removeItem(KEY)
    if (text) shownAtThisLoad = text
    return text
  } catch {
    return ''
  }
}

/**
 * Whether a message names the same ways to sign in as the refusal of a session a deleted team's sign-on made
 * ("<team> was deleted, and its single sign-on with it. <ways>"): the deleting tab's own answer does.
 */
export function namesSameWays(text, endedReason) {
  const at = typeof endedReason === 'string' ? endedReason.indexOf(' with it. ') : -1
  const ways = at < 0 ? '' : endedReason.slice(at + ' with it. '.length).trim()
  return Boolean(ways) && typeof text === 'string' && text.includes(ways)
}

/** The message this load showed when it names the refusal's ways (the deleting tab's answer), else ''. */
export const answerShownFor = (endedReason) => (namesSameWays(shownAtThisLoad, endedReason) ? shownAtThisLoad : '')

/**
 * A session a deleted team's sign-on made is refused, and the tab reloads: what the next load says. A message still
 * waiting stays (the deleting tab's answer, not shown yet); one this load showed that names the same ways is said
 * again, as the reload would lose it; otherwise the refusal itself.
 */
export function sayEndedAfterReload(storage, endedReason) {
  if (afterReloadWaiting(storage)) return
  sayAfterReload(storage, answerShownFor(endedReason) || endedReason)
}

/** What leaving a team says once the page has loaded again. */
export const leftTeamWords = (teamName) => `You left ${teamName || 'the team'}.`

/** What joining a team beside one's own says: the person stays in their own, and where the new one is. */
export const joinedTeamWords = (teamName) => `You joined ${teamName || 'the team'}. Switch teams from your account menu.`

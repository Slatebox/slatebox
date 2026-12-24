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

/** The message saved for this load, once; '' when there is none. */
export function takeAfterReloadMessage(storage) {
  try {
    const text = storage?.getItem(KEY) || ''
    if (text) storage.removeItem(KEY)
    return text
  } catch {
    return ''
  }
}

/** What leaving a team says once the page has loaded again. */
export const leftTeamWords = (teamName) => `You left ${teamName || 'the team'}.`

/** What joining a team beside one's own says: the person stays in their own, and where the new one is. */
export const joinedTeamWords = (teamName) => `You joined ${teamName || 'the team'}. Switch teams from your account menu.`

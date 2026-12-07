// Where a notification in the bell goes (MessagesMenu.jsx). A link action opens a page of the app
// (action.url starting with "/"); a Sync to GitHub pull request (enterprise/server/recipes/pr-waiting.mjs)
// opens on GitHub in a new tab, and only a pull request's own address is taken as such, never any other
// outside address. Its second action (secondary) is a page of the app ("Open recipe"). Once the pull
// request is merged or closed, the notification says so (resolved) and its details carry the notice.
const PULL_REQUEST = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d{1,9}$/
const inApp = (url) => typeof url === 'string' && url.startsWith('/') && !url.startsWith('//')

/** { primary: { url, external } | null, secondary: { label, url } | null, resolved: 'merged' | 'closed' | null } */
export function messageLinks(message) {
  const action = message?.action
  const url = action?.type === 'link' ? action.url : null
  const primary = inApp(url) ? { url, external: false } : typeof url === 'string' && PULL_REQUEST.test(url) ? { url, external: true } : null
  const second = message?.secondary
  const secondary = second && inApp(second.url) ? { label: String(second.label || 'Open').slice(0, 40), url: second.url } : null
  const resolved = message?.resolved === 'merged' || message?.resolved === 'closed' ? message.resolved : null
  return { primary, secondary, resolved }
}

export const RESOLVED_WORDS = Object.freeze({ merged: 'Merged ✓', closed: 'Closed' })

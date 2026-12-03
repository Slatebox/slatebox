/**
 * Whether the page is a presentation: a presenter on screen, a published deck (/present/…) or a
 * slate's link that opens its presenter (?present=1). Nothing of the app's own covers a stage.
 */
export function presentingPage({ presenters = 0, pathname = '', search = '' } = {}) {
  if (presenters > 0) return true
  if (String(pathname).startsWith('/present/')) return true
  try { return new URLSearchParams(search).get('present') === '1' } catch { return false }
}

// Sending a slate's link through the device's own share sheet (the Web Share API: Slack, Teams, Mail, Messages and
// the rest, as the device offers them). Offered only where the browser has one, so the button is never dead: most
// phones, Safari and Edge, Chrome on Windows and ChromeOS. Plain functions, the navigator passed in for tests.

/** The button's words wherever a link is sent this way. */
export const SEND_LABEL = 'Send…'
const SAMPLE = { url: 'https://app.slatebox.com/canvas/sample' }

/** Whether this browser can open a share sheet for a link. */
export function canSendLink(nav = globalThis.navigator) {
  if (!nav || typeof nav.share !== 'function') return false
  try { return typeof nav.canShare === 'function' ? nav.canShare(SAMPLE) === true : true } catch { return false }
}

/**
 * Opens the share sheet for a slate's link. → 'sent', 'cancelled' (the person closed the sheet), 'failed', or
 * 'unavailable' (no share sheet here). Never throws.
 */
export async function sendLink({ url, title = '' } = {}, nav = globalThis.navigator) {
  if (typeof url !== 'string' || !/^https?:\/\//.test(url) || !canSendLink(nav)) return 'unavailable'
  const name = typeof title === 'string' && title.trim() ? title.trim().slice(0, 120) : 'a slate'
  try {
    await nav.share({ url, title: name, text: `Work on ${name} with me in Slatebox.` })
    return 'sent'
  } catch (error) {
    return error?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

// The app's own small offer to install Slatebox on a computer (InstallAppPrompt.jsx), shown only
// after the browser has offered it (Chrome and Edge fire beforeinstallprompt) and the person has
// been working on a slate a while. Phones have the Slatebox app instead (PhoneAppBanner.jsx).
export const INSTALL_DISMISSED_KEY = 'slatebox:install-offer-dismissed'
// Not now: asked again after this long.
export const ASK_AGAIN_MS = 60 * 24 * 60 * 60 * 1000
// Time on a slate before the offer shows.
export const OFFER_AFTER_MS = 45 * 1000

/**
 * Whether the page is a presentation: a presenter on screen, a published deck (/present/…) or a
 * slate's link that opens its presenter (?present=1). Nothing of the app's own covers a stage.
 */
export function presentingPage({ presenters = 0, pathname = '', search = '' } = {}) {
  if (presenters > 0) return true
  if (String(pathname).startsWith('/present/')) return true
  try { return new URLSearchParams(search).get('present') === '1' } catch { return false }
}

export function showInstallOffer({ offered, installed, wide, framed, onCanvas, sinceCanvasMs, dismissedAt, now, presenting = false }) {
  if (!offered || installed || !wide || framed || !onCanvas || presenting) return false
  if (!(sinceCanvasMs >= OFFER_AFTER_MS)) return false
  const dismissed = Number(dismissedAt)
  if (Number.isFinite(dismissed) && dismissed > 0 && now - dismissed < ASK_AGAIN_MS) return false
  return true
}

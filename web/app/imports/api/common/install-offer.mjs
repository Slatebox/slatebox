// The app's own small offer to install Slatebox on a computer (InstallAppPrompt.jsx), shown only
// after the browser has offered it (Chrome and Edge fire beforeinstallprompt) and the person has
// been working on a slate a while. Phones have the Slatebox app instead (PhoneAppBanner.jsx).
export const INSTALL_DISMISSED_KEY = 'slatebox:install-offer-dismissed'
// Not now: asked again after this long.
export const ASK_AGAIN_MS = 60 * 24 * 60 * 60 * 1000
// Time on a slate before the offer shows.
export const OFFER_AFTER_MS = 45 * 1000

export function showInstallOffer({ offered, installed, wide, framed, onCanvas, sinceCanvasMs, dismissedAt, now }) {
  if (!offered || installed || !wide || framed || !onCanvas) return false
  if (!(sinceCanvasMs >= OFFER_AFTER_MS)) return false
  const dismissed = Number(dismissedAt)
  if (Number.isFinite(dismissed) && dismissed > 0 && now - dismissed < ASK_AGAIN_MS) return false
  return true
}

// Whether the growth funnel runs, on its own: the app's routes and first load ask it without loading the
// funnel's rules (growth.mjs re-exports it).
/**
 * Whether the funnel runs with these settings: Slatebox Cloud (never a self-hosted server) and not
 * switched off (settings.growth.enabled false). The server decides once at start and tells browsers
 * in public.growth.on (server/growth/meteor.js); a browser reads both.
 */
export function growthOn(settings) {
  const pub = settings?.public
  if (!pub || pub.env === 'selfhost' || pub.payments?.cloud !== true) return false
  if (settings.growth && settings.growth.enabled === false) return false
  // the browser: the server's answer, when it gave one
  if (pub.growth && typeof pub.growth === 'object' && 'on' in pub.growth) return pub.growth.on === true
  return true
}

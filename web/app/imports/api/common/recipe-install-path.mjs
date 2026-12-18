// The recipe install wizard's address (login-return.mjs re-exports it and reads the same key rule): the app's routes
// (SBRoutes.jsx, /recipes/new's older links) read it in the first load, without the rest of the sign-in return rules
// (perf/eager-headroom-1218).
// A recipe being set up, as the install wizard takes it: /recipes/install/<key> (a built-in recipe, a library item, new
// or pick).
export const INSTALL_KEY = /^[A-Za-z0-9_-]{1,120}$/
/** The install wizard's address for a key, with the setup under way, a project or words; null for a key it does not take. */
export function recipeInstallPath(key, { i = null, project = null, words = null } = {}) {
  if (!INSTALL_KEY.test(String(key || ''))) return null
  const query = [
    /^[A-Za-z0-9_-]{22,64}$/.test(i || '') && `i=${i}`,
    /^[A-Za-z0-9]{1,40}$/.test(project || '') && `project=${project}`,
    words && `words=${encodeURIComponent(String(words).slice(0, 2000))}`,
  ].filter(Boolean).join('&')
  return `/recipes/install/${key}${query ? `?${query}` : ''}`
}

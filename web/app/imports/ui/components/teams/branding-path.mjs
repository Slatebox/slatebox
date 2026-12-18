// Where the brand kit lives and where a link to the old brand kit page goes (team-settings-model.mjs re-exports both): the app's
// routes (SBRoutes.jsx BrandingRedirect) read it in the first load, so it lives apart from the Team settings model.
// The brand kit lives in Team settings > Branding (owner, 2026-12-07: "we can just put the brand kit
// here, no need for its own sidebar link").
export const BRANDING_SECTION_PATH = '/team/settings?section=branding'

/**
 * Where a link to the old brand kit page (SBRoutes.jsx BrandingRedirect) goes: Team settings > Branding, with
 * the link's own query parameters (any `section` it carried gives way) and its #anchor kept.
 *   brandingRedirectPath('?from=chat', '#colors') → '/team/settings?section=branding&from=chat#colors'
 */
export function brandingRedirectPath(search = '', hash = '') {
  const params = new URLSearchParams(search || '')
  params.delete('section')
  const rest = params.toString()
  const anchor = hash && hash !== '#' ? (hash.startsWith('#') ? hash : `#${hash}`) : ''
  return `${BRANDING_SECTION_PATH}${rest ? `&${rest}` : ''}${anchor}`
}

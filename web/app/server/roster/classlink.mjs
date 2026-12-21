// ClassLink: LaunchPad sign-in (OAuth 2, profile from /v2/my/info) read into a roster identity, and
// Roster Server reached through ClassLink's OneRoster proxy (list the districts that added
// Slatebox, fetch each one's server details, then the OneRoster reader). Pure apart from the
// injected fetch.
//
// The addresses below come from ClassLink's API sandbox and community libraries, not a page we
// could open (developer.classlink.com now sits behind the Partner Portal login). They are
// settings (settings.roster.classlink), so the partner app's real values replace them without a
// code change; CLASSLINK_ENDPOINTS are the defaults. Confirm them in the Partner Portal.
import { RosterError, cleanName, externalIdOf, titleOf } from './model.mjs'

export const CLASSLINK_ENDPOINTS = Object.freeze({
  authorize: 'https://launchpad.classlink.com/oauth2/v2/auth',
  token: 'https://launchpad.classlink.com/oauth2/v2/token',
  info: 'https://nodeapi.classlink.com/v2/my/info',
  proxy: 'https://oneroster-proxy.classlink.io',
})
// profile only: the roster comes from Roster Server under the district's approval, never the sign-in
export const CLASSLINK_SCOPES = Object.freeze(['profile'])

const fail = (code, message, status = 502) => new RosterError(status, code, message)

const ROLES = { student: 'student', teacher: 'teacher', 'tenant administrator': 'admin', administrator: 'admin', 'district administrator': 'admin', 'school administrator': 'admin' }

/** The LaunchPad sign-in address. */
export function classlinkAuthorizeUrl({ clientId, redirectUri, state, endpoints = CLASSLINK_ENDPOINTS }) {
  return `${endpoints.authorize}?${new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope: CLASSLINK_SCOPES.join(' '), state })}`
}

/**
 * /v2/my/info → who signed in: { source: 'classlink', districtId (TenantId), externalId (SourcedId),
 * types, first, last }. A null SourcedId (a LaunchPad user not imported from OneRoster) is refused:
 * there is no roster identity to match.
 */
export function classlinkSignInOf(info = {}) {
  const districtId = externalIdOf(info.TenantId ?? info.tenantId)
  const externalId = externalIdOf(info.SourcedId ?? info.sourcedId)
  if (!districtId) return null
  if (!externalId) throw fail('classlink_no_roster_id', 'Your ClassLink account is not linked to your school roster yet. Ask your school\'s ClassLink admin to sync it, then try again.', 403)
  const role = ROLES[String(info.Role ?? info.role ?? '').trim().toLowerCase()] || null
  return {
    source: 'classlink',
    districtId,
    externalId,
    types: role ? [role] : [],
    first: cleanName(info.FirstName ?? info.firstName),
    last: cleanName(info.LastName ?? info.lastName),
    email: null,
    tenantName: titleOf(info.TenantName ?? info.tenantName) || null,
  }
}

/** Exchanges a LaunchPad code for the person's profile. */
export async function classlinkFinishSignIn({ code, clientId, clientSecret, redirectUri, fetch, endpoints = CLASSLINK_ENDPOINTS }) {
  const res = await fetch(endpoints.token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: clientId, client_secret: clientSecret, redirect_uri: redirectUri }).toString(),
  })
  if (!res.ok) throw fail('classlink_signin', 'ClassLink did not finish the sign-in. Open Slatebox from LaunchPad again.', 400)
  const json = await res.json()
  if (typeof json?.access_token !== 'string') throw fail('classlink_signin', 'ClassLink did not finish the sign-in.', 400)
  const info = await fetch(endpoints.info, { method: 'GET', headers: { accept: 'application/json', authorization: `Bearer ${json.access_token}` } })
  if (!info.ok) throw fail('classlink_signin', 'ClassLink did not say who signed in.', 502)
  return classlinkSignInOf(await info.json())
}

/**
 * The OneRoster proxy: the districts that added Slatebox and each one's Roster Server.
 *   apiKey  the partner app's proxy key (Admin › Integration apps › ClassLink: the client secret)
 * → { districts() → [{ districtId, name, applicationId }], server(applicationId) → { baseUrl, clientId, clientSecret } }
 */
export function createClassLinkProxy({ apiKey, fetch, endpoints = CLASSLINK_ENDPOINTS }) {
  if (!apiKey) throw fail('classlink_not_set_up', 'ClassLink is not set up on this server yet.', 422)
  const headers = { accept: 'application/json', authorization: `Bearer ${apiKey}` }
  async function get(path) {
    const res = await fetch(`${endpoints.proxy}${path}`, { method: 'GET', headers })
    if (res.status === 401 || res.status === 403) throw fail('classlink_not_set_up', 'ClassLink refused Slatebox\'s key. Check Admin › Integration apps › ClassLink.', 422)
    if (!res.ok) throw fail('classlink_unreachable', `ClassLink answered ${res.status}.`)
    return res.json()
  }
  return {
    async districts() {
      const json = await get('/applications')
      const rows = Array.isArray(json) ? json : json?.applications
      if (!Array.isArray(rows)) throw fail('classlink_unreachable', 'ClassLink gave no list of districts.')
      return rows.map((row) => ({
        districtId: externalIdOf(row.tenant_id ?? row.tenantId),
        name: titleOf(row.tenant_name ?? row.tenantName) || 'District',
        applicationId: externalIdOf(row.application_id ?? row.applicationId ?? row.id),
      })).filter((row) => row.districtId && row.applicationId)
    },
    async server(applicationId) {
      const json = await get(`/applications/${encodeURIComponent(applicationId)}/server`)
      const baseUrl = json?.oneroster_application_url ?? json?.endpoint ?? json?.url
      const clientId = json?.oneroster_client_id ?? json?.client_id ?? json?.clientId
      const clientSecret = json?.oneroster_client_secret ?? json?.client_secret ?? json?.clientSecret
      if (typeof baseUrl !== 'string' || !clientId || !clientSecret) throw fail('classlink_unreachable', 'ClassLink gave no Roster Server details for this district.')
      return { baseUrl, clientId: String(clientId), clientSecret: String(clientSecret), auth: 'oauth1' }
    },
  }
}

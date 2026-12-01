// Phones and who may sign up, for configure.mjs: SLATEBOX_MOBILE, SLATEBOX_SIGNUP and
// SLATEBOX_SSO_ADMIN_PUBLIC, read with the address and the tunnel. Pure (self-host/tests/phones.test.mjs).
//
// An install the internet can reach through Cloudflare (a team address, or your own tunnel) starts
// with the phone app on, sign-up by invitation only, and Keycloak's admin console closed on that
// address. Without a tunnel, phones are allowed on an https address with a public name but stay off
// until an admin turns them on (Admin › Phones), and sign-up stays open. SLATEBOX_MOBILE=off is
// final: Admin › Phones cannot turn phones on past it.
import { Plain } from './common.mjs'

// The Slatebox phone app: its OAuth client and where it comes back to after sign-in
// (web/app/server/oauth/viewer.mjs reads these from settings.mobile).
export const PHONE_CLIENT_ID = 'slatebox-viewer'
export const PHONE_REDIRECTS = Object.freeze(['com.slatebox.viewer://oauth'])
export const TEAM_ADDRESS_SUFFIX = '.slatebox.team'

// localhost, *.localhost, an IP address, or a single-label name (no dot): a phone cannot reach it
// with a publicly trusted certificate.
export function localHost(hostname) {
  const host = String(hostname || '').toLowerCase()
  return /^(localhost|.*\.localhost|\[.*\]|\d+\.\d+\.\d+\.\d+)$/.test(host) || !host.includes('.')
}

function choice(setting, name, allowed) {
  const raw = setting(name)
  if (raw === undefined) return undefined
  const value = raw.toLowerCase()
  if (!allowed.includes(value)) throw new Plain(`${name} must be ${allowed.join(' or ')} (received ${raw.slice(0, 20)})`)
  return value
}

/**
 * The phone, sign-up and reach settings from the SLATEBOX_ settings, the address (a URL) and
 * whether a tunnel token is set. Throws Plain for a setting that cannot apply.
 * → { mobile: settings.mobile, signup, reach, tunnelKind, mobileState, summary }
 */
export function phoneSettings({ setting, url, tunnel = false }) {
  const asked = choice(setting, 'SLATEBOX_MOBILE', ['on', 'off'])
  const signupAsked = choice(setting, 'SLATEBOX_SIGNUP', ['invite', 'open'])
  const reachable = url.protocol === 'https:' && !localHost(url.hostname)
  if (asked === 'on' && !reachable) {
    throw new Plain(
      `SLATEBOX_MOBILE=on needs an https address with a public name that phones can reach, for example https://acme.slatebox.team or https://boards.example.com (received ${url.origin}).\n` +
      'Phones never sign in over plain http or to localhost. Choose a team address or your own domain first, or leave SLATEBOX_MOBILE out.')
  }
  const tunnelKind = tunnel ? (url.hostname.toLowerCase().endsWith(TEAM_ADDRESS_SUFFIX) ? 'team' : 'own') : null
  const reach = tunnel || reachable ? 'internet' : 'local'
  const permitted = reachable && asked !== 'off'
  const initial = permitted && (asked === 'on' || Boolean(tunnel))
  const mobile = permitted
    ? { enabled: true, initial, setBy: asked ? 'SLATEBOX_MOBILE' : 'default', clientId: PHONE_CLIENT_ID, redirects: [...PHONE_REDIRECTS] }
    : { enabled: false, initial: false, setBy: asked ? 'SLATEBOX_MOBILE' : 'default', lockedBy: reachable ? 'SLATEBOX_MOBILE' : 'address' }
  const signup = signupAsked || (tunnel ? 'invite' : 'open')
  // state.env: on (phones on from the start), admin (Admin › Phones decides, off until then), off.
  const mobileState = !permitted ? 'off' : initial ? 'on' : 'admin'
  const summary = {
    phones: !permitted
      ? (reachable ? 'off (SLATEBOX_MOBILE=off)' : 'off: phones need an https address with a public name')
      : initial ? `on, sign in at ${url.origin}/mobile` : 'off until an admin turns them on in Admin › Phones',
    signup: signup === 'invite' ? 'by invitation only' : 'open to anyone who can reach this address',
  }
  return { mobile, signup, reach, tunnelKind, mobileState, summary }
}

/**
 * Keycloak's admin console with a tunnel: closed on the public address unless SLATEBOX_SSO_ADMIN=open
 * and SLATEBOX_SSO_ADMIN_PUBLIC=yes. It stays open on this computer's own port (localhost), which the
 * tunnel never forwards to. → { adminOpen, localOnly }
 */
export function ssoAdminWithTunnel({ setting, sso, tunnel }) {
  const publicValue = setting('SLATEBOX_SSO_ADMIN_PUBLIC')
  if (publicValue !== undefined && publicValue.toLowerCase() !== 'yes') throw new Plain('SLATEBOX_SSO_ADMIN_PUBLIC must be yes, or left out')
  if (publicValue && !sso.enabled) throw new Plain('SLATEBOX_SSO_ADMIN_PUBLIC also needs SLATEBOX_SSO=keycloak')
  if (!tunnel || !sso.enabled || !sso.adminOpen) return { adminOpen: sso.adminOpen, localOnly: false }
  const explicitlyOpen = (setting('SLATEBOX_SSO_ADMIN') || '').toLowerCase() === 'open'
  if (explicitlyOpen && publicValue) return { adminOpen: true, localOnly: false }
  return { adminOpen: false, localOnly: true }
}

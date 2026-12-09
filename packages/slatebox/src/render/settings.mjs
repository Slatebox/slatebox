// The image's settings for a set of answers: plain settings (env, safe to
// show and to keep in a ConfigMap or slatebox.env) and secret references
// (secrets, resolved only when the secrets file or Secret is written).
// Settings the image does not list are left out with a warning, or refused
// when the person asked for what they turn on. Before the image is on the
// machine (a plan, or the moment before the yes), what it accepts is only
// known, not read from it: with { deferred: true } a setting outside that list
// is noted in `unchecked` instead of refused, and the run checks again once the
// image is pulled and probed, before anything is claimed or written.
import { EXIT, InstallError } from '../errors.mjs'
import { aiEnv } from '../ai/settings-adapter.mjs'
import { phonesAndSignup } from '../answers.mjs'
import { tunnelName } from '../targets/cloudflare.mjs'
import { runAs } from '../invocation.mjs'

// The disclosure for an address reached through Cloudflare (owner-approved wording).
export const CLOUDFLARE_DISCLOSURE = 'HTTPS ends at Cloudflare; your slates, files and database stay on your server.'

/** The review lines for who can reach the install, the phone app and sign-up. */
export function reachLines(answers) {
  const { mobile, signup, internet } = phonesAndSignup(answers)
  const url = answers.address?.url
  const reach = internet
    ? `the internet at ${url} through Cloudflare. ${CLOUDFLARE_DISCLOSURE.replace(/\.$/, '')}`
    : url?.startsWith('https:') ? `${url} (your DNS and HTTPS, or your proxy)` : `${url || 'this computer'} only`
  const phone = { on: 'on', off: 'off', admin: 'off until an admin turns it on (Admin › Phones)', never: 'off (phones need an https address with a public name)' }[mobile]
  return [`Reachable from: ${reach}.`, `Phone app: ${phone}.`, `Sign-up: ${signup === 'invite' ? 'invite only' : 'anyone who can reach this address'}.`]
}

/**
 * @param {object} answers resolved answers
 * @param {{settings: string[]}} caps what the image accepts
 * @param {{deferred?: boolean}} [options] deferred: the image is not read yet; refuse nothing, list what is unchecked
 * @returns {{env: Record<string,string>, secrets: Record<string,string>, warnings: string[], notes: string[], hostGateway: boolean, unchecked: string[]}}
 */
export function settingsFor(answers, caps, { deferred = false } = {}) {
  const known = new Set(caps?.settings || [])
  const env = {}
  const secrets = {}
  const warnings = []
  const notes = []
  const unchecked = []
  const require = (name, what) => {
    if (known.has(name)) return
    if (deferred) { if (!unchecked.includes(what)) unchecked.push(what); return }
    if (!known.has(name)) throw new InstallError(EXIT.PRECONDITION, `This Slatebox image does not support ${what} (it does not accept ${name}). Use a newer image, or leave ${what} off.`)
  }
  const k8s = answers.target === 'k8s' || Boolean(answers.k8s)

  env.SLATEBOX_URL = answers.address.url
  // Behind an Ingress or a Gateway, HTTPS ends at the edge.
  if (k8s && answers.k8s?.route !== 'none' && answers.address.url?.startsWith('https:')) env.SLATEBOX_HTTPS = 'off'
  // A team address: Cloudflare ends HTTPS and the container's cloudflared connects out with the
  // tunnel token, which is a secret like any other (never in slatebox.env or a ConfigMap).
  if (answers.address.team) {
    require('SLATEBOX_TUNNEL_TOKEN', 'a team address (https://<name>.slatebox.team)')
    env.SLATEBOX_HTTPS = 'off'
    notes.push(`${answers.address.url} reaches Slatebox through an outbound Cloudflare Tunnel from the container: no DNS, no open ports, no certificates. Only 127.0.0.1 is published here.`)
  }
  // Your own Cloudflare Tunnel: the same, in your own Cloudflare account and zone.
  const own = answers.address.tunnel
  if (own) {
    require('SLATEBOX_TUNNEL_TOKEN', 'your own Cloudflare Tunnel')
    env.SLATEBOX_HTTPS = 'off'
    notes.push(own.api
      ? `After you confirm, the installer uses your Cloudflare API token once (it is not saved) to make or find the tunnel ${tunnelName(own.host)} in your account, route ${own.host} to it (service http://localhost:7070, a proxied CNAME; an existing record is never replaced) and fetch its connector token.`
      : `${answers.address.url} reaches Slatebox through your own Cloudflare Tunnel: the container's cloudflared connects out with its connector token. In Cloudflare its public hostname ${own.host} goes to http://localhost:7070, with HTTP Host Header ${own.host}.`)
  }
  if (answers.acmeCa) { require('SLATEBOX_ACME_CA', 'a custom certificate authority'); env.SLATEBOX_ACME_CA = answers.acmeCa }

  if (answers.mail?.urlFrom) {
    require('SLATEBOX_MAIL_URL', 'mail')
    if (answers.mail.from) env.SLATEBOX_MAIL_FROM = answers.mail.from
  }

  // The phone app and sign-up settings on an image that predates them: left out with a warning that
  // says what that means, never refused (the wizard asks both on every https address, and an install
  // of an older image must still go through).
  const optional = (name, what, consequence) => {
    if (known.has(name) || deferred) { require(name, what); return true }
    warnings.push(`This Slatebox image predates ${what}, so it is left out: ${consequence}. ${runAs()} upgrade gets an image that has it.`)
    return false
  }
  const phones = phonesAndSignup(answers)

  if (answers.sso?.enabled) {
    require('SLATEBOX_SSO', 'single sign-on')
    env.SLATEBOX_SSO = 'keycloak'
    if (answers.sso.only) { require('SLATEBOX_SSO_ONLY', 'single sign-on only'); env.SLATEBOX_SSO_ONLY = 'true' }
    if (answers.sso.adminConsole === 'closed') { require('SLATEBOX_SSO_ADMIN', 'closing the Keycloak admin console'); env.SLATEBOX_SSO_ADMIN = 'closed' }
    if (answers.sso.adminConsole === 'open' && phones.internet) {
      if (answers.sso.adminPublic) {
        require('SLATEBOX_SSO_ADMIN_PUBLIC', 'opening the Keycloak admin console on an internet address')
        env.SLATEBOX_SSO_ADMIN = 'open'
        env.SLATEBOX_SSO_ADMIN_PUBLIC = 'yes'
        warnings.push(`Keycloak's admin console is open on the internet at ${answers.address.url}/auth/admin. Close it once single sign-on is set up: ${runAs()} install --sso-admin closed`)
      } else {
        notes.push(`Keycloak's admin console stays closed on ${answers.address.url}, which the internet can reach. To open it there on purpose: --sso-admin open --sso-admin-public`)
      }
    }
  }

  // The phone app and who can create an account. Unanswered, an internet address gets phones on and
  // sign-up by invitation; any other https address lets an admin turn phones on in Admin › Phones.
  if (phones.mobile === 'on' || phones.mobile === 'off') {
    if (optional('SLATEBOX_MOBILE', 'the phone app setting', 'the phone app cannot sign in to it yet')) env.SLATEBOX_MOBILE = phones.mobile
  }
  if (answers.signup || phones.signup === 'invite') {
    if (optional('SLATEBOX_SIGNUP', 'invite-only sign-up', phones.signup === 'invite' ? 'anyone who can reach it can create an account until then' : 'sign-up stays open')) env.SLATEBOX_SIGNUP = phones.signup
  }
  // Said in the review for any address phones could use (https with a public name).
  if (phones.possible) notes.push(reachLines(answers).join(' '))

  // The anonymous install count (src/telemetry.mjs): how this server was installed, and off when the
  // person turned it off. Only on an image that takes them; an older image sends no count anyway.
  if (known.has('SLATEBOX_INSTALL_METHOD')) env.SLATEBOX_INSTALL_METHOD = answers.target === 'export' && (answers.export?.format ?? 'compose') === 'compose' ? 'compose' : 'npx'
  if (answers.telemetry === 'off' && known.has('SLATEBOX_TELEMETRY')) env.SLATEBOX_TELEMETRY = 'off'

  const ai = aiEnv(answers.ai, caps, { target: k8s ? 'k8s' : answers.target })
  // A multi-provider image names one key variable per provider; those are not in its list.
  for (const name of [...Object.keys(ai.env), ...Object.keys(ai.secrets).filter(name => !name.startsWith('SLATEBOX_AI_KEY_'))]) require(name, 'this AI setup')
  Object.assign(env, ai.env)
  notes.push(...ai.notes)

  if (answers.settings && Object.keys(answers.settings).length) {
    require('SLATEBOX_SETTINGS', 'extra settings')
    env.SLATEBOX_SETTINGS = JSON.stringify(answers.settings)
  }

  if (known.has('SLATEBOX_KEY_ENCRYPTION_KEY')) secrets.SLATEBOX_KEY_ENCRYPTION_KEY = 'generate'
  else warnings.push('This image does not accept SLATEBOX_KEY_ENCRYPTION_KEY, so people cannot save their own AI and call keys on it. A newer image can.')
  Object.assign(secrets, ai.secrets)
  if (answers.address.team) secrets.SLATEBOX_TUNNEL_TOKEN = 'tunnel'
  // Your own tunnel's connector token: where it is (env:, file:, prompt), the one stored, or (the
  // API way) the one the installer fetched for this run.
  if (own) secrets.SLATEBOX_TUNNEL_TOKEN = own.api && !own.token ? 'tunnel' : own.token
  if (answers.mail?.urlFrom) secrets.SLATEBOX_MAIL_URL = answers.mail.urlFrom

  return { env, secrets, warnings, notes, hostGateway: ai.hostGateway, unchecked }
}

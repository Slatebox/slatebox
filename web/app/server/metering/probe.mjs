// The TEST probe allowance (2026-12-11): the TEST walks sign up throwaway accounts at the reserved
// probe domain (probe.invalid, RFC 2606: no mail can ever reach it) and could not ask the agent,
// because asking needs a confirmed email or Pro on the meter and no confirmation mail can arrive.
// With settings.metering.testProbeAllowance true on the TEST deployment (settings.public.env 'test'),
// an account whose primary email is at probe.invalid counts on the meter as a member who confirmed
// their email: the free agent allowance's member count a day (agent-allowance.mjs), within every one
// of its address, person and Cloud caps, and the outside agents' ask too (PROBE_FEATURES), so a walk
// can prove an agent feature end to end.
//
// It is never on anywhere else, whatever the settings say: not on PROD (public.env 'prod', or the
// app.slatebox.com address), not on self-host (public.env 'selfhost'; self-host has no meter either),
// not in dev. The check is on the server, read from the user document on every metered call.
// Pure: meteor.js reads the settings once at start and the user document per call.
import { isCloudEdition } from '../../imports/api/common/edition.mjs'

export const PROBE_DOMAIN = 'probe.invalid'

// The production app's host: the allowance refuses here even if public.env were wrong.
const PROD_HOSTS = Object.freeze(['app.slatebox.com'])

const hostOf = (url) => {
  try { return new URL(String(url)).hostname.toLowerCase() } catch { return '' }
}

/**
 * Whether the probe allowance is on here: the flag is exactly true, public.env is exactly 'test', the
 * edition is Slatebox Cloud (TEST runs Cloud), and the app's address (ROOT_URL) is not production's. → { on, refused? }
 * refused: the flag is set where it never applies ('prod', 'selfhost', 'not-test'), for a start log line.
 */
export function probeAllowanceState(settings, rootUrl = '') {
  const flag = settings?.metering?.testProbeAllowance
  if (flag === undefined || flag === null || flag === false) return { on: false }
  if (flag !== true) return { on: false, refused: 'not-true' }
  const env = settings?.public?.env
  if (env === 'prod' || PROD_HOSTS.includes(hostOf(rootUrl))) return { on: false, refused: 'prod' }
  if (env === 'selfhost' || !isCloudEdition(settings)) return { on: false, refused: 'selfhost' }
  if (env !== 'test') return { on: false, refused: 'not-test' }
  return { on: true }
}

export const probeAllowanceOn = (settings, rootUrl) => probeAllowanceState(settings, rootUrl).on

/**
 * Whether this account is a TEST probe: its PRIMARY email's domain is exactly probe.invalid. A guest,
 * a disabled account and a student account never are, and nothing counts while the allowance is off.
 */
export function isProbe(user, on) {
  if (on !== true || !user) return false
  if (user.isAnonymous === true || user.isDisabled === true || user.classroom?.student === true) return false
  const primary = Array.isArray(user.emails) ? user.emails[0] : null
  const address = typeof primary?.address === 'string' ? primary.address.trim().toLowerCase() : ''
  const parts = address.split('@')
  return parts.length === 2 && Boolean(parts[0]) && parts[1] === PROBE_DOMAIN
}

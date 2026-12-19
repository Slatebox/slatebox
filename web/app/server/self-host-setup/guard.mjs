// Sign-up and sign-in guards for a self-hosted Slatebox the internet may reach (a team address, its
// own tunnel, or a public https name). MIT, pure (scripts/selfhost-guard.test.mjs); meteor side in
// guard-meteor.js. Nothing here runs on Slatebox Cloud.
//
//   sign-up   settings.selfHosted.signup: 'invite' lets in only accounts the server makes (a team
//             invitation, the setup link) and single sign-on (SLATEBOX_SSO_DEFAULT_ROLE decides who
//             joins a team): no self-made password account and no guest. 'open' (the default without
//             a tunnel) changes nothing. configure.mjs renders it from SLATEBOX_SIGNUP.
//   sign-in   password and passkey sign-ins that fail are counted per visitor address; past
//             FAILED_SIGN_IN.max in FAILED_SIGN_IN.windowMs that address waits. Making an account and
//             resetting a password are counted per address too (ADDRESS_LIMITS), beside the
//             per-connection limits every server has.

export const INVITE_ONLY_MESSAGE = 'This Slatebox is by invitation only. Ask a team admin to invite you.'
export const TOO_MANY_FAILED = 'Too many sign-in attempts from your network. Wait a few minutes and try again.'

export const FAILED_SIGN_IN = Object.freeze({ max: 20, windowMs: 15 * 60 * 1000 })

// [method name, calls, per ms], counted by the visitor's address (DDP clientAddress, behind the
// proxies configure.mjs declares with HTTP_FORWARDED_COUNT).
export const ADDRESS_LIMITS = Object.freeze([
  ['createUser', 10, 60 * 60 * 1000],
  ['forgotPassword', 10, 60 * 60 * 1000],
  ['resetPassword', 20, 60 * 60 * 1000],
  ['users.resetPassword', 20, 60 * 60 * 1000],
  ['users.createAnonymous', 30, 10 * 60 * 1000],
])

/** settings.selfHosted.signup, 'invite' or 'open' (anything else is open, as before). */
export function signupMode(settings) {
  return settings?.selfHosted?.signup === 'invite' ? 'invite' : 'open'
}

/**
 * Whether a new account may be made, for Accounts.validateNewUser.
 *   user     the account about to be made
 *   trusted  made by the server itself (createTrustedUser: a team invitation), not a guest
 *   setUp    the server's first admin exists (before that the setup link decides)
 * → null (yes) or the refusal message.
 */
export function signUpRefusal(user, { mode, trusted = false, setUp = true }) {
  if (mode !== 'invite' || !setUp) return null
  if (user?.isAnonymous) return INVITE_ONLY_MESSAGE
  if (user?.services?.sso) return null
  if (trusted) return null
  if (typeof user?.orgId === 'string' && user.orgId) return null
  return INVITE_ONLY_MESSAGE
}

/**
 * Failed sign-ins per address, in memory (one server process). record(address) after a failed
 * password or passkey sign-in; blocked(address) before one is tried.
 */
export function createFailureCounter({ max = FAILED_SIGN_IN.max, windowMs = FAILED_SIGN_IN.windowMs, now = Date.now, limit = 10000 } = {}) {
  const seen = new Map()
  const fresh = (address) => {
    const at = now()
    const times = (seen.get(address) || []).filter((time) => at - time < windowMs)
    if (times.length) seen.set(address, times)
    else seen.delete(address)
    return times
  }
  return {
    record(address) {
      if (!address) return
      const times = fresh(address)
      times.push(now())
      seen.set(address, times.slice(-max))
      // A flood of addresses never grows this past `limit`: the oldest go first.
      while (seen.size > limit) seen.delete(seen.keys().next().value)
    },
    blocked(address) {
      return Boolean(address) && fresh(address).length >= max
    },
    /** How many more may fail in the window running now. */
    left(address) {
      return address ? Math.max(0, max - fresh(address).length) : max
    },
    clear(address) {
      seen.delete(address)
    },
  }
}

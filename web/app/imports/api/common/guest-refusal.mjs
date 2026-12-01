// What a visitor is told when starting a guest session is refused because this network address
// has already started too many (users.createAnonymous, per address: server/metering/limits.mjs).
// Meteor's rate limiter names the wait in details.timeToReset (milliseconds). Pure.
export function guestRefusal(error) {
  if (error?.error !== 'too-many-requests') return null
  const ms = Number(error.details?.timeToReset)
  if (!Number.isFinite(ms) || ms <= 0) return 'Too many new guests were started from this network just now. Wait a little and try again.'
  const seconds = Math.ceil(ms / 1000)
  const wait = seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`
  return `Too many new guests were started from this network just now. Try again in ${wait}, or sign in.`
}

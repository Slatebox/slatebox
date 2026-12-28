// The switch for forgetting an ended connection, and what a door that ends one writes down about why. MIT, runs without
// Meteor (scripts/forget-app.test.mjs).
//
// settings.connections.forgetOnEnd, off unless it is true. Off: nothing is queued or removed when a connection ends, and
// nothing more is stored than before the feature existed (no mark here, no connection id on a new record).

/** Whether this server forgets what an app left once its connection is over. */
export const forgetsOnEnd = () => globalThis.Meteor?.settings?.connections?.forgetOnEnd === true

/** Somebody meant it: the person pressed Disconnect, the app ended its own access, the team is deleted. Goes at once. */
export const MEANT = 'meant'
/** The person was put out, or left, and may be let back in: a team, single sign-on, a suspension. Waits (ended.mjs). */
export const PUT_OUT = 'put-out'

/** How long a Keep may take from the first save to its record (agents/suggestions.mjs): its suggestion is left alone. */
export const KEEPING_MS = 5 * 60_000

/**
 * Spread beside revokedAt, in the same write, so why is never lost. A door that says nothing waits too, and only
 * connecting the app again keeps what it left: a copied sign-in, a phone signed out, a door added later.
 */
export const endedBecause = (why) => (forgetsOnEnd() ? { forgetWhy: why } : {})

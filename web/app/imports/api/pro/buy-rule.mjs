// Who may buy Slatebox Pro: the one rule the server's checkout (server/methods/pro.js pro.checkout) refuses by and the
// Credits page (billing/ProPanel.jsx) shows its Get Pro buttons by, so the page never asks for something the server does
// not. An email that is not confirmed yet is no reason: a paid Pro counts as confirmed (server/metering/policy.mjs).
// Until 2026-12-21 the page asked for a confirmed email the server had stopped asking for, and hid Pro from every new
// member who came to buy it. Pure, shared.

/** A subscription in one of these is held: no second one is sold beside it, live or paused (a late renewal, a dispute). */
export const HELD_STATUSES = new Set(['active', 'trialing', 'past_due', 'unpaid'])

/**
 * held: the person has a subscription already; onSale: this server sells Pro; educator: a verified teacher or staff
 * member, who has it free. → the refusal's code, or null when they may buy.
 */
export function proBuyRefusal({ held = false, onSale = false, educator = false } = {}) {
  if (held) return 'pro-already'
  if (!onSale) return 'pro-not-yet'
  if (educator) return 'pro-education'
  return null
}

/**
 * Whether Pro is already this person's, on or paused: then every place that would offer it opens Your Pro instead, and says
 * the same thing (Credits, Your Pro, a refusal's words and buttons, the account menu, the links an agent hands on, Live).
 * pro: meter.summary's proState (pro-billing.mjs proSummary) or users.pro itself.
 */
export const proHeld = (pro) => Boolean(pro && (pro.active || pro.pastDue || HELD_STATUSES.has(pro.status)))

/** Held but not on, with no card of theirs to fix: a renewal Slatebox has not seen yet, or a card dispute. pro: a proState. */
export const proPaused = (pro) => Boolean(proHeld(pro) && !pro.active && (pro.onHold || !pro.pastDue))

/** The pay sheet's pane for this person's Pro: 'card' (a card to fix), 'manage' (Your Pro, on or paused) or 'pro' (not theirs yet). */
export function proPane(pro) {
  if (pro?.pastDue && !proPaused(pro)) return 'card'
  return proHeld(pro) ? 'manage' : 'pro'
}

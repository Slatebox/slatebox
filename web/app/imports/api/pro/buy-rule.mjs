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

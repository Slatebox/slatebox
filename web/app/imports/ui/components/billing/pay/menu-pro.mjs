// The account menu's Slatebox Pro row: one click from the avatar to the pay sheet, with the price and what it brings.
// Before it, a free member's menu had only "Credits" and a guest's nothing about Pro (upgrade-moments audit, 2026-12-02).
// Pure, so the rules are tested (scripts/upgrade-moments.test.mjs).
//
// Only where this server takes payments and runs the meter (Slatebox Cloud): a self-hosted server's menu never names a
// plan or a price. A member's row follows their meter summary: Pro on (or its card to fix) is "Your Pro"; Pro not sold
// here is no row; an unread summary is no row yet (never "Get Slatebox Pro" flashed at someone who has it). A guest's
// row follows meter.proOffer (null where Pro is not sold).

import { proHeld } from '../../../../api/pro/buy-rule.mjs'

/**
 * here: paymentsHere(); metered: public.metered; guest: an anonymous account
 * summary: the member's meter.summary (the allowance atom), or null while unread
 * offer: meter.proOffer ({ credits } or null) for a guest
 * priceLabel: Pro's monthly price in words ('$5 a month', pro/prices.mjs)
 * → { action: 'pro' | 'manage', label, hint } | null
 */
export function menuProItem({ here = false, metered = false, guest = false, summary = null, offer = null, priceLabel = '' } = {}) {
  if (!here || !metered) return null
  const hint = credits => {
    const what = credits?.draftsPerMonth ? `about ${credits.draftsPerMonth} agent drafts a month, calls and images` : 'the agent, calls and images'
    return priceLabel ? `${priceLabel}: ${what}` : what
  }
  if (guest) return offer ? { action: 'pro', label: 'Get Slatebox Pro', hint: hint(offer.credits) } : null
  if (!summary || summary.metered === false) return null
  if (proHeld(summary.proState)) return { action: 'manage', label: 'Your Pro', hint: null }
  // a verified teacher or staff member has Pro free (server/metering/education.mjs): nothing to buy
  if (summary.education) return null
  if (summary.proAvailable !== true) return null
  return { action: 'pro', label: 'Get Slatebox Pro', hint: hint(summary.credits) }
}

// The paid funnel's moment for the row (imports/api/common/growth.mjs PROMPT_MOMENTS, growth tick 21): the menu opened with
// "Get Slatebox Pro" in it is shown, the row chosen is clicked (offer pro). Only that row: "Your Pro" or no row is null.
export const MENU_PRO_MOMENT = 'menu-pro'
/** item: menuProItem's answer → 'menu-pro' | null */
export const menuProMoment = item => (item?.action === 'pro' ? MENU_PRO_MOMENT : null)

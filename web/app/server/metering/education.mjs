// Slatebox Pro for verified teachers and staff, on the meter (owner, 2026-12-03): everything in
// Pro at no cost, the month's amounts and the day's cap Pro's unless an administrator sets the
// education ones (null: Pro's current values, so a change to Pro carries over). Past them, their
// own key only: no card, no balance, no pay prompts. A self-hosted server has no meter and no
// education plan. Pure.
//
// settings metering.education (deploy, then the administrator's stored value):
//   on                          false stops new verifications and turns the education plan off
//   creditCostMicrosPerMonth    null: Pro's (sizeCredits sizes the month's amounts from it)
//   perPersonMicrosPerDay       null: Pro's
//   renewDays (365), graceDays (14), reminderDays (30: the reminder before renewal)
//   perDomainPerDay (20)        verifications from one school a day (links and school sign-ins) before the rest go to review
//   perDayGlobal (500)          verifications a day across Slatebox Cloud (links sent and school sign-ins)
import { sizeCredits } from './policy.mjs'
import { DEFAULT_EDUCATION, resolveEducation } from './education-settings.mjs'

export { DEFAULT_EDUCATION, resolveEducation }

/** Whether the education plan is on here (the meter's settings). */
export const educationOn = (settings) => (settings?.education ?? DEFAULT_EDUCATION).on !== false

/**
 * The meter's settings with a verified educator's allowances: Pro's, or the education ones where
 * an administrator set them. Never added to Pro's: a person with paid Pro is on Pro's.
 */
export function creditsForEducation(settings) {
  const education = settings?.education ?? DEFAULT_EDUCATION
  const sized = education.creditCostMicrosPerMonth === null || education.creditCostMicrosPerMonth === undefined ? {} : sizeCredits(education.creditCostMicrosPerMonth)
  const day = education.perPersonMicrosPerDay === null || education.perPersonMicrosPerDay === undefined ? {} : { perPersonMicrosPerDay: education.perPersonMicrosPerDay }
  if (!Object.keys(sized).length && !Object.keys(day).length) return settings
  return { ...settings, free: { ...settings.free, ...sized, ...day } }
}

/**
 * What a meter refusal may offer an educator past their allowance: their own key only (where own
 * keys are on). Never Pro, a balance or a card. flags: meteor.js refusalFlags.
 */
export const educatorFlags = (flags = {}) => ({ ...flags, proAvailable: false, topUpsAvailable: false, educator: true })

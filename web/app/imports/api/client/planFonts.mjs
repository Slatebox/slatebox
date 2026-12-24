// The fonts a plan names, met by this page before the engine draws it: the engine refuses a whole plan over one name it
// does not know. MIT, no Meteor (scripts/design-fonts.test.mjs).
import { offeredFont } from '../common/offered-font.mjs'

/** Every font a plan names: fontFamily anywhere in it, and a style's own ({ fonts: { display, body } }). */
function named(value, at = '') {
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, each]) => (typeof each === 'string' ? (key === 'fontFamily' || at === 'fonts' ? [each] : []) : named(each, key)))
}
const unknown = (plan) => named(plan).some((font) => !offeredFont(font))

/** Offer the design studio's fonts here when the plan names one. → false when it names a font from after this page was opened. */
export async function knowsFonts(plan) {
  if (!unknown(plan)) return true
  await import('../common/design/fonts/offer.mjs').then((m) => m.offerDesignFonts()).catch(() => null)
  return !unknown(plan)
}

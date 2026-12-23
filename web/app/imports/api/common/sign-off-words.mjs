// What the Mark as reviewed dialog, and the Reviewed own change tooltip in Versions › Signed off, say when the record is flagged Reviewed own change
// (attestation.selfReview). On a slate's first sign-off there is no earlier sign-off to count
// from, so it says the reviewer made changes to the slate; on a later one, since its last sign-off.
// Pure: no Meteor, no I/O.

export const SELF_REVIEW_FIRST = "You also made changes to this slate. A teammate's review is stronger evidence."
export const SELF_REVIEW_SINCE_LAST = 'You also changed this slate since its last sign-off. The record says so. An auditor may ask for a second reviewer.'

// attestation: the record slates.attest answers ({ selfReview, seq }). null when it is not flagged.
export function selfReviewWarning(attestation) {
  if (!attestation?.selfReview) return null
  return attestation.seq === 1 ? SELF_REVIEW_FIRST : SELF_REVIEW_SINCE_LAST
}

// The Versions › Signed off tooltip on a record flagged Reviewed own change, worded the same way.
export const SELF_REVIEW_TOOLTIP_FIRST = "The person who signed off also made changes to this slate. A teammate's review is stronger evidence."
export const SELF_REVIEW_TOOLTIP_SINCE_LAST = 'The person who signed off also changed the slate since its last sign-off. An auditor may ask for a second reviewer.'

export function selfReviewTooltip(attestation) {
  if (!attestation?.selfReview) return null
  return attestation.seq === 1 ? SELF_REVIEW_TOOLTIP_FIRST : SELF_REVIEW_TOOLTIP_SINCE_LAST
}

/** "2 people", for a reader who is told how many changed the slate and not who. */
export const howManyPeople = (count) => (count === 1 ? '1 person' : `${count} people`)

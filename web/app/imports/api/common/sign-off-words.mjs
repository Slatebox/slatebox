// What the Mark as reviewed dialog says when the record is flagged Reviewed own change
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

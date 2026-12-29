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

// A board on the slate still hides some of its notes (waiting-notes.mjs): whoever signs may not have seen them, and they are in
// the version all the same. Said before someone signs, and to the agent that asks its person to.
export const STILL_HIDDEN = "This slate still hides some notes. They're part of what you sign."
/** For the slate as it would be signed now (attestations.list current): the sentence, or null. */
export const hiddenNotice = (current) => (current?.hidesNotes ? STILL_HIDDEN : null)

// What a record says when it was so for the person who signed. notesHidden: true or false on a record that knows, absent on an
// older one, which says nothing either way.
export const HIDDEN_FROM_SIGNER = 'Some notes were hidden from the person who signed when they signed.'
export const hiddenFromSigner = (attestation) => (attestation?.notesHidden === true ? HIDDEN_FROM_SIGNER : null)

// Questions people sent from their phones are left out of what is signed (server/attestations/canonical.mjs): the record
// says how many. Said before someone signs, and wherever the record is shown.
export const WITHOUT_QUESTIONS = 2
export const QUESTIONS_LEFT_OUT = "Questions people sent from their phones aren't part of the signed version."
const leftOutWords = (count) => (count === 1 ? "1 question somebody sent from their phone isn't part of the signed version." : `${count} questions people sent from their phones aren't part of the signed version.`)
/** For a record, or for the slate as it would be signed now (attestations.list current): the sentence, or null. */
export const questionsNotice = (version) => (version?.canonicalVersion !== WITHOUT_QUESTIONS ? null : version.leftOut?.questions > 0 ? leftOutWords(version.leftOut.questions) : QUESTIONS_LEFT_OUT)

/** "2 people", for a reader who is told how many changed the slate and not who. */
export const howManyPeople = (count) => (count === 1 ? '1 person' : `${count} people`)

// attestation.ownChange: whether the person who signed off also changed the slate, 'yes', 'no' or 'unconfirmed'
// (server/attestations/core.mjs changersSince). 'no' only where the save log leaves no doubt.
// About what is on the slate, not who may open or copy it; on a later sign-off, only since the one before it.
const OWN_CHANGE_WORDS = Object.freeze({
  yes: 'Yes. The person who signed off also changed what is on the slate',
  no: 'No. The person who signed off did not change what is on the slate',
  unconfirmed: 'Could not be confirmed. The save log cannot tell whether the person who signed off also changed what is on the slate',
})
export function ownChangeWords(attestation) {
  const words = OWN_CHANGE_WORDS[attestation?.ownChange]
  return words ? `${words}${attestation.seq === 1 ? '' : ' since its last sign-off'}.` : null
}
export const OWN_CHANGE_UNCONFIRMED_CHIP = 'Own change: could not be confirmed'
export const OWN_CHANGE_NO_CHIP = 'Own change: no'

// The reviewer's own statement, offered only where ownChange is 'unconfirmed'. The record keeps these words as theirs.
export const NO_CHANGES_FIRST = 'I made no changes to this slate.'
export const NO_CHANGES_SINCE_LAST = 'I made no changes since the last sign-off.'
export const noChangesStatement = (seq) => (seq === 1 ? NO_CHANGES_FIRST : NO_CHANGES_SINCE_LAST)
export const STATEMENT_NOTE = 'This is their own statement. Slatebox did not check it.'
export const STATEMENT_OFFER = 'The save log cannot tell whether you changed what is on this slate, so the record will say "could not be confirmed". You can add your own statement:'
export const STATEMENT_HELP = 'Optional. The record shows it as your statement, not as something Slatebox checked.'

// What the person who just signed off reads about a record that could not be confirmed; null for any other.
export function unconfirmedNotice(attestation) {
  if (attestation?.ownChange !== 'unconfirmed') return null
  return `The record says it could not be confirmed whether you changed what is on this slate.${attestation.statement ? ` It also holds your statement: "${attestation.statement}"` : ''}`
}

/**
 * Who saved since the last sign-off: { label, text } or null. A record with ownChange says so when others may be missing.
 * A reader outside the slate's team is told how many, never who (changedByCount: server/attestations/core.mjs shownRows).
 */
export function saversWords(attestation) {
  const names = (attestation?.changedBy || []).map((p) => (p.agent ? `${p.name}'s agent` : p.name))
  const count = attestation?.changedByCount
  const list = names.join(', ') || (count > 0 ? howManyPeople(count) : '')
  if (!list) return null
  if (!attestation.ownChange) return { label: 'Changed since the last sign-off by', text: list }
  const first = attestation.seq === 1
  if (attestation.ownChange === 'no') return { label: first ? 'Changed by' : 'Changed since the last sign-off by', text: list }
  return { label: first ? 'Saved by' : 'Saved since the last sign-off by', text: `${list}. Others may have made changes too.` }
}

// The lines of the evidence bundle's README; none for a record from before ownChange.
export function ownChangeLines(attestation) {
  if (!attestation?.ownChange) return []
  return [`Own change: ${ownChangeWords(attestation)}`,
    ...(attestation.statement ? [`Statement by the person who signed off: "${attestation.statement}" ${STATEMENT_NOTE}`] : [])]
}

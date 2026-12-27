// A roster-made student account deleted: whoever oversees the roster deletes one student now (service.mjs
// deleteStudent), or the 30-day sweep does (service.mjs sweep). The same steps as an account's own delete
// (methods/users.js), in the same order: their integrations, the files their slates show released and the slates'
// suggestions and snapshots with them, then everything kept for the account, their uploaded files queued for removal
// (upload-removal.js: a file someone else's slate still shows is kept), and last the account itself. The account goes
// last so that a run that stops part way is finished by the next one, which reads it again.
// Only a student's account is deleted: one the roster made as a student's, which carries classroom.student from the
// start (service.mjs accountOf, the only place that sets it). Anyone else's is kept, with everything in it.
// Of the messages, only the account's own rows go (their notifications and the lines they wrote): a slate's chat stays
// for the others, with what they and the agent wrote.
// Two of users.delete's steps have no part here: a student account buys nothing (methods/pro.js, methods/wallet.js), so
// there is no balance to refund and no Pro to end; and the roster's own activity log entry says who deleted it.
// Nor releaseHeldSlates: a student account never holds class slates for someone who left (roster/held-slates.mjs gives
// them only to the class's teacher, whoever oversees the roster, or the roster's holder account).
// The certificates and badges they earned go too (owner, 2026-12-23): erased (learn/certificates.mjs eraseLearner), their
// signed credentials revoked, and their check links then say the certificate no longer exists. A person whose roster row
// is their own Slatebox account, not one the roster made (service.mjs ownAccount, ACCOUNT_KEPT), is never deleted here, and
// keeps theirs. An account put back before its day 30 was never deleted, and keeps them too. (Linking Google or Microsoft
// sign-in to a class account does not make it the student's own: it is still deleted.) Anyone's own account deleted
// otherwise (methods/users.js) keeps its certificates, as before. The records of versions they signed off stay, which
// markTouchedBy marks as a student's first (student-marks.mjs), and so do their comments on other people's slates.
// docs/education/student-privacy.md names what stays: a change here changes that page too.
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

/** What a student whose account is being deleted reads when they try to sign in. */
export const DELETING_WORDS = 'Your school is deleting your Slatebox class account, so it can no longer be used to sign in.'

/** What deleteAccount throws when a part of the account is left (account-data/leftovers.mjs): the next try finishes it. */
export const PARTS_LEFT = 'parts_left'

/** → deleteAccount(userId): 'deleted', 'kept' (not a student's account) or 'gone' (there is no such account any more). */
export function createStudentRemoval({
  findUser, removeIntegrationsOfAccount, releaseUploadsOfSlates, removeSuggestionsOfSlates, deleteSlatesForGood, removeSnapshots, personGone,
  purgeTrashOf, removeMessages, removePersonalData, removeAccountRows, forgetGrowthOf, removeAttempts, removeUser,
  removeUploadsOfAccount, markTouchedBy, eraseCertificatesOf, partsLeft = async () => [], stopSignIn = async () => {},
}) {
  if (typeof eraseCertificatesOf !== 'function') throw new TypeError('createStudentRemoval needs eraseCertificatesOf.')
  // marked: the roster's daily run marked them already, with the others due that day (service.mjs sweepRows)
  // again: once more for an account deleted before (late-writes.mjs): what came to stand under its id since, and the account if it is there
  return async function deleteAccount(userId, { marked = false, again = false } = {}) {
    // every step below selects by this id, so it is one account's id or nothing runs
    if (typeof userId !== 'string' || !userId) throw new TypeError('deleteAccount needs the id of one account.')
    const user = await findUser(userId)
    // the account goes last (below), so with no account every other step is already done
    if (!user && !again) return 'gone'
    if (user && !isStudentAccount(user)) return 'kept'
    const owner = { userId }
    // first: what they touched of others' says so, with no name (student-marks.mjs); a failure stops the delete here,
    // with nothing of theirs gone and their sign-in as it was
    if (user && !marked) await markTouchedBy(userId)
    // then, before anything goes: the account signs in no more and its sessions end, however the delete started and
    // wherever it stops after this (the next try finishes it; a sync that lists them again lets them back, service.mjs)
    if (user) await stopSignIn(userId)
    // while their slates still exist, so their agents' suggestions are withdrawn
    await removeIntegrationsOfAccount(userId)
    await releaseUploadsOfSlates(owner)
    await removeSuggestionsOfSlates(owner)
    await deleteSlatesForGood(owner)
    await removeSnapshots(owner)
    await personGone(userId)
    await purgeTrashOf(userId)
    await removeMessages(owner)
    await removePersonalData(userId)
    await removeAccountRows(userId)
    await forgetGrowthOf(userId)
    await removeAttempts(owner)
    // while the account is there: a failure stops here, and the next run erases what is left
    await eraseCertificatesOf(userId)
    // a part a failed write left (account-data/leftovers.mjs): the account stays, so the next run finishes it
    if ((await partsLeft(userId)).length) throw Object.assign(new Error('Part of the account is left; the next run finishes it.'), { code: PARTS_LEFT })
    if (!user) return 'gone'
    // queued while the account can still be read (the removal looks from the day it was made); a failure here keeps the
    // account, so the next try queues them
    await removeUploadsOfAccount(user)
    await removeUser(userId)
    return 'deleted'
  }
}

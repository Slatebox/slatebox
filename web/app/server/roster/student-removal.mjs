// A roster-made student account deleted: whoever oversees the roster deletes one student now (service.mjs
// deleteStudent), or the 30-day sweep does (service.mjs sweep). The same steps as an account's own delete
// (methods/users.js), in the same order: their integrations, the files their slates show released and the slates'
// suggestions and snapshots with them, then everything kept for the account, the account itself, and last their
// uploaded files, queued for removal (upload-removal.js: a file someone else's slate still shows is kept).
// Of the messages, only the account's own rows go (their notifications and the lines they wrote): a slate's chat stays
// for the others, with what they and the agent wrote.
// Two of users.delete's steps have no part here: a student account buys nothing (methods/pro.js, methods/wallet.js), so
// there is no balance to refund and no Pro to end; and the roster's own activity log entry says who deleted it.
// Certificates they earned stay (learn/meteor.js): a certificate is a record its holder still checks.
export function createStudentRemoval({
  findUser, removeIntegrationsOfAccount, releaseUploadsOfSlates, removeSuggestionsOfSlates, deleteSlatesForGood, removeSnapshots, personGone,
  purgeTrashOf, removeMessages, removePersonalData, removeAccountRows, forgetGrowthOf, removeAttempts, removeUser,
  removeUploadsOfAccount,
}) {
  return async function deleteAccount(userId) {
    // read before it goes: the upload removal looks from the day the account was made
    const user = await findUser(userId)
    const owner = { userId }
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
    await removeUser(userId)
    if (user) await removeUploadsOfAccount(user)
  }
}

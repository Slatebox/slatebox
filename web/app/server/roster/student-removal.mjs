// A roster-made student account deleted: whoever oversees the roster deletes one student now (service.mjs
// deleteStudent), or the 30-day sweep does (service.mjs sweep). The same steps as an account's own delete
// (methods/users.js), in the same order: the files their slates show are released and the slates' suggestions and
// snapshots go with them, then everything kept for the account, the account itself, and last their uploaded files,
// queued for removal (upload-removal.js: a file someone else's slate still shows is kept).
// Certificates they earned stay (learn/meteor.js): a certificate is a record its holder still checks.
export function createStudentRemoval({
  findUser, releaseUploadsOfSlates, removeSuggestionsOfSlates, deleteSlatesForGood, removeSnapshots, personGone,
  purgeTrashOf, removePersonalData, removeAccountRows, removeAttempts, removeUser, removeUploadsOfAccount,
}) {
  return async function deleteAccount(userId) {
    // read before it goes: the upload removal looks from the day the account was made
    const user = await findUser(userId)
    const owner = { userId }
    await releaseUploadsOfSlates(owner)
    await removeSuggestionsOfSlates(owner)
    await deleteSlatesForGood(owner)
    await removeSnapshots(owner)
    await personGone(userId)
    await purgeTrashOf(userId)
    await removePersonalData(userId)
    await removeAccountRows(userId)
    await removeAttempts(owner)
    await removeUser(userId)
    if (user) await removeUploadsOfAccount(user)
  }
}

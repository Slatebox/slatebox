// A guest who signs up in place keeps their account id (users.identify, a passkey, a checkout's email): what they did
// in courses as the guest is already under that id, and is now marked the member's (learn.claimGuest with the same
// id: their enrollments, answers, place, progress and attempts), so My learning, Continue and the certificates read it
// as theirs. A guest who signs in to another account is handed over instead (users.handOverGuest). Never blocks the
// sign-up: the learn side is loaded when called and a failure is only logged.
export function adoptGuestLearning(userId) {
  if (!userId) return
  import('./meteor')
    .then(({ learn }) => learn.claimGuest(userId, userId))
    .catch((error) => console.error('[learn] keep a signed-up guest\'s courses', error?.message)) // eslint-disable-line no-console
}

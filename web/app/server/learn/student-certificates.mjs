import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

// The certificates that go with an account, on every path that deletes one (owner, 2026-12-23): a school's student
// account takes every certificate it earned; any other account takes the certificates moved to it from a class account
// (learn/certificate-move.mjs) and keeps the ones it earned itself, as before. The paths: a school's roster
// (roster/student-removal.mjs, eraseCertificatesOf), users.delete, a member removed in Team settings
// (methods/team-member-slates.js) and an empty account a provider made (social-signin/connect.js). Called
// while the account is still there: a failure stops the deletion, and the next try erases what is left
// (learn/certificates.mjs eraseLearner, eraseMovedTo).
// learn/meteor.js says how to erase when it loads (as removal-hooks.mjs is told), so the methods never import it.
const erase = { with: null }

/** learn/meteor.js: (userId, { student }) => erases a student's certificates, or the ones moved to another account. */
export function setCertificateEraser(fn) {
  erase.with = typeof fn === 'function' ? fn : null
}

/** Before an account goes: a student's certificates, or the ones moved to this account. */
export async function eraseCertificatesWithAccount(user) {
  const { _id: userId } = user || {}
  if (!userId) return
  // never deleted with the certificates left behind: without the eraser, the deletion stops here
  if (!erase.with) throw new Error('The certificates of this account cannot be erased yet. Nothing was deleted.')
  await erase.with(userId, { student: isStudentAccount(user) })
}

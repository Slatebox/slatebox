// Who is signed in here, for a person to recognize: used where a sign-in card asks before it changes the account.
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { namePart, shownName } from '../../api/common/person-name.mjs'

/** A student reads their first name, as on their card, never the made-up username of a school-made account. */
export function signedInName(user) {
  if (isStudentAccount(user)) return namePart(user?.profile?.firstName) || 'your account'
  return shownName(user) || namePart(user?.username) || namePart(user?.emails?.[0]?.address) || 'your account'
}

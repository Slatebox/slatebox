// Who is signed in here, for a person to recognize: used where a sign-in card asks before it changes the account.
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { namePart, shownName } from '../../api/common/person-name.mjs'

/** A student reads their first name, as on their card; nobody the made-up username of a school-made account (class-…). */
export function signedInName(user) {
  if (isStudentAccount(user)) return namePart(user?.profile?.firstName) || 'your account'
  const username = namePart(user?.username)
  return shownName(user) || (username.startsWith('class-') ? '' : username) || namePart(user?.emails?.[0]?.address) || 'your account'
}

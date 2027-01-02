// Who keeps an account's name, when the person does not: a school's class list (every sync writes a student's name again,
// roster/service.mjs updateStudentAccount) or a company's directory (every SCIM update does, scim/service.mjs) for as long
// as the team lets it write (a token that is not revoked) and the person is in that team: a directory reaches nobody who
// left it. A company or social sign-in alone gives a name once, when the account is made, so that person changes it themselves.
import { CLASS_ACCOUNT_FIELDS, classAccount } from '../roster/class-account.mjs'
import { MEMBERSHIP_FIELDS, isMemberOf } from '../teams/memberships.mjs'

export const KEPT_NAME_FIELDS = Object.freeze({ ...CLASS_ACCOUNT_FIELDS, ...MEMBERSHIP_FIELDS, 'scim.orgId': 1 })

/** 'school', 'company', or null for a name the person changes themselves. directoryOn(orgId) → whether that team's directory still writes. */
export async function nameKeptBy(user, directoryOn) {
  if (classAccount(user)) return 'school'
  const team = user?.scim?.orgId
  return team && isMemberOf(user, team) && await directoryOn(team) ? 'company' : null
}

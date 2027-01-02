// Who keeps an account's name, when the person does not: a school's class list (every sync writes a student's name again,
// roster/service.mjs updateStudentAccount) or a company's directory (every SCIM update does, scim/service.mjs) for as long
// as that directory reaches them: they are in its team, and it may write there (scim/meteor.js directoryReaches). A person in
// two teams can have a directory in each; either one keeps the name, whichever wrote first. A company or social sign-in alone gives a name once, when the account is made, so that person changes it themselves.
import { CLASS_ACCOUNT_FIELDS, classAccount } from '../roster/class-account.mjs'
import { MEMBERSHIP_FIELDS, membershipsOf } from '../teams/memberships.mjs'

export const KEPT_NAME_FIELDS = Object.freeze({ ...CLASS_ACCOUNT_FIELDS, ...MEMBERSHIP_FIELDS, 'scim.orgId': 1, 'emails.address': 1 })

/** 'school', 'company', or null for a name the person changes themselves. reaches(orgId, user) → whether that team's directory still writes this person. */
export async function nameKeptBy(user, reaches) {
  if (classAccount(user)) return 'school'
  if (!user?.scim) return null
  const answers = await Promise.all(membershipsOf(user).map(({ orgId }) => reaches(orgId, user)))
  return answers.includes(true) ? 'company' : null
}

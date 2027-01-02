// What Profile says about removing an account that is in a team: whom this person has to ask, by what their own account
// says (never a claim read later: an unanswered question once told everyone they were the team's admin).
import { isStudentAccount } from '../../../api/common/classroom.mjs'

// canLeave: this person can leave the team by themselves, on the team page.
export function accountRemovalWords(user, { canLeave = false } = {}) {
  if (isStudentAccount(user)) return 'Your teacher looks after this account. If you want it removed, ask them.'
  if (user?.isOrgOwner === true) return 'To remove your account: you own this team, so delete it in Team settings first (your account stays), then delete your account here.'
  if (canLeave) return 'To remove your account, first leave the team on the team page, then delete your account here.'
  return 'To remove your account, ask the owner of your team to remove you from the team, then delete your account here.'
}

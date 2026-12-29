// For whom words that went under a teammate's save are kept, and who is shown them (core.mjs keepFor, wordsOf): a member of the
// slate's team with an account of their own. Never a guest, with or without an account, never a student, and never on a class slate.
// Whether they may still edit the slate is asked as they look. No Meteor.
import { inSlateTeam } from '../common/slate-people.mjs'

/** findUser(id): the person's row; classSlates: class-slates.mjs. */
export const wordsFor = ({ findUser, classSlates }) => async (userId, slate) => {
  const user = userId && await findUser(userId)
  return Boolean(user && user.isAnonymous !== true && user.isDisabled !== true && inSlateTeam(user, slate) && !(await classSlates.onClassSlate(slate)))
}

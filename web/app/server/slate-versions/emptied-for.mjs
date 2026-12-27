// Who sees that a slate was kept before a save took its notes away (emptied.mjs), of those who may see its versions: never a
// student, not even on a slate of their own. It is their teacher's (core.mjs). No Meteor.
import { isStudentAccount, isStudentAnywhere } from '../../imports/api/common/classroom.mjs'

/** findUser(id): the person's row; classSlates: classroom/class-slates.mjs. → (userId, slate). What cannot be told is a no. */
export const emptiedFor = ({ findUser, classSlates, onError = () => {} }) => async (userId, slate) => {
  try {
    const user = userId && await findUser(userId)
    // (somebody in a class with an account of their own is a student on the class's slates only)
    return Boolean(user) && !isStudentAccount(user) && !(isStudentAnywhere(user) && await classSlates.onClassSlate(slate))
  } catch (error) { onError(error, slate?._id); return false }
}

// Who sees that a slate was kept before a save took its notes away (emptied.mjs), of those who may see its versions: never a
// student, not even on a slate of their own. It is their teacher's (core.mjs). A student's own slate outside a class has none who
// could see it: nothing is kept there. No Meteor.
import { isStudentAccount, isStudentAnywhere } from '../../imports/api/common/classroom.mjs'

// (somebody in a class with an account of their own is a student on the class's slates only)
const student = async (user, slate, classSlates) => isStudentAccount(user) || (isStudentAnywhere(user) && await classSlates.onClassSlate(slate))

/** findUser(id): the person's row; classSlates: classroom/class-slates.mjs. → (userId, slate). What cannot be told is a no. */
export const emptiedFor = ({ findUser, classSlates, onError = () => {} }) => async (userId, slate) => {
  try {
    const user = userId && await findUser(userId)
    return Boolean(user) && !await student(user, slate, classSlates)
  } catch (error) { onError(error, slate?._id); return false }
}

/** The same two. → (slate): whether anybody may see such a version of it: its owner, or the teacher of the class it is in. */
export const emptiedSeen = ({ findUser, classSlates }) => async (slate) => {
  const owner = slate.userId && await findUser(slate.userId)
  return !owner || !await student(owner, slate, classSlates) || Boolean(slate.projectId && await classSlates.inClass(slate))
}

// Whether an account is a student's, alone: the side menu and the slates kept on this device ask it in every page's first
// load. What a student may do, and its words: classroom.mjs, which exports this too.

/** Whether the account is a student account (classroom mode). */
export const isStudentAccount = (user) => user?.classroom?.student === true

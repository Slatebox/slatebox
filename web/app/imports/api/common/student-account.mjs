// Whether an account is a student's, alone: the side menu and the slates kept on this device ask it in every page's first
// load, and the pages the enterprise code fills say why there is nothing to do. What else a student may do, and its words: classroom.mjs.

/** Whether the account is a student account (classroom mode). */
export const isStudentAccount = (user) => user?.classroom?.student === true

/** Why a student account has no app or agent outside Slatebox (classroom.mjs STUDENT_LOCKS.mcp). */
export const STUDENT_NO_APPS = 'Student accounts cannot connect agents or apps.'

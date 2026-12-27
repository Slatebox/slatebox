/** The note a quiz's question is written on as it is presented (asked-boards.mjs), in the scope of the question's own board: b1002:question-q2. */
export const questionNoteId = (scope, qid) => `${scope}:question-${qid}`
export const isQuestionNote = (id) => /^b\d+:question-/.test(String(id))

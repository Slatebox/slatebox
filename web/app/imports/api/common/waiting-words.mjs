/** Notes a board still hides (waiting-notes.mjs), in the words of an answer ([] when there are none). */
export const waitingWords = (waiting) =>
  waiting ? [waiting === 1 ? '1 note stays hidden until its board is answered' : `${waiting} notes stay hidden until their board is answered`] : []

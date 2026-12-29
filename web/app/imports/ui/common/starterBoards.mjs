// The boards a person with no slates yet is offered on My slates (components/StarterBoards.jsx): built-in library
// boards, each with its picture in public/library. The link is the library's own "Open a copy" (galleryCopy.mjs
// readCopyRequest), so the slate is made as every library copy is.
export const STARTER_BOARDS = Object.freeze([
  { id: 'team-board', name: 'Team board', line: 'See who is doing what, from to do to done.' },
  { id: 'launch-plan', name: 'Launch plan', line: 'Put the tasks on dates and see what a slip moves.' },
  { id: 'retro', name: 'Retro', line: 'Look back together and agree what to try next.' },
  { id: 'now-next-later', name: 'Now / Next / Later', line: 'Sort the work by what comes first.' },
].map(Object.freeze))

export const STARTER_WORDS = 'Open one of these boards to make it your own, or start from what you need.'
export const starterPath = (board) => `/library/${board.id}?copy=1`

/** Nothing to search, select or filter: the list tools wait for the first slates. Words or tags chosen keep them (`filtered`). */
export const listIsBare = ({ type, signedIn, answer, filtered = false, courseSlates = 0 }) =>
  Boolean(type === 'mine' && signedIn && answer?.ok && answer.total === 0 && !filtered && !courseSlates)

/** A slate with nothing on it: no note and no board (its card shows a drawn picture instead of an empty box). */
export const isBlankSlate = (slate) => !slate?.nodes?.length && !slate?.creative?.model && !Object.values(slate?.boards ?? {}).some(Boolean)

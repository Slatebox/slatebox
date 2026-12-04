// The slate a presentation's drill step opens (course-slate A8: presentationDrill.mjs, liveDeckStack.mjs), as the
// player draws it: the same cut-down copy a published deck plays on (playerSlateCopy: each note's place, words and
// look, the lines and the background, nothing else). Only for someone who may read that slate (the canvas's own rule,
// canReadSlate); a slate that is missing and one this person may not read are refused alike. No Meteor.
//   deps  { findSlate(shareId) → slate doc | null, canRead(userId, slate) → boolean }
import { playerSlateCopy } from './presentationDeck.mjs'

const SHARE_ID = /^[A-Za-z0-9_-]{1,64}$/
const refuse = (code, message) => Object.assign(new Error(message), { code })

/** → { shareId, slateJSON } (slateJSON: a JSON string, as a published deck's). */
export async function readStepSlate(deps, { userId = null, shareId } = {}) {
  if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw refuse('invalid', 'That is not a slate address.')
  const slate = await deps.findSlate(shareId)
  if (!slate || !(await deps.canRead(userId, slate))) throw refuse('not_found', 'That slate is not open to you.')
  const slateJSON = playerSlateCopy(slate)
  if (!slateJSON) throw refuse('not_found', 'That slate is not open to you.')
  return { shareId, slateJSON }
}

// The one press behind "a board of my open PRs", in every chat on a slate (chat-intents/tool-board.mjs): the server makes
// the board and fills it, and this page draws it in place and says beside it where its cards come from (Canvas.jsx).
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'

export const BOARD_SOURCES = 'slatebox:board-sources'
/** Tells the page what its boards from a tool are now. */
export const showSources = (detail) => window.dispatchEvent(new CustomEvent(BOARD_SOURCES, { detail }))
export async function askToolBoard({ shareId, message }) {
  const { reply, sources, named } = await Meteor.callAsync(CONSTANTS.methods.boardSource.make, { shareId, message })
  if (sources) showSources({ shareId, sources, named })
  return reply
}

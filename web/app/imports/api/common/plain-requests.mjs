// The requests about a slate that are read as they stand, with no drafting: its lines, then a note's border or shadow.
import { lineRequest } from './line-requests.mjs'
import { lookRequest } from './look-requests.mjs'

/** `{ plan }`, `{ problem }`, or null when the message is neither. */
export const plainRequest = (board, message, selection = null) =>
  lineRequest(board, message, selection) ?? lookRequest(board, message, selection)

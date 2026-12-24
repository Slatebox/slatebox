import { designHere } from './flag.mjs'

/**
 * The design (["flyer"]) the start conversation's agent settled for this message, or null: the message is the drawing its
 * plan asked for (server/start/talk-build.mjs keeps both on the slate), so Ask Slatebox draws it whatever its words are
 * about. A message a person writes is never one, and none is while designs are off. Read by the page and the server.
 */
export default function settledDesign(board, message) {
  if (!designHere()) return null
  const talk = board?.options?.startTalk
  return talk?.design?.length && talk.drawBrief === String(message ?? '').trim() ? talk.design : null
}

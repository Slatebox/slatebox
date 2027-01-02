// How much of a talk goes along with a message to Slatebox's agent: the one rule for both conversations (a plain slate's and a
// board's) and for the server methods that take it. By size, not by count: a flyer told in ten short messages is told whole.
import { ON_THE_SLATE } from './chat-words.mjs'
import { PAST_CLAIM } from './preview-words.mjs'
import { ALLOW, MAYBE_PRIVATE, WISH } from './design/held-words.mjs'
import { MESSAGE_MAX, fitsWords, lengthOf } from './words-limit.mjs'

/** Turns kept and shown on this device, and the newest ones that always go along. */
export const TALK_KEPT = 40
export const TALK_SENT = 6
/** Characters of a talk that go along at most: what the six longest turns came to before. */
export const TALK_ROOM = 49000
/** What the agent is told when something stayed behind: what was too long, and what was finished before (`cut` of the first turn). */
export const LEFT_OUT = 'The beginning of this conversation was too long to send and is not here. If the request needs something that may have been said there (a date, a place, a price, a name), ask for it in your answer, and never guess it.'
export const LEFT_DONE = 'Earlier parts of this conversation, about things that are finished and on the slate, are not here. Only when the request builds on them, look for what it needs on the slate, and ask for what is not there.'
/** The line for what a page left out, or null. */
export const leftOutLine = (turns) => ({ long: LEFT_OUT, done: LEFT_DONE })[turns?.[0]?.cut] ?? null
const REPLY_MAX = 4000, REPLY_EARLIER = 600, REPLY_SHORT = 120

const QUOTED = /“[^”]*”|"[^"]*"/g
/** Whether an answer of the agent's asks something. A name with a question mark in it does not. */
export const asksBack = (reply) => String(reply ?? '').replace(QUOTED, '').includes('?')
/** Whether a turn ended with something on the slate, by its own words (chat-words.mjs keptReply, landed or kept): what was asked there is done. */
export const isDone = ({ reply } = {}) => typeof reply === 'string' && !asksBack(reply) && (PAST_CLAIM.test(reply) || /^Done\. /.test(reply) || Object.values(ON_THE_SLATE).some((end) => reply.endsWith(end)) || /\bIt’s on your slate now\./.test(reply))

const sizeOf = (turns) => turns.reduce((sum, { message, reply }) => sum + lengthOf(message) + lengthOf(reply), 0)
const short = (text, most) => (text.length > most ? `${text.slice(0, most - 1).trimEnd()}…` : text)

// ("do not print my number" holds for the whole talk, also when the turn that says it stays behind: the wish goes along alone, with the
// numbers and addresses it may mean, which design/held-back.mjs reads)
const WISH_ROOM = 1500, FIGURES = /@|\d(?:[\s().\-/]{0,3}\d){5}/, wishes = (text) => WISH.test(text) || MAYBE_PRIVATE.test(text)
function wishesOf(turns) {
  if (!turns.some(({ message }) => wishes(message))) return null
  const said = turns.flatMap(({ message }) => String(message).match(/(?:[^.!?;,\n]|[.,](?=\S))+(?:[.!?;,\n]+\s*|$)/gu) ?? []).filter((one, i, all) => one.length < 300 && (wishes(one) || (i > 0 && MAYBE_PRIVATE.test(all[i - 1]) && /\d/.test(one)) || ALLOW.test(one) || FIGURES.test(one))).map((one) => one.trim().replace(/[,;]$/, '.'))
  while (said.join(' ').length > WISH_ROOM) said.shift()
  return said.some(wishes) ? { message: said.join(' '), reply: 'I keep that in mind.' } : null
}

/**
 * The turns ({ message, reply, files? }, oldest first) that go along: everything since the last finished piece, and never fewer than
 * the six newest. A wish from before that piece is done, so it is not brought up again, and the agent is told that there was more (`cut: 'done'`). When they are too long, the agent's earlier
 * answers are shortened first, then the oldest turns stay behind whole: a person's words are never cut. The first turn then says so
 * (`cut: 'long'`), and the agent is told (exec-chat.mjs). lost: the device itself no longer holds the beginning.
 */
export function talkSent(talk, { lost = false, room = TALK_ROOM } = {}) {
  const turns = talk.slice(-TALK_KEPT), missing = lost || talk.length > turns.length
  const from = Math.max(0, Math.min(turns.length - TALK_SENT, turns.findLastIndex(isDone) + 1))
  let sent = turns.slice(from).map((turn, i, all) => ({ ...turn, reply: short(turn.reply, i < all.length - 2 ? REPLY_EARLIER : REPLY_MAX) }))
  for (let i = 0; i < sent.length - 1 && sizeOf(sent) > room; i += 1) sent[i] = { ...sent[i], reply: short(sent[i].reply, REPLY_SHORT) }
  const whole = sent.length
  while (sent.length > 1 && sizeOf(sent) > room) sent = sent.slice(1)
  const cut = sent.length < whole || (missing && from === 0) ? 'long' : from > 0 ? 'done' : null
  const wishes = cut && wishesOf(turns.slice(0, turns.length - sent.length))
  if (wishes && sent.length < TALK_KEPT && (sent.length < TALK_SENT || sizeOf([wishes, ...sent]) <= room)) sent = [wishes, ...sent]
  if (sent.length && cut) sent = [{ ...sent[0], cut }, ...sent.slice(1)]
  return sent
}

/** Whether what a page sent is a talk a method takes: up to six turns of any length, or more that keep to the room. */
export const isTalk = (turns) => Array.isArray(turns) && turns.length <= TALK_KEPT &&
  turns.every((turn) => turn && fitsWords(turn.message, MESSAGE_MAX) && typeof turn.reply === 'string' && turn.reply.length <= REPLY_MAX) &&
  (turns.length <= TALK_SENT || sizeOf(turns) <= TALK_ROOM)

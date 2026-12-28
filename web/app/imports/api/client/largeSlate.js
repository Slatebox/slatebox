// Opening a slate that may be large, on this page's own connection (startWait.js, start-wait.mjs): the canvas's own.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../common/constants'
import { DATA_MS, methodWait, STEP_MS } from '../common/start-wait.mjs'

/**
 * Whether a connection that is up answers now: one ping, and its pong. What the server sends arrives in order, so a pong
 * that comes while a large answer is on its way comes after it; one that comes first says no answer is on its way. The
 * server may still be working on it: it answers a ping meanwhile.
 */
export function answersNow(stream, send, { waitMs = STEP_MS, id = Math.random().toString(36).slice(2), setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  return new Promise((resolve) => {
    let over = false
    const done = (answer) => { if (over) return; over = true; clearTimer(timer); resolve(answer) } // eslint-disable-line no-use-before-define
    const timer = setTimer(() => done(false), waitMs)
    // (Meteor's stream has no way to stop listening: this one does nothing once it is done)
    stream.on('message', (raw) => { if (!over && String(raw).length < 200 && String(raw).includes('"pong"') && String(raw).includes(id)) done(true) })
    send({ msg: 'ping', id })
  })
}

/**
 * Whether `method` was asked for, is not answered, and nothing is on its way: the connection answers a question put after
 * it. The server may still be working on it, or its answer was lost: those look the same from here. A connection that
 * answers nothing is Meteor's to drop and make again (its heartbeat, about 32 s): everything unanswered is asked again then.
 */
export async function askedInVain(method = CONSTANTS.methods.slates.open) {
  const { connection } = Meteor
  /* eslint-disable no-underscore-dangle */
  if (!Meteor.status().connected || !connection?._stream) return false
  const waiting = () => ['queued', 'sent'].includes(methodWait(connection._outstandingMethodBlocks, method).state)
  return waiting() && await answersNow(connection._stream, (message) => connection._send(message)) && waiting()
  /* eslint-enable no-underscore-dangle */
}
/**
 * The limits of opening a slate this page did not make. Not here after 15 s with nothing on its way: asked for once more on
 * the same connection, and whichever answer comes first opens it (the server takes them in turn, so one still working on
 * the first is not made slower). Not here after 45 s: Try again shows, and nothing is started over by itself: the server
 * may still be on it.
 */
export const LARGE_SLATE = Object.freeze({
  limitMs: STEP_MS, stallMs: DATA_MS - STEP_MS,
  recover: async (run) => (await askedInVain() ? { done: true, value: await run() } : null),
})

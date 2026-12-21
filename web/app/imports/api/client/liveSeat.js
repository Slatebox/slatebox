// What this person may do in the open slate's live room, told by the server the moment it changes
// (collaborators.seat, server/methods/collaborators.js): 'write', 'read' or 'none' ('new': the slate
// is not saved yet). A dropped connection
// says nothing: the last answer stands until the server gives another.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import CONSTANTS from '../common/constants'

const LiveSeats = new Mongo.Collection('liveSeats')

/** onRole(role) now and at every change. Returns a function that stops. */
export function followSeat(asked, onRole) {
  let last = null
  const heard = ({ role }) => { if (role && role !== last) { last = role; onRole(role) } }
  const watch = LiveSeats.find({ _id: asked.shareId }).observe({ added: heard, changed: heard })
  const subscription = Meteor.subscribe(CONSTANTS.publications.collaborators.seat, asked)
  return () => { watch.stop(); subscription.stop() }
}

const CARRY_MS = 3000
/**
 * The connection that holds token `from` carries on with `to`: said to the relay by this page when the app server cannot.
 * Resolves when the relay has answered, or after a few seconds whatever it says; a connection that was not carried on is
 * opened again by the canvas.
 */
export function carryOn({ wsUrl, room, from, to, Socket = globalThis.WebSocket, waitMs = CARRY_MS }) {
  return new Promise((resolve) => {
    let socket
    let timer = null
    const done = () => { clearTimeout(timer); try { socket?.close() } catch { /* closed */ } resolve() }
    try {
      socket = new Socket(`${String(wsUrl).replace(/\/+$/, '')}/${encodeURIComponent(room)}?token=${encodeURIComponent(to)}&carry=${encodeURIComponent(from)}`)
      timer = setTimeout(done, waitMs)
      socket.onclose = done
      socket.onerror = done
      // (a relay that does not know the question opens the room instead)
      socket.onmessage = done
    } catch { done() }
  })
}

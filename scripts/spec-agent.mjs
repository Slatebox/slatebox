// A stand-in for the agent in browser specs: named methods are answered here instead of by the server, everything else goes
// through as it is. Nothing is asked of a model, so what a talk looks like while it asks, fails or is refused can be walked.
import { ddp } from './spec-lost-answer.mjs'

/** An answer that never comes: the page keeps waiting. */
export const HELD = Symbol('held')
/** A refusal as the server sends it (Meteor.Error). */
export const refuse = (error, reason, details) => ({ refused: { isClientSafe: true, error, reason, details, message: `${reason} [${error}]`, errorType: 'Meteor.Error' } })

/**
 * `answers`: { '<method>': (...params) => result | refuse(...) | HELD | undefined (let the server answer) }; may be changed
 * while the page runs. → { asked: [{ method, params }] }
 */
export async function standIn(page, answers) {
  const seen = { asked: [] }
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    if (!/sockjs/.test(socket.url())) return
    const say = (message) => socket.send(`a${JSON.stringify([JSON.stringify(message)])}`)
    socket.onMessage((frame) => {
      const messages = ddp(frame)
      const rest = messages.filter((message) => {
        if (message.msg !== 'method') return true
        if (answers[message.method]) seen.asked.push({ method: message.method, params: message.params })
        const out = answers[message.method]?.(...(message.params ?? []))
        if (out === undefined) return true
        if (out === HELD) return false
        Promise.resolve(out).then((value) => {
          if (value === HELD) return
          say(value?.refused ? { msg: 'result', id: message.id, error: value.refused } : { msg: 'result', id: message.id, result: value })
          say({ msg: 'updated', methods: [message.id] })
        })
        return false
      })
      if (rest.length === messages.length) server.send(frame)
      else if (rest.length) server.send(JSON.stringify(rest.map((message) => JSON.stringify(message))))
    })
    server.onMessage((frame) => socket.send(frame))
  })
  return seen
}

// Hold a sign-in ANSWER and let it through on command — for the proofs where the login really reaches the server
// but its answer comes back late (a scan given up before the answer lands). Built on routeWebSocket like
// spec-lost-answer.mjs: connect to the real server and pass every frame both ways, except keep ONE chosen card/name
// login result from reaching the page until release(). It holds only a FRESH sign-in (methodArguments[0].slateboxClass
// — a card or a name), never Meteor's resume login, so a reconnect's resume is not blocked. It counts those fresh
// logins and the sockets opened, so a proof can check that nothing further was sent and that a reconnect really made a
// new socket. It holds on WHICHEVER socket carries the chosen fresh login's answer and releases on that same socket, so
// a second login that rides a reconnect's new socket (the first answer was refused, the socket was replaced) is still held.

// SockJS frames: the page sends ["<ddp>", …], the server a["<ddp>", …].
const parse = (frame) => {
  const text = String(frame)
  if (text[0] !== 'a' && text[0] !== '[') return []
  try { return JSON.parse(text[0] === 'a' ? text.slice(1) : text).map((each) => JSON.parse(each)) } catch { return [] }
}

const isFreshLogin = (m) => m.msg === 'method' && m.method === 'login'
  && Array.isArray(m.params) && m.params[0] && typeof m.params[0] === 'object' && 'slateboxClass' in m.params[0]

/**
 * Hold the (skip+1)-th fresh (card/name) login answer, on whichever socket carries it, until release().
 * Returns { logins(), sockets(), caught(), release(), rearm() }.
 */
export async function holdLogin(page, { skip = 0 } = {}) {
  const state = { sockets: 0, logins: 0, matched: 0, caught: false, held: null, heldId: null, send: null }
  await page.routeWebSocket(/\/(sockjs|websocket)/, (socket) => {
    const server = socket.connectToServer()
    if (!/sockjs/.test(socket.url())) return
    state.sockets += 1
    const mySend = (f) => socket.send(f) // the page-bound side of THIS socket
    const fresh = new Set() // ids of fresh (card/name) logins on this socket, so we hold only their result, not a resume's
    socket.onMessage((frame) => {
      for (const m of parse(frame)) if (isFreshLogin(m)) { fresh.add(m.id); state.logins += 1 }
      server.send(frame)
    })
    server.onMessage((frame) => {
      if (!state.caught) {
        for (const m of parse(frame)) {
          if (m.msg === 'result' && fresh.has(m.id)) {
            state.matched += 1
            if (state.matched > skip) { state.caught = true; state.held = frame; state.heldId = m.id; state.send = mySend; return } // keep back, release on this socket
          }
        }
      }
      mySend(frame)
    })
  })
  return {
    logins: () => state.logins,
    sockets: () => state.sockets,
    caught: () => state.caught,
    // release() lets the held answer through as-is. release({ error, reason }) rewrites its result into a DDP error
    // first (e.g. the server refuses a replayed login: "Someone already joined with that name") — same id, same socket.
    release: (asError) => {
      if (state.held == null || !state.send) return
      let frame = state.held
      state.held = null
      if (asError) {
        const text = String(frame)
        const env = text[0] === 'a' // SockJS data frame a["<ddp>",…]; otherwise a bare ["<ddp>",…]
        const msgs = JSON.parse(env ? text.slice(1) : text).map((each) => JSON.parse(each))
        for (const m of msgs) if (m.msg === 'result' && m.id === state.heldId) { delete m.result; m.error = asError }
        frame = (env ? 'a' : '') + JSON.stringify(msgs.map((m) => JSON.stringify(m)))
      }
      state.send(frame)
    },
    rearm: () => { state.caught = false }, // after a release, hold the NEXT fresh login answer too
  }
}

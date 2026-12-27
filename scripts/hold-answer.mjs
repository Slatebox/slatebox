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
 * Hold the (skip+1)-th fresh (card/name) login answer, on whichever socket carries it, until release(). With
 * { hold: false } it holds nothing — it just owns the route, counts logins/sockets, and can drop() them — which is
 * what the offline proofs (K, P1) need: the holder's own route, without an answer in flight.
 * Returns { logins(), sockets(), caught(), release(), rearm(), drop(), undrop() }.
 */
export async function holdLogin(page, { skip = 0, hold = true } = {}) {
  const state = { sockets: 0, logins: 0, matched: 0, caught: false, held: null, heldId: null, send: null }
  const live = new Set() // open page-side sockets, so drop() can close them like a tablet losing Wi-Fi
  let down = false // a cut line: refuse new sockets (close at once) until undrop()
  await page.routeWebSocket(/\/(sockjs|websocket)/, (socket) => {
    if (!/sockjs/.test(socket.url())) { socket.connectToServer(); return }
    if (down) { socket.close({ code: 3001 }); return } // the line is cut: a new socket is refused
    const server = socket.connectToServer()
    state.sockets += 1
    live.add(socket)
    const mySend = (f) => socket.send(f) // the page-bound side of THIS socket
    const fresh = new Set() // ids of fresh (card/name) logins on this socket, so we hold only their result, not a resume's
    socket.onMessage((frame) => {
      for (const m of parse(frame)) if (isFreshLogin(m)) { fresh.add(m.id); state.logins += 1 }
      server.send(frame)
    })
    server.onMessage((frame) => {
      if (hold && !state.caught) {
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
    // A real network cut: close the open page-side sockets (code 3001) and refuse new ones until undrop() — the way a
    // tablet losing Wi-Fi behaves. (route-abort only blocks new HTTP; ctx.setOffline leaves an open SockJS socket alone.)
    drop: () => { down = true; for (const s of live) { try { s.close({ code: 3001 }) } catch { /* already gone */ } } live.clear() },
    undrop: () => { down = false },
  }
}

// A test clock for the held-answer proofs. It parks ONLY ClassJoin's card deadline — a setTimeout of CARD_WINDOW_MS
// (120000) minus the few ms since the scan, i.e. 110000 < delay <= 120000 — and fires it on command with pass().
// Everything else is left real: Date.now, DDP's heartbeats, AND socket-stream-client's own 100s heartbeat watchdog
// (HEARTBEAT_TIMEOUT = 100000). That last one is why the window is this narrow: an earlier version parked every timer
// >= 60s, which swept up the 100s watchdog too, so pass() fired it alongside the deadline, it called _lostConnection(),
// the socket really closed, and the status went to "waiting" — the socket genuinely lost, not a Meteor quirk. Parking
// the deadline alone keeps the socket "connected" while the answer is held, which is the whole point of the proof.
// The deadline's giveUp sets scan.givenUp, and ClassJoin's expiredFor and its late-answer refusal key on givenUp (not
// on Date.now), so firing that one timer is all that is needed. pass() fires exactly one parked timer and throws with
// the list of delays if it finds more or none. (The separate "Date.now ran on" path — a sleeping tablet, or the switch
// button after the window — stays on page.clock, where moving Date.now is the point.) Install BEFORE goto.
// Returns { pass() }.
export async function installTestClock(page) {
  await page.addInitScript(() => {
    const realSet = window.setTimeout.bind(window)
    const realClear = window.clearTimeout.bind(window)
    const parked = new Map() // numeric id -> { fn, delay }
    window.setTimeout = (fn, delay, ...args) => {
      if (typeof delay === 'number' && delay > 110000 && delay <= 120000) {
        const id = realSet(() => {}, 2147483647) // a real numeric id, parked far ahead so it never fires on its own
        parked.set(id, { fn: () => fn(...args), delay })
        return id
      }
      return realSet(fn, delay, ...args)
    }
    window.clearTimeout = (id) => { parked.delete(id); return realClear(id) }
    window.__fireLong = () => {
      const delays = [...parked.values()].map((t) => t.delay)
      let n = 0
      for (const [id, t] of [...parked]) { parked.delete(id); realClear(id); n += 1; try { t.fn() } catch { /* a parked timer's own error is the app's, not ours */ } }
      return { fired: n, delays }
    }
  })
  return { pass: async () => {
    const result = await page.evaluate(() => window.__fireLong())
    if (result.fired !== 1) throw new Error(`installTestClock.pass(): expected exactly one parked timer (the app's card deadline), fired ${result.fired}; delays=${JSON.stringify(result.delays)}`)
    return result
  } }
}

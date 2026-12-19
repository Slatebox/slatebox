// A page whose connection loses an answer, for the browser specs of waits that must end (guest-start.spec.mjs,
// draw-link.spec.mjs).

// SockJS frames: the page sends ["<ddp>", …], the server a["<ddp>", …].
export const ddp = (frame) => {
  const text = String(frame)
  if (text[0] !== 'a' && text[0] !== '[') return []
  try { return JSON.parse(text[0] === 'a' ? text.slice(1) : text).map(each => JSON.parse(each)) } catch { return [] }
}

/** Hold the page's sockets: on the first `losses` of them, nothing arrives from the answer to `method` on. */
export async function hold(page, method, losses = 1) {
  const seen = { sockets: 0, lost: 0, guests: new Set(), asked: [] }
  await page.routeWebSocket(/\/websocket$/, (socket) => {
    const server = socket.connectToServer()
    if (!/sockjs/.test(socket.url())) return
    const nth = seen.sockets += 1
    const names = new Map()
    let stuck = false
    socket.onMessage((frame) => {
      for (const message of ddp(frame)) if (message.msg === 'method') { names.set(message.id, message.method); seen.asked.push(message.method) }
      server.send(frame)
    })
    server.onMessage((frame) => {
      for (const message of ddp(frame)) {
        if (message.msg !== 'result') continue
        const name = names.get(message.id)
        if (['users.createAnonymous', 'users.createGuestFromLink'].includes(name) && message.result) seen.guests.add(message.result.email)
        if (name === method && nth <= losses) { if (!stuck) seen.lost += 1; stuck = true }
      }
      if (!stuck) socket.send(frame)
    })
  })
  return seen
}

// A page that loses its connection and comes back, in a browser walk: a laptop that is closed and opened, a train in a
// tunnel. Meteor's server keeps a dropped session for 15 seconds (ddp-server disconnectGracePeriod) and goes on with it
// for whoever is back within them, as if nothing had been. Only a page that is away for longer, or that comes back to
// another server of the app, starts a new session: it asks for everything it was subscribed to again, and shows nothing
// new until every one of them has answered. So a walk that means to prove a real new start stays away for LONG_MS, and
// checks `sessions`: with a shorter wait it is green whatever the app does.
export const LONG_MS = 18000

/** The session a message from the server gives the page ("connected"), else null. */
export const sessionIn = (message) => (/\\?"msg\\?":\\?"connected\\?"/.test(message) && /\\?"session\\?":\\?"([^"\\]+)/.exec(message)?.[1]) || null

/** Call it before the page's first load. → { sessions, sent, leave(), comeBack(), awayFor(ms) } */
export async function canGoAway(page) {
  const open = new Set()
  let away = false, onSent = null
  const one = {
    // the sessions the server gave this page, in the order they came (the same id twice: it went on with that one)
    sessions: [],
    /** fn(message) for each message the page has sent to the server. */
    sent(fn) { onSent = fn },
    leave() {
      away = true
      for (const { ws, server } of open) { ws.close({ code: 4000, reason: 'walk: away' }); server.close() }
      open.clear()
    },
    async comeBack() {
      away = false
      await page.evaluate(() => window.Meteor.reconnect()).catch(() => null)
    },
    async awayFor(ms) {
      one.leave()
      await page.waitForTimeout(ms)
      await one.comeBack()
    },
  }
  // (SockJS asks for its address first, and tries plain requests when a socket is refused)
  await page.route('**/sockjs/**', (route) => (away ? route.abort('internetdisconnected') : route.continue()))
  await page.routeWebSocket(/\/websocket$/, (ws) => {
    if (away) { ws.close({ code: 4000, reason: 'walk: away' }); return }
    const server = ws.connectToServer()
    open.add({ ws, server })
    ws.onMessage((message) => {
      if (away) return
      server.send(message)
      onSent?.(String(message))
    })
    server.onMessage((message) => {
      const session = sessionIn(message)
      if (session) one.sessions.push(session)
      ws.send(message)
    })
  })
  return one
}

/** What the page's connection still waits for before it shows anything new: names of subscriptions, unanswered calls. */
export const waitingFor = (page) => page.evaluate(() => {
  const { _subscriptions: subs, _subsBeingRevived: revived, _methodsBlockingQuiescence: calls, _messagesBufferedUntilQuiescence: held } = window.Meteor.connection
  return { subscriptions: Object.keys(revived || {}).map((id) => subs[id]?.name || id).sort(), calls: Object.keys(calls || {}).length, held: (held || []).length }
})
export const NOTHING = { subscriptions: [], calls: 0, held: 0 }

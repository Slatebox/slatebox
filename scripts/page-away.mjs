// A page that loses its connection and comes back, in a browser walk: a laptop that is closed and opened, a train in a
// tunnel. Meteor's server keeps a dropped session for 15 seconds (ddp-server disconnectGracePeriod) and goes on with it
// for whoever is back within them, as if nothing had been. Only a page that is away for longer, or that comes back to
// another server of the app, starts a new session: it asks for everything it was subscribed to again, and shows nothing
// new until every one of them has answered. So a walk that means to prove a real new start stays away for LONG_MS, and
// checks sessionOf(page) before and after: with a shorter wait it is green whatever the app does.
export const LONG_MS = 18000

/**
 * Call it before the page's first load. → { sent, leave(), comeBack(), awayFor(ms) }
 * sockets: whose connection goes; the app's alone, or /./ for every one, the live room's too, as when a laptop is closed.
 */
export async function canGoAway(page, sockets = /\/websocket$/) {
  const open = new Set()
  let away = false, onSent = null
  const one = {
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
  await page.routeWebSocket(sockets, (ws) => {
    if (away) { ws.close({ code: 4000, reason: 'walk: away' }); return }
    const server = ws.connectToServer()
    open.add({ ws, server })
    ws.onMessage((message) => {
      if (away) return
      server.send(message)
      if (typeof message === 'string') onSent?.(message)
    })
    server.onMessage((message) => ws.send(message))
  })
  return one
}

/**
 * The session the page has now, as the server named it; null while it has none. Asked of the page: a slow one gives up on
 * its socket and goes on with plain requests, which nobody listening to the socket sees.
 */
export const sessionOf = (page) => page.evaluate(() => (window.Meteor?.status?.().connected && window.Meteor.connection._lastSessionId) || null).catch(() => null)

/** What the page's connection still waits for before it shows anything new: names of subscriptions, unanswered calls. */
export const waitingFor = (page) => page.evaluate(() => {
  const { _subscriptions: subs, _subsBeingRevived: revived, _methodsBlockingQuiescence: calls, _messagesBufferedUntilQuiescence: held } = window.Meteor.connection
  return { subscriptions: Object.keys(revived || {}).map((id) => subs[id]?.name || id).sort(), calls: Object.keys(calls || {}).length, held: (held || []).length }
})
export const NOTHING = { subscriptions: [], calls: 0, held: 0 }

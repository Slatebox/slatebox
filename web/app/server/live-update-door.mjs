// Which upgrade requests go on to Meteor's live-update sockets. MIT, no Meteor: live-update-door-meteor.js sets it.
//
// The live updates' web sockets have a few addresses of their own. An upgrade request to any other address below
// theirs gets a plain 400 here. Every other address (voice, calls) is left to the listener it belongs to.

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The path of an address the way Meteor reads it, with /./ and /../ taken out. */
const pathnameOf = (url) => { try { return new URL(url, 'http://localhost').pathname } catch { return '' } }

/** A function that says whether an upgrade request is below the live updates' address and not for one of their sockets. */
export function notForASocket(pathPrefix = '') {
  const prefix = escaped(pathPrefix)
  const below = new RegExp(`^${prefix}/(sockjs([/].*)?|websocket[/]?)$`, 's')
  const short = new RegExp(`^${prefix}/websocket[/]?$`)
  // The browser's side makes the two names in the middle, of letters and digits.
  const socket = new RegExp(`^${prefix}(/sockjs(/[\\w-]+/[\\w-]+)?)?/websocket[/]?$`)
  return ({ url = '', method = 'GET' }) => {
    const path = url.split(/[?#]/, 1)[0]
    if (!below.test(path) && !short.test(pathnameOf(url))) return false
    return method !== 'GET' || !socket.test(path)
  }
}

/** Asks first, before the upgrade listeners `server` has now. Listeners added later are called as before. */
export function answerUpgrades(server, { pathPrefix = '' } = {}) {
  const refused = notForASocket(pathPrefix)
  const listeners = server.listeners('upgrade').slice()
  server.removeAllListeners('upgrade')
  server.on('upgrade', function upgrade(request, socket, ...rest) {
    // Whatever goes wrong with this one connection ends this one connection.
    socket.on('error', () => socket.destroy())
    if (refused(request)) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n', () => socket.destroy())
      return
    }
    for (const listener of listeners) listener.call(server, request, socket, ...rest)
  })
}

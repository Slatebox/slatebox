// On a sign-in card, what to tell the person about the connection while the sign-in is settling. Given the Meteor
// status word, whether the browser is online, and whether the connection has already been lost at least once this
// mount:
//  'working' — 'connected', or still reaching the server for the FIRST time ('connecting' and never lost): keep
//              "Signing you in…". connected is false during that first 'connecting' too, but the person is NOT
//              offline — a slow line simply sits here for a moment.
//  'waiting' — 'waiting'/'offline', or the browser itself offline: no connection, but Meteor keeps retrying, and the
//              page signs in by itself when it returns (within two minutes of the scan). A reconnect attempt ('connecting'
//              AFTER a loss) also stays 'waiting', so the message does not flash back to "Signing you in…" on each
//              retry. We use lostOnce rather than retryCount because reconnect() briefly decrements the count, so a
//              retry can read retryCount 0 right after a loss.
//  'failed'  — 'failed': Meteor has given up retrying; only a page opened again does, and the card has to be scanned for that.
export function cardConnectState(status, onLine = true, lostOnce = false) {
  if (status === 'connected') return 'working'
  if (status === 'failed') return 'failed'
  if (onLine === false || status === 'waiting' || status === 'offline') return 'waiting'
  return lostOnce ? 'waiting' : 'working'
}

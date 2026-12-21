// A page's live connection ends with the room token it opened with (the relay closes it, 4401); the engine has a newer
// token by then and the connection is to be opened again with it. y-websocket takes a close code from 4400 to 4499 as
// final unless it is told otherwise: whether to go on is the engine's to decide, which stops the connection itself
// when the server gives no token any more.
/** live: the engine's collab, its room joined. Called as the page renews its token; again changes nothing. */
export function staysLive(live) {
  const provider = live?.provider
  if (provider) provider.shouldReconnect = () => true
}

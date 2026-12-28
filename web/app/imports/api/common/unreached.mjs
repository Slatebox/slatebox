// Whether an error is the network's: a part of the app that could not be fetched (packages/dynamic-import client.js throws
// the browser's own TypeError, or the answer itself when it was not an answer to use). On its own: the first load asks it.
const WORDS = /^(?:Failed to fetch|Load failed|NetworkError when|network error|The network connection was lost|The Internet connection appears)/i

/** Whether the server refused it because the page is of an older release than the server's (packages/dynamic-import server.js). */
export const newerRelease = (error) => Object.prototype.toString.call(error) === '[object Response]' && error.status === 409

export function unreached(error) {
  const kind = Object.prototype.toString.call(error)
  return kind === '[object Response]' || (kind === '[object Error]' && error.name === 'TypeError' && WORDS.test(String(error.message)))
}

// Whether an error is the network's: a part of the app that could not be fetched (packages/dynamic-import client.js throws
// the browser's own TypeError, or the answer itself when it was not an answer to use). On its own: the first load asks it.
const WORDS = /^(?:Failed to fetch|Load failed|NetworkError when|network error|The network connection was lost|The Internet connection appears)/i

export function unreached(error) {
  const kind = Object.prototype.toString.call(error)
  return kind === '[object Response]' || (kind === '[object Error]' && error.name === 'TypeError' && WORDS.test(String(error.message)))
}

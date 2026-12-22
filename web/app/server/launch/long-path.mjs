// A path over 8,192 letters is answered 414 before anything reads it. The longest addresses of ours that people and
// services open keep what is long after the "?" (sign-in answers, consent) or the "#" (a diagram in its link); the paths
// themselves are short (scripts/quiet-addresses.test.mjs holds the longest).
//
// MIT, runs without Meteor.

export const LONGEST_PATH = 8192

/** Whether the request's path (up to its "?") is longer than any page or file here has. */
export function pathTooLong(url) {
  if (typeof url !== 'string' || url.length <= LONGEST_PATH) return false
  const at = url.indexOf('?')
  return at < 0 || at > LONGEST_PATH
}

/** The first raw handler: 414 for such a path, else next(). */
export function longPathHandler(req, res, next) {
  if (!pathTooLong(req.url)) return next()
  res.writeHead(414, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  return res.end('This address is too long.')
}

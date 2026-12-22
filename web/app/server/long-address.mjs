// A page address longer than any of ours is answered here, before anything reads it. Only the path counts:
// a sign-in's answer can bring a long query. MIT, no Meteor: server/long-address-meteor.js puts it first.

/** The longest path a request may have, in characters. Ours stay far below it, long titles included. */
export const LONGEST_PATH = 2000

/** Answers 414 to a path over the limit, and passes every other request on untouched. */
export function longAddressHandler(req, res, next) {
  const url = req.originalUrl ?? req.url ?? ''
  const query = url.indexOf('?')
  if ((query < 0 ? url.length : query) <= LONGEST_PATH) return next()
  res.statusCode = 414
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end('That address is too long.')
}

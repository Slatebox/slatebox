// Loaded into the app of a local browser run (node --require): Slatebox's own servers, the payment service, the mail
// service and Gamma are never reached from it. Their names lead nowhere here.
const dns = require('node:dns')
const CLOSED = /(^|\.)(slatebox\.com|stripe\.com|mailgun\.(org|net)|gamma\.app)$/i
const nowhere = (name) => Object.assign(new Error(`${name} is closed to a local browser run`), { code: 'ENOTFOUND', hostname: name })
const real = dns.lookup
dns.lookup = function lookup(name, options, done) {
  const answer = typeof options === 'function' ? options : done
  return CLOSED.test(String(name)) ? process.nextTick(answer, nowhere(name)) : real.apply(this, arguments)
}
const later = dns.promises.lookup
dns.promises.lookup = async function lookup(name, ...rest) {
  if (CLOSED.test(String(name))) throw nowhere(name)
  return later.call(this, name, ...rest)
}

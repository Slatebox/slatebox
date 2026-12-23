// A project link's key (/p/<key>, ?p=<key>; server/projects/core.mjs generateKey), by its shape. The page hands it to the
// doors that take one, beside a call's input and never in it (server/actions/ddp.mjs): an action's input is what the
// activity log, a retry's record and the published tools read, and the key opens the project for whoever holds it.
const KEY = /^[A-Za-z0-9_-]{16,64}$/

/** The key when it has the shape of one, else null. */
export const cleanProjectKey = (value) => (typeof value === 'string' && KEY.test(value) ? value : null)

/** A path of the app without a project link's key: ?p= is left out, and the link's own page (/p/<key>) is home. */
export function withoutProjectKey(path) {
  if (typeof path !== 'string') return path
  if (/^\/p\/[^/?#]/.test(path)) return '/'
  const [where, hash] = path.split(/(?=#)/)
  const [page, query] = where.split('?')
  if (!query) return path
  const rest = query.split('&').filter((part) => !/^p=/.test(part)).join('&')
  return `${page}${rest ? `?${rest}` : ''}${hash ?? ''}`
}

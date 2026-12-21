// Who a visitor with no account is. Their browser keeps a secret (imports/api/common/guest-secret.mjs) and the server knows
// them by the id made from it: the id is what is stored, written in a slate's history and shown. A page sends both, the id
// where it always went and the secret beside it, and the id counts only with its secret: whoever has seen a guest's id
// cannot act as them. The secret is read here and goes no further.
//
// A page or a browser of an earlier release sends an id of its own (its canvas's number in the live room, kept for a day
// at most) and no secret: taken as it is, so whoever is on a slate goes on as they were. It never names a guest who has a
// secret. To be refused from 2027-01-15, when no server or cookie of that release is left (the last line of guestIdOf, and
// `earlier` in guest-secret.mjs). A server of an earlier release takes the id alone, so an admission or an offer it wrote is this guest's here too.
import { createHash } from 'node:crypto'
import { guestIdFrom, isGuestSecret } from '../../imports/api/common/guest-secret.mjs'

const digest = (text) => createHash('sha256').update(text).digest('hex')
const RESERVED = /^gs?_/

/** The id of the guest a page says it is: `id` as sent with `secret`, or null when that is nobody (an id without its secret). */
export function guestIdOf(id, secret) {
  if (typeof id !== 'string' || !id || id.length > 128) return null
  if (!RESERVED.test(id)) return id
  return isGuestSecret(secret) && guestIdFrom(secret, digest) === id ? id : null
}

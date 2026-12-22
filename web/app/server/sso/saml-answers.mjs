// How many SAML answers this server process checks for one address and for everyone (policy.mjs SSO_LIMITS.answer and
// SSO_REFUSED). A company of any size may come from one address: an answer that signs somebody in counts only toward
// the wide limit. One that is refused counts toward a narrow one, and a long one toward a narrower one still. An answer
// takes its place there before it is checked, and gives it back when it is good: many sent at once count too.
//
// No Meteor import: unit-tested with node.
import { createAddressLimit } from '../address-limit.mjs'
import { SsoError } from './oidc.mjs'
import { SSO_REFUSED } from './policy.mjs'

/** → admit(address, elements) → good(): call it once the answer was good. Throws SsoError too-many. */
export function createAnswerCount({ limits = SSO_REFUSED, now = Date.now } = {}) {
  const refused = createAddressLimit({ ...limits.any, now })
  const long = createAddressLimit({ ...limits.long, now })
  return (address, elements) => {
    const places = []
    const good = () => { for (const place of places.splice(0)) place.back() }
    for (const take of elements > limits.longFrom ? [refused, long] : [refused]) {
      const place = take(address)
      if (!place.ok) {
        good()
        throw new SsoError('too-many', 'too many refused SAML answers')
      }
      places.push(place)
    }
    return good
  }
}

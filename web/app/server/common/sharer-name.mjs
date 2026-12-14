// The name someone opening a shared slate reads for whoever shared it (canvas-welcome.mjs sharedWelcomeLine, the viewer
// card). A saved account: its profile name (users.js getSharerName), never its email. A guest account (shared-link sign-up
// leftovers, 2026-12-14; PROD: 12 of 17 opens of slates people shared were of guest-made slates, whose openers read no
// name at all): the name the guest has on that slate for everyone there, "Teal Otter (guest)" (guest-name.mjs), made from
// the same key their pointer and avatar use (person-key.mjs), so the card and the who's-here row say the same.
import { personKeyFor } from './person-key.mjs'
import { guestNameFor } from '../../imports/api/common/guest-name.mjs'

/** owner: { _id, isAnonymous } of the slate's owner; shareId: the slate's share id; secret: presenceSecret(). → '' if none. */
export function guestSharerName({ owner, shareId, secret } = {}) {
  if (!owner || owner.isAnonymous !== true || typeof owner._id !== 'string' || !owner._id) return ''
  if (typeof shareId !== 'string' || !shareId || !secret) return ''
  return guestNameFor(personKeyFor({ userId: owner._id, slate: shareId.slice(0, 64) }, secret))
}

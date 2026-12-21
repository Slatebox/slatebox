// This browser's guest (common/guest-secret.mjs), with its cookies and Meteor's own SHA-256: a page served without https
// has no crypto.subtle.
import { Accounts } from 'meteor/accounts-base'
import { Random } from 'meteor/random'
import Cookies from 'js-cookie'
import CONSTANTS from '../common/constants'
import { guestFor, keptGuest } from '../common/guest-secret.mjs'

const own = () => ({
  cookies: Cookies,
  names: { secret: CONSTANTS.guestSecretCookieId, earlier: CONSTANTS.guestCollaboratorCookieId },
  digest: (text) => Accounts._hashPassword(text).digest, // eslint-disable-line no-underscore-dangle
})

/** { guestCollaboratorId, guestSecret? } for a visitor's page: kept for a day. */
export const guestHere = () => guestFor({ ...own(), random: () => Random.secret(), secure: window.location.protocol === 'https:' })

/** The same when this browser has one, else {}. */
export const guestKeptHere = () => keptGuest(own()) ?? {}

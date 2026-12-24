import { madeNext } from '../imports/api/common/make/list.mjs'
import { readMade } from '../imports/api/common/make/made.mjs'
/** What a person made last, with this one first (profile.made). The kinds and when, never their words. */
export const madeNow = (user, id, now = Date.now()) => madeNext(readMade(user?.profile?.made), id, now)

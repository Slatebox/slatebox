// The real collections for held-slates.mjs, for what runs outside the roster's sync: an account about to be deleted
// gives up the class slates it only holds for someone (they are not its own, so they are never deleted with it).
import { Slates, SlateAccess, SlatePresentations, Projects } from '../../imports/api/common/models'
import { holdPresentations } from '../methods/presentation-removal'
import { createHeldSlates } from './held-slates.mjs'
import { holderIdOf } from './departed.mjs'

const raw = (c) => c.rawCollection()
let held = null
let endSharedLinks = null
/** What ends the shared links of held slates (shared-links/core.mjs endHeld), given by shared-links/meteor.js as it starts. */
export const endHeldLinksWith = (end) => { endSharedLinks = end }
const heldNow = () => held || (held = createHeldSlates({ slates: raw(Slates), slateTrash: Slates.rawDatabase().collection('slateTrash'), slateAccess: raw(SlateAccess), presentations: raw(SlatePresentations), projects: raw(Projects), endSharedLinks: (rows) => endSharedLinks?.(rows), holdPresentations }))

/** Before an account is deleted, or a team of theirs ({ orgId }): the slates it holds for a class go to the roster's holder id until the next sync. */
export const releaseHeldSlates = (userId, scope) => heldNow().release(userId, (record) => holderIdOf(record?.connectionId), scope)

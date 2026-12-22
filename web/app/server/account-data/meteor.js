// The Meteor side of what goes with an account (private-rows.mjs), on the accountRemoved hook every way an account
// ends calls (removal-hooks.mjs). The hook runs before the account's own uploads are queued (removeUploadsOfAccount), so
// a file only a removed draft named goes with them.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Messages, SlateSnapshots } from '../../imports/api/common/models'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { forgetGrowthOf } from '../growth/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removeAccountRows } from '../methods/account-rows'
import { removePersonalData } from '../profile/meteor'
import { projectsCore } from '../projects/meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { purgeTrashOf } from '../trash/meteor'
import { releaseUploadsOfDocs, releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { GUEST_PARTS, createGuestRemoval } from './guests.mjs'
import { createLeftovers } from './leftovers.mjs'
import { NOTICES, createPrivateRemoval } from './private-rows.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

// what a failed write left of an account, by its id and the parts' names only (leftovers.mjs)
const leftovers = createLeftovers({ rows: collection('accountLeftovers') })
/** The parts of an account still left by an earlier run: [] when none (a roster student's account is kept until then). */
export const accountPartsLeft = (userId) => leftovers.partsOf(userId)

export const removePrivateRows = createPrivateRemoval({ collection, releaseUploadsOfDocs, leftovers })

addRemovalHooks({ accountRemoved: removePrivateRows })
// what the growth funnel kept for the account (its source and steps), however it ends; read before the account goes
addRemovalHooks({ accountRemoved: forgetGrowthOf })

// the guests this person was before they signed in (methods/guest-handover.js), with everything still kept for them
export const removeGuestsOf = createGuestRemoval({
  guestsOf: (userId) => Meteor.users.find({ handedOverTo: userId, isAnonymous: true }, { fields: { _id: 1, createdAt: 1, pro: 1, checkoutClaim: 1 } }).fetchAsync(),
  steps: {
    integrations: ({ _id }) => removeIntegrationsOfAccount(_id),
    slateFiles: ({ _id }) => releaseUploadsOfSlates({ userId: _id }),
    slateSuggestions: ({ _id }) => removeSuggestionsOfSlates({ userId: _id }),
    slates: ({ _id }) => deleteSlatesForGood({ userId: _id }),
    snapshots: ({ _id }) => SlateSnapshots.removeAsync({ userId: _id }),
    projects: ({ _id }) => projectsCore.personGone(_id),
    trash: ({ _id }) => purgeTrashOf(_id),
    // their notifications; and the chat lines they wrote, unless the account's stay (a member removed)
    messages: ({ _id }, { chatStays }) => Messages.removeAsync(chatStays ? { userId: _id, type: { $in: [...NOTICES] } } : { userId: _id }),
    aboutYou: ({ _id }) => removePersonalData(_id),
    // and, through the accountRemoved hook, the private rows above. A part of them left is written down under the guest's
    // id: then the guest is not whole, so the account's marker names it and the next run takes the guest again
    rows: async ({ _id }) => {
      await removeAccountRows(_id)
      if ((await leftovers.partsOf(_id)).length) throw new Error('Part of the guest is left; the next run finishes it.')
    },
    uploads: (guest) => removeUploadsOfAccount(guest),
  },
  removeUser: (guestId) => Meteor.users.removeAsync({ _id: guestId, isAnonymous: true }),
  leftovers,
})
addRemovalHooks({ accountRemoved: removeGuestsOf })

/** What failed writes left of accounts that are gone, run again: the roster's daily job calls it (roster/meteor.js). */
export const finishLeftovers = () => leftovers.finishGone({
  accountExists: async (userId) => Boolean(await Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1 } })),
  finish: async (userId, parts) => {
    const guests = Object.values(GUEST_PARTS)
    if (parts.some((part) => !guests.includes(part))) await removePrivateRows(userId)
    if (parts.includes(GUEST_PARTS.all)) await removeGuestsOf(userId)
    if (parts.includes(GUEST_PARTS.chatStays)) await removeGuestsOf(userId, { chatStays: true })
  },
})

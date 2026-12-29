// The Meteor side of what goes with an account (private-rows.mjs), on the accountRemoved hook every way an account
// ends calls (removal-hooks.mjs). The hook runs before the account's own uploads are queued (removeUploadsOfAccount), so
// a file only a removed draft named goes with them.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Messages, SlateSnapshots } from '../../imports/api/common/models'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { onlyKnown } from '../common/known-answer.mjs'
import { readAll } from '../common/known-read'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { forgetGrowthOf } from '../growth/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { removeAccountRows } from '../methods/account-rows'
import { holdPresentations } from '../methods/presentation-removal'
import { removePersonalData } from '../profile/meteor'
import { projectsCore } from '../projects/meteor'
import { addRemovalHooks, hookPart, removalHooks, setLeftovers } from '../removal-hooks.mjs'
import { purgeTrashOf } from '../trash/meteor'
import { ACCOUNT_UPLOADS, queueUploadsOfGone, releaseUploadsOfDocs, releaseUploadsOfSlates, removeUploadsOfAccount } from '../upload-removal'
import { GUEST_PARTS, createGuestRemoval } from './guests.mjs'
import { SLATES, SLATES_PART, TEAM, TEAM_PART, createLeftovers } from './leftovers.mjs'
import { NOTICES, createPrivateRemoval } from './private-rows.mjs'

const collection = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)

// what a failed write left of an account, by its id and the parts' names only (leftovers.mjs)
const leftovers = createLeftovers({ rows: collection('accountLeftovers') })
/** The parts of an account still left by an earlier run: [] when none (a roster student's account is kept until then). */
export const accountPartsLeft = (userId) => leftovers.partsOf(userId)
// what a listener of the removal hooks, or the queue of an account's uploads, could not finish (removal-hooks.mjs)
setLeftovers(({ kind, userId, part, whole, ids, orgId }) => {
  if (kind === 'account') return leftovers.settle(userId, { [part]: whole })
  if (kind === 'slates') return leftovers.slatesLeft(ids)
  if (kind === 'team') return whole ? leftovers.settle(`${TEAM}${orgId}`, { [TEAM_PART]: true }) : leftovers.teamLeft(orgId)
  return undefined
})

export const removePrivateRows = createPrivateRemoval({ collection, releaseUploadsOfDocs, leftovers, holdPresentations })

addRemovalHooks({ accountRemoved: removePrivateRows })
// what the growth funnel kept for the account (its source and steps), however it ends; read before the account goes
addRemovalHooks({ accountRemoved: forgetGrowthOf })

// the guests this person was before they signed in (methods/guest-handover.js), with everything still kept for them
export const removeGuestsOf = createGuestRemoval({
  guestsOf: (userId) => onlyKnown(() => readAll(Meteor.users, { handedOverTo: userId, isAnonymous: true }, { _id: 1, createdAt: 1, pro: 1, checkoutClaim: 1 })), // not read is not none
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
    // and, through the accountRemoved hook, the private rows above
    rows: ({ _id }) => removeAccountRows(_id),
    uploads: (guest) => removeUploadsOfAccount(guest),
    // last: a part the steps above left is written down under the guest's id (its rows, its uploads). Then the guest is not
    // whole, so the account's marker names it and the next run takes the guest again (one kept for a purchase too)
    whole: async ({ _id }) => {
      if ((await leftovers.partsOf(_id)).length) throw new Error('Part of the guest is left; the next run finishes it.')
    },
  },
  removeUser: (guestId) => Meteor.users.removeAsync({ _id: guestId, isAnonymous: true }),
  leftovers,
})
addRemovalHooks({ accountRemoved: removeGuestsOf })

/** What failed writes left of accounts that are gone, run again: the roster's daily job calls it (roster/meteor.js). */
export const finishLeftovers = () => leftovers.finishGone({
  accountExists: async (userId) => Boolean(await Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1 } })),
  finish: async (id, parts, marker) => {
    // deleted slates and teams: their listeners told again; the marker goes once they all finish
    if (id.startsWith(SLATES)) {
      // only slates that are gone: a delete that stopped after its listeners failed leaves the slate as it was, and what
      // is kept about it then is its own again
      const ids = marker.slateIds || []
      const living = new Set()
      const there = { _id: { $in: ids } }
      for (const rows of [collection('slates'), collection('slateTrash')]) for (const { _id } of await rows.find(there, { projection: { _id: 1 } }).toArray()) living.add(_id)
      const gone = ids.filter((slateId) => !living.has(slateId))
      if (!gone.length || (await removalHooks.slatesRemoved(gone))) await leftovers.settle(id, { [SLATES_PART]: true })
      return
    }
    if (id.startsWith(TEAM)) {
      // only a team that is gone: what is kept of a living one stays its own
      const orgId = id.slice(TEAM.length)
      const living = await collection('organizations').findOne({ _id: orgId }, { projection: { _id: 1 } })
      if (living || (await removalHooks.teamRemoved(orgId))) await leftovers.settle(id, { [TEAM_PART]: true })
      return
    }
    // an account: every listener told again, as it ended (the private rows and the guests among them); or only the parts
    // those left on their own
    const hooks = [hookPart({}), hookPart({ chatStays: true })]
    if (parts.includes(hooks[0])) await removalHooks.accountRemoved(id)
    else if (parts.includes(hooks[1])) await removalHooks.accountRemoved(id, { chatStays: true })
    else {
      const own = [...Object.values(GUEST_PARTS), ACCOUNT_UPLOADS]
      if (parts.some((part) => !own.includes(part))) await removePrivateRows(id)
      if (parts.includes(GUEST_PARTS.all)) await removeGuestsOf(id)
      if (parts.includes(GUEST_PARTS.chatStays)) await removeGuestsOf(id, { chatStays: true })
    }
    if (parts.includes(ACCOUNT_UPLOADS)) {
      await queueUploadsOfGone(id)
      await leftovers.settle(id, { [ACCOUNT_UPLOADS]: true })
    }
  },
})

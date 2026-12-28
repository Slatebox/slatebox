// What an account keeps outside its slates, removed with the account on every path that removes
// one: users.delete (methods/users.js keeps its own copy of this list, with the refund first)
// and an admin removing a school-made student account or an
// account the team made that nobody ever used (methods/team-member-slates.js). The delete-account page on slatebox.com promises these go.
// About you (removePersonalData) is removed by each path itself, before the account goes.
import {
  AIChoices,
  ProviderKeys,
  SlateApiTokens,
  SlateOperationRuns,
  SlatePresentationConversations,
} from '../../imports/api/common/models'
import { connections } from '../connections/meteor'
import { JoinedSlates } from './joined-slates'
import { removePresentations } from './presentation-removal'
import { removePasskeysOf } from '../passkeys/meteor'
import { removalHooks } from '../removal-hooks.mjs'
import { namedAccess } from '../sharing/named-access-meteor'

// how: { chatStays: true } from a member removed, whose chat lines on others' slates stay (methods/team-member-slates.js)
export async function removeAccountRows(userId, how = {}) {
  const owner = { userId }
  await JoinedSlates.removeAsync(userId)
  // their names on other people's slates
  await namedAccess.accountGone(userId)
  // what their connected apps left goes too, in the background: queued while their rows still say which they are
  await connections.accountEnding(userId)
  await SlateApiTokens.removeAsync(owner)
  await SlateOperationRuns.removeAsync(owner)
  // every presentation they made (a deck keeps a copy of the slate and its pictures) with its preview picture, and its chat
  await removePresentations(owner)
  await SlatePresentationConversations.removeAsync(owner)
  // their own AI connections, keys and choices
  await ProviderKeys.removeAsync({ ownerType: 'user', ownerId: userId })
  await AIChoices.removeAsync({ _id: 'user:' + userId })
  await removePasskeysOf(userId)
  // what enterprise code keeps of the account (Slatebox Live's calls), where it runs
  await removalHooks.accountRemoved(userId, how)
}

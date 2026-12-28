// Whether somebody still waits for notes a quiz on a slate keeps back (check-copy.mjs), for what stands beside the slate: the
// feeds of an agent's work (publications.js) and the slate's first prompt (methods/openai.js).
import { Meteor } from 'meteor/meteor'
import { Slates } from '../../imports/api/common/models'
import { canEditSlate } from '../common/slate-access'
import { checkCopies } from './check-copy-meteor.js'

/** Whether this person still waits for notes a quiz on this slate keeps back, as it is stored now; never whoever may edit it. */
export async function waitsForNotes(userId, slate) {
  const boards = await Slates.findOneAsync({ _id: slate._id }, { fields: { creative: 1, boards: 1, projectId: 1 } })
  if (!boards) return true
  const account = userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } }) : null
  return Boolean(await checkCopies.hiddenFrom(boards, account, { canEdit: () => canEditSlate(userId, slate, { inPage: true }) }))
}

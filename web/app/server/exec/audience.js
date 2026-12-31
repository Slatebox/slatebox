import { SlateAccess } from '../../imports/api/common/models'
import { slateVisibility } from '../methods/slate-role.mjs'

// Who can see a slate: private (only its people), invite (an unlisted link or named people),
// public. A save to a wider audience than a script read from is held for confirmation.
export async function audienceOf(slate) {
  const type = slateVisibility(slate)
  if (type === 'public') return 'public'
  if (type === 'unlisted') return 'invite'
  const shared = await SlateAccess.findOneAsync(
    { slateId: slate._id, type: 'private', userId: { $nin: [null, slate.userId] }, endedAt: null },
    { fields: { _id: 1 } }
  )
  return shared ? 'invite' : 'private'
}

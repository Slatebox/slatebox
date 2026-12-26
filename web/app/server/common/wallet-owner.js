// Whether the team or person a balance belongs to is still there. A balance's row outlives both (it says what was paid).
import { Meteor } from 'meteor/meteor'
import { Organizations } from '../../imports/api/common/models'

/** walletId: 'org:<team>' or 'user:<person>'. */
export async function walletOwnerThere(walletId) {
  const [type, _id] = walletId.split(':')
  const owners = type === 'org' ? Organizations.rawCollection() : Meteor.users.rawCollection()
  return Boolean(await owners.findOne({ _id }, { projection: { _id: 1 } }))
}

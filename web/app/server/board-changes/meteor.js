// The real stores behind who changed what on a slate's boards (core.mjs): the rows the save core's writes leave
// (server/slate-save.js), the accounts they name, and a guest's name as everyone on that slate sees it.
import { Meteor } from 'meteor/meteor'
import { BoardChanges } from '../slate-save'
import { NAME_FIELDS } from '../common/outside-names.mjs'
import { presenceSecret } from '../common/presence-secret.mjs'
import { guestSharerName } from '../common/sharer-name.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { createBoardChanges } from './core.mjs'

export const boardChanges = createBoardChanges({
  rows: BoardChanges.rawCollection(),
  findUsers: (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: { ...NAME_FIELDS, ...VIEWER_FIELDS } }).fetchAsync(),
  guestName: (account, slate) => guestSharerName({ owner: account, shareId: slate.shareId, secret: presenceSecret(Meteor.settings) }),
})

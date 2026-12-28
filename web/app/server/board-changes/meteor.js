// The real stores behind who changed what on a slate's boards (core.mjs): the rows the save core's writes leave
// (server/slate-save.js), the accounts they name, a guest's name as everyone on that slate sees it, and who is a student there.
import { Meteor } from 'meteor/meteor'
import { classSlates } from '../classroom/outside-search-meteor.js'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { BoardChanges } from '../slate-save'
import { emptiedFor } from '../slate-versions/emptied-for.mjs'
import { NAME_FIELDS } from '../common/outside-names.mjs'
import { presenceSecret } from '../common/presence-secret.mjs'
import { guestSharerName } from '../common/sharer-name.mjs'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { createBoardChanges, SINCE } from './core.mjs'

const rows = BoardChanges.rawCollection()

// Since when changes are kept here: the first start with them, once for all servers.
Meteor.startup(() => rows.updateOne({ _id: SINCE }, { $setOnInsert: { since: new Date() } }, { upsert: true })
  .catch((error) => console.error('not noted since when board changes are kept', error?.message ?? error)))

export const boardChanges = createBoardChanges({
  rows,
  findUsers: (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: { ...NAME_FIELDS, ...VIEWER_FIELDS } }).fetchAsync(),
  guestName: (account, slate) => guestSharerName({ owner: account, shareId: slate.shareId, secret: presenceSecret(Meteor.settings) }),
  // what cannot be told is a no
  mayReadOthers: emptiedFor({
    findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: { classroom: 1, teams: 1 } }),
    classSlates,
    onError: (error, slateId) => console.error('not known whether a student reads the board changes', slateId, error?.message ?? error),
  }),
  onCourse: (slate) => checkCopies.onCourse(slate),
})

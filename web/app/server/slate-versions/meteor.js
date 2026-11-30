// The real stores behind slates.versions.* (server/slate-versions/core.mjs): the versions the canvas
// keeps (SlateSnapshots, written by slates.createSnapshot), the project rule and the save core.
import { Meteor } from 'meteor/meteor'
import { SlateSnapshots } from '../../imports/api/common/models'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { projectCan } from '../../imports/api/common/project-roles.mjs'
import { slateSaveCore } from '../slate-save'
import { createSlateVersions } from './core.mjs'

const raw = () => SlateSnapshots.rawCollection()

export const slateVersions = createSlateVersions({
  snapshots: {
    find: (query, { skip, limit }) => raw().find(query, { sort: { created: -1 }, skip, limit }).toArray(),
    count: (query) => raw().countDocuments(query),
    findOne: (query) => raw().findOne(query),
  },
  // an agent's token holds its person's project role, read as a token's (no drive link key)
  async projectRoleOf(slate, principal) {
    const user = await Meteor.users.findOneAsync({ _id: principal.userId })
    return user ? slateProjectRoleOf(slate, user, { token: principal.kind === 'agent' }) : null
  },
  projectCan,
  saveCore: slateSaveCore,
})

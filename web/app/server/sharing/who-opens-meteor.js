// who-opens.mjs on this server's collections.
import { Meteor } from 'meteor/meteor'
import CONSTANTS from '../../imports/api/common/constants'
import { Permissions, ProjectAccess, Projects, SlateAccess } from '../../imports/api/common/models'
import { recipeHooks } from '../recipes-hooks.mjs'
import { staffReach } from '../roster/staff-reach-meteor'
import { createWhoOpens } from './who-opens.mjs'

export const whoOpens = createWhoOpens({
  slateAccess: SlateAccess.rawCollection(),
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  users: Meteor.users.rawCollection(),
  adminsOf: async (orgId) => (await Permissions.find({ orgId, claimId: CONSTANTS.claims.admin._id }, { fields: { userId: 1 } }).fetchAsync()).map((row) => row.userId),
  adminReach: (userId, slates) => staffReach.allowedSlates(userId, slates),
  publicView: (slate, drive) => recipeHooks.publicView(slate, drive),
})

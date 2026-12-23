import { Permissions } from '../../imports/api/common/models'
import { projectsCore } from '../projects/meteor'
import { endRoles } from './end-roles.mjs'

const permissions = {
  findOne: (selector) => Permissions.findOneAsync(selector),
  deleteMany: (selector) => Permissions.removeAsync(selector),
}

/** Takes the team roles selector names away, and asks what is open again when an admin's role was one (end-roles.mjs). */
export const endTeamRoles = (selector) => endRoles({ permissions, askAgain: projectsCore.adminAskedAgain }, selector)

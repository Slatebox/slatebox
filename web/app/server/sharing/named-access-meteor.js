// named-access.mjs on this server's collections. No method or publication is defined here, so any server module may import it.
import { Meteor } from 'meteor/meteor'
import { Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { createNamedAccess } from './named-access.mjs'
import { forgetLeft } from '../projects/left-shares.mjs'

export { ENDED, PERSON_FIELDS } from './named-access.mjs'

export const namedAccess = createNamedAccess({
  slateAccess: SlateAccess.rawCollection(),
  slates: Slates.rawCollection(),
  // whose slate a name is on: a student's keeps its names through a class move (membershipEnded studentsKeep)
  users: Meteor.users.rawCollection(),
  forgetProjects: (userId, orgId) => forgetLeft(Projects.rawCollection(), userId, orgId),
  // server/trash/meteor.js SlateTrash, by name: it loads much that this must not wait for
  slateTrash: Slates.rawDatabase().collection('slateTrash'),
})

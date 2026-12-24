// hand-over-work.mjs on this server's collections: the one way someone's work in a team goes to who takes over (they
// left: teams/store.js, were removed: methods/team-member-slates.js, or the directory turned them off: scim/meteor.js).
import { Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { projectsCore } from '../projects/meteor'
import { releaseHeldSlates } from '../roster/held-slates-meteor'
import { handOverTrash } from '../trash/meteor'
import { createHandOverWork } from './hand-over-work.mjs'

// made when first used, so this module's place in the server's start-up order does not matter
let made = null
export const handOverWork = (input) => {
  if (!made) {
    made = createHandOverWork({
      slates: Slates.rawCollection(), slateAccess: SlateAccess.rawCollection(), projects: Projects.rawCollection(),
      releaseHeld: releaseHeldSlates, handOverTrash, personLeftTeam: projectsCore.personLeftTeam,
    })
  }
  return made(input)
}

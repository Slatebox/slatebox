import { Meteor } from 'meteor/meteor'
import {
  SlateAccess,
  SlateApiTokens,
  Slates,
} from '../imports/api/common/models'
import { createApiTokenService } from './api-token-core.mjs'
import { connectionEnded } from './connections/soon.mjs'
import { apart } from './blocks/meteor'
import { ownTeam } from './teams/own-team-meteor.js'
import { slateInArchive, slateOthersMayEdit, slateProjectRoleOf } from './projects/access-meteor'

const apiTokenService = createApiTokenService({
  apiTokens: SlateApiTokens,
  users: Meteor.users,
  slates: Slates,
  slateAccess: SlateAccess,
  // a token's account in the slate's project: its own and its team's grants only
  projectRoleOf: (slate, user) => slateProjectRoleOf(slate, user, { token: true }),
  // last term's class: a token reads its slates, never writes them
  inArchive: slateInArchive,
  apart,
  ownTeam,
  // the diagram round trip's owner-only check (access.othersCanEdit)
  othersMayEdit: slateOthersMayEdit,
  // what a disconnected app left is forgotten right away (server/connections)
  onEnded: connectionEnded,
})

export default apiTokenService

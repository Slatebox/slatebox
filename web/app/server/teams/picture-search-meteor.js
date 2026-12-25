// Manage team: the switch "Picture and icon search" (picture-search.mjs) for the team's owner and admins.
import { Meteor } from 'meteor/meteor'
import { check } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Organizations } from '../../imports/api/common/models'
import { managesTeam } from '../common/team-person'
import { audit } from '../audit/recorder.mjs'
import { freePicturesOn } from '../methods/images'
import { createPictureSearchSwitch } from './picture-search.mjs'

const teamSwitch = createPictureSearchSwitch({ organizations: Organizations.rawCollection(), managesTeam, audit: (entry) => audit.record(entry), offered: freePicturesOn })
const inWords = (promise) => promise.catch((error) => { throw error?.code === 'forbidden' ? new Meteor.Error(error.code, error.message) : error })

Meteor.methods({
  async [CONSTANTS.methods.pictureSearch.get](orgId) {
    check(orgId, String)
    return inWords(teamSwitch.get(this.userId, orgId))
  },
  async [CONSTANTS.methods.pictureSearch.set](orgId, on) {
    check(orgId, String)
    check(on, Boolean)
    return inWords(teamSwitch.set(this.userId, orgId, on))
  },
})
for (const name of Object.values(CONSTANTS.methods.pictureSearch)) DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 30, 60000)

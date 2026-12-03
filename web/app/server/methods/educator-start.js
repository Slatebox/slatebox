// A teacher’s first run (/teach, pages/EducatorStart.jsx): one call makes the class poll or the lesson slate
// (server/educator-start.mjs), with no agent call and nothing metered, once per request id (a retry gets the same
// slate). A person signed in to an account (not a guest): Join by phone is for people who may present the slate.
// The course start is a project and its course record (projects.create, learn.setCourse) made from the page.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { SLATE_STARTS } from '../../imports/api/common/educator-start.mjs'
import { educatorSlateContent } from '../educator-start.mjs'
import { createWorkshopSlate } from './creative-slates'
import { roomsOn } from '../../imports/api/common/rooms/flag.mjs'

const NAME = CONSTANTS.methods.educatorStart.create

Meteor.methods({
  async [NAME](input) {
    check(input, {
      start: Match.OneOf(...SLATE_STARTS),
      requestId: Match.Where((value) => typeof value === 'string' && /^[a-zA-Z0-9]{17}$/.test(value)),
    })
    const user = await Meteor.userAsync()
    if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in to your Slatebox account to start.')
    const rooms = roomsOn(process.env, Meteor.settings)
    // the page offers the poll only where Join by phone is on; a poll slate without phones would be a dead end
    if (input.start === 'poll' && !rooms) throw new Meteor.Error('turned-off', 'Join by phone is not turned on on this server.')
    return createWorkshopSlate(user, educatorSlateContent(input.start, { rooms }), `edu-${input.start}-${user._id}-${input.requestId}`, 'educator-start')
  },
})

// Five a minute per connection and ten per account: a script must not fill the database.
DDPRateLimiter.addRule({ type: 'method', name: NAME, connectionId: () => true }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: NAME, userId: (userId) => Boolean(userId) }, 10, 60000)

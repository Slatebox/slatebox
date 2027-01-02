import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import CONSTANTS from '../common/constants'
import { keptFeed } from '../../ui/common/kept-feed-meteor'
import { holdAccount } from '../common/account-feed.mjs'

holdAccount({ Tracker, wanted: () => Boolean(Meteor.userId() || Meteor.loggingIn()), ask: () => keptFeed(CONSTANTS.publications.users.me) })

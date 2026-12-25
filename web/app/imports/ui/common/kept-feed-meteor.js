import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import { createKeptFeed } from './kept-feed.mjs'

/** In a tracker: subscribes, asks again when the server ends it or could not answer. → whether it is there */
export const keptFeed = createKeptFeed({ subscribe: (...given) => Meteor.subscribe(...given), Dependency: Tracker.Dependency, setTimer: (fn, ms) => Meteor.setTimeout(fn, ms) })

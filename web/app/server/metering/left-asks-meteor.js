// What was stopped while the agent worked on it (left-asks.mjs), over the app's collections.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { unlessLeft } from './context.mjs'
import { createLeftAsks } from './left-asks.mjs'

// (its rows go an hour after they were written: server/indexes/sweeps.mjs)
const LeftAsks = new Mongo.Collection('leftAsks')

export const { leave, stoppable } = createLeftAsks({
  unlessLeft,
  stopped: () => new Meteor.Error('stopped', 'Stopped. Nothing was added.'),
  rows: {
    put: (_id, expiresAt) => LeftAsks.rawCollection().updateOne({ _id }, { $set: { expiresAt } }, { upsert: true }),
    has: async (_id) => Boolean(await LeftAsks.rawCollection().findOne({ _id }, { projection: { _id: 1 } })),
  },
})

Meteor.methods({
  // (the page sends it over HTTP: common/leave-save.mjs)
  async 'asks.leave'(input) {
    if (!this.userId) throw new Meteor.Error('unavailable')
    return leave(this.userId, input?.ask)
  },
})

// What lands on an empty slate by itself (landing.mjs), over this server's collections.
import { AgentSuggestions } from '../../imports/api/common/models'
import { classSlate } from '../classroom/outside-search-meteor.js'
import { createArrivals, createLanding } from './landing.mjs'

export const landing = createLanding({
  ofClass: classSlate,
  waiting: async (slateId) => Boolean(await AgentSuggestions.rawCollection().findOne({ slateId, 'items.state': 'pending' }, { projection: { _id: 1 } })),
})
export const arrivals = createArrivals()

// The Meteor side of agent suggestions: the collections, the store the actions use
// (deps.suggestions) and whether people may let an agent edit directly (deps.agentOptions).
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Mongo } from 'meteor/mongo'
import { AgentPresence, AgentSuggestions } from '../../imports/api/common/models'
import { firstNameOf } from '../../imports/api/common/agent-label.mjs'
import { editDirectlyEnabled } from '../../imports/api/common/agent-settings.mjs'
import { deps } from '../actions/mount'
import { auditContext } from '../audit/recorder.mjs'
import { suggestionsReader } from '../common/outside-names-meteor'
import { presence } from '../presence/meteor'
import { releaseUploads } from '../upload-removal'
import { createSuggestionStore } from './suggestions.mjs'

export const AgentSlateControls = new Mongo.Collection('agentSlateControls')

const store = createSuggestionStore({
  collection: AgentSuggestions.rawCollection(),
  controls: AgentSlateControls.rawCollection(),
  identify: presence.identify,
  reader: suggestionsReader,
  // Keeping and undoing always pass the edit path of the call they are part of (agent-suggestions.mjs).
  applyPlan: async () => {
    throw new Error('suggestions: keep and undo save through the action that asked')
  },
  findName: async (userId) => firstNameOf(await Meteor.users.findOneAsync(userId, { fields: { profile: 1, emails: 1 } })),
  boards: () => deps.boardsAway,
  newId: () => Random.id(17),
  // A suggested photo's file: removed once its suggestion is discarded or gone and nothing names it.
  release: releaseUploads,
  // The agents working on a slate now and whose account each runs as (never published).
  presenceOwners: async (slateId) => (await AgentPresence.rawCollection().find({ slateId, agentKey: { $exists: true } }, { projection: { agentKey: 1, ownerId: 1 } }).toArray())
    .map((row) => ({ agentId: row.agentKey, ownerId: row.ownerId })),
})

// What an agent leaves on a slate for people to keep: whether it still may is asked once more, as before a save (slate-save.js).
const stillStanding = (leave) => async (...args) => { await auditContext()?.stands?.(); return leave(...args) }
export const suggestions = { ...store, suggest: stillStanding(store.suggest), suggestBoard: stillStanding(store.suggestBoard) }

deps.suggestions = suggestions
deps.agentOptions = { editDirectly: () => editDirectlyEnabled(Meteor.settings) }

Meteor.startup(async () => {
  await suggestions.ensureIndexes()
})

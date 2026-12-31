// The real stores behind slates.versions.* (server/slate-versions/core.mjs): the versions the canvas
// keeps (SlateSnapshots, written by slates.createSnapshot), the project rule and the save core.
import { Meteor } from 'meteor/meteor'
import { Comments, SlateOperationRuns, SlateSnapshots } from '../../imports/api/common/models'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { classSlates } from '../classroom/outside-search-meteor.js'
import { VIEWER_FIELDS } from '../common/slate-people.mjs'
import { SlateEvents, slateSaveCore } from '../slate-save'
import { replacedValues } from '../replaced-values-meteor'
import { BEFORE, createSlateVersions } from './core.mjs'
import { boardChanges } from '../board-changes/meteor'
import { wordsFor } from './words-for.mjs'
import { emptiedFor } from './emptied-for.mjs'
import { createVersionReader } from './erased.mjs'
import { createBeforeTrim } from './before.mjs'
import { publishKeptVersions } from '../../imports/api/common/kept-versions-flag.mjs'

publishKeptVersions(Meteor.settings)

const raw = () => SlateSnapshots.rawCollection()

/** The versions of one slate, without what people erased since. */
export const readableVersions = createVersionReader({
  commented: async (slateId, ids) => (await Comments.rawCollection().find({ slateId, nodeId: { $in: ids } }, { projection: { nodeId: 1 } }).toArray()).map(({ nodeId }) => nodeId),
})

/** Whether this person is told of versions kept before a slate's notes went: (userId, slate: { _id, userId, orgId, projectId, shareId }). */
export const toldOfEmptied = emptiedFor({
  findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: { classroom: 1, teams: 1 } }),
  classSlates,
  onError: (error, slateId) => console.error('not known who may see the kept versions', slateId, error?.message ?? error), // eslint-disable-line no-console
})

export const slateVersions = createSlateVersions({
  readable: readableVersions,
  boardChanges,
  emptiedFor: toldOfEmptied,
  snapshots: {
    find: (query, { skip, limit }) => raw().find(query, { sort: { created: -1 }, skip, limit, projection: { created: 1, notes: 1 } }).toArray(),
    count: (query) => raw().countDocuments(query),
    findOne: (query) => raw().findOne(query),
    keep: (row) => raw().replaceOne({ _id: row._id }, row, { upsert: true }),
    drop: (_id) => raw().deleteOne({ _id }),
    trim: createBeforeTrim({ snapshots: raw(), kept: BEFORE }),
    words: (query, limit) => raw().find(query, { projection: { created: 1, words: 1, turn: 1 }, sort: { created: -1 }, limit }).toArray(),
    setWords: async ({ _id, turn = null }, words) => (await raw().updateOne({ _id, turn }, { $set: { words, turn: (turn ?? 0) + 1 } })).matchedCount > 0,
  },
  // an agent's token holds its person's project role, read as a token's (no drive link key)
  async projectRoleOf(slate, principal) {
    const user = await Meteor.users.findOneAsync({ _id: principal.userId })
    return user ? slateProjectRoleOf(slate, user, { token: principal.kind === 'agent' }) : null
  },
  saveCore: slateSaveCore,
  runs: SlateOperationRuns.rawCollection(),
  replaced: replacedValues,
  // (by the index on slate and revision: as many as a slate can take in those seconds, newest first)
  saves: (slateId, { before, since }) => SlateEvents.rawCollection().find({ slateId, revision: { $lt: before }, at: { $gte: since } }, { projection: { actor: 1, notes: 1, fields: 1 }, sort: { revision: -1 }, limit: 200 }).toArray(),
  // (a save of the window's size or of a restore's marker alone changed nothing; of very many the latest say who it was)
  changers: async (slateId, { rev, at, notesOnly }) => (await SlateEvents.rawCollection().aggregate([
    { $match: { slateId, ...(rev === null ? { at: { $gte: at } } : { revision: { $gt: rev } }), ...(notesOnly ? { 'notes.0': { $exists: true } } : { $or: [{ 'notes.0': { $exists: true } }, { fields: { $elemMatch: { $nin: ['options.viewPort', 'options.collabBaseline'] } } }] }) } },
    { $sort: { revision: -1 } }, { $limit: 5000 },
    { $group: { _id: { userId: '$actor.userId', kind: '$actor.kind', tokenId: '$actor.tokenId', passedOn: '$actor.passedOn' }, actor: { $first: '$actor' }, last: { $max: '$revision' } } },
    { $sort: { last: -1 } }, { $limit: 100 },
  ]).toArray()).map(({ actor }) => actor),
  savedBy: async (slateId, revisions) => (await SlateEvents.rawCollection().find({ _id: { $in: revisions.map((one) => `${slateId}:${one}`) } }, { projection: { actor: 1 } }).toArray()).map(({ _id, actor }) => ({ revision: Number(_id.slice(slateId.length + 1)), actor })),
  mayHaveWords: wordsFor({ findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: VIEWER_FIELDS }), classSlates }),
  onError: (error, slateId) => console.error('Open pages were not told of a restored version', slateId, error?.message ?? error), // eslint-disable-line no-console
})

/** What was put back on a slate since a restore, for the save of a page that did not have it (methods/native-slate-save.mjs). */
export const restoredVersions = {
  since: async (slateId, number) => (await SlateOperationRuns.rawCollection().find({ slateId, 'restored.all': { $gt: number } }, { projection: { restored: 1 } }).toArray()).map((run) => run.restored),
  last: async (slateId, number, userId) => (await SlateOperationRuns.rawCollection().find({ slateId, 'restored.all': { $gt: number }, 'restored.notesBack': { $ne: true }, userId: { $ne: userId } }, { projection: { userId: 1, tokenId: 1, createdAt: 1 }, sort: { 'restored.all': -1 }, limit: 1 }).toArray())[0] ?? null,
  findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: { profile: 1, isAnonymous: 1, isDisabled: 1, classroom: 1, orgId: 1, isOrgOwner: 1, teams: 1 } }),
}

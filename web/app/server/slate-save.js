// The app's one save core (server/slate-save-core.mjs) over the real collections, and the event
// log it appends to. Every server writer of slate content imports `slateSaveCore` from here.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Comments, SlateSnapshots, Slates } from '../imports/api/common/models'
import { createSlateSaveCore } from './slate-save-core.mjs'
import { growthAgentSlateMade, growthFormatMade, growthMade, growthSaved, growthStep } from './growth/meteor'
import { classSlates } from './classroom/outside-search-meteor.js'
import { createEmptiedKeeper } from './slate-versions/emptied.mjs'
import { createAutoKeeper } from './slate-versions/auto.mjs'
import { emptiedSeen } from './slate-versions/emptied-for.mjs'
import { keepsVersions } from '../imports/api/common/kept-versions-flag.mjs'
import { isOutsideAgent } from './growth/adoption-core.mjs'
import { agentMadeName, withAgentMade } from '../imports/api/common/agent-made.mjs'
import { audit, auditContext, viaOf } from './audit/recorder.mjs'
import { ownTeam } from './teams/own-team-meteor.js'
import { slateWriteEntries } from './audit/slate-entries.mjs'
import { releaseUploads } from './upload-removal'
import { recipeHooks } from './recipes-hooks.mjs'
import { createBoardChangeKeeper } from './board-changes/core.mjs'
import { createNoteWordsKeeper } from './common/note-words-kept.mjs'

// One row per save: { _id: slateId:revision, slateId, revision, at, source, actor, notes, fields }.
export const SlateEvents = new Mongo.Collection('slateEvents')

// A save that took away all of a slate's notes, or most of them: the slate as it was stays as a version for three days.
const seen = emptiedSeen({ findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: { classroom: 1, teams: 1 } }), classSlates })
const keepEmptied = createEmptiedKeeper({
  snapshots: SlateSnapshots.rawCollection(),
  slates: Slates.rawCollection(),
  seen,
  onError: (error, slateId) => console.error('slate not kept before it was emptied', slateId, error?.message ?? error),
})

// And while a slate is worked on, it is kept as it was once in ten minutes, unless the operator turned that off (settings.slateVersions).
const keepAuto = createAutoKeeper({
  snapshots: SlateSnapshots.rawCollection(),
  slates: Slates.rawCollection(),
  seen,
  onError: (error, slateId) => console.error('no version kept of a slate', slateId, error?.message ?? error),
})

// Who changed what on a slate's boards (server/board-changes): read in Versions, under Changes, and by agents (versions.list).
export const BoardChanges = new Mongo.Collection('boardChanges')
const keepBoardChanges = createBoardChangeKeeper({
  rows: BoardChanges.rawCollection(),
  onError: (error, slateId) => console.error('board change not noted', slateId, error?.message ?? error),
})

// A comment on a note this save takes away keeps what the note said.
const keepNoteWords = createNoteWordsKeeper({
  comments: Comments.rawCollection(),
  onError: (error, slateId) => console.error('comments not told what their note said', slateId, error?.message ?? error),
})

// The activity log: a slate created, copied, renamed or edited, whichever door it came through.
// A save inside a transaction is written only once the action that ran it succeeds (deferred).
// Not awaited: the save answers without waiting for the log.
const logSlateWrite = (change) => {
  // Not awaited either, and it never rejects.
  keepEmptied(change)
  if (keepsVersions(Meteor.settings)) keepAuto(change)
  keepNoteWords(change)
  // (awaited only in a caller's transaction, whose write it is part of; it never rejects either)
  const noted = keepBoardChanges(change)
  for (const [entry, options] of slateWriteEntries(change)) {
    audit.record(entry, { ...options, deferred: Boolean(change.session) })
  }
  // A person's or guest's own work counts as activation when it happens (growth/adoption-core.mjs activatingSave); a save
  // inside a caller's transaction is left to the account's next report.
  if (change.kind === 'saved' && !change.session) growthSaved(change)
  // Recipes that keep this slate in step with a file hear of the save (not awaited; a slate no
  // recipe watches costs a cached lookup).
  if (change.kind === 'saved' && change.slate?.shareId) recipeHooks.slateSaved({ shareId: change.slate.shareId, actor: change.actor || null })
  return change.session ? noted : undefined
}

// A slate a person or guest made counts towards the growth funnel's "first slate" (server/growth,
// Slatebox Cloud only). Inside a caller's transaction it is left to the account's next report.
// A slate an agent made is noted (growthAgentSlateMade), so the funnel can tell whether a person opens it.
const countingFirstSlate = (core) => ({
  ...core,
  async create(given) {
    // a slate an outside agent makes is marked with the agent's name, and no other create carries the mark (agent-made.mjs)
    const outside = isOutsideAgent(given?.actor)
    const request = given?.row ? { ...given, row: withAgentMade(given.row, outside ? agentMadeName(given.actor.tokenName) : null) } : given
    const result = await core.create(request)
    const actor = request?.actor
    if (result?.created && !request.session && (actor?.kind === 'person' || actor?.kind === 'guest')) {
      growthStep(actor.userId, 'slate')
      // and the account's first thing made: the writer and the template it started from (never its content)
      growthMade(actor.userId, request.row, request.source)
    }
    // and a slate an outside agent made (MCP, the API or a script; not Ask Slatebox or the Slatebox agent): whether a
    // person ever opens it (growth/adoption-core.mjs)
    if (result?.created && isOutsideAgent(actor) && result.slate?._id) {
      const context = auditContext()
      growthAgentSlateMade({ slateId: String(result.slate._id), via: viaOf(context?.principal, context), ownerId: actor?.userId || null })
      if (!request.session) growthFormatMade(actor?.userId, request.row, result.slate._id)
    }
    return result
  },
})

// A slate a token makes for its person is its own team's: they may have opened another while it was made. (In a project: the project's.)
function inItsTeam(row) {
  const team = row?.userId && row.orgId && !row.projectId ? ownTeam.runningTeam(row.userId) : undefined
  if (team === undefined || team === row.orgId) return row
  const { orgId: _open, ...rest } = row
  return { ...rest, ...(team && { orgId: team }) }
}

// Whether whoever asked may still act is asked once more right before a slate is written (actions/registry.mjs stands).
const stillStanding = (core) => ({
  ...core,
  async save(request) { await auditContext()?.stands?.(); return core.save(request) },
  async create(request) { await auditContext()?.stands?.(); return core.create({ ...request, row: inItsTeam(request.row) }) },
})

export const slateSaveCore = stillStanding(countingFirstSlate(createSlateSaveCore({
  slates: Slates.rawCollection(),
  events: SlateEvents.rawCollection(),
  onEventError: (error, row) => console.error('slate event not logged', row.slateId, row.revision, error.message),
  onWrite: logSlateWrite,
  // a deleted photo note's file: removed after the grace period, when nothing names it (upload-removal.mjs)
  onReleased: (keys) => releaseUploads(keys),
})))

Meteor.startup(async () => {
  await SlateEvents.rawCollection().createIndex({ slateId: 1, revision: 1 }, { unique: true })
})

// The same core for a save the page reads straight back: an interactive slate's model
// (creativeSlates.save and .play), whose Undo and next request are made on the revision the save
// answers. Its writes go through Meteor's own collection methods, which join the running method's
// write fence: the method's `updated` waits until the publications watching the slate have taken
// the change, as production's interactive save (Slates.updateAsync) always did. Without it the
// save answered about 100 ms before its watchers had the change. A write inside a caller's
// transaction stays raw (Meteor's methods take no session). scripts/slate-save-fence.live.test.mjs
const raw = Slates.rawCollection()
export const fencedSlateSaveCore = stillStanding(countingFirstSlate(createSlateSaveCore({
  slates: {
    findOne: (filter, options) => raw.findOne(filter, options),
    async updateOne(filter, update, options) {
      if (options?.session) return raw.updateOne(filter, update, options)
      return { matchedCount: await Slates.updateAsync(filter, update) }
    },
    async insertOne(doc, options) {
      if (options?.session) return raw.insertOne(doc, options)
      return { insertedId: await Slates.insertAsync(doc) }
    },
  },
  events: SlateEvents.rawCollection(),
  onEventError: (error, row) => console.error('slate event not logged', row.slateId, row.revision, error.message),
  onWrite: logSlateWrite,
  // a deleted photo note's file: removed after the grace period, when nothing names it (upload-removal.mjs)
  onReleased: (keys) => releaseUploads(keys),
})))

// agentSuggestions.forSlate(shareId): what agents suggested on a slate and each agent's recent
// activity, for anyone who may read it (the check creativeSlates.state makes), as publicAction
// gives it (no account, token or run ids), and the slate's agent controls (paused, who edits
// directly). Every screen draws the waiting ones as ghosts (an answer shown only to the person who
// asked, onlyFor, is sent to that person alone); Keep and Discard are shown only to
// people who may edit, and the server checks that again (suggestions.decide).
import { Meteor } from 'meteor/meteor'
import { AgentSuggestions } from '../../imports/api/common/models'
import { editDirectlyEnabled } from '../../imports/api/common/agent-settings.mjs'
import { followReading } from '../link-protection/live-recheck-meteor'
import { followSlate } from '../link-protection/slate-marks-meteor'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { followReader } from '../common/outside-names-meteor'
import { AgentSlateControls, suggestions } from './suggestions-meteor'
import { pageActions, readerOf, shownTo, waitingPrints } from './suggestions.mjs'
import { suggestedForReader } from '../common/slate-for-reader.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'

const COLLECTION = 'agentSuggestions'
export const CONTROLS_ID = 'controls'

async function read(shareId, userId) {
  const access = await resolvePresentationSlate(shareId, userId)
  const slate = access?.slateBase
  if (!slate?._id) return null
  const [all, set, mine, reader] = await Promise.all([suggestions.list(slate._id), suggestions.controlsOf(slate._id), suggestions.agentsOf(slate._id, userId), readerOf(suggestions, slate, userId)])
  // (a course's knowledge check: nothing suggested on a note this person still waits for)
  const { slate: seen } = await checkCopies.open(slate, userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } }) : null, { canEdit: Boolean(access.canEdit) })
  const actions = (await reader.actions(shownTo(all, userId))).map((action) => suggestedForReader(seen, action))
  const controls = reader.controls(set)
  // (of what is stored, before anything is left out for this reader: what the page's Keep sends back)
  const prints = new Map(access.canEdit ? all.map((doc) => [doc._id, waitingPrints(doc)]) : [])
  const editDirectly = editDirectlyEnabled(Meteor.settings)
  return {
    slateId: slate._id,
    sharingRevision: slate.sharingRevision,
    rows: [
      // mine: this subscriber's own agents (they may let those edit directly); owner: the slate is theirs (any agent).
      { _id: CONTROLS_ID, paused: controls.paused, pausedBy: controls.pausedBy, modes: editDirectly ? controls.modes : {}, modeBy: editDirectly ? controls.modeBy : {}, editDirectly, mine, owner: Boolean(userId && slate.userId === userId) },
      ...pageActions(actions, { canEdit: Boolean(access.canEdit), nodes: seen.nodes, all }).map((action) => ({ _id: action.actionId, ...action, ...(prints.get(action.actionId)?.length && { prints: prints.get(action.actionId) }) })),
    ],
  }
}

Meteor.publish('agentSuggestions.forSlate', async function (shareId) {
  if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return this.ready()
  const userId = this.userId
  const first = await read(shareId, userId)
  if (!first) return this.ready()
  const shown = new Map()
  let stopped = false, running = false, again = false, unread = null, reads = true
  const handles = []
  this.onStop(() => { stopped = true; handles.forEach((handle) => handle.stop()) })
  const send = (rows) => {
    const next = new Map(rows.map(({ _id, ...fields }) => [_id, fields]))
    for (const id of shown.keys()) if (!next.has(id)) { this.removed(COLLECTION, id); shown.delete(id) }
    for (const [id, fields] of next) {
      const json = JSON.stringify(fields)
      if (!shown.has(id)) this.added(COLLECTION, id, fields)
      else if (shown.get(id) !== json) this.changed(COLLECTION, id, fields)
      shown.set(id, json)
    }
  }
  const refresh = async () => {
    if (stopped) return
    if (running) { again = true; return }
    running = true
    try {
      do {
        again = false
        const result = await read(shareId, userId)
        unread = null
        reads = Boolean(result)
        if (stopped) return
        // Access gone (unshared, made private): nothing more, and no ghost left on screen.
        send(result ? result.rows : [])
      } while (again && !stopped)
    } catch (error) {
      unread = error
      console.error('[suggestions] publication', error?.message)
    } finally { running = false }
  }
  const refreshed = async () => { await refresh(); if (unread) throw unread; if (reads) reading.again() }
  // a link's end date, and a link its recipe opened, mark nothing on the slate when they end
  const reading = followReading(this, { _id: first.slateId }, refresh)
  send(first.rows)
  // out of the team, or in: the names are read again
  await followReader(this, { _id: first.slateId }, null, refresh)
  if (stopped) return undefined
  const cursors = [
    AgentSuggestions.find({ slateId: first.slateId }, { fields: { _id: 1, updatedAt: 1 } }),
    AgentSlateControls.find({ _id: first.slateId }),
  ]
  for (const cursor of cursors) {
    const handle = await cursor.observeChangesAsync({ added: refresh, changed: refresh, removed: refresh })
    if (stopped) { handle.stop(); return undefined }
    handles.push(handle)
  }
  // its sharing changed, or someone left the team: read again, as whoever they are now
  const slate = await followSlate({ _id: first.slateId, sharingRevision: first.sharingRevision }, ['userId', 'orgId', 'projectId', 'sharingRevision', 'options.isPrivate', 'options.isUnlisted', 'options.isPublic'], refreshed, { userId, every: () => reads && !reading.open() })
  if (stopped) { slate.stop(); return undefined }
  handles.push(slate)
  reading.again()
  refresh() // what changed while this was set up
  this.ready()
  return undefined
})

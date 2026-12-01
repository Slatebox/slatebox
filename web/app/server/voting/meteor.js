// Dot voting and the shared timer, the Meteor side (core.mjs is the store; server/actions/votes.mjs
// the votes.* and timer.set actions every surface calls).
//
// votes.forSlate(shareId): what this screen may see of the slate's vote and timer, for anyone who
// may read the slate (the check creativeSlates.state makes), as one row made by voteView for this
// viewer: their own dots, how many have voted and, after the reveal, the tallies. Nobody's dots
// reach another screen. The row says too whether this viewer may vote and run the session, and the
// server's time, so a countdown reads the same on every screen.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { voteView } from '../../imports/api/common/voting.mjs'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { canCommentSlate } from '../common/slate-access'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createVoting } from './core.mjs'

export const SlateVotes = new Mongo.Collection('slateVotes')
export const voting = createVoting({ collection: SlateVotes.rawCollection(), newId: () => Random.id() })

// A deleted slate's vote and timer go with it; a deleted account's dots and name leave every vote.
addRemovalHooks({
  slatesRemoved: (ids) => SlateVotes.rawCollection().deleteMany({ _id: { $in: ids } }),
  async accountRemoved(userId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) return
    const raw = SlateVotes.rawCollection()
    await raw.updateMany({ [`round.ballots.${userId}`]: { $exists: true } }, { $unset: { [`round.ballots.${userId}`]: '' }, $inc: { rev: 1 } })
    await raw.updateMany({ 'round.startedById': userId }, { $set: { 'round.startedById': null, 'round.startedBy': '' }, $inc: { rev: 1 } })
  },
})

const VIEWS = 'slateVoteViews'

async function read(shareId, userId) {
  const access = await resolvePresentationSlate(shareId, userId)
  const slate = access?.slateBase
  if (!slate?._id) return null
  const canRun = Boolean(access.canEdit)
  const canVote = Boolean(userId && (canRun || (await canCommentSlate(userId, slate))))
  const doc = await voting.read(slate._id)
  const now = Date.now()
  return { slateId: slate._id, row: { ...voteView(doc, userId, { now, nodes: slate.nodes || [] }), canVote, canRun, serverNow: now } }
}

Meteor.publish('votes.forSlate', async function (shareId) {
  if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return this.ready()
  const userId = this.userId
  const first = await read(shareId, userId)
  if (!first) return this.ready()
  let shown = null
  let stopped = false
  let running = false
  let again = false
  let handle = null
  this.onStop(() => { stopped = true; handle?.stop() })
  const send = (row) => {
    if (!row) {
      if (shown) this.removed(VIEWS, shareId)
      shown = null
      return
    }
    const { serverNow, ...rest } = row
    const json = JSON.stringify(rest)
    if (shown === null) this.added(VIEWS, shareId, row)
    else if (shown !== json) this.changed(VIEWS, shareId, row)
    shown = json
  }
  const refresh = async () => {
    if (stopped) return
    if (running) { again = true; return }
    running = true
    try {
      do {
        again = false
        const result = await read(shareId, userId)
        if (stopped) return
        // Access gone (unshared, made private): nothing more.
        send(result ? result.row : null)
      } while (again && !stopped)
    } catch (error) {
      console.error('[votes] publication', error?.message) // eslint-disable-line no-console
    } finally { running = false }
  }
  send(first.row)
  handle = await SlateVotes.find({ _id: first.slateId }, { fields: { rev: 1 } }).observeChangesAsync({ added: refresh, changed: refresh, removed: refresh })
  if (stopped) handle.stop()
  this.ready()
  return undefined
})

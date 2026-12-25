// Dot voting and the shared timer, the Meteor side (core.mjs is the store; server/actions/votes.mjs
// the votes.* and timer.set actions every surface calls).
//
// votes.forSlate(shareId): what this screen may see of the slate's vote and timer, for anyone who
// may read the slate (the check creativeSlates.state makes), as one row made by voteView for this
// viewer: their own dots, how many have voted and, after the reveal, the tallies. Nobody's dots
// reach another screen. The row says too whether this viewer may vote and run the session, and the
// server's time, so a countdown reads the same on every screen. Kept cheap under load by feed.mjs:
// access once a minute, changes batched, the notes' words read only after the reveal.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { Slates } from '../../imports/api/common/models'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { canCommentSlate } from '../common/slate-access'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { followReading } from '../link-protection/live-recheck-meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createVoting } from './core.mjs'
import { createVoteFeed } from './feed.mjs'
import { VOTABLE_FIELDS, votableNotes } from './notes.mjs'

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

// Who this viewer is on the slate: worked out when the screen subscribes and every minute after
// (feed.mjs), never on each dot.
async function accessOf(shareId, userId) {
  const access = await resolvePresentationSlate(shareId, userId, true, null, { inPage: true })
  const slate = access?.slateBase
  if (!slate?._id) return null
  const canRun = Boolean(access.canEdit)
  const canVote = Boolean(userId && (canRun || (await canCommentSlate(userId, slate, { inPage: true }))))
  // asking the Slatebox agent takes a right of one's own: by a project's link alone the page doesn't offer it
  const canAsk = canRun && Boolean((await resolvePresentationSlate(shareId, userId))?.canEdit)
  // (a course's knowledge check: a note this person still waits for is not in the results, as votes.get leaves it out)
  const held = await checkCopies.hiddenFrom(slate, userId ? await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } }) : null, { canEdit: canRun })
  return { slateId: slate._id, canVote, canRun, canAsk, held }
}

// The notes' ids and words, and the board cards, only (after the reveal): never the whole slate.
const notesOf = async (slateId) => votableNotes(await Slates.findOneAsync({ _id: slateId }, { fields: VOTABLE_FIELDS }))

Meteor.publish('votes.forSlate', async function (shareId) {
  if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return this.ready()
  let shown = null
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
  let held = null
  const feed = createVoteFeed({
    userId: this.userId,
    access: async () => {
      const who = await accessOf(shareId, this.userId)
      held = who?.held ?? null
      return who
    },
    readVotes: (slateId) => voting.read(slateId),
    readNotes: async (slateId) => (await notesOf(slateId)).filter((node) => !held?.has(node.options.id)),
    send,
    onError: (error) => console.error('[votes] publication', error?.message), // eslint-disable-line no-console
  })
  let handle = null
  this.onStop(() => { feed.stop(); handle?.stop() })
  if (!(await feed.start())) return this.ready()
  // (one who may read it again is found by the feed's own question, once a minute)
  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()
  handle = await SlateVotes.find({ _id: feed.slateId }, { fields: { rev: 1 } }).observeChangesAsync({ added: feed.changed, changed: feed.changed, removed: feed.changed })
  this.ready()
  return undefined
})

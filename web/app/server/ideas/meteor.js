// Private ideas, the Meteor side (core.mjs is the store; server/actions/ideas.mjs the ideas.* actions
// every surface calls).
//
// ideas.forSlate(shareId): what this screen may see of the slate's private round, for anyone who may
// read the slate, as one row made by ideasView for this viewer: their own ideas and how many are in.
// Nobody's words reach another screen before the reveal. The row says too whether this viewer may add
// ideas and run the round. Kept cheap by feed.mjs.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { resolvePresentationSlate } from '../methods/creative-slates'
import { canCommentSlate } from '../common/slate-access'
import { followReading } from '../link-protection/live-recheck-meteor'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { createIdeas } from './core.mjs'
import { createIdeasFeed } from './feed.mjs'

export const SlateIdeas = new Mongo.Collection('slateIdeas')
export const ideas = createIdeas({ collection: SlateIdeas.rawCollection(), newId: () => Random.id() })

// A deleted slate's round goes with it; a deleted account's private ideas and name leave every round.
addRemovalHooks({
  slatesRemoved: (ids) => SlateIdeas.rawCollection().deleteMany({ _id: { $in: ids } }),
  async accountRemoved(userId) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(userId)) return
    const raw = SlateIdeas.rawCollection()
    await raw.updateMany({ 'round.ideas.by': userId }, { $pull: { 'round.ideas': { by: userId } }, $inc: { rev: 1 } })
    await raw.updateMany({ 'round.startedById': userId }, { $set: { 'round.startedById': null, 'round.startedBy': '' }, $inc: { rev: 1 } })
  },
})

const VIEWS = 'slateIdeaViews'

async function accessOf(shareId, userId) {
  const access = await resolvePresentationSlate(shareId, userId, true, null, { inPage: true })
  const slate = access?.slateBase
  if (!slate?._id) return null
  const canRun = Boolean(access.canEdit)
  const canWrite = Boolean(userId && (canRun || (await canCommentSlate(userId, slate, { inPage: true }))))
  // asking the Slatebox agent takes a right of one's own: by a project's link alone the page doesn't offer it
  const canAsk = canRun && Boolean((await resolvePresentationSlate(shareId, userId))?.canEdit)
  return { slateId: slate._id, canWrite, canRun, canAsk }
}

Meteor.publish('ideas.forSlate', async function (shareId) {
  if (typeof shareId !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(shareId)) return this.ready()
  let shown = null
  const send = (row) => {
    if (!row) {
      if (shown) this.removed(VIEWS, shareId)
      shown = null
      return
    }
    const json = JSON.stringify(row)
    if (shown === null) this.added(VIEWS, shareId, row)
    else if (shown !== json) this.changed(VIEWS, shareId, row)
    shown = json
  }
  const feed = createIdeasFeed({
    userId: this.userId,
    access: () => accessOf(shareId, this.userId),
    readIdeas: (slateId) => ideas.read(slateId),
    send,
    onError: (error) => console.error('[ideas] publication', error?.message), // eslint-disable-line no-console
  })
  let handle = null
  this.onStop(() => { feed.stop(); handle?.stop() })
  if (!(await feed.start())) return this.ready()
  // (one who may read it again is found by the feed's own question, once a minute)
  followReading(this, { _id: feed.slateId }, feed.recheck, { inPage: true }).again()
  handle = await SlateIdeas.find({ _id: feed.slateId }, { fields: { rev: 1 } }).observeChangesAsync({ added: feed.changed, changed: feed.changed, removed: feed.changed })
  this.ready()
  return undefined
})

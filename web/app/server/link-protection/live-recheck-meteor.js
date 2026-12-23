// The Meteor side of live-recheck.mjs: a slate's subscription (comments, chat, agent runs,
// transcripts, the names beside comments) stops when the slate's sharing changes so that this
// person may no longer read it, or when its link's end date passes. A change whose notice was lost is found by the regular
// pass (slate-marks-meteor.js).
import { Meteor } from 'meteor/meteor'
import { SlateAccess } from '../../imports/api/common/models'
import { canReadSlate, findSlate } from '../common/slate-access'
import { nextLinkEnd, watchSlateAccess } from './live-recheck.mjs'
import { followSlate } from './slate-marks-meteor'

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
// may: the right the publication asked for when it is more than reading: (userId, slate) => whether they still have it.
export async function keepSlateReadable(sub, slate, { architectureLink = false, may = null } = {}) {
  if (!slate?._id) return
  // the owner always reads their own slate (until it is deleted: the publication then has nothing)
  if (sub.userId && slate.userId === sub.userId) return
  const slateId = slate._id
  const mayRead = async (options) => canReadSlate(sub.userId, await findSlate({ slateId }), options)
  // let in by a Living architecture slate's link alone: that rests on its recipe's own record, which marks no slate and
  // shows in no print, so every regular pass asks
  let byRecipe = false
  if (architectureLink && !may && slate.projectId && !slate.options?.isPublic) {
    canReadSlate(sub.userId, slate).then((without) => { byRecipe = !without }, () => { byRecipe = true })
  }
  await watchSlateAccess({
    observe: (check) => followSlate(slate, ['sharingRevision'], check, { userId: sub.userId || null, every: () => byRecipe }),
    nextEnd: async () => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
    mayRead: async () => (may ? may(sub.userId, await findSlate({ slateId })) : mayRead({ architectureLink })),
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
    setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
    clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
  })
}

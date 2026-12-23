// The Meteor side of live-recheck.mjs: a slate's subscription (comments, chat, agent runs,
// transcripts, the names beside comments) stops when the slate's sharing changes so that this
// person may no longer read it, or when its link's end date passes.
import { Meteor } from 'meteor/meteor'
import { SlateAccess, Slates } from '../../imports/api/common/models'
import { canReadSlate, findSlate } from '../common/slate-access'
import { nextLinkEnd, watchSlateAccess } from './live-recheck.mjs'
import { regularPass } from './regular-pass-meteor'
import { followSlate } from './slate-marks-meteor'

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
// may: the right the publication asked for when it is more than reading: (userId, slate) => whether they still have it.
export async function keepSlateReadable(sub, slate, { architectureLink = false, may = null } = {}) {
  if (!slate?._id) return
  // the owner always reads their own slate (until it is deleted: the publication then has nothing)
  if (sub.userId && slate.userId === sub.userId) return
  const slateId = slate._id
  const watcher = await watchSlateAccess({
    observe: (onChange) => followSlate(slateId, ['sharingRevision'], onChange),
    nextEnd: async () => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
    mayRead: async () => (may ? may(sub.userId, await findSlate({ slateId })) : canReadSlate(sub.userId, await findSlate({ slateId }), { architectureLink })),
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
    setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
    clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
  })
  // access that ended after the publication asked and before the slate was followed: its mark has moved on since
  const now = await Slates.findOneAsync({ _id: slateId }, { fields: { sharingRevision: 1 } })
  if (!now || now.sharingRevision !== slate.sharingRevision) await watcher.check()
  // on a school's slate, also asked again by this server's regular pass, in case the notice of a change was lost
  // (regular-pass.mjs)
  const unwatch = await regularPass.add({ slate, userId: sub.userId || null }, watcher.check)
  sub.onStop(unwatch)
}

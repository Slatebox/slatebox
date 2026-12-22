// The Meteor side of live-recheck.mjs: a slate's subscription (comments, chat, agent runs,
// transcripts, the names beside comments) stops when the slate's sharing changes so that this
// person may no longer read it, or when its link's end date passes. A change whose notice was lost is found by the regular
// pass (slate-marks-meteor.js).
import { Meteor } from 'meteor/meteor'
import { SlateAccess } from '../../imports/api/common/models'
import { canReadSlate, findSlate } from '../common/slate-access'
import { nextLinkEnd, slateStillReadable, watchSlateAccess } from './live-recheck.mjs'
import { followSlate } from './slate-marks-meteor'

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
// may: the right the publication asked for when it is more than reading: (userId, slate, how) => whether they still have it.
// projectKey, inPage: how the person came, as the publication asked with it (the key of a project's link, or that a page
// asks, so the project link they came by before counts). Every question is asked the same way. A project's link that is
// switched off, lowered or made new marks the project's slates, and the link and the visit are both in the print
// (common/relay-seat-prints.mjs), so neither needs a watch of its own; a visit that ends by its date shows there too.
export async function keepSlateReadable(sub, slate, { architectureLink = false, projectKey = null, inPage = false, may = null } = {}) {
  if (!slate?._id) return
  const how = { projectKey, inPage }
  const slateId = slate._id
  // In only by a Living architecture slate's link alone rests on its recipe's own record, which marks no slate and shows in
  // no print, so every regular pass must ask. byRecipe stays current through the questions (slateStillReadable's recipe());
  // the one-shot seed makes a feed that is link-only from the start asked before its first question, but it writes only
  // while no question has answered yet, so a slow seed cannot undo what a question already settled.
  let byRecipe = false
  let answered = false
  const recipe = (onlyByLink) => { byRecipe = onlyByLink; answered = true }
  if (architectureLink && !may && slate.projectId && !slate.options?.isPublic) {
    canReadSlate(sub.userId, slate, how).then((without) => { if (!answered) byRecipe = !without }, () => { if (!answered) byRecipe = true })
  }
  // While the slate is in the trash it is missing from findSlate, so its print does not change from pass to pass and the
  // print alone would never ask again. Ask every pass while it is gone, so an owner who keeps their own page through the
  // trash is re-confirmed, and a former owner (the slate taken by someone else, or deleted for good) ends at the next pass.
  let trashed = false
  const ownerWhileTrashed = async () =>
    (await SlateAccess.rawDatabase().collection('slateTrash').findOne({ _id: slateId }, { projection: { userId: 1 } }))?.userId ?? null
  await watchSlateAccess({
    observe: (check) => followSlate(slate, ['sharingRevision'], check, { userId: sub.userId || null, every: () => byRecipe || trashed }),
    nextEnd: async () => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
    mayRead: async () => {
      const fresh = await findSlate({ slateId })
      trashed = !fresh
      return slateStillReadable({
        sub,
        fresh,
        may: may && ((userId, record) => may(userId, record, how)),
        architectureLink,
        read: (record, options) => canReadSlate(sub.userId, record, { ...how, ...options }),
        ownerWhileTrashed,
        recipe,
      })
    },
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
    setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
    clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
  })
}

// The Meteor side of live-recheck.mjs: a slate's subscription (comments, chat, agent runs,
// transcripts, the names beside comments) stops when the slate's sharing changes so that this
// person may no longer read it, or when its link's end date passes.
import { Meteor } from 'meteor/meteor'
import { Permissions, ProjectAccess, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { canReadSlate, findSlate } from '../common/slate-access'
import { projectAccess } from '../projects/access-meteor'
import { linkOwnerFor } from '../sharing/link-owner'
import { nextLinkEnd, watchSlateAccess } from './live-recheck.mjs'
import { regularPass } from './regular-pass-meteor'

const driveIdOf = async (slate) => (slate?.projectId ? (await projectAccess.driveOf(slate.projectId))?._id ?? null : null)

/**
 * Whether sub's person may manage this slate's sharing (sharing/link-owner.js) and, while they may, a watch on all that
 * rests on: the slate, its project with its grants, and the person's teams. Once they may not, or the slate is in another
 * project (what is watched is then another's), sub stops; the page asks again and is sent what it may have now.
 */
export async function keepSlateManaged(sub, slateId) {
  const userId = sub.userId
  if (!await linkOwnerFor(slateId, userId)) return false
  const slate = await findSlate({ slateId })
  const driveId = await driveIdOf(slate)
  let ended = false
  sub.onStop(() => { ended = true })
  const watcher = await watchSlateAccess({
    observe: async (onChange) => {
      let started = false
      const heard = () => { if (started) onChange() }
      const each = { added: heard, changed: heard, removed: heard }
      const handles = await Promise.all([
        Slates.find({ _id: slateId }, { fields: { userId: 1, orgId: 1, projectId: 1, sharingRevision: 1 } }),
        Meteor.users.find({ _id: userId }, { fields: { orgId: 1, teams: 1 } }),
        ...(driveId ? [
          Projects.find({ _id: { $in: [...new Set([slate.projectId, driveId])] } }, { fields: { ownerId: 1, orgId: 1, rootId: 1, lastTerm: 1, sharingRevision: 1 } }),
          ProjectAccess.find({ projectId: driveId }, { fields: { kind: 1, role: 1, userId: 1, orgId: 1 } }), // bounded: a project's grants (projects/core.mjs grantsPerDrive)
          Permissions.find({ userId }, { fields: { claimId: 1, orgId: 1 } }), // bounded: one person's claims
        ] : []),
      ].map((cursor) => cursor.observeChangesAsync(each)))
      started = true
      return { stop: () => handles.forEach((handle) => handle.stop()) }
    },
    nextEnd: async () => null,
    mayRead: async () => Boolean(await linkOwnerFor(slateId, userId)) && await driveIdOf(await findSlate({ slateId })) === driveId,
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
  })
  const unwatch = await regularPass.add({ slate, userId }, watcher.check)
  sub.onStop(unwatch)
  // what changed while the watch was set up
  await watcher.check()
  return !ended
}

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
export async function keepSlateReadable(sub, slate, { architectureLink = false } = {}) {
  if (!slate?._id) return
  // the owner always reads their own slate (until it is deleted: the publication then has nothing)
  if (sub.userId && slate.userId === sub.userId) return
  const slateId = slate._id
  const watcher = await watchSlateAccess({
    observe: (onChange) => Slates.find({ _id: slateId }, { fields: { sharingRevision: 1 } })
      .observeChangesAsync({ changed: onChange, removed: onChange }),
    nextEnd: async () => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
    mayRead: async () => canReadSlate(sub.userId, await findSlate({ slateId }), { architectureLink }),
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
    setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
    clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
  })
  // on a school's slate, also asked again by this server's regular pass, in case the notice of a change was lost
  // (regular-pass.mjs)
  const unwatch = await regularPass.add({ slate, userId: sub.userId || null }, watcher.check)
  sub.onStop(unwatch)
}

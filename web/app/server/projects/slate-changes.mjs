// A project page's slate list, kept live: when someone else adds a slate to the project, takes one
// out, moves one between its folders or renames one, the open page lists it again. The publication
// sends no slates: one document per subscription, { _id: projectId, n }, whose n goes up on each such
// change, and the page asks slates.open again (DisplaySlates). Who may watch is who may list: the same
// listableProjectIds the list itself asks (a drive link's key included), so a watcher learns nothing
// the list would not tell them. Ordinary saves (content, lastSaved) are not watched: they would
// re-list on every keystroke anyone makes in the project.
//
// Pure so it is tested in node (scripts/project-slate-changes.test.mjs); server/projects/meteor.js
// binds it to Meteor.publish and the real Slates collection.

import { SLATE_CHANGES_COLLECTION, SLATE_CHANGES_PUBLICATION } from '../../imports/api/common/projectSlateChanges.mjs'

export { SLATE_CHANGES_COLLECTION, SLATE_CHANGES_PUBLICATION }
// The fields whose change re-lists the page: which project (folder) holds the slate, and its name.
export const WATCHED_SLATE_FIELDS = Object.freeze({ _id: 1, projectId: 1, 'options.name': 1 })
// Many changes at once (a manager moving 20 slates) re-list once.
export const SLATE_CHANGES_SETTLE_MS = 400

const isKey = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

/**
 * deps:
 *   userOf(userId)                          → the user row ({ _id, orgId }) or null
 *   listableProjectIds(user, projectId, o)  → the projects the page's list covers ([] when no role)
 *   shutSlates(user, projectIds, o)         → the ids of their slates the list leaves out for this person: a change to one of
 *                                             those re-lists nothing (project-access.mjs)
 *   observe(projectIds, callbacks)          → Promise<{ stop() }>: added/changed/removed on the slates
 *                                             in those projects (WATCHED_SLATE_FIELDS only)
 *   setTimer(fn, ms), clearTimer(handle)
 * → publish(context, projectId, input): context is a publication's this (userId, added, changed,
 *   ready, onStop, stop). Each re-list asks again who may list the project: one who lost access is
 *   stopped instead of told.
 */
export function createSlateChangesPublisher({ userOf, listableProjectIds, shutSlates = async () => [], observe, setTimer = setTimeout, clearTimer = clearTimeout, settleMs = SLATE_CHANGES_SETTLE_MS }) {
  return async function publish(context, projectId, input = {}) {
    if (!context.userId || !isKey(projectId)) return context.ready()
    const linkKey = isKey(input?.linkKey) ? input.linkKey : null
    const user = await userOf(context.userId)
    if (!user) return context.ready()
    const ids = await listableProjectIds(user, projectId, { linkKey })
    if (!ids.length) return context.ready()
    let n = 0
    let initial = true
    let timer = null
    let stopped = false
    let heard = [] // what changed since the last count: { id, kind }
    const shutNow = async (person, projectIds) => new Set(await shutSlates(person, projectIds, { linkKey, inPage: true }))
    let shut = await shutNow(user, ids)
    const bump = (kind) => (id) => {
      if (initial || stopped) return
      heard.push({ id, kind })
      if (timer) return
      timer = setTimer(async () => {
        timer = null
        if (stopped) return
        // Still one who may list it? Someone unshared (or whose link was turned off) while the page
        // is open stops hearing about the project's slates.
        const changes = heard
        heard = []
        let before = shut
        const still = await Promise.resolve(userOf(context.userId)).then(async (now) => {
          const listable = now ? await listableProjectIds(now, projectId, { linkKey }) : []
          if (listable.length) [before, shut] = [shut, await shutNow(now, listable)]
          return listable
        }).catch(() => [])
        if (stopped) return
        if (!still.length) {
          context.stop()
          return
        }
        // (a slate that was on their list and is shut now does go from it)
        if (changes.every(({ id, kind }) => (kind === 'removed' ? before : shut).has(id) && (kind !== 'changed' || before.has(id)))) return
        n += 1
        context.changed(SLATE_CHANGES_COLLECTION, projectId, { n })
      }, settleMs)
    }
    const handle = await observe(ids, { added: bump('added'), changed: bump('changed'), removed: bump('removed') })
    initial = false
    context.added(SLATE_CHANGES_COLLECTION, projectId, { n })
    context.ready()
    context.onStop(() => {
      stopped = true
      if (timer) clearTimer(timer)
      handle?.stop?.()
    })
    return undefined
  }
}

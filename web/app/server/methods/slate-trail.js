// Nested-slate navigation on the server (MIT): the trail above a slate and what its linked slates are
// (slates.trail), and a slate's parent set from its settings (slates.setParent). The rules are in
// server/common/slate-trail.mjs; every step asks openSlateRole, the canvas's own "may this person
// open this slate" answer, so a trail never names a slate its viewer could not open.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Slates } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { walkTrail, linkedSlates, parentAllowed, validShareId } from '../common/slate-trail.mjs'
import { slateOpenStores } from './slates'
import { trash } from '../trash/meteor'

const levelOf = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : null)

/** look(shareId) for the walk, as this caller sees each slate. */
function lookFor(user) {
  const cache = new Map()
  return async (shareId) => {
    if (cache.has(shareId)) return cache.get(shareId)
    let answer = null
    const opened = await openSlateRole(slateOpenStores, shareId, user).catch(() => null)
    if (opened?.slate && opened.accessLevel && opened.accessLevel !== 'NONE') {
      const o = opened.slate.options || {}
      answer = { readable: true, edit: opened.accessLevel === 'EDIT', name: String(o.name || '').slice(0, 120), level: levelOf(o.level), up: o.up || null }
    } else if (await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })) {
      answer = { readable: false }
    } else if (user?._id) {
      const trashed = await trash.lookup({ userId: user._id, kind: 'user' }, shareId).catch(() => null)
      if (trashed?.mayRestore) answer = { trash: true }
    }
    cache.set(shareId, answer)
    return answer
  }
}

Meteor.methods({
  /**
   * { shareId, links? } -> { trail: [{ shareId, name, level }] top first, ending with this slate,
   * links: [{ shareId, state: 'open'|'none'|'trash'|'deleted', name?, level? }] }
   */
  async [CONSTANTS.methods.slates.trail](opts) {
    const shareId = opts?.shareId
    if (!validShareId(shareId)) throw new Meteor.Error('invalid-argument', 'A slate is named by its share id.')
    const links = Array.isArray(opts?.links) ? opts.links.filter((id) => typeof id === 'string').slice(0, 40) : []
    const look = lookFor(await Meteor.userAsync())
    const trail = await walkTrail(look, shareId)
    if (!trail.length) return { trail: [], links: [] }
    return { trail, links: await linkedSlates(look, links) }
  },

  /** { shareId, parent: shareId | null }: the slate shown above this one when it is opened on its own. */
  async [CONSTANTS.methods.slates.setParent](opts) {
    const user = await Meteor.userAsync()
    if (!user?._id) throw new Meteor.Error('not-authorized', 'Sign in to set a parent slate.')
    const shareId = opts?.shareId
    const parent = opts?.parent ?? null
    if (!validShareId(shareId) || (parent !== null && !validShareId(parent))) throw new Meteor.Error('invalid-argument', 'A slate is named by its share id.')
    const look = lookFor(user)
    const here = await look(shareId)
    if (!here?.edit) throw new Meteor.Error('not-authorized', 'Only people who can edit this slate can set its parent.')
    if (!(await parentAllowed(look, shareId, parent))) throw new Meteor.Error('invalid-argument', 'That slate cannot be the parent: it is this slate, one below it, or not shared with you.')
    await Slates.updateAsync({ shareId }, parent ? { $set: { 'options.up': { shareId: parent } } } : { $unset: { 'options.up': '' } })
    return { ok: true }
  },
})

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.trail, connectionId: () => true }, 120, 60_000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.setParent, connectionId: () => true }, 30, 60_000)

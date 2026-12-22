// Nested-slate navigation on the server (MIT): what the actions trail.get and trail.setParent read and write
// (server/actions/slate-trail.mjs; the canvas calls them as Meteor methods of the same names). The rules are in
// server/common/slate-trail.mjs; every step asks the caller's own "may this person open this slate": the canvas's
// answer (openSlateRole) for a person or a guest, the token's (authorizeTokenForSlate) for an agent, so a trail never
// names a slate its reader could not open.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Slates } from '../../imports/api/common/models'
import CONSTANTS from '../../imports/api/common/constants'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { childLinksOf, linkOrigins } from '../../imports/api/common/slate-links.mjs'
import { slateOpenStores } from './slates'
import { trash } from '../trash/meteor'
import apiTokenService from '../api-token-auth.mjs'
import { tokenLike } from '../actions/principal.mjs'
import { slateHolds, trailAnswer, validShareId } from '../common/slate-trail.mjs'

const levelOf = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 40) : null)
let origins = null
const seen = (slate, edit) => {
  const o = slate.options || {}
  const nodes = Array.isArray(slate.nodes) ? slate.nodes : []
  if (!origins) origins = linkOrigins(Meteor.absoluteUrl())
  // the slates its notes open, not counting the one above it (the legend's "Up:" row): drawn as a pile (drill zoom)
  const inside = childLinksOf(nodes, origins, { exclude: [slate.shareId, o.up?.shareId] }).length
  return { readable: true, edit, name: String(o.name || '').slice(0, 120), level: levelOf(o.level), up: o.up || null, notes: nodes.length, inside, holds: slateHolds(slate) }
}

/** look(shareId) for the walk, as this caller sees each slate. inPage: a page asks, so the link of a slate's project counts. */
function lookFor(principal, { inPage = false } = {}) {
  const cache = new Map()
  const agent = principal?.kind === 'agent'
  let user
  return async (shareId) => {
    if (cache.has(shareId)) return cache.get(shareId)
    let answer = null
    if (agent) {
      const { slate, authorized, access } = await apiTokenService.authorizeTokenForSlate(tokenLike(principal), shareId, false).catch(() => ({}))
      if (slate && authorized) answer = seen(slate, Boolean(access?.canEdit))
      else if (slate) answer = { readable: false }
    } else {
      if (user === undefined) user = principal?.userId ? await Meteor.users.findOneAsync({ _id: principal.userId }) : null
      const opened = await openSlateRole(slateOpenStores, shareId, user, { inPage }).catch(() => null)
      if (opened?.slate && opened.accessLevel && opened.accessLevel !== 'NONE') answer = seen(opened.slate, opened.accessLevel === 'EDIT')
      else if (await Slates.findOneAsync({ shareId }, { fields: { _id: 1 } })) answer = { readable: false }
    }
    if (!answer && principal?.userId && !agent) {
      const trashed = await trash.lookup({ userId: principal.userId, kind: 'user' }, shareId).catch(() => null)
      if (trashed?.mayRestore) answer = { trash: true }
    }
    cache.set(shareId, answer)
    return answer
  }
}

export const slateTrail = {
  lookFor,
  setParent: (shareId, parent) => Slates.updateAsync({ shareId }, parent ? { $set: { 'options.up': { shareId: parent } } } : { $unset: { 'options.up': '' } }),
}

// Someone signed out (a public or unlisted slate opened by its link): trail.get needs a session, so the
// canvas asks here. The walk asks the canvas's own answer for a person with no account (openSlateRole with
// no user), so it names only slates anyone with their link opens; never for a session (trail.get is theirs).
Meteor.methods({
  async [CONSTANTS.methods.slates.trailVisitor](input) {
    if (this.userId) throw new Meteor.Error('signed-in', 'Signed in: ask trail.get.')
    if (!input || typeof input !== 'object' || !validShareId(input.shareId)) throw new Meteor.Error('invalid-argument', 'A slate is named by its share id.')
    const links = Array.isArray(input.links) ? input.links.slice(0, 40) : []
    return trailAnswer(lookFor(null), { shareId: input.shareId, links })
  },
})

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.trailVisitor, connectionId: () => true }, 120, 60_000)
// one for each slate opened signed out: ten classes of 35 behind one school address, six or seven slates each in an hour
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.trailVisitor, clientAddress: () => true }, 2400, 3_600_000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.trail, connectionId: () => true }, 120, 60_000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.slates.setParent, connectionId: () => true }, 30, 60_000)

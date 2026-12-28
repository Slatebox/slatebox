// users.createGuestFromLink: a guest for someone who came by a shared link (common/link-guests.mjs). The page names the
// link; only one that opens counts here, and for any other the page asks for an ordinary guest (users.createAnonymous).
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { automatedFromHeaders } from '../../imports/api/common/growth.mjs'
import { isGuestFrom } from '../../imports/api/common/guest-from.mjs'
import { LibraryItems, Slates } from '../../imports/api/common/models'
import { createGuestAccount, guestLoginToken, isStartKey } from '../common/accounts'
import { createLinkCheck } from '../common/link-guests.mjs'
import { takeLinkGuest } from '../common/link-guests-meteor'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { linkProtection } from '../link-protection/meteor'
import { projectsCore } from '../projects/meteor'
import { sharedLinks } from '../shared-links/meteor'
import { slateOpenStores } from './slates'

// what decides who opens a slate, and none of its notes: this is asked before anyone is signed in
const stores = { ...slateOpenStores, findSlate: (query) => Slates.findOneAsync(query, { fields: { shareId: 1, userId: 1, orgId: 1, projectId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1 } }) }
const opens = createLinkCheck({
  slate: (id) => openSlateRole(stores, id, null),
  gate: (key) => linkProtection.gate(key, null),
  project: (key) => projectsCore.resolveLink(key),
  library: (id) => LibraryItems.findOneAsync({ $or: [{ _id: id }, { slug: id }], status: 'published' }, { fields: { _id: 1 } }),
  shared: async (id) => { const opened = await sharedLinks.open(id); return opened.state === 'on' && sharedLinks.copyOf(opened) },
})

const name = CONSTANTS.methods.users.createGuestFromLink
Meteor.methods({
  async [name](opts) {
    check(opts, { from: Match.Where(isGuestFrom), startKey: Match.Where(isStartKey), referralCode: Match.Maybe(String) })
    if (this.userId) throw new Meteor.Error('signed-in', 'You are already signed in.')
    if (!await opens(opts.from)) throw new Meteor.Error('no-link', 'This link does not open.')
    await takeLinkGuest(this.connection)
    const { userId, email } = await createGuestAccount({ referralCode: opts.referralCode, startKey: opts.startKey })
    if (automatedFromHeaders(this.connection?.httpHeaders)) await Meteor.users.updateAsync({ _id: userId }, { $set: { automated: true } })
    return { email, token: await guestLoginToken(userId) }
  },
})

// Tries, right or wrong: a connection needs one; an address as many as may start (400 in 10 minutes), half as many again.
DDPRateLimiter.addRule({ type: 'method', name, connectionId: () => true }, 10, 60_000)
DDPRateLimiter.addRule({ type: 'method', name, clientAddress: () => true }, 600, 10 * 60_000)

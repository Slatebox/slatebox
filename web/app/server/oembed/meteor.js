// The Meteor side of oEmbed (core.mjs): the slate open rule asked for nobody signed in, the
// /present page's published deck, and this server's address. One instance, for the embeds.get
// action (server/actions/mount.js), the pages' discovery <link> (server/startup.js) and get_slate's
// embedUrl and oembedUrl (server/slate-read.mjs).
import { Meteor } from 'meteor/meteor'
import { SlateAccess, Slates } from '../../imports/api/common/models'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { slateOpenStores } from '../methods/slates'
import { publishedDeckOf } from '../methods/presentations'
import { createOembed } from './core.mjs'

const slateFields = { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } }

export const oembed = createOembed({
  origin: () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(),
  // Nobody signed in: what a frame on another site opens.
  openSlate: (key, projectKey) => openSlateRole(slateOpenStores, key, null, { projectKey }),
  async findSlateShareId(key) {
    const slate = await Slates.findOneAsync({ $or: [{ shareId: key }, { 'options.url_name': key }] }, { fields: { shareId: 1 } })
    if (slate) return slate.shareId
    const grant = await SlateAccess.findOneAsync({ accessKey: key }, { fields: { slateId: 1 } })
    if (!grant) return null
    return (await Slates.findOneAsync({ _id: grant.slateId }, { fields: { shareId: 1 } }))?.shareId ?? null
  },
  async publishedPresentation(shareId) {
    const slate = await Slates.findOneAsync({ shareId }, slateFields)
    return slate ? publishedDeckOf(slate) : null
  },
})

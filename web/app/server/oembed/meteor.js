// The Meteor side of oEmbed (core.mjs): the slate open rule asked for nobody signed in, the
// /present page's published deck, and this server's address. One instance, for the embeds.get
// action (server/actions/mount.js), the pages' discovery <link> (server/startup.js) and get_slate's
// embedUrl and oembedUrl (server/slate-read.mjs).
import { Meteor } from 'meteor/meteor'
import { SlateAccess, Slates } from '../../imports/api/common/models'
import { openSlateRole } from '../common/slate-open-role.mjs'
import { slateVisibility } from '../methods/slate-role.mjs'
import { slateOpenStores } from '../methods/slates'
import { withShownAuthor } from '../common/outside-names-meteor'
import { deckGivenOut, publishedDeckOf } from '../methods/presentations'
import { createOembed, embedKeyOf } from './core.mjs'

export const deckSlateFields = { fields: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1 } }

// Nobody signed in with no drive key has no drive role (projects/project-role.mjs), so the open rule
// is asked without the drive lookup: a private slate's page costs one read.
const nobodyStores = { ...slateOpenStores, projectRoleOf: null }

export const oembed = createOembed({
  origin: () => Meteor.settings.public?.baseUrl || Meteor.absoluteUrl(),
  // Nobody signed in: what a frame on another site opens.
  openSlate: (key, projectKey) => openSlateRole(projectKey ? slateOpenStores : nobodyStores, key, null, { projectKey }),
  async explainSlate(key) {
    let slate = await Slates.findOneAsync({ $or: [{ shareId: key }, { 'options.url_name': key }] }, { fields: { _id: 1, userId: 1, shareId: 1, options: 1 } })
    if (!slate) {
      const grant = await SlateAccess.findOneAsync({ accessKey: key }, { fields: { slateId: 1 } })
      if (!grant) return null
      slate = await Slates.findOneAsync({ _id: grant.slateId }, { fields: { _id: 1, userId: 1, shareId: 1, options: 1 } })
      if (!slate) return null
    }
    const visibility = slateVisibility(slate)
    const linkKey = visibility === 'unlisted' ? embedKeyOf(slate, await slateOpenStores.listGrants({ slateId: slate._id, type: visibility })) : null
    return { shareId: slate.shareId, visibility, linkKey }
  },
  listGrants: (query) => slateOpenStores.listGrants(query),
  async publishedPresentation(shareId) {
    const slate = await Slates.findOneAsync({ shareId }, deckSlateFields)
    return slate ? withShownAuthor(await deckGivenOut(await publishedDeckOf(slate)), slate) : null
  },
})

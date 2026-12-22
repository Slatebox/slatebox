// The Meteor side of seo/noindex-routes.mjs: when the app's page is about to be sent (server-render's onPageLoad, so
// only after every other handler passed the request on), it sets X-Robots-Tag on pages that are not content and
// answers 404 with a noindex tag for an address no client route serves. server/apiHooks.js imports it.
import { onPageLoad } from 'meteor/server-render'
import { Slates } from '../../imports/api/common/models'
import { projectAccess } from '../projects/access-meteor'
import { deckSlateFields } from '../oembed/meteor'
import { publishedDeckOf } from '../methods/presentations'
import { publicSlate } from '../common/share-image.mjs'
import { listedDeck, listedSlate } from './page-heads.mjs'
import { robotsOnPageLoad } from './noindex-routes.mjs'

// A slate's page may be listed when the slate is public and somebody named it (page-heads.mjs listedSlate), or
// when its Living architecture opens it to anyone and its owner let search engines list it (projects publicIndex).
async function indexableSlate(shareId) {
  const slate = await Slates.findOneAsync(
    { shareId },
    { fields: { _id: 1, projectId: 1, 'options.name': 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1 } }
  )
  if (!slate) return false
  if (listedSlate(slate)) return true
  if (!slate.projectId) return false
  const found = await projectAccess.slatePublicView(slate)
  return Boolean(found?.indexable)
}

// A slate's /present/<id> page may be listed when the deck its link plays was published as public and the slate is public
// (page-heads.mjs listedDeck). The deck is read only for a public slate, so any other costs one read.
async function indexableDeck(shareId) {
  const slate = await Slates.findOneAsync({ shareId }, deckSlateFields)
  return publicSlate(slate) ? listedDeck(slate, await publishedDeckOf(slate)) : false
}

onPageLoad(robotsOnPageLoad({ indexableSlate, indexableDeck }))

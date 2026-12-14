// The Meteor side of seo/noindex-routes.mjs: when the app's page is about to be sent (server-render's onPageLoad, so
// only after every other handler passed the request on), it sets X-Robots-Tag on pages that are not content and
// answers 404 with a noindex tag for an address no client route serves. server/apiHooks.js imports it.
import { onPageLoad } from 'meteor/server-render'
import { Slates } from '../../imports/api/common/models'
import { projectAccess } from '../projects/access-meteor'
import { robotsOnPageLoad } from './noindex-routes.mjs'

// A slate's page may be listed when the slate is public (the rule its share image and shell use, server/startup.js), or
// when its Living architecture opens it to anyone and its owner let search engines list it (projects publicIndex).
async function indexableSlate(shareId) {
  const slate = await Slates.findOneAsync(
    { shareId },
    { fields: { _id: 1, projectId: 1, 'options.isPublic': 1, 'options.isPrivate': 1, 'options.isUnlisted': 1 } }
  )
  if (!slate) return false
  const { isPublic, isPrivate, isUnlisted } = slate.options || {}
  if (isPublic && !isPrivate && !isUnlisted) return true
  if (!slate.projectId) return false
  const found = await projectAccess.slatePublicView(slate)
  return Boolean(found?.indexable)
}

onPageLoad(robotsOnPageLoad({ indexableSlate }))

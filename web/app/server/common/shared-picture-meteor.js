// The Meteor side of shared-picture.mjs: the app's slates, and its picture route.
import { Slates } from '../../imports/api/common/models'
import { createBudget } from '../attestations/routes.mjs'
import { checkCopies } from '../learn/check-copy-meteor.js'
import { requestBucket } from '../metering/client-address.mjs'
import { renderSvgToPng, SHARE_PICTURE } from './render-svg.mjs'
import { createSharedPictures, mountSharedPictures } from './shared-picture.mjs'

export const sharedPictures = createSharedPictures({
  slates: Slates.rawCollection(),
  start: checkCopies.start,
  render: async (svg) => (await renderSvgToPng(svg, { ...SHARE_PICTURE, maxInputBytes: 4 * 1024 * 1024 })).png,
})

/** GET /slate-picture/<id>/<state>.png */
export const mountSlatePictures = (app) => mountSharedPictures(app, { pictures: sharedPictures, addressOf: requestBucket, allowed: createBudget() })

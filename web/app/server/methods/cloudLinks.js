/* eslint-disable no-new */
// A slate's picture in the app's image store (a cloud link): utils.getCloudLink. Google Drive and
// Docs are the Google integration's (enterprise/server/google), not here.
import { Meteor } from 'meteor/meteor'
import { check } from 'meteor/check'
import { requireEditableSlate } from '../common/slate-access'
import { drawPicture } from '../common/picture-worker.mjs'
import { photoKind } from '../common/photo-clean.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { APILinks, Slates } from '../../imports/api/common/models'
import { storeExport, storeImage } from '../common/fileStore'
import { hostedDrawing } from '../common/hosted-drawing.mjs'
import { oneAtATime } from '../common/turns.mjs'
import { SvgSanitizeError } from '../../imports/api/common/export-svg-sanitize.mjs'
import { audit } from '../audit/recorder.mjs'

const method = {}

// A slate's SVG at its hosted link: { url, left }. It opens in the browser (stored-file-headers.mjs). It came from the browser, so
// it is written again from an allowlist before it is stored (export-svg-sanitize.mjs): only drawing, nothing that runs or
// loads from outside the file, and without the drawings that are more than a slate can draw at once (hosted-drawing.mjs). A
// picture that is too much as a whole stops here, and the one stored before stays.
async function hostSvg(slateId, sent, onRead) {
  const { svg, left } = await hostedDrawing(sent)
  return { url: await storeExport({ body: svg, key: `${slateId}_${Date.now()}.svg`, contentType: 'image/svg+xml', onRead }), left }
}
/** Characters past which a slate's SVG waits for the large one being read before it. */
const LARGE = 1_000_000
// One at a time for each person. And a large one holds memory while it is read, so the server reads one of those at a time,
// whoever sent it: the next begins when only the writing of it is left.
const hostSvgInTurn = (who, slateId, sent) => oneAtATime(`hosted link ${who}`, async () => {
  if (sent.length <= LARGE) return hostSvg(slateId, sent)
  let made
  await oneAtATime('a large hosted link', () => new Promise((next) => {
    made = hostSvg(slateId, sent, next)
    made.then(next, next)
  }))
  return made
}, { patience: 60_000 })

// async function deletePriorObjects(bucket, prefix) {
//   AWS.config.update({
//     accessKeyId: Meteor.settings.aws.accessKey,
//     secretAccessKey: Meteor.settings.aws.secretKey,
//   })

//   const s3 = new AWS.S3()

//   const listParams = {
//     Bucket: bucket,
//     Prefix: prefix,
//   }

//   const listedObjects = await s3.listObjectsV2(listParams).promise()

//   if (listedObjects.Contents.length === 0) return

//   const deleteParams = {
//     Bucket: bucket,
//     Delete: { Objects: [] },
//   }

//   listedObjects.Contents.forEach(({ Key }) => {
//     deleteParams.Delete.Objects.push({ Key })
//   })

//   await s3.deleteObjects(deleteParams).promise()

//   if (listedObjects.IsTruncated) await deletePriorObjects(bucket, prefix)
// }

// async function uploadImage(imgBuffer, slateId, isSvg, isTemplate) {
//   await deletePriorObjects(Meteor.settings.aws.imageBucket, slateId)

//   return new Promise((resolve, reject) => {
//     console.log('google image buffer', typeof imgBuffer, imgBuffer)
//     const slateStream = Readable.from([imgBuffer])
//     const fileId = isTemplate ? new Date().valueOf() : new Date().valueOf() // always adding timestamp to help with cache busting
//     const file = isSvg ? `${slateId}_${fileId}.svg` : `${slateId}_${fileId}.png`
//     const contentType = isSvg ? 'image/svg+xml' : 'image/png'

//     new streamingS3(
//       slateStream,
//       {
//         accessKeyId: Meteor.settings.aws.accessKey,
//         secretAccessKey: Meteor.settings.aws.secretKey,
//       },
//       {
//         Bucket: Meteor.settings.aws.imageBucket,
//         Key: file,
//         ContentType: contentType,
//       },
//       (e) => {
//         if (e) {
//           reject(e)
//         }
//         resolve(`${Meteor.settings.aws.cloudUrl}/${file}`)
//       }
//     )
//   })
// }

method[CONSTANTS.methods.utils.getCloudLink] = async (
  slateId,
  imgData,
  isSvg,
  _retiredFrame, // the template gallery's framed preview (retired)
  updateAPILink,
  forShare = false
) => {
  check(slateId, String)
  check(imgData, String)
  const user = await Meteor.userAsync()
  if (user) {
    // Only someone who may edit the slate sets its preview images.
    await requireEditableSlate(user._id, { slateId }, { inPage: true })
    if (imgData.length > 30 * 1024 * 1024) throw new Meteor.Error('too-large', 'That image is too large.')
    try {
      let slateImageUrl, left
      if (isSvg) {
        const hosted = await hostSvgInTurn(user._id, slateId, imgData)
        slateImageUrl = hosted.url
        left = hosted.left
      } else {
        // A PNG by its first bytes, as every client sends (up to 64 megapixels: slatePdf.js MAX_PNG_PIXELS).
        const bytes = Buffer.from(imgData.replace('data:image/png;base64,', '').trim(), 'base64')
        if (photoKind(bytes) !== 'png') {
          throw new Meteor.Error('invalid-image', 'That preview is not a PNG image.')
        }
        // A share card's picture (a public slate's link): small enough for every crawler (some stop at 5 MB).
        const { data } = await drawPicture(bytes, { who: user._id, maxPngInOrder: 68_000_000, failOn: 'warning', ...(forShare === true && { maxSide: 1200 }) })
        slateImageUrl = await storeImage(data, slateId, false, undefined, undefined, false, { asExport: true })
      }

      const slateUpdate = {
        'options.staticImage': slateImageUrl,
        'options.staticImageTimestamp': Date.now(),
      }

      // save static images to slate
      await Slates.updateAsync(
        { 'options.id': slateId },
        {
          $set: slateUpdate,
        }
      )

      if (updateAPILink) {
        const shareSlate = await Slates.findOneAsync(
          { 'options.id': slateId },
          { shareId: 1 }
        )
        // console.log('got shareSlate', slateId, shareSlate)
        if (shareSlate) {
          // console.log('udpating apilinks', slateImageUrl)
          await APILinks.updateAsync(
            { slateShareId: shareSlate.shareId },
            { $set: { imageUrl: slateImageUrl } },
            { multi: true }
          )
        }
      }

      // A picture a person chose to put at a public address (Export › cloud link); never a share card.
      if (forShare !== true && !updateAPILink) {
        const linked = await Slates.findOneAsync({ 'options.id': slateId }, { fields: { shareId: 1, orgId: 1, 'options.name': 1 } })
        if (linked?.shareId) {
          await audit.record({ action: 'sharing.cloudLink', target: { type: 'slate', id: linked.shareId, name: linked.options?.name }, slateId: linked.shareId, ...(linked.orgId && { orgId: linked.orgId }), details: { format: isSvg ? 'SVG' : 'PNG' } })
        }
      }

      return { slateImageUrl, ...(left && { left }) }
    } catch (err) {
      console.log('Err is ', err.message)
      if (err instanceof Meteor.Error) throw err
      if (err instanceof SvgSanitizeError) throw new Meteor.Error('invalid-image', 'That SVG could not be read.')
      if (err?.code === 'busy' || err?.code === 'too-many-pixels' || err?.code === 'too-much') throw new Meteor.Error(err.code, err.message)
      throw new Meteor.Error('cloud-link-failed', 'The cloud link could not be made. Try again.')
    }
  }
  return null
}

Meteor.methods(method)

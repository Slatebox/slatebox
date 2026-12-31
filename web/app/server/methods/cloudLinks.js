/* eslint-disable no-new */
// A slate's picture in the app's image store (a cloud link): utils.getCloudLink. Google Drive and
// Docs are the Google integration's (enterprise/server/google), not here.
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import { requireEditableSlate } from '../common/slate-access'
import { drawPicture } from '../common/picture-worker.mjs'
import { quizzesOn } from '../common/past-quizzes.mjs'
import { photoKind } from '../common/photo-clean.mjs'
import CONSTANTS from '../../imports/api/common/constants'
import { APILinks, Slates } from '../../imports/api/common/models'
import { storedFileKey, storeExport, storeImage } from '../common/fileStore'
import { PUBLIC_SLATE } from '../common/share-image.mjs'
import { slatePictures } from '../slate-own-picture-meteor'
import { removePreviewNow } from '../upload-removal'
import { hostedDrawing } from '../common/hosted-drawing.mjs'
import { inHostedTurn } from '../common/hosted-turns.mjs'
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

method[CONSTANTS.methods.utils.getCloudLink] = async function (
  slateId,
  imgData,
  isSvg,
  _retiredFrame, // the template gallery's framed preview (retired)
  updateAPILink,
  forShare = false,
  hid = [] // the notes its boards keep back that this picture leaves out, by the page that drew it
) {
  check(slateId, String)
  check(imgData, String)
  check(hid, Match.Where((ids) => Array.isArray(ids) && ids.length <= 2000 && ids.every((id) => typeof id === 'string' && id.length <= 200)))
  const user = await Meteor.userAsync()
  if (user) {
    // Only someone who may edit the slate sets its preview images.
    const drawn = await requireEditableSlate(user._id, { slateId }, { inPage: true })
    if (imgData.length > 30 * 1024 * 1024) throw new Meteor.Error('too-large', 'That image is too large.')
    try {
      let slateImageUrl, left
      if (isSvg) {
        // (what this page sends next, a save for one, does not wait for it)
        this.unblock()
        const hosted = await inHostedTurn({ who: user._id, size: imgData.length, connection: this.connection }, (read) => hostSvg(slateId, imgData, read))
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
        previewHid: hid,
        pictureQuizzes: quizzesOn(drawn),
        pictureFor: forShare === true ? 'link' : updateAPILink ? 'embed' : 'choice',
      }

      // save static images to slate
      const before = await Slates.findOneAsync({ 'options.id': slateId }, { fields: { pictureFor: 1, 'options.id': 1, 'options.staticImage': 1 } })
      const kept = await Slates.updateAsync(
        // (its sharing changed while the picture was on its way)
        { 'options.id': slateId, ...(forShare === true && PUBLIC_SLATE) },
        {
          $set: slateUpdate,
        }
      )
      if (forShare === true && !kept) {
        await removePreviewNow(storedFileKey(slateImageUrl))
        return null
      }
      await slatePictures.replaced(before, slateImageUrl)

      if (updateAPILink) {
        const shareSlate = await Slates.findOneAsync(
          { 'options.id': slateId },
          { shareId: 1 }
        )
        // console.log('got shareSlate', slateId, shareSlate)
        if (shareSlate?.shareId) {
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

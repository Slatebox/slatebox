// What /sbupload/image answers when reading or drawing the upload failed: { status, text }, or null
// for an error that is the server's own (logged, then a 500). Kept apart from the Meteor route so
// it can be tested.
import { SvgRenderError } from './render-svg.mjs'

export const UPLOAD_TOO_LARGE_TEXT = 'The file is larger than 20 MB.'
export const UPLOAD_ONE_FILE_TEXT = 'Send one file.'
export const UPLOAD_ABORTED_TEXT = 'The upload stopped before it finished.'

export function uploadErrorResponse(error) {
  // multer's own errors are about what the browser sent: a limit (LIMIT_*), a missing or odd field
  // name (MISSING_FIELD_NAME, INVALID_FIELD_NAME) or a stream the browser cut off (STREAM_DESTROYED).
  // Every one is the request's fault, never a server failure.
  if (error?.name === 'MulterError') {
    if (error.code === 'LIMIT_FILE_SIZE') return { status: 413, text: UPLOAD_TOO_LARGE_TEXT }
    if (error.code === 'STREAM_DESTROYED') return { status: 400, text: UPLOAD_ABORTED_TEXT }
    return { status: 400, text: UPLOAD_ONE_FILE_TEXT }
  }
  // An SVG that is too large, too slow or unreadable to draw (server/common/render-svg.mjs).
  if (error instanceof SvgRenderError) {
    // (worth trying again: it says nothing about the file)
    if (error.code === 'busy' || error.code === 'failed') return { status: 503, text: error.message }
    if (error.code === 'too-large') return { status: 413, text: error.message }
    return { status: 415, text: error.message }
  }
  return null
}

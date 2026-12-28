// POST /sbupload/attach: a file for the next message in Ask Slatebox, from the person's own page, as itself (the body is the
// file); its name and the slate it goes with are in the header x-slatebox-attach (base64url JSON { name, shareId }). It is
// judged by what it holds and kept (attachments.mjs); no word of it is read here and no agent is asked. The parts are the
// import's (diagram-import/road.mjs): the same places, the same line for large files, the same way to answer.
//
// In this order, so nothing is read for nothing: who sends it (the login token in a header, never a cookie, so no other site
// can make the browser send one), what is asked, how large it is, whether they may attach here (edit the slate, the agent
// theirs to use, room left), and only then the file. Runs without Meteor: the checks and the store are given (meteor.js).
import { answering, bytesOf, sizeOf } from '../diagram-import/road.mjs'
import { problem, toActionError } from '../actions/errors.mjs'
import { IMPORT_MAX_BYTES } from '../../imports/api/common/diagram-formats.mjs'
import { attachmentOf } from './attachments.mjs'
import { ChatFileError, refuseFile } from './kinds.mjs'

const HEADER = 'x-slatebox-attach'
const SHARE_ID = /^[A-Za-z0-9]{1,40}$/

function askedOf(req) {
  let input = null
  try {
    input = JSON.parse(Buffer.from(req.get(HEADER) || '', 'base64url').toString('utf8'))
  } catch { /* said below */ }
  const { name, shareId = null } = input && typeof input === 'object' ? input : {}
  if (typeof name !== 'string' || !name.trim() || name.length > 1000 || !(shareId === null || (typeof shareId === 'string' && SHARE_ID.test(shareId))))
    throw problem(400, 'invalid_request', 'Say the file\'s name in the X-Slatebox-Attach header.')
  return { name, shareId }
}

// The import's own refusals about a body, in this one's words.
const IN_WORDS = { diagram_too_large: 'file-size', diagram_empty: 'file-broken' }
const about = (name, work) => {
  const said = (error) => { throw IN_WORDS[error?.code] ? refuseFile(IN_WORDS[error.code], name) : error }
  try {
    const answer = work()
    return answer?.then ? answer.catch(said) : answer
  } catch (error) { return said(error) }
}

/**
 * signedInUser(req) → { _id } or null; mayAttach(userId, { name, shareId, size }) → { userId, guest, slateId, allowed(kind) }
 * or throws; keep: attachments.mjs; place, inHand: the import's.
 */
export function attachRoad({ signedInUser, mayAttach, keep, place, inHand, log = () => {} }) {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store, no-transform').set('X-Accel-Buffering', 'no')
    const answer = answering(req, res)
    try {
      const user = await signedInUser(req)
      if (!user) throw problem(401, 'sign_in', 'Sign in to attach a file.')
      const { name, shareId } = askedOf(req)
      const size = about(name, () => sizeOf(req))
      const who = await mayAttach(user._id, { name, shareId, size: size ?? 0 })
      let bytes = null
      const row = await inHand(req, { who: user._id, size: size ?? IMPORT_MAX_BYTES }, async () => { bytes = await about(name, () => bytesOf(req, size)) }, () =>
        place({ who: user._id, size: bytes.length }, () => {
          // (the person took it away while it waited)
          if (res.destroyed) throw problem(400, 'upload_cut', 'The file was not wanted any more.')
          return keep({ ...who, name, bytes })
        }))
      return answer(200, { result: attachmentOf(row) })
    } catch (error) {
      const known = error instanceof ChatFileError || (typeof error?.error === 'string' && typeof error.reason === 'string')
      const failure = known ? { status: error.status ?? error.details?.status ?? 403, code: error.code ?? error.error, message: error.reason ?? error.message, retryAfter: error.retryAfter, details: error.details } : toActionError(error)
      if (failure.status >= 500 && !known && failure !== error) log(error)
      return answer(failure.status, { error: {
        error: failure.code, reason: failure.message,
        details: { ...(failure.details && typeof failure.details === 'object' && failure.details), status: failure.status, ...(failure.retryAfter !== undefined && { retryAfter: failure.retryAfter }) },
      } })
    }
  }
}

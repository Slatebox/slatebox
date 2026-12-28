// POST /sbupload/import: Import a diagram's file from the person's own page, as itself (the body is the file), with what
// slates.importDiagram is asked beside it in a header (base64url JSON). The same action, checks and answer as the Meteor
// method; only the file does not travel as text in a message, which held it in memory several times over.
//
// In this order, so nothing is read for nothing: who sends it (the login token in a header, never a cookie, so no other
// site can make the browser send one), what is asked, how large it is (as far as it says), a place among the files in hand, the file, a place to
// read it (places.mjs). Reading one may take the agent longer than a proxy waits for an answer: after quietMs the answer
// begins (200, spaces that JSON ignores) and what happened follows in it, { result } or { error }.
// Runs without Meteor: the token check and the account are given (actions/mount.js).
import { answerUnread, createBodyPlaces } from '../actions/body-places.mjs'
import { IMPORT_PLACES } from './places.mjs'
import { problem, toActionError } from '../actions/errors.mjs'
import { principalFromUser } from '../actions/principal.mjs'
import { withAuditContext } from '../audit/recorder.mjs'
import { requestAddress } from '../metering/client-address.mjs'
import { IMPORT_MAX_BYTES, fileTooLarge } from '../../imports/api/common/diagram-formats.mjs'

const ACTION = 'slates.importDiagram'
// What may be asked beside a file. The file itself, or another in its place (data, text, url, draft), is not among it.
const ASKED = new Set(['fileName', 'format', 'planOnly', 'instructions', 'shareId', 'suggest', 'name', 'projectId', 'mode'])

export const IMPORT_ROAD = Object.freeze({ quietMs: 20_000, beatMs: 15_000 })

/**
 * The files in hand, coming in or being read. Up to 5 MB, only a person's own count: four at once, the fifth of theirs waits.
 * Larger ones share a room for five, one of each person's, and wait here, before they are sent, rather than after.
 */
export function createHands({ small = {}, large = {} } = {}) {
  const few = createBodyPlaces({ room: Infinity, atOnce: 4, waitMs: 120_000, ...small })
  const many = createBodyPlaces({ room: 5 * IMPORT_MAX_BYTES, atOnce: 1, waitMs: 300_000, ...large })
  return (req, file, read, work) => (file.size <= IMPORT_PLACES.small ? few : many)(req, file, read, work)
}

function inputOf(req) {
  let input = null
  try {
    input = JSON.parse(Buffer.from(req.get('x-slatebox-import') || '', 'base64url').toString('utf8'))
  } catch { /* said below */ }
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw problem(400, 'invalid_request', 'Say what to import in the X-Slatebox-Import header.')
  for (const [name, value] of Object.entries(input))
    if (!ASKED.has(name) || !['string', 'boolean'].includes(typeof value)) throw problem(400, 'invalid_request', `${String(name).slice(0, 40)} is not accepted beside a file.`)
  return input
}

/** The size it says; null when it says none (a proxy that sends it on in pieces). */
export function sizeOf(req) {
  const said = req.get('content-length')
  if (said === undefined) return null
  const size = Number(said)
  if (size > IMPORT_MAX_BYTES) throw problem(413, 'diagram_too_large', fileTooLarge(size))
  if (!(size > 0)) throw problem(422, 'diagram_empty', 'The file is empty.')
  return size
}

/** The body: into one piece of memory of its size, or put together where it says none. */
export const bytesOf = (req, size) => new Promise((resolve, reject) => {
  const bytes = size === null ? null : Buffer.allocUnsafeSlow(size)
  const parts = []
  let at = 0
  const cut = () => reject(problem(400, 'upload_cut', 'The file did not arrive whole. Try again.'))
  if (req.destroyed && !req.complete) return cut() // (the person left while it waited)
  req.on('data', (part) => {
    at += part.length
    if (at > (size ?? IMPORT_MAX_BYTES)) return reject(problem(413, 'diagram_too_large', fileTooLarge(at)))
    return bytes ? part.copy(bytes, at - part.length) : parts.push(part)
  })
  req.on('end', () => (bytes && at !== size ? cut() : at === 0 ? reject(problem(422, 'diagram_empty', 'The file is empty.')) : resolve(bytes ?? Buffer.concat(parts))))
  req.on('error', cut)
  req.on('aborted', cut)
})

/** One answer, however long it takes: after quietMs its head and a space, then a space every beatMs, then its words. */
export function answering(req, res, { quietMs, beatMs } = IMPORT_ROAD) {
  let beat = null
  const quiet = setTimeout(() => {
    if (res.headersSent || res.destroyed) return
    res.status(200).type('application/json')
    res.write(' ')
    // per-pod: the answer this server is writing
    beat = setInterval(() => res.write(' '), beatMs)
  }, quietMs)
  const stop = () => { clearTimeout(quiet); clearInterval(beat) }
  res.on('close', stop)
  return (status, body) => {
    stop()
    if (res.destroyed) return undefined
    if (res.headersSent) return res.end(JSON.stringify(body), () => { if (!req.complete) req.destroy() })
    return req.complete ? res.status(status).json(body) : answerUnread(req, res, status, body)
  }
}

/**
 * signedInUser(req) → { _id } or null; loadUser(id) → the account; registry; scopes: a session's; place: places.mjs.
 */
export function importRoad({ signedInUser, loadUser, registry, scopes, place, inHand = createHands(), quietMs = IMPORT_ROAD.quietMs, beatMs = IMPORT_ROAD.beatMs }) {
  return async (req, res) => {
    // (no proxy packs or gathers it: the spaces have to go through as they come)
    res.set('Cache-Control', 'no-store, no-transform').set('X-Accel-Buffering', 'no')
    const answer = answering(req, res, { quietMs, beatMs })
    try {
      const user = await signedInUser(req)
      const principal = user && principalFromUser(await loadUser(user._id), scopes)
      if (!principal) throw problem(401, 'sign_in', 'Sign in to import a file.')
      const input = inputOf(req)
      const size = sizeOf(req)
      await registry.mayStart(principal, ACTION, input)
      let bytes = null
      const who = principal.userId
      const result = await inHand(req, { who, size: size ?? IMPORT_MAX_BYTES }, async () => { bytes = await bytesOf(req, size) }, () =>
        place({ who, size: bytes.length }, () => {
          // (the person canceled while it waited: the agent is not asked)
          if (res.destroyed) throw problem(400, 'upload_cut', 'The file was not wanted any more.')
          return withAuditContext({ via: 'app', address: requestAddress(req) }, () => registry.run(principal, ACTION, input, { inPage: true, file: bytes }))
        }))
      return answer(200, { result: result.body })
    } catch (error) {
      const failure = toActionError(error, registry.get(ACTION)?.failure)
      if (failure.status >= 500 && failure !== error) console.error('Import a file failed', error?.message) // eslint-disable-line no-console
      return answer(failure.status, { error: {
        error: failure.code, reason: failure.message,
        // (as the method's own refusal carries them, actions/ddp.mjs)
        details: { status: failure.status, ...(failure.details !== undefined && { details: failure.details }), ...(failure.retryAfter !== undefined && { retryAfter: failure.retryAfter }) },
      } })
    }
  }
}

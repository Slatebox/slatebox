// The leave save's door (POST /sb/leave-save, imports/api/common/leave-save.mjs): a write the page sent over its
// connection and could not see answered before it went, sent once more as it was hidden. It runs the same Meteor method
// as the connection would, as the same person (their login token, in a header or a beacon's body), so every check that
// method makes is made. Only the methods leave-save.mjs names; a canvas save only as a patch of a slate that exists
// (never a first save, which would make a slate from the trimmed body); never a guest's keep proof (it is bound to the
// connection that admitted them). Pure: server/leave-save-meteor.js passes in the lookups.
import { LEAVE_SAVE_MAX_BYTES, LEAVE_SAVE_METHODS } from '../imports/api/common/leave-save.mjs'

// Leave saves a minute from one address, and from everyone in one server process (address-limit.mjs). A refusal here
// loses what someone typed, and a school's pages all go at the bell from one address, a write or two each. Nothing is
// guessed here: each write is checked as the same write over the connection is.
export const LEAVE_SAVE_LIMIT = Object.freeze({ name: 'leave save', perAddress: 600, busy: 6000, everyone: 18000 })

const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const answer = (status, text) => ({ status, text })

/**
 * request: { body (parsed JSON), headerToken, origin, host, size }
 * deps: { userIdOfToken(token) -> id|null, slateExists(id) -> bool, run(method, userId, input, options) -> result,
 *         allow(address) -> bool, address, alreadyAnswered(userId, idempotencyKey) -> bool,
 *         answeredRevision(userId, idempotencyKey) -> the slate's revision that save answered, or null }
 * -> { status, text }
 */
export async function handleLeaveSave(request, deps) {
  const { body, headerToken = null, origin = null, host = null, size = 0 } = request
  // a page of this app, or no Origin at all (some beacons): never another site's page
  if (origin && host) {
    let from = null
    try { from = new URL(origin).host } catch { from = null }
    if (from !== host) return answer(403, 'Not from this site.')
  }
  if (size > LEAVE_SAVE_MAX_BYTES + 512) return answer(413, 'Too large.')
  if (!isObject(body) || !LEAVE_SAVE_METHODS.includes(body.method) || !isObject(body.input)) return answer(400, 'Not a leave save.')
  if (deps.allow && !deps.allow(deps.address ?? null)) return answer(429, 'Too many.')
  const token = typeof headerToken === 'string' && headerToken ? headerToken : typeof body.token === 'string' ? body.token : null
  let userId = null
  if (token) {
    if (token.length < 20 || token.length > 200) return answer(401, 'Sign in again.')
    userId = await deps.userIdOfToken(token)
    // a token that does not sign anyone in is refused, never taken as a visitor
    if (!userId) return answer(401, 'Sign in again.')
  }
  const options = typeof body.options?.idempotencyKey === 'string' && body.options.idempotencyKey.length <= 64
    ? { idempotencyKey: body.options.idempotencyKey } : undefined
  let input = body.input
  if (body.method === 'slates.update') {
    const id = input.slate?.options?.id
    if (!isObject(input.patch) || typeof id !== 'string' || !id) return answer(400, 'A leave save is a patch.')
    if (!await deps.slateExists(id)) return answer(404, 'No such slate.')
    const { keepProof, ...rest } = input
    input = { ...rest, slate: { options: { id }, ...(typeof input.slate.shareId === 'string' && { shareId: input.slate.shareId }), nodes: [] } }
  } else if (!userId) {
    return answer(401, 'Sign in again.')
  } else if (options && deps.alreadyAnswered && await deps.alreadyAnswered(userId, options.idempotencyKey)) {
    // the connection got there first (the registry holds this key): learn.respond replays by running again
    // (replay 'rerun'), and a badge check run twice would use up a second attempt, so it is not run again here
    return answer(200, 'Saved.')
  }
  const after = options && body.method === 'security.set' && typeof body.options.after === 'string' && body.options.after.length <= 64 ? body.options.after : null
  try {
    try {
      await deps.run(body.method, userId, input, options)
    } catch (error) {
      // Refused because the properties changed: by this person's own save, on its way as the page went, perhaps. Then their
      // last words go on from what it answered. When somebody else changed them, before it (it was refused too) or since,
      // they are refused again, and theirs stays.
      const revision = error?.error === 'security_changed' && after && deps.answeredRevision ? await deps.answeredRevision(userId, after) : null
      if (!(revision > input.expectedRevision)) throw error
      await deps.run(body.method, userId, { ...input, expectedRevision: revision }, options)
    }
    return answer(200, 'Saved.')
  } catch (error) {
    // a first request with this key is still running (the request the page sent as it went): ask again shortly (the
    // next page waits for it before it reads the course, leave-save.mjs settleKeptAnswers)
    if (error?.error === 'request_in_progress' || error?.code === 'request_in_progress') return answer(503, 'Still running.')
    // the method said no (a teammate's newer save, no access): the page's own answer would have been the same
    return answer(409, String(error?.reason || error?.message || 'Not saved.').slice(0, 200))
  }
}

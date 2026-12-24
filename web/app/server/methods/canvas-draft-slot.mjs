// Ask Slatebox drawing drafts (canvasConversation.preview): up to three a minute, per person (their user document,
// shared by every tab, device and app replica). A visitor who clicks the welcome slate's three chips in a row gets
// three drawings, not a refusal on the second; a fourth inside the minute waits for the minute to end, when the next
// three may start (so at most three a minute, never more). The minute also holds the one-draft-a-minute lock
// workshops.draft takes (workshopDraftAvailableAt): a board draft waits out a burst, and a burst a board draft. The meter (runAIAction: spend caps, the per-guest and
// per-network allowances) decides before this, as it always has. Pure but for the collection it is handed.
export const DRAFT_BURST = Object.freeze({ count: 3, windowMs: 60000 })

const lockFree = now => ({ $or: [{ workshopDraftAvailableAt: { $exists: false } }, { workshopDraftAvailableAt: { $lte: now } }] })

/**
 * Take one drawing draft for this person, atomically (simultaneous tabs and app replicas included).
 * users: a collection with updateAsync (→ the count changed) and findOneAsync. → { ok: true } or
 * { ok: false, retryAfterMs }: how long until the next one may start (at least a second).
 */
export async function takeCanvasDraftSlot(users, userId, now = Date.now(), { count = DRAFT_BURST.count, windowMs = DRAFT_BURST.windowMs } = {}) {
  // A new window: nothing locked, and no burst under way.
  const fresh = await users.updateAsync({
    _id: userId,
    $and: [lockFree(now), { $or: [{ 'workshopDraftBurst.since': { $exists: false } }, { 'workshopDraftBurst.since': { $lte: now - windowMs } }] }],
  }, { $set: { workshopDraftAvailableAt: now + windowMs, workshopDraftBurst: { since: now, count: 1 } } })
  if (fresh) return { ok: true }
  // One more inside the window under way, up to the burst.
  const more = await users.updateAsync({
    _id: userId, 'workshopDraftBurst.since': { $gt: now - windowMs }, 'workshopDraftBurst.count': { $lt: count },
  }, { $inc: { 'workshopDraftBurst.count': 1 } })
  if (more) return { ok: true }
  const user = await users.findOneAsync({ _id: userId }, { fields: { workshopDraftAvailableAt: 1, workshopDraftBurst: 1 } })
  const burst = user?.workshopDraftBurst
  const until = Math.max(Number(user?.workshopDraftAvailableAt) || 0,
    burst && Number(burst.count) >= count ? (Number(burst.since) || 0) + windowMs : 0)
  return { ok: false, retryAfterMs: Math.min(windowMs, Math.max(1000, until - now)) }
}

// Changes to a page of a design that the agent makes ("make it pop", "we moved it to the hall"): small, and made one after
// the other, so they have a count of their own beside the drafts. Neither uses up the other, and neither waits for it.
export const PAGE_CHANGES = Object.freeze({ count: 6, windowMs: 60000 })

/** Take one change to a page for this person, atomically. → as takeCanvasDraftSlot. */
export async function takePageChangeSlot(users, userId, now = Date.now(), { count, windowMs } = PAGE_CHANGES) {
  const fresh = await users.updateAsync({
    _id: userId, $or: [{ 'pageChangeBurst.since': { $exists: false } }, { 'pageChangeBurst.since': { $lte: now - windowMs } }],
  }, { $set: { pageChangeBurst: { since: now, count: 1 } } })
  if (fresh) return { ok: true }
  const more = await users.updateAsync({
    _id: userId, 'pageChangeBurst.since': { $gt: now - windowMs }, 'pageChangeBurst.count': { $lt: count },
  }, { $inc: { 'pageChangeBurst.count': 1 } })
  if (more) return { ok: true }
  const user = await users.findOneAsync({ _id: userId }, { fields: { pageChangeBurst: 1 } })
  return { ok: false, retryAfterMs: Math.min(windowMs, Math.max(1000, (Number(user?.pageChangeBurst?.since) || 0) + windowMs - now)) }
}

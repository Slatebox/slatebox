// The once-per-slate memory for the agent's team offer (agent-slate-share-loop, 2026-12-14). After an agent creates or
// edits a slate, the MCP result's say line asks it to offer the person's team a way in (an invite link it can make with
// slates:share, else the Share step on the slate). Asked once per slate per account: later results give the link only.
//
// One small row per account and slate the offer was made on: { _id: '<userId>:<shareId>', at }. Nothing else: no
// content, no name. Rows go OFFER_TTL_DAYS after they were written (a slate untouched for that long may be offered
// again). Every install keeps it (it is how the product talks, not a count); the growth funnel's step
// agent-slate-share-offered is counted beside it on Slatebox Cloud only (onOffered, server/mcp/meteor.js).
//
// Pure: the Meteor glue hands in the raw collection; the tests hand in a fake.

export const OFFER_TTL_DAYS = 400
const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const DUPLICATE = 11000

/**
 * rows: a raw collection (insertMany). onOffered({ userId, shareId, canShare }) for each slate offered for the first
 * time (never throws the caller). → { offer(userId, shareIds, { canShare }) → true when any slate was new }.
 */
export function createShareOffers({ rows, onOffered = () => {}, now = () => Date.now(), log = console }) {
  async function offer(userId, shareIds, { canShare = null } = {}) {
    const ids = [...new Set((Array.isArray(shareIds) ? shareIds : []).filter(isId))]
    if (!isId(userId) || !ids.length) return false
    const at = new Date(now())
    const docs = ids.map((shareId) => ({ _id: `${userId}:${shareId}`, at }))
    let inserted = []
    try {
      const result = await rows.insertMany(docs, { ordered: false })
      inserted = Object.values(result?.insertedIds ?? {}).map(String)
    } catch (error) {
      // Some were offered before: the rest went in. Anything but a duplicate is a real failure.
      const errors = error?.writeErrors ?? error?.result?.writeErrors ?? []
      const list = Array.isArray(errors) ? errors : [errors]
      if (!list.length || list.some((e) => (e?.code ?? e?.err?.code) !== DUPLICATE)) throw error
      const failed = new Set(list.map((e) => e?.index ?? e?.err?.index))
      inserted = docs.filter((_, index) => !failed.has(index)).map((doc) => doc._id)
    }
    for (const key of inserted) {
      const shareId = key.slice(userId.length + 1)
      try { Promise.resolve(onOffered({ userId, shareId, canShare })).catch((e) => log.warn?.(`share offer not counted (${e?.message})`)) } catch (e) { log.warn?.(`share offer not counted (${e?.message})`) }
    }
    return inserted.length > 0
  }
  return { offer }
}

export async function ensureShareOfferIndexes(rows) {
  await rows.createIndex({ at: 1 }, { expireAfterSeconds: OFFER_TTL_DAYS * 86400 })
}

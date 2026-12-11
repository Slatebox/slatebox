// Adoption metrics (2026-12-11): the two reads the funnel did not have yet. Pure: the Meteor glue
// (server/growth/meteor.js, server/slate-save.js, server/methods/collaborators.js) hands in the store, the owner read and
// the Cloud check; the tests hand in fakes.
//
// 1. Activated: an account with a slate of its own that has ACTIVATED_NOTES or more notes and was saved again after it
//    was made (revision 2 or more). activatedFilter is the one query; funnel-core counts the side step 'activated' once
//    per account at the account's next report, like slate and share.
//
// 2. Agent-made slates and whether a person opened them: MCP calls are many (388 a day on 2026-12-11) and few people
//    follow them onto the canvas. One small row per slate an agent made (growthAgentSlates):
//      { _id: the slate's id, made, via, at, ownerAt?, otherAt? }
//    via is the door the agent came through (mcp, api or exec); ownerAt is when the slate's owner first opened it on the
//    canvas, otherAt when anyone else first did (a teammate or a guest with the link). Nothing else: no account id, no
//    name, no address, no content. A slate's picture (readOnly) and an agent's live read never arrive here (the same
//    arrival as the together signal, together-core.mjs). Rows go AGENT_SLATE_TTL_DAYS after their last write.
//    made() is called after the save core stored the slate; a create inside a transaction that is later rolled back
//    can leave a row for a slate that never existed (rare: the replay path answers before any create). Such a row is
//    never opened, so it can only make "opened" look lower, never higher.
//
// Counting never fails the request it rides on and counts nothing off Slatebox Cloud (on() false).
import { ACTIVATED_NOTES } from '../../imports/api/common/growth.mjs'

export const AGENT_SLATE_TTL_DAYS = 400
export const AGENT_SLATE_VIAS = Object.freeze(['mcp', 'api', 'exec'])
// slates known not to be an agent's, or already opened by both, remembered per server process (no read per refresh)
const REMEMBER = 20000

/** The slates query for "activated": the account's own slate with ACTIVATED_NOTES or more notes, saved again since it was made. */
export function activatedFilter(userId) {
  return { userId, revision: { $gte: 2 }, [`nodes.${ACTIVATED_NOTES - 1}`]: { $exists: true } }
}

/**
 * Whether a slate's maker is an outside agent (an MCP client, an API token, a script): the "MCP calls -> a person opens
 * the slate" read is about those. The app's own agents are left out: a click in Ask Slatebox (tokenId chat:..., firstParty),
 * the Slatebox agent (builtin, tokenId agent:slatebox:...). Their slates are made for a person already on the canvas and
 * would make "opened" look higher than outside agents earn.
 */
export function isOutsideAgent(actor) {
  if (actor?.kind !== 'agent' || actor.firstParty === true || actor.builtin) return false
  const token = typeof actor.tokenId === 'string' ? actor.tokenId : ''
  return !token.startsWith('chat:') && !token.startsWith('agent:slatebox:')
}

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const viaLabel = (via) => (AGENT_SLATE_VIAS.includes(via) ? via : 'api')

/**
 * rows: the growthAgentSlates collection (raw: findOne, updateOne). ownerOf(slateId) -> the slate owner's account id or
 * null. on() -> whether to count at all.
 */
export function createAgentSlates({ rows, ownerOf, on = () => false, now = () => Date.now(), log = console }) {
  const settled = new Set()
  const remember = (slateId) => {
    settled.add(slateId)
    if (settled.size > REMEMBER) settled.delete(settled.values().next().value)
  }

  /** An agent made a slate: { slateId, via }. → true when the row is new. */
  async function made({ slateId, via = null } = {}) {
    if (!on() || !isId(slateId)) return false
    settled.delete(slateId)
    const at = new Date(now())
    const result = await rows.updateOne({ _id: slateId }, { $setOnInsert: { made: at, via: viaLabel(via), at } }, { upsert: true })
    return Boolean(result?.upsertedCount ?? result?.upsertedId)
  }

  /**
   * A person's canvas took a slate's room token: { slateId, userId, member }. → 'owner' or 'other' when this was the
   * first such open of an agent-made slate, else null.
   */
  async function opened({ slateId, userId = null } = {}) {
    if (!on() || !isId(slateId) || settled.has(slateId)) return null
    const row = await rows.findOne({ _id: slateId }, { projection: { ownerAt: 1, otherAt: 1 } })
    if (!row) { remember(slateId); return null }
    if (row.ownerAt && row.otherAt) { remember(slateId); return null }
    const ownerId = await ownerOf(slateId)
    const who = isId(userId) && userId === ownerId ? 'owner' : 'other'
    const field = who === 'owner' ? 'ownerAt' : 'otherAt'
    if (row[field]) return null
    const at = new Date(now())
    const result = await rows.updateOne({ _id: slateId, [field]: { $exists: false } }, { $set: { [field]: at, at } })
    return (result?.modifiedCount ?? 0) === 1 ? who : null
  }

  return {
    made: (input) => made(input).catch((error) => { log.warn?.(`agent slates: made not counted (${error.message})`); return false }),
    opened: (input) => opened(input).catch((error) => { log.warn?.(`agent slates: open not counted (${error.message})`); return null }),
  }
}

export async function ensureAgentSlateIndexes(rows) {
  await rows.createIndex({ at: 1 }, { expireAfterSeconds: AGENT_SLATE_TTL_DAYS * 86400 })
  await rows.createIndex({ made: 1 })
}

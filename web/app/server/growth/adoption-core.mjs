// Adoption metrics (2026-12-11): the two reads the funnel did not have yet. Pure: the Meteor glue
// (server/growth/meteor.js, server/slate-save.js, server/methods/collaborators.js) hands in the store, the owner read and
// the Cloud check; the tests hand in fakes.
//
// 1. Activated: an account that changed a slate of its own by hand: its notes, leaving ACTIVATED_NOTES or more, or a
//    board's cards (activatingSave, feat/activation-1213). Counted from the save path when it happens, and caught up at
//    the account's next report (activatedRead), once per account.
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
const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128

/** The slates query for "activated": the account's own slate with ACTIVATED_NOTES or more notes, saved again since it was made. */
export function activatedFilter(userId) {
  return { userId, revision: { $gte: 2 }, [`nodes.${ACTIVATED_NOTES - 1}`]: { $exists: true } }
}

// Honest activation (feat/activation-1213). The filter above alone counted a board the server or an agent drew once it
// was saved again by itself (the HN welcome board: 81 notes, its second save only the view's position), and never a
// first-run board, whose lanes and cards live in creative.model.workshop (one note in `nodes`). And it was read only at a
// later page load, at most every 10 minutes, so someone who built and left was never counted. Now:
//   - activatingSave: the save path asks it of every save. A person's or guest's own save on their own slate that changed
//     notes, leaving ACTIVATED_NOTES or more, or that moved or changed a board's cards or lanes (source 'workshop'), is
//     activation. A save by an agent (MCP, the API, Ask Slatebox, the Slatebox agent) or the server never is, nor a save
//     that only moved the view.
//   - activatedRead: the visit report's catch-up (funnel-core reconcile) asks the same of the slate event log.
export const HUMAN_ACTORS = Object.freeze(['person', 'guest'])

const ownSave = (actor, slate) =>
  HUMAN_ACTORS.includes(actor?.kind) && isId(actor.userId) && slate?.userId === actor.userId

/**
 * A save's change (the save core's onWrite: { kind, slate (as stored before the save), set, actor, source, notes }) →
 * whether it activates its account.
 */
export function activatingSave({ kind = 'saved', slate, set = {}, actor, source, notes = [] } = {}) {
  if (kind !== 'saved' || !ownSave(actor, slate) || !Array.isArray(notes) || !notes.length) return false
  if (source === 'workshop') return true
  const after = Array.isArray(set?.nodes) ? set.nodes : slate.nodes
  return Array.isArray(after) && after.length >= ACTIVATED_NOTES
}

/**
 * The catch-up read: whether the account ever made an activating save, from the slate event log. slates, events: raw
 * collections (find().limit().toArray(), findOne). A slate's creation (revision 1) is never one: a first-run or welcome
 * board is made in the guest's name with all its notes. Bounded: at most `limit` slates of each kind are looked at.
 */
export async function activatedRead({ slates, events, userId, limit = 50 }) {
  if (!isId(userId)) return false
  const ids = async (filter) => (await slates.find(filter, { projection: { _id: 1 } }).limit(limit).toArray()).map(({ _id: id }) => id)
  const human = { 'actor.userId': userId, 'actor.kind': { $in: [...HUMAN_ACTORS] }, revision: { $gte: 2 }, 'notes.0': { $exists: true } }
  const noted = await ids(activatedFilter(userId))
  if (noted.length && (await events.findOne({ slateId: { $in: noted }, ...human }, { projection: { _id: 1 } }))) return true
  const boards = await ids({ userId, revision: { $gte: 2 }, 'creative.model.workshop': { $exists: true } })
  return Boolean(boards.length && (await events.findOne({ slateId: { $in: boards }, source: 'workshop', ...human }, { projection: { _id: 1 } })))
}

/**
 * The save path's counter. record(userId): the funnel's step 'activated' (once per account, funnel-core). An account is
 * asked again at most every recheckMs per server process, so an hour of autosaves costs one funnel write, and an account
 * that had no funnel row yet is asked again later. → saved(change): true when it asked.
 */
export function createActivation({ record, on = () => false, now = () => Date.now(), recheckMs = 10 * 60_000, log = console }) {
  const asked = new Map()
  function saved(change) {
    try {
      if (!on() || !activatingSave(change)) return false
      const { userId } = change.actor
      const last = asked.get(userId)
      if (last !== undefined && now() - last < recheckMs) return false
      asked.delete(userId)
      asked.set(userId, now())
      if (asked.size > REMEMBER) asked.delete(asked.keys().next().value)
      Promise.resolve().then(() => record(userId)).catch((error) => log.warn?.(`activation not counted (${error?.message})`))
      return true
    } catch (error) {
      log.warn?.(`activation not counted (${error?.message})`)
      return false
    }
  }
  return { saved }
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

const viaLabel = (via) => (AGENT_SLATE_VIAS.includes(via) ? via : 'api')

/**
 * rows: the growthAgentSlates collection (raw: findOne, updateOne, insertOne). ownerOf(slateId) -> the slate owner's
 * account id or null. on() -> whether to count at all. record({ ownerId, step, kind }) -> the funnel's agent-slate steps
 * (growth.mjs AGENT_SLATE_STEPS), each once per slate: the row keeps when (joinedAt, copiedAt).
 */
export function createAgentSlates({ rows, ownerOf, on = () => false, record = async () => {}, now = () => Date.now(), log = console }) {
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
  async function opened({ slateId, userId = null, member = false } = {}) {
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
    if ((result?.modifiedCount ?? 0) !== 1) return null
    // the first teammate in (agent-slate-share-loop): counted for the owner, once per slate
    if (who === 'other' && isId(ownerId)) await record({ ownerId, step: 'agent-slate-teammate-joined', kind: member ? 'member' : 'guest' })
    return who
  }

  /**
   * The owner copied or sent the edit link from "Made by <agent> for you": { slateId, ownerId, how: 'copy' | 'send' }
   * (the glue checked the slate is theirs and agent-made). → true the first time for this slate.
   */
  async function copied({ slateId, ownerId, how = 'copy' } = {}) {
    if (!on() || !isId(slateId) || !isId(ownerId)) return false
    const at = new Date(now())
    let first = false
    const result = await rows.updateOne({ _id: slateId, copiedAt: { $exists: false } }, { $set: { copiedAt: at, at } })
    if ((result?.modifiedCount ?? 0) === 1) first = true
    else if ((result?.matchedCount ?? 0) === 0 && !(await rows.findOne({ _id: slateId }, { projection: { _id: 1 } }))) {
      // made before the row was kept (growthAgentSlates starts 2026-12-12): a row for the copy alone
      try { await rows.insertOne({ _id: slateId, copiedAt: at, at }); first = true } catch (error) { if (error?.code !== 11000) throw error }
    }
    if (first) await record({ ownerId, step: 'agent-slate-link-copied', kind: how === 'send' ? 'send' : 'copy' })
    return first
  }

  return {
    made: (input) => made(input).catch((error) => { log.warn?.(`agent slates: made not counted (${error.message})`); return false }),
    opened: (input) => opened(input).catch((error) => { log.warn?.(`agent slates: open not counted (${error.message})`); return null }),
    copied: (input) => copied(input).catch((error) => { log.warn?.(`agent slates: copy not counted (${error.message})`); return false }),
  }
}

export async function ensureAgentSlateIndexes(rows) {
  await rows.createIndex({ at: 1 }, { expireAfterSeconds: AGENT_SLATE_TTL_DAYS * 86400 })
  await rows.createIndex({ made: 1 })
}

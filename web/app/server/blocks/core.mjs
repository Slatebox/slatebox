// People kept apart: someone who reported a slate may block the person who made it (server/slate-reports). No Meteor.
//
// One row a block: { _id: `${by}:${who}`, by, who, at, slate: { shareId, name } }. One question, asked wherever the slate
// rule is worked out: are these two apart? Yes when either blocked the other, so neither opens, invites or mentions the
// other, and neither is told which of them it was: every refusal is the one a private slate or an unknown address gets.
//
// In one team (or class) a block waits: colleagues, and a student and their teacher, go on working. It holds again when
// they share no team. `slate` is what the person sees in their list: which slate it was about, never a name they were not
// shown before.
//
// deps: blocks (raw collection), users (raw collection), on() (the switch: off, nobody is apart and nothing is read),
//   changed([userId, userId]) (their open pages are asked again), now.
import { activeMemberships } from '../teams/memberships.mjs'

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
export const MAX_BLOCKS = 1000
const TEAM_FIELDS = { orgId: 1, isOrgOwner: 1, teams: 1 }
const teamsOf = (user) => activeMemberships(user).map((m) => m.orgId)

export function createBlocks({ blocks, users, on = () => false, changed = async () => {}, now = Date.now }) {
  /** Everyone this person is kept apart from now (a Set of account ids), or null for nobody. */
  async function apartFrom(userId) {
    if (!on() || !isId(userId)) return null
    const rows = await blocks.find({ $or: [{ by: userId }, { who: userId }] }, { projection: { by: 1, who: 1 } }).toArray()
    if (!rows.length) return null
    const others = [...new Set(rows.map((row) => (row.by === userId ? row.who : row.by)))]
    const accounts = await users.find({ _id: { $in: [userId, ...others] } }, { projection: TEAM_FIELDS }).toArray()
    const mine = new Set(teamsOf(accounts.find((one) => one._id === userId)))
    const together = new Set(accounts.filter((one) => one._id !== userId && teamsOf(one).some((id) => mine.has(id))).map((one) => one._id))
    const out = others.filter((id) => !together.has(id))
    return out.length ? new Set(out) : null
  }

  /** Whether these two are kept apart. The same person, or someone unknown, never is. */
  async function apart(a, b) {
    if (!on() || !isId(a) || !isId(b) || a === b) return false
    if (!await blocks.findOne({ _id: { $in: [`${a}:${b}`, `${b}:${a}`] } }, { projection: { _id: 1 } })) return false
    return (await apartFrom(a))?.has(b) === true
  }

  /** Whether they share a team, where a block would do nothing: the form then leaves the tick out. */
  async function together(a, b) {
    const accounts = await users.find({ _id: { $in: [a, b] } }, { projection: TEAM_FIELDS }).toArray()
    const mine = new Set(teamsOf(accounts.find((one) => one._id === a)))
    return teamsOf(accounts.find((one) => one._id === b)).some((id) => mine.has(id))
  }

  async function block(by, who, slate = null) {
    if (!on() || !isId(by) || !isId(who) || by === who) return false
    if (await blocks.countDocuments({ by }) >= MAX_BLOCKS) return false
    await blocks.updateOne({ _id: `${by}:${who}` }, { $setOnInsert: { by, who, at: new Date(now()), slate: { shareId: slate?.shareId || null, name: String(slate?.name || 'Untitled slate').slice(0, 200) } } }, { upsert: true })
    await changed([by, who])
    return true
  }

  /** The people this person blocked, newest first, as their Profile shows them: never an account id or a name. */
  async function list(by) {
    if (!on() || !isId(by)) return []
    const rows = await blocks.find({ by }, { sort: { at: -1 }, limit: MAX_BLOCKS }).toArray()
    return rows.map((row) => ({ id: handleOf(row), slate: row.slate?.name || 'Untitled slate', at: new Date(row.at).toISOString() }))
  }

  async function undo(by, id) {
    if (!isId(by) || typeof id !== 'string') return false
    const row = (await blocks.find({ by }, { limit: MAX_BLOCKS }).toArray()).find((one) => handleOf(one) === id)
    if (!row) return false
    await blocks.deleteOne({ _id: row._id, by })
    await changed([row.by, row.who])
    return true
  }

  /** An account is deleted: its blocks, and those of it, go. */
  async function forget(userId) {
    if (isId(userId)) await blocks.deleteMany({ $or: [{ by: userId }, { who: userId }] })
  }

  /** A guest saved their work into an account: whom they blocked, and who blocked them, follow. Answers how many. */
  async function move(fromId, toId) {
    if (!isId(fromId) || !isId(toId) || fromId === toId) return 0
    const rows = await blocks.find({ $or: [{ by: fromId }, { who: fromId }] }).toArray()
    for (const { _id, ...row } of rows) {
      const next = { ...row, by: row.by === fromId ? toId : row.by, who: row.who === fromId ? toId : row.who }
      if (next.by !== next.who) await blocks.updateOne({ _id: `${next.by}:${next.who}` }, { $setOnInsert: next }, { upsert: true })
      await blocks.deleteOne({ _id })
    }
    return rows.length
  }

  return { apartFrom, apart, together, block, list, undo, forget, move }
}

// What the page names a row by: when it was made and which slate, so no account id goes to a browser.
const handleOf = (row) => `${new Date(row.at).getTime().toString(36)}-${row.slate?.shareId || 'slate'}`

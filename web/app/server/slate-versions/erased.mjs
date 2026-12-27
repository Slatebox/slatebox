// What people erased on purpose comes back with no version of a slate, whichever way the version was made: the answers sent
// from phones (rooms: the results and the questions), and the bubble of a comment its writer took back (comments.remove).
// A bubble whose comment is still there does come back: the comment is opened from it. Without Meteor (meteor.js wires it).
import { isAnswersNote } from '../../imports/api/common/rooms/layout.mjs'

const ANSWERS = /"id":\s*"r[rq][0-9a-z]{7}-/
const BUBBLES = /"startedBy":/

const parsed = (text) => { try { const slate = JSON.parse(text); return Array.isArray(slate?.nodes) ? slate : null } catch { return null } }
const textOf = (slate, stays) => JSON.stringify({ ...slate, nodes: slate.nodes.filter((note) => stays(note?.options ?? {})) })

/** A version's text without what people sent from their phones. */
export function withoutAnswers(text) {
  const slate = ANSWERS.test(text) ? parsed(text) : null
  return slate ? textOf(slate, ({ id }) => !isAnswersNote(id)) : text
}

/** commented(slateId, noteIds) → those that still have a comment. → readable(rows of one slate): the rows, their text without what was erased. */
export const createVersionReader = ({ commented }) => async function readable(rows) {
  const bubbles = new Map()
  for (const row of rows) {
    const slate = typeof row?.snapshot === 'string' && BUBBLES.test(row.snapshot) ? parsed(row.snapshot) : null
    if (slate) bubbles.set(row, slate.nodes.map((note) => note?.options ?? {}).filter((one) => one.isComment === true && one.startedBy && one.id).map((one) => one.id))
  }
  const ids = [...new Set([...bubbles.values()].flat())]
  const there = new Set(ids.length ? await commented(rows[0].slateId, ids) : [])
  return rows.map((row) => {
    if (typeof row?.snapshot !== 'string') return row
    const gone = new Set((bubbles.get(row) ?? []).filter((id) => !there.has(id)))
    const text = withoutAnswers(row.snapshot)
    const snapshot = gone.size ? textOf(JSON.parse(text), ({ id }) => !gone.has(id)) : text
    return snapshot === row.snapshot ? row : { ...row, snapshot }
  })
}

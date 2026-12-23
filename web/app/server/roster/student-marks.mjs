// A student's account is about to be deleted (roster/student-removal.mjs, methods/users.js, a member's or a team's removal:
// methods/team-member-slates.js, methods/organizations.js): every slate of someone else's they edited, commented on or were
// named on is marked "a student touched this" first (studentTouched: true, with no name and no id), in the trash too. When
// the class such a slate is in is deleted later, the slate goes with the class, though nothing is left of the student
// (roster/held-slates.mjs madeAlone). Every version they signed off, their own slates' included, says so too (byStudent: true),
// for the record keeps their name after the account is gone: outside the slate's team it still reads "A student"
// (attestations/core.mjs shownRows). It runs before anything of theirs is removed: if it fails, the deletion stops, and
// the next run marks again.
// The mark is the server's: a save never writes it (slate-save-core.mjs sets only what a change names), and the trash
// keeps it (its row holds the whole slate, put back as it was).
export const STUDENT_TOUCHED = 'studentTouched'
export const BY_STUDENT = 'byStudent'

// Several accounts at once (the roster's daily run: service.mjs sweepRows, every student due that day): one read a
// collection for them all, not one a student.
const PART = 500
// a driver cursor row by row; a store without one (tests' in-memory stand-ins) as its list
async function* rowsOf(cursor) {
  if (cursor && typeof cursor[Symbol.asyncIterator] === 'function') { yield* cursor; return }
  yield* await cursor.toArray()
}

export function createStudentMarks({ slates, slateTrash = null, events = null, comments = null, slateAccess = null, attestations = null }) {
  // slate id → who of these accounts touched it
  async function touchers(ids) {
    const by = new Map()
    const wanted = new Set(ids)
    const add = (slateId, who) => {
      if (typeof slateId !== 'string' || !slateId || !wanted.has(who)) return
      if (!by.has(slateId)) by.set(slateId, new Set())
      by.get(slateId).add(who)
    }
    const read = async (collection, field) => {
      if (!collection) return
      for (let i = 0; i < ids.length; i += PART) {
        const part = ids.slice(i, i + PART)
        // a cursor, not the whole list at once: the day's students may have written many rows
        for await (const one of rowsOf(collection.find({ [field]: part.length === 1 ? part[0] : { $in: part } }, { projection: { _id: 0, slateId: 1, [field]: 1 } }))) {
          add(one.slateId, field.split('.').reduce((at, key) => at?.[key], one))
        }
      }
    }
    await read(events, 'actor.userId')
    await read(comments, 'createdByUserId')
    await read(slateAccess, 'userId')
    return by
  }
  // a slate is marked when one of them who is not its owner touched it
  async function mark(collection, by, ownerOf, field) {
    let marked = 0
    const slateIds = [...by.keys()]
    for (let i = 0; i < slateIds.length; i += PART) {
      const part = slateIds.slice(i, i + PART)
      const rows = await collection.find({ _id: { $in: part }, [field]: { $ne: true } }, { projection: { userId: 1 } }).toArray()
      const yes = rows.filter((row) => [...by.get(row._id)].some((who) => who !== ownerOf(row))).map((row) => row._id)
      if (yes.length) marked += (await collection.updateMany({ _id: { $in: yes }, [field]: { $ne: true } }, { $set: { [field]: true } }))?.modifiedCount || 0
    }
    return marked
  }
  // the versions they signed off, whoever's slate it was and whether it is still there
  async function markSignOffs(ids) {
    if (!attestations) return
    for (let i = 0; i < ids.length; i += PART) {
      await attestations.updateMany({ 'reviewer.userId': { $in: ids.slice(i, i + PART) }, [BY_STUDENT]: { $ne: true } }, { $set: { [BY_STUDENT]: true } })
    }
  }
  /** markTouchedBy(userId) or markTouchedBy([userId, …]) → how many slates and trash rows were marked. */
  return async function markTouchedBy(who) {
    const ids = [...new Set(Array.isArray(who) ? who : [who])]
    if (!ids.length || ids.some((id) => typeof id !== 'string' || !id)) throw new TypeError('markTouchedBy needs the ids of accounts.')
    await markSignOffs(ids)
    const by = await touchers(ids)
    if (!by.size) return 0
    let marked = await mark(slates, by, (row) => row.userId, STUDENT_TOUCHED)
    if (slateTrash) marked += await mark(slateTrash, by, (row) => row.userId, `slate.${STUDENT_TOUCHED}`)
    return marked
  }
}

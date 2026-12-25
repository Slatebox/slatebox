// The account of a person's first launch: one, however many of their launches come at the same moment. Plain Node, no Meteor
// (meteor.js wires it).
//
// The launches agree on the new account's _id first, in a row named after the person (`rows`, their key as its _id). Each then
// makes the account under that _id, and the database takes one: the others are answered the account it made. The row is taken
// away once the account is there. Whoever comes later finds the account by the person's key, which is looked for after the row
// is read, so an account made in between is seen. A row whose launch stopped half way serves the next launch, and goes by
// itself, or with the account when that is deleted (account-data/private-rows.mjs): an _id is never given out again.

export const ROW_MS = 15 * 60_000
export const isDuplicate = (error) => error?.code === 11000 || /E11000/.test(String(error?.message))
/** Whether the database refused a row because its _id is taken (not another field). */
export const idTaken = (error) => isDuplicate(error) && (error.keyPattern ? Object.keys(error.keyPattern).join() === '_id' : /index: _id_/.test(String(error.message)))

/**
 * rows   a raw collection of { _id: key, userId, expiresAt }
 * find   (key) => the _id of the account the key opens, or null
 * → (key, make) => { userId, made }: make(userId) makes the account under that _id; made is true for the one launch that made it
 */
export function createFirstAccounts({ rows, find, newId, now = Date.now }) {
  async function agreed(key) {
    for (let tries = 0; ; tries += 1) {
      try {
        await rows.updateOne({ _id: key }, { $set: { expiresAt: new Date(now() + ROW_MS) }, $setOnInsert: { userId: newId() } }, { upsert: true })
      } catch (error) {
        // two upserts of one new row: the other one wrote it
        if (!isDuplicate(error)) throw error
      }
      const row = await rows.findOne({ _id: key })
      if (row) return row.userId
      // (its account was made this moment, and the row went)
      if (tries >= 10) throw new Error('the row of a first launch did not stay')
    }
  }

  return async (key, make) => {
    const userId = await agreed(key)
    const done = async (id, made) => {
      await rows.deleteOne({ _id: key, userId })
      return { userId: id, made }
    }
    const before = await find(key)
    if (before) return done(before, false)
    try {
      await make(userId)
    } catch (error) {
      const other = idTaken(error) && await find(key)
      if (!other) throw error
      return done(other, false)
    }
    return done(userId, true)
  }
}

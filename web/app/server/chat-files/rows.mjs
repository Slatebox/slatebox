// The rows of attached files (attachments.mjs) in a MongoDB collection. Runs without Meteor (scripts/chat-files-kept.test.mjs).
export const chatFileRows = (rows) => ({
  insert: (row) => rows.insertOne(row),
  find: ({ userId, ids }) => rows.find({ _id: { $in: ids }, userId }).toArray(),
  // (a hundred at most: attachments.mjs KEEP)
  async waiting(userId) {
    const all = await rows.find({ userId }, { projection: { size: 1 } }).toArray()
    return { files: all.length, bytes: all.reduce((sum, { size }) => sum + size, 0) }
  },
  // only one that has no slate yet: an id never moves from one slate to another
  bind: (ids, userId, slateId) => rows.updateMany({ _id: { $in: ids }, userId, slateId: null }, { $set: { slateId } }),
  take: (ids, userId) => rows.deleteMany({ _id: { $in: ids }, userId }),
  of: ({ userId, slateIds }) => (userId || slateIds?.length ? rows.find({ $or: [...(userId ? [{ userId }] : []), ...(slateIds?.length ? [{ slateId: { $in: slateIds } }] : [])] }).toArray() : []),
  expired: (at) => rows.find({ expiresAt: { $lte: at } }).sort({ expiresAt: 1 }).limit(500).toArray(),
})

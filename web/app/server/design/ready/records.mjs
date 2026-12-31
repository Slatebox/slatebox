// What a page made from a template was made of (collection designPages): the template, the words, and what the layout put where. Only
// for laying it out again when they ask for a change (again.mjs); the page itself is ordinary notes on the slate, and goes on without
// this. A row goes with its slate (trash/core.mjs) and with the account that made it (account-data/register.mjs). Pure: a raw
// MongoDB collection comes in.
export function createPageRecords(rows, { now = () => new Date() } = {}) {
  const key = (boardId, pageId) => `${boardId}:${pageId}`
  return {
    save: ({ boardId, userId, pageId, record }) => rows.updateOne({ _id: key(boardId, pageId) }, { $set: { boardId, userId, pageId, record, at: now() } }, { upsert: true }),
    /** The words every page on this slate was made of. */
    wordsOn: async (boardId) => (await rows.find({ _id: { $gt: `${boardId}:`, $lt: `${boardId}:~` } }, { sort: { at: -1 }, limit: 30, projection: { 'record.words': 1 } }).toArray()).map(({ record }) => record?.words).filter(Boolean),
    forget: (userId) => rows.deleteMany({ userId }),
    /** The record of the page in view or the one a chosen note is on, as { record, pageId }, or null. */
    async of(board, viewed, selection = null) {
      const nodes = (board?.nodes ?? []).map(({ options }) => options).filter(Boolean), chosen = selection?.kind === 'notes' ? nodes.find(({ id }) => id === selection.ids?.[0]) : null
      const page = chosen?.page ? chosen.id : chosen?.pageId ?? viewed
      if (typeof page !== 'string' || !nodes.some(({ id }) => id === page)) return null
      // (its second page, or the inside of a card, is the first one's)
      const row = await rows.findOne({ _id: { $in: [key(board._id, page), key(board._id, page.replace(/-page\d$/, ''))] } })
      return row && nodes.some(({ id }) => id === row.pageId) ? { record: row.record, pageId: row.pageId } : null
    },
  }
}

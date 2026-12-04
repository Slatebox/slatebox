// Pending chat cards: a card an agent prepares for its person to act on in Ask Slatebox, for a step only the
// person may take (sign off a version, send evidence to a compliance tool). The agent's call queues the card
// and answers where it waits; the person opens the slate, sees the card in Ask Slatebox, and their own click
// runs the person-only action (slates.attest, evidence.send). The card itself does nothing.
// (Unit 5 of conversational parity added this minimal store; unit 3's place cards may take it over.)

export const PENDING_KINDS = Object.freeze(['signoff', 'evidence'])
const DAYS = 14
const MAX_OPEN_PER_SLATE = 10

export function createPendingCards({ collection, now = () => new Date(), newId, appOrigin = () => '' }) {
  const id = newId || (() => Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12))
  const urlOf = (shareId, cardId) => `${String(appOrigin() || '').replace(/\/$/, '')}/canvas/${encodeURIComponent(shareId)}?card=${encodeURIComponent(cardId)}`
  const open = (row, at) => row.state === 'pending' && new Date(row.expiresAt) > at

  return {
    urlOf,
    /** Queue a card for userId on a slate; the same kind and fields asked again answers the card already waiting. */
    async queue({ kind, slate, userId, by, fields = {} }) {
      if (!PENDING_KINDS.includes(kind)) throw new Error(`unknown pending card kind ${kind}`)
      const at = now()
      const rows = (await collection.find({ slateId: slate._id, userId, state: 'pending' }).toArray()).filter((row) => open(row, at))
      const same = rows.find((row) => row.kind === kind && JSON.stringify(row.fields) === JSON.stringify(fields))
      if (same) return { pending: true, cardId: same._id, url: urlOf(slate.shareId, same._id), again: true }
      if (rows.length >= MAX_OPEN_PER_SLATE) {
        const error = new Error('Ten cards already wait for this person on this slate. Ask them to answer those first.')
        error.code = 'too_many_pending'
        throw error
      }
      const doc = {
        _id: id(), kind, slateId: slate._id, shareId: slate.shareId, userId,
        by: { tokenId: by?.tokenId ?? null, name: String(by?.name || 'An agent').slice(0, 80) },
        fields, state: 'pending', createdAt: at, expiresAt: new Date(at.getTime() + DAYS * 24 * 60 * 60 * 1000),
      }
      await collection.insertOne(doc)
      return { pending: true, cardId: doc._id, url: urlOf(slate.shareId, doc._id) }
    },
    /** The cards waiting for userId on a slate, oldest first. */
    async list({ slate, userId }) {
      const at = now()
      const rows = await collection.find({ slateId: slate._id, userId, state: 'pending' }, { sort: { createdAt: 1 } }).toArray()
      return rows.filter((row) => open(row, at)).map((row) => ({ cardId: row._id, kind: row.kind, by: row.by?.name || 'An agent', fields: row.fields || {}, createdAt: new Date(row.createdAt).toISOString() }))
    },
    /** The person answered a card (done) or set it aside (dismissed): it no longer shows. Theirs only. */
    async resolve({ cardId, userId, outcome }) {
      const out = await collection.updateOne({ _id: cardId, userId, state: 'pending' }, { $set: { state: outcome, resolvedAt: now() } })
      return (out?.matchedCount ?? out?.modifiedCount ?? 0) > 0
    },
  }
}

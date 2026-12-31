// Where a design being made is kept (collection designRuns), so any server can answer for it, stop it and keep it: the
// server that makes it marks its row every couple of seconds, the page that waits marks it when it asks, and the best
// version so far is on it whole. A row goes after half an hour (indexes/designs.mjs). One a person: a new one stops the one before.
//
// Beside the rows, a count a day of changes to a presentation that changed nothing (`unmade:<user>:<day>`), which cost the person nothing
// up to config.freeMisses (meteor.js freeTries). A design that made nothing is not among them: it is never charged. Pure: the raw MongoDB collection (or scripts/fakes/mongo-memory.mjs) and a clock come in.

export const KEEP_MS = 30 * 60_000
/** A row nobody marked for this long has lost its server: what it has is all there will be. */
export const QUIET_MS = 20_000
/** Nobody has asked after it for this long: the page was closed, so no more is spent on it. */
export const LEFT_MS = 30_000
/** The same while somebody chooses between designs: a tab behind another one asks once a minute. */
export const CHOOSE_LEFT_MS = 150_000
const GOING = { $in: ['running', 'choose'] }

const after = (row) => (row && Object.hasOwn(row, 'ok') && Object.hasOwn(row, 'value') ? row.value : row) ?? null
const dayOf = (at) => new Date(at).toISOString().slice(0, 10)

const keptAs = (take) => `kept.${take ?? 'one'}`

export function createRunStore(rows, { now = Date.now } = {}) {
  const at = () => new Date(now())
  return {
    async open({ id, userId, boardId, shareId, message, label, page, design = null, beside = false }) {
      if (!beside) await rows.updateMany({ userId, state: GOING }, { $set: { stop: true } })
      await rows.insertOne({ _id: id, userId, boardId, shareId, message, label, page, ...(design && { design }), state: 'running', step: 'idea', n: 0, stop: false, createdAt: at(), beatAt: at(), readAt: at(), expiresAt: new Date(now() + KEEP_MS) })
    },
    /**
     * The server's mark. → { stop: whether to stop (they said so, kept it, asked for another, or left), sent: whether their
     * page has been given a whole design }.
     */
    async beat(id) {
      const row = after(await rows.findOneAndUpdate({ _id: id, state: GOING }, { $set: { beatAt: at() } }, { returnDocument: 'after', projection: { stop: 1, readAt: 1, sent: 1, state: 1 } }))
      return { stop: !row || row.stop === true || now() - row.readAt.getTime() > (row.state === 'choose' ? CHOOSE_LEFT_MS : LEFT_MS), sent: row?.sent > 0 }
    },
    step: (id, step) => rows.updateOne({ _id: id, state: 'running' }, { $set: { step, beatAt: at() } }),
    /** A better version takes the last one's place. Not after Stop, and not on one already kept: what they have is what it was. */
    async show(id, { n, stage, notes, words, ours, left, lang = null, say, idea, take = null, ready = null, also = null, change = null }) {
      const { matchedCount } = await rows.updateOne({ _id: id, state: 'running', stop: { $ne: true }, kept: { $exists: false } }, { $set: { n, stage, idea: idea ?? null, [`versions.${n}`]: { notes, words, ours: ours ?? null, left: left ?? [], ...(lang && lang !== 'en' && { lang }), ...(say && { say }), ...(take && { take }), ...(ready && { ready }), ...(also && { also }), ...(change && { change }) }, ...(take && { [`takes.${n}`]: idea ?? '' }), beatAt: at(), ...(n === 1 && { firstAt: at() }) } })
      return matchedCount > 0
    },
    /** The words of a page made from a template, for three more of it without asking anybody again. */
    remember: (id, words) => rows.updateOne({ _id: id }, { $set: { words } }),
    end: (id, { state, reason = null, question = null, spent = null, log = [] }) =>
      rows.updateOne({ _id: id, state: GOING }, { $set: { state, reason, question, spent, log: log.slice(-80), endedAt: at() } }),
    /** The person's own row, marked as read. fields: a projection. */
    async read(id, userId, projection = {}) {
      return after(await rows.findOneAndUpdate({ _id: id, userId }, { $set: { readAt: at() } }, { returnDocument: 'after', projection }))
    },
    /** One version whole, for their page: from here on they have had a design (`sent`), which is what a request pays for. */
    async version(id, userId, n) {
      const row = after(await rows.findOneAndUpdate({ _id: id, userId }, { $max: { sent: n } }, { returnDocument: 'after', projection: { [`versions.${n}`]: 1 } }))
      return row?.versions?.[n] ?? null
    },
    /** The designs are side by side, and the run waits for theirs. */
    choosing: (id) => rows.updateOne({ _id: id, state: 'running' }, { $set: { state: 'choose', step: 'choose', beatAt: at() } }),
    /** Which one they took, or null while they look. */
    picked: async (id) => (await rows.findOne({ _id: id }, { projection: { picked: 1 } }))?.picked ?? null,
    /**
     * They took one. → 'finish' when its run is there to finish it, 'made' when it is theirs as it is drawn (the run is over,
     * or its server is gone), null when there is no such design.
     */
    async pick(id, userId, n) {
      const row = after(await rows.findOneAndUpdate({ _id: id, userId, [`takes.${n}`]: { $exists: true } }, { $set: { picked: n, readAt: at() } }, { returnDocument: 'after', projection: { state: 1, beatAt: 1, n: 1 } }))
      if (!row) return null
      if (row.state !== 'choose' || now() - row.beatAt.getTime() > QUIET_MS) return 'made'
      const { matchedCount } = await rows.updateOne({ _id: id, userId, state: 'choose' }, { $set: { state: 'running', step: 'finish' } })
      return matchedCount ? 'finish' : 'made'
    },
    /** The state a reader is told: a run whose server is gone ended with what it had. */
    stateOf(row) {
      if (!GOING.$in.includes(row.state)) return row.state
      if (now() - row.beatAt.getTime() <= QUIET_MS) return row.state
      return row.n ? 'made' : 'none'
    },
    /** (once: the second time it is a request like any other) */
    async unfit(id, userId) {
      const { matchedCount } = await rows.updateOne({ _id: id, userId, reason: 'unfit' }, { $set: { reason: 'failed' } })
      return matchedCount === 1
    },
    async stop(id, userId) {
      const { matchedCount } = await rows.updateOne({ _id: id, userId, state: GOING }, { $set: { stop: true } })
      return matchedCount > 0
    },
    /**
     * A Keep: its writes are fixed here, once, so a second press (or an answer lost on the way) saves the same ones again and
     * not a second copy. take: which of the designs they chose between, each a thing to keep with writes of its own (null: a
     * run of one design). entry: { writes, pageId, execId }. over: the execId of a Keep that is no longer on the slate, which
     * this one takes the place of. n: the version kept; keeping one is having it, so it is paid for as one shown (`sent`).
     * → the entry that counts, or null.
     */
    async keep(id, userId, entry, { n, take = null, over = null }) {
      const slot = keptAs(take), mine = { _id: id, userId, [`versions.${n}`]: { $exists: true } }
      await rows.updateOne({ ...mine, ...(over ? { [`${slot}.execId`]: over } : { [slot]: { $exists: false } }) }, { $set: { [slot]: { ...entry, at: at() } } })
      const row = after(await rows.findOneAndUpdate({ ...mine, [slot]: { $exists: true } }, { $set: { stop: true }, $max: { sent: n } }, { returnDocument: 'after', projection: { kept: 1 } }))
      return row?.kept?.[take ?? 'one'] ?? null
    },
    /** The save was refused before anything was written: the next Keep makes its writes again. */
    unkeep: (id, userId, take = null) => rows.updateOne({ _id: id, userId, [`${keptAs(take)}.execId`]: { $exists: true }, [`${keptAs(take)}.saved`]: { $ne: true } }, { $set: { [`${keptAs(take)}.refused`]: true } }),
    saved: (id, userId, take = null) => rows.updateOne({ _id: id, userId, [`${keptAs(take)}.execId`]: { $exists: true } }, { $set: { [`${keptAs(take)}.saved`]: true }, $unset: { [`${keptAs(take)}.refused`]: '' } }),
    /**
     * The run is over, Slatebox pays for it, and their page never had a design of it: there is none to have any more (nor to
     * keep), so what costs nothing brings nothing, whatever a client asks for afterwards. → false when they had one after all.
     */
    async giveUp(id) {
      const { matchedCount } = await rows.updateOne({ _id: id, sent: { $exists: false } }, { $set: { n: 0 }, $unset: { versions: '', takes: '' } })
      return matchedCount > 0
    },
    /** Their last ideas, a line each, so the next design is another one. */
    async recent(userId, limit = 5) {
      const list = await rows.find({ userId, idea: { $gt: '' } }, { sort: { createdAt: -1 }, limit, projection: { idea: 1, takes: 1 } }).toArray()
      return list.flatMap((row) => (row.takes ? Object.values(row.takes) : [row.idea])).filter(Boolean).slice(0, 9)
    },
    /** What they asked for here and were given a design of, kept or not. */
    async given(userId, boardId) {
      return (await rows.find({ userId, boardId, sent: { $gt: 0 } }, { sort: { createdAt: -1 }, limit: 12, projection: { message: 1 } }).toArray()).map(({ message }) => message).filter(Boolean)
    },
    /** Their account is deleted: what they asked for goes now, not when it would have run out. A run still going stops at its next mark. */
    async forget(userId) {
      await rows.deleteMany({ userId })
      await rows.deleteMany({ _id: { $gt: `unmade:${userId}:`, $lt: `unmade:${userId}:~` } })
    },
    async unmade(userId) {
      return (await rows.findOne({ _id: `unmade:${userId}:${dayOf(now())}` }))?.count ?? 0
    },
    async addUnmade(userId) {
      await rows.updateOne({ _id: `unmade:${userId}:${dayOf(now())}` }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(now() + 2 * 86_400_000) } }, { upsert: true })
    },
  }
}

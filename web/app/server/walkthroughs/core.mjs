// The walkthroughs store: one row per walkthrough (slateWalkthroughs) and its audio in parts of at most
// WALKTHROUGH_LIMITS.partBytes (slateWalkthroughAudio, one row per part, so no row nears Mongo's size
// limit). The rules are imports/api/common/walkthroughs.mjs; the actions (server/actions/walkthroughs.mjs)
// check who may do what before they reach here.
//
//   start(slate, by, { deck, title, type })      a recording opens (status recording)
//   addPart(id, userId, index, bytes)            one part of its audio; sending a part again replaces it
//   finish(id, userId, { durationMs, marks })    the recording closes: chapters from the marks, the
//                                                transcript waiting (status ready)
//   read(id), list(slateId), audio(id)           what the player and the agents read
//   setResult(id, { transcript, chapters, summary })   the processor's answer (process.mjs)
//   remove(id), removeSlates(ids), removeAccount(userId), sweep()   deletes, and the retention job
// Pure apart from the injected collections, clock and ids.
import { readDeck } from '../methods/live-presentation.mjs'
import { MAX_PARTS, WALKTHROUGH_LIMITS, audioType, chaptersOf, checkMarks, expiryOf, retentionDays, walkthroughView } from '../../imports/api/common/walkthroughs.mjs'

export class WalkthroughError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'WalkthroughError'
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => { throw new WalkthroughError(status, code, message) }
// A stored part's bytes: Mongo gives a BSON Binary (its buffer a Uint8Array), a test a Buffer.
const bytesOf = (data) => new Uint8Array(data?._bsontype === 'Binary' ? data.buffer : data)

// The deck as the presenter played it, reduced to what a follower plays: the rule Present to everyone here
// keeps for its followers (methods/live-presentation.mjs readDeck), the same player.
function cleanDeck(deck) {
  const kept = readDeck(deck)
  if (!kept) refuse(400, 'invalid_deck', 'A walkthrough needs the presentation it plays.')
  if (JSON.stringify(kept).length > 400_000) refuse(400, 'invalid_deck', 'This presentation is too large to record over.')
  return kept
}

export function createWalkthroughs({ walkthroughs, audio, newId, now = () => new Date(), settings = () => ({}) }) {
  async function own(id, userId) {
    const doc = await walkthroughs.findOne({ _id: id })
    if (!doc) refuse(404, 'not_found', 'Walkthrough not found.')
    if (doc.userId !== userId) refuse(403, 'not_yours', 'Only the person recording this walkthrough adds to it.')
    if (doc.status !== 'recording') refuse(409, 'already_finished', 'This walkthrough is already saved.')
    return doc
  }

  return {
    async start(slate, by, { deck, title, type }) {
      const container = audioType(type)
      if (!container) refuse(400, 'unsupported_audio', 'This browser records audio in a format Slatebox does not keep.')
      const played = cleanDeck(deck)
      const at = now()
      // A recording left open (a closed tab) does not count against the next one for long.
      await walkthroughs.deleteMany({ userId: by.userId, status: 'recording', createdAt: { $lt: new Date(at.getTime() - WALKTHROUGH_LIMITS.abandonedMs) } })
      if (await walkthroughs.countDocuments({ userId: by.userId, status: 'recording' }) >= WALKTHROUGH_LIMITS.openPerPerson)
        refuse(429, 'too_many_open', 'Finish or close the walkthroughs you are recording first.')
      const kept = await walkthroughs.find({ userId: by.userId, status: 'ready' }, { projection: { bytes: 1 } }).toArray()
      if (kept.reduce((n, row) => n + (row.bytes || 0), 0) + WALKTHROUGH_LIMITS.maxBytes > WALKTHROUGH_LIMITS.perPersonBytes)
        refuse(409, 'storage_full', 'Your walkthroughs fill the space one person keeps. Delete some older ones first.')
      if (await walkthroughs.countDocuments({ slateId: slate._id, status: 'ready' }) >= WALKTHROUGH_LIMITS.perSlate)
        refuse(409, 'slate_full', `A slate keeps ${WALKTHROUGH_LIMITS.perSlate} walkthroughs. Delete an older one first.`)
      const doc = {
        _id: newId(), slateId: slate._id, shareId: slate.shareId, userId: by.userId, by: String(by.name || '').slice(0, 120),
        title: String(title || played.name || slate.options?.name || 'Walkthrough').trim().slice(0, WALKTHROUGH_LIMITS.title) || 'Walkthrough',
        status: 'recording', createdAt: at, type: container, deck: played, bytes: 0,
      }
      await walkthroughs.insertOne(doc)
      return doc
    },

    async addPart(id, userId, index, bytes) {
      await own(id, userId)
      if (!Number.isInteger(index) || index < 0 || index >= MAX_PARTS) refuse(400, 'invalid_part', 'This part is out of range.')
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength > WALKTHROUGH_LIMITS.partBytes) refuse(400, 'invalid_part', `A part is 1 to ${WALKTHROUGH_LIMITS.partBytes} bytes.`)
      const others = await audio.find({ walkthroughId: id, index: { $ne: index } }, { projection: { bytes: 1 } }).toArray()
      const total = others.reduce((n, part) => n + (part.bytes || 0), 0) + bytes.byteLength
      if (total > WALKTHROUGH_LIMITS.maxBytes) refuse(413, 'too_large', 'This recording is longer than a walkthrough keeps.')
      await audio.updateOne({ _id: `${id}:${index}` }, { $set: { walkthroughId: id, index, bytes: bytes.byteLength, data: Buffer.from(bytes) } }, { upsert: true })
      return { index, bytes: total }
    },

    async finish(id, userId, { durationMs, marks }) {
      const doc = await own(id, userId)
      if (!Number.isFinite(durationMs) || durationMs < 1000) refuse(400, 'too_short', 'A walkthrough is at least a second long.')
      // a little over the limit: the recorder stops itself at the limit, and the clocks differ
      if (durationMs > WALKTHROUGH_LIMITS.maxMinutes * 60_000 + 5000) refuse(400, 'too_long', `A walkthrough is at most ${WALKTHROUGH_LIMITS.maxMinutes} minutes.`)
      const parts = await audio.find({ walkthroughId: id }, { projection: { index: 1, bytes: 1 } }).sort({ index: 1 }).toArray()
      if (!parts.length || parts.some((part, i) => part.index !== i)) refuse(400, 'missing_audio', 'Part of this recording did not arrive. Save it again.')
      const checked = checkMarks(marks, { durationMs, steps: doc.deck.viewpoints.length })
      if (checked.error) refuse(400, 'invalid_marks', checked.error)
      const at = now()
      const set = {
        status: 'ready', finishedAt: at, durationMs: Math.round(durationMs), marks: checked.marks, parts: parts.length,
        bytes: parts.reduce((n, part) => n + part.bytes, 0),
        chapters: chaptersOf(checked.marks, Math.round(durationMs), doc.deck),
        transcript: { state: 'waiting' }, summary: '',
        expiresAt: expiryOf(at, retentionDays(settings())),
      }
      await walkthroughs.updateOne({ _id: id, status: 'recording' }, { $set: set })
      return { ...doc, ...set }
    },

    read: (id) => walkthroughs.findOne({ _id: id }),
    list: (slateId) => walkthroughs.find({ slateId, status: 'ready' }, { projection: { deck: 0, marks: 0 } }).sort({ createdAt: -1 }).limit(WALKTHROUGH_LIMITS.perSlate).toArray(),

    /** The recording's bytes, in order, or null while any part is missing. */
    async audio(id) {
      const parts = await audio.find({ walkthroughId: id }).sort({ index: 1 }).toArray()
      if (!parts.length || parts.some((part, i) => part.index !== i)) return null
      return parts.map((part) => bytesOf(part.data))
    },
    async part(id, index) {
      const row = await audio.findOne({ _id: `${id}:${index}` })
      return row ? bytesOf(row.data) : null
    },

    async setResult(id, { transcript, chapters, summary }) {
      await walkthroughs.updateOne({ _id: id, status: 'ready' }, { $set: { transcript, chapters, summary: summary || '' } })
    },

    async remove(id) {
      await audio.deleteMany({ walkthroughId: id })
      const { deletedCount } = await walkthroughs.deleteOne({ _id: id })
      return deletedCount > 0
    },
    async removeSlates(slateIds) {
      const ids = (await walkthroughs.find({ slateId: { $in: slateIds } }, { projection: { _id: 1 } }).toArray()).map((d) => d._id)
      if (!ids.length) return 0
      await audio.deleteMany({ walkthroughId: { $in: ids } })
      return (await walkthroughs.deleteMany({ _id: { $in: ids } })).deletedCount
    },
    async removeAccount(userId) {
      const ids = (await walkthroughs.find({ userId }, { projection: { _id: 1 } }).toArray()).map((d) => d._id)
      if (!ids.length) return 0
      await audio.deleteMany({ walkthroughId: { $in: ids } })
      return (await walkthroughs.deleteMany({ _id: { $in: ids } })).deletedCount
    },

    /** The retention job: walkthroughs past their keep date, and recordings never finished. → how many went */
    async sweep() {
      const at = now()
      const gone = await walkthroughs.find({ $or: [
        { status: 'ready', expiresAt: { $lte: at } },
        { status: 'recording', createdAt: { $lt: new Date(at.getTime() - WALKTHROUGH_LIMITS.abandonedMs) } },
      ] }, { projection: { _id: 1 } }).limit(500).toArray()
      const ids = gone.map((d) => d._id)
      if (!ids.length) return 0
      await audio.deleteMany({ walkthroughId: { $in: ids } })
      return (await walkthroughs.deleteMany({ _id: { $in: ids } })).deletedCount
    },

    /**
     * Transcripts a restart cut off: a walkthrough waiting more than staleMs gets one more try (claimed
     * here, so two servers never both run it); one still waiting long after its try has failed. → ids
     */
    async stale({ staleMs = 15 * 60_000, giveUpMs = 60 * 60_000, max = 5 } = {}) {
      const at = now().getTime()
      await walkthroughs.updateMany(
        { status: 'ready', 'transcript.state': 'waiting', 'transcript.retried': true, finishedAt: { $lt: new Date(at - giveUpMs) } },
        { $set: { transcript: { state: 'failed', reason: 'provider' } } },
      )
      const ids = []
      while (ids.length < max) {
        const found = await walkthroughs.findOneAndUpdate(
          { status: 'ready', 'transcript.state': 'waiting', 'transcript.retried': { $ne: true }, finishedAt: { $lt: new Date(at - staleMs) } },
          { $set: { 'transcript.retried': true } },
          { projection: { _id: 1 } },
        )
        // the driver answers the row itself, or (older drivers) { value }
        const row = found && Object.hasOwn(found, 'value') && !Object.hasOwn(found, '_id') ? found.value : found
        if (!row?._id) break
        ids.push(row._id)
      }
      return ids
    },

    view: walkthroughView,
  }
}

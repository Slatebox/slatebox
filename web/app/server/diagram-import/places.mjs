// How many files are read for Import a diagram at once: as many as this server has memory for. Measured on 2026-12-26 with
// the real request (sdk-chat.cjs) against a provider that answers after three seconds: a 20 MB PDF takes about 217 MB while
// the agent reads it, two of them 400 MB, ten 1.6 GB. A server has 1,536 MB, of which the app at rest takes 675.
// People take turns, one large file each at a time; one that waits too long is told. What Slatebox always took (5 MB) never
// waits for the large ones. A link is not fetched without a place either (link, below). Runs without Meteor.
import { turns } from '../common/picture-turns.mjs'
import { roomAtRest, spareBytes } from '../common/memory-room.mjs'
import { problem } from '../actions/errors.mjs'
import { IMPORT_LIMITS } from './common.mjs'

const MB = 1024 * 1024
export const IMPORT_PLACES = Object.freeze({
  /** A file up to this size needs no place, and never waits for the large ones. */
  small: IMPORT_LIMITS.bytes,
  /** What reading a file takes, for each of its bytes (the file itself among it). */
  perByte: 11,
  /** The most they may take together: two of the largest files, or eight of 5 MB. */
  room: 440 * MB,
  /** Work that needs more than this waits until the server really has it, beside `leave` for everything else. */
  large: 60 * MB,
  leave: 100 * MB,
  /** (the agent may take a minute and a half for a long document, and two are read at once) */
  waitMs: 300_000,
  aloneMs: 30_000,
})
/** Links up to `small`: how many of one person's are in hand at once, and how many are being fetched, of one person and of everybody. */
export const LINK_PLACES = Object.freeze({ inHand: 4, fetches: 3, fetchesOfAll: 12, waitMs: 120_000 })

const busy = (words) => (error) => { throw error?.name === 'BusyError' ? problem(503, 'busy', words, { retryAfter: 20 }) : error }

export function createImportPlaces({ spare = () => spareBytes() - IMPORT_PLACES.leave, atRest = roomAtRest, ...more } = {}) {
  const { small, perByte, leave: _leave, ...set } = { ...IMPORT_PLACES, ...more }
  const line = turns({ running: 1000, atOnce: 1, all: { count: 100 }, each: { count: 5 }, spare, atRest, ...set })
  const inHand = turns({ running: 1000, atOnce: LINK_PLACES.inHand, waitMs: LINK_PLACES.waitMs, all: { count: 500 }, each: { count: 20 } })
  const fetches = turns({ running: LINK_PLACES.fetchesOfAll, atOnce: LINK_PLACES.fetches, waitMs: LINK_PLACES.waitMs, all: { count: 500 }, each: { count: 20 } })
  /** What work() gives, with a place for a file of `size` bytes until it ends. who: the person. waitMs: no longer than this. */
  async function importPlace({ who, size, waitMs }, work) {
    if (size <= small) return work()
    try {
      return await line({ who, need: size * perByte, ...(waitMs && { waitMs }) }, work)
    } catch (error) {
      if (error?.alone) throw problem(413, 'diagram_too_large', `This server has too little memory to read a file of ${Math.ceil(size / MB)} MB. Split it, or save it with fewer pages or smaller pictures, then import that.`)
      return busy('Many large files are being read right now. Try again in a moment.')(error)
    }
  }
  /** What work(got) gives for what fetch() got, a file of at most `small`: neither starts before there is a place for it. */
  importPlace.link = ({ who }, fetch, work) =>
    inHand({ who }, async () => work(await fetches({ who }, fetch))).catch(busy('Many links are being read right now. Try again in a moment.'))
  return importPlace
}

// What a page is told as it opens a slate, to say later from where it follows the slate's saved edits (publications.js
// slateOperationRuns): the revision it was handed, signed. It counts for that slate, for that person in that sign-in, on
// that page, and only while everything their access rests on is as it was (relay-seat-prints.mjs): once any of it has
// changed, the page opens the slate anew. It opens nothing itself; whether they may read the slate is asked every time.
import { createHmac, timingSafeEqual } from 'node:crypto'

/** A page left open longer than this opens the slate anew when it next asks. */
export const OPENING_LIFE_MS = 24 * 3600_000
const GATHER_MS = 10
const PAGE = /^[A-Za-z0-9_-]{16,64}$/
const NOTE = /^(\d{1,15})\.(\d{1,15})\.([A-Za-z0-9_-]{43})$/

/**
 * deps: { secret() → text, prints(seats) → Map(seat → text) (createSeatPrints), now }. who: { userId, login (the sign-in's
 * hashed token), page (what the page made up as it opened, which it sends with every question) }.
 */
export function createOpeningNotes({ secret, prints, now = Date.now, gatherMs = GATHER_MS }) {
  // a class opens a slate together: what their access rests on is read for all of them at once
  let waiting = null
  const printOf = (slateId, { userId = null, login = null }) => {
    const seat = { slateId, ask: { userId, login, tokenId: null } }
    if (!waiting) {
      const seats = []
      waiting = { seats, read: new Promise((resolve) => { setTimeout(resolve, gatherMs) }).then(() => { waiting = null; return prints(seats) }) }
    }
    waiting.seats.push(seat)
    return waiting.read.then((all) => all.get(seat))
  }
  async function signed(slateId, who, revision, at) {
    const key = createHmac('sha256', String(secret())).update('a slate\'s opening').digest()
    const rests = await printOf(slateId, who)
    return createHmac('sha256', key).update(JSON.stringify([slateId, revision, at, who.userId ?? null, who.login ?? null, who.page, rests])).digest()
  }
  return {
    /** The note for a slate handed over at `revision`, or null for a page that does not name itself (an earlier release's). */
    async give(slateId, who, revision) {
      if (!PAGE.test(who.page ?? '')) return null
      const from = Number.isInteger(revision) && revision >= 0 ? revision : 0, at = now()
      return `${from}.${at}.${(await signed(slateId, who, from, at)).toString('base64url')}`
    },
    /** The revision a note was given at, or null: not theirs, not this slate's, too old, or what their access rests on has changed. */
    async read(note, slateId, who) {
      const [, from, at, mac] = (typeof note === 'string' && NOTE.exec(note)) || []
      if (!mac || !PAGE.test(who.page ?? '') || Number(at) > now() || now() - Number(at) > OPENING_LIFE_MS) return null
      return timingSafeEqual(await signed(slateId, who, Number(from), Number(at)), Buffer.from(mac, 'base64url')) ? Number(from) : null
    },
  }
}

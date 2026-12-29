// Whose turn it is. One picture at a time is decoded or drawn on this server (picture-worker.mjs, render-svg.mjs), so two are
// never in memory together. People take turns: the next one is of whoever has waited longest since their last, so one person
// with sixty photos holds up nobody else. A wait ends: past waitMs, or when too much is waiting already, it is busy.
// The files in hand (waiting, or being read) and what the picture being read takes share one room: a large picture starts
// when it fits beside the others' files, and smaller ones go first until it does, or until it has waited holdMs: from then on
// it is next, and nothing new comes in that would keep it out.
// MIT, runs without Meteor (scripts/picture-turns.test.mjs).
import { giveBack, roomAtRest, spareBytes } from './memory-room.mjs'

export class BusyError extends Error {
  constructor() {
    super('Too many pictures are being read right now. Try again shortly.')
    this.name = 'BusyError'
    this.code = 'busy'
  }
}

/**
 * Turns, `running` at once, and atOnce of one person's. each, all: the most { count, pixels, bytes } that may wait, of one person and together.
 * room: the most bytes the files in hand (each `copies` times: its bytes, and the text it came as) and the work running
 * may take together; one that needs more even alone is refused, its error .alone. large: work that needs more than this never starts as it comes in, for others may be coming with it: it
 * waits checkMs, and then until the server really has that much left (spare, asked every checkMs):
 * others go meanwhile, and past aloneMs without room it is busy. One that would have none on a server at rest (atRest) is
 * refused at once, .alone. noRoom on the error: the wait ended for want of memory, with nothing being read meanwhile.
 */
export function turns({ running = 1, atOnce = Infinity, each = {}, all = {}, waitMs = 60_000, room = Infinity, copies = 1, large = Infinity, spare = spareBytes, checkMs = 200, aloneMs = 5000, atRest = () => Infinity, holdMs = 10_000 } = {}) {
  const lines = new Map() // who → what they have waiting, in order; the person whose turn comes next is first
  const now = new Map() // who → how many of theirs are running
  let free = running
  let heavy = 0 // how many large ones are running
  let order = 0
  const total = { count: 0, pixels: 0, bytes: 0 }
  const hand = { files: 0, work: 0 } // the files here, waiting or being read; what the work running takes
  const fits = (entry) => hand.files + hand.work + entry.need <= room
  const short = (entry, left) => entry.need > large && (entry.fresh || entry.need > left())
  const looked = () => { let left = null; return () => (left ??= spare()) } // (asked once for all that wait)
  // The one that has waited longest, once that is holdMs, but for one that waits for memory or for its person's others.
  const overdue = () => {
    let first = null
    for (const [who, { waiting }] of lines) for (const entry of waiting) if (!entry.since && (now.get(who) || 0) < atOnce && entry.at < (first?.entry.at ?? Infinity)) first = { who, entry }
    return first && Date.now() - first.entry.came >= holdMs ? first : null
  }
  let check = null // asks again soon, while a large one waits for the server to have room
  const over = (sum, size, most) => Object.keys(most).some((key) => sum[key] + size[key] > most[key])
  const add = (sum, size, sign) => { for (const key of Object.keys(sum)) sum[key] += sign * size[key] }

  // Large ones this server has no memory for just now: others go meanwhile, and past aloneMs of that they are busy.
  function lookAt(left) {
    for (const [who, { waiting }] of [...lines]) for (const entry of [...waiting]) {
      if (entry.need <= large || entry.fresh || !fits(entry)) continue
      if (entry.need <= left()) entry.since = null
      else if (Date.now() - (entry.since ??= Date.now()) >= aloneMs) leave(who, entry, { noRoom: free === running })
      else giveBack()
    }
  }
  function next() {
    while (free > 0 && lines.size) {
      const left = looked()
      lookAt(left)
      const ready = (entry) => fits(entry) && !short(entry, left) && (now.get(entry.who) || 0) < atOnce
      const late = overdue()
      // (when only files that wait keep it out, those go first: nothing new joins them)
      if (late && !fits(late.entry) && hand.work > 0) return
      const first = late && ready(late.entry) ? late.entry : null
      const [who, line] = [...lines].find(([, { waiting }]) => (first ? waiting.includes(first) : waiting.some(ready))) ?? []
      if (!line) {
        if (!lines.size) return
        // (where several run at once, one that fits beside them is looked at again too, not only when they end)
        const held = [...lines.values()].flatMap(({ waiting }) => waiting.filter((entry) => fits(entry) && (now.get(entry.who) || 0) < atOnce))
        if (held.length) {
          if (!check) {
            if (free === running && held.some((entry) => !entry.fresh)) giveBack({ idle: true })
            check = setTimeout(() => {
              check = null
              for (const { waiting } of lines.values()) for (const one of waiting) one.fresh = false
              next()
            }, checkMs)
          }
          return
        }
        // what runs will leave room; when nothing does, those that came last have to go
        if (free < running) return
        const [last, { waiting }] = [...lines].reduce((a, b) => (b[1].waiting.at(-1).at > a[1].waiting.at(-1).at ? b : a))
        leave(last, waiting.at(-1))
        continue
      }
      const [entry] = line.waiting.splice(first ? line.waiting.indexOf(first) : line.waiting.findIndex(ready), 1)
      lines.delete(who)
      if (line.waiting.length) lines.set(who, line)
      add(line.sum, entry.size, -1)
      add(total, entry.size, -1)
      clearTimeout(entry.timer)
      start(entry)
      entry.go()
    }
  }
  function start({ who, need }) {
    free -= 1
    if (need > large) heavy += 1
    hand.work += need
    now.set(who, (now.get(who) || 0) + 1)
  }
  function stop({ who, need }) {
    free += 1
    if (need > large) heavy -= 1
    hand.work -= need
    if (now.get(who) > 1) now.set(who, now.get(who) - 1)
    else now.delete(who)
  }
  function leave(who, entry, why = {}) {
    const line = lines.get(who)
    const at = line ? line.waiting.indexOf(entry) : -1
    if (at < 0) return
    line.waiting.splice(at, 1)
    if (!line.waiting.length) lines.delete(who)
    add(line.sum, entry.size, -1)
    add(total, entry.size, -1)
    hand.files -= entry.size.bytes * copies
    clearTimeout(entry.timer)
    entry.refuse(Object.assign(new BusyError(), why))
  }

  /**
   * What `work` gives, once it is this one's turn; BusyError when it cannot wait. The turn always ends with the work.
   * need: the bytes it takes while it runs, beside its file (`bytes`).
   */
  const inTurn = async ({ who = '', pixels = 0, bytes = 0, need = 0, waitMs: most = waitMs } = {}, work) => {
    const file = bytes * copies
    if (file + need > room || (need > large && need > atRest())) throw Object.assign(new BusyError(), { alone: true })
    if (free > 0 && !lines.size && !(need > large) && (now.get(who) || 0) < atOnce && hand.files + file + hand.work + need <= room) {
      start({ who, need })
      hand.files += file
    } else {
      const size = { count: 1, pixels, bytes }
      const late = overdue()
      const line = lines.get(who) || { waiting: [], sum: { count: 0, pixels: 0, bytes: 0 } }
      if (!(most > 0) || hand.files + file + hand.work > room || (late && hand.files + file + late.entry.need > room) || over(total, size, all) || (who && over(line.sum, size, each))) {
        giveBack() // (its file)
        throw new BusyError()
      }
      await new Promise((go, refuse) => {
        const entry = { who, size, need, fresh: need > large, at: (order += 1), came: Date.now(), go, refuse, timer: null }
        entry.timer = setTimeout(() => { leave(who, entry); next() }, Math.min(most, waitMs))
        line.waiting.push(entry)
        add(line.sum, size, 1)
        add(total, size, 1)
        hand.files += file
        lines.set(who, line)
        next()
      })
    }
    try {
      return await work()
    } finally {
      stop({ who, need })
      hand.files -= file
      next()
    }
  }
  /** Whether a large one is here, or one waits because what is here leaves it no room: other work gives its memory back. */
  inTurn.wantsMemory = () => heavy > 0 || [...lines.values()].some(({ waiting }) => waiting.some((entry) => entry.need > large || !fits(entry)))
  return inTurn
}

const MB = 1024 * 1024
/** Work that needs more than this waits until the server really has it. */
export const LARGE = 260 * MB
/** The one line for every picture this server decodes or draws. A class of thirty phone photos fits in it. */
export const pictureTurn = turns({
  room: 640 * MB,
  copies: 2.4,
  large: LARGE,
  atRest: roomAtRest,
  spare: () => spareBytes() - 100 * MB, // (for what comes in meanwhile)
  each: { count: 12, pixels: 480_000_000, bytes: 64 * MB },
  all: { count: 200, pixels: 1_200_000_000, bytes: 200 * MB },
})

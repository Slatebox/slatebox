// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Everything on this server that parses a repository's files for a person goes through here: a process of its own
// (child.mjs) with limits on its time, its memory and its answer, a turn in one fair queue (turns.mjs), and a short
// sentence the person can act on when a reading does not finish. A reading that is too slow or too large is not tried
// again on its own (status 422); one that found no turn or no memory, or was ended by the system, is (503).
import { readFileSync } from 'node:fs'
import { ApartError, rssOf, runApart, spareOf } from './child.mjs'
import { readersRoom } from './room.mjs'
import { readingTurns } from './turns.mjs'
import { pictureTurn } from '../common/picture-turns.mjs'

export const READING = Object.freeze({
  hardMs: 120000, stretchMs: 20000, cpuSeconds: 150, heapMb: 256, rssMb: 420, dataMb: 720,
  needMb: 192, spareMb: 96, roomMs: 10000, answerBytes: 4 * 1024 * 1024, waitMs: 180000,
})

// (a reading already begun is not given up for want of a turn: it waits as long as its run may take)
const BEGUN_WAIT_MS = 600000

/**
 * MB free for one more process: what the container has left (child.mjs spareOf), and on Linux what the machine has. None
 * while a picture wants memory: a reading does not start then, and one that goes on ends.
 */
export function freeMb({ wanted = pictureTurn.wantsMemory, container = spareOf, meminfo = () => readFileSync('/proc/meminfo', 'utf8') } = {}) {
  if (wanted()) return 0
  let machine = Infinity
  try {
    const kb = Number(/^MemAvailable:\s+(\d+) kB$/m.exec(meminfo())?.[1])
    if (kb > 0) machine = kb / 1024
  } catch { /* not Linux */ }
  return Math.min(container(), machine)
}

/** A reading that did not finish, in words for a person. */
export class ReadingError extends Error {
  constructor(code, status, message, cause) {
    super(message, cause && { cause })
    this.name = 'ReadingError'
    this.code = code
    this.status = status
    this.forPeople = true
  }
}

// a path is said as it is only when it is plain: letters, digits and the usual marks
const PLAIN = /^[\w@.+()[\]/ -]{1,160}$/
const named = (path) => {
  if (!path) return null
  if (PLAIN.test(path)) return path
  const kind = /\.[A-Za-z0-9]{1,10}$/.exec(path)?.[0]
  return kind ? `A ${kind} file` : 'A file'
}
const LEAVE_OUT = Object.freeze({ file: 'Add it to the paths to leave out, then run this again.', all: 'Leave out some of its paths, then run this again.' })

/** The words for how a reading ended. path: the file it was at, when it is known. advice: what to do about a file, and about all of it. */
export function readingError(error, { path = null, advice = LEAVE_OUT } = {}) {
  const again = 'Try again in a few minutes.'
  if (error?.code === 'busy') return new ReadingError('reading_busy', 503, `Other repositories are being read right now. ${again}`, error)
  if (error?.code === 'no_room') return new ReadingError('reading_no_room', 503, `This server has too little free memory to read the repository right now. ${again}`, error)
  // (a program's own answer, or an error that came through it, is said by whoever asked)
  if (!(error instanceof ApartError) || !['too_large', 'failed', 'stopped'].includes(error.code)) return error
  if (error.code === 'too_large' && !error.more?.killed) {
    const what = named(path)
    if (/^out of time/.test(error.message)) return new ReadingError('reading_too_slow', 422, what && /one thing/.test(error.message) ? `${what} takes too long to read. ${advice.file}` : `This repository takes too long to read. ${advice.all}`, error)
    return new ReadingError('reading_too_large', 422, what && error.message === 'out of memory' ? `${what} is too large to read. ${advice.file}` : `This repository is too large to read at once. ${advice.all}`, error)
  }
  return new ReadingError('reading_failed', 503, `The repository could not be read this time. ${again}`, error)
}

/**
 * One reading: waits for a turn and for memory, runs the program, says in words how it ended.
 *   program   its text, or () → its text (or a promise of it), made once it is its turn
 *   person    whose reading it is (the queue is fair between people)
 *   talk      child.mjs's, whose controls also hold: at(path) the file being read, rest() the turn given back while it
 *             waits for something slow, again() → a turn once more
 *   log       (error) told of a reading that did not finish: its code, and in its cause why
 */
export async function readApart(program, { person, signal = null, limits = READING, turns = readingTurns, talk = null, good, advice, spare = freeMb, memoryOf = rssOf, room = readersRoom, log = () => {} } = {}) {
  let path = null
  let turn = null
  let living = null
  let mine = null
  const ending = new AbortController()
  const waits = (waitMs = limits.waitMs) => ({ signal: signal ? AbortSignal.any([signal, ending.signal]) : ending.signal, waitMs, queue: limits.queue })
  // (one wait at a time: two answers that come back together share the one turn a person has. A wait the end of the
  // reading cuts short says how the reading ended)
  let coming = null
  const again = async (waitMs) => {
    if (turn) return
    coming ||= turns.working.take(person, waits(waitMs)).then((mine) => {
      if (ending.signal.aborted) mine()
      else turn = mine
    }, (error) => {
      if (!ending.signal.aborted && !signal?.aborted) throw readingError(error, { advice })
    }).finally(() => { coming = null })
    await coming
    if (ending.signal.aborted) throw ending.signal.reason
    if (signal?.aborted) throw signal.reason
  }
  const rest = () => {
    turn?.()
    turn = null
  }
  try {
    living = await turns.living.take(person, waits())
    await again()
    mine = await room.take({ needMb: limits.needMb, mostMb: limits.rssMb, waitMs: limits.roomMs, spare, signal })
    return await runApart(typeof program === 'function' ? await program() : program, {
      limits, good, signal, memoryOf: mine.watching(memoryOf), spare,
      talk: talk && ((pipe, controls) => talk(pipe, { ...controls, at: (now) => { path = now }, rest, again: () => again(BEGUN_WAIT_MS) })),
    })
  } catch (error) {
    const said = signal?.aborted ? signal.reason : readingError(error, { path, advice })
    ending.abort(said)
    if (said instanceof ReadingError) log(said)
    throw said
  } finally {
    ending.abort()
    mine?.end()
    rest()
    living?.()
  }
}

/**
 * The same for something a person waits for: while pictures have the memory (freeMb) it waits, and one they ended begins
 * again, all within limits.roomMs.
 */
export async function readAfterPictures(program, { limits, ...options }) {
  const began = Date.now()
  const leftMs = () => Math.max(0, limits.roomMs - (Date.now() - began))
  for (;;) {
    try {
      return await readApart(program, { ...options, limits: { ...limits, roomMs: leftMs() } })
    } catch (error) {
      if (error?.code !== 'reading_no_room' || !leftMs()) throw error
    }
  }
}

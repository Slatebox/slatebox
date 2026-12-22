// Pages, robots.txt and attached files are read by a few worker threads every reader shares, so reading one never holds
// up anybody else on this server. A reading has PAGE_POOL.timeMs and a heap of its own; one that needs more is ended,
// and its caller says what it says of any page that cannot be read. A worker is started when there is something to read
// and let go after a quiet minute. A server that cannot start one (a self-hosted setup without threads or memory for
// them) reads in this thread instead, pages up to PAGE_POOL.ownBytes.
/* global Assets */
import { Worker } from 'node:worker_threads'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { PAGE_TASKS } from './page-tasks.mjs'

export const PAGE_POOL = Object.freeze({
  workers: 2, timeMs: 5000, heapMb: 160, youngMb: 32,
  // how many readings may wait for a worker, how much they hold together, and how long each
  waiting: 100, waitingBytes: 96 * 1024 * 1024, waitMs: 5000,
  startMs: 10_000, idleMs: 60_000,
  // without workers: the most one reading takes in this thread, and how long until a worker is tried again
  ownBytes: 512 * 1024, retryMs: 10 * 60_000,
})
export const WORKER_FILE = 'page-reader/worker.cjs'

const UNREAD = Object.freeze({
  too_large: 'That page is too large to read here.', timeout: 'That page took too long to read.',
  busy: 'Too many pages are being read right now.', failed: 'That page could not be read.',
})
/** A page that could not be read. code: too_large, timeout, busy or failed (cause: what went wrong). */
export class PageUnread extends Error {
  constructor(code, cause) {
    super(UNREAD[code], cause && { cause })
    this.name = 'PageUnread'
    this.code = code
  }
}

// The worker's program: the bundle's private file, or (outside Meteor, in the unit tests) the one in the source tree.
async function workerSource() {
  if (typeof Assets !== 'undefined') return Assets.getTextAsync(WORKER_FILE)
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    for (const file of [join(dir, 'web/app/private', WORKER_FILE), join(dir, 'private', WORKER_FILE)]) if (existsSync(file)) return readFile(file, 'utf8')
    if (dirname(dir) === dir) throw new Error(`${WORKER_FILE} is not here`)
  }
}

/** → { read(task, input) → Promise, size() }. source() → the worker's program; tasks: what this thread runs without workers. */
export function createPagePool({ source = workerSource, tasks = PAGE_TASKS, log = (line) => console.error(line), now = Date.now, ...limits } = {}) { // eslint-disable-line no-console
  const { workers: size, timeMs, heapMb, youngMb, waiting: queueMax, waitingBytes, waitMs, startMs, idleMs, ownBytes, retryMs } = { ...PAGE_POOL, ...limits }
  const live = new Set()
  const queue = []
  let offUntil = 0
  let program = null

  function readHere(job) {
    if ((job.input.bytes?.length || 0) > ownBytes) return job.fail(new PageUnread('too_large'))
    try { job.done(tasks[job.task](job.input)) } catch (error) { job.fail(new PageUnread('failed', error)) }
  }
  function cannotStart(why) {
    if (now() >= offUntil) log(`[pages] no worker started (${String(why).slice(0, 200)}): trying again in a while`)
    offUntil = now() + retryMs
    if ([...live].some((one) => one.ready)) return
    for (const job of queue.splice(0)) {
      clearTimeout(job.timer)
      setImmediate(readHere, job)
    }
  }
  function end(one) {
    live.delete(one)
    clearTimeout(one.timer)
    one.thread?.terminate().catch(() => {})
  }

  async function start() {
    const one = { thread: null, ready: false, job: null, timer: null, id: 0 }
    live.add(one)
    const lost = (error) => {
      if (!live.has(one)) return
      end(one)
      if (!one.ready) return cannotStart(error?.message || error)
      one.job?.fail(new PageUnread('failed', error))
      next()
    }
    try {
      program ||= source()
      const code = await program
      one.thread = new Worker(code, { eval: true, env: {}, execArgv: [], stdin: false, resourceLimits: { maxOldGenerationSizeMb: heapMb, maxYoungGenerationSizeMb: youngMb } })
    } catch (error) {
      program = null
      return lost(error)
    }
    one.timer = setTimeout(() => lost(new Error('it did not start in time')), startMs)
    one.thread.on('message', (reply) => {
      if (!live.has(one)) return
      clearTimeout(one.timer)
      if (reply?.ready) one.ready = true
      else if (one.job && reply?.id === one.id) {
        const { job } = one
        one.job = null
        if (reply.ok) job.done(reply.value)
        else job.fail(new PageUnread('failed', new Error(reply.message)))
      }
      next()
      if (one.job || !live.has(one)) return
      // nothing to read: it keeps no process open, and goes after a while
      one.thread.unref()
      one.timer = setTimeout(() => end(one), idleMs)
      one.timer.unref()
    })
    one.thread.on('messageerror', lost)
    one.thread.on('error', lost)
    one.thread.on('exit', (code) => lost(new Error(`it stopped (${code})`)))
  }

  function give(one, job) {
    clearTimeout(job.timer)
    clearTimeout(one.timer)
    one.job = job
    one.id += 1
    one.thread.ref()
    one.timer = setTimeout(() => {
      end(one)
      job.fail(new PageUnread('timeout'))
      next()
    }, timeMs)
    // a copy of its own: the caller keeps its bytes, and nothing beside them goes along
    const bytes = job.input.bytes && new Uint8Array(job.input.bytes)
    one.thread.postMessage({ id: one.id, task: job.task, input: { ...job.input, ...(bytes && { bytes }) } }, bytes ? [bytes.buffer] : [])
  }
  function next() {
    while (queue.length) {
      const free = [...live].find((one) => one.ready && !one.job)
      if (!free) break
      give(free, queue.shift())
    }
    if (now() < offUntil) return
    const starting = [...live].filter((one) => !one.ready).length
    for (let i = starting; i < queue.length && live.size < size; i++) start()
  }

  function read(task, input) {
    return new Promise((done, fail) => {
      const job = { task, input, done, fail, timer: null }
      if (!Object.hasOwn(tasks, task)) return fail(new PageUnread('failed', new Error(`No such reading: ${task}`)))
      if (now() < offUntil && !live.size) return readHere(job)
      const held = queue.reduce((sum, one) => sum + (one.input.bytes?.length || 0), 0)
      if (queue.length >= queueMax || (held && held + (input.bytes?.length || 0) > waitingBytes)) return fail(new PageUnread('busy'))
      job.timer = setTimeout(() => {
        const at = queue.indexOf(job)
        if (at < 0) return
        queue.splice(at, 1)
        fail(new PageUnread('busy'))
      }, waitMs)
      queue.push(job)
      next()
    })
  }
  return { read, size: () => live.size }
}

const pool = createPagePool()
/** Reads one page, robots.txt or file apart: one of PAGE_TASKS and what it takes. Rejects with a PageUnread. */
export const readApart = (task, input) => pool.read(task, input)

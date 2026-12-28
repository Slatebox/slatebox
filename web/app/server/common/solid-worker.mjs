import { createHash } from 'node:crypto'
import { Worker } from 'node:worker_threads'
import { giveBack, serverMemory, serverSpare, usedShare } from './memory-room.mjs'

// 3D work on the server: a slate as solids, checked, drawn or written as a file, in a worker thread of its own, so a
// large or hostile slate never holds the app's event loop. The thread runs private/solid/worker.cjs (the engine's 3D,
// made by scripts/solid-files.mjs), gets one question, and ends with its answer, its time or its memory. A slate that is
// too much is refused as the engine refuses one: with issues ({ code, level, noteIds, message, fix? }), each naming the
// note and what to do. No Meteor here.

export const SOLID_WORK = Object.freeze({
  timeoutMs: 20_000,
  heapMb: 256,
  /** What the thread may hold outside its heap: arrays, and the kernel's memory. */
  outsideMb: 384,
  /**
   * Threads at once on this server, how many wait, and how many of one person's wait (one of theirs runs at a time). One
   * thread may hold 640 MB: two beside the app would not fit a server of 1,536 MiB.
   */
  atOnce: 1,
  waiting: 10,
  waitingEach: 1,
  /**
   * How long a question waits before it is told to ask again. Less than the 30 s an agent's script has (exec/limits.mjs
   * wallMs, and the same on the command line): one that waits longer never hears why.
   */
  waitMs: 25_000,
  /**
   * No thread starts while more than this share of the server's memory is in use, or less is free than one thread may take
   * (its heap, what is young in it, and what it holds outside), looked at again every checkMs. On 1,536 MiB the two agree.
   */
  memoryMost: 0.56,
  youngMb: 32,
  checkMs: 250,
  /**
   * With nothing at work and memory still short after settleMs (what was let go of is given back in that time), a question
   * that has waited shortMs is told so; on somebody's own small server, where waiting brings no more memory, at once.
   */
  settleMs: 2_000,
  shortMs: 10_000,
  /** How long a slate that ran out of time or memory is refused at once, and how many are remembered. */
  refusedMs: 60 * 60 * 1000,
  refusedMost: 500,
  /** As export-files.mjs keeps. */
  fileBytes: 12 * 1024 * 1024,
})

/** No file, picture or answer: `issues` says why, as the engine's own refusal does. */
export class SolidRefused extends Error {
  constructor(issues) {
    super(issues.filter((issue) => issue.level === 'stop').map((issue) => issue.message).join(' '))
    this.name = 'SolidRefused'
    this.issues = issues
  }
}
const BY_HAND = 'open the slate and press 3D: there it is checked, and its files are made, in your browser.'
/**
 * Too much 3D work at once: worth asking again after retryAfter seconds. yours: it is the person's own that waits. short:
 * nothing else is at work, the server has too little memory free.
 */
export class SolidBusy extends Error {
  constructor({ yours = false, short = false } = {}) {
    super(yours ? 'Your last 3D question is still waiting for its turn. Ask again when it has its answer.'
      : short ? `This server is short of memory for 3D work right now. Try again in a minute, or ${BY_HAND}`
        : 'Slatebox is working on other 3D files. Try again in a few seconds.')
    this.name = 'SolidBusy'
    this.retryAfter = short ? 60 : 10
  }
}
/** Somebody's own server whose memory, `bytes` in all, is too small for 3D work: asking again changes nothing. */
export class SolidTooSmall extends Error {
  constructor(bytes) {
    super(`This server has ${Math.round(bytes / 1024 ** 3 * 10) / 10} GB of memory. 3D work here needs 2 GB. Without it, ${BY_HAND}`)
    this.name = 'SolidTooSmall'
  }
}
/** A server smaller than this is too small for 3D work beside the app; one sold as 2 GB is larger. */
const SMALL = 1.75 * 1024 ** 3

// ---- naming the notes that cost most ------------------------------------------------------------

/** An outline or artwork this long is worth naming as what a slate spends its time on. */
const HEAVY = 2000
const drawn = (options) => [options.vectorPath, options.svgContent, options.svgString].reduce((sum, text) => sum + (typeof text === 'string' ? text.length : 0), 0)
/** A note in a sentence, as the engine's own sentences name one: its words in quotes, else its id. */
export function noteNamed(node) {
  const words = Array.from((typeof node?.options?.text === 'string' ? node.options.text : '').slice(0, 400).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim())
  return words.length ? `“${words.length > 40 ? words.slice(0, 39).join('').trimEnd() + '…' : words.join('')}”` : `the note ${node?.options?.id}`
}
/** The one or two notes with the longest outlines or artwork, of the notes asked for: [] when none stands out. */
export function heaviestNotes(slate, ids) {
  const only = ids && new Set(ids)
  const sized = (slate.nodes || []).filter((node) => node?.options && (!only || only.has(node.options.id))).map((node) => ({ node, size: drawn(node.options) }))
  sized.sort((a, b) => b.size - a.size)
  return sized.slice(0, 2).filter(({ size }) => size >= HEAVY && size * 3 >= sized[0].size).map(({ node }) => node)
}
const stop = (code, noteIds, message) => [{ code, level: 'stop', noteIds, message }]
const both = (names) => names.join(' and ')
const upper = (text) => text[0].toUpperCase() + text.slice(1)

/** The refusal for a slate that ran out of time or memory. */
function tooMuch(slate, ids) {
  const heavy = heaviestNotes(slate, ids)
  if (heavy.length) {
    const it = heavy.length > 1 ? 'their outlines or artwork' : 'its outline or artwork'
    return stop('too_complex', heavy.map((node) => node.options.id), `${upper(both(heavy.map(noteNamed)))} ${heavy.length > 1 ? 'take' : 'takes'} too long to work out in 3D. Simplify ${it}, set solid.kind to flat on ${heavy.length > 1 ? 'them' : 'it'}, or pass ids to leave ${heavy.length > 1 ? 'them' : 'it'} out.`)
  }
  const total = ids?.length ?? (slate.nodes || []).length
  return stop('too_complex', [], `The ${total} notes together take too long to work out in 3D. Pass ids to work on some of them at a time.`)
}
function tooLarge(slate, { ids, format }, bytes, limit) {
  const heavy = heaviestNotes(slate, ids)
  const total = ids?.length ?? (slate.nodes || []).length
  const most = heavy.length ? ` Most of it is ${both(heavy.map(noteNamed))}: simplify ${heavy.length > 1 ? 'their outlines' : 'the outline'}, or pass ids to leave ${heavy.length > 1 ? 'them' : 'it'} out.` : ` It holds ${total} notes: pass ids to export some of them at a time.`
  const smaller = ['stl', 'obj', 'usdz'].includes(format) ? ' 3MF is much smaller for the same shapes.' : ''
  return stop('too_large', heavy.map((node) => node.options.id), `The file is ${(bytes / 1048576).toFixed(1)} MB, over the ${Math.round(limit / 1048576)} MB limit.${most}${smaller}`)
}
function broke(slate, noteIds) {
  const nodes = (slate.nodes || []).filter((node) => noteIds.includes(node?.options?.id))
  if (!nodes.length) return stop('too_complex', [], 'These notes could not be made into solids. Pass ids to work on some of them at a time, and simplify the one that is refused.')
  const [first, ...rest] = nodes.map(noteNamed)
  const holes = rest.length > 2 ? ` (with ${rest.length} notes joined to it or cut from it)` : rest.length ? ` (with ${both(rest)})` : ''
  return stop('too_complex', nodes.map((node) => node.options.id), `${upper(first)}${holes} could not be made into a solid. Simplify its outline, move the holes that touch its edge or each other, or pass ids to leave it out.`)
}

// ---- the threads ---------------------------------------------------------------------------------

/** What of a slate the engine reads, as plain data. A picture is never read, only that there is one. */
function plain(slate) {
  const small = (key, value) => (typeof value === 'string' && value.startsWith('data:') && value.length > 200 ? 'data:,' : value)
  const copy = (value) => JSON.parse(JSON.stringify(value, small))
  try { return copy({ options: slate.options ?? {}, nodes: slate.nodes ?? [] }) } catch (error) {
    // Lists in lists, thousands deep (nothing the canvas makes): said of the note that has them.
    if (!(error instanceof RangeError)) throw error
    const deep = (slate.nodes ?? []).filter((node) => { try { copy(node); return false } catch { return true } })
    throw new SolidRefused(stop('too_complex', deep.map((node) => node?.options?.id).filter((id) => typeof id === 'string'), deep.length ? `${upper(noteNamed(deep[0]))} holds data nested too deep to work out in 3D. Set its drawing again, or pass ids and leave it out of the slate you send.` : 'The settings of this slate are nested too deep to work out in 3D.'))
  }
}

/**
 * file: private/solid/worker.cjs; wasm: private/solid/manifold.wasm (paths).
 * → run({ key, op, slate, options }) → what the engine answers. op: check, write or picture; options: the engine's own
 *   (ids, space, and for, format, view …); key: who asks. Throws SolidRefused, SolidBusy or SolidTooSmall.
 *
 * It is shared by person, not by who asked first: a free thread goes to whoever was served longest ago, one of each
 * person's at a time, and people whose work ran out of time never hold all the threads, so a short question waits at
 * most for the work that already runs. Nothing starts while the server's memory is short, and a wait ends at waitMs. All
 * of this is per-pod: each server shares out its own threads. used: the share of its memory in use; spare: what is free of
 * it, and memory: all of it, in bytes; own: whether this is somebody's own server, where who reads a refusal can have it made larger.
 */
export function createSolidRunner({ file, wasm, limits: given = {}, used = usedShare, spare = serverSpare, memory = serverMemory, own = false }) {
  const limits = { ...SOLID_WORK, ...given }
  const running = new Set()
  const queue = []
  /** When each person was last given a thread (a count, not a time), and who last ran out of time or memory. */
  const served = new Map()
  const slow = new Set()
  let turns = 0
  let looking = null
  /** Since when memory has been short with nothing at work and somebody waiting. */
  let shortSince = null
  const isShort = () => used() > limits.memoryMost || spare() < (limits.heapMb + limits.youngMb + limits.outsideMb) * 1048576
  const isSmall = () => own && memory() < SMALL
  const busy = () => {
    const short = running.size < limits.atOnce && isShort()
    return short && isSmall() ? new SolidTooSmall(memory()) : new SolidBusy({ short })
  }
  const sendAway = (job) => {
    queue.splice(queue.indexOf(job), 1)
    clearTimeout(job.patience)
    job.reject(busy())
  }

  function next() {
    while (running.size < limits.atOnce && queue.length) {
      if (isShort()) {
        giveBack()
        const now = Date.now()
        shortSince = running.size ? null : shortSince ?? now
        if (shortSince !== null && now - shortSince >= limits.settleMs)
          for (const job of queue.filter((one) => isSmall() || now - one.since >= limits.shortMs)) sendAway(job)
        // per-pod: looks at this server's own memory, for as long as somebody waits for it
        looking ??= setTimeout(() => { looking = null; next() }, limits.checkMs)
        return
      }
      shortSince = null
      const held = limits.atOnce > 1 && [...running].filter((key) => slow.has(key)).length >= limits.atOnce - 1
      const free = queue.filter((job) => !running.has(job.key) && !(held && slow.has(job.key)))
      if (!free.length) return
      const job = free.reduce((first, one) => ((served.get(one.key) ?? 0) < (served.get(first.key) ?? 0) ? one : first))
      queue.splice(queue.indexOf(job), 1)
      clearTimeout(job.patience)
      running.add(job.key)
      served.delete(job.key)
      served.set(job.key, ++turns)
      // The ones served longest ago are the first to go: they count as never served, which puts them no worse.
      for (const key of served.keys()) { if (served.size <= 1000) break; served.delete(key) }
      job.start().finally(() => { running.delete(job.key); next() })
    }
  }

  // What ran out of time or memory, by what was asked of which slate. After a check, or a second question, nothing more
  // is tried on that slate as it is: any change to it is another slate.
  const refused = new Map()
  const print = ({ slate, options: { ids } }) => createHash('sha256').update(JSON.stringify([slate, ids ? [...ids].sort() : null])).digest('base64')
  const refusedBefore = (key, { op, options }) => {
    const past = refused.get(key)
    if (!past) return null
    if (past.until < Date.now()) { refused.delete(key); return null }
    return past.all || past.asked.has(JSON.stringify([op, options])) ? past.issues : null
  }
  const remember = (key, { op, options }, issues) => {
    const past = refused.get(key) ?? { asked: new Set() }
    refused.delete(key)
    refused.set(key, { asked: past.asked.add(JSON.stringify([op, options])), all: op === 'check' || past.asked.size > 1, issues, until: Date.now() + limits.refusedMs })
    for (const old of refused.keys()) { if (refused.size <= limits.refusedMost) break; refused.delete(old) }
  }

  const thread = ({ op, slate, options }, ranOut) => new Promise((resolve, reject) => {
    const worker = new Worker(file, {
      env: {}, execArgv: [], stdin: false, stdout: true, stderr: true,
      resourceLimits: { maxOldGenerationSizeMb: limits.heapMb, maxYoungGenerationSizeMb: limits.youngMb, stackSizeMb: 4 },
      workerData: { wasm, memoryMb: limits.outsideMb, fileBytes: limits.fileBytes },
    })
    let done = false
    const finish = (settle, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearInterval(watch)
      worker.terminate().catch(() => {})
      settle(value)
    }
    const refuse = (issues) => { let error; try { error = new SolidRefused(issues()) } catch (problem) { error = problem } finish(reject, error) }
    const much = () => refuse(() => { const issues = tooMuch(slate, options.ids); if (!done) ranOut(issues); return issues })
    const timer = setTimeout(much, limits.timeoutMs)
    // The heap's limit does not count arrays and the kernel's memory, so they are looked at while it works.
    // per-pod: watches the memory of this server's own worker, for as long as it runs
    const watch = setInterval(() => {
      worker.getHeapStatistics?.().then((now) => { if (now.external_memory > limits.outsideMb * 1048576) much() }).catch(() => {})
    }, 200)
    worker.once('message', (answer) => {
      if (answer.answer) return finish(resolve, answer.answer)
      if (answer.issues) return refuse(() => answer.issues)
      if (answer.tooLarge) return refuse(() => tooLarge(slate, options, answer.tooLarge, limits.fileBytes))
      console.error('[solids] the engine could not work with a slate:', answer.failed)
      return refuse(() => broke(slate, answer.noteIds || []))
    })
    worker.once('error', (error) => {
      if (error?.code === 'ERR_WORKER_OUT_OF_MEMORY') return much()
      return finish(reject, error)
    })
    worker.once('exit', (code) => finish(reject, new Error(`The 3D worker stopped (exit ${code}).`)))
    try { worker.postMessage({ op, slate, options }) } catch (error) { finish(reject, error) }
  })

  return {
    limits,
    async run({ key = '', op, slate, options = {} }) {
      const work = { op, slate: plain(slate), options }, asked = print(work)
      const known = refusedBefore(asked, work)
      if (known) throw new SolidRefused(known)
      const waits = new Map([[key, 0]])
      for (const job of queue) waits.set(job.key, (waits.get(job.key) ?? 0) + 1)
      if (waits.get(key) >= limits.waitingEach) throw new SolidBusy({ yours: true })
      if (queue.length >= limits.waiting) {
        // A full room is made room in by whoever has most waiting: their last one is told to ask again.
        const [most, count] = [...waits].reduce((first, one) => (one[1] > first[1] ? one : first))
        if (count <= waits.get(key) + 1) throw busy()
        sendAway(queue.findLast((job) => job.key === most))
      }
      return new Promise((resolve, reject) => {
        // Asked twice before the first was refused: the second is refused as it gets its turn.
        const start = async () => {
          const since = refusedBefore(asked, work)
          if (since) { reject(new SolidRefused(since)); return }
          let out = false
          try { resolve(await thread(work, (issues) => { out = true; remember(asked, work, issues) })) } catch (error) { reject(error) }
          if (out) slow.add(key)
          else slow.delete(key)
        }
        const job = { key, start, reject, since: Date.now() }
        // per-pod: one question's wait in this server's own line
        job.patience = setTimeout(() => sendAway(job), limits.waitMs)
        if (!queue.length) shortSince = null
        queue.push(job)
        next()
      })
    },
  }
}

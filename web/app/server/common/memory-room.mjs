// How much memory this server's container has left, as the system counts it, for work that is about to take a lot
// (picture-turns.mjs, solid-worker.mjs). Where there is no container, or no limit on it, there is always room; 3D looks at
// the machine's own memory then. MIT, runs without Meteor (scripts/picture-turns.test.mjs, solid-actions.test.mjs).
import { readFileSync } from 'node:fs'
import { getHeapStatistics, setFlagsFromString } from 'node:v8'
import { runInNewContext } from 'node:vm'

/** Where the system says it (a test says otherwise). */
export const MEMORY = { at: '/sys/fs/cgroup', machine: '/proc/meminfo' }

/** The bytes left: the container's limit less what is in use, but for files the system only keeps to read again (of those it reads often, half). */
export function spareBytes(at = MEMORY.at) {
  try {
    const most = Number(readFileSync(`${at}/memory.max`, 'utf8'))
    const stat = readFileSync(`${at}/memory.stat`, 'utf8')
    const said = (name) => Number(new RegExp(`^${name} (\\d+)$`, 'm').exec(stat)?.[1] ?? 0)
    return Number.isFinite(most) ? most - Number(readFileSync(`${at}/memory.current`, 'utf8')) + said('inactive_file') + said('active_file') / 2 : Infinity
  } catch {
    return Infinity
  }
}

/** How much of the container's limit is in use, 0 to 1; 0 where there is no limit. */
export function usedShare(at = MEMORY.at) {
  try {
    const most = Number(readFileSync(`${at}/memory.max`, 'utf8'))
    return Number.isFinite(most) && most > 0 ? 1 - spareBytes(at) / most : 0
  } catch {
    return 0
  }
}

/** The machine's memory, for a container without a limit: { most, spare } in bytes, or null where the system does not say. */
function machineMemory(at) {
  try {
    const said = (name) => Number(new RegExp(`^${name}:\\s+(\\d+) kB$`, 'm').exec(readFileSync(at, 'utf8'))[1]) * 1024
    return { most: said('MemTotal'), spare: said('MemAvailable') }
  } catch {
    return null
  }
}
const limited = (at) => { try { return Number.isFinite(Number(readFileSync(`${at}/memory.max`, 'utf8'))) } catch { return false } }

/** The bytes left on this server: of its container's limit, else of the machine's memory; Infinity where neither is known. */
export const serverSpare = ({ at, machine } = MEMORY) => (limited(at) ? spareBytes(at) : machineMemory(machine)?.spare ?? Infinity)
/** This server's memory in bytes: its container's limit, else the machine's; Infinity where neither is known. */
export const serverMemory = ({ at, machine } = MEMORY) => (limited(at) ? Number(readFileSync(`${at}/memory.max`, 'utf8')) : machineMemory(machine)?.most ?? Infinity)

// What the app itself takes when nothing is being done (measured: 675 MB), and some to spare.
const AT_REST = 800 * 1024 * 1024
/** The most there is for one piece of work when this server is at rest. */
export function roomAtRest(at = MEMORY.at) {
  try {
    const most = Number(readFileSync(`${at}/memory.max`, 'utf8'))
    return Number.isFinite(most) ? most - AT_REST : Infinity
  } catch {
    return Infinity
  }
}

let collect = null
/** Everything the app has let go of, collected. → a promise that keeps when it is done; none where that cannot be asked for. */
function collectAll() {
  try {
    if (!collect) {
      setFlagsFromString('--expose-gc')
      collect = runInNewContext('gc')
    }
    return Promise.resolve(collect({ type: 'major', execution: 'async' })).catch(() => {})
  } catch {
    return Promise.resolve() // it comes back by itself, later
  }
}
let last = -Infinity
const resting = new Set()
/** `letGo` ends something kept at hand only to be quick; called by giveBack. */
export const whenShort = (letGo) => resting.add(letGo)
/**
 * Gives back now what the app has let go of, rather than when the app next needs it (at most every two seconds). idle: no
 * picture is being read, so what is kept at hand goes too.
 */
export function giveBack({ idle = false } = {}) {
  if (idle) for (const letGo of resting) letGo()
  if (performance.now() - last < 2000) return
  last = performance.now()
  collectAll()
}

const heapNow = () => getHeapStatistics().used_heap_size
/**
 * For a long run of work in many pieces, asked before each piece: once the app holds `grown` bytes more than after the
 * last time, waits until what the pieces before took is given back. → keepSmall(), with a count of its own.
 */
export function smallSteps({ grown = 32 * 1024 * 1024, heap = heapNow, collect: give = collectAll } = {}) {
  let least = 0
  return async function keepSmall() {
    if (least && heap() - least < grown) return false
    await give()
    least = heap()
    return true
  }
}

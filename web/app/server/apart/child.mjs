// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Runs one of the server's own bundled readers in a process of its own, with its own limits: it can be ended at any time,
// whatever it is doing, and everything it held goes with it.
//
// It gets: its program on its input, a heap limit, nothing of the server's environment, no files, no other process
// (Node's permission model), no network unless net says so, a lower priority than the app, the kernel's first pick when
// memory runs out, a limit on all its memory together, and a hard end. It gives back one JSON answer, capped. With talk,
// it also has one pipe to the app (talk.mjs), for what the app reads for it: its files, its rows, its log lines.
//
// Used by /map (../repo-map/scan.mjs) and by everything that reads a repository's files (readings.mjs).
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

// (sqlite opens files past the permission model)
const flags = ({ heapMb, net }) => ['--permission', ...(net ? ['--allow-net'] : []), '--no-experimental-sqlite', '--no-warnings', `--max-old-space-size=${heapMb}`, '--max-semi-space-size=16', '-']

// The kernel's own limits, which hold even when this server is busy, or killed with nobody left to end the reader: its
// processor time, and the memory it may ask for (Linux; some 250 MB of that is asked for and never used). At a lower
// priority than the app. (exec: the reader takes the shell's place, so it is the one child)
const SHELL = '/bin/sh'
const command = (limits) => (process.platform !== 'win32' && existsSync(SHELL)
  ? [SHELL, ['-c', `ulimit -t ${Math.ceil(limits.cpuSeconds)}; ulimit -d ${limits.dataMb * 1024} 2>/dev/null; unset PWD OLDPWD SHLVL; exec nice -n 10 "$0" "$@"`, process.execPath, ...flags(limits)]]
  : [process.execPath, flags(limits)])

// Slatebox Cloud's image runs as root: the reader does not (nobody: it can read nothing of the app's, and signal nothing)
const NOBODY = 65534
const someone = () => (process.platform === 'linux' && process.getuid?.() === 0 ? { uid: NOBODY, gid: NOBODY } : {})

/** All the memory a process holds, in MB, where the system says (Linux), else 0. */
export function rssOf(pid) {
  try {
    return Number(readFileSync(`/proc/${pid}/status`, 'latin1').match(/^VmRSS:\s+(\d+) kB$/m)?.[1] || 0) / 1024
  } catch {
    return 0
  }
}

/**
 * The memory this server's container still has, in MB (Infinity: no limit, or the system does not say). What the kernel
 * keeps of files it can let go at once is counted as free.
 */
export function spareOf(read = (file) => readFileSync(`/sys/fs/cgroup/${file}`, 'latin1')) {
  try {
    const most = Number(read('memory.max'))
    if (!(most > 0)) return Infinity // "max": no limit
    const files = Number(read('memory.stat').match(/^inactive_file (\d+)$/m)?.[1] || 0)
    return (most - (Number(read('memory.current')) - files)) / 1048576
  } catch {
    return Infinity
  }
}

// a reading still going when the server ends goes with it
const going = new Set()
let watching = false
const watchExit = () => {
  if (watching) return
  watching = true
  process.once('exit', () => { for (const child of going) child.kill('SIGKILL') })
}

/** What went wrong with a reader: code is too_large (time, memory, answer), no_room, killed, stopped, failed, or its own. */
export class ApartError extends Error {
  constructor(code, message, more = {}) {
    super(message)
    this.name = 'ApartError'
    this.code = code
    this.more = more
  }
}

/**
 * program: the reader's source. limits: { hardMs, cpuSeconds, heapMb, rssMb, dataMb, answerBytes, spareMb }, and with talk
 * stretchMs: the longest it may work without saying anything (hardMs is all of its working time together).
 *   net      whether it may use the network
 *   good     (value) → whether an answer is one
 *   signal   ends it (stopped)
 *   talk     (pipe, { end, pause, resume }) → what to do when it is over: its pipe to the app, a way to end it with an
 *            error, and its clock, which stands still while it waits for the app
 * → its answer's value, or an ApartError
 */
export function runApart(program, { limits, net = false, good = (value) => value !== undefined, signal = null, talk = null, memoryOf = rssOf, spare = spareOf }) {
  const { hardMs, stretchMs = Infinity, cpuSeconds, heapMb, rssMb, dataMb, answerBytes, spareMb } = limits
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApartError('stopped', 'stopped'))
    watchExit()
    // (a company's own certificate authority, where the server is given one, is needed to reach github.com at all)
    const own = net && process.env.NODE_EXTRA_CA_CERTS ? { NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS } : {}
    const child = spawn(...command({ heapMb, cpuSeconds, dataMb, net }), { ...someone(), env: own, cwd: '/', stdio: ['pipe', 'pipe', 'ignore', ...(talk ? ['pipe'] : [])], windowsHide: true })
    going.add(child)
    let done = false
    let over = null
    let timer = null
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearInterval(watch)
      signal?.removeEventListener('abort', stop)
      child.kill('SIGKILL')
      child.stdout.destroy()
      child.stdio[3]?.destroy()
      try { over?.() } catch { /* the reader is gone either way */ }
      fn(value)
    }
    const fail = (code, message, more) => finish(reject, new ApartError(code, message, more))
    const stop = () => fail('stopped', 'stopped')
    signal?.addEventListener('abort', stop, { once: true })
    // its own time: what is left of it, and since when it runs (null: it waits for the app)
    let left = hardMs
    let since = null
    const resume = () => {
      if (done || since !== null) return
      since = Date.now()
      timer = setTimeout(() => fail('too_large', stretchMs < left ? 'out of time at one thing' : 'out of time'), Math.max(0, Math.min(left, stretchMs)))
    }
    const pause = () => {
      if (since === null) return
      clearTimeout(timer)
      left -= Date.now() - since
      since = null
    }
    resume()
    // (the app may need the rest of the container's memory while a reading goes on. The reading ends first: Kubernetes
    // ends every process of a container that runs out, whichever the kernel picked)
    // per-pod: it watches this server's own reader, while there is one
    const watch = setInterval(() => {
      if (memoryOf(child.pid) > rssMb) fail('too_large', 'out of memory')
      else if (spare() < spareMb) fail('no_room', 'the server needs its memory')
    }, 50)
    if (child.pid) {
      try { writeFileSync(`/proc/${child.pid}/oom_score_adj`, '1000') } catch { /* not Linux */ }
    }
    const chunks = []
    let size = 0
    child.stdout.on('data', (chunk) => {
      size += chunk.length
      if (size > answerBytes) return fail('too_large', 'the answer is too long')
      chunks.push(chunk)
    })
    child.once('error', (error) => fail('failed', error.message))
    child.once('exit', () => going.delete(child))
    child.once('close', (code, ended) => {
      if (done) return
      let reply = null
      try { reply = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { /* it ended before it answered */ }
      if (reply?.ok && good(reply.value)) return finish(resolve, reply.value)
      if (reply && !reply.ok) return fail(String(reply.code || 'failed'), String(reply.message || ''), reply)
      if (ended === 'SIGXCPU') return fail('too_large', 'out of time')
      // V8 out of memory ends with an abort; the kernel's own choice is a kill
      const killed = ended === 'SIGKILL' || code === 137
      return killed || ['SIGABRT', 'SIGTRAP', 'SIGILL'].includes(ended) || [133, 134].includes(code) ? fail('too_large', 'out of memory', { killed }) : fail('failed', 'the reader stopped')
    })
    child.stdin.on('error', () => {})
    if (talk && child.stdio[3]) {
      child.stdio[3].on('error', () => {})
      over = talk(child.stdio[3], { end: (error) => finish(reject, error), pause, resume })
    }
    child.stdin.end(program)
  })
}

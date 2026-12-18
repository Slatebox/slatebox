// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Runs worker.mjs's bundle for one repository in a process of its own, not a thread: what it reads was written by
// strangers, and a thread shares the app's memory. A thread's limit counts only JavaScript's own heap, so the buffers a
// pack unpacks into are the app's, and a V8 that runs out in a way it cannot end kindly ends the whole server. A process
// can be ended at any time, whatever it is doing, and everything it held goes with it.
//
// It gets: its program and the repository's name on its input, a heap limit, nothing of the server's environment, no
// files, no other process (Node's permission model), a lower priority than the app, the kernel's first pick when memory
// runs out, a limit on all its memory together, and a hard end. It gives back one JSON answer, capped.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { SourceError } from './git-source.mjs'

// Measured in the images (2026-12-18, 31 repositories): most take 80 to 210 MB, vscode 284, linux 378. A server of
// Slatebox Cloud at rest has 450 to 530 MB of its 1,536 to spare, so a reading starts where there is needMb, may take
// rssMb, and ends when less than spareMb is left for the app.
export const SCAN = Object.freeze({ softMs: 25000, hardMs: 32000, cpuSeconds: 45, heapMb: 256, rssMb: 420, dataMb: 720, needMb: 384, spareMb: 128, answerBytes: 4 * 1024 * 1024 })

// (sqlite opens files past the permission model)
const flags = ({ heapMb }) => ['--permission', '--allow-net', '--no-experimental-sqlite', '--no-warnings', `--max-old-space-size=${heapMb}`, '--max-semi-space-size=16', '-']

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
function rssOf(pid) {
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

/** source: the bundle's text. at: { owner, name, repo, sha, branch }. → { map, layouts, ms }, or a SourceError */
export function scanApart(source, at, { softMs = SCAN.softMs, hardMs = SCAN.hardMs, cpuSeconds = SCAN.cpuSeconds, heapMb = SCAN.heapMb, rssMb = SCAN.rssMb, dataMb = SCAN.dataMb, answerBytes = SCAN.answerBytes, memoryOf = rssOf, spare = spareOf, spareMb = SCAN.spareMb } = {}) {
  return new Promise((resolve, reject) => {
    watchExit()
    // (a company's own certificate authority, where the server is given one, is needed to reach github.com at all)
    const own = process.env.NODE_EXTRA_CA_CERTS ? { NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS } : {}
    const child = spawn(...command({ heapMb, cpuSeconds, dataMb }), { ...someone(), env: own, cwd: '/', stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    going.add(child)
    let done = false
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      clearInterval(watch)
      child.kill('SIGKILL')
      child.stdout.destroy()
      fn(value)
    }
    const fail = (code, message, more) => finish(reject, new SourceError(code, message, more))
    const timer = setTimeout(() => fail('too_large', 'out of time'), hardMs)
    // per-pod: it watches this server's own reader, while there is one
    // (the app may need the rest of the container's memory while a reading goes on. The reading ends first: Kubernetes
    // ends every process of a container that runs out, whichever the kernel picked)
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
    child.once('close', (code, signal) => {
      if (done) return
      let reply = null
      try { reply = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { /* it ended before it answered */ }
      if (reply?.ok && reply.value?.map) return finish(resolve, reply.value)
      if (reply && !reply.ok) return fail(String(reply.code || 'failed'), String(reply.message || ''), { retryAfter: Number(reply.retryAfter) || 0, refused: reply.refused === true })
      if (signal === 'SIGXCPU') return fail('too_large', 'out of time')
      // V8 out of memory ends with an abort; the kernel's own choice is a kill
      return ['SIGABRT', 'SIGKILL', 'SIGTRAP', 'SIGILL'].includes(signal) || [133, 134, 137].includes(code) ? fail('too_large', 'out of memory') : fail('failed', 'the reader stopped')
    })
    child.stdin.on('error', () => {})
    child.stdin.end(`globalThis.repoMapJob=${JSON.stringify({ at, deadline: Date.now() + softMs })};\n${source}`)
  })
}

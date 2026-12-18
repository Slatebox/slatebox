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
import os from 'node:os'
import { SourceError } from './git-source.mjs'

export const SCAN = Object.freeze({ softMs: 25000, hardMs: 32000, cpuSeconds: 45, heapMb: 256, rssMb: 600, answerBytes: 4 * 1024 * 1024 })

const flags = ({ heapMb }) => ['--permission', '--allow-net', '--no-warnings', `--max-old-space-size=${heapMb}`, '--max-semi-space-size=16', '-']

// The kernel's own limit on its processor time, which holds even when this server is killed and nobody is left to end it
// (exec: the reader takes the shell's place, so it is the one child)
const SHELL = '/bin/sh'
const command = (limits) => (process.platform !== 'win32' && existsSync(SHELL)
  ? [SHELL, ['-c', `ulimit -t ${Math.ceil(limits.cpuSeconds)}; unset PWD OLDPWD SHLVL; exec "$0" "$@"`, process.execPath, ...flags(limits)]]
  : [process.execPath, flags(limits)])

/** All the memory a process holds, in MB, where the system says (Linux), else 0. */
function rssOf(pid) {
  try {
    return Number(readFileSync(`/proc/${pid}/status`, 'latin1').match(/^VmRSS:\s+(\d+) kB$/m)?.[1] || 0) / 1024
  } catch {
    return 0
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
export function scanApart(source, at, { softMs = SCAN.softMs, hardMs = SCAN.hardMs, cpuSeconds = SCAN.cpuSeconds, heapMb = SCAN.heapMb, rssMb = SCAN.rssMb, answerBytes = SCAN.answerBytes, memoryOf = rssOf } = {}) {
  return new Promise((resolve, reject) => {
    watchExit()
    // (a company's own certificate authority, where the server is given one, is needed to reach github.com at all)
    const own = process.env.NODE_EXTRA_CA_CERTS ? { NODE_EXTRA_CA_CERTS: process.env.NODE_EXTRA_CA_CERTS } : {}
    const child = spawn(...command({ heapMb, cpuSeconds }), { env: own, cwd: '/', stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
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
    const watch = setInterval(() => { if (memoryOf(child.pid) > rssMb) fail('too_large', 'out of memory') }, 100)
    if (child.pid) {
      try { os.setPriority(child.pid, 10) } catch { /* it runs as the app does */ }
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

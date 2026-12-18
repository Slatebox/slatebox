// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Runs worker.mjs's bundle for one repository: a thread with a heap limit, no environment, and a hard end.
import { Worker } from 'node:worker_threads'
import { SourceError } from './git-source.mjs'

export const SCAN = Object.freeze({ softMs: 25000, hardMs: 32000, heapMb: 512 })

/** source: the bundle's text. at: { owner, name, repo, sha, branch }. → { map, layouts, ms }, or a SourceError */
export function scanInWorker(source, at, { softMs = SCAN.softMs, hardMs = SCAN.hardMs, heapMb = SCAN.heapMb } = {}) {
  return new Promise((resolve, reject) => {
    let done = false
    const worker = new Worker(source, { eval: true, env: {}, workerData: { at, deadline: Date.now() + softMs }, resourceLimits: { maxOldGenerationSizeMb: heapMb, maxYoungGenerationSizeMb: 64 } })
    const finish = (fn, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      worker.terminate().catch(() => {})
      fn(value)
    }
    const timer = setTimeout(() => finish(reject, new SourceError('too_large', 'out of time')), hardMs)
    worker.once('message', (reply) => (reply?.ok ? finish(resolve, reply.value) : finish(reject, new SourceError(reply?.code || 'failed', reply?.message))))
    worker.once('error', (error) => finish(reject, new SourceError(error?.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'too_large' : 'failed', String(error?.message || error).slice(0, 300))))
    worker.once('exit', () => finish(reject, new SourceError('failed', 'the reader stopped')))
  })
}

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Runs worker.mjs's bundle for one repository in a process of its own (../apart/child.mjs: what it gets, what it may do and
// how it is ended), with the network, since it downloads the repository itself.
import { runApart } from '../apart/child.mjs'
import { SourceError } from './git-source.mjs'

export { spareOf } from '../apart/child.mjs'

// Measured in the images (2026-12-18, 31 repositories): most take 80 to 210 MB, vscode 284, linux 378. A server of
// Slatebox Cloud at rest has 450 to 530 MB of its 1,536 to spare, so a reading starts where there is needMb, may take
// rssMb, and ends when less than spareMb is left for the app.
export const SCAN = Object.freeze({ softMs: 25000, hardMs: 32000, cpuSeconds: 45, heapMb: 256, rssMb: 420, dataMb: 720, needMb: 384, spareMb: 128, answerBytes: 4 * 1024 * 1024 })

/** source: the bundle's text. at: { owner, name, repo, sha, branch }. → { map, layouts, ms }, or a SourceError */
export function scanApart(source, at, { softMs = SCAN.softMs, hardMs = SCAN.hardMs, cpuSeconds = SCAN.cpuSeconds, heapMb = SCAN.heapMb, rssMb = SCAN.rssMb, dataMb = SCAN.dataMb, answerBytes = SCAN.answerBytes, spareMb = SCAN.spareMb, memoryOf, spare } = {}) {
  return runApart(`globalThis.repoMapJob=${JSON.stringify({ at, deadline: Date.now() + softMs })};\n${source}`, {
    limits: { hardMs, cpuSeconds, heapMb, rssMb, dataMb, answerBytes, spareMb }, net: true, good: (value) => Boolean(value?.map), memoryOf, spare,
  }).catch((error) => {
    throw new SourceError(error.code, error.message, { retryAfter: Number(error.more?.retryAfter) || 0, refused: error.more?.refused === true })
  })
}

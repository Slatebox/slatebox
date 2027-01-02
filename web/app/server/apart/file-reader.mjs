// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A diagram file, or a document the agent reads, taken apart in a process of its own (files.mjs starts it). The file comes
// over the pipe as it is, the rest as a job before the program. This file is the source; scripts/repo-reading-program.mjs
// bundles it into private/apart/files.cjs, which is what the server runs.
import { createReadStream } from 'node:fs'
import { DiagramImportError } from '../diagram-import/common.mjs'
import { takeApart } from '../diagram-import/take-apart.mjs'
import { takeFonts } from './no-engine.mjs'
import { frameReader } from './talk.mjs'

/** An answer as text. Bytes in it (a file's pictures) are written once each, however many notes show them. */
export function written(answer) {
  const held = new Map()
  const value = JSON.stringify(answer, function (key, was) {
    const now = this[key]
    if (!Buffer.isBuffer(now)) return was
    if (!held.has(now)) held.set(now, held.size)
    return { $bytes: held.get(now) }
  })
  return `{"ok":true,"value":{"answer":${value},"bytes":${JSON.stringify([...held.keys()].map((bytes) => bytes.toString('base64')))}}}`
}

// the job is put before the program on its input; a test that imports this file sets none
const job = globalThis.readingJob
if (job?.file) {
  // (a pipe already open, read as a file: this process may use no network. process.exit would wait for that read)
  const answer = (text) => process.stdout.write(text, () => process.kill(process.pid, 'SIGKILL'))
  const refused = (error) => answer(JSON.stringify({ ok: false, code: error instanceof DiagramImportError ? error.code : 'failed', message: String(error?.message || error).slice(0, 2000), unforeseen: error?.unforeseen }))
  createReadStream(null, { fd: 3, autoClose: false }).on('data', frameReader({
    onBytes(_id, bytes) {
      try {
        takeFonts(job.fonts)
        const got = takeApart(bytes, job.file)
        if (got.source?.kind === 'pdf') delete got.source.base64 // (the app has the file)
        answer(written(got))
      } catch (error) {
        refused(error)
      }
    },
  }))
}

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The files a person sends to be drawn as a component view (security.draw), read in a process of its own (readings.mjs).
// This file is the source; scripts/repo-reading-program.mjs bundles it into private/apart/components.cjs, which is what
// the server runs (components.mjs).
import { modelOfFiles } from '../../imports/api/common/security/files-model.mjs'

// the job is put before the program on its input; a test that imports this file sets none
const job = globalThis.readingJob
if (job?.files) {
  const answer = (reply) => process.stdout.write(JSON.stringify(reply), () => process.exit(0))
  try {
    answer({ ok: true, value: modelOfFiles(job.files, { repo: job.repo }) })
  } catch (error) {
    answer({ ok: false, code: 'failed', message: String(error?.message || error).slice(0, 300) })
  }
}

// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A large diagram a person sends (slates.importMermaid, slates.importDiagram), laid out in a process of its own
// (readings.mjs). This file is the source; scripts/repo-reading-program.mjs bundles it into private/apart/diagrams.cjs,
// which is what the server runs (diagrams.mjs).
import { canonicalFromModel } from '../../imports/api/common/mermaid/canonical.mjs'
import { MermaidError } from '../../imports/api/common/mermaid/errors.mjs'
import { parseOutline } from '../../imports/api/common/mermaid/outline.mjs'
import { parseMermaid } from '../../imports/api/common/mermaid/parse.mjs'
import { diagramPlans } from '../../imports/api/common/mermaid/plan.mjs'
import { takeFonts } from './no-engine.mjs'

/** The plans that draw source ({ mermaid }, { outline, title } or { model }: parseMermaid's), as diagramPlans makes them: with options, or sync ({ current, base: its text, touched }). */
export function plansOf({ source, options, sync }) {
  const model = source.model ?? (source.outline !== undefined ? parseOutline(source.outline, { title: source.title }) : parseMermaid(source.mermaid))
  if (!sync) return diagramPlans(model, options)
  return diagramPlans(model, { sync: { ...sync, base: typeof sync.base === 'string' ? canonicalFromModel(parseMermaid(sync.base)) : null } })
}

// the job is put before the program on its input; a test that imports this file sets none
const job = globalThis.readingJob
if (job?.source) {
  const answer = (reply) => process.stdout.write(JSON.stringify(reply), () => process.exit(0))
  try {
    takeFonts(job.fonts)
    answer({ ok: true, value: plansOf(job) })
  } catch (error) {
    answer({ ok: false, code: error instanceof MermaidError ? error.code : 'failed', message: String(error?.message || error).slice(0, 2000), ...(error?.details && { details: error.details }) })
  }
}

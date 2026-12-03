// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G2 run (kept for the instances made before Pull request impact was folded into Living architecture:
// code, owner 2026-12-03; the migration moves them, and the catalog no longer offers it): the shared
// pull request impact (../_github-code/pr-impact.mjs), drawn in the parts of a spec built on the fly
// from the base (rules.mjs rulesSpec).
import { rulesSpec } from '/imports/api/common/architecture/rules.mjs'
import { pullRequestImpact } from '../_github-code/pr-impact.mjs'

export default async function run(ctx) {
  const config = { ...ctx.instance.config }
  const out = await pullRequestImpact(ctx, {
    config,
    specOf: async (repo, baseModel, base) => rulesSpec(baseModel, { context: base.context }),
    marker: `pr-impact:${ctx.instance.id}`,
  })
  return {
    desired: { slates: out.slates, ...(out.partial && { partial: out.partial }) },
    writes: out.writes,
    summary: out.done.length ? `Impact of ${out.done.join(', ')}.` : 'No pull request to draw.',
  }
}

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture: code on a pull request (its "Comment on pull requests" switch, owner 2026-12-03:
// what Pull request impact did on its own). The shared impact (../_github-code/pr-impact.mjs), drawn in
// the parts of the spec this recipe keeps for the repository (spec:<repo>), so the pull request's slate
// uses the same names and keys as the architecture's own slates; the base's facts come from facts:<repo>
// when the pull request starts at the commit they were read at (no second scan). A repository with no
// spec yet (its first push not drawn) gets one built on the fly, as Pull request impact did.
import { rulesSpec } from '/imports/api/common/architecture/rules.mjs'
import { SPEC_VERSION } from '/imports/api/common/architecture/spec.mjs'
import { pullRequestImpact } from '../_github-code/pr-impact.mjs'

/** Whether a trigger is about pull requests (an event, or Run now / an inbound call naming one). */
export const isPullTrigger = (trigger) => (trigger?.kind === 'vendor' && trigger.event === 'github.pull_request') || ((trigger?.kind === 'manual' || trigger?.kind === 'inbound') && Number.isInteger((trigger.input || trigger.data || {}).number))

export async function runPullRequests(ctx) {
  const config = { ...ctx.instance.config }
  if (config.prComments === false) return { desired: { slates: [] }, writes: [], summary: 'Pull request comments are off.' }
  const settings = { repos: config.repos || [], include: config.include, exclude: config.exclude, ...(config.pullRequests || {}) }
  const out = await pullRequestImpact(ctx, {
    config: settings,
    baseFacts: async (repo, sha) => {
      const kept = await ctx.ledger.get(`facts:${repo}`)
      return kept?.sha === sha ? kept : null
    },
    specOf: async (repo, baseModel, base) => {
      const kept = await ctx.ledger.get(`spec:${repo}`)
      return kept?.version === SPEC_VERSION && kept.elements?.length ? kept : rulesSpec(baseModel, { context: base.context })
    },
    // a pull request impact folded into this recipe keeps editing the comment it posted (the migration's prMarker)
    marker: `pr-impact:${ctx.instance.cursor?.prMarker || ctx.instance.id}`,
    // a base read is kept apart: facts:<repo> stays the default branch's (the push run reads from it)
    baseKey: (repo) => `pr-base:${repo}`,
  })
  return {
    desired: { slates: out.slates, ...(out.partial && { partial: out.partial }) },
    writes: out.writes,
    summary: out.done.length ? `Impact of ${out.done.join(', ')}.` : 'No pull request to draw.',
  }
}

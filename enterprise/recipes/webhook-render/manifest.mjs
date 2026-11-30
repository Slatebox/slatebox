// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// X1, render anything to a living slate (recipes catalog, wave 1 rank 10): a developer's system
// (CI, a service catalog, a lineage tool, a cron) POSTs a graph, Mermaid, a board or prose to the
// recipe's signed hook (or recipes.run with a token), and a slate in the project stays current with
// the same in-place rules as every recipe: the same keys land on the same notes, only what changed
// changes, and nothing a person edited is overwritten.
import { defineRecipe } from '../../common/recipes/manifest.mjs'

import { INPUT_SCHEMA } from '../_shared/render-input.mjs'

export { INPUT_SCHEMA, RENDER_COMPONENTS, RENDER_LIMITS } from '../_shared/render-input.mjs'

export const manifest = defineRecipe({
  id: 'webhook-render',
  version: 1,
  label: 'Render from a webhook',
  summary: 'Post a graph, Mermaid, a board or prose from your own systems, and a slate in this project stays current with it.',
  agentName: 'Webhook renderer',
  integration: null,
  needs: {},
  triggers: [{ kind: 'inbound', default: true }, { kind: 'manual' }],
  configSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 120, description: 'The slate\'s name (a posted title wins).' },
      format: { enum: ['graph', 'mermaid', 'board', 'text'], default: 'graph', description: 'What you will post.' },
      merge: { enum: ['replace', 'append'], default: 'replace', description: 'Replace: the slate shows what you posted last. Append: keep what earlier posts added.' },
      text: { type: 'boolean', default: false, description: 'Let the agent turn posted prose into a diagram (uses your agent allowance).' },
      targetShareId: { type: 'string', pattern: '^[A-Za-z0-9_-]{4,64}$', description: 'Update one of your own slates instead (changes arrive as suggestions).' },
    },
  },
  inputSchema: INPUT_SCHEMA,
  outputs: [{ role: 'render', name: '{title}', kind: 'diagram', per: 'key' }],
  writes: [],
  events: ['webhook.rendered'],
  intercepts: ['graph.ready', 'output.ready'],
  cost: { class: 'low', tokensPerRun: [0, 9500], vendorCallsPerRun: [0, 0] },
  // The install wizard (enterprise/common/recipes/install-plan.mjs): what it picks and asks, and its defaults.
  install: { projectName: 'Render from a webhook', picks: [], options: ['text'] },
  idPrefix: 'xw',
})

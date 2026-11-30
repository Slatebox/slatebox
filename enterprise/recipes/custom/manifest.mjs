// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipe built from words, before it has words: what the catalog-free entry `custom` is when no
// spec is at hand (the settings pickers ask for it by id). Each instance runs its own spec's manifest
// (compile.mjs manifestForSpec), never this one: recipeFor(instance) compiles it.
import { defineRecipe } from '../../common/recipes/manifest.mjs'

export const manifest = defineRecipe({
  id: 'custom',
  version: 1,
  label: 'Built from your words',
  summary: 'A recipe you described in plain words: when it runs, what it reads, what it keeps and where it posts, each one picked by you.',
  agentName: 'Recipe agent',
  integration: null,
  needs: {},
  triggers: [{ kind: 'manual', default: true }],
  configSchema: { type: 'object', additionalProperties: false, properties: {} },
  inputSchema: null,
  outputs: [{ role: 'main', name: '{title}', kind: 'diagram' }],
  writes: [],
  events: [],
  intercepts: ['output.ready', 'writeback.proposed'],
  cost: { class: 'low', tokensPerRun: [0, 20000], vendorCallsPerRun: [0, 40] },
  idPrefix: 'uc',
})

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// SharePoint diagram, kept in sync: each Visio, draw.io or other diagram file picked in SharePoint
// or OneDrive, drawn as a slate where its shapes were drawn, and drawn again when the file changes
// (Graph's change notifications, or the poll that backs them up). Reads only: it changes nothing in
// Microsoft 365. Notes a person moved, restyled or edited stay theirs (the runtime's reconcile).
import { defineRecipe } from '../../common/recipes/manifest.mjs'

export const manifest = defineRecipe({
  id: 'sharepoint-diagram',
  version: 1,
  label: 'SharePoint diagram, kept in sync',
  summary: 'Each Visio, draw.io or other diagram file you pick in SharePoint or OneDrive, drawn as a slate that is drawn again whenever the file changes.',
  agentName: 'SharePoint diagram reader',
  integration: 'microsoft',
  needs: { microsoft: ['Files.Read.All'] },
  triggers: [{ kind: 'vendor', event: 'microsoft.file_changed', debounceMs: 120000, default: true }, { kind: 'manual' }],
  configSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['files'],
    properties: {
      files: {
        type: 'array', minItems: 1, maxItems: 20, uniqueItems: true, title: 'Files',
        items: { type: 'string', minLength: 10, maxLength: 2000 },
        description: 'Links to the diagram files (in SharePoint or OneDrive: Copy link). Visio, draw.io, Mermaid, PlantUML, XMind and outlines are drawn.',
      },
    },
  },
  inputSchema: null,
  outputs: [{ role: 'diagram', name: 'Diagram — {file}', kind: 'diagram', per: 'file' }],
  writes: [],
  events: ['sharepoint_diagram.updated'],
  intercepts: ['graph.ready', 'output.ready'],
  cost: { class: 'low', tokensPerRun: [0, 0], vendorCallsPerRun: [2, 40] },
  // The install wizard (enterprise/common/recipes/install-plan.mjs): the file links are its one pick.
  install: { projectName: 'SharePoint diagram, kept in sync', picks: ['files'], options: [] },
  idPrefix: 'sp',
})

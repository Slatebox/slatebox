// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1 Living architecture: the project keeps a service map, a module graph and an API surface per
// repository, rebuilt from the code on every merge to the default branch, and a "What changed"
// board. People's own notes, words and moves on those slates stay theirs (reconcile, R1–R9).
// keepInRepo adds a Diagrams as code per repository that keeps those slates as .mmd files through a
// pull request a person merges (enterprise/server/recipes/companions.mjs).
// Browser-safe: data only (catalog.mjs reads it for the recipe picker).

const REPO = { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' }
const GLOBS = { type: 'array', maxItems: 40, items: { type: 'string', minLength: 1, maxLength: 200 } }

export const manifest = Object.freeze({
  id: 'github-architecture',
  version: 1,
  label: 'Living architecture',
  agentName: 'GitHub architect',
  integration: 'github',
  summary: 'Keeps a service map, module graphs and the API surface of your repositories up to date on every merge, with a board of what changed.',
  needs: { github: ['metadata:read', 'contents:read'] },
  triggers: Object.freeze([
    { kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true },
    { kind: 'schedule', cron: '0 3 * * *', default: true },
    { kind: 'manual' },
    { kind: 'inbound' },
  ]),
  configSchema: Object.freeze({
    type: 'object',
    additionalProperties: false,
    required: ['repos'],
    properties: {
      repos: { type: 'array', minItems: 1, maxItems: 10, uniqueItems: true, items: REPO, title: 'Repositories', 'x-slatebox-picker': 'repos' },
      include: { ...GLOBS, title: 'Only these paths' },
      exclude: { ...GLOBS, title: 'Leave out these paths', description: 'Added to the defaults: node_modules, vendor, dist, build, tests and generated code.' },
      groupingDepth: { type: 'integer', minimum: 1, maximum: 4, default: 2, title: 'Module depth', description: 'Folder levels a module spans when the repository has no workspace packages.' },
      views: {
        type: 'object',
        additionalProperties: false,
        title: 'Slates to keep',
        properties: { serviceMap: { type: 'boolean', default: true }, modules: { type: 'boolean', default: true }, api: { type: 'boolean', default: true } },
      },
      colorByOwner: { type: 'boolean', default: true, title: 'Color modules by owner (CODEOWNERS)' },
      showExternal: { type: 'boolean', default: false, title: 'Show the 10 most used outside packages' },
      labels: { type: 'boolean', default: true, title: 'Name modules with the agent', description: 'A short name and purpose per module, from its file list. Off: modules are named by folder, and the recipe uses no tokens.' },
      checkRun: { type: 'boolean', default: false, title: 'Add a check to each push', description: 'Needs the "Add a check" permission.' },
      keepInRepo: {
        type: 'boolean',
        default: false,
        title: 'Keep the diagrams in the repo too (as .mmd files, through a pull request you merge)',
        description: 'Adds Diagrams as code for each repository: the Service map, Modules, API surface and module slates kept as Mermaid files in docs/architecture/, on a slatebox/architecture branch of their own, in one pull request you merge. Turning this on lets Slatebox open and update that pull request on its own (only that branch, only docs/architecture/); you can take the permission back in its Settings. The files are a copy of the slates: edits to them are replaced on the next update. Nothing is written to your default branch. It starts once you keep the first diagrams.',
      },
    },
  }),
  inputSchema: Object.freeze({
    type: 'object',
    additionalProperties: false,
    properties: {
      env: { type: 'string', minLength: 1, maxLength: 40 },
      version: { type: 'string', minLength: 1, maxLength: 60 },
      service: { type: 'string', maxLength: 100 },
    },
  }),
  outputs: Object.freeze([
    { role: 'service-map', name: 'Service map', kind: 'diagram' },
    { role: 'modules', name: 'Modules — {repo}', kind: 'diagram', per: 'repo' },
    { role: 'drill', name: 'Modules — {repo} › {module}', kind: 'diagram', per: 'module', folder: ['Modules'] },
    { role: 'api', name: 'API surface — {repo}', kind: 'diagram', per: 'repo' },
    { role: 'changes', name: 'What changed', kind: 'board', component: 'team-board' },
    { role: 'changes-archive', name: 'What changed — archive', kind: 'diagram' },
  ]),
  writes: Object.freeze([
    {
      kind: 'github.check_run',
      scopeSchema: { type: 'object', additionalProperties: false, required: ['repos'], properties: { repos: { type: 'array', items: REPO, minItems: 1 } } },
      describe: (scope) => `Add a neutral "Slatebox architecture" check to pushes in ${(scope?.repos || []).join(', ')}`,
    },
  ]),
  events: Object.freeze(['architecture.updated', 'architecture.new_dependency', 'architecture.cycle_detected', 'architecture.renamed']),
  intercepts: Object.freeze(['graph.ready', 'output.ready']),
  cost: Object.freeze({ class: 'high', tokensPerRun: [0, 32000], vendorCallsPerRun: [2, 200] }),
  // The install wizard (enterprise/common/recipes/install-plan.mjs): what it picks and asks, and its defaults.
  install: { projectName: 'Living architecture', picks: ['repos'], options: ['keepInRepo', 'labels'], defaults: { keepInRepo: true }, pickDefaults: { repos: 'all-if-at-most-max' }, access: 'Slatebox reads your code and its history. It writes only to one branch, slatebox/architecture, and only to docs/architecture/, if you keep the diagrams in the repo.', updates: 'Update on every push and nightly' },
  idPrefix: 'ga',
})

export default manifest

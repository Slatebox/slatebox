// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1 Living architecture: the project keeps each repository's architecture as linked slates, top to
// bottom (System context, Containers, each container's Components, Data), and its API surface,
// rebuilt from the code on every merge to the default branch, and a "What changed" board. People's own notes, words and moves on those slates stay theirs (reconcile, R1–R9).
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
  summary: 'Keeps the architecture of your repositories up to date on every merge, as linked slates from the system down to each part, with its API surface and a board of what changed.',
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
      views: {
        type: 'object',
        additionalProperties: false,
        title: 'Slates to keep',
        properties: {
          modules: { type: 'boolean', default: true, title: 'System context, containers and components' },
          code: { type: 'boolean', default: true, title: 'Modules inside the larger parts', description: 'One level deeper: the areas of code inside each larger part, with what they hold (data, methods, routes, outside services).' },
          api: { type: 'boolean', default: true, title: 'API surface' },
          serviceMap: { type: 'boolean', default: true, title: 'Service map across repositories (with two or more)' },
        },
      },
      labels: { type: 'boolean', default: true, title: 'Describe the architecture with the agent', description: 'Plain names and a purpose for each part, from file names and folder notes (never code). Off: parts are named by their folders, and the recipe uses no tokens.' },
      checkRun: { type: 'boolean', default: false, title: 'Add a check to each push', description: 'Needs the "Add a check" permission.' },
      // who opens the architecture's slates by their link (server/recipes/public-view.mjs); the
      // default follows each repository's visibility on GitHub
      publicView: {
        type: 'string',
        enum: ['public-repos', 'all', 'none'],
        default: 'public-repos',
        title: 'Anyone with the link can view the architecture',
        description: 'Read-only, signed in or not: they can click through, drill in and present, never edit. The status slate and What changed stay with your team.',
        'x-slatebox-labels': { 'public-repos': 'On for public repositories, off for private ones', all: 'On for every repository, private ones too', none: 'Off: only people the project is shared with' },
      },
      publicIndex: { type: 'boolean', default: false, title: 'Let search engines list the architecture', description: 'Only for a slate anyone with the link can view. Off: search engines are asked not to list it.' },
      keepInRepo: {
        type: 'boolean',
        default: false,
        title: 'Keep the diagrams in the repo too (as .mmd files, through a pull request you merge)',
        description: 'Adds Diagrams as code for each repository: the architecture views kept as Mermaid files in docs/architecture/c4/, with SPEC.md (the architecture in words) and the API surface, on a slatebox/architecture branch of their own, in one pull request you merge. Turning this on lets Slatebox open and update that pull request on its own (only that branch, only docs/architecture/); you can take the permission back in its Settings. The files are a copy of the slates: edits to them are replaced on the next update. Nothing is written to your default branch. It starts once you keep the first diagrams.',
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
      // a part to draw one level deeper (its modules), on request (architecture.drill): kept on later runs
      drill: { type: 'string', pattern: '^cmp:', minLength: 5, maxLength: 300 },
    },
  }),
  outputs: Object.freeze([
    { role: 'arch-context', name: 'System context — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-containers', name: 'Containers — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-components', name: 'Components — {product} › {container}', kind: 'diagram', per: 'container', folder: ['{repo}', '{container}'] },
    { role: 'arch-data', name: 'Data — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-modules', name: 'Modules — {product} › {component}', kind: 'diagram', per: 'component', on: 'larger parts, and any part asked for', folder: ['{repo}', '{container}'] },
    { role: 'api', name: 'API surface — {repo}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'service-map', name: 'Service map', kind: 'diagram' },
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
  events: Object.freeze(['architecture.updated', 'architecture.new_flow', 'architecture.cycle_detected', 'architecture.renamed']),
  intercepts: Object.freeze(['graph.ready', 'output.ready']),
  cost: Object.freeze({ class: 'high', tokensPerRun: [0, 64000], vendorCallsPerRun: [2, 200] }),
  // the architect's requests are charged as 'architecture': the free agent allowance first (metering.mjs recipeFeature)
  aiFeature: 'architecture',
  // The install wizard (enterprise/common/recipes/install-plan.mjs): what it picks and asks, and its defaults.
  install: { projectName: 'Living architecture', picks: ['repos'], options: ['keepInRepo', 'labels'], defaults: { keepInRepo: true }, pickDefaults: { repos: 'all-if-at-most-max' }, access: 'Reads code structure, READMEs and deploy files; sends names, never code, to the agent. It writes only to one branch, slatebox/architecture, and only to docs/architecture/, if you keep the diagrams in the repo.', updates: 'Update on every push and nightly' },
  // settings an earlier version had, dropped from a saved config before it is checked (the views no
  // longer draw module graphs)
  retiredConfig: Object.freeze(['groupingDepth', 'colorByOwner', 'showExternal']),
  // slates an earlier version made and this one no longer draws (the module graph and its drill-downs):
  // the runner deletes them on the first run after the upgrade, with the folders made for them, once
  // empty (owner 2026-12-01: greenfield, no archive)
  retiredRoles: Object.freeze(['modules', 'drill']),
  idPrefix: 'ga',
})

export default manifest

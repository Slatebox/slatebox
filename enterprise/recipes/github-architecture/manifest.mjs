// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G1 Living architecture: the project keeps each repository's architecture as linked slates, top to
// bottom (System context, Containers, each container's Components, Data), and its API surface,
// rebuilt from the code on every merge to the default branch, and a "What changed" board. People's own notes, words and moves on those slates stay theirs (reconcile, R1–R9).
// keepInRepo adds a Diagrams as code per repository that keeps those slates as .mmd files through a
// pull request a person merges (enterprise/server/recipes/companions.mjs).
// v2 (owner 2026-12-03, "why 3 here?"): Living architecture: code. Pull request impact folds in as the
// prComments switch (pr.mjs: one slate per pull request and one diagram comment, edited in place), and
// Mermaid files in the repository are the keepInRepo switch; the service map moved to Living
// architecture: infrastructure (github-infrastructure) as its Runtime map.
// Browser-safe: data only (catalog.mjs reads it for the recipe picker).

const REPO = { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' }
const GLOBS = { type: 'array', maxItems: 40, items: { type: 'string', minLength: 1, maxLength: 200 } }

export const manifest = Object.freeze({
  id: 'github-architecture',
  version: 2,
  label: 'Living architecture: code',
  agentName: 'GitHub architect',
  integration: 'github',
  summary: 'Services, modules, APIs and how they connect, from your repositories, redrawn on every push: linked slates from the system down to each part, a board of what changed, and on each pull request a slate and one comment of what it changes.',
  needs: { github: ['metadata:read', 'contents:read', 'pull_requests:read'] },
  triggers: Object.freeze([
    { kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true },
    // only while "Comment on pull requests" is on (manifest.mjs triggerOn): no run is queued otherwise
    { kind: 'vendor', event: 'github.pull_request', debounceMs: 120000, default: true, when: 'prComments' },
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
        title: 'Keep Mermaid files in the repository in step (through a pull request you merge)',
        description: 'The architecture views kept as Mermaid files in docs/architecture/c4/, with SPEC.md (the architecture in words) and the API surface, on a slatebox/architecture branch of their own, in one pull request you merge. Turning this on lets Slatebox open and update that pull request on its own (only that branch, only docs/architecture/); you can take the permission back in its Settings. Nothing is written to your default branch. It starts once you keep the first diagrams.',
      },
      prComments: {
        type: 'boolean',
        default: true,
        title: 'Comment on pull requests',
        description: 'On each pull request, a slate of the parts it changes and one diagram comment, edited in place on each push. On a public repository anyone can read the comment. It goes out only with your permission for this recipe.',
      },
      // what Pull request impact asked, folded away under the switch above
      pullRequests: {
        type: 'object',
        additionalProperties: false,
        title: 'Pull requests',
        'x-slatebox-when': 'prComments',
        properties: {
          mode: { type: 'string', enum: ['both', 'slate', 'comment'], default: 'both', title: 'Where the impact goes', 'x-slatebox-labels': { both: 'A slate and a comment', slate: 'A slate only', comment: 'A comment only' } },
          skipLabel: { type: 'string', maxLength: 50, default: 'no-slatebox', title: 'Skip pull requests with this label' },
          includeDrafts: { type: 'boolean', default: false, title: 'Draft pull requests too' },
          minFiles: { type: 'integer', minimum: 1, maximum: 100, default: 3, title: 'Smallest pull request', description: 'Changed files, unless a manifest or infrastructure file changed.' },
          summary: { type: 'boolean', default: true, title: 'Summary in three bullets by the agent' },
        },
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
      // one pull request drawn again on request (Run now on a pull request)
      repo: REPO,
      number: { type: 'integer', minimum: 1 },
    },
  }),
  outputs: Object.freeze([
    { role: 'arch-overview', name: 'Overview — {owner}', kind: 'diagram', on: 'two or more repositories' },
    { role: 'arch-context', name: 'System context — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-containers', name: 'Containers — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-components', name: 'Components — {product} › {container}', kind: 'diagram', per: 'container', folder: ['{repo}', '{container}'] },
    { role: 'arch-data', name: 'Data — {product}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'arch-modules', name: 'Modules — {product} › {component}', kind: 'diagram', per: 'component', on: 'larger parts, and any part asked for', folder: ['{repo}', '{container}'] },
    { role: 'api', name: 'API surface — {repo}', kind: 'diagram', per: 'repo', folder: ['{repo}'] },
    { role: 'pr', name: '#{number} {title}', kind: 'diagram', per: 'pull request', on: 'with pull request comments on', folder: ['Pull requests'] },
    { role: 'changes', name: 'What changed', kind: 'board', component: 'team-board' },
    { role: 'changes-archive', name: 'What changed — archive', kind: 'diagram' },
  ]),
  writes: Object.freeze([
    {
      kind: 'github.check_run',
      scopeSchema: { type: 'object', additionalProperties: false, required: ['repos'], properties: { repos: { type: 'array', items: REPO, minItems: 1 } } },
      describe: (scope) => `Add a neutral "Slatebox architecture" check to pushes in ${(scope?.repos || []).join(', ')}`,
    },
    {
      kind: 'github.pr_comment',
      scopeSchema: { type: 'object', additionalProperties: false, required: ['repos'], properties: { repos: { type: 'array', items: REPO, minItems: 1 } } },
      describe: (scope) => `Post one impact comment on pull requests in ${(scope?.repos || []).join(', ')}, edited in place on each push`,
    },
  ]),
  events: Object.freeze(['architecture.updated', 'architecture.new_flow', 'architecture.cycle_detected', 'architecture.renamed', 'pr_impact.ready', 'pr_impact.new_dependency', 'pr_impact.service_changed']),
  intercepts: Object.freeze(['graph.ready', 'output.ready']),
  cost: Object.freeze({ class: 'high', tokensPerRun: [0, 64000], vendorCallsPerRun: [2, 200] }),
  // the architect's requests are charged as 'architecture': the free agent allowance first (metering.mjs recipeFeature)
  aiFeature: 'architecture',
  // out of agent allowance or credits, it still draws from the code alone (labels off) and the run ends partial
  // (enterprise/server/recipes/metering.mjs withRecipeAI)
  fallback: 'code',
  // The install wizard (enterprise/common/recipes/install-plan.mjs): what it picks and asks, and its defaults.
  install: { projectName: 'Living architecture: code', picks: ['repos'], options: ['prComments', 'keepInRepo', 'labels'], defaults: { keepInRepo: true, prComments: false }, access: 'Reads code structure, READMEs and pull requests; sends names, never code, to the agent. It comments on a pull request and writes Mermaid files to one branch only when you allow it.', updates: 'Update on every push and nightly' },
  // settings an earlier version had, dropped from a saved config before it is checked (the views no
  // longer draw module graphs)
  // (v2: the service map moved to Living architecture: infrastructure)
  retiredConfig: Object.freeze(['groupingDepth', 'colorByOwner', 'showExternal', 'views.serviceMap']),
  // slates an earlier version made and this one no longer draws (the module graph and its drill-downs):
  // the runner deletes them on the first run after the upgrade, with the folders made for them, once
  // empty (owner 2026-12-01: greenfield, no archive)
  // (v2: the service map, now infrastructure's Runtime map)
  retiredRoles: Object.freeze(['modules', 'drill', 'service-map']),
  // Sync to GitHub (enterprise/common/recipes/repo-sync.mjs): each repository it reads gets docs/architecture/, C4 layout,
  // on one slatebox/architecture pull request it shares with Living architecture: infrastructure. The wizard starts it
  // on (install.defaults.keepInRepo: true maps to repoSync { on: true, repo: '@read' }); keepInRepo stays in
  // install.options until the client's Sync step replaces its Options special case (workstream B drops it with Options.jsx).
  repoSync: Object.freeze({ folder: 'docs/architecture/', branch: 'slatebox/architecture', perRepo: true, layout: 'c4', share: 'architecture', status: false }),
  idPrefix: 'ga',
})

export default manifest

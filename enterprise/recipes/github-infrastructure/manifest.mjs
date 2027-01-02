// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Living architecture: infrastructure (owner 2026-12-03: "split living architecture into code and infra;
// code will have GitHub Actions or YAML files that give us most of what we need for infra, but the MCP
// servers are in addition"). What runs where: from a repository's infrastructure files (Terraform,
// Kubernetes manifests, Helm charts, docker-compose, GitHub Actions deploy workflows, Dockerfiles), plus
// the clouds a person connects (the live setting: DigitalOcean, OVHcloud and Vultr through their hosted
// MCP servers, Hetzner, Linode and Scaleway with a read-only key, AWS through a read-only role, Google
// Cloud and Azure through a read-only sign-in, Kubernetes through a read-only reporter in the cluster:
// the provider registry, enterprise/server/infra), which add what is actually running and
// mark drift. Read-only by design: it lists and describes, never changes anything; it writes nothing
// outside Slatebox. Like the code recipe (owner 2026-12-06), "Anyone with the link can view the
// architecture" opens each repository's slates read-only by link, by default only for a repository
// GitHub says is public; its status slate, the runtime map and Drift stay with the team.
// Browser-safe: data only (catalog.mjs reads it for the recipe picker).
import { INFRA_PROVIDER_IDS } from '../../common/recipes/infra-providers.mjs'

const REPO = { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' }
const GLOBS = { type: 'array', maxItems: 40, items: { type: 'string', minLength: 1, maxLength: 200 } }
const REGION = { type: 'string', pattern: '^[a-z0-9-]{2,20}$' }

export const manifest = Object.freeze({
  id: 'github-infrastructure',
  version: 1,
  label: 'Living architecture: infrastructure',
  agentName: 'Infrastructure mapper',
  integration: 'github',
  summary: 'What runs where, from your repository\'s infrastructure files, plus what is actually running in the clouds you connect, with drift marked. Read-only: it only lists and describes.',
  needs: { github: ['metadata:read', 'contents:read'] },
  // the clouds, opened only when the live setting names one (runner.mjs openVendors)
  optional: { clouds: { scopes: ['read'], when: 'live' } },
  triggers: Object.freeze([
    { kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true },
    // what runs changes without a push: the clouds are read again every 6 hours
    { kind: 'schedule', cron: '0 */6 * * *', default: true },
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
      exclude: { ...GLOBS, title: 'Leave out these paths' },
      live: {
        type: 'array',
        maxItems: 8,
        title: 'Add what is actually running',
        description: 'Connect a cloud to add what runs there and mark drift: in the repository but not running, or running but in no repository. Slatebox only lists and describes; it never changes anything there.',
        'x-slatebox-picker': 'infra-providers',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['provider'],
          properties: {
            provider: { type: 'string', enum: [...INFRA_PROVIDER_IDS] },
            regions: { type: 'array', maxItems: 12, items: REGION },
            // what to draw of a cloud the person signs in to: Google Cloud projects, Azure subscriptions (none: not read)
            projects: { type: 'array', maxItems: 50, uniqueItems: true, items: { type: 'string', pattern: '^[a-z][a-z0-9-]{4,28}[a-z0-9]$' } },
            subscriptions: { type: 'array', maxItems: 50, uniqueItems: true, items: { type: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' } },
          },
        },
      },
      views: {
        type: 'object',
        additionalProperties: false,
        title: 'Slates to keep',
        properties: {
          overview: { type: 'boolean', default: true, title: 'Infrastructure overview for each repository' },
          clusters: { type: 'boolean', default: true, title: 'Each Kubernetes cluster, namespace by namespace' },
          deploys: { type: 'boolean', default: true, title: 'How it ships (GitHub Actions deploy workflows)' },
          runtimeMap: { type: 'boolean', default: true, title: 'Runtime map across repositories' },
        },
      },
      // who opens the infrastructure's slates by their link (server/recipes/public-view.mjs), the code
      // recipe's setting in the same words; the default follows each repository's visibility on GitHub
      publicView: {
        type: 'string',
        enum: ['public-repos', 'all', 'none'],
        default: 'public-repos',
        title: 'Anyone with the link can view the architecture',
        description: 'Read-only, signed in or not: they can click through, drill in and present, never edit. The status slate, the runtime map and Drift stay with your team.',
        'x-slatebox-labels': { 'public-repos': 'On for public repositories, off for private ones', all: 'On for every repository, private ones too', none: 'Off: only people the project is shared with' },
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
    { role: 'infra-overview', name: 'Infrastructure — {product}', kind: 'diagram', per: 'repo', folder: ['Infrastructure', '{repo}'] },
    { role: 'infra-cluster', name: 'Cluster — {product} › {cluster}', kind: 'diagram', per: 'cluster', folder: ['Infrastructure', '{repo}'] },
    { role: 'infra-deploys', name: 'How it ships — {product}', kind: 'diagram', per: 'repo', folder: ['Infrastructure', '{repo}'] },
    { role: 'infra-runtime', name: 'Runtime map', kind: 'diagram', folder: ['Infrastructure'] },
    { role: 'infra-drift', name: 'Drift', kind: 'board', component: 'team-board', on: 'with a cloud connected', folder: ['Infrastructure'] },
  ]),
  writes: Object.freeze([]),
  events: Object.freeze(['infrastructure.updated', 'infrastructure.drift_found', 'infrastructure.drift_cleared']),
  intercepts: Object.freeze(['graph.ready', 'output.ready']),
  // no agent requests: drawn from the files and the clouds' own lists alone
  cost: Object.freeze({ class: 'medium', tokensPerRun: [0, 0], vendorCallsPerRun: [2, 120] }),
  install: {
    projectName: 'Living architecture: infrastructure',
    // the repositories, then the clouds to compare them with (none is fine: Connect on each, right there)
    picks: ['repos', 'live'],
    options: [],
    access: 'Reads infrastructure files (Terraform, Kubernetes, Helm, compose, GitHub Actions, Dockerfiles). Clouds you connect are only listed and described, never changed.',
    updates: 'Update on every push and every 6 hours',
  },
  // Sync to GitHub: its views of the repository's own infrastructure files go to docs/architecture/infra/, on the same
  // slatebox/architecture pull request as Living architecture: code. Live cloud connections stay read-only.
  repoSync: Object.freeze({ folder: 'docs/architecture/infra/', branch: 'slatebox/architecture', perRepo: true, layout: 'infra', share: 'architecture', status: false }),
  idPrefix: 'gi',
})

export default manifest

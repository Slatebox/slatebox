// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// G3 Sync to GitHub (was "Diagrams as code", agent "Diagram keeper"; renamed 2026-12-07, sync-naming.mjs): the project's diagrams kept in the repository as Mermaid files, both ways
// (or as draw.io or Excalidraw files, one way: format, or a mapped file's extension).
// Changes on the canvas go to the repository as one open pull request from a slatebox/ branch
// (never the default branch, never merged by Slatebox); a merged edit to a file updates its slate in
// place. When it runs:
//   slate_saved    someone edits a slate in the sync map: 10 minutes after that slate's last save
//   recipe_event   Living architecture changed a slate in the sync map (right after its run)
//   github.push    a push to the default branch touched a mapped file (a merged pull request)
//   manual         Run now, and "Save to repo now" on a synced slate or the recipe's card
//   recipe_event   recipe.updated: a recipe that syncs here (Sync to GitHub, config.sources) changed slates
// v2 (2026-12-06): it is also the keeper every recipe's "Sync to GitHub" writes through, one per owner,
// repository and branch, with a source per recipe (config.sources, sources.mjs), and may commit straight
// to a named branch (github.commit) when the person chose that.
// Browser-safe: data only.

const REPO = { type: 'string', pattern: '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' }
const PATH = { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)[\\w./-]{1,300}\\.(mmd|md|drawio|excalidraw)$' }
// The most slates one Sync to GitHub keeper keeps (mapped by hand and followed by role together).
export const MAX_SLATES = 40
// The paths a permission covers: the folder and each file kept outside it (at most MAX_SLATES), with room to spare. Checked when
// a permission is given; one given before is used as it was saved (server/recipes/permissions.mjs).
const SCOPE_PATHS = Object.freeze({ type: 'array', minItems: 1, maxItems: 100, items: { type: 'string', maxLength: 320 } })
// The Living architecture slates it can follow by role (manifest outputs of github-architecture).
export const FOLLOWED_ROLES = Object.freeze(['arch-context', 'arch-containers', 'arch-data', 'arch-components', 'api', 'arch-modules'])

export const manifest = Object.freeze({
  id: 'github-mermaid-sync',
  version: 2,
  label: 'Sync to GitHub',
  // offered as Living architecture: code's "Keep Mermaid files in the repository in step" (owner 2026-12-03): its
  // companions and the slates people mapped by hand keep running; the catalog no longer offers it on its own
  listed: false,
  agentName: 'Sync to GitHub',
  integration: 'github',
  summary: 'Keeps your diagrams in the repository as Mermaid files: canvas changes become one pull request, merged file edits update the slates.',
  needs: { github: ['metadata:read', 'contents:read', 'contents:write', 'pull_requests:write'] },
  triggers: Object.freeze([
    { kind: 'vendor', event: 'github.push', debounceMs: 120000, default: true },
    { kind: 'slate_saved', debounceMs: 600000, default: true },
    { kind: 'recipe_event', event: 'architecture.updated', default: true },
    // added to a keeper's triggers when a recipe syncs through it (service.mjs refreshKeepers)
    { kind: 'recipe_event', event: 'recipe.updated' },
    { kind: 'manual' },
  ]),
  configSchema: Object.freeze({
    type: 'object',
    additionalProperties: false,
    // At least one slate, at most 40 in all (maps and followed): one run reads each mapped file once,
    // and a pull request carries at most 40 files (vendors/github/perform.mjs).
    required: ['repo'],
    'x-slatebox-count': { fields: ['maps', 'followed'], min: 1, max: MAX_SLATES, message: `Pick 1 to ${MAX_SLATES} slates to keep in the repository.` },
    properties: {
      repo: { ...REPO, title: 'Repository', 'x-slatebox-picker': 'repos' },
      folder: { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)[\\w./-]{0,200}$', default: 'docs/architecture/', title: 'Folder' },
      // a pull request's branch is slatebox/<name> (the vendor's hard limit); Sync to GitHub's commit modes name any other branch
      branch: { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)(?!.*//)[A-Za-z0-9._/-]{1,120}$', default: 'slatebox/architecture', title: 'Branch for the pull request' },
      mode: { type: 'string', enum: ['pull_request', 'branch', 'default_branch'], default: 'pull_request', 'x-slatebox-picker': 'server' },
      defaultBranch: { type: 'string', maxLength: 120, 'x-slatebox-picker': 'server' },
      confirmedPublic: { type: 'boolean', 'x-slatebox-picker': 'server' },
      allowHeld: { type: 'array', maxItems: 40, 'x-slatebox-picker': 'server', items: { type: 'string', maxLength: 300 } },
      origin: { type: 'string', maxLength: 200, 'x-slatebox-picker': 'server' },
      // Sync to GitHub: each recipe that keeps its slates here, with the files it keeps (service.mjs refreshKeepers)
      sources: {
        type: 'array',
        maxItems: 12,
        'x-slatebox-picker': 'server',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['instanceId', 'folder', 'files'],
          properties: {
            instanceId: { type: 'string', maxLength: 80 }, recipeId: { type: 'string', maxLength: 60 }, name: { type: 'string', maxLength: 120 },
            folder: { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)[\\w./-]{1,200}/$' }, layout: { type: 'string', enum: ['generic', 'c4', 'infra'] },
            files: {
              type: 'array',
              maxItems: MAX_SLATES,
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['shareId', 'kind', 'file'],
                properties: { shareId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, role: { type: 'string', maxLength: 41 }, key: { type: 'string', maxLength: 300 }, kind: { type: 'string', enum: ['diagram', 'mindmap', 'gantt', 'board', 'document', 'status'] }, file: PATH, page: PATH, name: { type: 'string', maxLength: 120 }, public: { type: 'boolean' } },
              },
            },
            retired: { type: 'array', maxItems: 100, items: { type: 'string', maxLength: 300 } },
          },
        },
      },
      format: {
        type: 'string',
        enum: ['mmd', 'md', 'drawio', 'excalidraw'],
        default: 'mmd',
        title: 'File format',
        description: 'mmd: Mermaid. md: a Markdown file holding one mermaid block. drawio, excalidraw: a draw.io or Excalidraw file, kept one way (the slate writes it; edit the slate, not the file).',
      },
      direction: { type: 'string', enum: ['LR', 'TD', 'RL', 'BT'], default: 'LR', title: 'Direction' },
      reviewers: { type: 'array', maxItems: 10, items: { type: 'string', pattern: '^[\\w-]{1,39}$' }, title: 'Reviewers' },
      maps: {
        type: 'array',
        maxItems: MAX_SLATES,
        title: 'Slates and their files',
        description: 'Each slate is kept as one file. Leave the file empty to name it after the slate, in the folder above.',
        'x-slatebox-picker': 'slatemaps',
        items: { type: 'object', additionalProperties: false, required: ['shareId'], properties: { shareId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, file: PATH } },
      },
      // Living architecture's own slates, by role, when its "Keep the diagrams in the repo too" is on:
      // its System context, Containers, Data and each container's Components, and the API surface.
      // Slatebox keeps this list (service.mjs refreshCompanions); the form shows none of it.
      followed: {
        type: 'array',
        maxItems: MAX_SLATES,
        'x-slatebox-picker': 'server',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['shareId', 'role', 'file'],
          properties: { shareId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' }, role: { type: 'string', enum: FOLLOWED_ROLES }, file: PATH, key: { type: 'string', maxLength: 300 } },
        },
      },
      // Files Living architecture kept here and no longer draws (an earlier version's module graphs):
      // the next pull request takes them out. Slatebox keeps this list (service.mjs refreshCompanions).
      retired: { type: 'array', maxItems: 100, 'x-slatebox-picker': 'server', items: PATH },
      // Living architecture's documents beside its diagrams (SPEC.md, the architecture in words), kept
      // by Slatebox like followed; written one way into the pull request when they change.
      documents: {
        type: 'array',
        maxItems: 2,
        'x-slatebox-picker': 'server',
        items: { type: 'object', additionalProperties: false, required: ['file', 'text'], properties: { file: { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)[\\w./-]{1,300}\\.md$' }, text: { type: 'string', maxLength: 60000 } } },
      },
      // Living architecture's diagrams as pages GitHub draws and links (pages.mjs): one
      // Markdown page per followed view (README.md, containers.md, components/<part>.md, data.md,
      // api.md), each with its slate's Mermaid put in at run time. Kept by Slatebox like followed.
      pages: {
        type: 'array',
        maxItems: MAX_SLATES,
        'x-slatebox-picker': 'server',
        items: { type: 'object', additionalProperties: false, required: ['file', 'diagram', 'text'], properties: { file: { type: 'string', pattern: '^(?!/)(?!.*\\.\\.)[\\w./-]{1,300}\\.md$' }, diagram: PATH, hide: { type: 'array', maxItems: 4, items: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$' } }, text: { type: 'string', maxLength: 20000 } } },
      },
    },
  }),
  inputSchema: null,
  outputs: Object.freeze([{ role: 'mapped', name: 'The slates you map, kept in step with their files', kind: 'diagram' }]),
  writes: Object.freeze([
    {
      kind: 'github.pull_request',
      scopeSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['repos', 'branchPrefix', 'paths'],
        properties: { repos: { type: 'array', items: REPO, minItems: 1, maxItems: 1 }, branchPrefix: { type: 'string', pattern: '^slatebox/' }, paths: SCOPE_PATHS },
      },
      // a branchPrefix ending in / covers the branches under it; without it, exactly that branch
      describe: (scope) => `Open pull requests in ${(scope?.repos || []).join(', ')} ${`${scope?.branchPrefix || 'slatebox/'}`.endsWith('/') ? `on branches named ${scope?.branchPrefix || 'slatebox/'}…` : `from ${scope.branchPrefix}`}, changing only ${(scope?.paths || []).join(', ')}`,
    },
    {
      // Sync to GitHub's commits straight to one branch (no pull request), when the person chose that
      kind: 'github.commit',
      scopeSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['repos', 'branch', 'paths'],
        properties: { repos: { type: 'array', items: REPO, minItems: 1, maxItems: 1 }, branch: { type: 'string', minLength: 1, maxLength: 120 }, paths: SCOPE_PATHS, defaultBranch: { type: 'boolean' } },
      },
      describe: (scope) => `Commit to ${scope?.branch}${scope?.defaultBranch ? ' (no review)' : ''} in ${(scope?.repos || []).join(', ')}, changing only ${(scope?.paths || []).map((p) => `${p}`.replace(/\*\*$/, '')).join(', ')}`,
    },
  ]),
  events: Object.freeze(['mermaid.sync.pr_opened', 'mermaid.sync.pr_updated', 'mermaid.sync.imported', 'mermaid.sync.conflict']),
  intercepts: Object.freeze(['writeback.proposed']),
  cost: Object.freeze({ class: 'low', tokensPerRun: [0, 0], vendorCallsPerRun: [1, 60] }),
  // The install wizard (enterprise/common/recipes/install-plan.mjs): what it picks and asks, and its defaults.
  install: { projectName: 'Sync to GitHub', picks: ['repo', 'maps'], options: [], access: 'Slatebox reads the repository you pick. It opens one pull request from its own slatebox/ branch, only when you allow it, and never writes to your default branch.' },
  // it is the keeper every recipe's Sync to GitHub writes through: no option of its own
  repoSync: false,
  idPrefix: 'gm',
})

export default manifest

// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// "Sync to a GitHub repo": a standard option on every recipe (owner 2026-12-06). A recipe's slates are
// kept in a folder of a GitHub repository, as Mermaid files (and a Markdown page GitHub draws), board
// and document Markdown, a README and a manifest.json, through one pull request the person merges (the
// default), commits to a named branch, or commits to the default branch when they confirm it.
// instance.repoSync holds the choice (outside config: no recipe's configSchema changes); a keeper (a
// github-mermaid-sync instance per owner, repository and branch) writes the files of every recipe
// that syncs there (enterprise/server/recipes/companions.mjs).
// This module is the interface the server and the client share: pure, browser-safe, imports nothing.

export const REPO_SYNC_MODES = Object.freeze(['pull_request', 'branch', 'default_branch'])
export const REPO_SYNC_FORMATS = Object.freeze(['mmd', 'md', 'drawio', 'excalidraw'])
export const REPO_SYNC_LAYOUTS = Object.freeze(['generic', 'c4', 'infra'])
export const REPO_SYNC_KINDS = Object.freeze(['diagram', 'mindmap', 'gantt', 'board', 'document', 'status'])
/** '@read': each repository the recipe reads gets its own files (manifest repoSync.perRepo). */
export const EACH_READ_REPO = '@read'
export const MAX_REVIEWERS = 10

export const REPO_SYNC_DEFAULT = Object.freeze({
  on: false,
  repo: null,
  folder: null,
  mode: 'pull_request',
  branch: null,
  include: Object.freeze({ status: true, roles: null }),
  diagramFormat: 'mmd',
  pages: true,
  reviewers: Object.freeze([]),
})

const REPO_PATTERN = '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'
const REPO = new RegExp(REPO_PATTERN)
const PR_BRANCH = /^slatebox\/[\w.-]{1,80}$/
// A git ref name, as GitHub takes one (no .., no @{, no control characters, no trailing . or /, no .lock)
const GIT_BRANCH = /^(?!\/)(?!.*\/\/)(?!.*\.\.)(?!.*@\{)(?!.*\.lock(\/|$))(?!.*[./]$)[A-Za-z0-9._/-]{1,120}$/
const LOGIN = /^[\w-]{1,39}$/

/** The JSON schema of instance.repoSync as a person or an agent gives it (no server-kept fields). */
export const REPO_SYNC_SCHEMA = Object.freeze({
  type: 'object',
  additionalProperties: false,
  properties: {
    on: { type: 'boolean', description: 'Keep these slates in a GitHub repository. Off by default.' },
    repo: { type: ['string', 'null'], maxLength: 201, description: 'owner/name, or "@read" (each repository the recipe reads) for a recipe that reads repositories.' },
    folder: { type: ['string', 'null'], maxLength: 200, description: 'The folder the files go in (docs/<recipe>/ by default). Ends in /.' },
    mode: { type: 'string', enum: [...REPO_SYNC_MODES], description: 'pull_request (default): one pull request you merge. branch: commits to a branch you name. default_branch: commits straight to the default branch, with no review (confirm it).' },
    branch: { type: ['string', 'null'], maxLength: 120, description: 'pull_request: slatebox/<name>. branch: any branch but the default. default_branch: filled in by the server.' },
    include: {
      type: 'object',
      additionalProperties: false,
      properties: {
        status: { type: 'boolean', description: 'Also the recipe\'s status slate.' },
        roles: { type: ['array', 'null'], maxItems: 40, items: { type: 'string', maxLength: 41 }, description: 'Only these outputs (by role); null: all of them.' },
      },
    },
    diagramFormat: { type: 'string', enum: [...REPO_SYNC_FORMATS], description: 'mmd: Mermaid (default). md: Markdown with one mermaid block. drawio, excalidraw: one way, with no page.' },
    pages: { type: 'boolean', description: 'A Markdown page per diagram that GitHub draws, and a README.' },
    reviewers: { type: 'array', maxItems: MAX_REVIEWERS, items: { type: 'string', pattern: LOGIN.source } },
  },
})

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const fill = (text, slug) => `${text}`.replace(/\{slug\}/g, slug)

/** A name as a folder or branch takes it: lowercase letters, digits and dashes, at most 40. */
export function slugText(text, max = 40) {
  return `${text ?? ''}`.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '')
}

/** A recipe's slug: its name (capped at 40), else its recipeId. Fixed once sync is first turned on. */
export function recipeSlug(nameOrInstance) {
  if (isObject(nameOrInstance)) return slugText(nameOrInstance.name) || slugText(nameOrInstance.recipeId) || 'recipe'
  return slugText(nameOrInstance) || 'recipe'
}

/**
 * What a recipe's manifest says about the option: offered (false only for the keeper itself, and a
 * manifest that says repoSync: false), the default folder and branch ({slug} filled in later),
 * whether it may sync each repository it reads, its file layout, whether the status slate goes too
 * by default, and its family (sources with the same share key share a default branch).
 */
export function repoSyncBlock(manifest) {
  const block = manifest?.repoSync
  if (block === false || manifest?.id === 'github-mermaid-sync') return { offered: false, folder: null, branch: null, perRepo: false, layout: 'generic', status: false, share: null }
  const given = isObject(block) ? block : {}
  return {
    offered: true,
    folder: typeof given.folder === 'string' ? given.folder : 'docs/{slug}/',
    branch: typeof given.branch === 'string' ? given.branch : 'slatebox/{slug}',
    perRepo: given.perRepo === true,
    layout: REPO_SYNC_LAYOUTS.includes(given.layout) ? given.layout : 'generic',
    status: given.status !== false,
    share: typeof given.share === 'string' ? given.share : null,
  }
}

/** The manifest block's own problem, or null (validateManifest). */
export function repoSyncManifestProblem(block) {
  if (block === undefined || block === false) return null
  if (!isObject(block)) return 'repoSync is false or an object'
  const known = ['folder', 'branch', 'perRepo', 'layout', 'status', 'share']
  const extra = Object.keys(block).find((k) => !known.includes(k))
  if (extra) return `repoSync.${extra} is not a repoSync field`
  if (block.folder !== undefined && (typeof block.folder !== 'string' || folderProblem(fill(block.folder, 'x')))) return 'repoSync.folder is a folder path ending in /'
  if (block.branch !== undefined && (typeof block.branch !== 'string' || !PR_BRANCH.test(fill(block.branch, 'x')))) return 'repoSync.branch is slatebox/<name>'
  if (block.perRepo !== undefined && typeof block.perRepo !== 'boolean') return 'repoSync.perRepo is true or false'
  if (block.layout !== undefined && !REPO_SYNC_LAYOUTS.includes(block.layout)) return `repoSync.layout is one of ${REPO_SYNC_LAYOUTS.join(', ')}`
  if (block.status !== undefined && typeof block.status !== 'boolean') return 'repoSync.status is true or false'
  if (block.share !== undefined && (typeof block.share !== 'string' || !/^[a-z][a-z0-9-]{1,40}$/.test(block.share))) return 'repoSync.share is a lowercase family name'
  return null
}

/** The option as a recipe starts with it: off, with its folder and branch named for it. */
export function defaultRepoSync(manifest, { name } = {}) {
  const block = repoSyncBlock(manifest)
  const slug = recipeSlug(name || manifest?.label || manifest?.id)
  return {
    ...REPO_SYNC_DEFAULT,
    include: { status: block.offered ? block.status : false, roles: null },
    reviewers: [],
    repo: null,
    folder: block.offered ? fill(block.folder, slug) : null,
    branch: block.offered ? fill(block.branch, slug) : null,
  }
}

function folderProblem(folder) {
  if (typeof folder !== 'string' || !folder.trim()) return 'Name a folder, like docs/roadmap/.'
  if (folder.startsWith('/')) return 'The folder is a path in the repository, without a leading /.'
  if (folder.split('/').some((part) => part === '..' || part === '.')) return 'The folder cannot climb out with .. or name . parts.'
  if (folder.split('/').some((part) => part.startsWith('.') && part.length > 1)) return 'Slatebox never writes in a hidden folder (.github/, .cursor/ and the like).'
  if (!/^[\w./-]{1,200}$/.test(folder)) return 'The folder takes letters, digits, -, _, . and /.'
  if (folder === '/' || folder.replace(/\/+$/, '') === '') return 'Name a folder: Slatebox never writes at the top of the repository.'
  return null
}

/** A folder as stored: no leading ./, single slashes, ending in /. */
export function normalFolder(folder) {
  const text = `${folder ?? ''}`.trim().replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/{2,}/g, '/')
  return text && !text.endsWith('/') ? `${text}/` : text
}

/**
 * A repoSync as given (whole or in part) over the recipe's defaults → { value, problems }. value is
 * the complete stored shape (no server-kept fields); problems are sentences, [] when it is fine.
 * The default branch name is the server's to fill in (default_branch mode); here branch is null.
 */
export function normalizeRepoSync(input, manifest, { name, current } = {}) {
  const problems = []
  const base = { ...defaultRepoSync(manifest, { name }), ...(isObject(current) ? pickInput(current) : {}) }
  const given = isObject(input) ? input : {}
  const block = repoSyncBlock(manifest)
  if (!block.offered) return { value: { ...base, on: false }, problems: given.on ? ['This recipe keeps files itself; it has no Sync to GitHub option.'] : [] }
  for (const key of Object.keys(given)) if (!(key in REPO_SYNC_SCHEMA.properties)) problems.push(`${key} is not a Sync to GitHub setting.`)
  const value = { ...base }
  if (given.on !== undefined) value.on = given.on === true
  if (given.repo !== undefined) value.repo = given.repo === null ? null : `${given.repo}`.trim()
  if (given.folder !== undefined) value.folder = given.folder === null ? base.folder : normalFolder(given.folder)
  if (given.mode !== undefined) value.mode = given.mode
  if (given.branch !== undefined) value.branch = given.branch === null ? null : `${given.branch}`.trim()
  if (given.include !== undefined) value.include = { ...base.include, ...(isObject(given.include) ? given.include : {}) }
  if (given.diagramFormat !== undefined) value.diagramFormat = given.diagramFormat
  if (given.pages !== undefined) value.pages = given.pages !== false
  if (given.reviewers !== undefined) value.reviewers = Array.isArray(given.reviewers) ? [...new Set(given.reviewers.map((r) => `${r}`.trim().replace(/^@/, '')))] : []
  value.folder = normalFolder(value.folder)
  if (!REPO_SYNC_MODES.includes(value.mode)) problems.push(`How it writes is one of ${REPO_SYNC_MODES.join(', ')}.`)
  if (!REPO_SYNC_FORMATS.includes(value.diagramFormat)) problems.push(`The diagram format is one of ${REPO_SYNC_FORMATS.join(', ')}.`)
  if (value.reviewers.length > MAX_REVIEWERS || value.reviewers.some((r) => !LOGIN.test(r))) problems.push(`Reviewers are up to ${MAX_REVIEWERS} GitHub logins.`)
  const roles = value.include.roles
  if (roles !== null && roles !== undefined && (!Array.isArray(roles) || roles.some((r) => typeof r !== 'string'))) problems.push('include.roles is a list of output roles, or null for all.')
  value.include = { status: value.include.status !== false, roles: Array.isArray(roles) ? [...new Set(roles)] : null }
  if (value.on || given.repo !== undefined || given.folder !== undefined || given.branch !== undefined || given.mode !== undefined) {
    if (value.on && !value.repo) problems.push('Pick a repository.')
    if (value.repo === EACH_READ_REPO && !block.perRepo) problems.push('Pick one repository: this recipe does not read repositories of its own.')
    else if (value.repo && value.repo !== EACH_READ_REPO && !REPO.test(value.repo)) problems.push('A repository is owner/name, like acme/api.')
    const folder = folderProblem(value.folder)
    if (folder) problems.push(folder)
    if (value.mode === 'pull_request') {
      if (!value.branch) value.branch = base.branch && PR_BRANCH.test(base.branch) ? base.branch : fill(block.branch, recipeSlug(name || 'recipe'))
      if (!PR_BRANCH.test(value.branch)) problems.push('A pull request comes from a branch named slatebox/<name>.')
    } else if (value.mode === 'branch') {
      if (!value.branch) problems.push('Name the branch to commit to.')
      if (value.branch && !GIT_BRANCH.test(value.branch)) problems.push(`${value.branch} is not a branch name GitHub takes.`)
      if (value.branch && ['main', 'master', 'HEAD'].includes(value.branch)) problems.push('To commit to the default branch, choose "Commit to the default branch".')
    } else if (value.mode === 'default_branch') {
      value.branch = null
    }
  }
  return { value, problems }
}

function pickInput(stored) {
  const out = {}
  for (const key of Object.keys(REPO_SYNC_SCHEMA.properties)) if (stored[key] !== undefined) out[key] = stored[key]
  return out
}

const workshopOf = (record) => (record?.model?.kind === 'workshop' && record.model.workshop ? record.model.workshop : null)
const boardsOn = (slate) => {
  const list = []
  if (workshopOf(slate?.creative)) list.push(workshopOf(slate.creative))
  if (isObject(slate?.boards)) for (const record of Object.values(slate.boards)) if (workshopOf(record)) list.push(workshopOf(record))
  return list
}

/**
 * What a recipe's slate becomes in the repository (§2 of the spec). output: its manifest output
 * ({ role, kind }) or { role: 'status' }; slate: the slate (or null before it exists).
 *   status    the recipe's status slate
 *   gantt     a launch plan board (release-plan): a Mermaid Gantt chart
 *   board     any other board: a Markdown table per board
 *   mindmap   a slate drawn as a mind map
 *   diagram   any other diagram: Mermaid and its page
 *   document  an index, a presentation or anything else: Markdown
 */
export function kindOf(output, slate) {
  if (output?.role === 'status' || output?.kind === 'status') return 'status'
  const boards = boardsOn(slate)
  if (boards.some((w) => w.kind === 'release-plan')) return 'gantt'
  if (output?.kind === 'board' || boards.length) return 'board'
  if (output?.kind === 'diagram' || (!output?.kind && slate?.nodes)) return slate?.options?.mindMapMode ? 'mindmap' : 'diagram'
  return 'document'
}

/** The file extensions each kind writes, its main file first. */
export function kindFiles(kind, { diagramFormat = 'mmd', pages = true } = {}) {
  if (kind === 'diagram' || kind === 'mindmap' || kind === 'gantt') {
    if (diagramFormat === 'drawio' || diagramFormat === 'excalidraw') return [diagramFormat]
    if (diagramFormat === 'md') return ['md']
    return pages ? ['mmd', 'md'] : ['mmd']
  }
  return ['md']
}

/**
 * The files a recipe would keep (the wizard's and Settings' "What goes there"):
 * → [{ shareId, role, kind, files: [path] }], then the README and manifest.json under role 'index'.
 * outputs: the instance's slates ([{ role, key?, shareId, name? }]) or, before it runs, the manifest's
 * outputs; slates: Map or object shareId → slate (optional).
 */
export function repoSyncPlan({ manifest, outputs, slates, repoSync }) {
  const sync = repoSync || {}
  const folder = normalFolder(sync.folder || defaultRepoSync(manifest).folder || 'docs/recipe/')
  const roles = Array.isArray(sync.include?.roles) ? sync.include.roles : null
  const byRole = new Map((manifest?.outputs || []).map((o) => [o.role, o]))
  const slateOf = (id) => (!id ? null : slates instanceof Map ? slates.get(id) : isObject(slates) ? slates[id] : null)
  const list = (outputs || manifest?.outputs || []).filter((o) => o && (o.role === 'status' ? sync.include?.status !== false : !roles || roles.includes(o.role)))
  if (sync.include?.status !== false && repoSyncBlock(manifest).offered && !list.some((o) => o.role === 'status') && sync.include?.status === true) list.push({ role: 'status', kind: 'status' })
  const used = new Set()
  const out = []
  for (const o of list) {
    const output = byRole.get(o.role) || o
    const kind = kindOf(output, slateOf(o.shareId))
    let stem = o.role === 'status' ? 'status' : [slugText(o.role) || 'slate', o.key ? slugText(o.key) : null].filter(Boolean).join('-')
    if (used.has(stem)) stem = `${stem}-${`${o.shareId || out.length}`.slice(0, 8).toLowerCase()}`
    used.add(stem)
    out.push({ shareId: o.shareId ?? null, role: o.role, ...(o.key && { key: o.key }), kind, files: kindFiles(kind, sync).map((ext) => `${folder}${stem}.${ext}`) })
  }
  out.push({ shareId: null, role: 'index', kind: 'document', files: [`${folder}README.md`, `${folder}manifest.json`] })
  return out
}

const modeWords = (repoSync) => {
  if (repoSync?.mode === 'branch') return `committed to ${repoSync.branch || 'a branch you name'}`
  if (repoSync?.mode === 'default_branch') return `committed to ${repoSync.branch || 'the default branch'} (no review)`
  return 'through a pull request you merge'
}
const repoWords = (repo) => (repo === EACH_READ_REPO ? 'each repository it reads' : repo || 'a repository')

/** One line for a card: "acme/api docs/roadmap/, through a pull request you merge". */
export function repoSyncLine(repoSync) {
  if (!repoSync || repoSync.on === false) return 'Not synced to GitHub'
  const each = repoSync.repo === EACH_READ_REPO ? ', in' : ''
  return `${repoWords(repoSync.repo)}${normalFolder(repoSync.folder) ? `${each} ${normalFolder(repoSync.folder)}` : ''}, ${modeWords(repoSync)}`
}

/** The sentence a person agrees to (the grant's describe says the same). */
export function permissionWords(repoSync) {
  const repo = repoWords(repoSync?.repo)
  const folder = normalFolder(repoSync?.folder) || 'its folder'
  if (repoSync?.mode === 'branch') return `Commit to ${repoSync.branch || 'the branch you name'} in ${repo}, changing only ${folder}`
  if (repoSync?.mode === 'default_branch') return `Commit to ${repoSync.branch || 'the default branch'} in ${repo} (no review), changing only ${folder}`
  return `Open one pull request in ${repo} from ${repoSync?.branch || 'its slatebox/ branch'}, changing only ${folder}`
}

/** Why the person a recipe runs for may not write to a repository (GitHub's word on them). */
export const WRITE_STOPS = Object.freeze(['person_cannot_write', 'connect_to_write'])

// what to draw of a cloud (config.live): a Google Cloud project, an Azure subscription
const PLACES = Object.freeze({ projects: 'project', subscriptions: 'subscription' })
/** One entry of config.live as a yes names it: its provider, and each project or subscription picked. */
export const cloudNames = (entry) => (typeof entry?.provider !== 'string' ? [] : [
  entry.provider,
  ...Object.entries(PLACES).flatMap(([key, word]) => (Array.isArray(entry[key]) ? entry[key] : []).map((id) => `${entry.provider}:${word}:${id}`)),
])
/**
 * The clouds a recipe's slates may name: those it draws (config.live) and those it drew before (cloudsDrawn, kept by
 * recipes.update and by each run as it reads one, with its account: what an earlier run drew can still be on a slate
 * after the cloud is taken off). Each as 'provider', 'provider:project:<id>', 'provider:subscription:<id>' or
 * 'provider:account:<tag>'.
 */
export function cloudsOf(instance) {
  const live = Array.isArray(instance?.config?.live) ? instance.config.live.flatMap(cloudNames) : []
  return [...new Set([...live, ...(Array.isArray(instance?.cloudsDrawn) ? instance.cloudsDrawn : [])])].filter((cloud) => typeof cloud === 'string').sort()
}

/** Whether a person's yes to a public repository covers a repository: one named, or each listed for '@read'. */
export const confirmedFor = (confirmed, repo) => Boolean(confirmed && (confirmed.repo === repo || (Array.isArray(confirmed.repos) && confirmed.repos.includes(repo))))

/** Whether that yes was given with every one of these clouds connected (confirmedPublic.clouds). One connected later asks again. */
export const yesCoversClouds = (confirmed, clouds) => clouds.every((provider) => (confirmed?.clouds || []).includes(provider))

/**
 * What a source's own row says of a public repository, for the keeper that writes it: { confirmedPublic?: true } its
 * person's yes stands, { clouds?: true } its slates may name what runs in a cloud (held without a yes, whoever may see them).
 * clouds: with the accounts connected now (server public-gate.mjs cloudsNow).
 */
export function publicYesOf(instance, repo, clouds = cloudsOf(instance)) {
  const confirmed = instance?.repoSync?.confirmedPublic
  return { ...(confirmedFor(confirmed, repo) && yesCoversClouds(confirmed, clouds) && { confirmedPublic: true }), ...(clouds.length && { clouds: true }) }
}

/**
 * What a yes to a public repository says besides the slates' count. Living architecture: infrastructure reads the
 * connected clouds, so its files hold more than the repository does.
 */
export const publicAlso = (recipeId) => (recipeId === 'github-infrastructure' ? 'With a cloud connected, the Runtime map and Drift are among them: what runs in your cloud.' : '')

/**
 * Every code a sync can stop on, in words, with its fix: link (a page on GitHub), switchToPr (one
 * click: back to a pull request), pickBranch, pickFolder, confirm (the person says yes).
 */
export const REPO_SYNC_ERRORS = Object.freeze({
  repo_access_lost: { words: 'Slatebox cannot see this repository any more. Give the Slatebox GitHub App access to it.', fix: 'link' },
  app_cannot_write: { words: 'The Slatebox GitHub App cannot write here yet. Accept its updated permissions on GitHub.', fix: 'link' },
  person_cannot_write: { words: 'GitHub lets you read this repository, not write to it, so nothing was written there. Ask an admin of the repository on GitHub for write access.', fix: 'link' },
  connect_to_write: { words: 'Connect GitHub again before Slatebox writes to this repository. Until then the recipe only reads it.', fix: 'link' },
  github_not_installed: { words: 'Connect GitHub first: install the Slatebox GitHub App on the repository.', fix: 'link' },
  github_app_missing: { words: 'GitHub is not set up on this server yet. An admin sets up the Slatebox GitHub App in Admin › AI control › Integration apps.', fix: 'link' },
  mode_conflict: { words: 'Another recipe already syncs to that branch another way. Pick the same way, or another branch.', fix: 'pickBranch' },
  protected_branch: { words: 'That branch is protected. Use a pull request instead, or pick another branch name.', fix: 'switchToPr' },
  branch_moved: { words: 'Someone rewrote the branch. Slatebox never forces it back. Pick a new branch or reset it on GitHub.', fix: 'pickBranch' },
  saved_meanwhile: { words: 'Someone else saved at the same moment. Try again.', fix: null },
  not_ours: { words: 'A file there is one a person keeps. Pick another folder.', fix: 'pickFolder' },
  folder_taken: { words: 'Another recipe already keeps that folder in this repository. Pick another folder.', fix: 'pickFolder' },
  held: { words: 'Someone changed these files on the pull request branch. Slatebox leaves them as they are.', fix: 'link' },
  confirm_public: { words: 'This repository is public. Anyone on the internet will be able to read these slates, including ones only your team can see now.', fix: 'confirm' },
  confirm_default_branch: { words: 'Changes go straight to the default branch with no review. Anyone watching it sees each update.', fix: 'confirm' },
  secret_held: { words: 'Held: looks like it contains a secret. Fix the slate, or choose Sync it anyway.', fix: 'confirm' },
  waiting_permission: { words: 'Waiting for permission to change these files.', fix: 'confirm' },
  repo_sync_failing: { words: 'Repo sync paused after 5 failures in a row. Fix it, then press Save to repo now to start it again.', fix: 'link' },
  bad_repo_sync: { words: 'Some of these settings need a change.', fix: 'pickFolder' },
})

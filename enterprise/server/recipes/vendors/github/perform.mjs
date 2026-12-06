// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The changes the GitHub recipes may make outside Slatebox, each only after the runtime's
// permission check said allow (a standing grant the person gave this recipe) or a person approved
// its action card:
//   github.check_run      a neutral check on a pushed commit ("Slatebox architecture")
//   github.pr_comment     one comment on a pull request, found again by its marker and edited in place
//   github.pull_request   commits to a slatebox/* branch (Git Data API) and one open pull request from it
//   github.commit         Sync to GitHub's commits straight to one named branch (no pull request): the
//                         branch the grant names exactly; the default branch only when the grant says
//                         defaultBranch: true (the person confirmed it); only files Slatebox keeps (onlyOurs,
//                         always); fast-forward only (a moved branch is retried once, then branch_moved)
// Hard limits no grant lifts (checkHardLimits, and again against GitHub's answers here):
//   - never the default branch, never a protected branch, only refs/heads/slatebox/...
//   - never merge, never delete, never force a branch back (a ref only moves forward)
//   - only the paths the grant names, never a path with .. or a leading /
//   - only the repositories the grant names
//   - a grant's branchPrefix that ends in / covers the branches under it; one that does not names
//     exactly one branch (slatebox/architecture covers that branch, never slatebox/architecture-2)
//   - a recipe built from words (onlyOurs) never replaces a file on the default branch that Slatebox
//     did not write: the file must not exist yet, or carry the "Kept by Slatebox" line
import { matchAny } from '/imports/api/common/architecture/glob.mjs'

export const GITHUB_WRITE_KINDS = Object.freeze(['github.check_run', 'github.pr_comment', 'github.pull_request', 'github.commit'])
export const BRANCH_PREFIX = 'slatebox/'
export const COMMENT_MARKER = (marker) => `<!-- slatebox:${`${marker}`.replace(/[^\w:.#/-]/g, '')} -->`
const TRAILER_KEY = 'Slatebox-Recipe-Run'
const LIMITS = Object.freeze({ peopleCommits: 10, files: 40, fileBytes: 512 * 1024, commentChars: 60000, titleChars: 200, bodyChars: 60000 })

const refused = (reason) => ({ decision: 'refused', reason })
const branchOf = (ref) => `${ref ?? ''}`.replace(/^refs\/heads\//, '')
export const OURS_MARK = 'Kept by Slatebox'
/**
 * A file Slatebox wrote: "Kept by Slatebox" in its first lines, a canonical Mermaid header
 * (%% slatebox:<id> rev:N hash:...), or a draw.io or Excalidraw file Slatebox made.
 */
export function isOurs(text) {
  const value = `${text}`
  if (value.split('\n').slice(0, 3).some((line) => line.includes(OURS_MARK))) return true
  if (/^%% slatebox:\S+ rev:\d+/m.test(value.slice(0, 4000))) return true
  if (/^\s*<mxfile host="Slatebox"/.test(value)) return true
  return /"source"\s*:\s*"https:\/\/slatebox\.com"/.test(value.slice(0, 400))
}
/** Whether a grant's branch covers a branch: a prefix ending in /, else that one branch exactly. */
export const branchCovered = (granted, branch) => (`${granted}`.endsWith('/') ? branch.startsWith(granted) : branch === granted)
const badPath = (path) => typeof path !== 'string' || !path || path.startsWith('/') || path.split('/').some((p) => p === '..' || p === '.' || p === '') || path.length > 400
// Never a hidden folder (.github/, .cursor/) and never a file a person keeps at the top of the repository
// (README.md, AGENTS.md): Sync to GitHub writes inside its own folder only.
const reservedPath = (path) => path.split('/').some((p) => p.startsWith('.')) || !path.includes('/')
const GIT_BRANCH = /^(?!\/)(?!.*\/\/)(?!.*\.\.)(?!.*@\{)(?!.*\.lock(\/|$))(?!.*[./]$)[A-Za-z0-9._/-]{1,120}$/

/** The files a write carries, against the limits and the grant's paths: a reason, or null. */
function filesProblem(files, grant, { reserved = false } = {}) {
  if (!Array.isArray(files) || !files.length || files.length > LIMITS.files) return 'bad_files'
  for (const f of files) {
    // a file is written ({ path, content }) or taken out ({ path, remove: true }: one the recipe made and no longer keeps)
    const removing = f?.remove === true && f.content === undefined
    if (badPath(f?.path) || (!removing && (typeof f.content !== 'string' || f.content.length > LIMITS.fileBytes))) return 'bad_files'
    if (reserved && reservedPath(f.path)) return 'reserved_path'
    if (grant?.scope?.paths && !matchAny(grant.scope.paths, f.path)) return 'path_outside_grant'
  }
  return null
}

/** 'refused' with a reason, or null. Pure: what a write asks, against the rules no grant lifts. */
export function checkHardLimits(write, grant = null) {
  if (!GITHUB_WRITE_KINDS.includes(write?.kind)) return refused('unknown_kind')
  if (write.merge || write.delete || write.body?.merge || write.body?.delete || write.body?.force) return refused('merge_or_delete')
  const repo = write.target?.repo
  if (typeof repo !== 'string' || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return refused('bad_repo')
  if (grant?.scope?.repos && !grant.scope.repos.includes(repo)) return refused('repo_outside_grant')
  if (write.kind === 'github.pull_request') {
    const branch = branchOf(write.target.branch)
    if (!branch.startsWith(BRANCH_PREFIX) || branch.length <= BRANCH_PREFIX.length || /\.\.|[~^:?*[\\\s]/.test(branch)) return refused('branch_outside_slatebox')
    if (grant?.scope?.branchPrefix && !branchCovered(grant.scope.branchPrefix, branch)) return refused('branch_outside_grant')
    const files = filesProblem(write.body?.files, grant)
    if (files) return refused(files)
  }
  if (write.kind === 'github.commit') {
    // one named branch: exactly the grant's (never a prefix), a name git takes; the default branch is
    // checked against GitHub's answer when it is written (commitTo), and needs scope.defaultBranch
    const branch = branchOf(write.target.branch)
    if (!GIT_BRANCH.test(branch)) return refused('bad_branch')
    if (grant && grant.scope?.branch !== branch) return refused('branch_outside_grant')
    const files = filesProblem(write.body?.files, grant, { reserved: true })
    if (files) return refused(files)
  }
  if (write.kind === 'github.pr_comment' && (!Number.isInteger(write.target?.number) || typeof write.body?.markdown !== 'string')) return refused('bad_comment')
  if (write.kind === 'github.check_run' && !/^[0-9a-f]{40}$/.test(`${write.target?.headSha ?? ''}`)) return refused('bad_commit')
  return null
}

const clip = (text, n) => `${text ?? ''}`.slice(0, n)

async function checkRun(client, write) {
  const out = await client.createCheckRun(write.target.repo, {
    name: clip(write.body?.name || 'Slatebox architecture', 100),
    head_sha: write.target.headSha,
    status: 'completed',
    conclusion: 'neutral',
    ...(write.body?.detailsUrl && /^https:\/\//.test(write.body.detailsUrl) && { details_url: write.body.detailsUrl }),
    output: { title: clip(write.body?.title || 'Architecture', 255), summary: clip(write.body?.summary || '', 65000) },
  })
  return { ref: String(out?.id ?? '') }
}

async function prComment(client, write) {
  const marker = COMMENT_MARKER(write.body.marker || write.key)
  // The slate's address, when the runtime resolved write.body.slate to it.
  const open = typeof write.body.slateUrl === 'string' && /^https:\/\/[^\s()]+$/.test(write.body.slateUrl) ? `\n\n[Open in Slatebox](${write.body.slateUrl})` : ''
  const body = `${clip(write.body.markdown, LIMITS.commentChars - marker.length - open.length - 2)}${open}\n\n${marker}`
  const comments = await client.issueComments(write.target.repo, write.target.number)
  // Ours: the marker, written by an app (a person quoting it is not ours).
  const mine = comments.find((c) => typeof c.body === 'string' && c.body.includes(marker) && (c.performed_via_github_app || c.user?.type === 'Bot'))
  if (mine) {
    if (mine.body === body) return { ref: String(mine.id), unchanged: true }
    await client.updateComment(write.target.repo, mine.id, body)
    return { ref: String(mine.id), edited: true }
  }
  const made = await client.createComment(write.target.repo, write.target.number, body)
  return { ref: String(made.id), created: true }
}

async function pullRequest(client, write, { onlyOurs = false } = {}) {
  const { repo } = write.target
  const branch = branchOf(write.target.branch)
  const info = await client.repo(repo)
  if (branch === info.default_branch) return { refused: 'default_branch' }
  // A file a person keeps (a README, an agent's instructions) is never replaced by one Slatebox makes:
  // on the default branch it must be missing or carry Slatebox's own first lines.
  // Sync to GitHub names its recipes' own files (onlyOursPaths): those are checked the same way
  const guarded = onlyOurs ? write.body.files : Array.isArray(write.body?.onlyOursPaths) ? write.body.files.filter((f) => write.body.onlyOursPaths.includes(f.path)) : []
  for (const f of guarded) {
    const there = await client.contents(repo, f.path, info.default_branch)
    if (there !== null && there !== undefined && !isOurs(there)) return { refused: 'not_ours' }
  }
  const existing = await client.branch(repo, branch)
  if (existing?.protected) return { refused: 'protected_branch' }
  let parent = existing?.commit?.sha ?? null
  let base = null
  if (!parent) {
    base = await client.branch(repo, info.default_branch)
    parent = base.commit.sha
  }
  const owner = repo.split('/')[0]
  const open = await client.openPulls(repo, owner, branch)
  const isOpen = Array.isArray(open) && open.length > 0
  // The last pull request merged and none is open: the branch is behind the default branch (it holds
  // nothing the default branch lacks), so it moves forward to the default head before this commit.
  // Forward only: a branch that holds commits of its own is never moved back.
  if (existing && !isOpen && write.body?.fastForward !== false && typeof client.compare === 'function') {
    const behind = await client.compare(repo, info.default_branch, branch).catch(() => null)
    if (behind && (behind.status === 'behind' || behind.status === 'identical')) {
      const head = base || (await client.branch(repo, info.default_branch))
      if (head?.commit?.sha && head.commit.sha !== parent) {
        await client.updateRef(repo, branch, head.commit.sha)
        parent = head.commit.sha
      }
    }
  }
  // Only files whose text differs from the branch head go in the commit.
  const differ = []
  for (const f of write.body.files) {
    const now = await client.contents(repo, f.path, parent)
    if (f.remove ? now !== null && now !== undefined : now !== f.content) differ.push(f)
  }
  // A person's commit on the open pull request's branch is never written over: a file they changed
  // there is held (left as they made it) until that pull request is merged or closed. The merge
  // brings their edit back to the slate (the recipe's three-way merge), and the next export carries
  // the canvas on top of it.
  const touched = existing && isOpen && differ.length ? await peopleTouched(client, repo, info.default_branch, branch) : new Set()
  const held = differ.filter((f) => touched.has(f.path) || touched.has('*')).map((f) => f.path)
  const changed = differ.filter((f) => !held.includes(f.path))
  const trailer = write.body.trailer ? `\n\n${clip(write.body.trailer, 200)}` : ''
  let commitSha = parent
  if (changed.length) {
    const baseTree = (await client.commit(repo, parent)).tree.sha
    const tree = await client.createTree(repo, { base_tree: baseTree, tree: changed.map((f) => (f.remove ? { path: f.path, mode: '100644', type: 'blob', sha: null } : { path: f.path, mode: '100644', type: 'blob', content: f.content })) })
    const commit = await client.createCommit(repo, { message: `${clip(write.body.message || 'Update architecture diagrams', 200)}${trailer}`, tree: tree.sha, parents: [parent] })
    commitSha = commit.sha
    if (existing) await client.updateRef(repo, branch, commitSha)
    else await client.createRef(repo, branch, commitSha)
  }
  const title = clip(write.body.title || 'Update architecture diagrams', LIMITS.titleChars)
  const heldNote = held.length ? `\n\nNot written, because a person changed ${held.length === 1 ? 'it' : 'them'} on this branch (Slatebox never writes over a person's commit; merge or close this pull request and the slate follows):\n${held.map((p) => `- \`${p}\``).join('\n')}` : ''
  const body = clip(`${write.body.body || ''}${heldNote}`, LIMITS.bodyChars)
  let number
  let opened = false
  if (isOpen) {
    number = open[0].number
    if (open[0].title !== title || open[0].body !== body) await client.updatePull(repo, number, { title, body })
  } else if (changed.length) {
    // A pull request a person closed is not opened again for the same files: only for new changes.
    const made = await client.createPull(repo, { title, head: branch, base: info.default_branch, body, maintainer_can_modify: true })
    number = made.number
    opened = true
    const reviewers = (write.body.reviewers || []).filter((r) => /^[\w-]{1,39}$/.test(r)).slice(0, 10)
    if (reviewers.length) await client.requestReviewers(repo, number, reviewers)
  }
  return { ref: number ? String(number) : null, commit: changed.length ? commitSha : null, files: changed.map((f) => f.path), opened, unchanged: !changed.length, ...(held.length && { held }) }
}

/** Whether GitHub refused a ref update because the branch moved (not a fast-forward). */
const notFastForward = (error) => error?.status === 422

/**
 * github.commit: the files Slatebox keeps, committed straight to one branch, no pull request. The
 * branch is made from the default head when it is missing. A person's commits on it are expected (no
 * hold): only files Slatebox keeps are written (missing, or carrying "Kept by Slatebox"), each commit's
 * parent is the branch's head, and a branch that moved while writing is tried once more against its
 * new head, then refused (branch_moved). The default branch only with scope.defaultBranch; a
 * protected branch never.
 */
async function commitTo(client, write, { grant = null } = {}) {
  const { repo } = write.target
  const branch = branchOf(write.target.branch)
  const info = await client.repo(repo)
  if (branch === info.default_branch && grant?.scope?.defaultBranch !== true) return { refused: 'default_branch' }
  let existing = await client.branch(repo, branch)
  if (existing?.protected) return { refused: 'protected_branch' }
  if (!existing) {
    const base = await client.branch(repo, info.default_branch)
    if (base?.protected && branch === info.default_branch) return { refused: 'protected_branch' }
    await client.createRef(repo, branch, base.commit.sha)
    existing = { commit: { sha: base.commit.sha } }
  }
  const trailer = write.body.trailer ? `\n\n${clip(write.body.trailer, 200)}` : ''
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parent = attempt === 0 ? existing.commit.sha : (await client.branch(repo, branch))?.commit?.sha
    if (!parent) return { refused: 'branch_moved' }
    const differ = []
    for (const f of write.body.files) {
      const now = await client.contents(repo, f.path, parent)
      // onlyOurs, always: a file a person keeps on this branch is never replaced or taken out
      if (now !== null && now !== undefined && !isOurs(now)) return { refused: 'not_ours' }
      if (f.remove ? now !== null && now !== undefined : now !== f.content) differ.push(f)
    }
    if (!differ.length) return { ref: null, commit: null, files: [], unchanged: true }
    const baseTree = (await client.commit(repo, parent)).tree.sha
    const tree = await client.createTree(repo, { base_tree: baseTree, tree: differ.map((f) => (f.remove ? { path: f.path, mode: '100644', type: 'blob', sha: null } : { path: f.path, mode: '100644', type: 'blob', content: f.content })) })
    const commit = await client.createCommit(repo, { message: `${clip(write.body.message || 'Update files kept by Slatebox', 200)}${trailer}`, tree: tree.sha, parents: [parent] })
    try {
      await client.updateRef(repo, branch, commit.sha)
      return { ref: commit.sha, commit: commit.sha, files: differ.map((f) => f.path), branch }
    } catch (error) {
      if (!notFastForward(error) || attempt === 1) return notFastForward(error) ? { refused: 'branch_moved' } : Promise.reject(error)
    }
  }
  return { refused: 'branch_moved' }
}

/**
 * What a GitHub error means for Sync to GitHub (spec §3.4), or null when it is something else:
 * repo_access_lost (the repository is gone or out of the App's reach), app_cannot_write (the
 * installation predates contents:write: accept the new permissions on GitHub).
 */
export function syncErrorCode(error) {
  if (error?.status === 404) return 'repo_access_lost'
  if (error?.status === 403 && error?.code !== 'rate_limited') return 'app_cannot_write'
  return null
}

/** The paths people's commits changed on a branch since it left the default branch (commits without
 * the recipe trailer). '*' when there are too many of them to read one by one (everything held). */
async function peopleTouched(client, repo, defaultBranch, branch) {
  const ahead = await client.compare(repo, defaultBranch, branch)
  const people = (ahead.commits || []).filter((c) => !new RegExp(`^${TRAILER_KEY}: \\S+$`, 'm').test(`${c.message}`))
  if (!people.length) return new Set()
  if (people.length > LIMITS.peopleCommits) return new Set(['*'])
  const paths = new Set()
  for (const c of people) {
    if (!c.parent) return new Set(['*'])
    const one = await client.compare(repo, c.parent, c.sha)
    for (const f of one.files || []) {
      paths.add(f.path)
      if (f.previous) paths.add(f.previous)
    }
  }
  return paths
}

/**
 * The write, done. Called only after the runtime's check said allow, or a person approved its card.
 * → { ref, ... } or { refused } (a hard limit GitHub's own answers showed)
 */
export async function performWrite(client, write, { grant = null, onlyOurs = false } = {}) {
  const limit = checkHardLimits(write, grant)
  if (limit) return { refused: limit.reason }
  if (write.kind === 'github.check_run') return checkRun(client, write)
  if (write.kind === 'github.pr_comment') return prComment(client, write)
  try {
    if (write.kind === 'github.commit') return await commitTo(client, write, { grant })
    return await pullRequest(client, write, { onlyOurs: onlyOurs || write.body?.onlyOurs === true })
  } catch (error) {
    // Sync to GitHub says what to fix; any other write fails as before
    const code = write.body?.sync ? syncErrorCode(error) : null
    if (code) return { refused: code }
    throw error
  }
}

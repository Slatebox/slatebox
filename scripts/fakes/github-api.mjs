// A GitHub REST API in memory, for the GitHub recipe tests (MIT, test support). It answers the
// calls the recipes and the vendor make with GitHub's own response shapes (as recorded from
// api.github.com, 2026-11: repos, branches, compare, contents, tarball, pulls, pulls/files, issue
// comments, check-runs, the Git Data API, app installation tokens), over repositories whose
// commits are file maps. Every request is recorded (method, path, query, body) so a test can assert
// exactly which calls happened, and that no write happened.
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { writeTarball } from '../../enterprise/server/recipes/vendors/github/tar.mjs'

// who GitHub names for a commit an app made, and for a person's own
const APP = { author: { login: 'slatebox[bot]', type: 'Bot' }, committer: { login: 'web-flow', type: 'User' } }
const PERSON = { author: { login: 'zoe', type: 'User' }, committer: { login: 'zoe', type: 'User' } }
const listed = (c) => ({ sha: c.sha, commit: { message: c.message }, parents: c.parents.map((p) => ({ sha: p })), author: c.by.author, committer: c.by.committer })
const sha1 = (text) => createHash('sha1').update(text).digest('hex')
/** A file's object id, as git names it. */
export const blobSha = (text) => sha1(`blob ${Buffer.byteLength(text)}\0${text}`)

export function createFakeGithub({ now = () => Date.parse('2026-11-27T12:00:00Z') } = {}) {
  const repos = new Map()
  const calls = []
  const people = new Map() // login → { id, login, repos: [full names they may open], reads: [those they only read] }; their token is ghu_<login>
  let ids = 1000

  function addRepo(fullName, { files, defaultBranch = 'main', sha, message = 'Initial commit', isPrivate = true } = {}) {
    const root = sha || sha1(`${fullName}:root`)
    const repo = {
      fullName, defaultBranch, private: isPrivate,
      commits: new Map([[root, { sha: root, files: new Map(Object.entries(files)), message, parents: [], by: PERSON }]]),
      branches: new Map([[defaultBranch, root]]),
      protected: new Set([defaultBranch]),
      pulls: new Map(),
      comments: new Map(),
      checkRuns: [],
      trees: new Map(),
      modes: new Map(), // path → mode, where it is not 100644
    }
    repos.set(fullName, repo)
    return root
  }

  /** A new commit on a branch: the parent's files with changes (null deletes); a person's, or by: who GitHub names ('app'). → sha */
  function commit(fullName, { branch, changes, message = 'Change', sha, alsoParent = null, by = PERSON }) {
    const repo = repos.get(fullName)
    const parent = repo.branches.get(branch ?? repo.defaultBranch)
    const files = new Map(repo.commits.get(parent).files)
    for (const [path, text] of Object.entries(changes)) {
      if (text === null) files.delete(path)
      else files.set(path, text)
    }
    const id = sha || sha1(`${parent}:${message}:${JSON.stringify(changes)}`)
    repo.commits.set(id, { sha: id, files, message, parents: [parent, ...(alsoParent ? [alsoParent] : [])], by: by === 'app' ? APP : by })
    repo.branches.set(branch ?? repo.defaultBranch, id)
    return id
  }

  function openPull(fullName, { number, title, body = '', head, base, draft = false, labels = [] }) {
    const repo = repos.get(fullName)
    repo.pulls.set(number, { number, title, body, head: { ref: head, sha: repo.branches.get(head) }, base: { ref: base ?? repo.defaultBranch, sha: repo.branches.get(base ?? repo.defaultBranch) }, draft, labels: labels.map((name) => ({ name })), state: 'open', merged: false })
  }

  const json = (status, data, headers = {}) =>
    new Response(status === 204 ? null : JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'x-ratelimit-remaining': '4999', 'x-ratelimit-reset': String(Math.floor(now() / 1000) + 3600), ...headers } })
  const notFound = () => json(404, { message: 'Not Found', documentation_url: 'https://docs.github.com/rest' })

  function diff(repo, base, head) {
    const a = repo.commits.get(base)?.files
    const b = repo.commits.get(head)?.files
    const files = []
    for (const [path, text] of b) {
      if (!a.has(path)) files.push({ filename: path, status: 'added', sha: blobSha(text) })
      else if (a.get(path) !== text) files.push({ filename: path, status: 'modified', sha: blobSha(text) })
    }
    for (const path of a.keys()) if (!b.has(path)) files.push({ filename: path, status: 'removed', sha: blobSha(a.get(path)) })
    return files.sort((x, y) => (x.filename < y.filename ? -1 : 1))
  }
  // everything a commit holds: itself and all it comes from, over every parent
  function holds(repo, sha) {
    const seen = new Set()
    const next = [sha]
    while (next.length) {
      const at = next.shift()
      if (!at || seen.has(at)) continue
      seen.add(at)
      next.push(...(repo.commits.get(at)?.parents || []))
    }
    return seen
  }
  // base...head as GitHub answers it: the commits on head that base does not hold, oldest first
  function between(repo, base, head) {
    const behind = holds(repo, base)
    return [...holds(repo, head)].filter((sha) => !behind.has(sha)).reverse().map((sha) => repo.commits.get(sha))
  }
  // the commits a pull request holds: what its head had that its base did not, as it was when it closed
  const pullCommits = (repo, pr) => between(repo, pr.base.sha, pr.state === 'open' ? repo.branches.get(pr.head.ref) : pr.head.sha)
  // where the two last met
  const mergeBase = (repo, base, head) => {
    const both = holds(repo, base)
    return [...holds(repo, head)].find((sha) => both.has(sha))
  }
  // git's three-way merge, file by file: the paths changed on both sides, each its own way
  function conflicts(repo, base, head) {
    const [was, a, b] = [mergeBase(repo, base, head), base, head].map((sha) => repo.commits.get(sha)?.files || new Map())
    return [...new Set([...was.keys(), ...a.keys(), ...b.keys()])].filter((path) => a.get(path) !== was.get(path) && b.get(path) !== was.get(path) && a.get(path) !== b.get(path)).sort()
  }
  // a folder of a file map as git's tree: its id says what is in it
  function folder(repo, files) {
    const dirs = new Map()
    const entries = []
    for (const [path, text] of files) {
      const cut = path.indexOf('/')
      if (cut < 0) entries.push({ path, mode: repo.modes.get(text) || '100644', type: 'blob', sha: keepBlob(repo, text) })
      else dirs.set(path.slice(0, cut), (dirs.get(path.slice(0, cut)) || new Map()).set(path.slice(cut + 1), text))
    }
    for (const [name, inside] of dirs) entries.push({ path: name, mode: '040000', type: 'tree', sha: folder(repo, inside).id })
    entries.sort((x, y) => (x.path < y.path ? -1 : 1))
    const id = sha1(JSON.stringify(entries))
    folders.set(id, entries)
    return { id, entries }
  }
  const folders = new Map()
  const blobs = new Map()
  const keepBlob = (repo, text) => {
    blobs.set(blobSha(text), text)
    return blobSha(text)
  }
  const resolveRef = (repo, ref) => (repo.commits.has(ref) ? ref : repo.branches.get(ref) ?? null)

  async function handle(method, url, body, authorization) {
    const path = decodeURIComponent(url.pathname)
    let m
    if ((m = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/)) && method === 'POST')
      return json(201, { token: `ghs_test_${m[1]}_${ids++}`, expires_at: new Date(now() + 3600 * 1000).toISOString(), permissions: { contents: 'write' } })
    if ((m = path.match(/^\/app\/installations\/(\d+)$/))) return json(200, { id: Number(m[1]), account: { login: 'acme', type: 'Organization' }, repository_selection: 'selected', suspended_at: null })
    if (path === '/installation/repositories') return json(200, { total_count: repos.size, repositories: [...repos.keys()].map((full_name) => ({ full_name })) })
    const me = people.get(`${authorization}`.replace(/^Bearer ghu_/, ''))
    if (path === '/user') return me ? json(200, { id: me.id, login: me.login }) : json(401, { message: 'Bad credentials' })
    if (/^\/user\/installations\/\d+\/repositories$/.test(path)) return me ? json(200, { repositories: me.repos.map((full_name) => ({ full_name })) }) : json(401, { message: 'Bad credentials' })
    if ((m = path.match(/^\/user\/(\d+)$/))) {
      const found = [...people.values()].find((p) => String(p.id) === m[1])
      return found ? json(200, { id: found.id, login: found.login }) : notFound()
    }
    if (!(m = path.match(/^\/repos\/([^/]+\/[^/]+)(\/.*)?$/))) return notFound()
    const repo = repos.get(m[1])
    if (!repo) return notFound()
    const rest = m[2] || ''
    if ((m = rest.match(/^\/collaborators\/([^/]+)\/permission$/))) {
      const found = people.get(m[1])
      const own = found?.repos.includes(repo.fullName) && !found.reads?.includes(repo.fullName)
      return found ? json(200, { permission: own ? 'write' : !repo.private || found.repos.includes(repo.fullName) ? 'read' : 'none', user: { id: found.id, login: found.login } }) : notFound()
    }
    if (rest === '' && method === 'GET') return json(200, { full_name: repo.fullName, default_branch: repo.defaultBranch, private: repo.private })
    if ((m = rest.match(/^\/branches\/(.+)$/))) {
      const sha = repo.branches.get(m[1])
      return sha ? json(200, { name: m[1], commit: { sha }, protected: repo.protected.has(m[1]) }) : notFound()
    }
    if ((m = rest.match(/^\/compare\/([^.]+)\.\.\.(.+)$/))) {
      const base = resolveRef(repo, m[1])
      const head = resolveRef(repo, m[2])
      if (!base || !head) return notFound()
      const all = between(repo, base, head)
      const met = mergeBase(repo, base, head)
      const behindBy = between(repo, head, base).length
      const size = Number(url.searchParams.get('per_page') || 250)
      const page = Number(url.searchParams.get('page') || 1)
      const commits = url.searchParams.has('per_page') ? all.slice((page - 1) * size, page * size) : all.slice(-250)
      // as GitHub compares (base...head, from where the two meet): head older than base is behind, with no files
      const status = all.length ? (behindBy ? 'diverged' : 'ahead') : behindBy ? 'behind' : 'identical'
      return json(200, { status, ahead_by: all.length, behind_by: behindBy, total_commits: all.length, merge_base_commit: { sha: met }, files: page > 1 ? [] : diff(repo, met, head), commits: commits.map(listed) })
    }
    if ((m = rest.match(/^\/contents\/(.+)$/))) {
      const ref = resolveRef(repo, url.searchParams.get('ref') || repo.defaultBranch)
      const files = repo.commits.get(ref)?.files
      const text = files?.get(m[1])
      if (text === undefined) {
        // a folder: the files and folders directly in it, as GitHub lists them
        const dir = `${m[1].replace(/\/+$/, '')}/`
        const inside = [...(files?.keys() || [])].filter((path) => path.startsWith(dir))
        if (!inside.length) return notFound()
        const entries = new Map()
        for (const path of inside) {
          const rest = path.slice(dir.length)
          const name = rest.split('/')[0]
          entries.set(name, { type: rest.includes('/') ? 'dir' : 'file', name, path: `${dir}${name}` })
        }
        return json(200, [...entries.values()])
      }
      return json(200, { type: 'file', path: m[1], size: Buffer.byteLength(text), encoding: 'base64', content: Buffer.from(text).toString('base64').replace(/(.{60})/g, '$1\n') })
    }
    if ((m = rest.match(/^\/tarball\/(.+)$/))) {
      const ref = resolveRef(repo, m[1])
      if (!ref) return notFound()
      const tar = gzipSync(writeTarball(repo.commits.get(ref).files, { top: `${repo.fullName.replace('/', '-')}-${ref.slice(0, 7)}/` }))
      return new Response(tar, { status: 200, headers: { 'content-type': 'application/x-gzip', 'x-ratelimit-remaining': '4999', 'x-ratelimit-reset': String(Math.floor(now() / 1000) + 3600) } })
    }
    if ((m = rest.match(/^\/pulls\/(\d+)\/files$/))) {
      const pr = repo.pulls.get(Number(m[1]))
      if (!pr) return notFound()
      const page = Number(url.searchParams.get('page') || 1)
      const all = pr.state === 'open' ? diff(repo, pr.base.sha, repo.branches.get(pr.head.ref) ?? pr.head.sha) : diff(repo, mergeBase(repo, pr.base.sha, pr.head.sha), pr.head.sha)
      return json(200, all.slice((page - 1) * 100, page * 100))
    }
    if ((m = rest.match(/^\/pulls\/(\d+)\/commits$/))) {
      const pr = repo.pulls.get(Number(m[1]))
      const page = Number(url.searchParams.get('page') || 1)
      return pr ? json(200, pullCommits(repo, pr).slice(0, 250).slice((page - 1) * 100, page * 100).map(listed)) : notFound()
    }
    if ((m = rest.match(/^\/pulls\/(\d+)$/))) {
      const pr = repo.pulls.get(Number(m[1]))
      if (!pr) return notFound()
      if (pr.state === 'open' && repo.branches.has(pr.head.ref)) pr.head.sha = repo.branches.get(pr.head.ref)
      if (pr.state === 'open') pr.mergeable = !conflicts(repo, repo.branches.get(pr.base.ref), pr.head.sha).length
      if (method === 'PATCH') {
        Object.assign(pr, body)
        return json(200, pr)
      }
      return json(200, pr)
    }
    if ((m = rest.match(/^\/pulls\/(\d+)\/requested_reviewers$/))) return json(201, {})
    if (rest === '/pulls') {
      if (method === 'POST') {
        const number = Math.max(0, ...repo.pulls.keys()) + 1
        const pr = { number, title: body.title, body: body.body, head: { ref: body.head, sha: repo.branches.get(body.head) }, base: { ref: body.base, sha: repo.branches.get(body.base) }, state: 'open', draft: false, labels: [], merged: false }
        repo.pulls.set(number, pr)
        return json(201, pr)
      }
      const head = url.searchParams.get('head')?.split(':')[1]
      const state = url.searchParams.get('state') || 'open'
      return json(200, [...repo.pulls.values()].filter((p) => p.state === state && (!head || p.head.ref === head)).reverse().slice(0, Number(url.searchParams.get('per_page') || 30)))
    }
    if ((m = rest.match(/^\/issues\/(\d+)\/comments$/))) {
      const list = repo.comments.get(Number(m[1])) || []
      if (method === 'POST') {
        const comment = { id: ids++, body: body.body, user: { login: 'slatebox[bot]', type: 'Bot' }, performed_via_github_app: { slug: 'slatebox' } }
        list.push(comment)
        repo.comments.set(Number(m[1]), list)
        return json(201, comment)
      }
      const page = Number(url.searchParams.get('page') || 1)
      return json(200, list.slice((page - 1) * 100, page * 100))
    }
    if ((m = rest.match(/^\/issues\/comments\/(\d+)$/)) && method === 'PATCH') {
      for (const list of repo.comments.values()) {
        const c = list.find((x) => x.id === Number(m[1]))
        if (c) {
          c.body = body.body
          return json(200, c)
        }
      }
      return notFound()
    }
    if (rest === '/check-runs' && method === 'POST') {
      const run = { id: ids++, ...body }
      repo.checkRuns.push(run)
      return json(201, run)
    }
    if ((m = rest.match(/^\/git\/ref\/heads\/(.+)$/))) {
      const sha = repo.branches.get(m[1])
      return sha ? json(200, { ref: `refs/heads/${m[1]}`, object: { sha, type: 'commit' } }) : notFound()
    }
    if (rest === '/commits') {
      // the commits that changed a file, newest first (git's own simplification: one that is a parent's is not listed)
      const path = url.searchParams.get('path')
      const at = (sha) => { const files = repo.commits.get(sha)?.files; return files?.get(path) ?? ([...(files || [])].filter(([p]) => p.startsWith(`${path}/`)).map((x) => x.join('\0')).sort().join('\0') || undefined) }
      const said = [...holds(repo, url.searchParams.get('sha'))].map((sha) => repo.commits.get(sha)).filter((c) => (c.parents.length ? c.parents.every((p) => at(p) !== at(c.sha)) : at(c.sha) !== undefined))
      return json(200, said.slice(0, Number(url.searchParams.get('per_page') || 30)).map(listed))
    }
    // the pull requests a commit came with: it is one of theirs, or the one GitHub made of them (a squash)
    if ((m = rest.match(/^\/commits\/(\w+)\/pulls$/))) return json(200, [...repo.pulls.values()].filter((p) => p.squashed === m[1] || pullCommits(repo, p).some((c) => c.sha === m[1])))
    if ((m = rest.match(/^\/git\/commits\/(\w+)$/))) {
      const c = repo.commits.get(m[1])
      return c ? json(200, { sha: c.sha, tree: { sha: `tree-${c.sha}` }, message: c.message, parents: c.parents.map((sha) => ({ sha })) }) : notFound()
    }
    if ((m = rest.match(/^\/git\/trees\/([\w-]+)$/)) && method === 'GET') {
      const root = m[1].startsWith('tree-') ? repo.commits.get(m[1].slice(5)) : null
      const entries = root ? folder(repo, root.files).entries : folders.get(m[1])
      return entries ? json(200, { sha: m[1], tree: entries, truncated: false }) : notFound()
    }
    if (rest === '/git/trees' && method === 'POST') {
      const base = repo.commits.get(`${body.base_tree}`.replace(/^tree-/, ''))
      const files = new Map(base.files)
      // as GitHub: an entry with sha null takes the file out
      for (const entry of body.tree) {
        if (entry.sha === null && entry.content === undefined) {
          if (!files.delete(entry.path)) return json(422, { message: 'GitRPC::BadObjectState' })
        } else if (entry.sha) {
          if (!blobs.has(entry.sha)) return json(422, { message: `tree.sha ${entry.sha} is not a valid blob` })
          files.set(entry.path, blobs.get(entry.sha))
        } else files.set(entry.path, entry.content)
      }
      const id = `t${ids++}`
      repo.trees.set(id, files)
      return json(201, { sha: id })
    }
    if (rest === '/git/commits' && method === 'POST') {
      const id = sha1(`${body.tree}:${body.message}:${body.parents}`)
      repo.commits.set(id, { sha: id, files: repo.trees.get(body.tree) || new Map(repo.commits.get(`${body.tree}`.replace(/^tree-/, '')).files), message: body.message, parents: body.parents, by: APP })
      return json(201, { sha: id })
    }
    if (rest === '/git/refs' && method === 'POST') {
      const name = body.ref.replace(/^refs\/heads\//, '')
      if (repo.branches.has(name)) return json(422, { message: 'Reference already exists' })
      repo.branches.set(name, body.sha)
      return json(201, { ref: body.ref, object: { sha: body.sha } })
    }
    if ((m = rest.match(/^\/git\/refs\/heads\/(.+)$/)) && method === 'PATCH') {
      const current = repo.branches.get(m[1])
      // GitHub refuses a non-fast-forward without force.
      const ok = holds(repo, body.sha).has(current)
      if (!ok && !body.force) return json(422, { message: 'Update is not a fast forward' })
      repo.branches.set(m[1], body.sha)
      return json(200, { ref: `refs/heads/${m[1]}`, object: { sha: body.sha } })
    }
    return notFound()
  }

  async function fetch(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url)
    const method = (init.method || 'GET').toUpperCase()
    const body = init.body ? JSON.parse(init.body) : undefined
    calls.push({ method, path: url.pathname, query: Object.fromEntries(url.searchParams), body, auth: init.headers?.authorization ?? null })
    return handle(method, url, body, init.headers?.authorization)
  }

  function closePull(fullName, number, { merged = false } = {}) {
    const pr = repos.get(fullName).pulls.get(number)
    pr.state = 'closed'
    pr.merged = merged
    pr.merged_at = merged ? new Date(now()).toISOString() : null
    const repo = repos.get(fullName)
    pr.head.sha = repo.branches.get(pr.head.ref) ?? pr.head.sha
    // the base as it was just before
    let tip = repo.branches.get(pr.base.ref)
    while (tip && holds(repo, tip).has(pr.head.sha)) tip = repo.commits.get(tip).parents[0]
    if (tip) pr.base.sha = tip
  }

  /** Squash and merge: the base gets the pull request's files as one commit of its own; the branch stays. */
  function squash(fullName, number) {
    const repo = repos.get(fullName)
    const pr = repo.pulls.get(number)
    const [base, head] = [repo.branches.get(pr.base.ref), repo.branches.get(pr.head.ref)]
    if (conflicts(repo, base, head).length) throw new Error('This branch has conflicts that must be resolved')
    const [was, now_] = [repo.commits.get(mergeBase(repo, base, head)).files, repo.commits.get(head).files]
    const changes = {}
    for (const path of new Set([...was.keys(), ...now_.keys()])) if (was.get(path) !== now_.get(path)) changes[path] = now_.get(path) ?? null
    const own = between(repo, base, head)
    closePull(fullName, number, { merged: true })
    pr.squashed = commit(fullName, { branch: pr.base.ref, changes, message: [`${pr.title} (#${number})`, ...own.map((c) => `* ${c.message}`)].join('\n\n'), by: 'app' })
  }

  /** The files a pull request cannot be merged for ([]: GitHub shows the green button). */
  const conflictsOf = (fullName, number) => {
    const repo = repos.get(fullName)
    const pr = repo.pulls.get(number)
    return conflicts(repo, repo.branches.get(pr.base.ref), repo.branches.get(pr.head.ref))
  }

  return {
    fetch,
    calls,
    people,
    closePull,
    squash,
    conflictsOf,
    repos,
    addRepo,
    commit,
    openPull,
    writes: () => calls.filter((c) => c.method !== 'GET' && !c.path.startsWith('/app/')),
    reset: () => calls.splice(0, calls.length),
  }
}

/** A person who connected GitHub: linked to installation 42, known there, and who may write in its repositories. */
export async function linkPerson(github, installations, userId) {
  const { repos } = await installations.get('42')
  const person = { id: String(500 + github.people.size), login: `${userId}-gh`, repos }
  github.people.set(person.login, person)
  await installations.linkUser('42', userId, person)
}

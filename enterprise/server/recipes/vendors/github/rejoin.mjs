// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A pull request Slatebox keeps open stays one a person can merge. Its branch starts from the default
// branch as it was then; when the same files change there too (somebody takes them in by hand, or the last
// pull request was squashed), GitHub can't merge the branch any more, and one more commit on the old start
// never helps. Then the default branch is brought in with an ordinary merge commit: two parents, the
// branch's head first, so the branch only moves forward and nobody's commit is left out.
//
// One rule (whose) says who decides about a text on the default branch, on every way a save gets there: the
// first save, after a merge of any kind, onto an open pull request, and a commit straight to a branch.
//   - Slatebox wrote it, byte for byte, or its slate has read it: this save goes on from it
//   - a file only Slatebox makes, edited there by somebody: Slatebox's newest text, and it is named
//     (replaced) in the pull request and on the recipe's card
//   - everything else is a person's: a file people edit on both sides, one deleted or moved there, a file
//     of their own at the same path, whatever can't be proven. It is left as it is, and named. Where both
//     sides changed it under an open pull request, nothing is merged and the answer says so (stuck)
import { createHash } from 'node:crypto'

/** The most folders read for one answer; past it, a person settles it on GitHub. */
const FOLDERS = 300
/** The most commits read of a branch (pages of 100), and of Slatebox's own, one by one, to prove a text is its. */
const COMMIT_PAGES = 10
const OWN = 100
const PEOPLE = 10
/** The most of a merged pull request's commits read one by one, and the most files asked about by their own history. */
const MIXED = 30
const HISTORIES = 60
const RUN = /^Slatebox-Recipe-Run: \S+/m
/** The line that keeps, on the branch, which files somebody had changed on the default branch and Slatebox replaced. */
const REPLACED = 'Slatebox-Replaced'
const NAMED = 20

/** A text's object id, as git names it. */
export const blobId = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0${text}`).digest('hex')
const isSlateboxs = (c) => RUN.test(c.message) && !c.byHand

/** Reads a repository's folders by id, each once. */
function reader(client, repo) {
  const seen = new Map()
  const roots = new Map()
  const folder = (id) => {
    if (!id) return new Map()
    if (!seen.has(id)) {
      if (seen.size >= FOLDERS) throw Object.assign(new Error('Too many folders to compare.'), { code: 'too_many' })
      seen.set(id, client.tree(repo, id).then((entries) => new Map(entries.map((e) => [e.path, e]))))
    }
    return seen.get(id)
  }
  const root = (commit) => {
    if (!roots.has(commit)) roots.set(commit, client.commit(repo, commit).then((c) => c.tree.sha))
    return roots.get(commit)
  }
  const folderId = (e) => (e?.type === 'tree' ? e.sha : null)
  const file = (e) => (e && e.type !== 'tree' ? { sha: e.sha, mode: e.mode, type: e.type } : null)
  async function between(a, b, want, at, out) {
    if (a === b) return out
    const [was, now] = [await folder(a), await folder(b)]
    for (const name of new Set([...was.keys(), ...now.keys()])) {
      const [x, y] = [was.get(name), now.get(name)]
      if (x?.sha === y?.sha && x?.mode === y?.mode) continue
      const path = `${at}${name}`
      if ((file(x) || file(y)) && (!want || want.has(path))) out.set(path, { was: file(x), now: file(y) })
      if ((folderId(x) || folderId(y)) && (!want || [...want].some((p) => p.startsWith(`${path}/`)))) await between(folderId(x), folderId(y), want, `${path}/`, out)
    }
    return out
  }
  async function id(commit, path) {
    const parts = path.split('/')
    let at = await root(commit)
    for (const name of parts.slice(0, -1)) at = folderId((await folder(at)).get(name))
    return file((await folder(at)).get(parts.at(-1)))?.sha ?? null
  }
  /** What a commit holds at each path: path → id (null: nothing there). */
  const ids = async (commit, paths) => {
    const out = new Map()
    for (const path of paths) out.set(path, await id(commit, path))
    return out
  }
  /** The files that differ between two commits, path → { was, now } (null: not there). want: only these paths. */
  return { ids, changes: async (a, b, want = null) => (want && !want.size ? new Map() : between(await root(a), await root(b), want, '', new Map())) }
}

/**
 * What a branch's own commits say: whose they are, what they made.
 * base, head: commits (the same: nothing of its own). closed(): the branch's last merged or closed pull
 * requests. first: the first page of its commits, when it is here already.
 */
export function branchStory(client, repo, { base, head, closed = async () => [], first = null }) {
  const at = reader(client, repo)
  let list = null
  let current = null
  const made = new Map()
  /** The commits the default branch does not hold, or null when there are too many to read. */
  const commits = () => (list ||= (async () => {
    if (base === head) return []
    const out = []
    for (let page = 1; page <= COMMIT_PAGES; page += 1) {
      const got = (page === 1 && first) || (await client.compare(repo, base, head, { page })).commits || []
      out.push(...got)
      if (got.length < 100) return out
    }
    return null
  })())
  const since = async (isEnd) => {
    const all = await commits()
    if (!all) return null
    const byId = new Map(all.map((c) => [c.sha, c]))
    const ends = new Set((await closed()).filter(isEnd).map((p) => p.head?.sha))
    const out = new Set()
    const next = [head]
    while (next.length) {
      const c = byId.get(next.pop())
      if (!c || out.has(c) || ends.has(c.sha)) continue
      out.add(c)
      next.push(...c.from)
    }
    return [...out]
  }
  /** Those since the last pull request was merged or closed: what it held is done with. */
  const live = () => (current ||= since(() => true))
  /** The files one commit made of its own, path → id (null: taken out); null when GitHub does not list them all. */
  const madeBy = (c) => {
    if (!made.has(c.sha)) made.set(c.sha, (async () => {
      if (!c.from.length || c.from.length > 2) return null
      const [first, second] = c.from
      const one = await client.compare(repo, second || first, c.sha)
      if (one.truncated) return null
      const files = new Map((one.files || []).flatMap((f) => [...(f.previous ? [[f.previous, null]] : []), [f.path, f.status === 'removed' ? null : f.sha]]))
      if (!second) return files
      // a merge: only what is neither side's is its own ("Update branch" makes nothing)
      const own = await at.changes(first, c.sha, new Set(files.keys()))
      return new Map([...files].filter(([path]) => own.has(path)))
    })())
    return made.get(c.sha)
  }
  /** What GitHub does not answer (a pull request or a commit that is gone) proves nothing. */
  const asked = (step, none) => step.catch((error) => { if ([403, 404, 409, 422].includes(error?.status) && error?.code !== 'rate_limited') return none; throw error })
  const brought = new Map()
  /** A merged pull request: the files it changed (path → id, null: taken out) and its commits; null when unread. */
  const broughtBy = (number) => {
    if (!brought.has(number)) brought.set(number, (async () => {
      const [files, own] = [await asked(client.pullFiles(repo, number), null), await asked(client.pullCommits(repo, number), null)]
      return files && own?.length && own.length < 250 ? { files: new Map(files.flatMap((f) => [...(f.previous ? [[f.previous, null]] : []), [f.path, f.status === 'removed' ? null : f.sha]])), own } : null
    })())
    return brought.get(number)
  }
  /** Whether Slatebox made what a pull request held at a path in the end. */
  async function lastBySlatebox({ own }, path) {
    if (own.every(isSlateboxs)) return true
    for (const c of own.slice(-MIXED).reverse()) {
      const files = await asked(madeBy(c), null)
      if (!files) return false
      if (files.has(path)) return isSlateboxs(c)
    }
    return false
  }
  const pasts = new Map()
  const past = (path) => {
    if (!pasts.has(path)) pasts.set(path, pasts.size < HISTORIES ? asked(client.history(repo, path, base), []) : [])
    return pasts.get(path)
  }
  const cameWith = new Map()
  const mergedWith = (sha) => {
    if (!cameWith.has(sha)) cameWith.set(sha, asked(client.pullsOf(repo, sha), null).then((all) => all && all.filter((p) => p.merged_at)))
    return cameWith.get(sha)
  }
  /** Whether the last commit there that changed a path brought Slatebox's own text (id; null: took it out). */
  async function broughtLast(path, id) {
    const c = (await past(path))[0]
    const pulls = c && (await mergedWith(c.sha))
    if (!pulls) return false
    if (!pulls.length) return isSlateboxs(c)
    for (const p of pulls) {
      const one = await broughtBy(p.number)
      if (!one) continue
      // its own commit went in as it was, or everything as one (a squash, whose text may be more than one maker's)
      if (one.own.some((x) => x.sha === c.sha)) return isSlateboxs(c)
      if (one.files.has(path) && one.files.get(path) === id && (await lastBySlatebox(one, path))) return true
    }
    return false
  }
  return {
    at,
    /** The paths people changed since the last pull request; '*' when they can't be read one by one. */
    async people() {
      const own = await live()
      const theirs = (own || []).filter((c) => !isSlateboxs(c))
      if (!own || theirs.length > PEOPLE) return new Set(['*'])
      const paths = new Set()
      for (const c of theirs) {
        const files = await madeBy(c)
        if (!files) return new Set(['*'])
        for (const path of files.keys()) paths.add(path)
      }
      return paths
    },
    /** Whether Slatebox's last save here never got its pull request (GitHub did not let it open one then). */
    async neverOffered() {
      const last = ((await commits()) || []).find((c) => c.sha === head)
      return Boolean(last && isSlateboxs(last)) && !(await closed()).some((p) => p.head?.sha === head)
    },
    /**
     * The files an earlier save put in place of somebody's edit: on the open pull request, or (closedToo)
     * on this branch since its last merge, also when that pull request was closed.
     */
    async replaced({ closedToo = false } = {}) {
      const own = closedToo ? await since((p) => p.merged_at) : await live()
      const lines = (own || []).filter(isSlateboxs).flatMap((c) => [...c.message.matchAll(new RegExp(`^${REPLACED}: (.+)$`, 'gm'))].map((m) => m[1]))
      return [...new Set(lines)]
    },
    /**
     * Of path → id (null: nothing there), who wrote it: ours, the paths whose text Slatebox wrote there, and
     * had, those it had written before somebody changed them. oneWay: the files only Slatebox makes; for any
     * other, a text of Slatebox's older than the last one merged is a person's wish to go back to it.
     */
    async wrote(there, oneWay) {
      const ours = new Set()
      const had = new Set()
      const left = new Map(there)
      const merged = (await closed()).filter((p) => p.merged_at).sort((a, b) => Date.parse(b.merged_at) - Date.parse(a.merged_at) || b.number - a.number)
      for (const p of merged) {
        if (!left.size) break
        const one = await broughtBy(p.number)
        for (const [path, id] of one ? [...left] : []) {
          if (!one.files.has(path)) continue
          left.delete(path)
          const made = await lastBySlatebox(one, path)
          if (made && one.files.get(path) === id) ours.add(path)
          else if (made || one.own.some(isSlateboxs)) had.add(path)
        }
      }
      const open = new Map([...there].filter(([path, id]) => id && !ours.has(path) && (oneWay.has(path) || !had.has(path))))
      const own = open.size ? ((await commits()) || []).filter(isSlateboxs) : []
      for (let i = own.length - 1; i >= 0 && open.size && own.length - i <= OWN; i -= 1) {
        const files = await madeBy(own[i])
        for (const [path, id] of open) if (files?.get(path) === id) { ours.add(path); open.delete(path) }
      }
      // nothing there: a new file, unless the folder's own past says somebody took it out
      const gone = [...there].filter(([path, id]) => !id && !ours.has(path) && !had.has(path)).map(([path]) => path)
      const folder = gone.length ? gone[0].split('/').slice(0, -1).filter((name, i, all) => gone.every((path) => path.startsWith(`${all.slice(0, i + 1).join('/')}/`))).join('/') : ''
      const quiet = gone.length > 1 && folder && !(await past(folder)).length
      for (const [path, id] of there) {
        if (ours.has(path) || (!id && quiet)) continue
        if (await broughtLast(path, id)) { ours.add(path); had.delete(path) }
      }
      return { ours, had }
    },
    /** Whether Slatebox had written this file on the default branch before somebody changed it there. */
    async hadWritten(path) {
      const own = ((await commits()) || []).filter(isSlateboxs).slice(-OWN)
      for (const c of await past(path)) {
        if (isSlateboxs(c)) return true
        for (const p of (await mergedWith(c.sha)) || []) {
          const one = await broughtBy(p.number)
          if (one?.files.has(path) && one.own.some(isSlateboxs)) return true
        }
        // taken in by hand
        const then = (await at.ids(c.sha, [path])).get(path)
        for (const mine of then ? own : []) if ((await madeBy(mine))?.get(path) === then) return true
      }
      return false
    },
  }
}

/**
 * THE rule: whose is what the default branch (or the branch a save goes straight to) holds at each path?
 * there: path → id (null: nothing there), read at base. oneWay: the files only Slatebox makes. isOurs(text):
 * a text that says so itself. reads: { path: the commit its slate last read }, for the files people edit too.
 * → Map path → 'new' (nothing was ever there) | 'ours' | 'read' (its slate goes on from it)
 *   | 'edited' (only Slatebox makes it, somebody changed it) | 'person'
 */
export async function whose(client, repo, { story, base, there, oneWay, isOurs, reads = {} }) {
  const out = new Map()
  const open = new Map()
  for (const [path, id] of there) {
    const read = id && Object.hasOwn(reads, path) ? reads[path] : null
    if (read && (read === base || (await client.contents(repo, path, read)) === (await client.contents(repo, path, base)))) out.set(path, 'read')
    else open.set(path, id)
  }
  const { ours, had } = open.size ? await story.wrote(open, oneWay) : {}
  for (const [path, id] of open) {
    if (ours.has(path)) out.set(path, 'ours')
    else if (!id) out.set(path, had.has(path) || (await story.hadWritten(path)) ? 'person' : 'new')
    else out.set(path, oneWay.has(path) && (isOurs((await client.contents(repo, path, base)) ?? '') || had.has(path) || (await story.hadWritten(path))) ? 'edited' : 'person')
  }
  return out
}

/**
 * What it takes to bring the default branch into a branch that has gone its own way.
 * story: branchStory's. met, base, head: commits (where the two parted, the default branch's, the branch's)
 * changed: this write's files that differ ({ path, content } or { path, remove })
 * isOpen: whether the pull request is open. oneWay: the files only Slatebox makes. isOurs(text): a text
 * that says so itself. reads: { path: the default branch's commit its slate last read }, for the others
 * → { both: 0 } (nothing both changed) | { stuck: [path] }
 *   | { tree: [entry], left: [path] (left as they are there), replaced: [path] }
 */
export async function rejoin(client, repo, { story, met, base, head, changed, isOpen, oneWay, isOurs, reads = {} }) {
  const { at } = story
  const mine = await at.changes(met, head)
  const written = new Map(changed.map((f) => [f.path, f]))
  const theirs = await at.changes(met, base, new Set([...mine.keys(), ...written.keys()]))
  const after = (path) => {
    const f = written.get(path)
    if (f) return f.remove ? null : blobId(f.content)
    return mine.get(path)?.now?.sha ?? null
  }
  // as git decides: a side that left the file alone, or made the same of it, is no conflict
  const both = [...theirs].filter(([path, { was, now }]) => after(path) !== (now?.sha ?? null) && after(path) !== (was?.sha ?? null)).map(([path]) => path).sort()
  const skip = new Set([...theirs].filter(([path, { was }]) => after(path) === (was?.sha ?? null)).map(([path]) => path))
  const left = []
  const replaced = []
  const stuck = []
  const persons = [] // the default branch's, on a fresh start: they conflict too when nothing is merged
  if (both.length) {
    // a new pull request starts from what is there: a slate that has read it goes on from it
    const says = await whose(client, repo, { story, base, there: new Map(both.map((path) => [path, theirs.get(path).now?.sha ?? null])), oneWay, isOurs, reads: isOpen ? {} : reads })
    const people = await story.people()
    for (const path of both.filter((p) => says.get(p) !== 'ours')) {
      const said = says.get(path)
      if (people.has(path) || people.has('*')) stuck.push(path)
      else if (said === 'edited') replaced.push(path)
      else if (isOpen) stuck.push(path)
      else {
        persons.push(path)
        if (written.has(path) && (said === 'read' || said === 'new')) continue
        skip.add(path)
        left.push(path)
      }
    }
  }
  if (stuck.length) return { both: both.length, stuck: [...stuck, ...persons].sort() }
  const tree = []
  for (const path of new Set([...mine.keys(), ...written.keys()])) {
    if (skip.has(path)) continue
    const f = written.get(path)
    const entry = f ? null : mine.get(path).now
    if (f && !f.remove) tree.push({ path, mode: '100644', type: 'blob', content: f.content })
    else if (entry) tree.push({ path, mode: entry.mode, type: entry.type, sha: entry.sha })
    else {
      const there = theirs.has(path) ? theirs.get(path).now : mine.has(path) ? mine.get(path).was : true
      if (there) tree.push({ path, mode: '100644', type: 'blob', sha: null })
    }
  }
  return { both: both.length, tree, left, replaced }
}

/** The lines a merge commit keeps the replaced files with. */
export const replacedLines = (paths) => paths.slice(0, NAMED).map((path) => `\n${REPLACED}: ${path}`).join('')

/** Whether GitHub can merge a pull request: true, false, or null while it has not worked it out. */
export async function mergeable(client, repo, number, { tries = 3, waitMs = 1500 } = {}) {
  for (let i = 0; i < tries; i += 1) {
    const { mergeable: said = null } = (await client.pull(repo, number)) || {}
    if (typeof said === 'boolean') return said
    if (i + 1 < tries) await new Promise((r) => { setTimeout(r, waitMs) })
  }
  return null
}

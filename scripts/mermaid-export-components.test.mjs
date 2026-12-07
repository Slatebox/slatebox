// Every level Living architecture keeps in the repository is clean, and stays clean (2026-12-06 dogfood,
// Slatebox/slatebox#86 after v2.13.9): the refreshed slatebox/architecture branch still held
// c4/components/main-app-service.mmd (a caption node 'Components: Main app service<br>As of ...<br>Up: ... ›'
// and "4 modules ›" markers), smaller-extra-parts, terminal-tools, c4/modules/canvas-and-boards and
// their pages: files of the first export (before the clean step) that a renamed slate retired. Their
// removal went in one pull request of more than 40 files, which the hard limit refused; the cursor
// still said "removed", so no later run took them out.
//   a retired file still on the branch is taken out again on a full run (Save to repo now, Run now, a
//   push), for the Components and Modules levels alike; only a file Slatebox wrote; never a person's
//   the same for a Sync to GitHub keeper's sources (the v2.13.10 repoSync path)
//   every file the export writes for this repository (System context, Containers, Data, each
//   Components, each Modules, their pages) carries no caption node, no ›, no node named by its raw id
// Built from the real views: this repository's frozen facts, through reconcile and the engine.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/mermaid-export-components.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { parseMermaid } from '../web/app/imports/api/common/mermaid/index.mjs'
import run from '../enterprise/recipes/github-mermaid-sync/run.mjs'
import { followedFor, pageHide, pagesFor } from '../enterprise/server/recipes/companions.mjs'
import { CARD, slateboxViews, viewSlate } from './fixtures/architecture/slatebox-views.mjs'

const REPO = 'Slatebox/slatebox'
const BRANCH = 'slatebox/architecture'
const HEAD = 'a'.repeat(40)

let world = null
/** Every view as a slate in the project, and what Living architecture's Diagrams as code follows of them. */
function slatebox() {
  if (world) return world
  const { spec, views } = slateboxViews()
  const slates = new Map()
  const slateMap = {}
  const shareIdOf = new Map()
  views.forEach((view, i) => {
    const shareId = `share${String(i).padStart(4, '0')}`
    const slateId = `slate${i}`
    slateMap[`${view.role}/${view.key}`] = slateId
    shareIdOf.set(slateId, shareId)
    slates.set(shareId, { view, slate: viewSlate(view, view.name) })
  })
  const followed = followedFor({ repo: REPO, slateMap, shareIdOf, spec })
  const pages = pagesFor({ spec, followed, slateUrl: (id) => (id ? `https://app.test/canvas/${id}` : null), hide: pageHide('ga') })
  world = { spec, views, slates, followed, pages }
  return world
}

/** G3's run over a recorded repository: the branch's files and the default branch's, as GitHub answers. */
async function runOnce({ config, cursor = {}, trigger = { kind: 'manual' }, branchFiles = new Map(), mainFiles = new Map() }) {
  const { slates } = slatebox()
  const reads = []
  let saved = null
  const ledger = new Map()
  const ctx = {
    instance: { config: { repo: REPO, branch: BRANCH, folder: 'docs/architecture/', ...config }, cursor },
    run: { id: 'run1', trigger },
    vendor: {
      github: {
        head: async () => ({ sha: HEAD, private: false }),
        contents: async (_repo, path, ref) => {
          reads.push([path, ref])
          const there = ref === BRANCH ? branchFiles : mainFiles
          return there.has(path) ? there.get(path) : null
        },
      },
    },
    slates: {
      read: async ({ shareId }) => {
        const got = slates.get(shareId)
        return got ? { slate: got.slate, revision: 3, slateId: `id-${shareId}`, metaNoteIds: [CARD], captionNoteIds: [CARD], public: true } : null
      },
    },
    ledger: { get: async (key) => ledger.get(key) ?? null, upsert: async (rows) => rows.forEach((r) => ledger.set(r.key, r.data)) },
    log: () => {},
    emit: () => {},
    setCursor: (c) => { saved = c },
  }
  const out = await run(ctx)
  const files = out.writes.flatMap((w) => w.body.files)
  return { out, files, cursor: saved, reads }
}

// The first export's files as #86 still held them (before the clean step, v2.13.6): the legend card as a
// node, "4 modules ›" markers (scripts/fixtures/architecture/pr86, from slatebox/architecture ef17786ec)
const ORPHANS = {
  'docs/architecture/c4/components/main-app-service.mmd': 'components-main-app-service.mmd',
  'docs/architecture/components/main-app-service.md': 'components-main-app-service.md',
  'docs/architecture/c4/modules/canvas-and-boards.mmd': 'modules-canvas-and-boards.mmd',
  'docs/architecture/modules/canvas-and-boards.md': 'modules-canvas-and-boards.md',
}
const orphanFiles = () => new Map(Object.entries(ORPHANS).map(([path, name]) => [path, readFileSync(new URL(`./fixtures/architecture/pr86/${name}`, import.meta.url), 'utf8')]))

test('the first export\'s Components and Modules files (a caption node, › markers) are what #86 still held', () => {
  for (const [path, text] of orphanFiles()) {
    // (a page hid the card; its diagram and breadcrumb still carry the markers)
    if (path.endsWith('.mmd')) assert.match(text, /\["(Components|Modules): [^"]*<br>As of Slatebox\/slatebox @ [0-9a-f]{7}<br>/, `${path}: the card as a node`)
    assert.match(text, /›/, `${path}: drill markers`)
  }
})

test('a retired Components or Modules file whose removal never landed is taken out again on Save to repo now, Run now and a push', async () => {
  const { followed, pages } = slatebox()
  const retired = Object.keys(ORPHANS)
  // the refused write's run: every one of them marked removed
  const cursor = { removed: Object.fromEntries(retired.map((f) => [f, true])) }
  const branchFiles = orphanFiles()
  for (const trigger of [{ kind: 'manual' }, { kind: 'manual', shareIds: [followed[0].shareId] }, { kind: 'vendor', event: 'github.push', repo: REPO, after: HEAD, paths: [] }]) {
    const { files, cursor: after, out } = await runOnce({ config: { followed, pages, retired }, cursor: structuredClone(cursor), trigger, branchFiles })
    const removed = files.filter((f) => f.remove).map((f) => f.path).sort()
    assert.deepEqual(removed, [...retired].sort(), `${trigger.kind}: every file still on the branch goes`)
    for (const f of retired) assert.equal(after.removed[f], true)
    assert.ok(out.writes.every((w) => w.body.files.length <= 40), 'at most 40 files a write')
  }
  // also when the files reached the default branch (the pull request merged with them) and the branch is gone
  const merged = await runOnce({ config: { followed, pages, retired }, cursor: structuredClone(cursor), mainFiles: branchFiles })
  assert.deepEqual(merged.files.filter((f) => f.remove).map((f) => f.path).sort(), [...retired].sort())
})

test('a retired file is not offered again when it is gone, on a run that is not a full one, or when it is a person\'s', async () => {
  const { followed, pages } = slatebox()
  const retired = Object.keys(ORPHANS)
  const cursor = { removed: Object.fromEntries(retired.map((f) => [f, true])) }
  // gone from the branch and the default branch: nothing to take out, no line in the pull request
  const gone = await runOnce({ config: { followed, pages, retired }, cursor: structuredClone(cursor) })
  assert.deepEqual(gone.files.filter((f) => f.remove), [])
  assert.ok(!(gone.out.writes[0]?.body.body || '').includes('taken out'))
  // a person's edits and Living architecture's updates export their slates only: no lookups for retired files
  const saved = await runOnce({ config: { followed, pages, retired }, cursor: structuredClone(cursor), trigger: { kind: 'slate_saved', shareIds: [followed[0].shareId] }, branchFiles: orphanFiles() })
  assert.deepEqual(saved.files.filter((f) => f.remove), [])
  assert.ok(!saved.reads.some(([path]) => retired.includes(path)), 'no lookups')
  // a file a person wrote there (no Slatebox header) is never taken out
  const person = new Map([[retired[0], 'flowchart LR\n  a --> b\n'], [retired[1], '# Our own notes\n']])
  const theirs = await runOnce({ config: { followed, pages, retired }, cursor: structuredClone(cursor), branchFiles: person })
  assert.deepEqual(theirs.files.filter((f) => f.remove), [])
})

test('Sync to GitHub (a keeper\'s sources): a retired Components or Modules file still on the branch is taken out again', async () => {
  const retired = Object.keys(ORPHANS)
  const source = { instanceId: 'arch1', recipeId: 'github-architecture', name: 'Living architecture', folder: 'docs/architecture/', layout: 'c4', files: [], retired, confirmedPublic: true }
  const cursor = { removed: Object.fromEntries(retired.map((f) => [f, true])) }
  const { files } = await runOnce({ config: { sources: [source] }, cursor, branchFiles: orphanFiles() })
  assert.deepEqual(files.filter((f) => f.remove).map((f) => f.path).sort(), [...retired].sort())
})

const nodeLines = (text) => text.split('\n').filter((line) => /^\s+\w+[[({>/]/.test(line) && !/^\s+subgraph /.test(line))

test('every file Living architecture keeps for this repository, at every level: no caption node, no ›, no raw-id node', async () => {
  const { followed, pages } = slatebox()
  const levels = new Set(followed.map((f) => f.role))
  for (const role of ['arch-context', 'arch-containers', 'arch-data', 'arch-components', 'arch-modules']) assert.ok(levels.has(role), `${role} is followed`)
  assert.ok(followed.filter((f) => f.role === 'arch-modules').length >= 10, 'the Modules views are followed')
  const { files } = await runOnce({ config: { followed, pages } })
  const mmd = files.filter((f) => f.path.endsWith('.mmd'))
  const md = files.filter((f) => f.path.endsWith('.md'))
  assert.equal(mmd.length, followed.length, 'one file per followed view')
  assert.ok(md.length >= followed.length, 'a page per view')
  for (const f of mmd) {
    const lines = nodeLines(f.content)
    assert.ok(lines.length >= 2, f.path)
    for (const line of lines) {
      assert.doesNotMatch(line, /As of |Icons from|Not drawn|Up: |Path: |›/, `${f.path}: a caption or drill marker as a node: ${line}`)
      assert.ok(!/^\s+(\w+)\["\1"\]/.test(line), `${f.path}: a node that is only its id: ${line}`)
    }
    assert.doesNotMatch(f.content, /›/, f.path)
    const comments = f.content.split('\n').slice(1).filter((line) => line.startsWith('%%'))
    assert.ok(comments.some((c) => /^%% As of Slatebox\/slatebox @ [0-9a-f]{7}$/.test(c)), `${f.path}: the As of line is a comment`)
    assert.equal(parseMermaid(f.content).type, 'flowchart', f.path)
  }
  for (const f of md) {
    const block = /```mermaid\n([\s\S]*?)\n```/.exec(f.content)?.[1]
    if (!block) continue
    assert.doesNotMatch(block, /›|As of |Icons from|%%/, `${f.path}: its diagram`)
  }
})
